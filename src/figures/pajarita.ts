import { foldFromDrag, type FoldAction, type SegmentKeyframe, type Vec2 } from '../fold';
import type { FigureDef, FigureStep } from './types';

/**
 * La pajarita, by the double-blintz route the owner folds (docs/04-pajarita.md):
 * mark both diagonals, blintz, turn over, blintz again, fold in half along
 * the small square's diagonal with the pockets outside, then pull out the
 * head, the tail and the two legs from the pockets.
 *
 * Each pulled-out point is a corner of the paper hidden at the centre: its
 * little corner square (¼ of the side) opens, folded along its own diagonal
 * (the marked diagonal of the paper), and its two sides go flat. The head and
 * the tail are the two points the half fold already folded in half, so they
 * only open; the legs also fold. What sets their directions is the first
 * blintz's creases next to each point: the head keeps both folded, each leg
 * keeps the one on the tail's side, the tail opens both. So the finished
 * outline has the beak and the tail opposite each other and the legs between.
 *
 * Coordinates are paper space for the manoeuvres; the solution's drags are in
 * the view frame of this route (the paper is turned over at step 7).
 */
const p = (x: number, y: number): Vec2 => ({ x, y });
const centre = p(0.5, 0.5);
type Seg = readonly [Vec2, Vec2];
const manoeuvre = (id: string, fold: Seg[], flat: Seg[], keyframes?: SegmentKeyframe[]): FoldAction => ({
  kind: 'manoeuvre',
  spec: { id, fold, flat, keyframes },
});
const PI = Math.PI;

const corners = (group: string, from: readonly (readonly [string, Vec2])[], text: FigureStep['text'], hint: FigureStep['hint']): FigureStep[] =>
  from.map(([id, q]) => ({ id, action: foldFromDrag(q, centre), group, text, hint }));

/** One leg: pata1 as written, pata2 its mirror image across the head–tail diagonal. */
const leg = (id: 'pata1' | 'pata2', m: (q: Vec2) => Vec2): FigureStep => {
  const seg = (a: Vec2, b: Vec2): Seg => [m(a), m(b)];
  const v = p(0.25, 0.25);
  const side1 = seg(v, p(0.25, 0));
  const side2 = seg(v, p(0, 0.25));
  const blintz = seg(v, p(0.5, 0));
  const spine = seg(v, p(0, 0));
  return {
    id,
    // Moving all four creases at once sweeps the leg through the other half of the body
    // (check:figures); one after another it comes out clean: the corner square's two sides
    // open, the blintz crease flattens, then the leg folds along its diagonal.
    action: manoeuvre(id, [spine], [side2, blintz, side1], [
      { t: 0.25, angles: [[...side1, PI], [...side2, 0], [...blintz, PI], [...spine, 0]] },
      { t: 0.5, angles: [[...side1, 0], [...side2, 0], [...blintz, PI], [...spine, 0]] },
      { t: 0.75, angles: [[...side1, 0], [...side2, 0], [...blintz, 0], [...spine, 0]] },
    ]),
    grab: m(p(0, 0)),
    group: 'patas',
    checkpoint: true,
    text: 'figures.pajarita.legs',
    hint: 'figures.pajarita.legsHint',
  };
};

