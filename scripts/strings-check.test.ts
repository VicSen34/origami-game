import { describe, expect, it } from 'vitest';
import { findHardcodedStrings } from './strings-check';

const check = (source: string, file = 'src/ui/X.tsx') => findHardcodedStrings(source, file).map((v) => v.text);

describe('check:strings', () => {
  it('rejects JSX text', () => {
    expect(check(`export const A = () => <p>Hola</p>;`)).toEqual(['Hola']);
  });

  it('rejects visible attributes, including inside expressions', () => {
    expect(check(`export const A = () => <img alt="Pájaro" title={ok ? 'Sí' : t('a.b')} />;`)).toEqual(['Pájaro', 'Sí']);
  });

  it('rejects strings rendered as children', () => {
    expect(check('export const A = () => <p>{ok ? "Hecho" : `Falta ${n}`}{n > 1 && "s"}</p>;')).toEqual(['Hecho', 'Falta', 's']);
  });

  it('rejects DOM text assignments and dialogs', () => {
    expect(check(`el.textContent = 'Error'; document.title = 'Papiro'; alert('Cuidado');`, 'src/a.ts')).toEqual([
      'Error',
      'Papiro',
      'Cuidado',
    ]);
  });

  it('accepts t(), class names, keys, punctuation and numbers', () => {
    const source = `
      const KEYS = ['inicio.figuras'];
      export const A = () => (
        <button type="button" class="menu-entry" data-id="x" aria-hidden="true">
          {t('inicio.figuras')} · {n} {'—'} {cls === 'a' ? t('x.y') : null}
        </button>
      );
      el.className = 'fatal';
      window.addEventListener('resize', f);
    `;
    expect(check(source)).toEqual([]);
  });

  it('honours i18n-ignore on the line or the line above', () => {
    const source = `
      export const A = () => (
        <div>
          {/* i18n-ignore */}
          DEBUG
          <p>FPS</p>{/* i18n-ignore */}
        </div>
      );
    `;
    expect(check(source)).toEqual([]);
  });

  it('reports the line of the text', () => {
    const [v] = findHardcodedStrings(`const a = 1;\nexport const A = () => (\n  <p>\n    Hola\n  </p>\n);`, 'x.tsx');
    expect(v.line).toBe(4);
  });
});
