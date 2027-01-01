import { describe, expect, it } from 'vitest';
import {
  applyTo,
  bisector,
  centroid,
  clipSegment,
  compose,
  containsPoint,
  determinant,
  fromPoints,
  IDENTITY,
  invert,
  isConvex,
  isIsometry,
  isometryEquals,
  line,
  overlaps,
  reflectPoint,
  reflection,
  side,
  signedArea,
  vec,
  type Vec2,
} from '.';

const close = (p: Vec2, q: Vec2) => {
  expect(p.x).toBeCloseTo(q.x, 12);
  expect(p.y).toBeCloseTo(q.y, 12);
};

const square = [vec(0, 0), vec(1, 0), vec(1, 1), vec(0, 1)];

describe('lines', () => {
  it('measures signed distance, positive on the left', () => {
    const l = line(vec(0, 0), vec(2, 0));
    expect(side(l, vec(1, 3))).toBeCloseTo(3);
    expect(side(l, vec(1, -0.5))).toBeCloseTo(-0.5);
  });

  it('reflects points', () => {
    close(reflectPoint(line(vec(0, 0), vec(1, 1)), vec(1, 0)), vec(0, 1));
    close(reflectPoint(line(vec(0.5, 0), vec(0.5, 1)), vec(0, 0.3)), vec(1, 0.3));
  });

  it('builds a drag bisector with the start on its moving (left) side', () => {
    const l = bisector(vec(1, 0), vec(0.5, 0.5));
    expect(side(l, vec(1, 0))).toBeGreaterThan(0);
    expect(side(l, vec(0.5, 0))).toBeCloseTo(0);
    expect(side(l, vec(1, 0.5))).toBeCloseTo(0);
    close(reflectPoint(l, vec(1, 0)), vec(0.5, 0.5));
  });
});

describe('isometries', () => {
  const r = reflection(line(vec(0.2, 0.1), vec(0.9, 0.7)));

  it('reflection is an involution with determinant −1', () => {
    expect(isIsometry(r)).toBe(true);
    expect(determinant(r)).toBeCloseTo(-1);
    expect(isometryEquals(compose(r, r), IDENTITY, 1e-12)).toBe(true);
  });

  it('composes in order and inverts', () => {
    const s = reflection(line(vec(0, 0), vec(0, 1)));
    const p = vec(0.3, 0.4);
    close(applyTo(compose(s, r), p), applyTo(s, applyTo(r, p)));
    const t = compose(s, r);
    close(applyTo(invert(t), applyTo(t, p)), p);
  });

  it('is recovered from two point pairs, with or without a reflection', () => {
    for (const t of [r, compose(reflection(line(vec(0, 0), vec(1, 2))), r)]) {
      const p0 = vec(0.1, 0.2);
      const p1 = vec(0.7, -0.3);
      const back = fromPoints(p0, p1, applyTo(t, p0), applyTo(t, p1), determinant(t) < 0);
      expect(isometryEquals(back, t, 1e-12)).toBe(true);
    }
  });
});

describe('polygons', () => {
  it('area, centroid and convexity', () => {
    expect(signedArea(square)).toBe(1);
    expect(signedArea([...square].reverse())).toBe(-1);
    close(centroid(square), vec(0.5, 0.5));
    expect(isConvex(square)).toBe(true);
    expect(isConvex([vec(0, 0), vec(1, 0), vec(0.2, 0.2), vec(0, 1)])).toBe(false);
  });

  it('contains points, with a margin', () => {
    expect(containsPoint(square, vec(0.5, 0.5))).toBe(true);
    expect(containsPoint(square, vec(1, 0.5))).toBe(true);
    expect(containsPoint(square, vec(1, 0.5), 1e-6)).toBe(false);
    expect(containsPoint(square, vec(1.1, 0.5))).toBe(false);
  });

  it('overlap needs shared area, not a shared edge', () => {
    const right = square.map((p) => vec(p.x + 1, p.y));
    const shifted = square.map((p) => vec(p.x + 0.5, p.y + 0.5));
    expect(overlaps(square, right)).toBe(false);
    expect(overlaps(square, shifted)).toBe(true);
  });

  it('clips a segment to the strict interior', () => {
    expect(clipSegment(square, vec(-1, 0.5), vec(2, 0.5))).toEqual([expect.closeTo(1 / 3), expect.closeTo(2 / 3)]);
    expect(clipSegment(square, vec(0, 1), vec(1, 1))).toBeNull(); // along an edge
  });
});
