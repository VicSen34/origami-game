import type { References, Vec2 } from '../fold';
import type { ScreenPoint } from './gestures';

/**
 * Snapping (GDD §4.2). Targets live on the paper (view frame), the radius is
 * measured on screen. A reference point within the radius wins; otherwise
 * the pointer is moved onto the nearest edge or crease within the radius;
 * otherwise it stays where it is, unsnapped.
 */
export interface Projector {
  /** Paper (view frame) → screen, CSS px. */
  toScreen(p: Vec2): ScreenPoint;
  /** Screen → paper (view frame), on the paper's plane; null if the ray misses it. */
  toPaper(s: ScreenPoint): Vec2 | null;
}

export interface Snapped {
  /** Where the point is on the paper. */
  p: Vec2;
  /** What it snapped to. */
  to: 'point' | 'line' | null;
}

export function snap(screen: ScreenPoint, refs: References, project: Projector, radiusPx: number): Snapped | null {
  let best: Vec2 | null = null;
  let bestD = radiusPx;
  for (const r of refs.points) {
    const s = project.toScreen(r.p);
    const d = Math.hypot(s.x - screen.x, s.y - screen.y);
    if (d <= bestD) {
      bestD = d;
      best = r.p;
    }
  }
  if (best) return { p: best, to: 'point' };

  const raw = project.toPaper(screen);
  if (!raw) return null;

  let onLine: Vec2 | null = null;
  bestD = radiusPx;
  for (const l of refs.lines) {
    const q = closestOnSegment(raw, l.a, l.b);
    const s = project.toScreen(q);
    const d = Math.hypot(s.x - screen.x, s.y - screen.y);
    if (d <= bestD) {
      bestD = d;
      onLine = q;
    }
  }
  if (onLine) return { p: onLine, to: 'line' };
  return { p: raw, to: null };
}

export function closestOnSegment(p: Vec2, a: Vec2, b: Vec2): Vec2 {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return a;
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return { x: a.x + dx * t, y: a.y + dy * t };
}
