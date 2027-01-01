import type { FigureDef } from '../figures';
import { t } from '../i18n';

/**
 * Figuras (GDD §10), minimal for milestone 5: the figures that exist, each
 * opening the play screen. Level tabs, medals and unlocks are milestone 8.
 */
export function Figuras({ figures, back, play }: { figures: readonly FigureDef[]; back(): void; play(def: FigureDef): void }) {
  return (
    <div class="screen figuras">
      <header class="topbar">
        <button type="button" class="icon-button" aria-label={t('figuras.back')} onClick={back}>
          ←
        </button>
        <span class="topbar-title">{t('figuras.title')}</span>
      </header>
      <nav class="inicio-menu">
        {figures.length === 0 && <p class="empty">{t('figuras.empty')}</p>}
        {figures.map((def) => (
          <button key={def.id} type="button" class="menu-entry" onClick={() => play(def)}>
            <span>{t(def.name)}</span>
            <small>{t(`figuras.levels.${def.level}`)}</small>
          </button>
        ))}
      </nav>
    </div>
  );
}
