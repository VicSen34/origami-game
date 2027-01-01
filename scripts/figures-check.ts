import { apply, canonicalKey, checkInvariants, clashes, closureGap, positionOf, resolveKeyframes, solveManoeuvre, type PaperState } from '../src/fold';
import { loadFigure, type FigureDef } from '../src/figures';
import { finalMotion } from '../src/render/paperLayout';

/** Widest opening allowed along a crease of a display pose, in paper units (0.15 mm on a 15 cm sheet). */
const MAX_POSE_GAP = 1e-3;

/**
 * Headless checks for one figure (architecture §5.1): the solution replays
 * with every invariant; every step's paper is on its own path at its own
 * position; a group done in reverse order lands on the same paper; every
 * manoeuvre is solvable and its animation (with its keyframes) does not pass
 * paper through paper. Returns problems found; empty means the figure ships.
 */
export function checkFigure(def: FigureDef): string[] {
  const problems: string[] = [];
  let loaded;
  try {
    loaded = loadFigure(def);
  } catch (err) {
    return [String(err instanceof Error ? err.message : err)];
  }
  const { path } = loaded;
  const steps = def.steps;

  path.states.forEach((s, i) => {
    const errors = checkInvariants(s);
    if (errors.length) problems.push(`after step ${i}: ${errors[0]}`);
    const at = positionOf(path, s);
    if (at === null || at < i) problems.push(`after step ${i}: the paper is not on the path at ${i} (found ${at})`);
  });

  // Groups in reverse order.
  for (let i = 0; i < steps.length; ) {
    const g = steps[i].group;
    let end = i + 1;
    if (g) while (end < steps.length && steps[end].group === g) end++;
    if (end - i > 1) {
      let s: PaperState = path.states[i];
      for (let k = end - 1; k >= i; k--) {
        const r = apply(s, steps[k].action);
        if (!r.ok) {
          problems.push(`group ${g}: step ${steps[k].id} refused when done in reverse order (${r.refusal.reason})`);
          break;
        }
        s = r.state;
      }
      if (canonicalKey(s).key !== path.keys[end].key) problems.push(`group ${g}: reverse order gives different paper`);
    }
    i = end;
  }

  // Manoeuvres.
  steps.forEach((step, i) => {
    if (step.action.kind !== 'manoeuvre') return;
    const r = solveManoeuvre(path.states[i], step.action.spec);
    if (!r.ok) return problems.push(`${step.id}: manoeuvre ${r.reason} ${r.detail ?? ''}`);
    if (r.solutions > 1 && step.action.spec.solution === undefined) problems.push(`${step.id}: ${r.solutions} stackings; pick one with spec.solution`);
    const keyframes = resolveKeyframes(path.states[i], step.action.spec.keyframes ?? []);
    const bad = clashes(path.states[i], r.state, r.root, keyframes, 40);
    if (bad.length) problems.push(`${step.id}: paper passes through paper at t = ${bad.join(', ')}; add keyframes to the spec`);
  });
  // The display pose: its lines must find creases (finalMotion throws if not), it must close like real
  // paper, and opening it must not pass paper through paper.
  const pose = def.finalPose;
  if (pose) {
    const end = path.states[path.states.length - 1];
    try {
      const motion = finalMotion(end, pose);
      const gap = closureGap(end, motion.a1);
      if (gap > MAX_POSE_GAP) problems.push(`final pose: the paper opens ${gap.toFixed(4)} along a crease; the angles do not close`);
      const bad = clashes(end, end, motion.root, [{ t: 0.999, angles: motion.a1 }], 40);
      if (bad.length) problems.push(`final pose: paper passes through paper at t = ${bad.join(', ')}`);
    } catch (err) {
      problems.push(`final pose: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return problems;
}
