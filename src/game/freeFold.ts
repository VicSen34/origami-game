import {
  canRedo,
  canUndo,
  commit,
  createHistory,
  current,
  redo,
  undo,
  type FoldAction,
  type History,
  type PaperState,
  type Refusal,
} from '../fold';

/**
 * Papel libre (GDD §5): fold anything, no goal. Owns the paper history and
 * turns intents into actions. Every change is reported as a Step, which the
 * renderer animates (forwards, or backwards for undo).
 */
export interface Step {
  before: PaperState;
  after: PaperState;
  action: FoldAction;
  /** Undo plays the action backwards, from `after` to `before`. */
  reverse: boolean;
}

export type Outcome = { ok: true; step: Step } | { ok: false; refusal: Refusal | { reason: 'nothingToUndo' } | { reason: 'nothingToRedo' } };

export class FreeFoldSession {
  private _history: History = createHistory();

  /** The whole history (author mode exports its actions). */
  get history(): History {
    return this._history;
  }
  private readonly listeners = new Set<() => void>();

  get state(): PaperState {
    return current(this._history);
  }

  get canUndo(): boolean {
    return canUndo(this._history);
  }

  get canRedo(): boolean {
    return canRedo(this._history);
  }

  /** The action that made the current state, if any. */
  get lastAction(): FoldAction | null {
    return this._history.entries[this._history.cursor].action;
  }

  /** Number of committed actions up to the cursor. */
  get moves(): number {
    return this._history.cursor;
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  apply(action: FoldAction): Outcome {
    const before = this.state;
    const r = commit(this._history, action);
    if (!r.ok) return r;
    this.set(r.history);
    return { ok: true, step: { before, after: this.state, action, reverse: false } };
  }

  undo(): Outcome {
    if (!canUndo(this._history)) return { ok: false, refusal: { reason: 'nothingToUndo' } };
    const after = this.state;
    const action = this._history.entries[this._history.cursor].action!;
    this.set(undo(this._history));
    return { ok: true, step: { before: this.state, after, action, reverse: true } };
  }

  redo(): Outcome {
    if (!canRedo(this._history)) return { ok: false, refusal: { reason: 'nothingToRedo' } };
    const before = this.state;
    this.set(redo(this._history));
    const action = this._history.entries[this._history.cursor].action!;
    return { ok: true, step: { before, after: this.state, action, reverse: false } };
  }

  /**
   * Redo the last action differently (the Capas stepper picks another layer
   * choice). Played from the state before it.
   */
  replaceLast(action: FoldAction): Outcome {
    if (!canUndo(this._history)) return { ok: false, refusal: { reason: 'nothingToUndo' } };
    const previous = this._history;
    const undone = undo(this._history);
    const before = current(undone);
    const r = commit(undone, action);
    if (!r.ok) {
      this._history = previous;
      return r;
    }
    this.set(r.history);
    return { ok: true, step: { before, after: this.state, action, reverse: false } };
  }

  /** Replace the paper with the result of a list of actions (dev builds: jump to a test setup). */
  load(actions: readonly FoldAction[]): void {
    let h = createHistory();
    for (const a of actions) {
      const r = commit(h, a);
      if (!r.ok) throw new Error(`load: ${a.kind} refused (${r.refusal.reason})`);
      h = r.history;
    }
    this.set(h);
  }

  /** "Papel nuevo": a fresh square, history cleared. */
  reset(): void {
    this.set(createHistory());
  }

  private set(h: History): void {
    this._history = h;
    for (const l of this.listeners) l();
  }
}
