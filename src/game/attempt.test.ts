import { describe, expect, it } from 'vitest';
import { canonicalKey, foldFromDrag, SYMMETRIES } from '../fold';
import { loadFigure, type FigureDef } from '../figures';
import { PRUEBA } from '../figures/prueba';
import { SQUASH, SQUASH_GRAB, SQUASH_SETUP } from '../fold/sequences';
import { FigureAttempt } from './attempt';

const p = (x: number, y: number) => ({ x, y });

describe('figure attempt', () => {
  it('advances on the path, in any order of a group, through to the end', () => {
    const a = new FigureAttempt(loadFigure(PRUEBA));
    const advanced: boolean[] = [];
    a.onChange((e) => advanced.push(e.advanced));
    a.session.apply({ ...foldFromDrag(p(0, 0), p(1, 1)), kind: 'crease' }); // the other diagonal
    expect(a.progress).toBe(1);
    for (const c of [p(1, 1), p(0, 0), p(0, 1), p(1, 0)]) a.session.apply(foldFromDrag(c, p(0.5, 0.5)));
    // Turning over changes nothing about the paper: the last step completes with the blintz.
    expect(a.finished).toBe(true);
    expect(advanced.every(Boolean)).toBe(true);
  });

  it('a wrong fold stays, more folds on top stay off the path, undoing back finds it', () => {
    const a = new FigureAttempt(loadFigure(PRUEBA));
    a.session.apply({ ...foldFromDrag(p(0, 1), p(1, 0)), kind: 'crease' });
    a.session.apply(foldFromDrag(p(0, 0), p(0.4, 0.45))); // misses the centre
    expect(a.onPath).toBe(false);
    expect(a.progress).toBe(1);
    expect(a.lastOnPath).toBe(1);
    a.session.apply(foldFromDrag(p(1, 1), p(0.5, 0.5)));
    expect(a.onPath).toBe(false);
    a.session.undo();
    a.session.undo();
    expect(a.onPath).toBe(true);
    expect(a.progress).toBe(1);
  });

  it('offers a manoeuvre only on the path, fitted to a mirrored paper', () => {
    const figure: FigureDef = {
      ...PRUEBA,
      id: 'squash-test',
      steps: [
        ...SQUASH_SETUP.map((action, i) => ({ id: `s${i}`, action, text: PRUEBA.steps[0].text, hint: PRUEBA.steps[0].hint })),
        { id: 'squash', action: { kind: 'manoeuvre', spec: SQUASH }, grab: SQUASH_GRAB, text: PRUEBA.steps[0].text, hint: PRUEBA.steps[0].hint },
      ],
    };
    const loaded = loadFigure(figure);
    const a = new FigureAttempt(loaded);
    // The setup mirrored across x = ½: every point of the solution's drags mirrored.
    const mirror = SYMMETRIES[4];
    for (const step of SQUASH_SETUP) {
      if (step.kind !== 'fold' && step.kind !== 'crease') throw new Error();
      const line = { a: mirror(step.line.b), b: mirror(step.line.a) };
      a.session.apply({ ...step, line, flap: step.flap ? { ...step.flap, at: mirror(step.flap.at) } : undefined });
    }
    expect(a.onPath).toBe(true);
    expect(a.progress).toBe(SQUASH_SETUP.length);
    const [m] = a.nextManoeuvres();
    expect(m).toBeDefined();
    expect(m!.grab).toEqual(mirror(SQUASH_GRAB));
    a.session.apply(m!.action);
    expect(a.finished).toBe(true);
    expect(canonicalKey(a.session.state).key).toBe(loaded.path.keys[loaded.path.keys.length - 1].key);
    // Off the path: no manoeuvre.
    const b = new FigureAttempt(loaded);
    b.session.apply(foldFromDrag(p(0, 0), p(0.3, 0.3)));
    expect(b.nextManoeuvres()).toEqual([]);
  });
});
