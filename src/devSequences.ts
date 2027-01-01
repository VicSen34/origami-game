import { canRedo, canUndo, checkInvariants, commit, createHistory, current, redo, undo, type History } from './fold';
import { SEQUENCES as ENGINE_SEQUENCES } from './fold/sequences';
import { PAJARITA } from './figures/pajarita';
import type { FigureDef } from './figures';
import type { FoldAction } from './fold';

/** The engine's test sequences plus the figures' solutions (the engine cannot import figures). */
const SEQUENCES: Record<string, readonly FoldAction[]> = { ...ENGINE_SEQUENCES, pajarita: PAJARITA.steps.map((s) => s.action) };
type SequenceId = string;
import type { PaperPlayer } from './render/paperPlayer';
import { devState, type DevController } from './ui/DevPanel';
import type { MessageKey } from './i18n';

/**
 * Dev-build controller for the sequence panel: keeps a fold history of the
 * chosen sequence and animates every step through the paper player. Invariants
 * are checked after every action, as in architecture §3.4.
 */
/** Figures whose display pose plays after the last step of their sequence. */
const FINAL_POSES: Record<string, FigureDef['finalPose']> = { pajarita: PAJARITA.finalPose };

export function createDevController(
  player: PaperPlayer,
  requestRender: () => void,
  active: () => boolean,
  camera: { table(): void; standing(): void },
): DevController {
  let id: SequenceId = 'pajarita';
  let history: History = createHistory();

  const publish = () => devState.value = { sequence: id, step: history.cursor, total: SEQUENCES[id].length };

  const select = (next: string) => {
    if (!(next in SEQUENCES)) return;
    id = next as SequenceId;
    history = createHistory();
    // Commit the whole sequence up front; stepping then moves the cursor.
    for (const action of SEQUENCES[id]) {
      const r = commit(history, action);
      if (!r.ok) throw new Error(`Sequence ${id}: ${action.kind} refused (${r.refusal.reason})`);
      const errors = checkInvariants(current(r.history));
      if (errors.length > 0) console.warn(`Sequence ${id}: invariants broken`, errors);
      history = r.history;
    }
    while (canUndo(history)) history = undo(history);
    player.show(current(history));
    camera.table();
    publish();
    requestRender();
  };

  const step = (delta: 1 | -1) => {
    if (delta === 1 && canRedo(history)) {
      const before = current(history);
      history = redo(history);
      player.play(before, current(history), history.entries[history.cursor].action!);
      // The last step of a figure: it then opens into its display pose.
      const pose = FINAL_POSES[id];
      if (pose && !canRedo(history)) {
        player.playFinal(current(history), pose);
        camera.standing();
      }
    } else if (delta === -1 && canUndo(history)) {
      if (!canRedo(history)) camera.table();
      const after = current(history);
      const action = history.entries[history.cursor].action!;
      history = undo(history);
      player.play(current(history), after, action, true);
    } else return;
    publish();
    requestRender();
  };

  const run = (to: 'first' | 'last') => {
    if (to === 'last') while (canRedo(history)) step(1);
    else while (canUndo(history)) step(-1);
  };

  const sequences = Object.keys(SEQUENCES).map((s) => ({ id: s, label: `dev.sequences.${s}` as MessageKey }));
  select(id);

  // Arrow keys step, Home and End jump (only while the panel is on screen).
  window.addEventListener('keydown', (e) => {
    if (!active() || e.target instanceof HTMLSelectElement) return;
    if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'Home') run('first');
    else if (e.key === 'End') run('last');
  });

  return { sequences, select, step, run };
}
