import { describe, expect, it } from 'vitest';
import { foldFromDrag } from '../fold';
import { figureSource } from './author';

describe('author mode export', () => {
  it('writes a figure module with one step per action', () => {
    const src = figureSource('vaso', [foldFromDrag({ x: 0, y: 1 }, { x: 1, y: 0 }), { kind: 'turnOver' }]);
    expect(src).toContain("export const VASO: FigureDef");
    expect(src).toContain("id: 'paso2'");
    expect(src).toContain('"kind":"turnOver"');
    expect(src).toContain("text: 'figures.vaso.paso1'");
  });
});
