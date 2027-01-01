import { apply, type FoldAction } from './actions';
import { cross, overlaps, sub, type Vec2 } from './geometry';
import { mergeCollinear } from './references';
import { facePolygon, squareState, type PaperState } from './state';

/**
 * Canonical state keys and the solution path graph (architecture §3.7).
 *
 * A key says what the paper is, independent of how it got there: its creases
 * and marks (maximal paper-space segments, with their sense) and, for every
 * pair of faces that overlap, which lies above, faces named by their
 * paper-space outline. It is normalised over the 8 symmetries of the square
 * and turning over (the smallest of the 16 variants), so folding "the other
 * diagonal" or working on the paper upside down is the same paper. Where it
 * lies on the table is not part of it.
 *
 * Comparison is exact: coordinates are rounded to 1e-6 only to absorb the
 * floating-point noise of different routes to the same exact geometry; there
 * is no tolerance band and the player's line is never corrected.
 */

/** The 8 symmetries of the unit square, as maps of paper space. Index 0 is the identity. */
export const SYMMETRIES: readonly ((p: Vec2) => Vec2)[] = [
  (p) => ({ x: p.x, y: p.y }),
  (p) => ({ x: 1 - p.y, y: p.x }), // quarter turn
  (p) => ({ x: 1 - p.x, y: 1 - p.y }), // half turn
  (p) => ({ x: p.y, y: 1 - p.x }), // three quarters
  (p) => ({ x: 1 - p.x, y: p.y }), // mirror across x = ½
  (p) => ({ x: p.x, y: 1 - p.y }), // mirror across y = ½
  (p) => ({ x: p.y, y: p.x }), // mirror across y = x
  (p) => ({ x: 1 - p.y, y: 1 - p.x }), // mirror across x + y = 1
];

/** Index of the inverse symmetry. */
export const INVERSE: readonly number[] = [0, 3, 2, 1, 4, 5, 6, 7];

export interface CanonicalKey {
  readonly key: string;
  /**
   * The symmetries that produce the key (each maps this state's paper space to
   * the canonical frame): more than one when the paper itself is symmetric.
   */
  readonly syms: readonly number[];
}

const r = (v: number) => Math.round(v * 1e6);

/** Paper-space outline of a face without collinear corners. */
function outline(state: PaperState, f: number): Vec2[] {
  const pts = state.faces[f].vertices.map((v) => state.vertices[v]);
  return pts.filter((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length];
    const b = pts[(i + 1) % pts.length];
    return Math.abs(cross(sub(p, a), sub(b, p))) > 1e-12;
  });
}

export function canonicalKey(state: PaperState): CanonicalKey {
  // Creases and marks, merged into maximal segments per assignment.
  const bySense = new Map<string, { a: Vec2; b: Vec2 }[]>();
  for (const e of state.edges) {
    if (e.assignment === 'B') continue;
    const list = bySense.get(e.assignment) ?? [];
    list.push({ a: state.vertices[e.vertices[0]], b: state.vertices[e.vertices[1]] });
    bySense.set(e.assignment, list);
  }
  const creases = [...bySense].flatMap(([sense, segs]) => mergeCollinear(segs).map((s) => ({ sense, ...s })));

  // Overlapping pairs and which is above.
  const polys = state.faces.map((_, f) => facePolygon(state, f));
  const pos = new Array<number>(state.faces.length);
  state.order.forEach((f, i) => (pos[f] = i));
  const pairs: [number, number][] = []; // [lower, upper]
  for (let f = 0; f < polys.length; f++) {
    for (let g = f + 1; g < polys.length; g++) {
      if (overlaps(polys[f], polys[g])) pairs.push(pos[f] < pos[g] ? [f, g] : [g, f]);
    }
  }
  const outlines = state.faces.map((_, f) => outline(state, f));

  let best: { key: string; syms: number[] } | null = null;
  for (let sym = 0; sym < SYMMETRIES.length; sym++) {
    const map = SYMMETRIES[sym];
    const pt = (p: Vec2) => {
      const q = map(p);
      return `${r(q.x)},${r(q.y)}`;
    };
    const creaseKey = creases
      .map((c) => {
        const [a, b] = [pt(c.a), pt(c.b)].sort();
        return `${c.sense}${a} ${b}`;
      })
      .sort()
      .join(';');
    const faceKey = outlines.map((o) => o.map(pt).sort().join(' '));
    for (const turned of [false, true]) {
      const rel = pairs
        .map(([lo, hi]) => (turned ? `${faceKey[lo]}>${faceKey[hi]}` : `${faceKey[hi]}>${faceKey[lo]}`))
        .sort()
        .join(';');
      const key = `${creaseKey}|${rel}`;
      if (!best || key < best.key) best = { key, syms: [sym] };
      else if (key === best.key && !best.syms.includes(sym)) best.syms.push(sym);
    }
  }
  return best!;
}

