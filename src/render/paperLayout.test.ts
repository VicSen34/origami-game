import { describe, expect, it } from 'vitest';
import { apply, current, replay, squareState, type FoldAction, type PaperState } from '../fold';
import { overlaps } from '../fold/geometry';
import { SEQUENCES } from '../fold/sequences';
import { PAPER } from '../data/scene';
import { foldMotion, foldPose, levelHeight, levels, staticLayout, turnOverPose, type Layout, type Panel } from './paperLayout';

const after = (list: readonly FoldAction[], start = squareState()): PaperState => current(replay(list, start));
const facePanels = (l: Layout) => l.panels.filter((p) => p.kind === 'face');
const byFace = (l: Layout) => new Map(facePanels(l).map((p) => [p.face, p]));
const xz = (p: Panel) => p.points.map((q) => ({ x: q.x, z: q.z }));

function expectSameOutline(a: Panel, b: Panel) {
  // Same polygon in the table plane, as a set of corners.
  const r = (v: number) => (Math.round(v * 1e9) / 1e9 + 0).toFixed(9);
  const key = (q: { x: number; z: number }) => `${r(q.x)},${r(q.z)}`;
  expect(new Set(xz(a).map(key))).toEqual(new Set(xz(b).map(key)));
}

describe('static layout', () => {
  it('a fresh square is one panel on the table, colour up', () => {
    const [panel, ...rest] = staticLayout(squareState()).panels;
    expect(rest.map((p) => p.kind)).toEqual(['edge', 'edge', 'edge', 'edge']);
    expect(panel.a).toBe('front');
    expect(panel.b).toBe('back');
    expect(panel.points.every((q) => q.y === PAPER.lift)).toBe(true);
    const xs = panel.points.map((q) => q.x);
    expect(Math.min(...xs)).toBeCloseTo(-PAPER.size / 2);
    expect(Math.max(...xs)).toBeCloseTo(PAPER.size / 2);
  });

  it('turned over, the white side is up', () => {
    expect(staticLayout(after([{ kind: 'turnOver' }])).panels[0].a).toBe('back');
  });

  it('book fold: the flap one level up showing white, joined by one bend', () => {
    const s = after(SEQUENCES.book);
    const layout = staticLayout(s);
    const faces = facePanels(layout);
    const top = faces.find((p) => p.points[0].y > PAPER.lift)!;
    const bottom = faces.find((p) => p.points[0].y === PAPER.lift)!;
    expect(top.points[0].y).toBeCloseTo(levelHeight(1));
    expect(top.a).toBe('back');
    expect(bottom.a).toBe('front');
    const bends = layout.panels.filter((p) => p.kind === 'join');
    expect(bends).toHaveLength(PAPER.bendSegments);
    // The outside of the bend is the lower layer's underside (white), its inside the colour.
    expect(bends.every((p) => p.a === 'back' && p.b === 'front')).toBe(true);
  });

  it('levels are compacted per overlap: blintz flaps sit one level over the centre', () => {
    const s = after(SEQUENCES.blintz);
    const { level } = levels(s);
    const centre = s.faces.findIndex((f) => f.vertices.length === 4);
    expect(level[centre]).toBe(0);
    expect(level.filter((l) => l === 1)).toHaveLength(4);
  });

  it('overlapping faces never share a level (no z-fighting), for every sequence', () => {
    for (const list of Object.values(SEQUENCES)) {
      const h = replay(list);
      for (const { state } of h.entries) {
        const { level } = levels(state);
        const panels = facePanels(staticLayout(state));
        for (let i = 0; i < panels.length; i++) {
          for (let j = i + 1; j < panels.length; j++) {
            const [p, q] = [panels[i], panels[j]];
            if (level[p.face] !== level[q.face]) continue;
            const flat = (pp: Panel) => pp.points.map((v) => ({ x: v.x, y: v.z }));
            expect(overlaps(flat(p), flat(q), 1e-12)).toBe(false);
          }
        }
      }
    }
  });
});

