import {
  anglesAt,
  apply3,
  distToSegment,
  edgeKey,
  facePolygon,
  flatAngles,
  planeToView,
  pose3d,
  posedPolygon,
  type Keyframe,
  type PaperState,
} from '../fold';
import { isReflection, overlaps, type Line, type Vec2 } from '../fold/geometry';
import { FINAL_POSE, PAPER } from '../data/scene';

/**
 * PaperState → 3D panels, without Three (architecture §4.1), so it runs and
 * is tested headless. The mesh builder only triangulates the panels.
 *
 * World frame: the view frame laid on the table, centred on the origin;
 * view (x, y) → world (X, Z) = ((x − ½)·size, (½ − y)·size), Y up. The view
 * is what the player sees, so a turned-over paper is drawn turned over while
 * the camera stays where it is.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Which side of the paper: the colour (front) or white (back). */
export type PaperSide = 'front' | 'back';

/**
 * A flat convex polygon, drawn on both sides. `a` is the side its winding
 * faces (counter-clockwise seen from that side), `b` the other.
 */
export interface Panel {
  points: Vec3[];
  /** Paper-space coordinates of each point, for the crease texture. */
  uv: Vec2[];
  a: PaperSide;
  b: PaperSide;
  /**
   * face: a face of the state; edge: the cut edge of a face's border (it
   * gives each layer its thickness); join: a bend or step between two faces.
   */
  kind: 'face' | 'edge' | 'join';
  /** The face a face or edge panel belongs to (and moves with); −1 for joins. */
  face: number;
}

export interface Layout {
  panels: Panel[];
}

const S = PAPER.size;
export const toWorld = (p: Vec2, y: number): Vec3 => ({ x: (p.x - 0.5) * S, y, z: (0.5 - p.y) * S });

/** Height of each layer level above the table. */
export const levelHeight = (level: number): number => PAPER.lift + level * PAPER.layerGap;

/**
 * Stacking level of every face, compacted per overlap: a face sits one
 * level above the highest face below it that it overlaps, so a thick point
 * does not thicken the rest of the paper. Returned with the order the player
 * sees, bottom to top.
 */
export function levels(state: PaperState): { level: number[]; viewOrder: number[] } {
  const polys = state.faces.map((_, f) => facePolygon(state, f));
  const viewOrder = state.flipped ? [...state.order].reverse() : [...state.order];
  const level = new Array<number>(state.faces.length).fill(0);
  for (let i = 0; i < viewOrder.length; i++) {
    const f = viewOrder[i];
    let l = 0;
    for (let j = 0; j < i; j++) {
      const g = viewOrder[j];
      if (level[g] + 1 > l && overlaps(polys[f], polys[g])) l = level[g] + 1;
    }
    level[f] = l;
  }
  return { level, viewOrder };
}

/** Which paper side faces up (towards the player's side of the table) for a face. */
export function topSide(state: PaperState, f: number): PaperSide {
  return isReflection(state.faces[f].transform) === state.flipped ? 'front' : 'back';
}

/** Newell normal of a polygon (not normalised). */
function normal(points: Vec3[]): Vec3 {
  const n = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    n.x += (p.y - q.y) * (p.z + q.z);
    n.y += (p.z - q.z) * (p.x + q.x);
    n.z += (p.x - q.x) * (p.y + q.y);
  }
  return n;
}

/** Panels for the faces of a state, each wound so its `a` side faces up. */
function facePanels(state: PaperState, level: number[]): Panel[] {
  return state.faces.map((_, f) => {
    const y = levelHeight(level[f]);
    let points = facePolygon(state, f).map((p) => toWorld(planeToView(state, p), y));
    let uv = state.faces[f].vertices.map((v) => state.vertices[v]);
    if (normal(points).y < 0) {
      points = points.reverse();
      uv = uv.reverse();
    }
    const top = topSide(state, f);
    return { points, uv, a: top, b: top === 'front' ? 'back' : 'front', kind: 'face' as const, face: f };
  });
}

