import { EPS } from './epsilon';
import { cross, sub, type Vec2 } from './vec';

/** Signed area: positive for counter-clockwise polygons. */
export function signedArea(points: readonly Vec2[]): number {
  let s = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    s += p.x * q.y - q.x * p.y;
  }
  return s / 2;
}

export function centroid(points: readonly Vec2[]): Vec2 {
  let cx = 0;
  let cy = 0;
  let a = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    const k = p.x * q.y - q.x * p.y;
    a += k;
    cx += (p.x + q.x) * k;
    cy += (p.y + q.y) * k;
  }
  if (Math.abs(a) <= EPS * EPS) {
    // Degenerate: fall back to the vertex average.
    const n = points.length;
    return { x: points.reduce((s, p) => s + p.x, 0) / n, y: points.reduce((s, p) => s + p.y, 0) / n };
  }
  return { x: cx / (3 * a), y: cy / (3 * a) };
}

/** Strictly convex or with collinear vertices, in either winding. */
export function isConvex(points: readonly Vec2[], eps = EPS): boolean {
  let sign = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    const r = points[(i + 2) % points.length];
    const k = cross(sub(q, p), sub(r, q));
    if (Math.abs(k) <= eps) continue;
    const s = Math.sign(k);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

/** Whether p lies inside a convex polygon, at least `margin` from every side (negative margin grows it). */
export function containsPoint(points: readonly Vec2[], p: Vec2, margin = 0): boolean {
  const ccw = signedArea(points) > 0 ? 1 : -1;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const e = sub(b, a);
    const len = Math.hypot(e.x, e.y);
    if (len === 0) continue;
    if ((ccw * cross(e, sub(p, a))) / len < margin) return false;
  }
  return true;
}

/**
 * Whether two convex polygons share an area thicker than `eps` (separating
 * axis test). Polygons that only touch along an edge or at a corner do not.
 */
export function overlaps(p: readonly Vec2[], q: readonly Vec2[], eps = EPS): boolean {
  return !separated(p, q, eps) && !separated(q, p, eps);
}

function separated(p: readonly Vec2[], q: readonly Vec2[], eps: number): boolean {
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    const nx = -(b.y - a.y);
    const ny = b.x - a.x;
    const len = Math.hypot(nx, ny);
    if (len === 0) continue;
    let pMin = Infinity;
    let pMax = -Infinity;
    for (const v of p) {
      const s = (v.x * nx + v.y * ny) / len;
      pMin = Math.min(pMin, s);
      pMax = Math.max(pMax, s);
    }
    let qMin = Infinity;
    let qMax = -Infinity;
    for (const v of q) {
      const s = (v.x * nx + v.y * ny) / len;
      qMin = Math.min(qMin, s);
      qMax = Math.max(qMax, s);
    }
    if (pMax <= qMin + eps || qMax <= pMin + eps) return true;
  }
  return false;
}

/**
 * Part of segment a → b strictly inside a convex polygon, shrunk by `margin`,
 * as a parameter range [t0, t1] along the segment, or null.
 */
export function clipSegment(points: readonly Vec2[], a: Vec2, b: Vec2, margin = EPS): [number, number] | null {
  const ccw = signedArea(points) > 0 ? 1 : -1;
  let t0 = 0;
  let t1 = 1;
  const d = sub(b, a);
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    const e = sub(q, p);
    const len = Math.hypot(e.x, e.y);
    if (len === 0) continue;
    // Inside means ccw·cross(e, x − p)/len ≥ margin, linear in t.
    const f0 = (ccw * cross(e, sub(a, p))) / len - margin;
    const fd = (ccw * cross(e, d)) / len;
    if (Math.abs(fd) <= 1e-15) {
      if (f0 < 0) return null;
      continue;
    }
    const t = -f0 / fd;
    if (fd > 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 >= t1) return null;
  }
  return [t0, t1];
}
