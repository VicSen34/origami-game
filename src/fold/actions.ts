import {
  applyTo,
  bisector,
  compose,
  containsPoint,
  overlaps,
  crossing,
  EPS,
  frame,
  isDegenerate,
  isReflection,
  reflection,
  sideIn,
  type Isometry,
  type Line,
  type Vec2,
} from './geometry';
import { solveManoeuvre, type ManoeuvreRefusal, type ManoeuvreSpec } from './manoeuvre';
import {
  buildEdges,
  edgeKey,
  planeVertices,
  viewToPlane,
  type Assignment,
  type Face,
  type PaperState,
} from './state';

/**
 * Actions (architecture §3.2) and `apply()`. Lines are in the view frame and
 * the paper on the left of line.a → line.b moves. Valley and mountain are as
 * the player sees them: a valley fold brings the flap towards the player.
 */

export type Sense = 'valley' | 'mountain';

export interface LineAction {
  readonly kind: 'fold' | 'crease';
  readonly line: Line;
  readonly sense: Sense;
  /** Fold only a flap (milestone 4); absent: through all layers. */
  readonly flap?: FlapChoice;
}

export type FoldAction =
  | (LineAction & { readonly kind: 'fold' })
  | (LineAction & { readonly kind: 'crease' })
  | { readonly kind: 'unfold' }
  | { readonly kind: 'turnOver' }
  /** An authored manoeuvre (architecture §3.6): squash, reverse fold, collapse. */
  | { readonly kind: 'manoeuvre'; readonly spec: ManoeuvreSpec };

export type Refusal =
  /** The line leaves no paper on the moving side, or none on the side that stays. */
  | { readonly reason: 'noPaperOnThatSide'; readonly side: 'moving' | 'fixed' }
  /** The two points of the line coincide. */
  | { readonly reason: 'invalidLine' }
  /** `unfold` with no fold to open. */
  | { readonly reason: 'nothingToUnfold' }
  /** Reserved: a fold that would separate paper joined off the fold line (the closure rules prevent it). */
  | { readonly reason: 'wouldTear' }
  | { readonly reason: 'blockedByLayer' }
  /** The manoeuvre does not apply to this paper. */
  | { readonly reason: 'manoeuvre'; readonly detail: ManoeuvreRefusal };

export type ApplyResult = { readonly ok: true; readonly state: PaperState } | { readonly ok: false; readonly refusal: Refusal };

const refuse = (refusal: Refusal): ApplyResult => ({ ok: false, refusal });

/** Pure: the same state and action always give the same result. */
export function apply(state: PaperState, action: FoldAction): ApplyResult {
  switch (action.kind) {
    case 'fold':
      return fold(state, action.line, action.sense, action.flap);
    case 'crease': {
      const folded = fold(state, action.line, action.sense, action.flap);
      return folded.ok ? unfold(folded.state) : folded;
    }
    case 'unfold':
      return unfold(state);
    case 'turnOver':
      return { ok: true, state: { ...state, flipped: !state.flipped } };
    case 'manoeuvre': {
      const r = solveManoeuvre(state, action.spec);
      return r.ok ? { ok: true, state: r.state } : refuse({ reason: 'manoeuvre', detail: r.reason });
    }
  }
}

/** The fold a drag describes: start lands on end, along their perpendicular bisector. */
export function foldFromDrag(start: Vec2, end: Vec2, sense: Sense = 'valley'): LineAction & { readonly kind: 'fold' } {
  return { kind: 'fold', line: bisector(start, end), sense };
}

/**
 * Which layers a fold moves. Absent: every layer on the moving side. Present:
 * the flap grabbed at `at` (view frame): each face under that point seeds a
 * moving set, grown by hinge and stacking closure (architecture §3.3); the
 * distinct sets are sorted from smallest to all layers, and `choice` picks
 * one (0 = the smallest flap that can move, GDD §4.3).
 */
export interface FlapChoice {
  readonly at: Vec2;
  readonly choice: number;
}

