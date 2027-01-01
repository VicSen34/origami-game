import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FrameLoop } from './loop';

/** Fake requestAnimationFrame: frames run only when the test calls flush(). */
let queue: Map<number, FrameRequestCallback>;
let nextId: number;
let now: number;

function flush(ms = 16): void {
  now += ms;
  const pending = [...queue.values()];
  queue.clear();
  for (const cb of pending) cb(now);
}

beforeEach(() => {
  queue = new Map();
  nextId = 1;
  now = 1000;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    queue.set(nextId, cb);
    return nextId++;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => queue.delete(id));
});

afterEach(() => vi.unstubAllGlobals());

describe('FrameLoop (render on demand)', () => {
  it('draws nothing until asked, and once per request burst', () => {
    const frame = vi.fn(() => false);
    const loop = new FrameLoop(frame);
    flush();
    expect(frame).not.toHaveBeenCalled();
    loop.request();
    loop.request();
    loop.request();
    flush();
    flush();
    expect(frame).toHaveBeenCalledTimes(1);
    expect(loop.running).toBe(false);
  });

  it('keeps drawing while the callback reports motion, with real deltas', () => {
    let left = 3;
    const dts: number[] = [];
    const loop = new FrameLoop((dt) => {
      dts.push(dt);
      return --left > 0;
    });
    loop.request();
    for (let i = 0; i < 5; i++) flush(20);
    expect(dts).toEqual([0, 0.02, 0.02]);
    expect(loop.running).toBe(false);
  });

  it('starts a new run from a zero delta and caps long hitches', () => {
    const dts: number[] = [];
    let more = true;
    const loop = new FrameLoop((dt) => {
      dts.push(dt);
      return more;
    });
    loop.request();
    flush();
    flush(5000);
    more = false;
    flush();
    flush(10_000);
    loop.request();
    flush();
    expect(dts).toEqual([0, 0.1, 0.016, 0]);
  });

  it('stops for good', () => {
    const frame = vi.fn(() => true);
    const loop = new FrameLoop(frame);
    loop.request();
    loop.stop();
    loop.request();
    flush();
    expect(frame).not.toHaveBeenCalled();
  });
});
