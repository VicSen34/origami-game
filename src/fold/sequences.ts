import { foldFromDrag, type FoldAction } from './actions';
import type { Vec2 } from './geometry';
import type { ManoeuvreSpec } from './manoeuvre';

/**
 * Known action sequences on the unit square, used as golden states in the
 * tests and by the demo script. Drags are in the view frame: (0, 0) is the
 * bottom-left corner, y up.
 */
const p = (x: number, y: number): Vec2 => ({ x, y });
const centre = p(0.5, 0.5);

const A = p(0, 0);
const B = p(1, 0);
const M = centre;

/**
 * Test manoeuvre for milestone 4: squash one flap of a folded triangle into
 * a square. Paper corners A (0,0), B (1,0), C (1,1), D (0,1), centre M.
 *
 *   1. C onto A (diagonal): a triangle ABD, two layers
 *   2. B onto D: the triangle in half; the B half is a two-layer flap on top
 *   3. mark the flap (only) along M→P and M→Q, P = (½,0), Q = (1,½)
 *   4. squash: open the flap's layers and press its spine (B M) down onto the
 *      hinge line A M: A M and B M go flat, M P and M Q fold. The flap
 *      becomes the square A, (½,0), M, (0,½).
 */

export const SQUASH: ManoeuvreSpec = {
  id: 'test-squash',
  fold: [
    [M, p(0.5, 0)],
    [M, p(1, 0.5)],
  ],
  flat: [
    [A, M],
    [B, M],
  ],
};

export const SQUASH_SETUP: readonly FoldAction[] = [
  foldFromDrag(p(1, 1), A),
  foldFromDrag(B, p(0, 1)),
  { ...foldFromDrag(p(0.1, 0.8), p(0.1, 0.2)), kind: 'crease', flap: { at: p(0.1, 0.8), choice: 0 } },
];

/** The squash's trigger: grab the flap's tip (paper corner B) and drag it towards where it lands. */
export const SQUASH_GRAB: Vec2 = B;

/**
 * Preliminary base (square base), colour outside: mark both diagonals
 * (valley) and both midlines (mountain), then collapse. Folded: the four
 * midline halves and the two diagonal halves of the side flaps (SW, NE); the
 * front and back quadrants (NW, SE) stay flat. Of the stackings the solver
 * finds, `solution` picks the standard one (checked in golden.test.ts).
 */
export const PRELIMINARY: ManoeuvreSpec = {
  id: 'preliminary-base',
  fold: [
    [M, p(0, 0.5)],
    [M, p(1, 0.5)],
    [M, p(0.5, 0)],
    [M, p(0.5, 1)],
    [M, A],
    [M, p(1, 1)],
  ],
  flat: [],
  solution: 8,
};

export const PRELIMINARY_SETUP: readonly FoldAction[] = [
  { ...foldFromDrag(p(0, 1), B), kind: 'crease' },
  { ...foldFromDrag(A, p(1, 1)), kind: 'crease' },
  { ...foldFromDrag(p(0, 0.5), p(1, 0.5)), kind: 'crease', sense: 'mountain' },
  { ...foldFromDrag(p(0.5, 0), p(0.5, 1)), kind: 'crease', sense: 'mountain' },
];

export const SEQUENCES = {
  /** Left edge onto the right edge. */
  book: [foldFromDrag(p(0, 0.5), p(1, 0.5))],
  /** Top-left corner onto the bottom-right corner. */
  diagonal: [foldFromDrag(p(0, 1), p(1, 0))],
  /** The four corners to the centre. */
  blintz: [
    foldFromDrag(p(0, 0), centre),
    foldFromDrag(p(1, 0), centre),
    foldFromDrag(p(1, 1), centre),
    foldFromDrag(p(0, 1), centre),
  ],
  /** Mark the vertical centre line, then both side edges to it. */
  cupboard: [
    { ...foldFromDrag(p(0, 0.5), p(1, 0.5)), kind: 'crease' },
    foldFromDrag(p(0, 0.5), centre),
    foldFromDrag(p(1, 0.5), centre),
  ],
  /**
   * Four folds with a turn-over, for the renderer: in half twice (four
   * layers), a corner folded under (mountain), turn over, a corner folded
   * over (valley).
   */
  fourFolds: [
    foldFromDrag(p(0, 0.5), p(1, 0.5)),
    foldFromDrag(p(0.75, 0), p(0.75, 1)),
    foldFromDrag(p(1, 1), p(0.75, 0.75), 'mountain'),
    { kind: 'turnOver' },
    foldFromDrag(p(0, 0.5), p(0.25, 0.75)),
  ],
  /** Milestone 4's test manoeuvre: a flap squashed into a square. */
  squash: [...SQUASH_SETUP, { kind: 'manoeuvre', spec: SQUASH }],
  preliminaryBase: [...PRELIMINARY_SETUP, { kind: 'manoeuvre', spec: PRELIMINARY }],
} as const satisfies Record<string, readonly FoldAction[]>;

export type SequenceId = keyof typeof SEQUENCES;