// ---------------------------------------------------------------------------

/** One step of a solution, as far as the path graph is concerned. */
export interface PathStep {
  readonly action: FoldAction;
  /** Steps sharing a group id are independent and may be done in any order (the four blintz corners). */
  readonly group?: string;
}

/** A paper on the path. */
export interface PathNode {
  /** How many steps of the solution it represents. */
  readonly position: number;
  readonly state: PaperState;
  readonly key: CanonicalKey;
  /** Indices of the steps that can come next: what is left of the group in progress, or the next group or step. */
  readonly next: readonly number[];
}

export interface PathGraph {
  /** Canonical key → the paper on the path that has it. */
  readonly nodes: ReadonlyMap<string, PathNode>;
  /** The solution's state after each number of steps (0 = the square), and its key. */
  readonly states: readonly PaperState[];
  readonly keys: readonly CanonicalKey[];
}

/**
 * Expand a solution into every paper on its path. A group of independent
 * steps contributes every partial combination, so any order is on the path.
 * Throws if a step is refused (the figure is broken).
 */
export function buildPath(steps: readonly PathStep[], start: PaperState = squareState()): PathGraph {
  const nodes = new Map<string, PathNode>();
  const put = (state: PaperState, position: number, next: readonly number[]): CanonicalKey => {
    const key = canonicalKey(state);
    if (position > (nodes.get(key.key)?.position ?? -1)) nodes.set(key.key, { position, state, key, next });
    return key;
  };
  /** The step at i, with the rest of its group. */
  const groupFrom = (i: number): number[] =>
    steps.flatMap((s, k) => (k === i || (k > i && s.group !== undefined && s.group === steps[i].group) ? [k] : []));
  const run = (s: PaperState, a: FoldAction, i: number): PaperState => {
    const res = apply(s, a);
    if (!res.ok) throw new Error(`Step ${i + 1} (${a.kind}) is refused: ${res.refusal.reason}`);
    return res.state;
  };

  const states: PaperState[] = [start];
  const keys: CanonicalKey[] = [put(start, 0, groupFrom(0))];
  let i = 0;
  while (i < steps.length) {
    const group = groupFrom(i);
    const end = i + group.length;
    const base = states[i];
    if (end - i > 1) {
      // Every non-empty subset of the group, applied in step order.
      const n = end - i;
      for (let mask = 1; mask < 1 << n; mask++) {
        let s = base;
        let count = 0;
        for (let k = 0; k < n; k++) {
          if (mask & (1 << k)) {
            s = run(s, steps[i + k].action, i + k);
            count++;
          }
        }
        put(s, i + count, count < n ? group.filter((_, k) => !(mask & (1 << k))) : groupFrom(end));
      }
    }
    for (let k = i; k < end; k++) {
      const s = run(states[k], steps[k].action, k);
      states.push(s);
      keys.push(put(s, k + 1, k + 1 < end ? group.slice(k + 1 - i) : groupFrom(end)));
    }
    i = end;
  }
  return { nodes, states, keys };
}

/** Where a paper is on the path: the number of steps it represents, or null when off the path. */
export function positionOf(path: PathGraph, state: PaperState): number | null {
  return path.nodes.get(canonicalKey(state).key)?.position ?? null;
}
