import { applyTo, isReflection, type Vec2 } from './geometry';
import { edgeKey, type PaperState } from './state';

/**
 * Flat state + fold angles → 3D face transforms (architecture §4.3). Walks a
 * spanning tree of faces from a root; each child turns about the crease it
 * shares with its parent by that crease's angle. Used for manoeuvre
 * animations and final poses. Non-tree creases are not enforced: at angles
 * that are not rigidly foldable they open slightly (animation only).
 *
 * Angles are signed like FOLD's fold angles: positive is a valley seen from
 * the paper's front (the faces close on the front), negative a mountain;
 * ±π is folded flat, 0 is open. Units: paper space, z up.
 */
export interface Transform3 {
  /** Row-major 3×3 rotation. */
  readonly m: readonly number[];
  readonly t: readonly [number, number, number];
}

export type Vec3 = { x: number; y: number; z: number };

export function apply3(T: Transform3, p: Vec3): Vec3 {
  const m = T.m;
  return {
    x: m[0] * p.x + m[1] * p.y + m[2] * p.z + T.t[0],
    y: m[3] * p.x + m[4] * p.y + m[5] * p.z + T.t[1],
    z: m[6] * p.x + m[7] * p.y + m[8] * p.z + T.t[2],
  };
}

function compose3(A: Transform3, B: Transform3): Transform3 {
  const a = A.m;
  const b = B.m;
  const m: number[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]);
  const t = apply3(A, { x: B.t[0], y: B.t[1], z: B.t[2] });
  return { m, t: [t.x, t.y, t.z] };
}

/** Rotation by `angle` about the line through p along unit direction d (in the z = 0 plane). */
function rotationAbout(p: Vec2, d: Vec2, angle: number): Transform3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const x = d.x;
  const y = d.y;
  // Rodrigues for k = (x, y, 0).
  const m = [c + x * x * (1 - c), x * y * (1 - c), y * s, x * y * (1 - c), c + y * y * (1 - c), -x * s, -y * s, x * s, c];
  const q = { x: p.x, y: p.y, z: 0 };
  const rq = apply3({ m, t: [0, 0, 0] }, q);
  return { m, t: [q.x - rq.x, q.y - rq.y, q.z - rq.z] };
}

/** The flat transform of a face as 3D: its 2D isometry, with z flipped when it shows its back. */
export function flatTransform(state: PaperState, f: number): Transform3 {
  const t = state.faces[f].transform;
  const z = isReflection(t) ? -1 : 1;
  return { m: [t.a, t.c, 0, t.b, t.d, 0, 0, 0, z], t: [t.e, t.f, 0] };
}

/** Signed fold angle of every crease in a flat state: ±π folded (valley +), 0 flat. */
export function flatAngles(state: PaperState): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of state.edges) {
    if (e.faces.length !== 2) continue;
    out.set(edgeKey(e.vertices[0], e.vertices[1]), e.assignment === 'V' ? Math.PI : e.assignment === 'M' ? -Math.PI : 0);
  }
  return out;
}

/**
 * Pose every face for the given crease angles, the root face held at its flat
 * position. Crease angles missing from the map count as 0.
 */
export function pose3d(state: PaperState, angles: ReadonlyMap<string, number>, root: number): Transform3[] {
  const n = state.faces.length;
  const out: (Transform3 | null)[] = new Array(n).fill(null);
  out[root] = flatTransform(state, root);
  const adjacency: { other: number; v: [number, number] }[][] = Array.from({ length: n }, () => []);
  for (const e of state.edges) {
    if (e.faces.length !== 2) continue;
    adjacency[e.faces[0]].push({ other: e.faces[1], v: [e.vertices[0], e.vertices[1]] });
    adjacency[e.faces[1]].push({ other: e.faces[0], v: [e.vertices[0], e.vertices[1]] });
  }
  const queue = [root];
  while (queue.length > 0) {
    const f = queue.shift()!;
    for (const { other, v } of adjacency[f]) {
      if (out[other]) continue;
      // In the parent's paper frame, turn the child about the shared crease. The axis points
      // so the child lies on its left: a positive angle then lifts it towards +z (the front).
      const a = state.vertices[v[0]];
      const b = state.vertices[v[1]];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      let d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
      const c = centroidOf(state, other);
      if (d.x * (c.y - a.y) - d.y * (c.x - a.x) < 0) d = { x: -d.x, y: -d.y };
      const angle = angles.get(edgeKey(v[0], v[1])) ?? 0;
      // Both live in paper space: rotate the child's paper coordinates, then place them as the parent.
      out[other] = compose3(out[f]!, rotationAbout(a, d, angle));
      queue.push(other);
    }
  }
  return out.map((t) => t!);
}

function centroidOf(state: PaperState, f: number): Vec2 {
  const vs = state.faces[f].vertices.map((v) => state.vertices[v]);
  return { x: vs.reduce((s, p) => s + p.x, 0) / vs.length, y: vs.reduce((s, p) => s + p.y, 0) / vs.length };
}

/** A face's corners posed in 3D. */
export function posedPolygon(state: PaperState, T: Transform3, f: number): Vec3[] {
  return state.faces[f].vertices.map((v) => apply3(T, { x: state.vertices[v].x, y: state.vertices[v].y, z: 0 }));
}

/** Flat 2D position of a face's corners, for comparison with a pose at full angles. */
export function flatPolygon(state: PaperState, f: number): Vec2[] {
  return state.faces[f].vertices.map((v) => applyTo(state.faces[f].transform, state.vertices[v]));
}

/**
 * How far crease angles are from a pose real paper can take: the widest
 * opening along a shared crease, in paper units (0 when they close). Posing
 * from one face only enforces the creases of its spanning tree, and a wrong
 * angle on another crease can go unseen, so every face is tried as the root.
 */
export function closureGap(state: PaperState, angles: ReadonlyMap<string, number>): number {
  let gap = 0;
  for (let root = 0; root < state.faces.length; root++) {
    const T = pose3d(state, angles, root);
    for (const e of state.edges) {
      if (e.faces.length !== 2) continue;
      for (const v of e.vertices) {
        const q = { ...state.vertices[v], z: 0 };
        const [a, b] = e.faces.map((f) => apply3(T[f], q));
        gap = Math.max(gap, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z));
      }
    }
  }
  return gap;
}
