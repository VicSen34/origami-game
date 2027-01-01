import { describe, expect, it } from 'vitest';
import { clashes, closureGap } from '../fold';
import { loadFigure } from '../figures';
import { PAJARITA } from '../figures/pajarita';
import { PAPER } from '../data/scene';
import { finalMotion, finalPoseLayout, staticLayout, type Layout, type Vec3 } from './paperLayout';

const finished = () => {
  const path = loadFigure(PAJARITA).path;
  return path.states[path.states.length - 1];
};

/** World position of a paper corner in a layout (any face that has it). */
function corner(layout: Layout, state: ReturnType<typeof finished>, c: { x: number; y: number }): Vec3 {
  const v = state.vertices.findIndex((q) => q.x === c.x && q.y === c.y);
  const panel = layout.panels.find((p) => p.kind === 'face' && state.faces[p.face].vertices.includes(v))!;
  return panel.points[state.faces[panel.face].vertices.indexOf(v)];
}

describe('pajarita display pose', () => {
  const state = finished();
  const motion = finalMotion(state, PAJARITA.finalPose!);

  it('starts where the folded paper lies', () => {
    const start = finalPoseLayout(motion, 0);
    const rest = staticLayout(state);
    const xs = (l: Layout) => l.panels.filter((p) => p.kind === 'face').flatMap((p) => p.points.map((q) => q.x));
    const zs = (l: Layout) => l.panels.filter((p) => p.kind === 'face').flatMap((p) => p.points.map((q) => q.z));
    expect(Math.min(...xs(start))).toBeCloseTo(Math.min(...xs(rest)), 6);
    expect(Math.max(...zs(start))).toBeCloseTo(Math.max(...zs(rest)), 6);
    const ys = start.panels.flatMap((p) => p.points.map((q) => q.y));
    expect(Math.max(...ys)).toBeLessThan(0.01); // lying flat
  });

  it('ends standing like the owner\'s photos: head high, on both legs and the foot of the tail', () => {
    const end = finalPoseLayout(motion, 1);
    const S = PAPER.size;
    const at = (x: number, y: number) => corner(end, state, { x, y });
    const beak = at(1, 0);
    const headTop = at(0.75, 0.25);
    const tail = at(0, 1);
    const tailFoot = at(0.25, 0.75);
    const legs = [at(0, 0), at(1, 1)];
    // Layers are drawn a little apart, so "on the table" allows their thickness.
    for (const q of [...legs, tailFoot]) expect(q.y).toBeLessThan(0.03 * S);
    expect(tail.y).toBeLessThan(0.08 * S); // its tip points slightly up, as in the owner's bird
    expect(Math.min(...end.panels.flatMap((p) => p.points.map((q) => q.y)))).toBeCloseTo(PAPER.lift, 9);
    // The head is the highest part, the beak just below its top and far above the table.
    expect(headTop.y).toBeGreaterThan(0.65 * S);
    expect(beak.y).toBeGreaterThan(0.55 * S);
    expect(beak.y).toBeLessThan(headTop.y);
    // The back is upright: the top of the head over the foot of the tail.
    expect(Math.hypot(headTop.x - tailFoot.x, headTop.z - tailFoot.z)).toBeLessThan(0.15 * S);
    // Beak and tail point opposite ways, and the legs stand apart in front of the tail.
    const dot = (a: Vec3, b: Vec3) => (a.x - tailFoot.x) * (b.x - tailFoot.x) + (a.z - tailFoot.z) * (b.z - tailFoot.z);
    expect(dot(beak, tail)).toBeLessThan(0);
    for (const l of legs) expect(dot(l, tail)).toBeLessThan(0);
    expect(Math.hypot(legs[0].x - legs[1].x, legs[0].z - legs[1].z)).toBeGreaterThan(0.4 * S);
  });

  it('closes along every crease, as real paper must', () => {
    expect(closureGap(state, motion.a1)).toBeLessThan(1e-3);
  });

  it('no paper passes through paper on the way', () => {
    expect(clashes(state, state, motion.root, [{ t: 0.999, angles: motion.a1 }])).toEqual([]);
  });

  it('the closure check sees one wrong angle, whichever crease it is on', () => {
    for (const { line } of PAJARITA.finalPose!.creases) {
      const creases = PAJARITA.finalPose!.creases.map((c) => (c.line === line ? { ...c, angle: c.angle + 10 } : c));
      expect(closureGap(state, finalMotion(state, { ...PAJARITA.finalPose!, creases }).a1)).toBeGreaterThan(1e-3);
    }
  });

  it('refuses a crease that is not folded in the finished paper', () => {
    const pose = { ...PAJARITA.finalPose!, creases: [{ line: [{ x: 0.25, y: 0.25 }, { x: 0.5, y: 0.5 }] as const, angle: 90 }] };
    expect(() => finalMotion(state, pose)).toThrow(/no folded crease/);
  });
});