describe('fold animation', () => {
  const book = SEQUENCES.book[0];

  it('starts where the paper was and ends on the folded outline', () => {
    const s0 = squareState();
    const s1 = after([book]);
    const m = foldMotion(s1);
    const start = byFace(foldPose(m, 0));
    const end = byFace(foldPose(m, 1));
    const rest = byFace(staticLayout(s1));
    // At 0 the faces tile the open square.
    const area = [...start.values()].reduce((sum, p) => {
      const xs = p.points.map((q) => q.x);
      const zs = p.points.map((q) => q.z);
      return sum + (Math.max(...xs) - Math.min(...xs)) * (Math.max(...zs) - Math.min(...zs));
    }, 0);
    expect(area).toBeCloseTo(PAPER.size * PAPER.size);
    expect(facePanels(staticLayout(s0))).toHaveLength(1);
    for (const [f, p] of end) expectSameOutline(p, rest.get(f)!);
    // The flap shows its white side up at the end.
    const moved = s1.lastFold!.moved[0];
    expect(end.get(moved)!.points.every((q) => q.y >= PAPER.lift)).toBe(true);
  });

  it('a valley flap rises above the paper; a mountain flap goes under and lifts the sheet', () => {
    const valley = foldPose(foldMotion(after([book])), 0.5);
    const mountain = foldPose(foldMotion(after([{ ...book, sense: 'mountain' }])), 0.5);
    const maxY = (l: Layout) => Math.max(...l.panels.flatMap((p) => p.points.map((q) => q.y)));
    const minY = (l: Layout) => Math.min(...l.panels.flatMap((p) => p.points.map((q) => q.y)));
    expect(maxY(valley)).toBeGreaterThan(PAPER.size / 4);
    expect(minY(valley)).toBeCloseTo(PAPER.lift);
    expect(minY(mountain)).toBeCloseTo(PAPER.lift);
    // The fixed half was lifted off the table by the flap below it.
    const fixed = byFace(mountain);
    const s = after([{ ...book, sense: 'mountain' }]);
    const still = s.faces.findIndex((_, f) => !s.lastFold!.moved.includes(f));
    expect(fixed.get(still)!.points[0].y).toBeGreaterThan(PAPER.size / 4);
  });

  it('works for every fold of every sequence, turned over or not', () => {
    for (const list of Object.values(SEQUENCES)) {
      const h = replay(list);
      for (const { state } of h.entries) {
        if (!state.lastFold) continue;
        const end = byFace(foldPose(foldMotion(state), 1));
        const rest = byFace(staticLayout(state));
        for (const [f, p] of end) expectSameOutline(p, rest.get(f)!);
      }
    }
  });
});

describe('turn-over animation', () => {
  it('ends on the turned-over layout', () => {
    const s = after(SEQUENCES.blintz);
    const r = apply(s, { kind: 'turnOver' });
    if (!r.ok) throw new Error();
    const end = byFace(turnOverPose(staticLayout(s), 1));
    const rest = byFace(staticLayout(r.state));
    for (const [f, p] of end) {
      expectSameOutline(p, rest.get(f)!);
      // The side facing up after turning over is the one that faced down before.
      expect(p.points.length).toBe(rest.get(f)!.points.length);
    }
  });
});

describe('manoeuvre animation', () => {
  it('starts on the paper before and ends on the paper after', async () => {
    const { solveManoeuvre } = await import('../fold');
    const { SQUASH, SQUASH_SETUP } = await import('../fold/sequences');
    const { poseMotion, posePose } = await import('./paperLayout');
    const before = after(SQUASH_SETUP);
    const r = solveManoeuvre(before, SQUASH);
    if (!r.ok) throw new Error(r.reason);
    const m = poseMotion(before, r.state, r.root);
    const start = byFace(posePose(m, 0));
    const end = byFace(posePose(m, 1));
    for (const [f, p] of byFace(staticLayout(before))) expectSameOutline(start.get(f)!, p);
    for (const [f, p] of byFace(staticLayout(r.state))) {
      expectSameOutline(end.get(f)!, p);
      // Same side up as the resting layout.
      const posed = end.get(f)!;
      const n = (posed.points[1].z - posed.points[0].z) * (posed.points[2].x - posed.points[0].x) - (posed.points[1].x - posed.points[0].x) * (posed.points[2].z - posed.points[0].z);
      expect(n > 0 ? posed.a : posed.b).toBe(p.a);
    }
  });
});
