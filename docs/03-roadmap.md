# Origami — Implementation Roadmap

Companion documents: [01-gdd.md](01-gdd.md), [02-architecture.md](02-architecture.md).

Twelve milestones. Each is sized for one implementation session and ends in
something that can be checked. Hand them over one at a time, with the three
documents in `docs/` as context.

## Working rules for every milestone

- Read `docs/01-gdd.md` and `docs/02-architecture.md` first. If the milestone
  forces a change to either, update the document in the same session.
- One milestone per session. Stop for owner review at the end.
- `npm run build` (type-check, then bundle) and `npm test` must pass.
- Every user-visible string is Spanish and lives in `src/i18n/es.ts`.
- Tunable numbers live in `src/data/`.
- `src/fold/` imports nothing from outside itself.
- Milestones that touch input or rendering are checked on a real phone, not
  only in desktop device emulation.
- Reuse from `/home/vicse/dev/physics-game` by copying and adapting files;
  do not link the two projects.
- No git repository exists yet. Do not create one or commit unless asked.

## Overview

| # | Milestone | Result | Depends on |
|---|---|---|---|
| 0 | Scaffold | Empty table scene runs on phone and PC | — |
| 1 | Fold engine v1 | Simple folds, headless and tested | 0 |
| 2 | Paper rendering | A state is drawn and a fold is animated | 1 |
| 3 | Fold input | **Papel libre** playable by touch and mouse | 2 |
| 4 | Fold engine v2 | Flap folds, layer choice, manoeuvres | 3 |
| 5 | Figures and the pajarita | Pajarita foldable start to finish | 4 |
| 6 | Game loop | Steps, clock, par, hints, result screen | 5 |
| 7 | Storage and statistics | History, personal rankings, resume | 6 |
| 8 | Content | Seven figures, three levels, unlocks | 6 |
| 9 | Polish and performance | Release-quality look, sound, PWA | 7, 8 |
| 10 | Cloud | Sync and global rankings | 9 |
| 11 | Store builds | Android and iOS packages | 9 |

Milestones 0–3 give a first thing to play with. 0–7 with the pajarita alone
are a complete vertical slice. 7 and 8 can run in either order.

---

## Milestone 0 — Scaffold

**Goal.** A project that builds, deploys and shows the scene.

**Scope.**
- Vite + TypeScript + Three.js at the versions `physics-game` uses; Preact
  with signals; Vitest.
- Folder layout from architecture §2, with empty modules.
- Copy and adapt from `physics-game`: frame loop (render on demand),
  renderer and lights, orbit camera, quality presets, gesture recogniser,
  wrangler static-assets config.
- A wooden table and a flat square sheet (placeholder mesh), two-sided:
  colour on top, white underneath.
- `src/i18n/es.ts` with the typed dictionary and a `t()` helper; the check
  script that rejects hard-coded UI strings.
- Inicio screen with the title and disabled menu entries.

**Done when.** `npm run dev` shows the sheet on the table on a phone over the
LAN; orbit and zoom work with touch and mouse; `npm run build`, `npm test`
and the string check pass.

**Not in this milestone.** Any folding.

## Milestone 1 — Fold engine v1 (simple folds)

**Goal.** The pure fold engine for folds through all layers.

**Scope.**
- Time-boxed first task (about an hour): review the current state of Rabbit
  Ear and report whether its layer handling is worth depending on. Default
  is the own engine (architecture §3.8).
- `fold/geometry`: vectors, lines, convex polygon split, 2D isometries,
  epsilon policy.
- `PaperState`, its invariants (architecture §3.4) and a FOLD-format
  export/import.
- Actions `fold` (all layers, valley and mountain), `crease`, `unfold`,
  `turnOver`; typed refusals.
- History with undo and redo.
- `fold/references`: snap points and lines for a state.
- Tests: unit tests per primitive; property tests on random fold sequences;
  golden states for book fold, diagonal fold, blintz, cupboard fold.

**Done when.** All tests pass; a script folds a blintz from a list of four
actions and prints a valid FOLD file; `apply()` on a 200-face state takes
under 4 ms.

**Not in this milestone.** Rendering, partial-layer folds, manoeuvres.

## Milestone 2 — Paper rendering and fold animation

**Goal.** Any `PaperState` is drawn correctly, and going from one state to the
next is animated.

**Scope.**
- Paper mesh from a state: per-face 3D transforms, layer offsets compacted
  per overlap, front and back sides (architecture §4.1).
