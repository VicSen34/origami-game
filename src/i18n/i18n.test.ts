import { describe, expect, it } from 'vitest';
import { es } from './es';
import { t } from '.';

function leaves(node: unknown, path = ''): [string, unknown][] {
  if (typeof node !== 'object' || node === null) return [[path, node]];
  return Object.entries(node).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k));
}

describe('i18n', () => {
  it('looks up messages by key', () => {
    expect(t('app.title')).toBe('Papiro');
    expect(t('inicio.papelLibre')).toBe('Papel libre');
  });

  it('fills placeholders, formatting numbers for es-ES', () => {
    expect(t('app.startFailed', { error: 'x' })).toBe('No se ha podido iniciar el juego: x');
    expect(t('app.startFailed', { error: 1234.5 })).toBe('No se ha podido iniciar el juego: 1234,5');
  });

  it('leaves unknown placeholders visible', () => {
    expect(t('app.startFailed', {})).toContain('{error}');
  });

  it('has only non-empty string leaves', () => {
    for (const [key, value] of leaves(es)) {
      expect(typeof value, key).toBe('string');
      expect((value as string).trim().length, key).toBeGreaterThan(0);
    }
  });
});
