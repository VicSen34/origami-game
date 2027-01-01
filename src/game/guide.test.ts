import { describe, expect, it } from 'vitest';
import { canonicalKey, foldFromDrag, positionOf, SYMMETRIES, type Sense, type Vec2 } from '../fold';
import { loadFigure } from '../figures';
import { PAJARITA } from '../figures/pajarita';
import { FigureAttempt } from './attempt';

const p = (x: number, y: number) => ({ x, y });
const centre = p(0.5, 0.5);
const figure = loadFigure(PAJARITA);

/** Plays what the guide says and nothing else: press the button it names, or make the drag `pick` chooses. */
function follow(a: FigureAttempt, pick: (n: number) => number, until = figure.def.steps.length, sense: Sense = 'valley') {
  for (let moves = 0; a.progress < until; moves++) {
    expect(moves).toBeLessThan(60);
    const g = a.guide(sense)!;
    const end = positionOf(figure.path, g.result);
    expect(end).toBeGreaterThan(a.progress);
    if (g.press === 'sense') sense = sense === 'valley' ? 'mountain' : 'valley';
    else if (g.press) a.session.apply({ kind: g.press });
    else {
      const m = a.nextManoeuvres();
      const d = g.arrows[pick(g.arrows.length)];
      a.session.apply(m.length > 0 ? m[pick(m.length)].action : foldFromDrag(d.from, d.to, sense));
    }
    expect(a.onPath || a.marking).toBe(true);
  }
}

describe('step guide', () => {
  it('leads to the finished figure on its own, whichever option is taken', () => {
    for (const pick of [() => 0, (n: number) => n - 1]) {
      const a = new FigureAttempt(figure);
      follow(a, pick);
      expect(a.finished).toBe(true);
      expect(a.guide('valley')).toBeNull();
    }
  });

  it('follows a paper started in any orientation, either side up', () => {
    for (const map of SYMMETRIES) {
      for (const turned of [false, true]) {
        const a = new FigureAttempt(figure);
        if (turned) a.session.apply({ kind: 'turnOver' });
        const fold = (from: Vec2, to: Vec2) => a.session.apply(foldFromDrag(map(from), map(to)));
        fold(p(0, 1), p(1, 0));
        a.session.apply({ kind: 'unfold' });
        follow(a, () => 0, 2);
        if (turned) {
          expect(a.guide('valley')!.press).toBe('turnOver');
          a.session.apply({ kind: 'turnOver' });
        }
        // Two opposite corners first: not how the solution goes, still on the path.
        fold(p(0, 0), centre);
        fold(p(1, 1), centre);
        expect(a.progress).toBe(4);
        expect(a.guide('valley')!.grabs).toHaveLength(2);
        follow(a, () => 0);
        expect(a.finished).toBe(true);
      }
    }
  });

  it('a mark half done is not a wrong fold: it asks to unfold', () => {
    const a = new FigureAttempt(figure);
    a.session.apply(foldFromDrag(p(0, 1), p(1, 0)));
    expect(a.onPath).toBe(false);
    expect(a.marking).toBe(true);
    expect(a.guide('valley')!.press).toBe('unfold');
    a.session.undo();
    a.session.apply(foldFromDrag(p(0, 1), p(0.9, 0.2)));
    expect(a.marking).toBe(false);
    expect(a.guide('valley')).toBeNull();
  });

  it('the head comes out on either side of the folded edge, the other points on one', () => {
    const a = new FigureAttempt(figure);
    follow(a, () => 0, 12);
    const grab = centre;
    const head = a.guide('mountain')!;
    expect(head.grabs).toEqual([grab]);
    expect(head.arrows).toHaveLength(2);
    const [u, v] = head.arrows.map((r) => p(r.to.x - grab.x, r.to.y - grab.y));
    const ends = a.nextManoeuvres().map((m) => canonicalKey(m.after).key);
    expect(ends).toEqual([ends[0], ends[0]]); // the same bird either way
    expect(Math.hypot(u.x - v.x, u.y - v.y)).toBeGreaterThan(0.5);
    a.session.apply(a.nextManoeuvres()[1].action);
    expect(a.guide('mountain')!.arrows).toHaveLength(1);
  });

  it('asks for the right sense, and to turn over when the fold is on the other side', () => {
    const a = new FigureAttempt(figure);
    follow(a, () => 0, 2);
    expect(a.guide('mountain')!.press).toBe('sense');
    follow(a, () => 0, 7);
    expect(a.guide('valley')!.press).toBe('turnOver');
    follow(a, () => 0, 11);
    expect(a.guide('valley')!.press).toBe('sense');
    // From the back the half fold is a valley.
    a.session.apply({ kind: 'turnOver' });
    expect(a.guide('valley')!.press).toBeNull();
  });
});