/**
 * Closes the gaps between faces that meet along an edge at different
 * heights: a half-tube round each folded edge (its outside is the side the
 * lower face shows downwards), and a small wall where flat neighbours sit at
 * different levels.
 */
function joinPanels(state: PaperState, level: number[]): Panel[] {
  const out: Panel[] = [];
  const polys = state.faces.map((_, f) => facePolygon(state, f));
  for (const e of state.edges) {
    if (e.faces.length !== 2) continue;
    const [f, g] = e.faces;
    if (level[f] === level[g]) continue;
    const [lower, upper] = level[f] < level[g] ? [f, g] : [g, f];
    const t = state.faces[lower].transform;
    const v0 = state.vertices[e.vertices[0]];
    const v1 = state.vertices[e.vertices[1]];
    const p0 = planeToView(state, { x: t.a * v0.x + t.c * v0.y + t.e, y: t.b * v0.x + t.d * v0.y + t.f });
    const p1 = planeToView(state, { x: t.a * v1.x + t.c * v1.y + t.e, y: t.b * v1.x + t.d * v1.y + t.f });
    const y0 = levelHeight(level[lower]);
    const y1 = levelHeight(level[upper]);
    const lowerSide = topSide(state, lower);
    const underneath: PaperSide = lowerSide === 'front' ? 'back' : 'front';

    if (e.assignment === 'F') {
      // A wall: seen from either side, it shows the lower face's top.
      out.push({
        points: [toWorld(p0, y0), toWorld(p1, y0), toWorld(p1, y1), toWorld(p0, y1)],
        uv: [v0, v1, v1, v0],
        a: lowerSide,
        b: lowerSide,
        kind: 'join',
        face: -1,
      });
      continue;
    }

    // Outward: away from the lower face, in the table plane.
    const c = planeToView(state, centroidOf(polys[lower]));
    let ox = -(p1.y - p0.y);
    let oy = p1.x - p0.x;
    const len = Math.hypot(ox, oy);
    ox /= len;
    oy /= len;
    if ((c.x - p0.x) * ox + (c.y - p0.y) * oy > 0) {
      ox = -ox;
      oy = -oy;
    }
    const r = (y1 - y0) / 2;
    const mid = (y0 + y1) / 2;
    const n = PAPER.bendSegments;
    const ring = (k: number) => {
      const phi = -Math.PI / 2 + (Math.PI * k) / n;
      const out2 = (Math.cos(phi) * r) / S; // in view units
      const y = mid + Math.sin(phi) * r;
      return [toWorld({ x: p0.x + ox * out2, y: p0.y + oy * out2 }, y), toWorld({ x: p1.x + ox * out2, y: p1.y + oy * out2 }, y)];
    };
    for (let k = 0; k < n; k++) {
      const [a0, b0] = ring(k);
      const [a1, b1] = ring(k + 1);
      let points = [a0, b0, b1, a1];
      let uv = [v0, v1, v1, v0];
      // Wind so `a` faces outward (away from the tube's axis).
      const nrm = normal(points);
      const axisPoint = toWorld(p0, mid);
      const radial = { x: (a0.x + a1.x) / 2 - axisPoint.x, y: (a0.y + a1.y) / 2 - mid, z: (a0.z + a1.z) / 2 - axisPoint.z };
      if (nrm.x * radial.x + nrm.y * radial.y + nrm.z * radial.z < 0) {
        points = points.reverse();
        uv = uv.reverse();
      }
      out.push({ points, uv, a: underneath, b: lowerSide, kind: 'join', face: -1 });
    }
  }
  return out;
}

/**
 * The cut edge along every border edge: a strip one layer gap tall under the
 * face, so a stack of layers reads as solid paper instead of floating sheets
 * with the undersides showing between them.
 */
