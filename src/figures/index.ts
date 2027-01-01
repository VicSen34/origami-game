import { PAJARITA } from './pajarita';
import { PRUEBA } from './prueba';
import type { FigureDef } from './types';

export type { FigureDef, FigureStep, Level } from './types';
export { loadFigure, defaultParMs, type LoadedFigure } from './load';

/** Every figure, in the order of the Figuras screen. */
export const FIGURES: readonly FigureDef[] = [PAJARITA];

/** Figures only dev builds list. */
export const DEV_FIGURES: readonly FigureDef[] = [PRUEBA];
