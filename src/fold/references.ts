import { clipSegment, containsPoint, dist, EPS, midpoint, type Vec2 } from './geometry';
import { facePolygon, planeToView, planeVertices, type PaperState } from './state';

/**
 * Snap references for a state (GDD §4.2), in the view frame:
 *
 *   points  every vertex (corners, crease ends, crease intersections) and the
 *           midpoint of every straight stretch of the outline and of every
 *           crease (a marked diagonal gives the centre of the paper)
 *   lines   the outline's straight stretches ('edge') and every crease or
 *           mark that is not on the outline ('crease')
 *
 * Coincident layers give one reference. Which references a level uses is
 * decided by the input layer (GDD §4.5).
 */
export interface ReferencePoint {
  readonly p: Vec2;
  readonly kind: 'vertex' | 'midpoint';
}

export interface ReferenceLine {
  readonly a: Vec2;
  readonly b: Vec2;
  readonly kind: 'edge' | 'crease';
}

export interface References {
  readonly points: readonly ReferencePoint[];
  readonly lines: readonly ReferenceLine[];
}

/** Distance off a segment at which coverage is sampled to tell outline from interior. */
const PROBE = 1e-6;

export function references(state: PaperState): References {
  const plane = planeVertices(state);
  const polys = state.faces.map((_, f) => facePolygon(state, f));
  const covered = (p: Vec2) => polys.some((poly) => containsPoint(poly, p, -EPS));

  // Every edge's image, merged into maximal straight stretches.
  const segments = state.edges.map((e) => ({ a: plane[e.vertices[0]], b: plane[e.vertices[1]] }));
  const stretches = mergeCollinear(segments);

  const lines: ReferenceLine[] = [];
  const points: ReferencePoint[] = [];
  const addPoint = (p: Vec2, kind: ReferencePoint['kind']) => {
    if (!points.some((q) => dist(q.p, p) <= EPS)) points.push({ p, kind });
  };

  for (const v of new Set(state.faces.flatMap((f) => f.vertices))) addPoint(plane[v], 'vertex');
  for (const s of stretches) {
    const m = midpoint(s.a, s.b);
    const len = dist(s.a, s.b);
    const nx = -(s.b.y - s.a.y) / len;
    const ny = (s.b.x - s.a.x) / len;
    const outline = !covered({ x: m.x + nx * PROBE, y: m.y + ny * PROBE }) || !covered({ x: m.x - nx * PROBE, y: m.y - ny * PROBE });
    lines.push({ a: s.a, b: s.b, kind: outline ? 'edge' : 'crease' });
    addPoint(m, 'midpoint');
  }

  const view = (p: Vec2) => planeToView(state, p);
  return {
    points: points.map((r) => ({ ...r, p: view(r.p) })),
    lines: lines.map((l) => ({ ...l, a: view(l.a), b: view(l.b) })),
  };
}

/**
 * Merge segments that lie on one line and overlap or touch into maximal
 * segments. Groups by line (direction folded into a half-turn, offset), then
 * merges intervals along it.
 */
export function mergeCollinear(segments: readonly { a: Vec2; b: Vec2 }[]): { a: Vec2; b: Vec2 }[] {
  type Group = { dx: number; dy: number; c: number; origin: Vec2; spans: [number, number][] };
  const groups: Group[] = [];
  for (const { a, b } of segments) {
    const len = dist(a, b);
    if (len <= EPS) continue;
    let dx = (b.x - a.x) / len;
    let dy = (b.y - a.y) / len;
    // One orientation per line.
    if (dx < -EPS || (Math.abs(dx) <= EPS && dy < 0)) {
      dx = -dx;
      dy = -dy;
    }
    const c = dx * a.y - dy * a.x; // signed offset of the line from the origin
    let group = groups.find((g) => Math.abs(g.dx * dy - g.dy * dx) <= EPS && Math.abs(g.c - c) <= EPS);
    if (!group) {
      group = { dx, dy, c, origin: a, spans: [] };
      groups.push(group);
    }
    const t = (p: Vec2) => (p.x - group.origin.x) * group.dx + (p.y - group.origin.y) * group.dy;
    const ta = t(a);
    const tb = t(b);
    group.spans.push(ta < tb ? [ta, tb] : [tb, ta]);
  }

  const out: { a: Vec2; b: Vec2 }[] = [];
  for (const g of groups) {
    g.spans.sort((p, q) => p[0] - q[0]);
    let [lo, hi] = g.spans[0];
    const emit = () =>
      out.push({
        a: { x: g.origin.x + g.dx * lo, y: g.origin.y + g.dy * lo },
        b: { x: g.origin.x + g.dx * hi, y: g.origin.y + g.dy * hi },
      });
    for (const [s0, s1] of g.spans.slice(1)) {
      if (s0 <= hi + EPS) hi = Math.max(hi, s1);
      else {
        emit();
        [lo, hi] = [s0, s1];
      }
    }
    emit();
  }
  return out;
}

/** Whether a point (view frame) lies on the paper, within `margin` outside its outline. */
export function onPaper(state: PaperState, p: Vec2, margin = EPS): boolean {
  const q = planeToView(state, p); // the view mirror is its own inverse
  return state.faces.some((_, f) => containsPoint(facePolygon(state, f), q, -margin));
}

/**
 * The parts of the infinite line through a and b (view frame) that cross the
 * paper, merged into maximal segments: where a fold along it would crease.
 */
export function lineOnPaper(state: PaperState, a: Vec2, b: Vec2): { a: Vec2; b: Vec2 }[] {
  const len = dist(a, b);
  if (len <= EPS) return [];
  const dx = (b.x - a.x) / len;
  const dy = (b.y - a.y) / len;
  // Far enough to cross the whole paper wherever it lies (it never leaves a few units of the origin).
  const far = 8;
  const p0 = planeToView(state, { x: a.x - dx * far, y: a.y - dy * far });
  const p1 = planeToView(state, { x: a.x + dx * far, y: a.y + dy * far });
  const pieces: { a: Vec2; b: Vec2 }[] = [];
  state.faces.forEach((_, f) => {
    const clip = clipSegment(facePolygon(state, f), p0, p1, -EPS);
    if (!clip || clip[1] - clip[0] <= 0) return;
    const at = (t: number) => planeToView(state, { x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t });
    pieces.push({ a: at(clip[0]), b: at(clip[1]) });
  });
  return mergeCollinear(pieces);
}
