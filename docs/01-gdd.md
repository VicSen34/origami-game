# Origami — Game Design Document

Working title: **Papiro** (placeholder). A 3D puzzle game for practising
traditional origami. Mobile-first, also playable on PC.

Companion documents: [02-architecture.md](02-architecture.md),
[03-roadmap.md](03-roadmap.md).

> **Language rule.** Every string the player can see or hear is in Spanish
> (castellano de España, informal "tú"). This document is in English; all UI
> copy quoted in it is the real Spanish text. Code identifiers stay in English.

---

## 1. Vision

The player holds a square of paper on a table and folds it, step by step, into
a traditional figure. Each step is a small puzzle: *where exactly does this
fold go?* The game is about precision and memory, and replaying a figure
until the hands know it.

Pillars:

1. **The fold feels like paper.** The flap follows the finger, snaps where a
   real folder would line it up, and lands with a crease.
2. **Exact, not approximate.** Folds are geometrically exact. A figure that
   is folded right looks right.
3. **Practice is measured.** Every attempt is stored; the player sees
   themselves getting faster and needing fewer hints.

## 2. Two design decisions that shape everything

### 2.1 Folding is kinematic, not a physics simulation

The brief asks for "3D physics/folding". The paper is **not** simulated as a
soft body. It is a geometric model: flat faces, exact creases, an explicit
layer order. Folding rotates a rigid flap around the crease line.

Why: a soft-body sheet cannot hold an exact crease or keep sixteen layers in
order. `physics-game` shows this directly: its pajarita is a Rapier soft body
whose fold stiffness only works in a narrow 15–20 Hz band, and it is a
pre-folded shape, never folded by the player. An origami puzzle needs the
opposite properties (exactness, determinism, undo, validation).

The physical *feel* comes from presentation: the flap tracking the finger,
spring easing, a slight curl while the flap is in the air, layer thickness,
contact shadows, paper sounds and haptics.

### 2.2 Not every origami step is a simple fold

A simple fold is one straight line with everything on one side turning over.
The pajarita cannot be made from simple folds alone: both traditional routes
(double blintz, or the windmill base, *base de molino*) end in a collapse
where several creases move at once. The same is true of the boat, the crane
and most figures past beginner level.

So the game has two kinds of step:

| Kind | How the result is computed | Player input |
|---|---|---|
| **Simple fold** (valle, monte, marcar, dar la vuelta) | Generically by the fold engine, for any line | Free: the player chooses the line |
| **Manoeuvre** (aplastar, pliegue invertido, abrir, colapsar una base) | Authored per figure as a target state; later generalised | Guided: drag a marked point to its destination |

This keeps the puzzle honest where it can be free, and achievable where a
general solver would be a research project.

## 3. Core loop

```
Elegir figura → Plegar paso a paso → Resultado (tiempo vs. objetivo)
      ↑                                        │
      └──── Estadísticas / Reintentar ─────────┘
```

Within a step:

1. The step card shows what to achieve (text and a small diagram of the
   result, depending on mode).
2. The player makes a fold.
3. **The fold always stays**, right or wrong. The paper is never sprung back
   or corrected by the game.
4. If the fold reached the step's target, the game confirms it, at once or
   later depending on mode (section 4.5). If not, nothing happens: the player
   has to notice, and undo.
5. If the player stays stuck, hints unlock over time (section 7).

## 4. Folding interaction

### 4.1 Gestures

Two ways to define the fold line. Both are always available; the player uses
whichever suits the step.

**A. Arrastrar (drag to fold) — the default.**
Press a corner, edge or any point of the paper and drag it to where it should
land. The fold line is the perpendicular bisector of start and end point. The
flap lifts and follows the finger in 3D while dragging. This is how folding
instructions are phrased ("lleva la esquina al centro"), so it is the natural
gesture.