- Crease texture in paper space, including unfolded marks.
- Fold animation: moving faces rotate about the crease, spring easing,
  reversed for undo.
- `turnOver` animation (the sheet flips; the camera stays).
- A dev panel listing the golden states and stepping through their actions.

**Done when.** The blintz and a 4-fold sequence play forwards and backwards
with no z-fighting, no visible gaps at creases, and correct colours on both
sides, on a phone.

**Not in this milestone.** Player input for folding, final paper shader.

## Milestone 3 — Fold input (Papel libre)

**Goal.** The player folds freely with finger or mouse. This is the
milestone where the game either feels right or does not.

**Scope.**
- Drag-to-fold with live preview (flap follows the pointer), commit on
  release, cancel by returning.
- Draw-crease tool with side selection.
- Snapping to reference points, edges and creases; highlight and haptic tick.
- Loupe on touch.
- Valle/monte toggle, Dar la vuelta, Deshacer; keyboard shortcuts.
- Camera gestures coexist with fold gestures as in GDD §4.1.
- Papel libre screen reachable from Inicio, with a "Papel nuevo" button.

**Done when.** On a real phone a blintz can be folded in Papel libre in under
20 seconds with every corner landing exactly on the centre; a fold never
starts when the player meant to orbit, and the reverse; all four refusal and
cancel paths give visible feedback in Spanish.

**Not in this milestone.** Layer choice, figures, goals.

## Milestone 4 — Fold engine v2 (flaps and manoeuvres)

**Goal.** Fold a single flap of a multi-layer model, and support authored
manoeuvres.

**Scope.**
- Moving-set selection by hinge and stacking closure (architecture §3.3),
  seeded by the grabbed layer; the "Capas" stepper when several sets are
  valid.
- Layer reordering for flap folds; extended invariants and property tests.
- `manoeuvre` action authored as crease assignment changes: geometry
  computed, loop closure and vertex conditions checked, stacking order
  solved by search, animation sampled for self-intersection
  (architecture §3.6).
- `fold/pose3d`: fold angles to 3D transforms over a spanning tree.
- Manoeuvre animation by angle interpolation with optional keyframes, driven
  by a drag (scrubbed).
- Golden states: windmill base and preliminary base reached through actions.

**Done when.** In Papel libre a second blintz can be folded on top of a first
(folding single flaps); a test manoeuvre (squash of one flap) plays from a
drag and can be undone; all invariants hold in the property tests.

**Not in this milestone.** Engine-computed manoeuvres (reverse fold and
others stay authored).

## Milestone 5 — Figure format and the pajarita

**Goal.** The pajarita can be folded from a square to a standing bird.

**Scope.**
- Figure data format and loader (architecture §5.1); target states generated
  from solution actions at build time.
- `fold/match`: canonical state keys, path graph with unordered groups,
  on-path / off-path tracking (architecture §3.7). No correction of the
  player's folds.
- `npm run check:figures`.
- Author mode in dev builds: record a Papel libre sequence, mark manoeuvre
  steps, export a figure file.
- Author the pajarita: settle the step list against a reference diagram
  (double-blintz route, chosen by the owner), author its manoeuvres, and its final 3D
  pose using the proportions in `physics-game/src/figures/pajarita.ts`.
- Minimal play screen: current step's diagram, correct/wrong feedback,
  advance, final pose.

**Done when.** The pajarita is folded start to finish on a phone; a wrong
fold stays, more folds can be made on top of it, and undoing back to the path
is recognised; symmetric alternatives and any order within a group are
accepted; a manoeuvre drag on an off-path paper acts as a plain fold;
`check:figures` passes; the sequence has been folded once with real paper.

**Owner input needed.** Confirmation of the pajarita step list before the
manoeuvres are authored.

## Milestone 6 — Game loop: clock, par, hints, result

**Goal.** A complete attempt with everything the GDD describes around it.

**Scope.**
- Attempt state machine (architecture §5); clock and pause rules.
- HUD from GDD §10.1 for portrait, landscape and PC.
- Step card with instruction text and generated diagram. *Done early
  (2027-01-01), with the rest of Aprender's guide: hint text, grab points,
  arrows, ghost crease and suggested buttons.*
- Modes Aprender and Contrarreloj with their assistance levels, including
  the confirmation policy per level (every step / checkpoints / end only),
  the off-path hints and Precisión (GDD §4.5).
