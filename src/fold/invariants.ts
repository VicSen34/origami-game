import {
  applyTo,
  centroid,
  clipSegment,
  cross,
  dist,
  isConvex,
  isIsometry,
  isReflection,
  signedArea,
  sub,
  TOL,
  type Vec2,
} from './geometry';
import { edgeKey, facePaperPolygon, facePolygon, type PaperState } from './state';

/**
 * Invariants of a flat-folded state (architecture §3.4). Returns a list of
 * violations, empty when the state is valid. Used by the tests and, in dev
 * builds, after every action. Quadratic in places; not for the hot path.
 */
export function checkInvariants(state: PaperState): string[] {
  const errors: string[] = [];
  const { faces, edges, order, vertices } = state;
  const n = faces.length;

  // Stacking order is a permutation of the faces.
  const pos = new Array<number>(n).fill(-1);
  order.forEach((f, i) => {
    if (f < 0 || f >= n || pos[f] !== -1) errors.push(`order: bad or repeated face ${f}`);
    else pos[f] = i;
  });
  if (order.length !== n) errors.push(`order: ${order.length} entries for ${n} faces`);

  // Faces: convex, counter-clockwise in paper space, tiling the unit square; transforms are isometries.
  let area = 0;
  faces.forEach((face, f) => {
    const paper = facePaperPolygon(state, f);
    const a = signedArea(paper);
    if (face.vertices.length < 3 || a <= 0) errors.push(`face ${f}: not counter-clockwise or empty (area ${a})`);
    if (!isConvex(paper)) errors.push(`face ${f}: not convex`);
    if (!isIsometry(face.transform)) errors.push(`face ${f}: transform is not an isometry`);
    area += a;
  });
  if (Math.abs(area - 1) > TOL) errors.push(`faces cover area ${area}, not 1`);

  // Edges match the faces' sides.
  const sides = new Set<string>();
  for (const face of faces) {
    for (let i = 0; i < face.vertices.length; i++) sides.add(edgeKey(face.vertices[i], face.vertices[(i + 1) % face.vertices.length]));
  }
  const edgeKeys = new Set(edges.map((e) => edgeKey(e.vertices[0], e.vertices[1])));
  if (sides.size !== edgeKeys.size || [...sides].some((k) => !edgeKeys.has(k))) errors.push('edges do not match the faces');

  const onSquareBorder = (p: Vec2, q: Vec2) =>
    (Math.abs(p.x) <= TOL && Math.abs(q.x) <= TOL) ||
    (Math.abs(p.x - 1) <= TOL && Math.abs(q.x - 1) <= TOL) ||
    (Math.abs(p.y) <= TOL && Math.abs(q.y) <= TOL) ||
    (Math.abs(p.y - 1) <= TOL && Math.abs(q.y - 1) <= TOL);

  const polys = faces.map((_, f) => facePolygon(state, f));
  const frontUp = (f: number) => !isReflection(faces[f].transform);
  const folded: { a: Vec2; b: Vec2; f: number; g: number }[] = [];

  for (const e of edges) {
    const [v, w] = e.vertices;
    const label = `edge ${v}-${w} (${e.assignment})`;
    if (e.faces.length === 1 && e.faces[0] < n) {
      if (e.assignment !== 'B') errors.push(`${label}: one face but not a border`);
      if (!onSquareBorder(vertices[v], vertices[w])) errors.push(`${label}: border inside the square`);
      continue;
    }
    if (e.faces.length !== 2 || e.faces.some((f) => f >= n)) {
      errors.push(`${label}: faces ${e.faces.join(', ')} (of ${n})`);
      continue;
    }
    if (e.assignment === 'B') errors.push(`${label}: border between two faces`);
    const [f, g] = e.faces;
    const tf = faces[f].transform;
    const tg = faces[g].transform;
    // Not torn: both faces put the edge in the same place.
    const fv = applyTo(tf, vertices[v]);
    const fw = applyTo(tf, vertices[w]);
    if (dist(fv, applyTo(tg, vertices[v])) > TOL || dist(fw, applyTo(tg, vertices[w])) > TOL) {
      errors.push(`${label}: torn (faces ${f}, ${g} disagree)`);
      continue;
    }
    const sameSide = frontUp(f) === frontUp(g);
    if (e.assignment === 'F' && !sameSide) errors.push(`${label}: flat mark but faces ${f}, ${g} are folded`);
    if ((e.assignment === 'V' || e.assignment === 'M') && sameSide) errors.push(`${label}: crease but faces ${f}, ${g} are flat`);
    if (e.assignment === 'V' || e.assignment === 'M') {
      // Valley seen from f's front: g lies on f's front side.
      const gAbove = pos[g] > pos[f];
      const expectValley = gAbove === frontUp(f);
      if (expectValley !== (e.assignment === 'V')) errors.push(`${label}: assignment disagrees with the stacking of ${f}, ${g}`);
      folded.push({ a: fv, b: fw, f, g });
    }
  }

  const between = (h: number, f: number, g: number) => Math.min(pos[f], pos[g]) < pos[h] && pos[h] < Math.max(pos[f], pos[g]);

  // Taco–tortilla: a face that reaches across a crease cannot lie between the crease's two faces.
  for (const c of folded) {
    for (let h = 0; h < n; h++) {
      if (h === c.f || h === c.g || !between(h, c.f, c.g)) continue;
      const clip = clipSegment(polys[h], c.a, c.b, TOL);
      if (clip && (clip[1] - clip[0]) * dist(c.a, c.b) > TOL) errors.push(`face ${h} passes through the crease between ${c.f} and ${c.g}`);
    }
  }

  // Taco–taco: two creases folded onto the same side of the same line nest or are apart, never interleave.
  for (let i = 0; i < folded.length; i++) {
    const c = folded[i];
    const d = sub(c.b, c.a);
    const len = Math.hypot(d.x, d.y);
    const sideOf = (p: Vec2) => cross(d, sub(p, c.a)) / len;
    const cSide = Math.sign(sideOf(centroid(polys[c.f])));
    for (let j = i + 1; j < folded.length; j++) {
      const k = folded[j];
      if (Math.abs(sideOf(k.a)) > TOL || Math.abs(sideOf(k.b)) > TOL) continue;
      // Overlap along the line.
      const t = (p: Vec2) => ((p.x - c.a.x) * d.x + (p.y - c.a.y) * d.y) / len;
      const lo = Math.max(0, Math.min(t(k.a), t(k.b)));
      const hi = Math.min(len, Math.max(t(k.a), t(k.b)));
      if (hi - lo <= TOL) continue;
      if (Math.sign(sideOf(centroid(polys[k.f]))) !== cSide) continue;
      const [p1, q1] = [pos[c.f], pos[c.g]].sort((x, y) => x - y);
      const [p2, q2] = [pos[k.f], pos[k.g]].sort((x, y) => x - y);
      if ((p1 < p2 && p2 < q1 && q1 < q2) || (p2 < p1 && p1 < q2 && q2 < q1)) {
        errors.push(`creases ${c.f}|${c.g} and ${k.f}|${k.g} interleave`);
      }
    }
  }

  // Joints along one line (architecture §3.4, extended in milestone 4). Two faces joined
  // flat continue through the line; paper cannot pass through that either:
  //   a flat joint's face cannot lie between the two faces of a crease folded towards it
  //   two flat joints along one line cannot cross (their order agrees on both sides)
  const joints: { a: Vec2; b: Vec2; f: number; g: number; flat: boolean }[] = [];
  for (const e of edges) {
    if (e.faces.length !== 2 || e.faces.some((f) => f >= n) || e.assignment === 'B') continue;
    const [f, g] = e.faces;
    const t = faces[f].transform;
    joints.push({ a: applyTo(t, vertices[e.vertices[0]]), b: applyTo(t, vertices[e.vertices[1]]), f, g, flat: e.assignment === 'F' });
  }
  for (let i = 0; i < joints.length; i++) {
    const c = joints[i];
    const d = sub(c.b, c.a);
    const len = Math.hypot(d.x, d.y);
    if (len <= TOL) continue;
    const sideOf = (p: Vec2) => cross(d, sub(p, c.a)) / len;
    const t = (p: Vec2) => ((p.x - c.a.x) * d.x + (p.y - c.a.y) * d.y) / len;
    const faceSide = (f: number) => Math.sign(sideOf(centroid(polys[f])));
    for (let j = 0; j < joints.length; j++) {
      if (i === j) continue;
      const k = joints[j];
      if (Math.abs(sideOf(k.a)) > TOL || Math.abs(sideOf(k.b)) > TOL) continue;
      const lo = Math.max(0, Math.min(t(k.a), t(k.b)));
      const hi = Math.min(len, Math.max(t(k.a), t(k.b)));
      if (hi - lo <= TOL) continue;
      if (!c.flat && k.flat) {
        const side = faceSide(c.f);
        const h = faceSide(k.f) === side ? k.f : k.g;
        if (between(h, c.f, c.g)) errors.push(`face ${h} (flat joint ${k.f}|${k.g}) passes through the crease between ${c.f} and ${c.g}`);
      } else if (c.flat && k.flat && i < j) {
        const [p1, q1] = faceSide(c.f) > 0 ? [c.f, c.g] : [c.g, c.f];
        const [p2, q2] = faceSide(k.f) > 0 ? [k.f, k.g] : [k.g, k.f];
        if (p1 !== p2 && q1 !== q2 && pos[p1] < pos[p2] !== pos[q1] < pos[q2]) {
          errors.push(`flat joints ${c.f}|${c.g} and ${k.f}|${k.g} cross`);
        }
      }
    }
  }

  // Kawasaki and Maekawa at every interior vertex with folded creases.
  const atVertex = new Map<number, { other: number; assignment: 'V' | 'M' }[]>();
  const onBorder = new Set<number>();
  for (const e of edges) {
    const [v, w] = e.vertices;
    if (e.assignment === 'B') {
      onBorder.add(v);
      onBorder.add(w);
    } else if (e.assignment === 'V' || e.assignment === 'M') {
      for (const [x, y] of [[v, w], [w, v]] as const) {
        const list = atVertex.get(x) ?? [];
        list.push({ other: y, assignment: e.assignment });
        atVertex.set(x, list);
      }
    }
  }
  for (const [v, creases] of atVertex) {
    if (onBorder.has(v)) continue;
    const p = vertices[v];
    const angles = creases.map((c) => Math.atan2(vertices[c.other].y - p.y, vertices[c.other].x - p.x)).sort((a, b) => a - b);
    let alternating = 0;
    for (let i = 0; i < angles.length; i++) {
      const next = i + 1 < angles.length ? angles[i + 1] : angles[0] + 2 * Math.PI;
      alternating += (i % 2 === 0 ? 1 : -1) * (next - angles[i]);
    }
    if (angles.length % 2 !== 0 || Math.abs(alternating) > 1e-6) errors.push(`vertex ${v}: Kawasaki fails`);
    const m = creases.filter((c) => c.assignment === 'M').length;
    if (Math.abs(m - (creases.length - m)) !== 2) errors.push(`vertex ${v}: Maekawa fails`);
  }

  return errors;
}
