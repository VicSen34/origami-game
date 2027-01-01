import { signal } from '@preact/signals';
import { t, type MessageKey } from '../i18n';

/**
 * Developer panel (dev builds only): pick a known fold sequence and step
 * through it, forwards and backwards, to check rendering and animation.
 * The app supplies the controller; the panel only shows its state.
 */
export interface DevSequence {
  id: string;
  label: MessageKey;
}

export interface DevController {
  sequences: readonly DevSequence[];
  select(id: string): void;
  /** Move by one action; −1 is undo. */
  step(delta: 1 | -1): void;
  /** Jump to the first or last state, animating every step on the way. */
  run(to: 'first' | 'last'): void;
}

export interface DevState {
  sequence: string;
  step: number;
  total: number;
}

export const devState = signal<DevState>({ sequence: '', step: 0, total: 0 });
const open = signal(true);

export function DevPanel({ controller }: { controller: DevController }) {
  const { sequence, step, total } = devState.value;
  if (!open.value) {
    return (
      <button type="button" class="dev-toggle" aria-label={t('dev.open')} onClick={() => (open.value = true)}>
        ⚙
      </button>
    );
  }
  return (
    <section class="dev-panel">
      <header>
        <strong>{t('dev.title')}</strong>
        <button type="button" class="dev-close" aria-label={t('dev.close')} onClick={() => (open.value = false)}>
          ×
        </button>
      </header>
      <label>
        <span>{t('dev.sequence')}</span>
        <select value={sequence} onChange={(e) => controller.select((e.currentTarget as HTMLSelectElement).value)}>
          {controller.sequences.map((s) => (
            <option key={s.id} value={s.id}>
              {t(s.label)}
            </option>
          ))}
        </select>
      </label>
      <p class="dev-step">{t('dev.step', { n: step, total })}</p>
      <div class="dev-buttons">
        <button type="button" aria-label={t('dev.first')} disabled={step === 0} onClick={() => controller.run('first')}>
          ⏮
        </button>
        <button type="button" aria-label={t('dev.back')} disabled={step === 0} onClick={() => controller.step(-1)}>
          ◀
        </button>
        <button type="button" aria-label={t('dev.forward')} disabled={step === total} onClick={() => controller.step(1)}>
          ▶
        </button>
        <button type="button" aria-label={t('dev.last')} disabled={step === total} onClick={() => controller.run('last')}>
          ⏭
        </button>
      </div>
    </section>
  );
}
