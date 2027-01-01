import { apply, resolveKeyframes, solveManoeuvre, type FoldAction, type PaperState } from '../fold';
import { PAPER_ANIMATION } from '../data/animation';
import { FOLD_INPUT } from '../data/interaction';
import {
  finalMotion,
  finalPoseLayout,
  foldMotion,
  foldPose,
  poseMotion,
  posePose,
  staticLayout,
  turnOverPose,
  type FinalMotion,
  type FinalPoseInput,
  type FoldMotion,
  type Layout,
  type PoseMotion,
} from './paperLayout';
import type { PaperMesh } from './paperMesh';

/**
 * Plays the paper from one state to the next (architecture §4.2). Only the
 * renderer knows about in-between poses; the engine state changes once.
 *
 * Every action becomes one or more segments:
 *   fold      the flap turns over (0 → 1), drawn from the state after it
 *   unfold    the last fold played backwards (1 → 0), from the state before
 *   crease    fold out and back
 *   turnOver  the sheet turns about its vertical centre line
 * Undo plays the same segments in reverse. Transitions queue, so quick
 * presses play one after another.
 */

type Segment =
  | { kind: 'fold'; motion: FoldMotion; from: number; to: number; ms: number; creases: PaperState }
  | { kind: 'turn'; base: Layout; from: number; to: number; ms: number; creases: PaperState }
  | { kind: 'pose'; motion: PoseMotion; from: number; to: number; ms: number; creases: PaperState }
  | { kind: 'final'; motion: FinalMotion; from: number; to: number; ms: number; creases: PaperState };

function layoutOf(segment: Segment, t: number): Layout {
  switch (segment.kind) {
    case 'fold':
      return foldPose(segment.motion, t);
    case 'turn':
      return turnOverPose(segment.base, t);
    case 'pose':
      return posePose(segment.motion, t);
    case 'final':
      return finalPoseLayout(segment.motion, t);
  }
}

interface Transition {
  segments: Segment[];
  target: PaperState;
  /** Stay on the last pose instead of the resting layout (a finished figure's display pose). */
  hold?: boolean;
}

/** Critically damped spring, normalised to reach exactly 1 at u = 1. */
export function springEase(u: number, k: number = PAPER_ANIMATION.springK): number {
  const raw = (x: number) => 1 - (1 + k * x) * Math.exp(-k * x);
  return raw(Math.min(Math.max(u, 0), 1)) / raw(1);
}

/** Segments that play `action` from `before` to `after`. */
export function segmentsFor(before: PaperState, after: PaperState, action: FoldAction): Segment[] {
  const { foldMs, turnOverMs } = PAPER_ANIMATION;
  switch (action.kind) {
    case 'fold':
      return [{ kind: 'fold', motion: foldMotion(after), from: 0, to: 1, ms: foldMs, creases: after }];
    case 'unfold':
      return [{ kind: 'fold', motion: foldMotion(before), from: 1, to: 0, ms: foldMs, creases: before }];
    case 'crease': {
      const mid = apply(before, { ...action, kind: 'fold' });
      if (!mid.ok) return [];
      const motion = foldMotion(mid.state);
      return [
        { kind: 'fold', motion, from: 0, to: 1, ms: foldMs, creases: mid.state },
        { kind: 'fold', motion, from: 1, to: 0, ms: foldMs, creases: after },
      ];
    }
    case 'turnOver':
      return [{ kind: 'turn', base: staticLayout(before), from: 0, to: 1, ms: turnOverMs, creases: before }];
    case 'manoeuvre': {
      const r = solveManoeuvre(before, action.spec);
      if (!r.ok) return [];
      const keyframes = resolveKeyframes(before, action.spec.keyframes ?? []);
      return [{ kind: 'pose', motion: poseMotion(before, after, r.root, keyframes), from: 0, to: 1, ms: PAPER_ANIMATION.manoeuvreMs, creases: after }];
    }
  }
}

export class PaperPlayer {
  private readonly queue: Transition[] = [];
  private elapsed = 0;
  /** A fold being dragged (drawn held over) or a manoeuvre being scrubbed: not committed. */
  private previewing:
    | { kind: 'fold'; before: PaperState; after: PaperState | null; motion: FoldMotion | null }
    | { kind: 'pose'; before: PaperState; after: PaperState; motion: PoseMotion; t: number }
    | null = null;
  private poseFor: { after: PaperState; motion: PoseMotion } | null = null;
  private motionFor: { after: PaperState; motion: FoldMotion } | null = null;

  constructor(private readonly paper: PaperMesh) {}

  /** Show a state at rest, dropping any queued animation. */
  show(state: PaperState): void {
    this.queue.length = 0;
    this.elapsed = 0;
    this.rest(state);
  }

