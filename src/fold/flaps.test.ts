import { describe, expect, it } from 'vitest';
import { apply, flapOptionCount, foldFromDrag, type FoldAction, type LineAction } from './actions';
import { current, replay } from './history';
import { checkInvariants } from './invariants';
import { SEQUENCES } from './sequences';
import type { PaperState } from './state';

const p = (x: number, y: number) => ({ x, y });
const blintz = () => current(replay(SEQUENCES.blintz));

function ok(s: PaperState, a: FoldAction): PaperState {
  const r = apply(s, a);
  if (!r.ok) throw new Error(r.refusal.reason);
  expect(checkInvariants(r.state)).toEqual([]);
  return r.state;
}

describe('flap folds', () => {
  // On a blintz, fold the tip of the bottom-left flap back out (line x + y = 0.75).
  const tipBack = (choice: number): LineAction & { kind: 'fold' } => ({ ...foldFromDrag(p(0.45, 0.45), p(0.3, 0.3)), flap: { at: p(0.45, 0.45), choice } });

  it('the smallest flap is the single layer grabbed; all layers is the last choice', () => {
    const s = blintz();
    expect(flapOptionCount(s, tipBack(0))).toBeGreaterThanOrEqual(2);
    const one = ok(s, tipBack(0));
    expect(one.lastFold!.moved).toHaveLength(1);
    const all = ok(s, tipBack(99));
    const plain = ok(s, { ...tipBack(0), flap: undefined });
    expect(all).toEqual(plain);
    expect(all.lastFold!.moved.length).toBeGreaterThan(1);
  });

  it('faces the line crosses but that do not move are not creased or split', () => {
    const s = blintz();
    const one = ok(s, tipBack(0));
    // Only the grabbed flap gained a face (its tip); every other face is as it was.
    expect(one.faces).toHaveLength(s.faces.length + 1);
    expect(one.edges.filter((e) => e.assignment === 'F')).toHaveLength(0);
    // No reference point appears where an unmoved face was crossed.
    const used = new Set(one.faces.flatMap((f) => f.vertices));
    const added = [...used].filter((v) => v >= s.vertices.length);
    expect(added).toHaveLength(2); // the two ends of the new crease
  });

  it('unfold and crease work on flaps', () => {
    const s = blintz();
    const folded = ok(s, tipBack(0));
    const opened = ok(folded, { kind: 'unfold' });
    expect(opened.edges.filter((e) => e.assignment === 'F')).toHaveLength(1);
    ok(s, { ...tipBack(0), kind: 'crease' });
  });

  it('a second blintz folds on top of the first, then each new flap folds on its own', () => {
    let s = blintz();
    // All layers: the outer corners (old edge midpoints) to the centre.
    for (const c of [p(0.5, 0), p(1, 0.5), p(0.5, 1), p(0, 0.5)]) s = ok(s, foldFromDrag(c, p(0.5, 0.5)));
    expect(s.faces.length).toBeGreaterThan(5);
    // The tip of one flap of the second blintz (the one from the bottom edge) folded back down.
    const at = p(0.5, 0.42);
    const r = apply(s, { ...foldFromDrag(at, p(0.5, 0.3)), flap: { at, choice: 0 } });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(checkInvariants(r.state)).toEqual([]);
      expect(r.state.lastFold!.moved.length).toBeLessThan(s.faces.length / 2);
    }
  });

  it('a mountain fold of the top layer has to take everything under it', () => {
    const s = blintz();
    const a = { ...tipBack(0), sense: 'mountain' as const };
    const r = ok(s, a);
    // The base under the flap goes too.
    expect(r.lastFold!.moved.length).toBeGreaterThan(1);
  });
});
