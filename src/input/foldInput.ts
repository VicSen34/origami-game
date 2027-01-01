import {
  apply,
  bisector,
  lineOnPaper,
  onPaper,
  references,
  side,
  type FoldAction,
  type Line,
  type PaperState,
  type References,
  type Sense,
  type Vec2,
} from '../fold';
import { FOLD_INPUT } from '../data/interaction';
import type { GestureTarget, Release, ScreenPoint } from './gestures';
import { snap, type Projector, type Snapped } from './snap';

/**
 * Pointer gestures → fold intents (GDD §4.1, §4.2). Two tools:
 *
 *   drag    press on the paper and drag the point to where it should land;
 *           the fold line is the perpendicular bisector. The flap follows
 *           live; release commits, releasing back at the start cancels.
 *   pencil  (Trazar) draw a line between two points, extended across the
 *           paper; then tap the side that should move.
 *
 * A press that does not start on the paper is not claimed, so the camera
 * orbits instead (a one-finger drag on the table, or two fingers anywhere).
 * Everything happens in the view frame; snapping is measured on screen.
 */

export type Tool = 'drag' | 'pencil';

/** What the player is told when a gesture does not fold (texts in es.ts, under `feedback`). */
export type Feedback = 'cancelled' | 'tooShort' | 'noPaperMoving' | 'noPaperFixed' | 'pickSide' | 'lineDiscarded';

/**
 * A manoeuvre the paper is ready for (its precondition holds): grabbing near
 * `grab` and dragging towards `target` (view frame) scrubs it (GDD §4.4).
 */
export interface ManoeuvreTrigger {
  action: FoldAction;
  after: PaperState;
  root: number;
  grab: Vec2;
  target: Vec2;
}

/** A drag counts as the manoeuvre when it heads within this angle of the target. */
const TRIGGER_COS = Math.cos(Math.PI / 4);

export interface FoldInputHost {
  /** Folding is only possible on some screens (Papel libre). */
  enabled(): boolean;
  state(): PaperState;
  tool(): Tool;
  sense(): Sense;
  readonly projector: Projector;
  /** Live preview of a candidate fold (null: show the paper at rest). */
  preview(before: PaperState, after: PaperState | null): void;
  /** Drag released: commit the previewed fold, or let it fall back. */
  endPreview(commit: FoldAction | null): void;
  /** Commit an action that was not previewed (the pencil tool's fold). */
  commit(action: FoldAction): void;
  /** Manoeuvres available on the current paper. */
  manoeuvres(): ManoeuvreTrigger[];
  /** Show a manoeuvre at progress t, following the finger. */
  scrub(m: ManoeuvreTrigger, t: number): void;
  /** The scrub ended: complete the manoeuvre (commit) or let it fall back. */
  endScrub(m: ManoeuvreTrigger, commit: boolean): void;
  /** The crease line the fold would make, the snap marker, the pencil line. */
  overlay(o: OverlayState): void;
  /** Loupe on touch: centred on a paper point, floating above a screen point. */
  loupe(at: { paper: Vec2; screen: ScreenPoint } | null): void;
  feedback(f: Feedback): void;
  haptic(): void;
}

export interface OverlayState {
  /** Segments of the crease the current fold would make, and its sense. */
  crease: { segments: { a: Vec2; b: Vec2 }[]; sense: Sense } | null;
  /** Pencil line (Trazar), across the paper. */
  pencil: { a: Vec2; b: Vec2 }[] | null;
  /** Snap markers: the grabbed point and the target. */
  markers: Vec2[];
}

const EMPTY: OverlayState = { crease: null, pencil: null, markers: [] };

