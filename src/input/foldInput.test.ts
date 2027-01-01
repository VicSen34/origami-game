import { describe, expect, it } from 'vitest';
import { apply, applyTo, squareState, type FoldAction, type PaperState, type Vec2 } from '../fold';
import { FreeFoldSession } from '../game/freeFold';
import { FoldInput, type Feedback, type FoldInputHost, type Tool } from './foldInput';
import type { ScreenPoint } from './gestures';
import { snap, type Projector } from './snap';

/** Top-down view: 1 view unit = 1000 px, y up on paper, down on screen; paper spans (100..1100, 100..1100). */
const projector: Projector = {
  toScreen: (p) => ({ x: 100 + p.x * 1000, y: 1100 - p.y * 1000 }),
  toPaper: (s) => ({ x: (s.x - 100) / 1000, y: (1100 - s.y) / 1000 }),
};
const at = (x: number, y: number): ScreenPoint => projector.toScreen({ x, y });

function rig(tool: Tool = 'drag') {
  const session = new FreeFoldSession();
  const log = { feedback: [] as Feedback[], committed: [] as FoldAction[], previews: 0, haptics: 0 };
  let currentTool = tool;
  const host: FoldInputHost = {
    enabled: () => true,
    state: () => session.state,
    tool: () => currentTool,
    sense: () => 'valley',
    projector,
    preview: () => log.previews++,
    endPreview: (action) => {
      if (action) {
        const r = session.apply(action);
        if (r.ok) log.committed.push(action);
      }
    },
    commit: (action) => {
      if (session.apply(action).ok) log.committed.push(action);
    },
    manoeuvres: () => [],
    scrub: () => {},
    endScrub: () => {},
    overlay: () => {},
    loupe: () => {},
    feedback: (f) => log.feedback.push(f),
    haptic: () => log.haptics++,
  };
  const input = new FoldInput(host);
  const drag = (from: ScreenPoint, to: ScreenPoint, type = 'touch') => {
    if (!input.press(from, type)) return false;
    input.move({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, true);
    input.move(to, true);
    input.release(to, 'drag');
    return true;
  };
  const tapAt = (p: ScreenPoint, type = 'touch') => {
    if (input.press(p, type)) input.release(p, 'tap');
    else input.tap();
  };
  return { session, log, input, drag, tapAt, setTool: (t: Tool) => (currentTool = t) };
}

const cornerAt = (s: PaperState, v: number): Vec2 => {
  const f = s.faces.findIndex((face) => face.vertices.includes(v));
  return applyTo(s.faces[f].transform, s.vertices[v]);
};

describe('snap', () => {
  const refs = { points: [{ p: { x: 0.5, y: 0.5 }, kind: 'vertex' as const }], lines: [{ a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, kind: 'edge' as const }] };

  it('prefers a point within the radius, then a line, then stays put', () => {
    expect(snap(at(0.51, 0.5), refs, projector, 24)).toEqual({ p: { x: 0.5, y: 0.5 }, to: 'point' });
    expect(snap(at(0.3, 0.015), refs, projector, 24)).toEqual({ p: { x: 0.3, y: 0 }, to: 'line' });
    const free = snap(at(0.3, 0.3), refs, projector, 24)!;
    expect(free.to).toBeNull();
    expect(free.p.x).toBeCloseTo(0.3);
  });
});

describe('drag to fold', () => {
  it('a press off the paper is left to the camera', () => {
    const { input } = rig();
    expect(input.press(at(1.3, 0.5), 'touch')).toBe(false);
    expect(input.press(at(0.5, -0.2), 'mouse')).toBe(false);
  });

  it('folds a blintz with every corner exactly on the centre, after marking a diagonal', () => {
    const { session, drag, log } = rig();
    // Mark a diagonal: fold corner to corner, then desdoblar.
    expect(drag(at(0.01, 0.99), at(0.99, 0.01))).toBe(true);
    expect(session.apply({ kind: 'unfold' }).ok).toBe(true);
    // Four sloppy drags, each ending within the snap radius of the centre.
    drag(at(0.012, 0.008), at(0.509, 0.49));
    drag(at(0.99, 0.01), at(0.49, 0.507));
    drag(at(0.985, 0.993), at(0.503, 0.511));
    drag(at(0.008, 0.99), at(0.494, 0.5));
    expect(log.committed).toHaveLength(5);
    expect(log.feedback).toEqual([]);
    for (const corner of [0, 1, 2, 3]) {
      const p = cornerAt(session.state, corner);
      expect(Math.abs(p.x - 0.5)).toBeLessThan(1e-12);
      expect(Math.abs(p.y - 0.5)).toBeLessThan(1e-12);
    }
  });

  it('releasing back at the start cancels, with feedback', () => {
    const { input, log, session } = rig();
    input.press(at(0.2, 0.2), 'touch');
    input.move(at(0.4, 0.4), true);
    input.move(at(0.205, 0.2), true);
    input.release(at(0.205, 0.2), 'drag');
    expect(log.feedback).toEqual(['cancelled']);
    expect(session.moves).toBe(0);
  });

  it('a fold that would leave nothing on the other side is refused, with feedback', () => {
    const { input, log, session } = rig();
    // Dragging the left edge far to the right puts the whole sheet on the moving side.
    input.press(at(0.5, 0.5), 'mouse');
    input.move(at(2.5, 0.5), true);
    input.release(at(2.5, 0.5), 'drag');
    expect(log.feedback).toEqual(['noPaperFixed']);
    expect(session.moves).toBe(0);
  });

  it('a tap or a second finger folds nothing and says nothing', () => {
    const { input, log, session } = rig();
    input.press(at(0.3, 0.3), 'touch');
    input.release(at(0.3, 0.3), 'tap');
    input.press(at(0.3, 0.3), 'touch');
    input.move(at(0.5, 0.5), true);
    input.release(at(0.5, 0.5), 'cancel');
    expect(log.feedback).toEqual([]);
    expect(session.moves).toBe(0);
  });

  it('snapping ticks once per new target', () => {
    const { input, log } = rig();
    input.press(at(0, 0), 'touch');
    input.move(at(0.995, 0.005), true); // onto the corner
    input.move(at(0.996, 0.004), true); // same corner
    input.move(at(0.6, 0.3), true); // free
    input.move(at(1, 1.004), true); // another corner
    expect(log.haptics).toBe(2);
  });
});

describe('trazar', () => {
  it('draws a line, then the tapped side folds over it', () => {
    const { input, log, session, drag, tapAt } = rig('pencil');
    expect(drag(at(0.5, 0), at(0.5, 1))).toBe(true);
    expect(log.feedback).toEqual(['pickSide']);
    expect(input.awaitingSide).toBe(true);
    tapAt(at(0.2, 0.5));
    expect(session.moves).toBe(1);
    // The left half moved onto the right: the bottom-left corner is now at the bottom right.
    expect(cornerAt(session.state, 0).x).toBeCloseTo(1, 12);
    const expected = apply(squareState(), { kind: 'fold', line: { a: { x: 0.5, y: 0 }, b: { x: 0.5, y: 1 } }, sense: 'valley' });
    expect(expected.ok && { ...session.state, lastFold: null }).toEqual(expected.ok && { ...expected.state, lastFold: null });
  });

  it('a tap off the paper discards the line; a too-short line is refused', () => {
    const { input, log, session, drag, tapAt } = rig('pencil');
    drag(at(0.5, 0), at(0.5, 1));
    tapAt(at(1.5, 1.5));
    expect(input.awaitingSide).toBe(false);
    expect(session.moves).toBe(0);
    drag(at(0.3, 0.3), at(0.305, 0.3));
    expect(log.feedback).toEqual(['pickSide', 'lineDiscarded', 'tooShort']);
  });
});

describe('Papel libre session', () => {
  it('undo, redo and reset, with refusals when there is nothing to do', () => {
    const s = new FreeFoldSession();
    expect(s.undo()).toEqual({ ok: false, refusal: { reason: 'nothingToUndo' } });
    const r = s.apply({ kind: 'turnOver' });
    expect(r.ok && r.step.reverse).toBe(false);
    const u = s.undo();
    expect(u.ok && u.step.reverse).toBe(true);
    expect(s.redo().ok).toBe(true);
    expect(s.redo()).toEqual({ ok: false, refusal: { reason: 'nothingToRedo' } });
    s.reset();
    expect(s.moves).toBe(0);
    expect(s.state).toEqual(squareState());
  });
});

describe('manoeuvre drag', () => {
  function withTrigger() {
    const session = new FreeFoldSession();
    const log = { scrubs: [] as number[], ended: [] as boolean[], previews: 0, feedback: [] as Feedback[] };
    const trigger = { action: { kind: 'turnOver' } as FoldAction, after: session.state, root: 0, grab: { x: 0, y: 1 }, target: { x: 0, y: 0 } };
    const input = new FoldInput({
      enabled: () => true,
      state: () => session.state,
      tool: () => 'drag',
      sense: () => 'valley',
      projector,
      preview: () => log.previews++,
      endPreview: () => {},
      commit: () => {},
      manoeuvres: () => [trigger],
      scrub: (_, t) => log.scrubs.push(t),
      endScrub: (_, commit) => log.ended.push(commit),
      overlay: () => {},
      loupe: () => {},
      feedback: (f) => log.feedback.push(f),
      haptic: () => {},
    });
    return { input, log };
  }

  it('dragging from the grab point towards the target scrubs it, and past halfway completes it', () => {
    const { input, log } = withTrigger();
    expect(input.press(at(0.005, 0.99), 'touch')).toBe(true);
    input.move(at(0.01, 0.8), true);
    input.move(at(0.0, 0.3), true);
    input.release(at(0.0, 0.3), 'drag');
    expect(log.scrubs[0]).toBeCloseTo(0.2, 1);
    expect(log.scrubs[1]).toBeCloseTo(0.7, 1);
    expect(log.ended).toEqual([true]);
    expect(log.previews).toBe(0);
  });

  it('the direction counts from where the finger went down, not from the centre of the grab point', () => {
    const { input, log } = withTrigger();
    input.press(at(0.016, 0.984), 'touch'); // off the corner, towards the inside
    input.move(at(0.016, 0.974), true); // a first short movement, straight towards the target
    input.move(at(0, 0.3), true);
    input.release(at(0, 0.3), 'drag');
    expect(log.ended).toEqual([true]);
    expect(log.previews).toBe(0);
    // Pressed beyond the grab point: still straight towards the target.
    input.press(at(0.02, 1), 'touch');
    input.move(at(0.02, 0.99), true);
    input.release(at(0.02, 0.2), 'drag');
    expect(log.previews).toBe(0);
  });

  it('released before halfway it falls back', () => {
    const { input, log } = withTrigger();
    input.press(at(0, 1), 'touch');
    input.move(at(0, 0.7), true);
    input.release(at(0, 0.7), 'drag');
    expect(log.ended).toEqual([false]);
    expect(log.feedback).toEqual(['cancelled']);
  });

  it('a drag the other way from the same point is an ordinary fold', () => {
    const { input, log } = withTrigger();
    input.press(at(0, 1), 'touch');
    input.move(at(0.3, 1), true);
    expect(log.scrubs).toEqual([]);
    expect(log.previews).toBeGreaterThan(0);
  });
});
