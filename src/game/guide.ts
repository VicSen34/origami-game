import {
  apply,
  applyTo,
  canonicalKey,
  centroid,
  containsPoint,
  facePaperPolygon,
  frame,
  INVERSE,
  invert,
  lineOnPaper,
  planeToView,
  planeVertices,
  reflectPoint,
  showsFrontUp,
  sideIn,
  SYMMETRIES,
  viewOf,
  viewToPlane,
  type FoldAction,
  type Line,
  type PaperState,
  type PathNode,
  type Sense,
  type Vec2,
} from '../fold';
import type { FigureStep } from '../figures';

/**
 * Showing the next step on the player's own paper (GDD §4.4, §5, Aprender).
 * They may have folded it in another orientation, in another order or turned
 * over, so the solution's step is carried over to how their paper lies.
 */

/** One way the solution's paper matches the player's. A symmetric paper matches in several. */
export interface Fit {
  /** Solution → player, in paper space. */
  paper(p: Vec2): Vec2;
  /** Solution → player, as each of them sees it on the table. */
  view(p: Vec2): Vec2;
  /** `view` is a mirror image: left and right of a line swap. */
  readonly mirrored: boolean;
  /** The player is looking at the other side of the paper. */
  readonly turned: boolean;
}

const sideUp = (s: PaperState, f: number) => showsFrontUp(s, f) !== s.flipped;

/** Every fit of a path node on a paper with the same key; those seen from the solution's side first. */
export function fitsOf(node: PathNode, state: PaperState): Fit[] {
  const from = node.state;
  const fromFace = from.faces[0].transform;
  const back = invert(fromFace);
  const fits = canonicalKey(state).syms.map((sym): Fit => {
    const symmetries = [SYMMETRIES[node.key.syms[0]], SYMMETRIES[INVERSE[sym]]];
    const paper = (p: Vec2) => symmetries[1](symmetries[0](p));
    const c = paper(centroid(facePaperPolygon(from, 0)));
    const face = state.faces.findIndex((_, f) => containsPoint(facePaperPolygon(state, f), c));
    const to = state.faces[face].transform;
    const view = (p: Vec2) => planeToView(state, applyTo(to, paper(applyTo(back, viewToPlane(from, p)))));
    const [o, x, y] = [view({ x: 0, y: 0 }), view({ x: 1, y: 0 }), view({ x: 0, y: 1 })];
    return {
      paper,
      view,
      mirrored: (x.x - o.x) * (y.y - o.y) - (x.y - o.y) * (y.x - o.x) < 0,
      turned: sideUp(from, 0) !== sideUp(state, face),
    };
  });
  return fits.sort((a, b) => Number(a.turned) - Number(b.turned));
}

const opposite = (s: Sense): Sense => (s === 'valley' ? 'mountain' : 'valley');

/** A step's action, for the player's paper. */
export function fitted(action: FoldAction, fit: Fit): FoldAction {
  switch (action.kind) {
    case 'fold':
    case 'crease': {
      const [a, b] = [fit.view(action.line.a), fit.view(action.line.b)];
      return {
        ...action,
        line: fit.mirrored ? { a: b, b: a } : { a, b },
        sense: fit.turned ? opposite(action.sense) : action.sense,
        flap: action.flap && { ...action.flap, at: fit.view(action.flap.at) },
      };
    }
    case 'manoeuvre': {
      const map = fit.paper;
      const { spec } = action;
      return {
        kind: 'manoeuvre',
        spec: {
          ...spec,
          fold: spec.fold.map(([a, b]) => [map(a), map(b)] as const),
          flat: spec.flat.map(([a, b]) => [map(a), map(b)] as const),
          keyframes: spec.keyframes?.map((k) => ({ t: k.t, angles: k.angles.map(([a, b, angle]) => [map(a), map(b), angle] as const) })),
        },
      };
    }
    default:
      return action;
  }
}

/** What to show the player for the next step. Points and segments are in the view frame. */
export interface Guide {
  /** A button to press before (or instead of) touching the paper. */
  readonly press: 'unfold' | 'turnOver' | 'sense' | null;
  /** Where the paper can be taken hold of; the first is the one the arrow starts from. */
  readonly grabs: readonly Vec2[];
  readonly arrows: readonly { readonly from: Vec2; readonly to: Vec2 }[];
  /** The crease the arrow's fold makes (a manoeuvre has too many to help). */
  readonly crease: { readonly segments: readonly { a: Vec2; b: Vec2 }[]; readonly sense: Sense } | null;
  /** The paper once the step, with the rest of its group, is done: for the diagram. */
  readonly result: PaperState;
}

const near = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;

/** The drag that makes a fold: the point furthest from the line on the moving side, onto its mirror image. */
function dragOf(state: PaperState, line: Line): { from: Vec2; to: Vec2 } {
  const f = frame(line);
  const from = planeVertices(state)
    .map((v) => planeToView(state, v))
    .reduce((best, v) => (sideIn(f, v) > sideIn(f, best) + 1e-9 ? v : best));
  return { from, to: reflectPoint(line, from) };
}

/**
 * Guide for a paper on the path.
 * @param steps the figure's steps
 * @param sense the Valle/Monte setting
 * @param manoeuvres the manoeuvres the paper is ready for, with their grab points in paper space
 */
export function guideFor(
  node: PathNode,
  steps: readonly FigureStep[],
  state: PaperState,
  sense: Sense,
  manoeuvres: readonly { after: PaperState; grab: Vec2 }[],
): Guide {
  const next = node.next.map((i) => steps[i].action);
  const fits = fitsOf(node, state);
  const first = fitted(next[0], fits[0]);

  // A mark is the same mark from either side; a fold has to go the right way.
  let press: Guide['press'] = null;
  if (first.kind === 'fold' && first.sense !== sense) press = first.sense === 'mountain' && fits[0].turned ? 'turnOver' : 'sense';

  let result = state;
  let fit = fits[0];
  if (press === 'turnOver') {
    result = mustApply(state, { kind: 'turnOver' });
    fit = fitsOf(node, result)[0];
  }
  for (const action of next) result = mustApply(result, fitted(action, fit));

  const drags =
    first.kind === 'fold' || first.kind === 'crease'
      ? fits
          .filter((f) => f.turned === fits[0].turned)
          .flatMap((f) => next.map((a) => fitted(a, f)))
          .flatMap((a) => (a.kind === 'fold' || a.kind === 'crease' ? [dragOf(state, a.line)] : []))
      : manoeuvres.map((m) => ({ from: viewOf(state, m.grab)!, to: viewOf(m.after, m.grab)! }));
  const show = press === null ? drags : [];
  const arrows = first.kind === 'manoeuvre' ? show : show.slice(0, 1);
  return {
    press,
    grabs: show.map((d) => d.from).filter((p, i, all) => all.findIndex((q) => near(p, q)) === i),
    arrows: arrows.filter((d, i) => arrows.findIndex((e) => near(d.from, e.from) && near(d.to, e.to)) === i),
    crease:
      press === null && (first.kind === 'fold' || first.kind === 'crease')
        ? { segments: lineOnPaper(state, first.line.a, first.line.b), sense: first.kind === 'crease' ? sense : first.sense }
        : null,
    result,
  };
}

/** The steps are known to apply: the paper is the solution's up to a symmetry. */
function mustApply(state: PaperState, action: FoldAction): PaperState {
  const r = apply(state, action);
  if (!r.ok) throw new Error(`guide: ${action.kind} is refused: ${r.refusal.reason}`);
  return r.state;
}
