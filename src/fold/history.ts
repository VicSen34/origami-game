import { apply, type FoldAction, type Refusal } from './actions';
import { squareState, type PaperState } from './state';

/**
 * Paper history (architecture §5): every committed action with the state it
 * produced, and a cursor. Undo and redo move the cursor; a new action drops
 * whatever was ahead of it. Immutable, like the states.
 */
export interface History {
  /** entries[0] is the starting state, with no action. */
  readonly entries: readonly { readonly action: FoldAction | null; readonly state: PaperState }[];
  /** Index of the current entry. */
  readonly cursor: number;
}

export function createHistory(initial: PaperState = squareState()): History {
  return { entries: [{ action: null, state: initial }], cursor: 0 };
}

export const current = (h: History): PaperState => h.entries[h.cursor].state;
export const canUndo = (h: History): boolean => h.cursor > 0;
export const canRedo = (h: History): boolean => h.cursor < h.entries.length - 1;

export type CommitResult = { readonly ok: true; readonly history: History } | { readonly ok: false; readonly refusal: Refusal };

/** Apply an action to the current state; on success it becomes the new current entry. */
export function commit(h: History, action: FoldAction): CommitResult {
  const result = apply(current(h), action);
  if (!result.ok) return result;
  const entries = [...h.entries.slice(0, h.cursor + 1), { action, state: result.state }];
  return { ok: true, history: { entries, cursor: entries.length - 1 } };
}

export const undo = (h: History): History => (canUndo(h) ? { ...h, cursor: h.cursor - 1 } : h);
export const redo = (h: History): History => (canRedo(h) ? { ...h, cursor: h.cursor + 1 } : h);

/** The actions up to the cursor: enough to rebuild the history, since replay is deterministic. */
export function actions(h: History): FoldAction[] {
  return h.entries.slice(1, h.cursor + 1).map((e) => e.action as FoldAction);
}

/** Rebuild a history from its actions. Throws if one is refused, which means the list is not from this engine. */
export function replay(list: readonly FoldAction[], initial: PaperState = squareState()): History {
  let h = createHistory(initial);
  list.forEach((action, i) => {
    const r = commit(h, action);
    if (!r.ok) throw new Error(`Action ${i} (${action.kind}) refused: ${r.refusal.reason}`);
    h = r.history;
  });
  return h;
}