type Mode =
  | { kind: 'idle' }
  /** Pressed on a manoeuvre's grab point: the first movement decides between manoeuvre and fold. */
  | { kind: 'maybeManoeuvre'; triggers: ManoeuvreTrigger[]; start: Snapped; startScreen: ScreenPoint; touch: boolean }
  | { kind: 'manoeuvre'; trigger: ManoeuvreTrigger; t: number }
  | { kind: 'drag'; start: Snapped; startScreen: ScreenPoint; touch: boolean; action: FoldAction | null; refusal: Feedback | null; snapTo: Vec2 | null }
  | { kind: 'pencil'; start: Snapped; touch: boolean; end: Snapped | null; awaiting: Line | null }
  | { kind: 'pickSide'; line: Line };

export class FoldInput implements GestureTarget {
  private mode: Mode = { kind: 'idle' };
  private refsFor: PaperState | null = null;
  private refs: References = { points: [], lines: [] };

  constructor(private readonly host: FoldInputHost) {}

  /** Drop whatever is in progress (tool switch, screen change, Esc). */
  cancel(): void {
    if (this.mode.kind === 'drag') this.host.endPreview(null);
    if (this.mode.kind === 'manoeuvre') this.host.endScrub(this.mode.trigger, false);
    this.mode = { kind: 'idle' };
    this.host.overlay(EMPTY);
    this.host.loupe(null);
  }

  /** A gesture is in progress, or a pencil line is waiting for its side. */
  get active(): boolean {
    return this.mode.kind !== 'idle';
  }

  get awaitingSide(): boolean {
    return this.mode.kind === 'pickSide';
  }

  press(p: ScreenPoint, pointerType = 'mouse'): boolean {
    if (!this.host.enabled()) return false;
    const touch = pointerType !== 'mouse';
    const start = this.grab(p, touch);
    if (!start) return false; // not on the paper: the camera gets it

    if (this.host.tool() === 'pencil' || this.mode.kind === 'pickSide') {
      // In pickSide a tap picks a side; a drag starts a new line. Decided on release / move.
      const awaiting = this.mode.kind === 'pickSide' ? this.mode.line : null;
      this.mode = { kind: 'pencil', start, touch, end: null, awaiting };
      return true;
    }
    const radius = this.radius(touch);
    const triggers = this.host.manoeuvres().filter((m) => this.screenDistanceTo(m.grab, p) <= radius);
    if (triggers.length > 0) {
      this.mode = { kind: 'maybeManoeuvre', triggers, start, startScreen: p, touch };
      return true;
    }
    this.mode = { kind: 'drag', start, startScreen: p, touch, action: null, refusal: null, snapTo: null };
    this.host.overlay({ ...EMPTY, markers: start.to === 'point' ? [start.p] : [] });
    return true;
  }

  move(p: ScreenPoint, dragging: boolean): void {
    if (!dragging) return;
    let mode = this.mode;
    if (mode.kind === 'maybeManoeuvre') mode = this.decide(mode, p);
    if (mode.kind === 'manoeuvre') return this.moveManoeuvre(mode, p);
    if (mode.kind === 'drag') this.moveDrag(mode, p);
    else if (mode.kind === 'pencil') this.movePencil(mode, p);
  }

