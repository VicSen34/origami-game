import { describe, expect, it } from 'vitest';
import { apply, foldFromDrag } from './actions';
import { toFOLD } from './foldFile';
import { replay, current } from './history';
import { checkInvariants } from './invariants';
import { references } from './references';
import { SEQUENCES, type SequenceId } from './sequences';
import { squareState, type PaperState } from './state';

/** Stable text for a golden file: numbers rounded to 1e-12, no −0, short arrays on one line. */
function stable(value: unknown): string {
  const text = JSON.stringify(value, (_, v) => (typeof v === 'number' ? Math.round(v * 1e12) / 1e12 + 0 : v), 2);
  return text.replace(/\[\s+([^[\]{}]*?)\s+\]/g, (_, inner: string) => `[${inner.split(/,\s+/).join(', ')}]`) + '\n';
}

describe('golden states', () => {
  for (const id of Object.keys(SEQUENCES) as SequenceId[]) {
    it(`${id} matches src/fold/golden/${id}.fold`, async () => {
      const state = current(replay(SEQUENCES[id]));
      expect(checkInvariants(state)).toEqual([]);
      await expect(stable(toFOLD(state))).toMatchFileSnapshot(`./golden/${id}.fold`);
    });
  }

  it('blintz: a centre square and four corner flaps, every corner on the centre', () => {
    const s = current(replay(SEQUENCES.blintz));
    expect(s.faces).toHaveLength(5);
    const valleys = s.edges.filter((e) => e.assignment === 'V');
    expect(valleys).toHaveLength(4);
    // Every corner of the paper lands on the centre.
    const corners = [0, 1, 2, 3];
    for (const c of corners) {
      const f = s.faces.findIndex((face) => face.vertices.includes(c));
      const t = s.faces[f].transform;
      const v = s.vertices[c];
      expect(t.a * v.x + t.c * v.y + t.e).toBeCloseTo(0.5, 14);
      expect(t.b * v.x + t.d * v.y + t.f).toBeCloseTo(0.5, 14);
    }
    // The outline is the diamond through the edge midpoints.
    const mids = references(s).points.filter((r) => r.kind === 'vertex').map((r) => r.p);
    for (const m of [
      { x: 0.5, y: 0 },
      { x: 1, y: 0.5 },
      { x: 0.5, y: 1 },
      { x: 0, y: 0.5 },
    ]) {
      expect(mids.some((q) => Math.abs(q.x - m.x) < 1e-12 && Math.abs(q.y - m.y) < 1e-12)).toBe(true);
    }
  });

  it('cupboard: a flat mark down the middle and two valleys at the quarters', () => {
    const s = current(replay(SEQUENCES.cupboard));
    expect(s.edges.filter((e) => e.assignment === 'F')).toHaveLength(1);
    expect(s.edges.filter((e) => e.assignment === 'V')).toHaveLength(2);
    expect(s.faces).toHaveLength(4);
  });
});

describe('preliminary base', () => {
  it('is the standard one: quarter-size, colour outside, side flaps between front and back', async () => {
    const { overlaps } = await import('./geometry');
    const { facePolygon } = await import('./state');
    const s = current(replay(SEQUENCES.preliminaryBase));
    const pts = s.faces.flatMap((_, f) => facePolygon(s, f));
    expect([Math.min(...pts.map((q) => q.x)), Math.max(...pts.map((q) => q.x)), Math.min(...pts.map((q) => q.y)), Math.max(...pts.map((q) => q.y))]).toEqual([0, 0.5, 0, 0.5]);
    const det = (f: number) => s.faces[f].transform.a * s.faces[f].transform.d - s.faces[f].transform.b * s.faces[f].transform.c;
    expect(det(s.order[s.order.length - 1])).toBeGreaterThan(0); // colour on top
    expect(det(s.order[0])).toBeLessThan(0); // and underneath
    // Quadrant of a face by its paper centroid.
    const quadrant = (f: number) => {
      const vs = s.faces[f].vertices.map((v) => s.vertices[v]);
      const cx = vs.reduce((a, q) => a + q.x, 0) / vs.length;
      const cy = vs.reduce((a, q) => a + q.y, 0) / vs.length;
      return `${cy < 0.5 ? 'S' : 'N'}${cx < 0.5 ? 'W' : 'E'}`;
    };
    const pos = new Map(s.order.map((f, i) => [f, i]));
    const polys = s.faces.map((_, f) => facePolygon(s, f));
    const of = (q: string) => s.faces.map((_, f) => f).filter((f) => quadrant(f) === q);
    for (const side of [...of('SW'), ...of('NE')]) {
      for (const front of of('SE')) if (overlaps(polys[front], polys[side])) expect(pos.get(front)!).toBeGreaterThan(pos.get(side)!);
      for (const back of of('NW')) if (overlaps(polys[back], polys[side])) expect(pos.get(back)!).toBeLessThan(pos.get(side)!);
    }
  });
});