/** Simple fold (architecture §3.3). */
function fold(state: PaperState, viewLine: Line, sense: Sense, flap?: FlapChoice): ApplyResult {
  const prep = prepare(state, viewLine, sense);
  if ('refusal' in prep) return refuse(prep.refusal);
  const { line, up, s, vertices, assignment, crossings, halves } = prep;
  let { faces } = prep;
  const n0 = state.faces.length;

  // --- 2. Choose the moving faces.
  let moves = prep.left;
  if (flap) {
    const options = movingOptions(prep, viewToPlane(state, flap.at));
    moves = options[Math.min(Math.max(0, Math.floor(flap.choice)), options.length - 1)];
  }

  // Faces split by the line whose half on the moving side stays put are not
  // creased: put them back together, and drop crossing points no crease uses.
  const keep = (f: number) => moves[f];
  const needed = new Set<number>();
  for (const [f, other] of halves) {
    if (!keep(f)) continue;
    for (const v of [...faces[f].vertices, ...faces[other].vertices]) if (v >= state.vertices.length) needed.add(v);
  }
  const newId = new Map<number, number>();
  const finalFaces: Face[] = [];
  const finalMoves: boolean[] = [];
  for (let f = 0; f < n0; f++) {
    newId.set(f, f);
    finalMoves.push(moves[f]);
    if (!halves.has(f) || keep(f)) {
      finalFaces.push(faces[f]);
      continue;
    }
    const vs = state.faces[f].vertices;
    const merged: number[] = [];
    for (let i = 0; i < vs.length; i++) {
      merged.push(vs[i]);
      const x = crossings.get(edgeKey(vs[i], vs[(i + 1) % vs.length]));
      if (x !== undefined && needed.has(x)) merged.push(x);
    }
    finalFaces.push({ vertices: merged, transform: state.faces[f].transform });
  }
  for (let g = n0; g < faces.length; g++) {
    const orig = prep.halfOf[g];
    if (!keep(orig)) continue;
    newId.set(g, finalFaces.length);
    finalFaces.push(faces[g]);
    finalMoves.push(false);
  }
  faces = finalFaces;
  const orderBefore = prep.orderBefore.filter((f) => newId.has(f)).map((f) => newId.get(f)!);

  // --- 3. Creases: every edge between a moving and a fixed face (all on the line). Seen
  // from the fixed face's front, the flap comes up on a valley. Fixed faces keep their transforms.
  const frontUp = (f: number) => !isReflection(faces[f].transform);
  const creases: [number, number][] = [];
  const edges = buildEdges(faces, (key) => assignment.get(key) ?? 'F').map((e) => {
    if (e.faces.length !== 2 || finalMoves[e.faces[0]] === finalMoves[e.faces[1]]) return e;
    if (s[e.vertices[0]] !== 0 || s[e.vertices[1]] !== 0) throw new Error('fold: a moving face is joined off the line');
    const fixed = finalMoves[e.faces[0]] ? e.faces[1] : e.faces[0];
    creases.push([e.vertices[0], e.vertices[1]]);
    const valley = up === frontUp(fixed);
    return { ...e, assignment: (valley ? 'V' : 'M') as Assignment };
  });

  // --- 4. Reflect the moving faces.
  const r = reflection(line);
  const moved: number[] = [];
  const transformsBefore: Isometry[] = [];
  faces = faces.map((face, f) => {
    if (!finalMoves[f]) return face;
    moved.push(f);
    transformsBefore.push(face.transform);
    return { vertices: face.vertices, transform: compose(r, face.transform) };
  });

  // --- 5. Restack: the flap turns over as a block onto (or under) everything it lands on.
  const fixedOrder = orderBefore.filter((f) => !finalMoves[f]);
  const movedOrder = orderBefore.filter((f) => finalMoves[f]).reverse();
  const order = up ? [...fixedOrder, ...movedOrder] : [...movedOrder, ...fixedOrder];

  return {
    ok: true,
    state: {
      vertices,
      faces,
      edges,
      order,
      flipped: state.flipped,
      lastFold: { line, moved, transformsBefore, orderBefore, creases },
    },
  };
}

