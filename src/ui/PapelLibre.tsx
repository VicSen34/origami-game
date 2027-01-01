import { t } from '../i18n';
import { FoldToolbar, type FoldActions } from './FoldToolbar';
import { paper } from './store';

/** What the Papel libre screen's buttons do; supplied by the app. */
export interface PapelLibreActions extends FoldActions {
  back(): void;
  newPaper(): void;
  /** Dev builds only: load the squash test setup. */
  devSquashSetup?: () => void;
  /** Dev builds only (author mode): export the folded sequence as a figure file. */
  devExport?: () => void;
}

/**
 * Papel libre (GDD §5, §10.1): the paper fills the screen, a slim top bar
 * (back, moves, Papel nuevo) and every control in the bottom bar.
 */
export function PapelLibre({ actions }: { actions: PapelLibreActions }) {
  const { moves } = paper.value;
  return (
    <div class="screen papel-libre">
      <header class="topbar">
        <button type="button" class="icon-button" aria-label={t('papelLibre.back')} onClick={actions.back}>
          ←
        </button>
        <span class="topbar-title">
          {t('papelLibre.title')} · {t('papelLibre.moves', { n: moves })}
        </span>
        {actions.devSquashSetup && (
          <button type="button" class="text-button" onClick={actions.devSquashSetup}>
            {t('dev.squashSetup')}
          </button>
        )}
        {actions.devExport && (
          <button type="button" class="text-button" onClick={actions.devExport}>
            {t('dev.export')}
          </button>
        )}
        <button type="button" class="text-button" onClick={actions.newPaper}>
          {t('papelLibre.newPaper')}
        </button>
      </header>
      <FoldToolbar actions={actions} />
    </div>
  );
}
