import { EPS } from './epsilon';
import { cross, dot, length, lerp, midpoint, normalize, perp, scale, sub, add, type Vec2 } from './vec';

/**
 * A directed line through `a` towards `b`. Directed, because a fold moves
 * the paper on the left of a → b.
 */
export interface Line {
  readonly a: Vec2;
  readonly b: Vec2;
}

export const line = (a: Vec2, b: Vec2): Line => ({ a, b });

export function isDegenerate(l: Line): boolean {
  return length(sub(l.b, l.a)) <= EPS;
}

export function direction(l: Line): Vec2 {
  return normalize(sub(l.b, l.a));
}

/** Signed distance from the line: positive on the left of a → b. */
export function side(l: Line, p: Vec2): number {
  return cross(direction(l), sub(p, l.a));
}

/** Precomputed form for testing many points against one line. */
export interface LineFrame {
  readonly origin: Vec2;
  readonly dir: Vec2;
}

export function frame(l: Line): LineFrame {
  return { origin: l.a, dir: direction(l) };
}

export function sideIn(f: LineFrame, p: Vec2): number {
  return f.dir.x * (p.y - f.origin.y) - f.dir.y * (p.x - f.origin.x);
}

/** Mirror image of p across the line. */
export function reflectPoint(l: Line, p: Vec2): Vec2 {
  const d = direction(l);
  const r = sub(p, l.a);
  const along = scale(d, dot(r, d));
  return add(l.a, sub(scale(along, 2), r));
}

export const reverse = (l: Line): Line => ({ a: l.b, b: l.a });

/**
 * The fold line of a drag: the perpendicular bisector of start → end,
 * oriented so the start point is on its left (the side that moves).
 */
export function bisector(start: Vec2, end: Vec2): Line {
  const m = midpoint(start, end);
  const d = perp(sub(end, start)); // start → end turned left; start lies to its left
  return { a: m, b: add(m, d) };
}

/** Point where segment p → q crosses the line, given their signed distances. */
export function crossing(p: Vec2, q: Vec2, sp: number, sq: number): Vec2 {
  const x = lerp(p, q, sp / (sp - sq));
  return { x: x.x + 0, y: x.y + 0 };
}
