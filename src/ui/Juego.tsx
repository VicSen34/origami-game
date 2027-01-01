import type { Guide } from '../game/guide';
import { t, type MessageKey } from '../i18n';
import { Diagram } from './Diagram';
import { FoldToolbar, type FoldActions } from './FoldToolbar';
import { juego, sense } from './store';

export interface JuegoActions extends FoldActions {
  back(): void;
  again(): void;
}

/**
 * The play screen, minimal for milestone 5 (Aprender behaviour, GDD §4.5):
 * step counter, the current step's instruction with its hint and a diagram of
 * the result, confirmation of a right fold, and after a wrong one, a notice
 * with a Deshacer shortcut. When the step needs a button, the hint names it
 * and the button stands out. The full HUD, clock and timed hints are milestone 6.
 */
export function Juego({ actions }: { actions: JuegoActions }) {
  const g = juego.value;
  if (!g) return null;
  return (
    <div class="screen juego">
      <header class="topbar">
        <button type="button" class="icon-button" aria-label={t('juego.back')} onClick={actions.back}>
          ←
        </button>
        <span class="topbar-title">
          {t(g.name)} · {t('juego.step', { n: Math.min(g.progress + 1, g.total), total: g.total })}
        </span>
      </header>
      <section class="step-card" aria-live="polite">
        {g.finished ? (
          <>
            <p>{t('juego.done')}</p>
            <button type="button" class="text-button" onClick={actions.again}>
              {t('juego.again')}
            </button>
          </>
        ) : g.offPath ? (
          <>
            <p>{t('juego.offPath')}</p>
            <button type="button" class="text-button" onClick={actions.undo}>
              {t('papelLibre.undo')}
            </button>
          </>
        ) : (
          g.text && (
            <>
              {g.result && <Diagram state={g.result} />}
              <div>
                <p>{t(g.text)}</p>
                <p class="step-hint">{g.press ? t(pressText(g.press)) : g.hint && t(g.hint)}</p>
              </div>
            </>
          )
        )}
      </section>
      <FoldToolbar actions={actions} suggested={g.offPath ? null : g.press} />
    </div>
  );
}

function pressText(press: NonNullable<Guide['press']>): MessageKey {
  if (press === 'sense') return sense.value === 'valley' ? 'juego.press.toMountain' : 'juego.press.toValley';
  return `juego.press.${press}`;
}