function edgePanels(state: PaperState, level: number[]): Panel[] {
  const out: Panel[] = [];
  for (const e of state.edges) {
    if (e.faces.length !== 1) continue;
    const f = e.faces[0];
    const t = state.faces[f].transform;
    const at = (v: number) => {
      const p = state.vertices[v];
      return planeToView(state, { x: t.a * p.x + t.c * p.y + t.e, y: t.b * p.x + t.d * p.y + t.f });
    };
    const p0 = at(e.vertices[0]);
    const p1 = at(e.vertices[1]);
    const top = levelHeight(level[f]);
    const bottom = top - PAPER.layerGap;
    const uv = [state.vertices[e.vertices[0]], state.vertices[e.vertices[1]]];
    out.push({
      points: [toWorld(p0, bottom), toWorld(p1, bottom), toWorld(p1, top), toWorld(p0, top)],
      uv: [uv[0], uv[1], uv[1], uv[0]],
      a: 'back',
      b: 'back',
      kind: 'edge',
      face: f,
    });
  }
  return out;
}

function centroidOf(points: Vec2[]): Vec2 {
  return { x: points.reduce((s, p) => s + p.x, 0) / points.length, y: points.reduce((s, p) => s + p.y, 0) / points.length };
}

/** The resting layout of a state. */
export function staticLayout(state: PaperState): Layout {
  const { level } = levels(state);
  return { panels: [...facePanels(state, level), ...edgePanels(state, level), ...joinPanels(state, level)] };
}

// ---------------------------------------------------------------------------
// Animation (architecture §4.2). A fold is drawn from the state *after* it:
// its `lastFold` says which faces moved, where they were, and about which
// line. The moving faces turn about that line by angle·π; the rest stays.

export interface FoldMotion {
  /** Panels before the fold, with the moving ones flagged. */
  panels: Panel[];
  moving: boolean[];
  /** Axis in world space, and the rotation sign that lifts the flap the right way. */
  origin: Vec3;
  axis: Vec3;
  sign: number;
}

/** Prepare a fold for animation, once; `foldPose` then poses it cheaply per frame. */
export function foldMotion(after: PaperState): FoldMotion {
  const lf = after.lastFold;
  if (!lf) throw new Error('foldMotion needs a state whose last action was a fold');
  const faces = after.faces.slice();
  lf.moved.forEach((f, i) => (faces[f] = { ...faces[f], transform: lf.transformsBefore[i] }));
  const before: PaperState = { ...after, faces, order: lf.orderBefore };
  const { level } = levels(before);
  const panels = [...facePanels(before, level), ...edgePanels(before, level)];
  const movedSet = new Set(lf.moved);
  const moving = panels.map((p) => movedSet.has(p.face));

  // Valley seen by the player: the flap rises. In the plane the moved block went to the top for "up".
  const upInPlane = movedSet.has(after.order[after.order.length - 1]);
  const rises = upInPlane !== after.flipped;
  const heights = panels.filter((p) => p.kind === 'face').map((p) => p.points[0].y);
  const yAxis = rises ? Math.max(...heights) : Math.min(...heights);
  const line: Line = lf.line;
  const origin = toWorld(planeToView(after, line.a), yAxis);
  const end = toWorld(planeToView(after, line.b), yAxis);
  const axis = normalize3({ x: end.x - origin.x, y: 0, z: end.z - origin.z });

  // Pick the sign that moves a flap point upwards (or downwards) at the start.
  const probe = panels.find((p, i) => moving[i] && p.kind === 'face')!.points;
  const c = average(probe);
  const lifted = rotateAbout(c, origin, axis, 0.1);
  const sign = (lifted.y > c.y) === rises ? 1 : -1;
  return { panels, moving, origin, axis, sign };
}

