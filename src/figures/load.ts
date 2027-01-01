import { buildPath, checkInvariants, type FoldAction, type PathGraph } from '../fold';
import type { FigureDef, Level } from './types';

/**
 * Loading a figure builds its path graph (architecture §3.7) by replaying the
 * solution, and refuses a figure whose solution does not replay cleanly.
 */
export interface LoadedFigure {
  readonly def: FigureDef;
  readonly path: PathGraph;
  readonly parMs: number;
}

/** Per-step budgets and level factors for the initial par (GDD §8). */
const BUDGET_S: Record<FoldAction['kind'], number> = { fold: 5, crease: 6, unfold: 3, turnOver: 2, manoeuvre: 9 };
const LEVEL_FACTOR: Record<Level, number> = { principiante: 1.3, intermedio: 1.15, experto: 1 };

export function defaultParMs(def: FigureDef): number {
  const sum = def.steps.reduce((s, step) => s + (step.budgetS ?? BUDGET_S[step.action.kind]), 0);
  return Math.round(sum * LEVEL_FACTOR[def.level] * 1000);
}

const cache = new Map<FigureDef, LoadedFigure>();

export function loadFigure(def: FigureDef): LoadedFigure {
  const hit = cache.get(def);
  if (hit) return hit;
  const ids = new Set<string>();
  for (const step of def.steps) {
    if (ids.has(step.id)) throw new Error(`${def.id}: duplicate step id ${step.id}`);
    ids.add(step.id);
    if (step.action.kind === 'manoeuvre' && !step.grab) throw new Error(`${def.id}/${step.id}: a manoeuvre needs a grab point`);
  }
  // Groups must be contiguous.
  const seen = new Set<string>();
  def.steps.forEach((step, i) => {
    if (!step.group) return;
    if (seen.has(step.group) && def.steps[i - 1]?.group !== step.group) throw new Error(`${def.id}: group ${step.group} is not contiguous`);
    seen.add(step.group);
  });
  const path = buildPath(def.steps);
  path.states.forEach((s, i) => {
    const errors = checkInvariants(s);
    if (errors.length > 0) throw new Error(`${def.id}: invalid paper after step ${i}: ${errors[0]}`);
  });
  const loaded = { def, path, parMs: def.parMs ?? defaultParMs(def) };
  cache.set(def, loaded);
  return loaded;
}
