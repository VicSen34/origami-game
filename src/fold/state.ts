import { applyTo, IDENTITY, isReflection, type Isometry, type Line, type Vec2 } from './geometry';

/**
 * PaperState (architecture §3.1). The paper is always flat-folded between
 * actions. States are immutable: actions build new ones.
 *
 * Three frames are involved:
 *   paper space   the unfolded unit square, front side up; vertices live here
 *   plane         the folded plane; face transforms map paper space into it,
 *                 and +z (towards the player before any turn-over) is "up"
 *   view          the plane as the player sees it: the same, mirrored across
 *                 x = ½ while the paper is turned over
 *
 * Actions and references use the view frame, so input never needs to know
 * whether the paper has been turned over.
 */

/** FOLD edge assignments: border, valley, mountain, flat (a crease that was unfolded). */
export type Assignment = 'B' | 'V' | 'M' | 'F';

export interface Face {
  /** Vertex ids, counter-clockwise in paper space. Always convex. */
  readonly vertices: readonly number[];
  /** Paper space → plane. A reflection means the face shows its back upwards. */
  readonly transform: Isometry;
}

export interface Edge {
  /** Vertex ids, lower first. */
  readonly vertices: readonly [number, number];
  /**
   * Valley and mountain are as seen from the paper's front, as in FOLD. B for
   * edges of the square, F for marks of unfolded creases.
   */
  readonly assignment: Assignment;
  /** One face for a border edge, two otherwise. */
  readonly faces: readonly number[];
}

/** What `unfold` needs to open the last fold exactly. */
export interface LastFold {
  /** Fold line in the plane. */
  readonly line: Line;
  readonly moved: readonly number[];
  /** Transforms of the moved faces before the fold. */
  readonly transformsBefore: readonly Isometry[];
  /** Stacking order just after the split, before the moved faces were reordered. */
  readonly orderBefore: readonly number[];
  /** Edges the fold turned into creases, as vertex pairs. */
  readonly creases: readonly (readonly [number, number])[];
}

export interface PaperState {
  readonly vertices: readonly Vec2[];
  readonly faces: readonly Face[];
  readonly edges: readonly Edge[];
  /** Face ids from bottom to top in the plane (−z to +z). */
  readonly order: readonly number[];
  /** Whether the player is looking at the underside (the plane seen from −z). */
  readonly flipped: boolean;
  /** The most recent fold, while it can still be opened; null after any other change. */
  readonly lastFold: LastFold | null;
}

export const edgeKey = (a: number, b: number): string => (a < b ? `${a},${b}` : `${b},${a}`);

/** A fresh unit square, front (colour) up. */
export function squareState(): PaperState {
  const vertices = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ];
  const faces: Face[] = [{ vertices: [0, 1, 2, 3], transform: IDENTITY }];
  return { vertices, faces, edges: buildEdges(faces, () => 'B'), order: [0], flipped: false, lastFold: null };
}

/**
 * Edge list derived from the faces' sides, in first-seen order, with the
 * assignment for each looked up by key. Sides with one face are borders.
 */
export function buildEdges(faces: readonly Face[], assignmentOf: (key: string) => Assignment): Edge[] {
  const byKey = new Map<string, { vertices: [number, number]; faces: number[] }>();
  faces.forEach((face, f) => {
    const vs = face.vertices;
    for (let i = 0; i < vs.length; i++) {
      const a = vs[i];
      const b = vs[(i + 1) % vs.length];
      const key = edgeKey(a, b);
      const entry = byKey.get(key);
      if (entry) entry.faces.push(f);
      else byKey.set(key, { vertices: a < b ? [a, b] : [b, a], faces: [f] });
    }
  });
  return [...byKey.entries()].map(([key, e]) => ({
    vertices: e.vertices,
    faces: e.faces,
    assignment: e.faces.length === 1 ? 'B' : assignmentOf(key),
  }));
}

/** Position of a face's corners in the plane. */
export function facePolygon(state: PaperState, f: number): Vec2[] {
  const face = state.faces[f];
  return face.vertices.map((v) => applyTo(face.transform, state.vertices[v]));
}

/** Paper-space polygon of a face. */
export function facePaperPolygon(state: PaperState, f: number): Vec2[] {
  return state.faces[f].vertices.map((v) => state.vertices[v]);
}

/** Position of every vertex in the plane (vertices no face uses are left at their paper position). */
export function planeVertices(state: PaperState): Vec2[] {
  const out = state.vertices.slice();
  const done = new Uint8Array(out.length);
  for (const face of state.faces) {
    for (const v of face.vertices) {
      if (done[v]) continue;
      done[v] = 1;
      out[v] = applyTo(face.transform, state.vertices[v]);
    }
  }
  return out;
}

/** Whether a face shows its front (colour) upwards in the plane. */
export const showsFrontUp = (state: PaperState, f: number): boolean => !isReflection(state.faces[f].transform);

/** View ↔ plane. The same mirror both ways. */
export function viewToPlane(state: PaperState, p: Vec2): Vec2 {
  return state.flipped ? { x: 1 - p.x, y: p.y } : p;
}
export const planeToView = viewToPlane;

/** Where a paper-space point of the sheet is, in the view frame (any face that has it as a corner). */
export function viewOf(state: PaperState, paperPoint: Vec2): Vec2 | null {
  const v = state.vertices.findIndex((q) => Math.abs(q.x - paperPoint.x) < 1e-9 && Math.abs(q.y - paperPoint.y) < 1e-9);
  const face = state.faces.find((f) => f.vertices.includes(v));
  return face ? planeToView(state, applyTo(face.transform, state.vertices[v])) : null;
}