  release(p: ScreenPoint, how: Release): void {
    const mode = this.mode;
    this.host.loupe(null);
    if (mode.kind === 'maybeManoeuvre') {
      this.mode = { kind: 'idle' };
      return;
    }
    if (mode.kind === 'manoeuvre') {
      this.mode = { kind: 'idle' };
      const done = how === 'drag' && mode.t >= 0.5;
      this.host.endScrub(mode.trigger, done);
      if (!done && how === 'drag') this.host.feedback('cancelled');
      return;
    }
    if (mode.kind === 'drag') {
      this.mode = { kind: 'idle' };
      this.host.overlay(EMPTY);
      if (how === 'cancel') return this.host.endPreview(null); // a second finger: the camera took over
      if (how !== 'drag') return this.host.endPreview(null); // a tap or hold on the paper folds nothing
      const back = Math.hypot(p.x - mode.startScreen.x, p.y - mode.startScreen.y) <= FOLD_INPUT.cancelPx;
      if (back) {
        this.host.endPreview(null);
        return this.host.feedback('cancelled');
      }
      if (!mode.action) {
        this.host.endPreview(null);
        return this.host.feedback(mode.refusal ?? 'tooShort');
      }
      return this.host.endPreview(mode.action);
    }

    if (mode.kind === 'pencil') {
      if (how === 'cancel') return this.cancel();
      if (how !== 'drag' || !mode.end) {
        // A tap: pick a side of the waiting line, if there is one.
        if (mode.awaiting) return this.pickSide(mode.awaiting, mode.start.p);
        this.mode = { kind: 'idle' };
        return;
      }
      const line: Line = { a: mode.start.p, b: mode.end.p };
      const segments = lineOnPaper(this.host.state(), line.a, line.b);
      const screenLen = this.screenDistance(line.a, line.b);
      if (segments.length === 0 || screenLen <= FOLD_INPUT.cancelPx) {
        this.cancel();
        return this.host.feedback('tooShort');
      }
      this.mode = { kind: 'pickSide', line };
      this.host.overlay({ ...EMPTY, pencil: segments });
      return this.host.feedback('pickSide');
    }
  }

  /** An unclaimed tap (off the paper). */
  tap(): void {
    if (this.mode.kind === 'pickSide') {
      this.cancel();
      this.host.feedback('lineDiscarded');
    }
  }

  orbit(): void {}
  zoom(): void {}

  // --- drag ------------------------------------------------------------------

  private moveDrag(mode: Extract<Mode, { kind: 'drag' }>, p: ScreenPoint): void {
    const state = this.host.state();
    const end = snap(p, this.references(state), this.host.projector, this.radius(mode.touch));
    if (!end) return;
    const snapTo = end.to ? end.p : null;
    if (snapTo && (!mode.snapTo || snapTo.x !== mode.snapTo.x || snapTo.y !== mode.snapTo.y)) this.host.haptic();
    mode.snapTo = snapTo;

    const sense = this.host.sense();
    const line = bisector(mode.start.p, end.p);
    // The smallest flap that can move, grabbed where the drag started (GDD §4.3); the Capas stepper offers more.
    const action: FoldAction = { kind: 'fold', line, sense, flap: { at: mode.start.p, choice: 0 } };
    const r = apply(state, action);
    mode.action = r.ok ? action : null;
    mode.refusal = r.ok ? null : r.refusal.reason === 'noPaperOnThatSide' ? (r.refusal.side === 'moving' ? 'noPaperMoving' : 'noPaperFixed') : 'tooShort';
    this.host.preview(state, r.ok ? r.state : null);

    const markers = [mode.start.p, end.p].filter((_, i) => (i === 0 ? mode.start.to === 'point' : end.to !== null));
    this.host.overlay({
      crease: r.ok ? { segments: lineOnPaper(state, line.a, line.b), sense } : null,
      pencil: null,
      markers,
    });
    if (mode.touch) this.host.loupe({ paper: end.p, screen: p });
  }

  // --- manoeuvre --------------------------------------------------------------

  /** The first movement from a grab point: towards a manoeuvre's target scrubs it, anything else folds. */
  private decide(mode: Extract<Mode, { kind: 'maybeManoeuvre' }>, p: ScreenPoint): Mode {
    const at = this.host.projector.toPaper(p);
    // From where the finger went down: near the grab point, not exactly on it.
    const from = this.host.projector.toPaper(mode.startScreen);
    let best: { trigger: ManoeuvreTrigger; cos: number } | null = null;
    if (at && from) {
      for (const trigger of mode.triggers) {
        const dir = { x: trigger.target.x - trigger.grab.x, y: trigger.target.y - trigger.grab.y };
        const drag = { x: at.x - from.x, y: at.y - from.y };
        const cos = (dir.x * drag.x + dir.y * drag.y) / (Math.hypot(dir.x, dir.y) * Math.hypot(drag.x, drag.y) || 1);
        if (cos >= TRIGGER_COS && (!best || cos > best.cos)) best = { trigger, cos };
      }
    }
    this.mode = best
      ? { kind: 'manoeuvre', trigger: best.trigger, t: 0 }
      : { kind: 'drag', start: mode.start, startScreen: mode.startScreen, touch: mode.touch, action: null, refusal: null, snapTo: null };
    return this.mode;
  }