export const PAJARITA: FigureDef = {
  id: 'pajarita',
  version: 2,
  name: 'figures.pajarita.name',
  level: 'principiante',
  paper: { front: 0xc8423a },
  steps: [
    {
      id: 'diagonal1',
      action: { ...foldFromDrag(p(0, 1), p(1, 0)), kind: 'crease' },
      group: 'diagonales',
      text: 'figures.pajarita.diagonals',
      hint: 'figures.pajarita.diagonalsHint',
    },
    {
      id: 'diagonal2',
      action: { ...foldFromDrag(p(0, 0), p(1, 1)), kind: 'crease' },
      group: 'diagonales',
      text: 'figures.pajarita.diagonals',
      hint: 'figures.pajarita.diagonalsHint',
    },
    ...corners(
      'blintz1',
      [
        ['esquina1', p(0, 0)],
        ['esquina2', p(1, 0)],
        ['esquina3', p(1, 1)],
        ['esquina4', p(0, 1)],
      ],
      'figures.pajarita.blintz',
      'figures.pajarita.blintzHint',
    ),
    { id: 'vuelta', action: { kind: 'turnOver' }, checkpoint: true, text: 'figures.pajarita.turnOver', hint: 'figures.pajarita.turnOverHint' },
    ...corners(
      'blintz2',
      [
        ['esquina5', p(0.5, 0)],
        ['esquina6', p(1, 0.5)],
        ['esquina7', p(0.5, 1)],
        ['esquina8', p(0, 0.5)],
      ],
      'figures.pajarita.blintzAgain',
      'figures.pajarita.blintzAgainHint',
    ),
    {
      id: 'mitad',
      // Mountain: the pockets stay outside. As a valley the tail has nowhere to go.
      action: foldFromDrag(p(0.25, 0.75), p(0.75, 0.25), 'mountain'),
      checkpoint: true,
      text: 'figures.pajarita.half',
      hint: 'figures.pajarita.halfHint',
    },
    {
      id: 'cabeza',
      action: manoeuvre('cabeza', [], [
        [p(0.75, 0.25), p(1, 0.25)],
        [p(0.75, 0.25), p(0.75, 0)],
      ]),
      grab: p(1, 0),
      text: 'figures.pajarita.head',
      hint: 'figures.pajarita.headHint',
    },
    {
      id: 'cola',
      action: manoeuvre(
        'cola',
        [],
        [
          [p(0.25, 0.75), p(0, 0.75)],
          [p(0.25, 0.75), p(0.25, 1)],
          [p(0.25, 0.75), p(0, 0.5)],
          [p(0.25, 0.75), p(0.5, 1)],
        ],
        // All four at once pass paper through paper: first the blintz creases open, then the point unfolds.
        [{ t: 0.5, angles: [[p(0.25, 0.75), p(0, 0.5), 0], [p(0.25, 0.75), p(0.5, 1), 0], [p(0.25, 0.75), p(0, 0.75), PI], [p(0.25, 0.75), p(0.25, 1), PI]] }],
      ),
      grab: p(0, 1),
      text: 'figures.pajarita.tail',
      hint: 'figures.pajarita.tailHint',
    },
    leg('pata1', (q) => q),
    leg('pata2', (q) => p(1 - q.y, 1 - q.x)),
  ],
  /**
   * Standing like the owner's pajarita and the EMOZ sculpture (photos in
   * pajarita/): it rests on the tips of both legs and the foot of the tail, the line
   * head – centre – tail foot is upright at the back, and the beak looks
   * forward. With every face flat, how far the back opens (150°) decides all
   * the other angles (docs/04-pajarita.md): they cannot be changed one by one.
   */
  finalPose: {
    creases: [
      // The back, from the top of the head to the tip of the tail, and the head's upper edge.
      { line: [p(0.75, 0.25), p(0, 1)], angle: 150.05 },
      { line: [p(1, 0), p(0.75, 0.25)], angle: 111.78 },
      // The inside of the head.
      { line: [p(0.75, 0.25), p(0.5, 0)], angle: 158.58 },
      { line: [p(0.75, 0.25), p(1, 0.5)], angle: 158.58 },
      // The body, on the head's side and on the tail's side.
      { line: [p(0.25, 0.25), p(0.75, 0.25)], angle: 130.92 },
      { line: [p(0.75, 0.75), p(0.75, 0.25)], angle: 130.92 },
      { line: [p(0.25, 0.25), p(0.25, 0.75)], angle: 158.58 },
      { line: [p(0.75, 0.75), p(0.25, 0.75)], angle: 158.58 },
      // The legs: their front edge, and the crease that keeps them on the tail's side.
      { line: [p(0, 0), p(0.25, 0.25)], angle: 158.58 },
      { line: [p(1, 1), p(0.75, 0.75)], angle: 158.58 },
      { line: [p(0.25, 0.25), p(0, 0.5)], angle: 130.92 },
      { line: [p(0.75, 0.75), p(0.5, 1)], angle: 130.92 },
    ],
    ground: [p(0, 0), p(1, 1), p(0.25, 0.75)],
    facing: [p(0, 1), p(1, 0)],
  },
};
