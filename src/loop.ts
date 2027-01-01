/** Longest frame delta passed on, in seconds; a tab switch or long hitch is not fast-forwarded. */
const MAX_DT = 0.1;

/**
 * Called once per drawn frame with the seconds since the previous frame of the
 * same run (0 on the first frame after the loop woke up). Return true while
 * something is still moving and another frame is needed.
 */
export type FrameCallback = (dt: number) => boolean;

/**
 * Render on demand (architecture §4.4). Frames are drawn only after
 * `request()` (input, a state change) and for as long as the callback says
 * something is animating, so an idle scene costs nothing and keeps the phone
 * cool.
 */
export class FrameLoop {
  private rafId = 0;
  private last = 0;
  private stopped = false;

  constructor(private readonly frame: FrameCallback) {}

  /** Draw at least one more frame. Calling it many times in one frame draws once. */
  request = (): void => {
    if (this.rafId !== 0 || this.stopped) return;
    this.rafId = requestAnimationFrame(this.tick);
  };

  /** Whether a frame is scheduled. */
  get running(): boolean {
    return this.rafId !== 0;
  }

  stop(): void {
    this.stopped = true;
    if (this.rafId !== 0) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  private tick = (now: number): void => {
    const dt = this.last === 0 ? 0 : Math.min((now - this.last) / 1000, MAX_DT);
    this.rafId = 0;
    const more = this.frame(dt);
    if (more && !this.stopped) {
      this.last = now;
      this.rafId = requestAnimationFrame(this.tick);
    } else {
      // The next run starts from a fresh delta, not from the idle gap.
      this.last = 0;
    }
  };
}
