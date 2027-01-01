import { GESTURE } from '../data/interaction';

/** CSS pixels relative to the canvas's top-left corner. */
export interface ScreenPoint {
  x: number;
  y: number;
}

/**
 * How a claimed press ended:
 *   tap     quick press and release that barely moved
 *   drag    moved past the tap distance
 *   hold    stayed put but outlasted a tap
 *   cancel  interrupted (second finger, lost capture)
 */
export type Release = 'tap' | 'drag' | 'hold' | 'cancel';

/** What the recogniser drives. Every call is in canvas CSS pixels. */
export interface GestureTarget {
  /**
   * A primary press began. Return true to claim it for the active tool, in
   * which case moves and the release are reported to the tool. Return false
   * and a drag orbits the camera instead (a tap is still reported).
   */
  press(p: ScreenPoint, pointerType?: string): boolean;
  /** Pointer moved during a claimed press. `dragging` is false until it passes the tap distance. */
  move(p: ScreenPoint, dragging: boolean): void;
  /** A claimed press ended. */
  release(p: ScreenPoint, how: Release): void;
  /** An unclaimed press ended as a tap. */
  tap(p: ScreenPoint): void;
  orbit(dxPx: number, dyPx: number): void;
  /** factor > 1 zooms out. */
  zoom(factor: number): void;
}

type Mode =
  | { kind: 'idle' }
  | { kind: 'single'; id: number; start: ScreenPoint; last: ScreenPoint; t0: number; claimed: boolean; dragging: boolean }
  | { kind: 'pinch'; distance: number; mid: ScreenPoint }
  /** Right or middle mouse button: always orbits. */
  | { kind: 'mouse-orbit'; id: number; last: ScreenPoint }
  /** A pinch lost a finger; ignore the rest until every finger lifts. */
  | { kind: 'spent' };

/**
 * One recogniser for mouse, pen and touch, on Pointer Events:
 *
 *   press and release on the spot, quickly    tap
 *   drag from a press the tool claimed        tool drag (fold, draw a crease)
 *   drag from an unclaimed press              orbit
 *   right or middle mouse drag                orbit
 *   wheel, or two-finger pinch                zoom (two-finger drag also orbits)
 *
 * Nothing moves until a press passes the tap distance, so a tap never orbits
 * or folds. Copied from physics-game; in origami the paper claims presses
 * that start on it (from milestone 3) and the table does not (GDD §4.1).
 */
export class GestureRecognizer {
  private readonly pointers = new Map<number, ScreenPoint>();
  private mode: Mode = { kind: 'idle' };

  constructor(
    private readonly el: HTMLElement,
    private readonly target: GestureTarget,
  ) {
    el.addEventListener('pointerdown', this.onDown);
    el.addEventListener('pointermove', this.onMove);
    el.addEventListener('pointerup', this.onUp);
    el.addEventListener('pointercancel', this.onUp);
    el.addEventListener('lostpointercapture', this.onUp);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    el.addEventListener('contextmenu', this.onContextMenu);
  }

  dispose(): void {
    this.el.removeEventListener('pointerdown', this.onDown);
    this.el.removeEventListener('pointermove', this.onMove);
    this.el.removeEventListener('pointerup', this.onUp);
    this.el.removeEventListener('pointercancel', this.onUp);
    this.el.removeEventListener('lostpointercapture', this.onUp);
    this.el.removeEventListener('wheel', this.onWheel);
    this.el.removeEventListener('contextmenu', this.onContextMenu);
  }

  private point(e: PointerEvent | WheelEvent): ScreenPoint {
    const rect = this.el.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private onDown = (e: PointerEvent): void => {
    e.preventDefault();
    const p = this.point(e);
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic or already-ended pointers cannot be captured; tracking still works.
    }

    if (e.pointerType === 'mouse' && e.button !== 0) {
      if (this.mode.kind === 'idle') this.mode = { kind: 'mouse-orbit', id: e.pointerId, last: p };
      return;
    }

    this.pointers.set(e.pointerId, p);
    const mode = this.mode;
    if (this.pointers.size === 1 && mode.kind === 'idle') {
      const claimed = this.target.press(p, e.pointerType);
      this.mode = { kind: 'single', id: e.pointerId, start: p, last: p, t0: e.timeStamp, claimed, dragging: false };
    } else if (this.pointers.size === 2 && (mode.kind === 'single' || mode.kind === 'idle')) {
      if (mode.kind === 'single' && mode.claimed) this.target.release(mode.last, 'cancel');
      this.mode = { kind: 'pinch', ...this.pinchState() };
    }
  };

  private onMove = (e: PointerEvent): void => {
    const p = this.point(e);
    const mode = this.mode;

    if (mode.kind === 'mouse-orbit') {
      if (e.pointerId !== mode.id) return;
      this.target.orbit(p.x - mode.last.x, p.y - mode.last.y);
      mode.last = p;
      return;
    }
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.set(e.pointerId, p);

    if (mode.kind === 'single' && e.pointerId === mode.id) {
      if (!mode.dragging && Math.hypot(p.x - mode.start.x, p.y - mode.start.y) > GESTURE.tapPx) {
        mode.dragging = true;
        mode.last = p; // start orbiting from here, without a jump
      }
      if (mode.claimed) this.target.move(p, mode.dragging);
      else if (mode.dragging) this.target.orbit(p.x - mode.last.x, p.y - mode.last.y);
      mode.last = p;
    } else if (mode.kind === 'pinch') {
      const next = this.pinchState();
      if (next.distance > 0 && mode.distance > 0) this.target.zoom(mode.distance / next.distance);
      this.target.orbit(next.mid.x - mode.mid.x, next.mid.y - mode.mid.y);
      this.mode = { kind: 'pinch', ...next };
    }
  };

  private onUp = (e: PointerEvent): void => {
    const mode = this.mode;
    if (mode.kind === 'mouse-orbit') {
      if (e.pointerId === mode.id) this.mode = { kind: 'idle' };
      return;
    }
    if (!this.pointers.delete(e.pointerId)) return;
    const p = this.point(e);

    if (mode.kind === 'single' && e.pointerId === mode.id) {
      const quick = e.timeStamp - mode.t0 < GESTURE.tapMs;
      const how: Release =
        e.type !== 'pointerup' ? 'cancel' : mode.dragging ? 'drag' : quick ? 'tap' : 'hold';
      this.mode = { kind: 'idle' };
      if (mode.claimed) this.target.release(p, how);
      else if (how === 'tap') this.target.tap(p);
    } else if (mode.kind === 'pinch' || mode.kind === 'spent') {
      this.mode = this.pointers.size === 0 ? { kind: 'idle' } : { kind: 'spent' };
    }
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    this.target.zoom(Math.exp(px / GESTURE.wheelPxPerE));
  };

  private onContextMenu = (e: Event): void => e.preventDefault();

  private pinchState(): { distance: number; mid: ScreenPoint } {
    const [a, b] = [...this.pointers.values()];
    return { distance: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  }
}
