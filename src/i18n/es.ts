/**
 * Every user-visible string, in castellano de España with informal "tú"
 * (GDD language rule, glossary in GDD §13). Components refer to these by key
 * through `t()` in `./index.ts`; `npm run check:strings` rejects hard-coded
 * text in `src/ui/`.
 *
 * Placeholders are written `{name}` and filled from `t()`'s second argument.
 */
export const es = {
  app: {
    title: 'Papiro',
    tagline: 'Origami paso a paso',
    startFailed: 'No se ha podido iniciar el juego: {error}',
  },
  inicio: {
    figuras: 'Figuras',
    papelLibre: 'Papel libre',
    estadisticas: 'Estadísticas',
    ajustes: 'Ajustes',
    soon: 'Próximamente',
  },
  papelLibre: {
    title: 'Papel libre',
    back: 'Volver al inicio',
    newPaper: 'Papel nuevo',
    undo: 'Deshacer',
    unfold: 'Desdoblar',
    turnOver: 'Dar la vuelta',
    valley: 'Valle',
    mountain: 'Monte',
    senseToggle: 'Cambiar entre pliegue en valle y en monte',
    pencil: 'Trazar',
    moves: '{n} pliegues',
    layers: 'Capas',
    allLayers: 'todas',
    layersChoice: 'Doblar las capas de la opción {n}',
  },
  /** What the player is told when a gesture or button does nothing. */
  feedback: {
    cancelled: 'Pliegue cancelado.',
    tooShort: 'Arrastra un poco más para doblar.',
    noPaperMoving: 'No hay papel que doblar en ese lado.',
    noPaperFixed: 'Ese pliegue no deja papel en el otro lado.',
    pickSide: 'Toca el lado del papel que quieres doblar.',
    lineDiscarded: 'Línea descartada.',
    nothingToUndo: 'No hay nada que deshacer.',
    nothingToRedo: 'No hay nada que rehacer.',
    nothingToUnfold: 'No hay ningún pliegue que desdoblar.',
    wouldTear: 'Ese pliegue rompería el papel.',
    blockedByLayer: 'Una capa impide ese pliegue.',
    invalidLine: 'Arrastra un poco más para doblar.',
    manoeuvre: 'Esa maniobra no encaja con el papel.',
  },
  figuras: {
    title: 'Figuras',
    back: 'Volver al inicio',
    empty: 'Todavía no hay figuras.',
    levels: {
      principiante: 'Principiante',
      intermedio: 'Intermedio',
      experto: 'Experto',
    },
  },
  juego: {
    back: 'Volver a las figuras',
    step: 'Paso {n} de {total}',
    good: '¡Bien!',
    offPath: 'Este pliegue no lleva a la figura.',
    done: '¡Figura terminada!',
    again: 'Otra vez',
    diagram: 'Así queda el papel al acabar este paso',
    /** In place of the hint while the step needs a button. */
    press: {
      unfold: 'Ahora pulsa «Desdoblar»: queda la marca.',
      turnOver: 'Primero pulsa «Dar la vuelta».',
      toMountain: 'Primero pulsa «Valle» para cambiarlo a «Monte».',
      toValley: 'Primero pulsa «Monte» para cambiarlo a «Valle».',
    },
  },
  figures: {
    pajarita: {
      name: 'Pajarita',
      diagonals: 'Marca las dos diagonales: dobla cada esquina sobre la opuesta y desdobla.',
      diagonalsHint: 'Lleva una esquina a la esquina opuesta, desdobla y repite con las otras dos.',
      blintz: 'Lleva las cuatro esquinas al centro.',
      blintzHint: 'El centro es donde se cruzan las dos marcas diagonales.',
      turnOver: 'Da la vuelta al papel.',
      turnOverHint: 'Pulsa «Dar la vuelta».',
      blintzAgain: 'Por el otro lado del papel, lleva también las cuatro esquinas al centro.',
      blintzAgainHint: 'Las esquinas de ahora son los centros de los bordes del papel.',
      half: 'Dobla el cuadrado por la mitad hacia atrás, por su diagonal (pliegue en monte).',
      halfHint: 'Lleva una esquina del cuadrado a la opuesta. También puedes dar la vuelta al papel y doblarlo en valle.',
      head: 'Saca la cabeza: tira de una punta escondida hacia cualquiera de los dos lados.',
      headHint: 'Las puntas están escondidas en el centro, en el borde doblado. Tira de una hacia fuera.',
      tail: 'Saca la cola por el otro lado.',
      tailHint: 'Tira de la otra punta del borde doblado hacia el lado contrario a la cabeza.',
      legs: 'Estira y saca las dos patas.',
      legsHint: 'Quedan dos puntas dentro: tira de cada una hacia el lado que queda libre, entre la cabeza y la cola.',
    },
    prueba: {
      name: 'Blintz de prueba',
      diagonal: 'Marca una diagonal: dobla una esquina sobre la opuesta y desdobla.',
      diagonalHint: 'Lleva la esquina superior izquierda a la inferior derecha y desdobla.',
      corners: 'Lleva las cuatro esquinas al centro.',
      cornersHint: 'El centro está en la mitad de la marca diagonal.',
      turnOver: 'Da la vuelta al papel.',
      turnOverHint: 'Pulsa «Dar la vuelta».',
    },
  },
  /** Developer panel (dev builds only). */
  dev: {
    open: 'Abrir el panel de pruebas',
    close: 'Cerrar el panel de pruebas',
    title: 'Pruebas',
    sequence: 'Secuencia',
    step: 'Paso {n} de {total}',
    first: 'Al principio',
    back: 'Paso atrás',
    forward: 'Paso adelante',
    last: 'Hasta el final',
    squashSetup: 'Preparar aplastado',
    export: 'Exportar figura',
    exported: 'Figura copiada y descargada.',
    sequences: {
      book: 'Libro',
      diagonal: 'Diagonal',
      blintz: 'Blintz',
      cupboard: 'Armario',
      fourFolds: 'Cuatro pliegues',
      squash: 'Aplastado (prueba)',
      preliminaryBase: 'Base preliminar',
      pajarita: 'Pajarita',
    },
  },
} as const;

/** The dictionary's shape; another language would have to satisfy it. */
export type Dictionary = typeof es;