/** How many layer choices a fold grabbed at `at` offers (1: no choice). For the Capas stepper. */
export function flapOptionCount(state: PaperState, action: LineAction & { flap?: FlapChoice }): number {
  if (!action.flap) return 1;
  const prep = prepare(state, action.line, action.sense);
  if ('refusal' in prep) return 0;
  return movingOptions(prep, viewToPlane(state, action.flap.at)).length;
}

interface Prepared {
  line: Line;
  up: boolean;
  /** Signed distance per vertex (crossings included), 0 on the line. */
  s: number[];
  vertices: Vec2[];
  assignment: Map<string, Assignment>;
  crossings: Map<string, number>;
  /** Faces after splitting: left halves keep their id, right halves are appended. */
  faces: Face[];
  /** Per face after splitting: on the moving (left) side. */
  left: boolean[];
  /** Original id → its right half; and appended half → its original. */
  halves: Map<number, number>;
  halfOf: number[];
  orderBefore: number[];
}

/** Step 1: the line in the plane, sides, and every face the line crosses split in two. */
function prepare(state: PaperState, viewLine: Line, sense: Sense): Prepared | { refusal: Refusal } {
  if (isDegenerate(viewLine)) return { refusal: { reason: 'invalidLine' } };

  // Into the plane. Mirroring swaps left and right, so the points swap too.
  const a = viewToPlane(state, viewLine.a);
  const b = viewToPlane(state, viewLine.b);
  const line: Line = state.flipped ? { a: b, b: a } : { a, b };
  const up = (sense === 'valley') !== state.flipped;

  // Signed distance of every vertex from the line, welded to 0 within EPS.
  const lf = frame(line);
  const s = planeVertices(state).map((p) => {
    const d = sideIn(lf, p);
    return Math.abs(d) <= EPS ? 0 : d;
  });
  let anyLeft = false;
  let anyRight = false;
  for (const face of state.faces) {
    for (const v of face.vertices) {
      if (s[v] > 0) anyLeft = true;
      else if (s[v] < 0) anyRight = true;
    }
  }
  if (!anyLeft) return { refusal: { reason: 'noPaperOnThatSide', side: 'moving' } };
  if (!anyRight) return { refusal: { reason: 'noPaperOnThatSide', side: 'fixed' } };

  // Crossing points are shared through the edge they lie on.
  const vertices = state.vertices.slice();
  const assignment = new Map<string, Assignment>();
  for (const e of state.edges) assignment.set(edgeKey(e.vertices[0], e.vertices[1]), e.assignment);
  const crossings = new Map<string, number>();
  const crossingOn = (v: number, w: number): number => {
    const key = edgeKey(v, w);
    let x = crossings.get(key);
    if (x === undefined) {
      x = vertices.length;
      vertices.push(crossing(state.vertices[v], state.vertices[w], s[v], s[w]));
      s.push(0);
      crossings.set(key, x);
      // The two halves of a split edge keep its assignment.
      const inherited = assignment.get(key) ?? 'F';
      assignment.set(edgeKey(v, x), inherited);
      assignment.set(edgeKey(x, w), inherited);
    }
    return x;
  };

  const faces: Face[] = state.faces.slice();
  const left: boolean[] = [];
  const halves = new Map<number, number>();
  const halfOf: number[] = [];
  state.faces.forEach((face, f) => {
    const vs = face.vertices;
    let pos = false;
    let neg = false;
    for (const v of vs) {
      if (s[v] > 0) pos = true;
      else if (s[v] < 0) neg = true;
    }
    if (!(pos && neg)) {
      left[f] = pos;
      return;
    }
    const l: number[] = [];
    const r: number[] = [];
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      const w = vs[(i + 1) % vs.length];
      if (s[v] >= 0) l.push(v);
      if (s[v] <= 0) r.push(v);
      if ((s[v] > 0 && s[w] < 0) || (s[v] < 0 && s[w] > 0)) {
        const x = crossingOn(v, w);
        l.push(x);
        r.push(x);
      }
    }
    faces[f] = { vertices: l, transform: face.transform };
    left[f] = true;
    const other = faces.length;
    faces.push({ vertices: r, transform: face.transform });
    left[other] = false;
    halves.set(f, other);
    halfOf[other] = f;
  });

  // Each new half sits right above its other half: they do not overlap, so they share its place.
  const orderBefore: number[] = [];
  for (const f of state.order) {
    orderBefore.push(f);
    const other = halves.get(f);
    if (other !== undefined) orderBefore.push(other);
  }
  return { line, up, s, vertices, assignment, crossings, faces, left, halves, halfOf, orderBefore };
}

