import { flatAngles, pose3d, posedPolygon, type Vec3 } from './pose3d';
import { edgeKey, type PaperState } from './state';
import type { Vec2 } from './geometry';

/**
 * Animating a manoeuvre (architecture §3.6, §4.3): crease angles move from
 * their values in one flat state to the other, linearly or through authored
 * keyframes, and every face is posed from the root. `clashes` samples that
 * motion and reports where faces pass through each other, which is what a
 * keyframe must then fix.
 */
export interface Keyframe {
  /** Progress 0..1 at which these angles hold. */
  readonly t: number;
  /** Crease angles by edge key; creases not listed are interpolated. */
  readonly angles: ReadonlyMap<string, number>;
}

/** A keyframe written by an author: crease angles by paper-space segment (every edge on it). */
export interface SegmentKeyframe {
  readonly t: number;
  readonly angles: readonly (readonly [Vec2, Vec2, number])[];
}

/** Resolve authored keyframes to edge keys on a given paper. */
export function resolveKeyframes(state: PaperState, frames: readonly SegmentKeyframe[]): Keyframe[] {
  const on = (q: Vec2, a: Vec2, b: Vec2) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const t = Math.min(1, Math.max(0, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2));
    return Math.hypot(q.x - (a.x + dx * t), q.y - (a.y + dy * t)) <= 1e-9;
  };
  return frames.map((f) => {
    const angles = new Map<string, number>();
    for (const [a, b, angle] of f.angles) {
      for (const e of state.edges) {
        if (e.faces.length !== 2) continue;
        if (on(state.vertices[e.vertices[0]], a, b) && on(state.vertices[e.vertices[1]], a, b)) angles.set(edgeKey(e.vertices[0], e.vertices[1]), angle);
      }
    }
    return { t: f.t, angles };
  });
}

/** Angles at progress t between two flat states with the same faces and edges. */
export function anglesAt(before: PaperState, after: PaperState, t: number, keyframes: readonly Keyframe[] = []): Map<string, number> {
  const a0 = flatAngles(before);
  const a1 = flatAngles(after);
  const frames = [{ t: 0, angles: a0 as ReadonlyMap<string, number> }, ...keyframes, { t: 1, angles: a1 }].sort((x, y) => x.t - y.t);
  const out = new Map<string, number>();
  for (const key of a1.keys()) {
    // Find the frames around t that set this crease.
    let lo = { t: 0, v: a0.get(key) ?? 0 };
    let hi = { t: 1, v: a1.get(key) ?? 0 };
    for (const f of frames) {
      const v = f.angles.get(key);
      if (v === undefined) continue;
      if (f.t <= t && f.t >= lo.t) lo = { t: f.t, v };
      if (f.t >= t && f.t <= hi.t) hi = { t: f.t, v };
    }
    const u = hi.t === lo.t ? 0 : (t - lo.t) / (hi.t - lo.t);
    out.set(key, lo.v + (hi.v - lo.v) * u);
  }
  return out;
}

/** Progress values (strictly between the two flat states) at which faces pass through each other. */
export function clashes(before: PaperState, after: PaperState, root: number, keyframes: readonly Keyframe[] = [], samples = 20): number[] {
  const out: number[] = [];
  for (let i = 0; i < samples; i++) {
    const t = (i + 0.5) / samples;
    if (clashPairs(before, after, root, t, keyframes, true).length > 0) out.push(t);
  }
  return out;
}

/** The pairs of faces that pass through each other at progress t (for authors: what a keyframe must fix). */
export function clashPairs(before: PaperState, after: PaperState, root: number, t: number, keyframes: readonly Keyframe[] = [], first = false): [number, number][] {
  const shareVertex = (f: number, g: number) => before.faces[f].vertices.some((v) => before.faces[g].vertices.includes(v));
  const T = pose3d(after, anglesAt(before, after, t, keyframes), root);
  const polys = after.faces.map((_, f) => posedPolygon(after, T[f], f));
  const pairs: [number, number][] = [];
  for (let f = 0; f < polys.length; f++) {
    for (let g = f + 1; g < polys.length; g++) {
      if (shareVertex(f, g)) continue;
      if (polygonsIntersect(polys[f], polys[g])) {
        pairs.push([f, g]);
        if (first) return pairs;
      }
    }
  }
  return pairs;
}

// --- Triangle intersection by separating axes, with a margin so touching and coplanar layers do not count.

const MARGIN = 1e-6;

function polygonsIntersect(p: Vec3[], q: Vec3[]): boolean {
  for (let i = 1; i + 1 < p.length; i++) {
    for (let j = 1; j + 1 < q.length; j++) {
      if (trianglesIntersect([p[0], p[i], p[i + 1]], [q[0], q[j], q[j + 1]])) return true;
    }
  }
  return false;
}

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const crossV = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const dotV = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;

function trianglesIntersect(a: Vec3[], b: Vec3[]): boolean {
  const na = crossV(sub(a[1], a[0]), sub(a[2], a[0]));
  const nb = crossV(sub(b[1], b[0]), sub(b[2], b[0]));
  const lenA = Math.hypot(na.x, na.y, na.z);
  const lenB = Math.hypot(nb.x, nb.y, nb.z);
  if (lenA < 1e-12 || lenB < 1e-12) return false;
  // Coplanar (stacked layers of a flat paper): never a clash; the stacking order handles them.
  const parallel = Math.hypot(...Object.values(crossV(na, nb))) / (lenA * lenB) < 1e-9;
  if (parallel && Math.abs(dotV(na, sub(b[0], a[0]))) / lenA < MARGIN) return false;
  const axes: Vec3[] = [na, nb];
  const ea = [sub(a[1], a[0]), sub(a[2], a[1]), sub(a[0], a[2])];
  const eb = [sub(b[1], b[0]), sub(b[2], b[1]), sub(b[0], b[2])];
  for (const u of ea) for (const v of eb) axes.push(crossV(u, v));
  for (const axis of axes) {
    const len = Math.hypot(axis.x, axis.y, axis.z);
    if (len < 1e-12) continue;
    const pa = a.map((p) => dotV(p, axis) / len);
    const pb = b.map((p) => dotV(p, axis) / len);
    if (Math.max(...pa) <= Math.min(...pb) + MARGIN || Math.max(...pb) <= Math.min(...pa) + MARGIN) return false;
  }
  return true;
}
