import { applyTo, compose, isometryEquals, isReflection, overlaps, reflection, signedArea, type Isometry, type Vec2 } from './geometry';
import { checkInvariants } from './invariants';
import type { SegmentKeyframe } from './motion';
import { buildEdges, edgeKey, facePolygon, type Assignment, type Face, type PaperState } from './state';

/**
 * Authored manoeuvres (architecture §3.6): squash, reverse fold, collapse.
 * A manoeuvre is written as a change of crease assignments, never as
 * coordinates: these creases fold, these go flat. Everything else is
 * computed and checked:
 *
 *   geometry   face positions by reflecting across folded creases along a
 *              spanning tree from a face the manoeuvre does not touch; every
 *              other crease closes a loop and must agree (flat-foldable)
 *   stacking   searched: the faces that move are placed among the others,
 *              which keep their order; each candidate must pass every invariant
 *              (valley and mountain then follow from the order). Several
 *              solutions: the spec's `solution` picks one. None: refused.
 *
 * Creases are named by paper-space segments, so a spec does not depend on
 * vertex ids: every edge lying on a segment is affected.
 */
export interface ManoeuvreSpec {
  readonly id: string;
  readonly fold: readonly (readonly [Vec2, Vec2])[];
  readonly flat: readonly (readonly [Vec2, Vec2])[];
  /** Which stacking solution to use when there are several (the author's pick). */
  readonly solution?: number;
  /**
   * Animation only: crease angles at intermediate times, where a straight
   * interpolation would pass paper through paper (checked by check:figures).
   */
  readonly keyframes?: readonly SegmentKeyframe[];
}

export type ManoeuvreRefusal = 'missingCrease' | 'notFlatFoldable' | 'noStacking' | 'tooComplex';

export type ManoeuvreResult =
  | { readonly ok: true; readonly state: PaperState; readonly solutions: number; readonly root: number }
  | { readonly ok: false; readonly reason: ManoeuvreRefusal; readonly detail?: string };

/** Above this many stacking candidates the search gives up (author a smaller manoeuvre). */
const MAX_CANDIDATES = 200_000;
/** Solutions collected before stopping. */
const MAX_SOLUTIONS = 64;

