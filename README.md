# Papiro

Un juego de origami para el navegador: pliegas el papel con el dedo o el ratón,
paso a paso, hasta terminar la figura.

![Cuatro pasos de la pajarita, con el diagrama del resultado, los puntos de agarre y las flechas](docs/img/guia.jpg)

> **¿Quieres usar algo de este proyecto? Pídeme permiso antes.**
> El código se puede ver, pero no es software libre. Mira [Uso y permisos](#uso-y-permisos).

## Qué se puede hacer

- **Plegar la pajarita**, de un cuadrado de papel a la figura en pie. Cada paso
  enseña cómo queda el papel, por dónde cogerlo y hacia dónde tirar.
- **Papel libre**: un papel y ningún objetivo, para plegar lo que quieras.

El papel se comporta como papel: si te equivocas, el pliegue se queda y puedes
seguir plegando encima o deshacer. También da igual en qué orientación empieces.

<img src="docs/img/pajarita.jpg" alt="La pajarita terminada, de pie sobre la mesa" width="420">

El juego está en desarrollo. De momento hay una figura; faltan, entre otras
cosas, más figuras, el modo contrarreloj y las estadísticas.

## Ponerlo en marcha

Necesitas [Node.js](https://nodejs.org) 22.12 o posterior.

```bash
npm install
npm run dev
```

Abre la dirección que aparece en la terminal.

| Orden | Qué hace |
|---|---|
| `npm test` | Pasa los tests |
| `npm run check:figures` | Comprueba que cada figura se puede plegar sin que el papel se atraviese |
| `npm run build` | Hace las comprobaciones y genera la versión final en `dist/` |

## Controles

Arrastra un punto del papel hasta donde quieras llevarlo. Arrastra fuera del
papel para girar la vista y usa la rueda, o dos dedos, para acercarla.

| Tecla | Acción |
|---|---|
| `Z` | Deshacer |
| `U` | Desdoblar |
| `F` | Dar la vuelta |
| `M` | Cambiar entre valle y monte |
| `T` | Trazar el pliegue con el lápiz |
| `Esc` | Cancelar |

## Cómo está hecho

TypeScript, [Three.js](https://threejs.org) para la escena,
[Preact](https://preactjs.com) para la interfaz y [Vite](https://vite.dev).
El motor de plegado (`src/fold/`) es propio y no depende de nada más.

La documentación, en inglés, está en [`docs/`](docs): el
[diseño del juego](docs/01-gdd.md), la [arquitectura](docs/02-architecture.md),
la [hoja de ruta](docs/03-roadmap.md) y [cómo se pliega la pajarita](docs/04-pajarita.md).

## Uso y permisos

© 2026-2027 VicSen34. **Todos los derechos reservados.**

Puedes ver el código y probar el juego en tu equipo. Para cualquier otro uso
(copiarlo, modificarlo, publicarlo, incluirlo en otro proyecto o venderlo)
necesitas mi permiso por escrito.

Para pedírmelo, [abre una incidencia](https://github.com/VicSen34/origami-game/issues/new)
contándome qué quieres usar y para qué. Si no te he respondido, no tienes permiso.

Los detalles están en [LICENSE](LICENSE).
