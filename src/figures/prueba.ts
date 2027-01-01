import { foldFromDrag } from '../fold';
import type { FigureDef } from './types';

/**
 * Test figure for the figure pipeline (dev builds only): mark a diagonal,
 * blintz (an unordered group), turn over. Not one of the launch figures.
 */
const p = (x: number, y: number) => ({ x, y });
const centre = p(0.5, 0.5);

export const PRUEBA: FigureDef = {
  id: 'prueba',
  version: 1,
  name: 'figures.prueba.name',
  level: 'principiante',
  paper: { front: 0x2f7bbf },
  steps: [
    {
      id: 'diagonal',
      action: { ...foldFromDrag(p(0, 1), p(1, 0)), kind: 'crease' },
      text: 'figures.prueba.diagonal',
      hint: 'figures.prueba.diagonalHint',
    },
    ...([
      ['inferiorIzquierda', p(0, 0)],
      ['inferiorDerecha', p(1, 0)],
      ['superiorDerecha', p(1, 1)],
      ['superiorIzquierda', p(0, 1)],
    ] as const).map(([id, corner]) => ({
      id,
      action: foldFromDrag(corner, centre),
      group: 'esquinas',
      text: 'figures.prueba.corners' as const,
      hint: 'figures.prueba.cornersHint' as const,
    })),
    {
      id: 'vuelta',
      action: { kind: 'turnOver' },
      checkpoint: true,
      text: 'figures.prueba.turnOver',
      hint: 'figures.prueba.turnOverHint',
    },
  ],
};
