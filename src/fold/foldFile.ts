import { fromPoints, IDENTITY, isReflection, overlaps, signedArea, type Isometry, type Vec2 } from './geometry';
import { buildEdges, edgeKey, facePolygon, planeVertices, type Assignment, type Face, type PaperState } from './state';

/**
 * FOLD format export and import (https://github.com/edemaine/fold), so
 * standard origami tools can open a state. Frame 0 is the crease pattern
 * (paper space); file_frames[0] is the folded form, with faceOrders for
 * every pair of overlapping faces. Fields under the `papiro:` prefix keep
 * what FOLD cannot say exactly (face transforms, the full stacking order,
 * the turn-over flag), so import restores the state exactly.
 */
export interface FoldFile {
  file_spec: number;
  file_creator: string;
  file_classes: string[];
  frame_classes: string[];
  vertices_coords: [number, number][];
  edges_vertices: [number, number][];
  edges_assignment: Assignment[];
  faces_vertices: number[][];
  file_frames: {
    frame_classes: string[];
    frame_parent: number;
    frame_inherit: boolean;
    vertices_coords: [number, number][];
    faceOrders: [number, number, number][];
  }[];
  'papiro:faces_transform': [number, number, number, number, number, number][];
  'papiro:faces_order': number[];
  'papiro:flipped': boolean;
}

const pair = (p: Vec2): [number, number] => [p.x, p.y];

export function toFOLD(state: PaperState): FoldFile {
  const polys = state.faces.map((_, f) => facePolygon(state, f));
  const pos = new Array<number>(state.faces.length);
  state.order.forEach((f, i) => (pos[f] = i));

  // FOLD: [f, g, +1] means f lies on the side g's normal (its front) points to.
  const faceOrders: [number, number, number][] = [];
  for (let f = 0; f < polys.length; f++) {
    for (let g = f + 1; g < polys.length; g++) {
      if (!overlaps(polys[f], polys[g])) continue;
      const fAbove = pos[f] > pos[g];
      const gFrontUp = !isReflection(state.faces[g].transform);
      faceOrders.push([f, g, fAbove === gFrontUp ? 1 : -1]);
    }
  }

  return {
    file_spec: 1.2,
    file_creator: 'papiro',
    file_classes: ['singleModel'],
    frame_classes: ['creasePattern'],
    vertices_coords: state.vertices.map(pair),
    edges_vertices: state.edges.map((e) => [e.vertices[0], e.vertices[1]]),
    edges_assignment: state.edges.map((e) => e.assignment),
    faces_vertices: state.faces.map((f) => [...f.vertices]),
    file_frames: [
      {
        frame_classes: ['foldedForm'],
        frame_parent: 0,
        frame_inherit: true,
        vertices_coords: planeVertices(state).map(pair),
        faceOrders,
      },
    ],
    'papiro:faces_transform': state.faces.map(({ transform: t }) => [t.a, t.b, t.c, t.d, t.e, t.f]),
    'papiro:faces_order': [...state.order],
    'papiro:flipped': state.flipped,
  };
}

/**
 * Import. Files from other tools need the crease pattern; face transforms
 * then come from the folded form's vertex positions, and the stacking order
 * from faceOrders (a topological sort), when those are present.
 */
export function fromFOLD(file: Partial<FoldFile> & Pick<FoldFile, 'vertices_coords' | 'faces_vertices'>): PaperState {
  const vertices = file.vertices_coords.map(([x, y]) => ({ x, y }));
  const folded = file.file_frames?.find((fr) => fr.frame_classes?.includes('foldedForm'))?.vertices_coords;

  const faces: Face[] = file.faces_vertices.map((vs, f) => {
    const stored = file['papiro:faces_transform']?.[f];
    let transform: Isometry = IDENTITY;
    if (stored) {
      const [a, b, c, d, e, ff] = stored;
      transform = { a, b, c, d, e, f: ff };
    } else if (folded) {
      transform = transformFromFolded(vs.map((v) => vertices[v]), vs.map((v) => ({ x: folded[v][0], y: folded[v][1] })));
    }
    return { vertices: [...vs], transform };
  });

  const assignment = new Map<string, Assignment>();
  file.edges_vertices?.forEach(([a, b], i) => assignment.set(edgeKey(a, b), file.edges_assignment?.[i] ?? 'F'));
  const edges = buildEdges(faces, (key) => assignment.get(key) ?? 'F');

  const order = file['papiro:faces_order'] ?? orderFromFaceOrders(faces, file.file_frames?.[0]?.faceOrders ?? []);
  return { vertices, faces, edges, order: [...order], flipped: file['papiro:flipped'] ?? false, lastFold: null };
}

/** The isometry taking a face's paper polygon onto its folded polygon. */
function transformFromFolded(paper: Vec2[], plane: Vec2[]): Isometry {
  const reflected = signedArea(paper) > 0 !== signedArea(plane) > 0;
  return fromPoints(paper[0], paper[1], plane[0], plane[1], reflected);
}

/** Bottom-to-top order consistent with FOLD faceOrders, by topological sort (ties by face id). */
function orderFromFaceOrders(faces: Face[], faceOrders: [number, number, number][]): number[] {
  const n = faces.length;
  const below = Array.from({ length: n }, () => [] as number[]);
  const indegree = new Array<number>(n).fill(0);
  for (const [f, g, s] of faceOrders) {
    if (s === 0) continue;
    const gFrontUp = !isReflection(faces[g].transform);
    const fAbove = (s === 1) === gFrontUp;
    const [lo, hi] = fAbove ? [g, f] : [f, g];
    below[lo].push(hi);
    indegree[hi]++;
  }
  const ready = [...Array(n).keys()].filter((f) => indegree[f] === 0);
  const out: number[] = [];
  while (ready.length > 0) {
    ready.sort((a, b) => a - b);
    const f = ready.shift()!;
    out.push(f);
    for (const h of below[f]) if (--indegree[h] === 0) ready.push(h);
  }
  if (out.length !== n) throw new Error('FOLD faceOrders contain a cycle');
  return out;
}