/** The fold at progress t (0 = before, 1 = flap turned over). */
export function foldPose(m: FoldMotion, t: number): Layout {
  const angle = m.sign * Math.PI * t;
  const panels = m.panels.map((p, i) =>
    m.moving[i] ? { ...p, points: p.points.map((q) => rotateAbout(q, m.origin, m.axis, angle)) } : p,
  );
  return liftAboveTable({ panels });
}

/** The whole sheet turning over about the view's vertical centre line, at progress t. */
export function turnOverPose(base: Layout, t: number): Layout {
  const origin = { x: 0, y: PAPER.lift, z: 0 };
  const axis = { x: 0, y: 0, z: 1 };
  const angle = Math.PI * t;
  return liftAboveTable({ panels: base.panels.map((p) => ({ ...p, points: p.points.map((q) => rotateAbout(q, origin, axis, angle)) })) });
}

/** Raise everything so nothing dips into the table (a flap folded under lifts the paper). */
function liftAboveTable(layout: Layout): Layout {
  let minY = Infinity;
  for (const p of layout.panels) for (const q of p.points) minY = Math.min(minY, q.y);
  const dy = PAPER.lift - minY;
  if (dy <= 1e-12) return layout;
  return { panels: layout.panels.map((p) => ({ ...p, points: p.points.map((q) => ({ x: q.x, y: q.y + dy, z: q.z })) })) };
}

function normalize3(v: Vec3): Vec3 {
  const l = Math.hypot(v.x, v.y, v.z);
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

function average(points: Vec3[]): Vec3 {
  const n = points.length;
  return {
    x: points.reduce((s, p) => s + p.x, 0) / n,
    y: points.reduce((s, p) => s + p.y, 0) / n,
    z: points.reduce((s, p) => s + p.z, 0) / n,
  };
}

/** Rodrigues' rotation of p about the line through origin along unit axis k. */
export function rotateAbout(p: Vec3, origin: Vec3, k: Vec3, angle: number): Vec3 {
  const vx = p.x - origin.x;
  const vy = p.y - origin.y;
  const vz = p.z - origin.z;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const dot = k.x * vx + k.y * vy + k.z * vz;
  const cx = k.y * vz - k.z * vy;
  const cy = k.z * vx - k.x * vz;
  const cz = k.x * vy - k.y * vx;
  return {
    x: origin.x + vx * c + cx * s + k.x * dot * (1 - c),
    y: origin.y + vy * c + cy * s + k.y * dot * (1 - c),
    z: origin.z + vz * c + cz * s + k.z * dot * (1 - c),
  };
}

// ---------------------------------------------------------------------------
// Manoeuvres (architecture §4.3): crease angles interpolated between the two
// flat states (with optional keyframes), every face posed from the root by
// pose3d; layer heights blend from the old stacking to the new one.

export interface PoseMotion {
  before: PaperState;
  after: PaperState;
  root: number;
  keyframes: readonly Keyframe[];
  h0: number[];
  h1: number[];
}

export function poseMotion(before: PaperState, after: PaperState, root: number, keyframes: readonly Keyframe[] = []): PoseMotion {
  const h0 = levels(before).level.map(levelHeight);
  const h1 = levels(after).level.map(levelHeight);
  return { before, after, root, keyframes, h0, h1 };
}

export function posePose(m: PoseMotion, t: number): Layout {
  const { after } = m;
  const T = pose3d(after, anglesAt(m.before, after, t, m.keyframes), m.root);
  const panels: Panel[] = after.faces.map((face, f) => {
    const h = m.h0[f] + (m.h1[f] - m.h0[f]) * t;
    const points = posedPolygon(after, T[f], f).map((q) => {
      // Seen from below when turned over: mirrored across x = ½ and upside down.
      const x = after.flipped ? 1 - q.x : q.x;
      const z = after.flipped ? -q.z : q.z;
      return { x: (x - 0.5) * S, y: h + z * S, z: (0.5 - q.y) * S };
    });
    // Paper order is counter-clockwise seen from the front, and every map here is a rotation.
    return { points, uv: face.vertices.map((v) => after.vertices[v]), a: 'front', b: 'back', kind: 'face', face: f };
  });
  return liftAboveTable({ panels });
}

// ---------------------------------------------------------------------------
// The final display pose of a figure (architecture §4.3): some creases open
// part way, and the whole figure turns from lying on the table to standing
// on it. Data is in the paper space of `state` (see FinalPoseSpec).

export interface FinalPoseInput {
  creases: readonly { line: readonly [Vec2, Vec2]; angle: number }[];
  ground: readonly [Vec2, Vec2, Vec2];
  facing: readonly [Vec2, Vec2];
}

export interface FinalMotion {
  state: PaperState;
  root: number;
  a0: Map<string, number>;
  a1: Map<string, number>;
  /** Layer height of each face above the table at rest, paper units. */
  h: number[];
  /** Rotation from lying (t = 0) to standing (t = 1): axis and angle, in world space. */
  axis: Vec3;
  angle: number;
  /** World rotation of paper space at rest (lying, as staticLayout draws it). */
  r0: number[];
}

type M3 = number[];
const mul = (a: M3, b: M3): M3 => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]));
const tr = (a: M3): M3 => [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]];
const mv = (a: M3, v: Vec3): Vec3 => ({ x: a[0] * v.x + a[1] * v.y + a[2] * v.z, y: a[3] * v.x + a[4] * v.y + a[5] * v.z, z: a[6] * v.x + a[7] * v.y + a[8] * v.z });
const sub3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot3 = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross3 = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });

/** Where a corner of some face is in a pose. */
function posedCorner(state: PaperState, T: ReturnType<typeof pose3d>, p: Vec2): Vec3 {
  const v = state.vertices.findIndex((q) => Math.abs(q.x - p.x) < 1e-7 && Math.abs(q.y - p.y) < 1e-7);
  const f = state.faces.findIndex((face) => face.vertices.includes(v));
  if (f === -1) throw new Error(`final pose: (${p.x}, ${p.y}) is not a corner of the folded paper`);
  return apply3(T[f], { x: p.x, y: p.y, z: 0 });
}

export function finalMotion(state: PaperState, spec: FinalPoseInput): FinalMotion {
  const a0 = flatAngles(state);
  const a1 = new Map(a0);
  // The face held still: one next to the first crease listed.
  let root = -1;
  for (const { line, angle } of spec.creases) {
    let found = false;
    for (const e of state.edges) {
      if (e.assignment !== 'V' && e.assignment !== 'M') continue;
      if (!e.vertices.every((v) => distToSegment(state.vertices[v], line[0], line[1]) <= 1e-7)) continue;
      const key = edgeKey(e.vertices[0], e.vertices[1]);
      a1.set(key, (Math.sign(a0.get(key)!) * angle * Math.PI) / 180);
      if (root === -1) root = e.faces[0];
      found = true;
    }
    if (!found) throw new Error(`final pose: no folded crease from (${line[0].x}, ${line[0].y}) to (${line[1].x}, ${line[1].y})`);
  }
  const h = levels(state).level.map((l) => (l * PAPER.layerGap) / S);

  // Lying: paper space → world as staticLayout draws it (view mirror when turned over).
  const r0: M3 = state.flipped ? [-1, 0, 0, 0, 0, -1, 0, -1, 0] : [1, 0, 0, 0, 0, 1, 0, -1, 0];
  // Standing: the three ground points lie on the table, the rest of the paper above them.
  const T = pose3d(state, a1, root);
  const [g0, g1, g2] = spec.ground.map((p) => posedCorner(state, T, p));
  let up = normalize3(cross3(sub3(g1, g0), sub3(g2, g0)));
  const middle = average(state.faces.flatMap((_, f) => posedPolygon(state, T[f], f)));
  if (dot3(up, sub3(middle, g0)) < 0) up = { x: -up.x, y: -up.y, z: -up.z };
  const ahead = sub3(posedCorner(state, T, spec.facing[1]), posedCorner(state, T, spec.facing[0]));
  const rise = dot3(ahead, up);
  const front = normalize3({ x: ahead.x - rise * up.x, y: ahead.y - rise * up.y, z: ahead.z - rise * up.z });
  const side = cross3(front, up);
  // World directions of front (to the left, turned towards the player) and side; up is +y.
  const yaw = (FINAL_POSE.yawDeg * Math.PI) / 180;
  const fw = { x: -Math.cos(yaw), y: 0, z: Math.sin(yaw) };
  const sw = cross3(fw, { x: 0, y: 1, z: 0 });
  const r1: M3 = [
    fw.x * front.x + sw.x * side.x, fw.x * front.y + sw.x * side.y, fw.x * front.z + sw.x * side.z,
    up.x, up.y, up.z,
    fw.z * front.x + sw.z * side.x, fw.z * front.y + sw.z * side.y, fw.z * front.z + sw.z * side.z,
  ];
  // The pose space of the lying layout is plane space with z up; express r1 relative to r0.
  const q = mul(r1, tr(r0)); // world(lying) → world(standing)
  const angle = Math.acos(Math.min(1, Math.max(-1, (q[0] + q[4] + q[8] - 1) / 2)));
  let axis = { x: q[7] - q[5], y: q[2] - q[6], z: q[3] - q[1] };
  const al = Math.hypot(axis.x, axis.y, axis.z);
  if (al < 1e-9) {
    // 0 or a half turn: take the axis from the symmetric part.
    axis = angle < 1e-6 ? { x: 1, y: 0, z: 0 } : normalize3({ x: Math.sqrt(Math.max(0, (q[0] + 1) / 2)), y: Math.sqrt(Math.max(0, (q[4] + 1) / 2)), z: Math.sqrt(Math.max(0, (q[8] + 1) / 2)) });
  } else axis = { x: axis.x / al, y: axis.y / al, z: axis.z / al };
  return { state, root, a0, a1, h, axis, angle, r0 };
}

