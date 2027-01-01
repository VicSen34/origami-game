import type { ComponentType } from 'preact';
import type { FigureDef } from '../figures';
import { Figuras } from './Figuras';
import { Inicio } from './Inicio';
import { Juego, type JuegoActions } from './Juego';
import { PapelLibre, type PapelLibreActions } from './PapelLibre';
import { screen } from './store';

export interface AppActions {
  papelLibre: PapelLibreActions;
  juego: JuegoActions;
  figures: readonly FigureDef[];
  play(def: FigureDef): void;
}

/** Preact layer over the canvas: one screen at a time, plus the dev panel (dev builds, Inicio only). */
export function App({ actions, devPanel: DevPanel }: { actions: AppActions; devPanel?: ComponentType }) {
  return (
    <>
      {screen.value === 'inicio' && <Inicio />}
      {screen.value === 'papelLibre' && <PapelLibre actions={actions.papelLibre} />}
      {screen.value === 'figuras' && <Figuras figures={actions.figures} back={() => (screen.value = 'inicio')} play={actions.play} />}
      {screen.value === 'juego' && <Juego actions={actions.juego} />}
      {DevPanel && screen.value === 'inicio' && <DevPanel />}
    </>
  );
}
