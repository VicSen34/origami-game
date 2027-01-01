import { describe, expect, it } from 'vitest';
import { apply, foldFromDrag, type FoldAction } from './actions';
import { applyTo, type Vec2 } from './geometry';
import { canRedo, canUndo, commit, createHistory, current, redo, replay, undo, actions as historyActions } from './history';
import { checkInvariants } from './invariants';
import { SEQUENCES } from './sequences';
import { facePolygon, planeToView, showsFrontUp, squareState, type PaperState } from './state';

const p = (x: number, y: number): Vec2 => ({ x, y });

function run(list: readonly FoldAction[], start: PaperState = squareState()): PaperState {
  let s = start;
  for (const a of list) {
    const r = apply(s, a);
    if (!r.ok) throw new Error(`refused: ${r.refusal.reason}`);
    expect(checkInvariants(r.state)).toEqual([]);
    s = r.state;
  }
  return s;
}

/** Axis-aligned bounds of the folded paper in the view frame. */
function bounds(s: PaperState) {
  const pts = s.faces.flatMap((_, f) => facePolygon(s, f)).map((q) => planeToView(s, q));
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

/** Ids of the faces from the top down that cover a point (view frame). */
function stackAt(s: PaperState, q: Vec2): number[] {
  const plane = planeToView(s, q);
  const inside = (poly: Vec2[]) => {
    let sign = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const c = (b.x - a.x) * (plane.y - a.y) - (b.y - a.y) * (plane.x - a.x);
      if (Math.abs(c) < 1e-12) continue;
      if (sign === 0) sign = Math.sign(c);
      else if (Math.sign(c) !== sign) return false;
    }
    return true;
  };
  const top = s.flipped ? [...s.order] : [...s.order].reverse();
  return top.filter((f) => inside(facePolygon(s, f)));
}

describe('fold', () => {
  it('book fold: two faces, a valley crease, the left half on top showing its back', () => {
    const s = run(SEQUENCES.book);
    expect(s.faces).toHaveLength(2);
    expect(bounds(s)).toEqual({ minX: 0.5, maxX: 1, minY: 0, maxY: 1 });
    expect(s.edges.filter((e) => e.assignment === 'V')).toHaveLength(1);
    const [top, bottom] = stackAt(s, p(0.75, 0.5));
    expect(showsFrontUp(s, top)).toBe(false);
    expect(showsFrontUp(s, bottom)).toBe(true);
    // The moved half came from the left: its paper-space centre is at x < ½.
    expect(Math.max(...s.faces[top].vertices.map((v) => s.vertices[v].x))).toBeCloseTo(0.5);
  });

  it('mountain fold puts the flap underneath, with a mountain crease', () => {
    const s = run([{ ...SEQUENCES.book[0], sense: 'mountain' }]);
    const [top, bottom] = stackAt(s, p(0.75, 0.5));
    expect(showsFrontUp(s, top)).toBe(true);
    expect(showsFrontUp(s, bottom)).toBe(false);
    expect(s.edges.filter((e) => e.assignment === 'M')).toHaveLength(1);
  });

  it('the left of the line moves, so reversing it moves the other half', () => {
    const [book] = SEQUENCES.book;
    const s = run([{ ...book, line: { a: book.line.b, b: book.line.a } }]);
    expect(bounds(s)).toEqual({ minX: 0, maxX: 0.5, minY: 0, maxY: 1 });
  });

  it('a corner dragged to the centre lands exactly there', () => {
    const s = run([foldFromDrag(p(1, 0), p(0.5, 0.5))]);
    const corner = s.faces.findIndex((f) => f.vertices.includes(1));
    const landed = applyTo(s.faces[corner].transform, s.vertices[1]);
    expect(landed.x).toBeCloseTo(0.5, 14);
    expect(landed.y).toBeCloseTo(0.5, 14);
  });

  it('folds through every layer', () => {
    // Book fold, then fold the doubled rectangle in half again: four layers at every point.
    const s = run([...SEQUENCES.book, foldFromDrag(p(0.75, 1), p(0.75, 0))]);
    expect(s.faces).toHaveLength(4);
    expect(stackAt(s, p(0.75, 0.25))).toHaveLength(4);
  });

  it('refuses a line with no paper on one side, and a degenerate line', () => {
    const s = squareState();
    expect(apply(s, { kind: 'fold', line: { a: p(2, 0), b: p(2, 1) }, sense: 'valley' })).toEqual({
      ok: false,
      refusal: { reason: 'noPaperOnThatSide', side: 'fixed' },
    });
    expect(apply(s, { kind: 'fold', line: { a: p(2, 1), b: p(2, 0) }, sense: 'valley' })).toEqual({
      ok: false,
      refusal: { reason: 'noPaperOnThatSide', side: 'moving' },
    });
    // Along an existing edge: nothing beyond it to move.
    expect(apply(s, { kind: 'fold', line: { a: p(0, 1), b: p(0, 0) }, sense: 'valley' }).ok).toBe(false);
    expect(apply(s, { kind: 'fold', line: { a: p(0.3, 0.3), b: p(0.3, 0.3) }, sense: 'valley' })).toEqual({
      ok: false,
      refusal: { reason: 'invalidLine' },
    });
  });
});

