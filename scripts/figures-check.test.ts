import { describe, expect, it } from 'vitest';
import { foldFromDrag } from '../src/fold';
import { DEV_FIGURES, FIGURES } from '../src/figures';
import { PRUEBA } from '../src/figures/prueba';
import { checkFigure } from './figures-check';

describe('check:figures', () => {
  it('every figure passes', () => {
    for (const def of [...FIGURES, ...DEV_FIGURES]) expect(checkFigure(def)).toEqual([]);
  });

  it('catches a refused step and a broken group', () => {
    const refused = { ...PRUEBA, id: 'broken', steps: [...PRUEBA.steps, { ...PRUEBA.steps[0], id: 'x', action: { kind: 'fold' as const, line: { a: { x: 0.3, y: 0.3 }, b: { x: 0.3, y: 0.3 } }, sense: 'valley' as const } }] };
    expect(checkFigure(refused)[0]).toMatch(/refused/);
    // The diagonal mark inside the corner group: order now matters, so reverse order differs.
    const steps = [...PRUEBA.steps.slice(1, 5), { ...PRUEBA.steps[0], group: 'esquinas', action: foldFromDrag({ x: 0.5, y: 0 }, { x: 0.5, y: 1 }) }];
    const grouped = { ...PRUEBA, id: 'grouped', steps };
    expect(checkFigure(grouped).join()).toMatch(/group esquinas/);
  });
});
