import { signal } from '@preact/signals';
import type { PaperState, Sense } from '../fold';
import type { Guide } from '../game/guide';
import type { Tool } from '../input/foldInput';
import type { MessageKey } from '../i18n';

/** Screens from GDD §10 that exist so far. */
export type Screen = 'inicio' | 'papelLibre' | 'figuras' | 'juego';

/** App layer of the game state (architecture §5): what the UI is showing. */
export const screen = signal<Screen>('inicio');

/** Folding controls (GDD §4.1). */
export const tool = signal<Tool>('drag');
export const sense = signal<Sense>('valley');

/** Papel libre's paper, as far as the UI needs it. */
export const paper = signal({ moves: 0, canUndo: false, canUnfold: false });

/** The play screen's state (milestone 5: minimal). */
export const juego = signal<{
  name: MessageKey;
  total: number;
  progress: number;
  text: MessageKey | null;
  hint: MessageKey | null;
  /** The button the step needs now; null: the paper itself. */
  press: Guide['press'];
  /** The paper after the step, for the diagram. */
  result: PaperState | null;
  /** Shown a moment after the paper leaves the path (Aprender). */
  offPath: boolean;
  finished: boolean;
} | null>(null);

/** The Capas stepper (GDD §4.3): shown after a fold that could have moved more layers. */
export const layers = signal<{ count: number; choice: number } | null>(null);

/** A short message at the bottom of the screen; `id` changes on every message so a repeat shows again. */
export const toast = signal<{ key: MessageKey; id: number } | null>(null);
let toastId = 0;
export function say(key: MessageKey): void {
  toast.value = { key, id: ++toastId };
}
