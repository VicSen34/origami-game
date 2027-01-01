import { TOL } from './epsilon';
import { direction, type Line } from './line';
import type { Vec2 } from './vec';

/**
 * A 2D isometry as an affine map, in the canvas convention:
 *   x' = a·x + c·y + e
 *   y' = b·x + d·y + f
 * with a rotation or reflection in [a c; b d]. A reflection (det −1) means a
 * face shows its back.
 */
export interface Isometry {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly e: number;
  readonly f: number;
}

/** −0 → 0 (adding 0 does it), so states survive a JSON round trip unchanged. */
function clean(t: Isometry): Isometry {
  return { a: t.a + 0, b: t.b + 0, c: t.c + 0, d: t.d + 0, e: t.e + 0, f: t.f + 0 };
}

export const IDENTITY: Isometry = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

export function applyTo(t: Isometry, p: Vec2): Vec2 {
  return { x: t.a * p.x + t.c * p.y + t.e, y: t.b * p.x + t.d * p.y + t.f };
}

/** s ∘ t: apply t first, then s. */
export function compose(s: Isometry, t: Isometry): Isometry {
  return clean({
    a: s.a * t.a + s.c * t.b,
    b: s.b * t.a + s.d * t.b,
    c: s.a * t.c + s.c * t.d,
    d: s.b * t.c + s.d * t.d,
    e: s.a * t.e + s.c * t.f + s.e,
    f: s.b * t.e + s.d * t.f + s.f,
  });
}

/** Inverse of an isometry: the transpose of its linear part. */
export function invert(t: Isometry): Isometry {
  const det = t.a * t.d - t.b * t.c;
  // For an isometry the inverse linear part is the transpose times det² = 1; dividing keeps it exact for det ±1.
  const a = t.d / det;
  const b = -t.b / det;
  const c = -t.c / det;
  const d = t.a / det;
  return clean({ a, b, c, d, e: -(a * t.e + c * t.f), f: -(b * t.e + d * t.f) });
}

export function determinant(t: Isometry): number {
  return t.a * t.d - t.b * t.c;
}

export const isReflection = (t: Isometry): boolean => determinant(t) < 0;

/** Reflection across a line. */
export function reflection(l: Line): Isometry {
  const { x: dx, y: dy } = direction(l);
  const a = dx * dx - dy * dy;
  const b = 2 * dx * dy;
  // Linear part [a b; b −a]; translation keeps l.a fixed.
  return clean({ a, b, c: b, d: -a, e: l.a.x - (a * l.a.x + b * l.a.y), f: l.a.y - (b * l.a.x - a * l.a.y) });
}

/** Whether the linear part is orthonormal within tolerance. */
export function isIsometry(t: Isometry, tol = TOL): boolean {
  return (
    Math.abs(t.a * t.a + t.b * t.b - 1) <= tol &&
    Math.abs(t.c * t.c + t.d * t.d - 1) <= tol &&
    Math.abs(t.a * t.c + t.b * t.d) <= tol
  );
}

export function isometryEquals(s: Isometry, t: Isometry, tol = TOL): boolean {
  return (
    Math.abs(s.a - t.a) <= tol &&
    Math.abs(s.b - t.b) <= tol &&
    Math.abs(s.c - t.c) <= tol &&
    Math.abs(s.d - t.d) <= tol &&
    Math.abs(s.e - t.e) <= tol &&
    Math.abs(s.f - t.f) <= tol
  );
}

/**
 * The isometry taking p0 → q0 and p1 → q1 (|p1 − p0| = |q1 − q0|), with or
 * without a reflection.
 */
export function fromPoints(p0: Vec2, p1: Vec2, q0: Vec2, q1: Vec2, reflected: boolean): Isometry {
  const px = p1.x - p0.x;
  const py = p1.y - p0.y;
  const qx = q1.x - q0.x;
  const qy = q1.y - q0.y;
  const l2 = px * px + py * py;
  // Rotation taking direction p to direction q: cos = p·q / |p|², sin = p×q / |p|².
  // With a reflection, first mirror across the x axis: p → (px, −py).
  const sy = reflected ? -py : py;
  const cos = (px * qx + sy * qy) / l2;
  const sin = (px * qy - sy * qx) / l2;
  const a = cos;
  const b = sin;
  const c = reflected ? sin : -sin;
  const d = reflected ? -cos : cos;
  return clean({ a, b, c, d, e: q0.x - (a * p0.x + c * p0.y), f: q0.y - (b * p0.x + d * p0.y) });
}
