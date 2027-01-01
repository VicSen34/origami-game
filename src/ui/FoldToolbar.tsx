import type { Guide } from '../game/guide';
import { t } from '../i18n';
import { layers, paper, sense, tool } from './store';
import { Toast } from './Toast';

/** What the folding controls do (GDD §4.1); supplied by the app. Shared by Papel libre and the play screen. */
export interface FoldActions {
  undo(): void;
  unfold(): void;
  turnOver(): void;
  toggleSense(): void;
  togglePencil(): void;
  /** Capas stepper: fold the last flap again with another layer choice. */
  chooseLayers(choice: number): void;
}

/**
 * The bottom of a folding screen, in thumb reach: feedback line, Capas
 * stepper, and the tool bar. Shortcuts: Z undo, U desdoblar, F dar la
 * vuelta, M valle/monte, T trazar, Esc cancel. `suggested` stands out: the
 * step being played needs it.
 */
export function FoldToolbar({ actions, suggested }: { actions: FoldActions; suggested?: Guide['press'] }) {
  const { canUndo, canUnfold } = paper.value;
  const valley = sense.value === 'valley';
  return (
    <div class="bottom">
      <Toast />
      <LayersStepper choose={actions.chooseLayers} />
      <nav class="toolbar">
        <ToolButton icon="↶" label={t('papelLibre.undo')} onClick={actions.undo} disabled={!canUndo} />
        <ToolButton icon="⤺" label={t('papelLibre.unfold')} onClick={actions.unfold} disabled={!canUnfold} suggested={suggested === 'unfold'} />
        <ToolButton icon="⟲" label={t('papelLibre.turnOver')} onClick={actions.turnOver} suggested={suggested === 'turnOver'} />
        <ToolButton
          icon={valley ? '╲╱' : '╱╲'}
          label={valley ? t('papelLibre.valley') : t('papelLibre.mountain')}
          title={t('papelLibre.senseToggle')}
          onClick={actions.toggleSense}
          pressed={!valley}
          suggested={suggested === 'sense'}
        />
        <ToolButton icon="✎" label={t('papelLibre.pencil')} onClick={actions.togglePencil} pressed={tool.value === 'pencil'} />
      </nav>
    </div>
  );
}

/** "Capas: 1 · 2 · todas" (GDD §4.3). */
function LayersStepper({ choose }: { choose(choice: number): void }) {
  const l = layers.value;
  if (!l) return null;
  return (
    <div class="layers" role="group" aria-label={t('papelLibre.layers')}>
      <span>{t('papelLibre.layers')}</span>
      {Array.from({ length: l.count }, (_, i) => (
        <button
          key={i}
          type="button"
          aria-pressed={i === l.choice}
          aria-label={t('papelLibre.layersChoice', { n: i + 1 })}
          onClick={() => choose(i)}
        >
          {i === l.count - 1 ? t('papelLibre.allLayers') : String(i + 1)}
        </button>
      ))}
    </div>
  );
}

function ToolButton(props: { icon: string; label: string; title?: string; onClick(): void; disabled?: boolean; pressed?: boolean; suggested?: boolean }) {
  return (
    <button
      type="button"
      class={props.suggested ? 'tool-button suggested' : 'tool-button'}
      onClick={props.onClick}
      disabled={props.disabled}
      aria-pressed={props.pressed === undefined ? undefined : props.pressed}
      title={props.title ?? props.label}
    >
      <span class="tool-icon" aria-hidden="true">
        {props.icon}
      </span>
      <span class="tool-label">{props.label}</span>
    </button>
  );
}
