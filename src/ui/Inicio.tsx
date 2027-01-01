import { t, type MessageKey } from '../i18n';
import { screen, type Screen } from './store';

/** Menu entries from GDD §10, in order. Entries without a screen yet are disabled. */
const ENTRIES: readonly { key: MessageKey; to?: Screen }[] = [
  { key: 'inicio.figuras', to: 'figuras' },
  { key: 'inicio.papelLibre', to: 'papelLibre' },
  { key: 'inicio.estadisticas' },
  { key: 'inicio.ajustes' },
];

/**
 * Title at the top, menu in the bottom third (thumb reach), the paper on the
 * table visible in between. The layer lets touches through to the canvas
 * except on the title and the menu.
 */
export function Inicio() {
  return (
    <div class="screen inicio">
      <header class="inicio-title">
        <h1>{t('app.title')}</h1>
        <p>{t('app.tagline')}</p>
      </header>
      <nav class="inicio-menu">
        {ENTRIES.map(({ key, to }) => (
          <button key={key} type="button" class="menu-entry" disabled={!to} onClick={to && (() => (screen.value = to))}>
            <span>{t(key)}</span>
            {!to && <small>{t('inicio.soon')}</small>}
          </button>
        ))}
      </nav>
    </div>
  );
}