describe('references', () => {
  it('a fresh square: four corners, four edge midpoints, four edges', () => {
    const r = references(squareState());
    expect(r.points.filter((q) => q.kind === 'vertex')).toHaveLength(4);
    expect(r.points.filter((q) => q.kind === 'midpoint').map((q) => q.p)).toEqual(
      expect.arrayContaining([
        { x: 0.5, y: 0 },
        { x: 1, y: 0.5 },
        { x: 0.5, y: 1 },
        { x: 0, y: 0.5 },
      ]),
    );
    expect(r.lines).toHaveLength(4);
    expect(r.lines.every((l) => l.kind === 'edge')).toBe(true);
  });

  it('a marked diagonal adds a crease line and its midpoint (the centre), and keeps edge midpoints whole', () => {
    const r = references(current(replay([{ ...foldFromDrag({ x: 0, y: 1 }, { x: 1, y: 0 }), kind: 'crease' }])));
    expect(r.lines.filter((l) => l.kind === 'crease')).toHaveLength(1);
    expect(r.lines.filter((l) => l.kind === 'edge')).toHaveLength(4);
    const mids = r.points.filter((q) => q.kind === 'midpoint').map((q) => q.p);
    expect(mids).toHaveLength(5);
    expect(mids.some((q) => Math.abs(q.x - 0.5) < 1e-12 && Math.abs(q.y - 0.5) < 1e-12)).toBe(true);
  });

  it('book fold: coincident layers give single references, the fold is part of the outline', () => {
    const r = references(current(replay(SEQUENCES.book)));
    expect(r.points.filter((q) => q.kind === 'vertex')).toHaveLength(4);
    expect(r.lines).toHaveLength(4);
    expect(r.lines.every((l) => l.kind === 'edge')).toBe(true);
    expect(r.points.some((q) => q.kind === 'midpoint' && q.p.x === 0.75 && q.p.y === 0)).toBe(true);
  });

  it('are in the view frame after turning over', () => {
    const s = current(replay([...SEQUENCES.book, { kind: 'turnOver' }]));
    const xs = references(s).points.map((q) => q.p.x);
    expect(Math.min(...xs)).toBe(0);
    expect(Math.max(...xs)).toBe(0.5);
  });
});

describe('performance', () => {
  /** A state with about 200 faces: a grid of marks plus a few real folds. */
  function bigState(): PaperState {
    let s = squareState();
    const step = (a: Parameters<typeof apply>[1]) => {
      const r = apply(s, a);
      if (!r.ok) throw new Error(r.refusal.reason);
      s = r.state;
    };
    for (let i = 1; i < 14; i++) {
      const k = i / 14;
      step({ kind: 'crease', line: { a: { x: k, y: 0 }, b: { x: k, y: 1 } }, sense: 'valley' });
      step({ kind: 'crease', line: { a: { x: 0, y: k }, b: { x: 1, y: k } }, sense: 'valley' });
    }
    step({ kind: 'crease', line: { a: { x: 0, y: 0 }, b: { x: 1, y: 1 } }, sense: 'valley' });
    step({ kind: 'crease', line: { a: { x: 1, y: 0 }, b: { x: 0, y: 1 } }, sense: 'valley' });
    for (const a of SEQUENCES.blintz) step(a);
    return s;
  }

  it('apply() on a ~200-face state takes under 4 ms', () => {
    const s = bigState();
    expect(s.faces.length).toBeGreaterThanOrEqual(200);
    expect(checkInvariants(s)).toEqual([]);
    const action = foldFromDrag({ x: 0.5, y: 0 }, { x: 0.5, y: 0.5 });
    for (let i = 0; i < 20; i++) apply(s, action); // warm-up
    const times: number[] = [];
    for (let i = 0; i < 50; i++) {
      const t0 = performance.now();
      const r = apply(s, action);
      times.push(performance.now() - t0);
      expect(r.ok).toBe(true);
    }
    times.sort((a, b) => a - b);
    const median = times[times.length >> 1];
    console.log(`apply() on ${s.faces.length} faces: median ${median.toFixed(3)} ms, worst ${times[times.length - 1].toFixed(3)} ms`);
    expect(median).toBeLessThan(4);
  });
});
