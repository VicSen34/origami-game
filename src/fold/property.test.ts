import { describe, expect, it } from 'vitest';
import { apply, type FoldAction, type Sense } from './actions';
import { fromFOLD, toFOLD } from './foldFile';
import { canUndo, commit, createHistory, current, undo, type History } from './history';
import { checkInvariants } from './invariants';
import { references } from './references';
import { bisector, type Vec2 } from './geometry';

/** Small deterministic random generator (Park–Miller), so failures reproduce. */
function rng(seed: number): () => number {
  let s = seed % 2147483647 || 1;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

/**
 * Random but plausible actions: mostly folds whose line joins two random
 * points of the model's bounding box or, half the time, two reference points
 * (as snapped folds would be), plus creases, unfolds and turn-overs.
 */
function randomAction(h: History, random: () => number): FoldAction {
  const s = current(h);
  const roll = random();
  if (roll < 0.08) return { kind: 'turnOver' };
  if (roll < 0.16) return { kind: 'unfold' };
  const refs = references(s);
  const xs = refs.points.map((r) => r.p.x);
  const ys = refs.points.map((r) => r.p.y);
  const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  const pick = (): Vec2 =>
    random() < 0.5
      ? refs.points[Math.floor(random() * refs.points.length)].p
      : { x: box.x0 + random() * (box.x1 - box.x0), y: box.y0 + random() * (box.y1 - box.y0) };
  const sense: Sense = random() < 0.6 ? 'valley' : 'mountain';
  const kind = roll < 0.3 ? 'crease' : 'fold';
  if (random() < 0.5) {
    // A flap fold from a drag, grabbed where the drag starts.
    const start = pick();
    const end = pick();
    return { kind, line: bisector(start, end), sense, flap: { at: start, choice: Math.floor(random() * 3) } };
  }
  return { kind, line: { a: pick(), b: pick() }, sense };
}

describe('random fold sequences', () => {
  it('keep every invariant, undo exactly and survive a FOLD round trip', () => {
    let applied = 0;
    let refused = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const random = rng(seed * 7919);
      let h = createHistory();
      for (let step = 0; step < 10 && current(h).faces.length < 250; step++) {
        const action = randomAction(h, random);
        const before = current(h);
        const r = commit(h, action);
        if (!r.ok) {
          refused++;
          continue;
        }
        applied++;
        const after = current(r.history);
        const errors = checkInvariants(after);
        if (errors.length > 0) {
          throw new Error(`seed ${seed}, step ${step}, ${JSON.stringify(action)}:\n${errors.slice(0, 5).join('\n')}`);
        }
        // Undo is identity; replaying the same action gives an equal state.
        expect(current(undo(r.history))).toBe(before);
        const again = apply(before, action);
        expect(again.ok && again.state).toEqual(after);
        // FOLD export and import give back the same paper (lastFold is not part of FOLD).
        expect(fromFOLD(JSON.parse(JSON.stringify(toFOLD(after))))).toEqual({ ...after, lastFold: null });
        h = r.history;
      }
      while (canUndo(h)) h = undo(h);
    }
    expect(applied).toBeGreaterThan(800);
    expect(refused).toBeLessThan(applied);
  }, 60_000);
});
