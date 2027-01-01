/**
 * Timing of paper animations (GDD §8: animations ≤ 350 ms, and they count
 * towards the clock; a manoeuvre's collapse is longer so it can be followed,
 * and in play it is driven by the finger anyway). Easing is a critically damped spring, normalised
 * to land exactly at the end.
 */
export const PAPER_ANIMATION = {
  /** A fold or unfold: the flap turns half a circle. A crease plays it twice (out and back). */
  foldMs: 350,
  /** A dragged flap, held over, settling down when released. */
  settleMs: 160,
  /** A manoeuvre played by a button or undo (a scrubbed one follows the finger). */
  manoeuvreMs: 600,
  /** A finished figure opening into its display pose. */
  finalPoseMs: 1400,
  /** The sheet turning over. */
  turnOverMs: 350,
  /** Spring stiffness of the easing curve: higher settles sooner. */
  springK: 6,
} as const;