export function finalPoseLayout(m: FinalMotion, t: number): Layout {
  const { state } = m;
  const angles = new Map<string, number>();
  for (const [k, v] of m.a0) angles.set(k, v + ((m.a1.get(k) ?? v) - v) * t);
  const T = pose3d(state, angles, m.root);
  // Rotation at t: the axis-angle from lying to standing, scaled, after the lying rotation.
  const c = Math.cos(m.angle * t);
  const s = Math.sin(m.angle * t);
  const { x, y, z } = m.axis;
  const rot: M3 = [
    c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s,
    y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s,
    z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c),
  ];
  const r = mul(rot, m.r0);
  const gap = 1 + (FINAL_POSE.layerGapScale - 1) * t;
  // Pose around the paper's centre, turned, then put back on the table at the middle.
  const centre = { x: 0.5, y: 0.5, z: 0 };
  const panels: Panel[] = state.faces.map((face, f) => {
    const T3 = T[f];
    // Layers keep their separation along each face's own normal, towards the side the player sees.
    const det = (isReflection(face.transform) ? -1 : 1) * (state.flipped ? -1 : 1);
    const nz = { x: T3.m[2] * det, y: T3.m[5] * det, z: T3.m[8] * det };
    const points = posedPolygon(state, T3, f).map((p) => {
      const h = m.h[f] * gap;
      const lifted = { x: p.x + nz.x * h, y: p.y + nz.y * h, z: p.z + nz.z * h };
      const w = mv(r, sub3(lifted, centre));
      return { x: w.x * S, y: PAPER.lift + w.y * S, z: w.z * S };
    });
    return { points, uv: face.vertices.map((v) => state.vertices[v]), a: 'front', b: 'back', kind: 'face', face: f };
  });
  return liftAboveTable({ panels });
}
