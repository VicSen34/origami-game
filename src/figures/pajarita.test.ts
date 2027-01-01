import { describe, expect, it } from 'vitest';
import { applyTo, clashes, closureGap, foldFromDrag, resolveKeyframes, SYMMETRIES, type FoldAction, type Vec2 } from '../fold';
import { FigureAttempt } from '../game/attempt';
import { finalMotion, finalPoseLayout } from '../render/paperLayout';
import { loadFigure } from './load';
import { PAJARITA } from './pajarita';

const p = (x: number, y: number) => ({ x, y });

/** Where a corner of the paper is in the plane. */
function cornerAt(a: FigureAttempt, c: { x: number; y: number }) {
  const s = a.session.state;
  const v = s.vertices.findIndex((q) => q.x === c.x && q.y === c.y);
  const f = s.faces.find((face) => face.vertices.includes(v))!;
  return applyTo(f.transform, s.vertices[v]);
}

describe('pajarita', () => {
  const figure = loadFigure(PAJARITA);

  it('is folded start to finish by playing it, the manoeuvres from the drag triggers', () => {
    const a = new FigureAttempt(figure);
    for (const step of PAJARITA.steps) {
      if (a.finished) break;
      if (step.action.kind === 'manoeuvre') {
        const offered = a.nextManoeuvres();
        expect(offered.length).toBeGreaterThan(0);
        a.session.apply(offered[0].action);
      } else {
        a.session.apply(step.action);
      }
      expect(a.onPath).toBe(true);
    }
    expect(a.finished).toBe(true);
    // The outline of the bird: from the centre, half a side long each, the beak and the
    // tail opposite each other and both legs together between them.
    const from = (c: Vec2) => ({ x: cornerAt(a, c).x - 0.5, y: cornerAt(a, c).y - 0.5 });
    const [beak, tail, leg1, leg2] = [p(1, 0), p(0, 1), p(0, 0), p(1, 1)].map(from);
    for (const q of [beak, tail, leg1, leg2]) expect(Math.hypot(q.x, q.y)).toBeCloseTo(0.5, 9);
    const dot = (u: Vec2, v: Vec2) => u.x * v.x + u.y * v.y;
    expect(dot(beak, tail)).toBeCloseTo(-0.25, 9);
    expect(dot(leg1, leg2)).toBeCloseTo(0.25, 9);
    expect(dot(leg1, beak)).toBeCloseTo(0, 9);
  });

  it('the legs come out in either order, and both are offered together', () => {
    const a = new FigureAttempt(figure);
    const legs = PAJARITA.steps.findIndex((s) => s.id === 'pata1');
    for (const step of PAJARITA.steps.slice(0, legs)) {
      if (step.action.kind === 'manoeuvre') a.session.apply(a.nextManoeuvres()[0].action);
      else a.session.apply(step.action);
    }
    const clean = (m: ReturnType<FigureAttempt['nextManoeuvres']>[number]) => {
      const before = a.session.state;
      const keyframes = m.action.kind === 'manoeuvre' ? (m.action.spec.keyframes ?? []) : [];
      return clashes(before, m.after, m.root, resolveKeyframes(before, keyframes)).length === 0;
    };
    const offered = a.nextManoeuvres();
    expect(offered).toHaveLength(2);
    expect(offered.every(clean)).toBe(true);
    a.session.apply(offered[1].action); // the second leg first
    expect(a.onPath).toBe(true);
    const [last] = a.nextManoeuvres();
    expect(clean(last)).toBe(true);
    a.session.apply(last.action);
    expect(a.finished).toBe(true);
  });

  it('the half fold can be done by turning over and folding a valley', () => {
    const a = new FigureAttempt(figure);
    const half = PAJARITA.steps.findIndex((s) => s.id === 'mitad');
    for (const step of PAJARITA.steps.slice(0, half)) a.session.apply(step.action);
    a.session.apply({ kind: 'turnOver' });
    a.session.apply(foldFromDrag(p(0.75, 0.75), p(0.25, 0.25)));
    expect(a.currentStep?.id).toBe('cabeza');
  });

  it('stands in the same pose whichever way round the paper was folded', () => {
    const flip = (q: Vec2) => p(1 - q.x, q.y);
    const end = figure.path.states[figure.path.states.length - 1];
    for (const [i, turn] of SYMMETRIES.entries()) {
      const a = new FigureAttempt(figure);
      for (const { action } of PAJARITA.steps) {
        if (action.kind === 'manoeuvre') a.session.apply(a.nextManoeuvres()[0].action);
        else if (action.kind === 'fold' || action.kind === 'crease') {
          // Lines are in the view frame, which is mirrored while the paper is turned over.
          const m = a.session.state.flipped ? (q: Vec2) => flip(turn(flip(q))) : turn;
          const [l0, l1] = [m(action.line.a), m(action.line.b)];
          a.session.apply({ ...action, line: i < 4 ? { a: l0, b: l1 } : { a: l1, b: l0 } }); // mirrors swap the moving side
        } else a.session.apply(action);
      }
      expect(a.finished).toBe(true);
      const { state } = a.session;
      const motion = finalMotion(state, a.finalPose()!);
      expect(closureGap(state, motion.a1)).toBeLessThan(1e-3);
      // Same shape: the four points stand as high, and as far apart, as in the solution's own pose.
      const standing = (s: typeof state, m: typeof motion) => {
        const layout = finalPoseLayout(m, 1);
        const spots = [p(1, 0), p(0, 1), p(0, 0), p(1, 1)].map((c) => {
          const v = s.vertices.findIndex((q) => Math.hypot(q.x - c.x, q.y - c.y) < 1e-9);
          const panel = layout.panels.find((q) => s.faces[q.face].vertices.includes(v))!;
          return panel.points[s.faces[panel.face].vertices.indexOf(v)];
        });
        const apart = spots.flatMap((u, k) => spots.slice(k + 1).map((w) => Math.hypot(u.x - w.x, u.y - w.y, u.z - w.z)));
        return [...spots.map((q) => q.y).sort((u, w) => u - w), ...apart.sort((u, w) => u - w)];
      };
      const own = standing(state, motion);
      // Within the drawn thickness of the layers.
      standing(end, finalMotion(end, PAJARITA.finalPose!)).forEach((d, k) => expect(Math.abs(own[k] - d)).toBeLessThan(0.002));
    }
  });

  it('a mirrored route is accepted, manoeuvres included', () => {
    const a = new FigureAttempt(figure);
    const mirror = SYMMETRIES[4];
    for (const step of PAJARITA.steps) {
      const action: FoldAction = step.action;
      if (action.kind === 'manoeuvre') {
        const [m] = a.nextManoeuvres();
        a.session.apply(m.action);
      } else if (action.kind === 'fold' || action.kind === 'crease') {
        a.session.apply({ ...action, line: { a: mirror(action.line.b), b: mirror(action.line.a) } });
      } else {
        a.session.apply(action);
      }
      expect(a.onPath).toBe(true);
    }
    expect(a.finished).toBe(true);
  });

  it('a wrong fold in the middle stays off the path, and undo finds the way back', () => {
    const a = new FigureAttempt(figure);
    for (const step of PAJARITA.steps.slice(0, 7)) a.session.apply(step.action);
    const progress = a.progress;
    a.session.apply(foldFromDrag(p(0.5, 0), p(0.5, 0.45))); // short of the centre
    expect(a.onPath).toBe(false);
    a.session.apply(foldFromDrag(p(1, 0.5), p(0.5, 0.5))); // carry on on top of it
    expect(a.onPath).toBe(false);
    a.session.undo();
    a.session.undo();
    expect(a.onPath).toBe(true);
    expect(a.progress).toBe(progress);
  });
});
