import { describe, expect, it } from 'vitest';
import { apply, foldFromDrag, type FoldAction } from './actions';
import { current, replay } from './history';
import { buildPath, canonicalKey, positionOf, SYMMETRIES, INVERSE } from './match';
import { SEQUENCES } from './sequences';
import { squareState } from './state';

const p = (x: number, y: number) => ({ x, y });
const key = (list: readonly FoldAction[]) => canonicalKey(current(replay(list))).key;
const centre = p(0.5, 0.5);
const corners = [p(0, 0), p(1, 0), p(1, 1), p(0, 1)].map((c) => foldFromDrag(c, centre));

describe('canonical key', () => {
  it('symmetries and their inverses compose to the identity', () => {
    const q = p(0.2, 0.7);
    SYMMETRIES.forEach((s, i) => {
      const back = SYMMETRIES[INVERSE[i]](s(q));
      expect(back.x).toBeCloseTo(q.x, 12);
      expect(back.y).toBeCloseTo(q.y, 12);
    });
  });

  it('the same paper by another route, another orientation or turned over has the same key', () => {
    const book = key([foldFromDrag(p(0, 0.5), p(1, 0.5))]);
    expect(key([foldFromDrag(p(1, 0.5), p(0, 0.5))])).toBe(book); // right onto left
    expect(key([foldFromDrag(p(0.5, 0), p(0.5, 1))])).toBe(book); // bottom onto top
    expect(key([foldFromDrag(p(0, 0.5), p(1, 0.5)), { kind: 'turnOver' }])).toBe(book);
    // Turned over, a mountain fold as the player sees it is the same fold.
    expect(key([{ kind: 'turnOver' }, { ...foldFromDrag(p(0, 0.5), p(1, 0.5)), sense: 'mountain' }])).toBe(book);
    expect(key([foldFromDrag(p(0, 0), p(1, 1))])).toBe(key([foldFromDrag(p(1, 0), p(0, 1))])); // either diagonal
  });

  it('different paper has a different key', () => {
    const book = key([foldFromDrag(p(0, 0.5), p(1, 0.5))]);
    expect(key([{ ...foldFromDrag(p(0, 0.5), p(1, 0.5)), kind: 'crease' }])).not.toBe(book);
    expect(key([])).not.toBe(key([{ ...foldFromDrag(p(0, 0.5), p(1, 0.5)), kind: 'crease' }]));
    expect(key([foldFromDrag(p(0, 0.5), p(0.9, 0.5))])).not.toBe(book); // a fold a little off
    // Valley and mountain are different objects: colour inside or outside.
    expect(key([{ ...foldFromDrag(p(0, 0.5), p(1, 0.5)), sense: 'mountain' }])).not.toBe(book);
    expect(key(corners.slice(0, 3))).not.toBe(key(corners));
  });

  it('a blintz is a blintz whatever the order of its corners', () => {
    const k = key(corners);
    expect(key([corners[2], corners[0], corners[3], corners[1]])).toBe(k);
    expect(key([corners[3], corners[2], corners[1], corners[0]])).toBe(k);
  });

  it('a manoeuvre changes the key; the stacking alone can tell papers apart', () => {
    expect(key(SEQUENCES.squash)).not.toBe(key(SEQUENCES.squash.slice(0, -1)));
    // Same creases, different stacking: two flaps of different sizes folded over each other in the other order.
    const a = [foldFromDrag(p(0, 0.5), p(0.6, 0.5)), foldFromDrag(p(1, 0.5), p(0.45, 0.5))];
    const b = [a[1], a[0]];
    expect(key(a)).not.toBe(key(b));
  });
});

describe('path graph', () => {
  const steps = [
    { action: { ...foldFromDrag(p(0, 1), p(1, 0)), kind: 'crease' as const } },
    ...corners.map((action) => ({ action, group: 'blintz' })),
    { action: { kind: 'turnOver' as const } },
  ];
  const path = buildPath(steps);

  it('knows the solution states and every partial order of a group', () => {
    expect(path.states).toHaveLength(steps.length + 1);
    // Every subset of the corners is on the path at its size (symmetric subsets share a key).
    for (let mask = 1; mask < 16; mask++) {
      const chosen = corners.filter((_, k) => mask & (1 << k));
      // The full group is also the paper after the turn-over step (turning over changes nothing).
      expect(positionOf(path, current(replay([steps[0].action, ...chosen])))).toBe(chosen.length === 4 ? 6 : 1 + chosen.length);
    }
    expect(positionOf(path, squareState())).toBe(0);
    const twoCorners = current(replay([steps[0].action, corners[3], corners[1]]));
    expect(positionOf(path, twoCorners)).toBe(3);
  });

  it('the end state, reached by another route, is on the path at the end', () => {
    // Mark the other diagonal, fold the corners in another order, turn over.
    const other = current(replay([{ ...foldFromDrag(p(0, 0), p(1, 1)), kind: 'crease' }, corners[1], corners[0], corners[3], corners[2], { kind: 'turnOver' }]));
    expect(positionOf(path, other)).toBe(steps.length);
    // Or turned over from the start, folding the corners away (mountain, as seen): the same paper.
    const away = corners.map((c) => ({ ...c, sense: 'mountain' as const }));
    const flippedRoute = current(replay([{ kind: 'turnOver' }, { ...foldFromDrag(p(0, 1), p(1, 0)), kind: 'crease', sense: 'mountain' }, ...away]));
    expect(positionOf(path, flippedRoute)).toBe(steps.length);
  });

  it('off the path is null; undoing back finds it again', () => {
    const off = apply(path.states[2], foldFromDrag(p(1, 1), p(0.6, 0.6)));
    expect(off.ok && positionOf(path, off.state)).toBeNull();
    expect(positionOf(path, path.states[2])).toBe(2);
  });
});