  /**
   * Live preview while dragging (architecture §4.2): the candidate fold's
   * flap held over at FOLD_INPUT.holdT, or the paper at rest when there is no
   * valid candidate. Finishes any queued animation first.
   */
  preview(before: PaperState, after: PaperState | null): void {
    if (this.queue.length > 0) this.finish();
    if (!after) {
      this.previewing = { kind: 'fold', before, after: null, motion: null };
      this.rest(before);
      return;
    }
    if (this.motionFor?.after !== after) this.motionFor = { after, motion: foldMotion(after) };
    const motion = this.motionFor.motion;
    this.previewing = { kind: 'fold', before, after, motion };
    this.paper.setCreases(before);
    this.paper.setLayout(foldPose(motion, FOLD_INPUT.holdT));
  }

  /** A manoeuvre scrubbed by a drag (GDD §4.4): drawn at progress t, not committed. */
  scrub(before: PaperState, after: PaperState, root: number, t: number, action?: FoldAction): void {
    if (this.queue.length > 0) this.finish();
    if (this.poseFor?.after !== after) {
      const keyframes = action?.kind === 'manoeuvre' ? resolveKeyframes(before, action.spec.keyframes ?? []) : [];
      this.poseFor = { after, motion: poseMotion(before, after, root, keyframes) };
    }
    const motion = this.poseFor.motion;
    this.previewing = { kind: 'pose', before, after, motion, t };
    this.paper.setCreases(after);
    this.paper.setLayout(posePose(motion, t));
  }

  /** The drag ended: settle the held flap down (commit) or let it fall back (cancel). */
  endPreview(commit: boolean): void {
    const p = this.previewing;
    this.previewing = null;
    if (!p) return;
    if (p.kind === 'pose') {
      const ms = PAPER_ANIMATION.manoeuvreMs * Math.max(0.3, commit ? 1 - p.t : p.t);
      const segment: Segment = { kind: 'pose', motion: p.motion, from: p.t, to: commit ? 1 : 0, ms, creases: p.after };
      this.queue.push({ segments: [segment], target: commit ? p.after : p.before });
      return;
    }
    if (!p.after || !p.motion) return this.rest(p.before);
    const { foldMs, settleMs } = PAPER_ANIMATION;
    const segment: Segment = commit
      ? { kind: 'fold', motion: p.motion, from: FOLD_INPUT.holdT, to: 1, ms: settleMs, creases: p.after }
      : { kind: 'fold', motion: p.motion, from: FOLD_INPUT.holdT, to: 0, ms: foldMs, creases: p.before };
    this.queue.push({ segments: [segment], target: commit ? p.after : p.before });
  }

  /** After everything queued, open the paper into a figure's display pose and stay there. */
  playFinal(state: PaperState, pose: FinalPoseInput): void {
    const motion = finalMotion(state, pose);
    this.queue.push({ segments: [{ kind: 'final', motion, from: 0, to: 1, ms: PAPER_ANIMATION.finalPoseMs, creases: state }], target: state, hold: true });
  }

  /** Jump every queued animation to its end. */
  finish(): void {
    const last = this.queue[this.queue.length - 1];
    this.queue.length = 0;
    this.elapsed = 0;
    if (last) this.rest(last.target);
  }

  /** The state shown once everything queued has played. */
  get settled(): PaperState | null {
    return this.queue[this.queue.length - 1]?.target ?? null;
  }

  /** Queue the animation of `action` from `before` to `after`, or backwards (undo) when `reverse`. */
  play(before: PaperState, after: PaperState, action: FoldAction, reverse = false): void {
    let segments = segmentsFor(before, after, action);
    if (reverse) segments = segments.reverse().map((s) => ({ ...s, from: s.to, to: s.from }));
    this.queue.push({ segments, target: reverse ? before : after });
  }

  get busy(): boolean {
    return this.queue.length > 0;
  }

  /** Advance by dt seconds and pose the mesh. Returns true while still animating. */
  update(dt: number): boolean {
    const transition = this.queue[0];
    if (!transition) return false;
    this.elapsed += dt * 1000;

    // Skip whole segments the elapsed time has passed.
    let last: Segment | null = null;
    while (transition.segments.length > 0 && this.elapsed >= transition.segments[0].ms) {
      this.elapsed -= transition.segments[0].ms;
      last = transition.segments.shift()!;
    }
    const segment = transition.segments[0];
    if (!segment) {
      this.queue.shift();
      this.elapsed = 0;
      if (transition.hold && last) this.paper.setLayout(layoutOf(last, last.to));
      else this.rest(transition.target);
      return this.queue.length > 0;
    }

    const t = segment.from + (segment.to - segment.from) * springEase(this.elapsed / segment.ms);
    this.paper.setCreases(segment.creases);
    this.paper.setLayout(layoutOf(segment, t));
    return true;
  }

  private rest(state: PaperState): void {
    this.paper.setCreases(state);
    this.paper.setLayout(staticLayout(state));
  }
}