export function solveManoeuvre(state: PaperState, spec: ManoeuvreSpec): ManoeuvreResult {
  const n = state.faces.length;
  const onSegment = (seg: readonly [Vec2, Vec2]) => (v: number) => distToSegment(state.vertices[v], seg[0], seg[1]) <= 1e-9;
  const edgesOn = (seg: readonly [Vec2, Vec2]) => {
    const on = onSegment(seg);
    return state.edges.filter((e) => e.faces.length === 2 && on(e.vertices[0]) && on(e.vertices[1]));
  };

  // --- Which edges change.
  const target = new Map<string, boolean>(); // edge key → folded after the manoeuvre
  for (const [list, folded] of [[spec.fold, true], [spec.flat, false]] as const) {
    for (const seg of list) {
      const found = edgesOn(seg);
      if (found.length === 0) return { ok: false, reason: 'missingCrease', detail: JSON.stringify(seg) };
      for (const e of found) target.set(edgeKey(e.vertices[0], e.vertices[1]), folded);
    }
  }
  const isFolded = (key: string, a: Assignment) => target.get(key) ?? (a === 'V' || a === 'M');
  const changed = new Set(
    state.edges.filter((e) => {
      const key = edgeKey(e.vertices[0], e.vertices[1]);
      return target.has(key) && target.get(key) !== (e.assignment === 'V' || e.assignment === 'M');
    }),
  );
  const touched = new Set<number>();
  for (const e of changed) for (const f of e.faces) touched.add(f);

  // --- Geometry: reflect across folded creases along a spanning tree from an untouched face.
  // The face held still: one the manoeuvre does not touch, else the largest.
  const area = (f: number) => Math.abs(signedArea(state.faces[f].vertices.map((v) => state.vertices[v])));
  const root =
    state.order.find((f) => !touched.has(f)) ??
    [...Array(n).keys()].reduce((best, f) => (area(f) > area(best) + 1e-12 ? f : best), 0);
  const transforms: (Isometry | null)[] = new Array(n).fill(null);
  transforms[root] = state.faces[root].transform;
  const adjacency: { other: number; edge: (typeof state.edges)[number] }[][] = Array.from({ length: n }, () => []);
  for (const e of state.edges) {
    if (e.faces.length !== 2) continue;
    adjacency[e.faces[0]].push({ other: e.faces[1], edge: e });
    adjacency[e.faces[1]].push({ other: e.faces[0], edge: e });
  }
  const across = (from: Isometry, e: (typeof state.edges)[number]): Isometry => {
    if (!isFolded(edgeKey(e.vertices[0], e.vertices[1]), e.assignment)) return from;
    const a = applyTo(from, state.vertices[e.vertices[0]]);
    const b = applyTo(from, state.vertices[e.vertices[1]]);
    return compose(reflection({ a, b }), from);
  };
  const queue = [root];
  while (queue.length > 0) {
    const f = queue.shift()!;
    for (const { other, edge } of adjacency[f]) {
      if (transforms[other]) continue;
      transforms[other] = across(transforms[f]!, edge);
      queue.push(other);
    }
  }
  // Every crease off the tree closes a loop: it must agree.
  for (const e of state.edges) {
    if (e.faces.length !== 2) continue;
    const [f, g] = e.faces;
    if (!isometryEquals(across(transforms[f]!, e), transforms[g]!, 1e-7)) {
      return { ok: false, reason: 'notFlatFoldable', detail: `edge ${e.vertices.join('-')}` };
    }
  }
  const faces: Face[] = state.faces.map((face, f) => ({ vertices: face.vertices, transform: transforms[f]! }));

  // --- Stacking: the faces that move are placed anew; every other face keeps its order
  // (continuity: a face next to a changed crease that stays put keeps its place).
  const involved = [...Array(n).keys()].filter((f) => !isometryEquals(faces[f].transform, state.faces[f].transform, 1e-9));
  const involvedSet = new Set(involved);
  const draft: PaperState = { ...state, faces, lastFold: null };
  const polys = faces.map((_, f) => facePolygon(draft, f));
  const others = state.order.filter((f) => !involvedSet.has(f));
  const relevant = others.filter((u) => involved.some((f) => overlaps(polys[u], polys[f])));
  const relevantSet = new Set(relevant);

  // Candidates: k involved faces placed in order among m relevant ones, (m+1)(m+2)…(m+k).
  const k = involved.length;
  let candidates = 1;
  for (let i = 1; i <= k; i++) candidates *= relevant.length + i;
  if (candidates > MAX_CANDIDATES) return { ok: false, reason: 'tooComplex', detail: `${candidates} stacking candidates` };

  const keyOf = (e: (typeof state.edges)[number]) => edgeKey(e.vertices[0], e.vertices[1]);
  const originalAssignment = new Map(state.edges.map((e) => [keyOf(e), e.assignment]));
  const build = (order: number[]): PaperState => {
    const pos = new Array<number>(n);
    order.forEach((f, i) => (pos[f] = i));
    const edges = buildEdges(faces, () => 'F').map((e) => {
      if (e.faces.length !== 2) return e;
      if (!isFolded(keyOf(e), originalAssignment.get(keyOf(e)) ?? 'F')) return { ...e, assignment: 'F' as Assignment };
      // Valley seen from f's front: g lies on f's front side.
      const [f, g] = e.faces;
      const valley = pos[g] > pos[f] === !isReflection(faces[f].transform);
      return { ...e, assignment: (valley ? 'V' : 'M') as Assignment };
    });
    return { ...draft, edges, order };
  };

  // Orders that differ only between faces that do not overlap are the same paper:
  // solutions are told apart by the order of every overlapping pair.
  const overlapping: [number, number][] = [];
  for (let f = 0; f < n; f++) for (let g = f + 1; g < n; g++) if (overlaps(polys[f], polys[g])) overlapping.push([f, g]);
  const signature = (order: number[]) => {
    const pos = new Array<number>(n);
    order.forEach((f, i) => (pos[f] = i));
    return overlapping.map(([f, g]) => (pos[f] < pos[g] ? '0' : '1')).join('');
  };
  const seen = new Set<string>();
  let examined = 0;
  const solutions: PaperState[] = [];
  const sequence: number[] = [];
  const used = new Set<number>();
  const embed = (seq: number[]): number[] => {
    // Each involved face goes right before the next relevant face that follows it in seq.
    const out: number[] = [];
    let i = 0;
    for (const u of others) {
      if (relevantSet.has(u)) {
        while (i < seq.length && seq[i] !== u) out.push(seq[i++]);
        i++; // u itself
      }
      out.push(u);
    }
    while (i < seq.length) out.push(seq[i++]);
    return out;
  };
  const search = (r: number): void => {
    if (solutions.length >= MAX_SOLUTIONS) return;
    if (sequence.length === relevant.length + k) {
      const order = embed(sequence);
      const sig = signature(order);
      if (seen.has(sig)) return;
      seen.add(sig);
      examined++;
      const candidate = build(order);
      if (checkInvariants(candidate).length === 0) solutions.push(candidate);
      return;
    }
    if (r < relevant.length) {
      sequence.push(relevant[r]);
      search(r + 1);
      sequence.pop();
    }
    for (const f of involved) {
      if (used.has(f)) continue;
      used.add(f);
      sequence.push(f);
      search(r);
      sequence.pop();
      used.delete(f);
    }
  };
  search(0);
  if (solutions.length === 0) return { ok: false, reason: 'noStacking', detail: `${examined} stackings examined` };
  const pick = Math.min(Math.max(0, spec.solution ?? 0), solutions.length - 1);
  return { ok: true, state: solutions[pick], solutions: solutions.length, root };
}

/** Distance from a point to a segment (creases are named by paper-space segments). */
export function distToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/** Exact identity of a state's paper, for a manoeuvre's precondition (canonical matching is milestone 5). */
export function stateKey(state: PaperState): string {
  const r = (x: number) => Math.round(x * 1e7) / 1e7 + 0;
  const faces = state.faces.map((face, f) =>
    facePolygon(state, f)
      .map((p) => `${r(p.x)},${r(p.y)}`)
      .join(' ') + `|${face.vertices.map((v) => `${r(state.vertices[v].x)},${r(state.vertices[v].y)}`).join(' ')}`,
  );
  const order = state.order.map((f) => faces[f]);
  return `${state.flipped ? 'F' : 'U'}:${order.join(';')}`;
}