/**
 * The distinct moving sets a fold grabbed at `at` (plane) can have, smallest
 * first, all layers last. Each face on the moving side under the point seeds
 * a set, closed under:
 *   hinge     a face joined to a moving face by an edge off the fold line moves too
 *   stacking  a face lying over a moving face (under it, for a fold downwards) moves too
 */
function movingOptions(p: Prepared, at: Vec2): boolean[][] {
  const { faces, left, s, up } = p;
  const n = faces.length;
  const pos = new Array<number>(n);
  p.orderBefore.forEach((f, i) => (pos[f] = i));
  const polys = faces.map((face) => face.vertices.map((v) => applyTo(face.transform, p.vertices[v])));

  // Neighbours across edges off the fold line.
  const hinged: number[][] = Array.from({ length: n }, () => []);
  for (const e of buildEdges(faces, () => 'F')) {
    if (e.faces.length !== 2) continue;
    if (s[e.vertices[0]] === 0 && s[e.vertices[1]] === 0) continue;
    hinged[e.faces[0]].push(e.faces[1]);
    hinged[e.faces[1]].push(e.faces[0]);
  }
  const overlapCache = new Map<number, boolean>();
  const overlap = (f: number, g: number) => {
    const key = f < g ? f * n + g : g * n + f;
    let o = overlapCache.get(key);
    if (o === undefined) overlapCache.set(key, (o = overlaps(polys[f], polys[g])));
    return o;
  };
  const leftFaces = [...Array(n).keys()].filter((f) => left[f]);

  const closure = (seed: number): boolean[] => {
    const set = new Array<boolean>(n).fill(false);
    set[seed] = true;
    const queue = [seed];
    while (queue.length > 0) {
      const m = queue.pop()!;
      for (const g of hinged[m]) {
        if (!set[g] && left[g]) {
          set[g] = true;
          queue.push(g);
        }
      }
      for (const h of leftFaces) {
        if (set[h] || (up ? pos[h] < pos[m] : pos[h] > pos[m])) continue;
        if (overlap(m, h)) {
          set[h] = true;
          queue.push(h);
        }
      }
    }
    return set;
  };

  const seeds = leftFaces.filter((f) => containsPoint(polys[f], at, -1e-7));
  const options = new Map<string, boolean[]>();
  for (const seed of seeds) {
    const set = closure(seed);
    options.set(set.map((x) => (x ? 1 : 0)).join(''), set);
  }
  const all = left.slice();
  options.set(all.map((x) => (x ? 1 : 0)).join(''), all);
  const count = (set: boolean[]) => set.reduce((c, x) => c + (x ? 1 : 0), 0);
  return [...options.values()].sort((a, b) => count(a) - count(b));
}

/** Open the last fold exactly, leaving its creases as flat marks. */
function unfold(state: PaperState): ApplyResult {
  const last = state.lastFold;
  if (!last) return refuse({ reason: 'nothingToUnfold' });
  const faces = state.faces.slice();
  last.moved.forEach((f, i) => {
    faces[f] = { vertices: faces[f].vertices, transform: last.transformsBefore[i] };
  });
  const marks = new Set(last.creases.map(([a, b]) => edgeKey(a, b)));
  const edges = state.edges.map((e) =>
    marks.has(edgeKey(e.vertices[0], e.vertices[1])) ? { ...e, assignment: 'F' as Assignment } : e,
  );
  return { ok: true, state: { ...state, faces, edges, order: last.orderBefore, lastFold: null } };
}
