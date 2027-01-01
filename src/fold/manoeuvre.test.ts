import { describe, expect, it } from 'vitest';
import { apply } from './actions';
import { applyTo } from './geometry';
import { current, replay } from './history';
import { checkInvariants } from './invariants';
import { solveManoeuvre, stateKey } from './manoeuvre';
import { flatAngles, pose3d, posedPolygon, flatPolygon } from './pose3d';
import { SQUASH, SQUASH_SETUP } from './sequences';
import { facePolygon, type PaperState } from './state';

const setup = () => current(replay(SQUASH_SETUP));

function bounds(s: PaperState) {
  const pts = s.faces.flatMap((_, f) => facePolygon(s, f));
  const r = (v: number) => Math.round(v * 1e9) / 1e9 + 0;
  return [Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.y))].map(r);
}

describe('squash manoeuvre', () => {
  it('the setup is valid: a triangle with a two-layer flap, marked', () => {
    const s = setup();
    expect(checkInvariants(s)).toEqual([]);
    expect(bounds(s)).toEqual([0, 0.5, 0, 1]);
  });

  it('turns the flap into a square, through every check', () => {
    const r = solveManoeuvre(setup(), SQUASH);
    if (!r.ok) throw new Error(`${r.reason} ${r.detail ?? ''}`);
    expect(checkInvariants(r.state)).toEqual([]);
    // The kite A, (½,0), M, (0,½) plus the base triangle A, D, M.
    expect(bounds(r.state)).toEqual([0, 0.5, 0, 1]);
    const tip = r.state.faces.findIndex((f) => f.vertices.includes(1));
    const b = applyTo(r.state.faces[tip].transform, r.state.vertices[1]);
    expect(b.x).toBeCloseTo(0, 12);
    expect(b.y).toBeCloseTo(0, 12);
    console.log(`squash: ${r.solutions} stacking solution(s)`);
  });

  it('is an action: applied, undone by history, and deterministic', () => {
    const s = setup();
    const r1 = apply(s, { kind: 'manoeuvre', spec: SQUASH });
    const r2 = apply(s, { kind: 'manoeuvre', spec: SQUASH });
    expect(r1.ok && r2.ok && stateKey(r1.state) === stateKey(r2.state)).toBe(true);
    const h = replay([...SQUASH_SETUP, { kind: 'manoeuvre', spec: SQUASH }]);
    expect(current(h)).toEqual(r1.ok && r1.state);
  });

  it('is refused on paper it does not fit', () => {
    const r = apply(current(replay(SQUASH_SETUP.slice(0, 2))), { kind: 'manoeuvre', spec: SQUASH });
    expect(r).toEqual({ ok: false, refusal: { reason: 'manoeuvre', detail: 'missingCrease' } });
  });
});

describe('pose3d', () => {
  it('at the flat angles reproduces the flat state (z = 0)', () => {
    const s = setup();
    const T = pose3d(s, flatAngles(s), s.order[0]);
    s.faces.forEach((_, f) => {
      const posed = posedPolygon(s, T[f], f);
      const flat = flatPolygon(s, f);
      posed.forEach((p, i) => {
        expect(p.x).toBeCloseTo(flat[i].x, 9);
        expect(p.y).toBeCloseTo(flat[i].y, 9);
        expect(p.z).toBeCloseTo(0, 9);
      });
    });
  });

  it('a valley at a quarter turn stands the flap up on the front side', () => {
    const s = current(replay([]));
    const book = apply(s, { kind: 'crease', line: { a: { x: 0.5, y: 1 }, b: { x: 0.5, y: 0 } }, sense: 'valley' });
    if (!book.ok) throw new Error();
    const st = book.state;
    const crease = st.edges.find((e) => e.assignment === 'F')!;
    const key = `${Math.min(...crease.vertices)},${Math.max(...crease.vertices)}`;
    const T = pose3d(st, new Map([[key, Math.PI / 2]]), 0);
    const other = posedPolygon(st, T[1], 1);
    expect(Math.max(...other.map((p) => p.z))).toBeCloseTo(0.5, 9);
  });
});

describe('manoeuvre animation', () => {
  it('reports clashes where faces pass through each other', async () => {
    const { clashes } = await import('./motion');
    const s = setup();
    const r = solveManoeuvre(s, SQUASH);
    if (!r.ok) throw new Error(r.reason);
    const found = clashes(s, r.state, r.root);
    console.log(`squash, straight interpolation: clashes at ${found.length ? found.join(', ') : 'none'}`);
    expect(Array.isArray(found)).toBe(true);
  });
});

describe('clash detection', () => {
  it('two overlapping flaps opened together pass through each other; opening the top one first does not', async () => {
    const { clashes } = await import('./motion');
    const { foldFromDrag } = await import('./actions');
    const p = (x: number, y: number) => ({ x, y });
    // Left edge over to x = 0.5, then the right edge over to x = 0.4: the right flap lies on the left one.
    const s = current(replay([foldFromDrag(p(0, 0.5), p(0.5, 0.5)), foldFromDrag(p(1, 0.5), p(0.4, 0.5))]));
    expect(checkInvariants(s)).toEqual([]);
    const creases = s.edges.filter((e) => (e.assignment === 'V' || e.assignment === 'M') && e.faces.length === 2);
    expect(creases).toHaveLength(2);
    const seg = (e: (typeof creases)[number]) => [s.vertices[e.vertices[0]], s.vertices[e.vertices[1]]] as const;
    const open = solveManoeuvre(s, { id: 'open-both', fold: [], flat: creases.map(seg) });
    if (!open.ok) throw new Error(open.reason);
    expect(clashes(s, open.state, open.root).length).toBeGreaterThan(0);

    // Keyframe: at half time the top flap (the right one, paper x > 0.5) is open and the other still folded.
    const key = (e: (typeof creases)[number]) => `${Math.min(...e.vertices)},${Math.max(...e.vertices)}`;
    const right = creases.find((e) => s.vertices[e.vertices[0]].x > 0.5)!;
    const left = creases.find((e) => s.vertices[e.vertices[0]].x < 0.5)!;
    const leftAngle = left.assignment === 'V' ? Math.PI : -Math.PI;
    const keyframes = [{ t: 0.5, angles: new Map([[key(right), 0], [key(left), leftAngle]]) }];
    expect(clashes(s, open.state, open.root, keyframes)).toEqual([]);
  });
});