**B. Trazar (draw the crease).**
Switch to the pencil tool and drag from one point to another across the
paper. A crease line is drawn between them, extended to the paper's edges.
Then tap the side that should move. Used when the crease is defined by two
reference points rather than by where a corner lands ("dobla por la
diagonal").

| Input | Touch | Mouse / keyboard |
|---|---|---|
| Fold (A) | One-finger drag starting on the paper | Left-drag starting on the paper |
| Draw crease (B) | Pencil tool, one-finger drag, then tap a side | Pencil tool (`T`), left-drag, click a side |
| Orbit camera | Two-finger drag, or one-finger drag on the table | Right-drag, or left-drag on the table |
| Zoom | Pinch | Wheel |
| Valle / monte | Toggle button | `M` |
| Dar la vuelta | Button | `F` |
| Deshacer | Button | `Z` / `Ctrl+Z` |
| Rehacer | — | `Ctrl+Shift+Z` / `Ctrl+Y` |
| Desdoblar (open the last fold, leaving its mark; with a fold, this is *marcar*) | Button | `U` |
| Pista | Button (when unlocked) | `H` |
| Pausa | Button | `Esc` / `Espacio` |

The gesture recogniser from `physics-game` (`src/input/gestures.ts`) already
separates tap, drag-on-object, drag-on-empty, pinch and wheel on Pointer
Events; it is the starting point.

### 4.2 Precision on a touch screen

A finger covers the point it is aiming at. Four aids make exact folds
possible:

- **Reference points.** Corners, edge midpoints, crease midpoints (a marked
  diagonal gives the centre), crease intersections and crease ends are
  magnetic. Within the snap radius (24 px touch, 12 px mouse)
  the dragged point locks on, with a small haptic tick and a highlighted dot.
  Edges and existing creases are magnetic too (edge-to-edge and
  edge-to-crease alignment).
- **Loupe.** While dragging on touch, a magnifier bubble appears above the
  finger showing the point under it at 2×.
- **Live crease preview.** The resulting crease is drawn on the paper while
  dragging: dashed for valley, dash-dot for mountain (standard origami
  notation, also distinguishable without colour).
- **Commit on release.** Nothing is folded until release. Dragging back to
  the start cancels.

Snapping is what makes a line "exact": a fold between two snapped references
is mathematically exact, with no accumulated error.

### 4.3 Which layers move

When several layers lie under the finger, the game folds the **smallest flap
that can physically move**: the grabbed layer, plus anything hinged to it on
the moving side, plus anything lying on top of it. If more than one choice is
valid, a small stepper appears after the fold: `"Capas: 1 · 2 · todas"`;
choosing another option folds the same line again with those layers (the
finger is busy during the drag, so the choice comes after it).
A fold that would tear the paper is refused: `"Ese pliegue rompería el papel."`

### 4.4 Manoeuvres

For a manoeuvre step the paper shows one or two pulsing grab points. The
player drags a grab point towards its destination; the collapse animation
follows the drag (scrubbed, not just triggered), and completes on release
past the halfway point. The puzzle element in these steps is choosing the
right grab point and direction; the game never asks the player to coordinate
several creases by hand.

Grab points are shown only in Aprender. In Contrarreloj nothing is marked:
the player drags the corner they believe is right. If the paper is in the
state the manoeuvre starts from and the drag matches its grab point and
direction, the manoeuvre runs; otherwise the same drag is an ordinary fold,
which stays like any other wrong fold. A manoeuvre is never offered on a
paper that has left the solution path, so it cannot be used as a clue.

### 4.5 Right and wrong folds

**Wrong folds are real folds.** Any fold the paper allows is applied and
stays. The player can keep folding on top of a mistake for as long as they
like. Getting back is their job: Deshacer is unlimited and free.

**No silent correction.** A fold is exact only if the player snapped it to
references. An unsnapped fold stays exactly where it was made: edges that
should meet do not, and a sliver of the other side of the paper shows. That
visible misalignment is the feedback, as with real paper. A fold that is
"nearly right" is not accepted as right.

**What counts as right.** The game compares the paper's *state* with the
figure's solution, not the gesture:

- Equivalent orientations are accepted (folding the "other" diagonal first).
- Steps that are independent can be done in any order (the four corners of a
  blintz; the two diagonals). The figure data groups them.
- A different route to the same state is accepted.

A few steps have no reference to snap to (the ears of the perro). They are
marked "a ojo" in the figure data and accept a range of lines.

**When the game says so.** This is what sets the difficulty, more than
snapping does:

| Setting | Confirmation of a right fold | Reaction to a wrong fold |
|---|---|---|
| Aprender | Immediately, every step | Fold stays; after a moment the step card says `"Este pliegue no lleva a la figura."` with a Deshacer shortcut |
| Contrarreloj · Principiante | Immediately, every step | None. The step counter simply does not advance |
| Contrarreloj · Intermedio | Only at checkpoints (a completed base, every 3–5 steps) | None |
| Contrarreloj · Experto | Only when the figure is finished | None |

Between confirmations the player does not know whether they are on the
path. After a long stretch off it, the only help is the hint system, which is
time-gated: when the paper is off the path, Pista 1 reads
`"Te has desviado hace 3 pliegues."` and Pista 2 offers
`"Volver al último pliegue correcto"` (with its time penalty).

**Snapping by level** (the only precision setting):

| Difficulty | Snap radius (touch / mouse) | Snaps to |
|---|---|---|
| Principiante | 24 px / 12 px | Corners, midpoints, crease intersections, edges, creases |
| Intermedio | 18 px / 10 px | Same |
| Experto | 12 px / 8 px | Corners, crease intersections and creases only: other references must be made by pre-creasing |

**Precisión.** Each attempt reports the share of folds made that were on the
path (`"Precisión: 86 %"`). Wasted folds cost time anyway; this makes them
visible in the statistics.

### 4.6 Accuracy and the camera

- **Folds are defined on the paper, not on the screen.** The pointer is cast
  as a ray onto the paper's plane, and the fold line is computed in paper
  coordinates. The same gesture gives the same fold from any view angle.
- **The snap radius is measured on screen** (it is about finger size) but
  snap targets live on the paper, so zooming in makes aiming finer.
- **Tilted views lose precision,** because one pixel covers more paper. The
  camera has a *folding view* (within 35° of straight down). If a fold starts
  while the camera is tilted further, the camera eases back to the folding
  view in 200 ms as the flap lifts. Orbiting is for inspecting: layers,
  thickness, pockets, the finished figure. Double tap returns to the top view.
- **Spinning the paper** in its plane is free and unlimited, with soft stops
  every 45°. It never changes the fold.
- **The loupe always shows the paper straight from above,** whatever the
  camera is doing.
- **What is drawn is the exact geometry.** Coincident edges are drawn
  coincident; misaligned ones are visibly misaligned. Layer thickness is
  applied only along the paper's normal, and the camera uses a narrow field
  of view (about 25°), so outlines do not shift between layers when seen
  from above.

## 5. Game modes

| Mode | Purpose | Assistance | Counts for ranking |
|---|---|---|---|
| **Aprender** | First contact with a figure | Instruction text, result diagram, crease shown as a ghost on the paper, manoeuvre grab points, prompt after a wrong fold | No (stored in history) |
| **Contrarreloj** | Practice against the clock; unlocked per figure after completing Aprender once | Result diagram only; no reaction to wrong folds; confirmation as sparse as the level dictates (§4.5); hints by timer | Yes |
| **Papel libre** | Sandbox: fold anything, no goal | None | No |

The first figure's Aprender run doubles as the tutorial: its first steps teach
drag-to-fold, marcar (fold and unfold), dar la vuelta and the hint button, one
concept per step, with a hand animation.

## 6. Figures and difficulty

All figures are traditional and in the public domain.

### 6.1 Launch set (7 figures)

| # | Figura | Nivel | Steps (approx.) | Teaches |
|---|---|---|---|---|
| 1 | **Pajarita** | Principiante (guided) | 12–14 | Valley fold, marcar, blintz, first manoeuvre |
| 2 | Vaso | Principiante | 5 | Folding to a point on an edge |
| 3 | Perro (cara) | Principiante | 5 | Free-angle folds |
| 4 | Avión clásico | Principiante | 7 | Symmetry, edge-to-crease |
| 5 | Molino de viento | Intermedio | 10 | Windmill base (shared with the pajarita) |
| 6 | Barco | Intermedio | 9 | Opening a model (manoeuvre) |
| 7 | Grulla | Experto | 20+ | Bird base, petal fold, reverse folds |

Later sets: comecocos, rana saltarina, caja masu, corazón, lirio, globo.

**Note on the pajarita.** It is required as figure 1, but it is not the
easiest figure: it contains a collapse. It works as an introduction because
its Aprender run is the tutorial and its manoeuvre steps are guided. The
exact step list (double-blintz route, chosen by the owner) must be
authored against a reference diagram with real paper in hand; see roadmap
milestone 5. The 3D pose it opens into at the end takes its proportions from
`physics-game/src/figures/pajarita.ts`.

### 6.2 What decides a figure's level

| Factor | Principiante | Intermedio | Experto |
|---|---|---|---|
| Steps | ≤ 8 (pajarita excepted) | 8–14 | 15+ |
| Manoeuvres | 0–1, guided | 1–3 | Many, chained |
| Layers folded at once | ≤ 4 | ≤ 8 | Any |
| Reference points | Corners, midpoints | + crease intersections | + points found by pre-creasing |
| Snapping | Strong | Normal | Weak |
| Confirmation of right folds (Contrarreloj) | Every step | At checkpoints | Only at the end |
| Hint delay | Short | Medium | Long |

### 6.3 Unlocking

Light and never punitive. Principiante is open from the start (pajarita
first). Completing any two figures of a level opens the next level.
Contrarreloj opens per figure after one Aprender completion.

## 7. Hints

Hints are time-gated per step and always opt-in: the timer **unlocks** the
button, it never shows the hint by itself.

"Stuck time" for a step starts when the step starts, runs only while the
game is in the foreground and unpaused, and each wrong fold adds 5 s to it.

| Level | Unlocks after (Princ. / Inter. / Exp.) | What it shows | Time penalty |
|---|---|---|---|
| Pista 1 — texto | 15 s / 25 s / 40 s | A sentence: `"Lleva la esquina inferior hasta el centro."` | 0 s |
| Pista 2 — referencias | 35 s / 50 s / 75 s | The reference points and crease line light up on the paper | +10 s |
| Pista 3 — demostración | 60 s / 80 s / 120 s | A ghost hand performs the fold once; the player still has to do it | +20 s |

The Pista button shows a ring that fills as the next level approaches, with
`"Pista en 12 s"` under it, so waiting is visible and not arbitrary. Delays
can be overridden per figure and per step in the figure data. In Aprender
mode Pista 1 and 2 are already part of the step card, so only Pista 3 is
gated.

## 8. Time, par and scoring

- **Clock.** Starts on the first touch of the paper, stops on the last
  correct fold. Paused in the pause menu and when the app is in the
  background. Animations are short (≤ 350 ms) and count.
- **Final time** = clock time + hint penalties. Shown broken down.
- **Tiempo objetivo (par).** One per figure, for Contrarreloj. Initial value:
  the sum of per-step budgets (simple fold 5 s, marcar 6 s, dar la vuelta 2 s,
  manoeuvre 9 s) times a level factor (1.3 / 1.15 / 1.0). Recalibrated from
  real play data before release, and stored with the figure's version so old
  results stay comparable.
- **Medals.**

  | Medal | Condition |
  |---|---|
  | Oro | Final time ≤ par |
  | Plata | Final time ≤ 1.5 × par |
  | Bronce | Completed |
  | Sello "Sin pistas" | No Pista 2 or 3 used |
  | Sello "Impecable" | Precisión 100 %: no fold off the path |

## 9. Progress, rankings and statistics

Everything is recorded locally from the first version; cloud sync and global
rankings come later (architecture §7).

**Recorded per attempt:** figure and its version, mode, start time, clock
time, final time, completed or abandoned, hints used by level, wrong folds,
undos, per-step time/errors/hints, input type, app version, and the full list
of fold actions (allows replay and server-side checking).

**Screens:**

- **Ficha de figura.** Best time, medal, par, personal top 10 with dates,
  last 20 attempts as a line chart against the par line.
- **Estadísticas.** Totals (figures completed, time folding, attempts,
  current streak in days), per-level progress, a per-figure table, and
  "where you lose time": the steps with the highest average time and error
  rate.
- **Resultado** after each attempt. Time vs. par, medal, difference to
  personal best (`"−4,2 s respecto a tu mejor marca"`), per-step bar chart,
  rank in the personal table.
- **Clasificación global** (later). Per figure, all-time and weekly, with a
  separate "Sin pistas" board.

## 10. Screen flow

```
Inicio ──► Figuras (pestañas: Principiante · Intermedio · Experto)
  │            └─► Ficha de figura ──► Juego ──► Resultado ──► Ficha / Siguiente
  ├─► Papel libre
  ├─► Estadísticas
  └─► Ajustes (sonido, vibración, mano dominante, reducir movimiento, calidad gráfica, datos)
```

### 10.1 Game screen, portrait phone

```
┌──────────────────────────────┐
│ ⏸  Paso 3 de 12    01:24 ◔  │  pause · step · clock with par marker
│                              │
│                              │
│         [ 3D paper ]         │  full-bleed canvas
│                              │
│                              │
│ ┌──────────────────────────┐ │
│ │ ▣  Lleva las cuatro      │ │  step card: result diagram + text
│ │    esquinas al centro    │ │
│ └──────────────────────────┘ │
│  ↶      ⟲      ╱╲     ✎   💡 │  Deshacer · Dar la vuelta · Valle/Monte
└──────────────────────────────┘  · Trazar · Pista (ring)
```

All controls sit in the bottom third (thumb reach). A left-handed setting
mirrors the bar. Landscape and PC: the step card and controls move to a side
panel that also lists all steps; the canvas takes the rest.

## 11. Look and sound

- **Scene.** A wooden table lit by a soft window light. One sheet of paper,
  coloured on one side and white on the other, as real origami paper.
- **Paper.** Visible fibre texture, soft creases that stay after unfolding,
  real thickness between layers, contact shadows between layers and on the
  table. Paper colours and patterns are unlockable cosmetics (washi, kraft,
  cuadriculado).
- **Motion.** Flap follows the finger 1:1; release eases with a short spring.
  "Reducir movimiento" replaces springs with fades.
- **Sound.** Synthesised with Web Audio as in `physics-game`: rustle while a
  flap moves, a firm crease on landing, a soft tick on snap, a short chime on
  figure completion. No music by default.
- **Haptics.** Tick on snap, firmer pulse on a correct fold (native builds
  and Android web; unavailable in iOS Safari).

## 12. Accessibility

- Valley and mountain are distinguished by line pattern, not only colour.
- Text scales with the system font size; minimum touch target 48 px.
- Left-handed layout, reduced motion, sound and vibration toggles.
- Every hint level has a text form, so the game is completable without
  relying on the ghost animation.

## 13. Spanish glossary (use consistently in UI copy)

| Concept | Term |
|---|---|
| Valley fold | pliegue en valle |
| Mountain fold | pliegue en monte |
| Fold and unfold (pre-crease) | marcar |
| Unfold | desdoblar |
| Turn over | dar la vuelta |
| Flap | solapa |
| Corner / edge / centre | esquina / borde / centro |
| Crease | pliegue, marca |
| Squash fold | aplastar |
| Reverse fold | pliegue invertido |
| Base | base (base de molino, base de pájaro) |
| Hint | pista |
| Par time | tiempo objetivo |
| Personal best | mejor marca |
| Ranking | clasificación |
| Undo | deshacer |

## 14. Out of scope for the first release

Accounts and social features, user-created figures shared online,
non-square paper, modular origami, wet-folding or curved creases, monetisation.
