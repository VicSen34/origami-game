import { apply, canonicalKey, positionOf, solveManoeuvre, type FoldAction, type PaperState, type PathNode, type Sense, type Vec2 } from '../fold';
import type { FigureDef, FigureStep, LoadedFigure } from '../figures';
import { FreeFoldSession } from './freeFold';
import { fitsOf, fitted, guideFor, type Guide } from './guide';

/** A manoeuvre the player's paper is ready for. `grab` is in paper space. */
export interface NextManoeuvre {
  readonly action: FoldAction;
  readonly after: PaperState;
  readonly root: number;
  readonly grab: Vec2;
}

/**
 * Following a figure's solution (architecture §3.7). The paper is a normal
 * Papel libre session: every fold the paper allows is applied and stays.
 * After each change the paper's key is looked up on the path: found, the
 * attempt is at that position (further along, or back); not found, it is off
 * the path, and remembers the last history position that was on it.
 *
 * Disclosure (when the player is told) is up to the screen and mode; this
 * only tracks. The full attempt state machine, clock and hints are milestone 6.
 */
export class FigureAttempt {
  readonly session = new FreeFoldSession();
  /** Steps of the solution the paper represents (the furthest reached while on the path). */
  progress = 0;
  onPath = true;
  /** History cursor of the last paper that was on the path. */
  lastOnPath = 0;
  /** Halfway through a mark: folded over, and unfolding it gets further along the path. */
  marking = false;
  private manoeuvresFor: { state: PaperState; list: readonly NextManoeuvre[] } | null = null;
  private readonly listeners = new Set<(e: { advanced: boolean }) => void>();

  constructor(readonly figure: LoadedFigure) {
    this.session.onChange(() => this.update());
  }

  get steps(): readonly FigureStep[] {
    return this.figure.def.steps;
  }

  get finished(): boolean {
    return this.onPath && this.progress >= this.steps.length;
  }

  /** The step to do next, or null when finished. */
  get currentStep(): FigureStep | null {
    return this.steps[this.progress] ?? null;
  }

  onChange(listener: (e: { advanced: boolean }) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private update(): void {
    const at = positionOf(this.figure.path, this.session.state);
    const before = this.progress;
    this.marking = false;
    if (at === null) {
      this.onPath = false;
      const unfolded = apply(this.session.state, { kind: 'unfold' });
      this.marking = unfolded.ok && (positionOf(this.figure.path, unfolded.state) ?? 0) > this.progress;
    } else {
      this.onPath = true;
      this.progress = at;
      this.lastOnPath = this.session.moves;
    }
    const advanced = this.onPath && this.progress > before;
    for (const l of this.listeners) l({ advanced });
  }

  /** The paper on the path that a state is, or null. */
  private nodeOf(state: PaperState): PathNode | null {
    return this.figure.path.nodes.get(canonicalKey(state).key) ?? null;
  }

  /** What to show for the next step, with the Valle/Monte setting as it is; null off the path and when finished. */
  guide(sense: Sense): Guide | null {
    if (this.finished) return null;
    const { state } = this.session;
    if (this.marking) {
      const unfolded = apply(state, { kind: 'unfold' });
      return unfolded.ok ? { press: 'unfold', grabs: [], arrows: [], crease: null, result: unfolded.state } : null;
    }
    const node = this.nodeOf(state);
    return node && guideFor(node, this.steps, state, sense, this.nextManoeuvres());
  }

  /** The figure's display pose, fitted to the player's finished paper. */
  finalPose(): FigureDef['finalPose'] {
    const pose = this.figure.def.finalPose;
    const node = this.nodeOf(this.session.state);
    if (!this.finished || !pose || !node) return undefined;
    const map = fitsOf(node, this.session.state)[0].paper;
    const [g0, g1, g2] = pose.ground;
    return {
      creases: pose.creases.map(({ line: [a, b], angle }) => ({ line: [map(a), map(b)] as const, angle })),
      ground: [map(g0), map(g1), map(g2)],
      facing: [map(pose.facing[0]), map(pose.facing[1])],
    };
  }

  /**
   * The manoeuvres the player can do next, fitted to their paper: their paper
   * is the solution's up to a symmetry of the square, so the authored creases,
   * keyframes and grab point are carried over by it. A paper that is itself
   * symmetric takes them in every equivalent way (the head can come out on
   * either side). Every manoeuvre of the current group is offered (any order),
   * and only those that lead further along the path. None off the path (GDD
   * §4.4: never offered as a clue).
   */
  nextManoeuvres(): readonly NextManoeuvre[] {
    const { state } = this.session;
    if (this.manoeuvresFor?.state !== state) this.manoeuvresFor = { state, list: this.findManoeuvres(state) };
    return this.manoeuvresFor.list;
  }

  private findManoeuvres(state: PaperState): NextManoeuvre[] {
    const node = this.nodeOf(state);
    if (!node) return [];
    const out: NextManoeuvre[] = [];
    const seen = new Set<string>();
    for (const fit of fitsOf(node, state)) {
      for (const i of node.next) {
        const { action, grab } = this.steps[i];
        if (!grab) continue;
        const own = fitted(action, fit);
        if (own.kind !== 'manoeuvre') continue;
        // Two fits can give the same manoeuvre, and solving one is slow.
        const creases = `${segmentsKey(own.spec.fold)}|${segmentsKey(own.spec.flat)}`;
        if (seen.has(creases)) continue;
        seen.add(creases);
        const r = solveManoeuvre(state, own.spec);
        if (!r.ok || (positionOf(this.figure.path, r.state) ?? 0) <= this.progress) continue;
        out.push({ action: own, after: r.state, root: r.root, grab: fit.paper(grab) });
      }
    }
    return out;
  }
}

const segmentsKey = (segments: readonly (readonly [Vec2, Vec2])[]): string =>
  segments
    .map((s) => s.map((q) => `${q.x.toFixed(6)},${q.y.toFixed(6)}`).sort().join(' '))
    .sort()
    .join(';');