- Folding view: camera eases back from a tilted view when a fold starts;
  loupe always top-down (GDD §4.6).
- Hint system: stuck-time timers, three levels, button with ring and
  countdown, penalties, per-figure overrides.
- Par, final time, medals and seals; Resultado screen.
- The tutorial steps inside the pajarita's Aprender run.

**Done when.** A new player can open the game, be taught by the pajarita,
finish it, then replay it in Contrarreloj and see time, par, medal and
penalties; hints unlock at the configured times and pause with the game.

**Not in this milestone.** Saving anything beyond the current session.

## Milestone 7 — Storage, rankings and statistics

**Goal.** Every attempt is kept and the player can see their progress.

**Scope.**
- IndexedDB stores and repositories (architecture §6); persist request.
- Record attempts with per-step detail and the action list; resume an
  attempt in progress.
- Ficha de figura: best time, medal, personal top 10, history chart against
  par (hand-written SVG, no chart library).
- Estadísticas screen (GDD §9), including "where you lose time".
- Personal-best comparison on Resultado.
- Exportar / Importar / Borrar datos in Ajustes.

**Done when.** After ten attempts across sessions and an app restart, the
rankings, chart and statistics are correct; killing the app mid-figure and
reopening resumes at the same fold with the same clock; an export imported
on another device reproduces the same screens.

## Milestone 8 — Content: levels and the launch figures

**Goal.** Seven figures across three levels.

**Scope.**
- Figuras screen with level tabs, medals and unlock rules.
- Author with author mode, in this order: vaso, perro, avión, molino, barco,
  grulla. Any manoeuvre that recurs (reverse fold, squash, petal) is a
  candidate for engine support; note it, and implement only if it is cheaper
  than authoring it again.
- Instruction and hint texts for every step, using the glossary in GDD §13.
- Initial par per figure from the budget formula, then adjusted by playing.
- Per-level snapping, confirmation policy and hint delays.

**Done when.** All seven figures pass `check:figures` and have been completed
on a phone in both modes; an owner play-through confirms the level each
figure is filed under.

## Milestone 9 — Polish and performance

**Goal.** Release quality.

**Scope.**
- Paper shader: fibre normal map, crease shading, contact shadows, flap curl;
  paper colours and patterns.
- Table, lighting and environment pass.
- Sounds (rustle, crease, snap, completion) and haptics.
- Ajustes: sound, vibration, left-handed layout, reduce motion, quality.
- Accessibility items from GDD §12.
- PWA: manifest, icons, service worker, offline start, install prompt.
- Performance pass against the budget in architecture §4.4 on a mid-range
  Android phone and an iPhone.

**Done when.** The budget is met on both phones; the game installs and starts
offline; an audit of every screen finds no non-Spanish text.

## Milestone 10 — Cloud: sync and global rankings

**Goal.** Backup and competition, without making the game depend on the
network.

**Scope.**
- Worker and D1 schema (architecture §7); anonymous identity; nickname.
- Outbox sync, idempotent upload, restore on a new device.
- Server-side replay check using `src/fold/`.
- Clasificación global per figure: all-time, weekly, sin pistas.
- Privacy: data deletion endpoint and a short privacy text in Spanish.

**Done when.** Attempts made offline appear on the boards after reconnecting;
a tampered upload is kept off the boards; the game behaves identically with
the network off.

## Milestone 11 — Store builds

**Goal.** Installable packages.

**Scope.** Capacitor shell for Android and iOS; native haptics; splash and
icons; safe areas and orientation; store listings in Spanish.

**Done when.** A signed build runs on one Android and one iOS device with
haptics, and the local data carries over an app update.

---

## Decisions (confirmed by the owner, 2026-11-11)

| # | Decision | Agreed |
|---|---|---|
| 1 | Stack | Web PWA, TypeScript + Three.js, Capacitor later |
| 2 | Fold model | Kinematic geometric engine, no physics simulation |
| 3 | Manoeuvres | Authored per figure first, generalised later |
| 4 | Modes | Aprender, Contrarreloj, Papel libre |
| 5 | Launch figures | Pajarita, vaso, perro, avión, molino, barco, grulla |
| 6 | Cloud | Cloudflare Worker + D1, after the local game is complete |
| 7 | Working title | "Papiro" is a placeholder |
| 8 | Wrong folds | They stay and are never corrected; confirmation every step / at checkpoints / only at the end, by level (GDD §4.5) |