  /** Progress follows the finger along the grab → target direction. */
  private moveManoeuvre(mode: Extract<Mode, { kind: 'manoeuvre' }>, p: ScreenPoint): void {
    const at = this.host.projector.toPaper(p);
    if (!at) return;
    const { grab, target } = mode.trigger;
    const dx = target.x - grab.x;
    const dy = target.y - grab.y;
    const t = ((at.x - grab.x) * dx + (at.y - grab.y) * dy) / (dx * dx + dy * dy);
    mode.t = Math.min(1, Math.max(0, t));
    this.host.scrub(mode.trigger, mode.t);
  }

  // --- pencil ----------------------------------------------------------------

  private movePencil(mode: Extract<Mode, { kind: 'pencil' }>, p: ScreenPoint): void {
    const state = this.host.state();
    const end = snap(p, this.references(state), this.host.projector, this.radius(mode.touch));
    if (!end) return;
    if (end.to && (!mode.end || mode.end.p.x !== end.p.x || mode.end.p.y !== end.p.y)) this.host.haptic();
    mode.end = end;
    mode.awaiting = null; // dragging draws a new line
    const markers = [mode.start, end].filter((s) => s.to !== null).map((s) => s.p);
    this.host.overlay({ crease: null, pencil: lineOnPaper(state, mode.start.p, end.p), markers });
    if (mode.touch) this.host.loupe({ paper: end.p, screen: p });
  }

  private pickSide(line: Line, at: Vec2): void {
    const s = side(line, at);
    if (Math.abs(s) < 1e-6) {
      this.mode = { kind: 'pickSide', line };
      return;
    }
    // The tapped side moves: it must be on the left of the line.
    const oriented: Line = s > 0 ? line : { a: line.b, b: line.a };
    this.mode = { kind: 'idle' };
    this.host.overlay(EMPTY);
    this.host.commit({ kind: 'fold', line: oriented, sense: this.host.sense() });
  }

  // --- helpers ---------------------------------------------------------------

  /** Where a press lands on the paper: a reference point nearby, or the paper under the pointer. Null off the paper. */
  private grab(p: ScreenPoint, touch: boolean): Snapped | null {
    const state = this.host.state();
    const s = snap(p, this.references(state), this.host.projector, this.radius(touch));
    if (!s) return null;
    if (s.to === 'point') return s;
    const raw = this.host.projector.toPaper(p);
    if (!raw || !onPaper(state, raw)) return null;
    // Starting a fold from a point on an edge is fine, but the grabbed point itself is where the finger is.
    return { p: raw, to: null };
  }

  private references(state: PaperState): References {
    if (state !== this.refsFor) {
      this.refsFor = state;
      this.refs = references(state);
    }
    return this.refs;
  }

  private radius(touch: boolean): number {
    return touch ? FOLD_INPUT.snapPx.touch : FOLD_INPUT.snapPx.mouse;
  }

  private screenDistanceTo(a: Vec2, s: ScreenPoint): number {
    const sa = this.host.projector.toScreen(a);
    return Math.hypot(sa.x - s.x, sa.y - s.y);
  }

  private screenDistance(a: Vec2, b: Vec2): number {
    const sa = this.host.projector.toScreen(a);
    const sb = this.host.projector.toScreen(b);
    return Math.hypot(sa.x - sb.x, sa.y - sb.y);
  }
}