describe('unfold, crease and turnOver', () => {
  it('unfold opens the last fold exactly and leaves a flat mark', () => {
    const folded = run(SEQUENCES.book);
    const r = apply(folded, { kind: 'unfold' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(checkInvariants(r.state)).toEqual([]);
    expect(bounds(r.state)).toEqual({ minX: 0, maxX: 1, minY: 0, maxY: 1 });
    expect(r.state.edges.filter((e) => e.assignment === 'F')).toHaveLength(1);
    expect(r.state.faces.every((f, i) => showsFrontUp(r.state, i) && f.transform === squareState().faces[0].transform)).toBe(true);
    expect(apply(r.state, { kind: 'unfold' })).toEqual({ ok: false, refusal: { reason: 'nothingToUnfold' } });
  });

  it('crease is a fold and an unfold', () => {
    const [book] = SEQUENCES.book;
    const viaCrease = run([{ ...book, kind: 'crease' }]);
    const viaUnfold = run([book, { kind: 'unfold' }]);
    expect(viaCrease).toEqual(viaUnfold);
  });

  it('turnOver shows the other side, mirrored, and swaps valley and mountain', () => {
    const s = run([{ kind: 'turnOver' }]);
    expect(s.flipped).toBe(true);
    expect(bounds(s)).toEqual({ minX: 0, maxX: 1, minY: 0, maxY: 1 });
    expect(stackAt(s, p(0.5, 0.5))).toEqual([0]);
    // A valley fold seen from the back is a mountain on the front.
    const folded = run(SEQUENCES.book, s);
    expect(folded.edges.filter((e) => e.assignment === 'M')).toHaveLength(1);
    expect(bounds(folded)).toEqual({ minX: 0.5, maxX: 1, minY: 0, maxY: 1 });
    // The flap is on top as the player sees it.
    const [top] = stackAt(folded, p(0.75, 0.5));
    expect(folded.faces[top].vertices.map((v) => folded.vertices[v].x).every((x) => x >= 0.5 - 1e-12)).toBe(true);
    expect(run([{ kind: 'turnOver' }], s)).toEqual(squareState());
  });

  it('unfold still works after turning over', () => {
    const s = run([...SEQUENCES.book, { kind: 'turnOver' }, { kind: 'unfold' }]);
    expect(s.edges.filter((e) => e.assignment === 'F')).toHaveLength(1);
  });
});

describe('history', () => {
  it('undo gives back the identical state; redo and new actions behave', () => {
    let h = createHistory();
    const start = current(h);
    for (const a of SEQUENCES.blintz) {
      const r = commit(h, a);
      expect(r.ok).toBe(true);
      if (r.ok) h = r.history;
    }
    const blintz = current(h);
    h = undo(h);
    h = undo(h);
    expect(canRedo(h)).toBe(true);
    h = redo(redo(h));
    expect(current(h)).toBe(blintz);
    for (let i = 0; i < 4; i++) h = undo(h);
    expect(current(h)).toBe(start);
    expect(canUndo(h)).toBe(false);
    const r = commit(h, SEQUENCES.book[0]);
    expect(r.ok && canRedo(r.history)).toBe(false);
  });

  it('a refused action leaves the history alone', () => {
    const r = commit(createHistory(), { kind: 'unfold' });
    expect(r).toEqual({ ok: false, refusal: { reason: 'nothingToUnfold' } });
  });

  it('replays deterministically from its action list', () => {
    const h = replay(SEQUENCES.blintz);
    expect(historyActions(h)).toEqual(SEQUENCES.blintz);
    expect(current(replay(historyActions(h)))).toEqual(current(h));
  });
});
