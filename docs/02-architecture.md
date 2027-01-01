# Origami — Technical Architecture

Companion documents: [01-gdd.md](01-gdd.md), [03-roadmap.md](03-roadmap.md).

---

## 1. Stack recommendation

**A web app (PWA) in TypeScript with Three.js, built with Vite, wrapped with
Capacitor for the app stores when store presence is wanted.**

| Layer | Choice | Notes |
|---|---|---|
| Language / build | TypeScript, Vite | Same versions as `physics-game` (TS 7.0, Vite 8.3) |
| 3D rendering | Three.js (WebGL2) | Same version as `physics-game` (0.187) |
| Fold engine | Own pure-TypeScript module, no dependencies | The core of the project; see §3 |
| Physics engine | **None** | Folding is kinematic (GDD §2.1). Dropping Rapier removes ~1.8 MB gzipped |
| UI | Preact 11 + signals over the canvas | Several data-driven screens (figure list, stats, rankings); ~5 kB |
| Local storage | IndexedDB | Attempts, progress, settings |
| Offline / install | Service worker (vite-plugin-pwa) | Installable on Android, iOS, desktop |
| Hosting | Cloudflare Workers static assets | Already set up in `physics-game` (wrangler) |
| Cloud (later) | Cloudflare Worker + D1 | Sync and global rankings; see §7 |
| Store builds (later) | Capacitor (Android, iOS) | Same web build in a native shell; adds haptics on iOS |
| Tests | Vitest 5 for the engine, headless figure checks | Same idea as `check:figures` in `physics-game` |

### 1.1 Why this and not an engine

The deciding fact: **no engine has paper folding.** In Godot, Unity or
Three.js alike, the fold engine is custom geometry code that produces
triangles. What an engine would contribute (physics, animation trees, scene
editor, asset pipeline) is what this game does not use. The scene is one
sheet of paper on a table: a few hundred triangles.

| Option | For | Against | Verdict |
|---|---|---|---|
| **Web PWA + Three.js (+ Capacitor)** | One codebase for phone, tablet and PC with no install; direct reuse of `physics-game` code and tooling; fold engine is plain TS, testable headless and runnable on the server for replay checks; instant deploys; tiny download | iOS Safari limits (storage eviction, no vibration) unless wrapped; store builds need the Capacitor step | **Recommended** |
| Godot 4 | Real native exports; good 3D; procedural meshes are fine (`ArrayMesh`) | Nothing reusable from the existing project; fold engine in GDScript/C# cannot run in a Cloudflare Worker; web export is heavy and weak on iOS; slower iteration for a UI-heavy metagame | Viable second choice if native-only were the goal |
| Unity | Mature mobile pipeline | Heaviest runtime and build for the smallest scene; licence; poor mobile web; nothing reusable | No |
| React Native + Three (expo-gl) | Native shell | WebGL goes through an emulation layer that is slower and harder to debug than a browser's; touch-to-3D latency is worse; RN adds nothing the canvas needs | No |

Performance is not at risk with the web choice. The render load is trivial,
so the budget goes to quality: device pixel ratio up to 2 (3 on desktop),
4× MSAA, soft shadows, PBR paper material. Fold computation runs once per
committed fold, not per frame.

### 1.2 Reused from `physics-game`

| From | Reuse |
|---|---|
| `src/loop.ts` | Frame loop (adapted to render on demand) |
| `src/render/scene.ts`, `camera.ts` | Renderer setup, lights, environment, orbit rig, resize; the sun shadow bias that stops a thin sheet from striping |
| `src/render/sheet.ts` | Double-sided sheet mesh as the starting point for the paper mesh |
| `src/input/gestures.ts` | Pointer Events recogniser (tap / drag on object / drag on empty / pinch / wheel) |
| `src/quality.ts` | Quality presets by `(pointer: coarse)` |
| `src/audio.ts` | Web Audio synthesis pattern |
| `src/figures/pajarita.ts` | Proportions of the standing pajarita, as reference for its final 3D pose |
| Conventions | Data tables `as const satisfies`, tunables in `src/data/`, data files free of Three imports, headless check scripts, `window.__debug` handle in dev builds |
| Deploy | `wrangler.jsonc` static-assets setup |

Not reused: Rapier, the soft-body sheet, fracture, floors, materials.

## 2. Module layout

```
src/
  fold/            Fold engine. Pure TS. No DOM, no Three. Deterministic.
    geometry/      2D vectors, lines, polygon tests, isometries, epsilon rules
    state.ts       PaperState, frames (paper, plane, view)
    actions.ts     FoldAction union and apply(); simple folds with flap choice (§3.3)
    manoeuvre.ts   Authored manoeuvres: geometry, stacking search (§3.6)
    motion.ts      Manoeuvre angle interpolation, keyframes, clash sampling
    invariants.ts  checkInvariants() (§3.4)
    history.ts     Undo/redo over { action, state } entries
    foldFile.ts    FOLD export and import
    sequences.ts   Known action lists (book, diagonal, blintz, cupboard, squash, preliminary base)
    golden/        Golden states as FOLD files, checked by the tests
    match.ts       Compare a state to a step target, modulo symmetry
    references.ts  Snap points and lines for a state
    pose3d.ts      Flat state + fold angles → 3D face transforms
  figures/         Figure definitions (data) and their loader/validator
  game/            Attempt state machine, step guide, clock, hint timers, scoring
  input/           Gestures → fold intents (drag-to-fold, draw crease, manoeuvre)
  render/          Three scene, paper mesh, crease texture, fold animation, overlays
  storage/         IndexedDB repositories, sync outbox
  ui/              Preact screens and HUD
  i18n/es.ts       Every user-visible string
  data/            Tunables: tolerances, hint delays, par budgets, quality
scripts/           Headless checks (figures solvable, strings, etc.)
worker/            Cloud API (later milestone)
```

Dependency rule: `fold/` imports nothing from the rest. `game/` imports
`fold/` and `figures/`. `render/`, `input/` and `ui/` depend on `game/` and
`fold/`, never the reverse. This is what lets the engine run in Vitest, in a
headless check script and in the Worker.

## 3. Fold engine

### 3.1 Model

The paper is always in a **flat-folded state** between actions (3D exists only
in animation and in final poses). The state is compatible with the FOLD file
format used in computational origami, so standard tools can read it.

| Part of `PaperState` | Meaning |
|---|---|
| `vertices` | Points in **paper space**: the unfolded unit square |
| `faces` | Convex polygons over those vertices. Together they tile the square |
| `edges` | Each with an assignment: border, valley, mountain, or flat mark (a crease that has been unfolded) |
| `faceTransform` | Per face, a 2D isometry from paper space to the folded plane. A reflection means the face shows its back |
| `order` | Stacking order: every face id, bottom to top. One total order; only pairs that overlap are meaningful (FOLD `faceOrders` are derived from it) |
| `flipped` | Whether the player is looking at the underside |
| `lastFold` | What `unfold` needs to open the most recent fold exactly; cleared by any other change except `turnOver` |

Three frames: **paper space** (the unit square, front up), the **plane**
(where face transforms put the faces; +z is up) and the **view** (the plane
as the player sees it, mirrored across x = ½ while `flipped`). Actions and
references are in the view frame, so input never needs to know whether the
paper has been turned over.

States are immutable. An action produces a new state.

### 3.2 Actions

| Action | Parameters | Effect |
|---|---|---|
| `fold` | Directed line a → b in the view frame (the paper on its left moves), valley or mountain as the player sees it; layer choice from milestone 4 | Simple fold |
| `crease` | Same as `fold` | Fold then unfold; leaves flat marks (and new reference points) |
| `unfold` | — | Opens the last fold, leaving flat marks |
| `turnOver` | — | Toggles `flipped` |
| `manoeuvre` | Manoeuvre id, authored target state | Replaces the state with the validated target |

`apply(state, action)` is a pure function returning the new state or a typed
refusal (`wouldTear`, `noPaperOnThatSide`, `blockedByLayer`, plus
`invalidLine` for coincident points and `nothingToUnfold`). The same list of
actions always produces the same state on every device.

### 3.3 Simple fold, step by step

1. **Split.** Every face whose folded image crosses the line is cut in two,
   by mapping the line back into that face's paper space. New vertices are
   welded to existing ones within epsilon.
2. **Choose the moving faces.** Start from the grabbed face (or all faces on
   the moving side for "todas") and grow the set until it is closed under:
   - *hinge closure*: a face joined to a moving face by a crease that is not
     on the fold line must move with it;
   - *stacking closure*: for a valley fold, a face lying on top of a moving
     face must move too (underneath, for a mountain fold).

   Every face under the grabbed point seeds a set; the distinct sets are
   sorted from smallest to "all layers", and the action's `flap.choice`
   picks one (0, the smallest, by default). Hinge closure never leaves the
   moving side (an edge between the two sides lies on the line), so in
   practice no fold tears; `wouldTear` stays reserved.
   Faces the line split but whose moving half stays put are joined back
   together, and crossing points no crease uses are dropped, so a flap fold
   leaves no false marks or reference points in the layers it did not move.
3. **Reflect.** Each moving face's transform is composed with the reflection
   across the line.
4. **Reorder.** The moving block's internal order is reversed and it is
   placed above (valley) or below (mountain) the faces it now overlaps.
5. **Assign.** New edges on the line become valley or mountain, taking each
   face's orientation into account.

### 3.4 Invariants (checked in tests and in dev builds after every action)

- Face areas sum to the paper's area.
- Every face transform is an isometry.
- Faces sharing a crease agree on that edge's position in the folded plane
  (the paper is not torn).
- The stacking order has no cycles, and no face passes through a crease
  joining two others (taco–tortilla, taco–taco).
- Faces joined flat along a line count as one sheet crossing it: such a
  sheet cannot lie between the two faces of a crease folded along the same
  line, and two flat joints along one line cannot cross (milestone 4).
- `fold` followed by undo gives back the identical state.
- At every interior vertex of a flat state, the Kawasaki and Maekawa
  conditions hold.

### 3.5 Numerical policy

Coordinates are doubles in the unit square with one global epsilon (1e-9) for
welding and side tests. A snapped fold is computed from the reference
points' exact coordinates, so folds on the solution path carry no accumulated
error. Unsnapped folds are kept as made (GDD §4.5); they can produce very
thin faces, which the engine keeps (they are what the player sees as a
misaligned edge) down to a minimum width below which vertices are welded.

### 3.6 Manoeuvres

First version: **authored, but as little as possible is typed by hand.** A
flat-folded state is fully determined by two things: which creases are
folded and in which sense, and the stacking order. So a manoeuvre is authored
as a *change to crease assignments* (these creases become valley, these
mountain, these go flat), never as coordinates.

How a manoeuvre is made correct:

| Stage | Guarantee |
|---|---|
| Geometry | **Computed.** Face positions follow from the assignments by reflecting across creases along a spanning tree of faces. Every remaining crease closes a loop and must agree; if one does not, the assignment is not flat-foldable and the figure fails to load |
| Local foldability | Kawasaki and Maekawa conditions at every interior vertex |
| Stacking order | **Solved, then checked.** The faces that move are placed among the others, which keep their order; every candidate must pass all invariants, and valley/mountain then follow from the order. Orders that agree on every overlapping pair are one solution. One solution: used. Several: the author picks (`solution` index in the spec, with a test asserting the intended properties so a solver change cannot silently swap it). None: rejected |
| Continuity with the previous state | Same paper, no crease lost, and the faces not involved keep their place and order |
| Animation | Sampled at 20 intermediate poses; any pose where faces pass through each other fails the check and needs an authored keyframe |
| Reality | Each figure's sequence is folded with real paper once and compared with the game's diagrams before it ships |

All but the last run in `npm run check:figures` and in the loader.

As built in milestone 4: creases are named by paper-space segments (every
edge on a segment is affected), the face held still is one the manoeuvre does
not touch (else the largest), and `pose3d` poses faces along a spanning tree
from it. The clash check samples the angle interpolation; it does not depend
on the final stacking, so it cannot choose between stacking solutions.

At runtime a manoeuvre has a **precondition** (the state it starts from, up
to symmetry) and a **trigger** (grab point and direction). It runs only when
both match; otherwise the drag is an ordinary fold.

Later: parametrised manoeuvres computed by the engine (inside and outside
reverse fold first, since they are a simple fold with a different layer
placement; then squash and petal). Authored steps keep working.

### 3.7 Tracking the solution path

The engine applies whatever fold the player makes. Whether it was "right" is
decided afterwards, by comparing states, and never alters the paper.

- **Canonical key.** Each state reduces to a key: its folded creases with
  their sense, plus stacking order, normalised over the 8 symmetries of the
  square and turn-over. Two states with the same key are the same paper.
  Comparison is exact (global epsilon); there is no tolerance band and no
  correction of the player's line.
- **Path graph.** At build time each figure's solution is expanded into the
  set of keys on the path. Steps declared as an unordered group (four blintz
  corners) contribute every partial combination, so any order is on the path.
  Each key maps to how far along the solution it is.
- **After every action** `game/` looks the new key up. Found: the attempt's
  progress becomes that position (which may be further along, or back).
  Not found: the attempt is *off path*; it records the history index of the
  last on-path state.
- **Off path** is a normal engine state. Folding continues, undo works, and
  the attempt is on path again as soon as a state's key is found, by undoing
  or by any other route.
- **"A ojo" steps** accept a range of lines. The loader requires that no
  later step uses a reference created by that fold; the key ignores its
  exact position.
- **As built (milestone 5).** The key's crease part is every crease and
  mark merged into maximal paper-space segments with their sense; its
  stacking part is, for every overlapping pair of faces, which is above,
  faces named by their paper-space outline. Valley and mountain stay
  relative to the paper's front, so colour-in and colour-out are different
  papers, while turning over is not. Consequence: a `turnOver` step never
  changes the key, so it completes by itself; the next fold is accepted
  either as a valley from the back or a mountain from the front (the same
  paper).
- **Manoeuvres on a symmetric route.** The key records which symmetries
  produce it (several when the paper itself is symmetric). When the player's
  paper equals the solution's up to a symmetry, the next manoeuvre's creases
  and grab point are carried over by each of them before it is solved on the
  player's paper, so every equivalent way is accepted.
- **Half a mark.** A mark is a fold and its unfolding. In between, the paper
  is off the path, but the attempt knows that unfolding it gets further
  (`marking`), and the screen asks for that instead of calling it wrong.
- **Step guide** (`game/guide.ts`, Aprender). Every path node keeps one of
  its papers and the steps that can come next, so the guide also works for
  partial groups in another order. From the symmetries it derives how the
  solution's paper lies on the player's table (position, mirror image, other
  side up) and gives: a button to press first (Desdoblar, Dar la vuelta,
  Valle/Monte), grab points, arrows, the crease, and the resulting paper for
  the diagram. It is worked out when the paper comes to rest (about 45 ms for
  the legs on a PC). `render/guide.ts` draws it as an SVG over the canvas:
  the pulse is CSS, so an idle paper still draws no frames.
- **Disclosure** is separate from tracking. `game/` always knows the
  position; the mode and level decide when the UI shows it (GDD §4.5).

### 3.8 Existing libraries

Rabbit Ear (JavaScript, FOLD-based) covers some of this ground, including
layer solving. Recommendation: own engine, because the game needs a narrow,
fully understood, deterministic core with flap selection tied to the grabbed
layer; and borrow the FOLD data conventions.

**Reviewed in milestone 1 (2026-11-12): not a dependency.** Rabbit Ear
0.9.41 (October 2026) is licensed **GPLv3**, which would oblige the whole
game, including the store builds, to be distributed under the GPL; that
alone rules it out. It is also still pre-1.0 and 1.5 MB unpacked. Its layer
solver answers a different question (every valid stacking of a given crease
pattern, by constraint search) from the one the game asks (where the flap
that was grabbed goes, incrementally, in milliseconds). The own engine
stays; FOLD import/export keeps states readable by Rabbit Ear and other tools
for debugging.

## 4. Rendering

### 4.1 Paper mesh

- One `BufferGeometry` rebuilt on each state change (tens to a few hundred
  triangles). Each face is placed by a 3D rigid transform derived from its 2D
  isometry: a reflected face is the same face rotated half a turn, so it
  really shows its back.
- Layers are separated along the normal by the paper's thickness
  (slightly exaggerated). Offsets are compacted per overlap region so a
  16-layer point is thick but a 2-layer area is not: each face sits one
  level above the highest face below it that it overlaps.
- Gaps are closed so layers read as solid paper: every border edge gets a
  cut-edge strip one layer tall, a folded edge between two levels gets a
  half-tube (its outside shows the side of the paper that is really on the
  outside of the fold), and flat neighbours at different levels get a step.
- The layout (state → 3D panels) is pure TypeScript in
  `render/paperLayout.ts` and tested headless; `paperMesh.ts` only
  triangulates it, and `paperPlayer.ts` animates between states. A dev panel
  (dev builds only) steps through the known sequences forwards and back.
- One shader material: front colour or pattern on one side, white on the
  other, a fibre normal map, and a **crease texture** in paper space
  (redrawn on a small canvas when the state changes) that darkens and
  perturbs normals along creases, including unfolded marks.
- Contact shadows between layers: darkening by depth below the top layer,
  plus the scene's shadow map on the table.

### 4.2 Fold animation and live preview

A committed fold is animated from the state *after* it: its `lastFold`
records the moved faces, their transforms before, and the line, so the
renderer turns them about that line from 0 to 180° (a crease plays out and
back; `unfold` and undo play it backwards; a mountain flap going under lifts
the sheet off the table instead of passing through it). Easing is a
critically damped spring, 350 ms. `turnOver` turns the whole sheet about its
vertical centre line while the camera stays.

While dragging, the candidate fold is computed without committing: the split
and the moving set. The moving faces are drawn rotated around the crease by
an angle driven by the finger (0° at the start point, 180° on arrival), with
a slight curl applied in the vertex shader. On release the angle springs to
180° and the action is committed, or to 0° and discarded.

Only the renderer knows about the in-flight angle; the engine state changes
once, at commit.

### 4.3 3D poses and manoeuvre animation

`pose3d` turns a crease pattern plus a fold angle per crease into face
transforms by walking a spanning tree of faces from a root. It serves three
purposes: the final standing pose of a figure (angles authored in the figure
data), manoeuvre animations (angles interpolated between two states, with
authored intermediate keyframes where a straight interpolation would pass
through itself), and the unfold-everything animation on the result screen.

### 4.4 Performance budget

| Metric | Target (mid-range Android phone) |
|---|---|
| Frame rate while folding | 60 fps (120 where the display allows) |
| Touch-to-flap latency | One frame |
| `apply()` for a 200-face state | < 4 ms |
| JS bundle | < 300 kB gzipped |
| First interactive load on 4G | < 2 s |

Rendering is on demand: frames are drawn only during interaction, animation
or camera motion, which keeps the phone cool. Quality presets (pixel ratio,
shadow map size, MSAA) follow the `physics-game` pattern and are user
overridable in Ajustes.

## 5. Game state

Three separate layers, so each can be tested and persisted on its own.

| Layer | Holds | Mechanism |
|---|---|---|
| **Paper history** | List of `{ action, state }` and a cursor | Undo and redo move the cursor; a new action truncates the tail. Persisting only the action list is enough to restore, since replay is deterministic |
| **Attempt** | Figure, mode, step index, clock, per-step stats, hint timers and levels used | Explicit state machine: `ready → folding ⇄ paused → checking → stepDone → … → finished / abandoned` |
| **App** | Current screen, settings, profile, cached progress | Signals store read by the Preact UI |

Rules:

- The clock and hint timers advance from the frame loop's delta, only in
  `folding`, and stop on `visibilitychange`.
- Undo in a figure attempt goes back within the current step freely; undoing
  a completed step is allowed and reopens it (counted as an undo in stats).
- An attempt in progress is saved after every committed action, so closing
  the app resumes at the same fold with the same clock.
- Input produces *intents* (`foldIntent`, `creaseIntent`, `manoeuvreIntent`);
  `game/` turns an intent into an action, applies it, matches it, and updates
  the attempt. The renderer and UI only observe.

### 5.1 Figure definition (data)

| Field | Content |
|---|---|
| `id`, `version` | Version increases whenever steps or par change; results are stored against it |
| `name`, `level`, `paper` | Spanish display name; principiante / intermedio / experto; colour or pattern |
| `steps[]` | Each: kind, the solution action (for a manoeuvre: crease assignment changes, chosen stacking order, trigger), optional unordered-group id, checkpoint flag, "a ojo" range, instruction and Pista 1 text keys, optional hint delay overrides, time budget. Target states and path keys are generated at build time |
| `finalPose` | The 3D display pose, in paper space like the manoeuvres, so it is carried over to a paper folded in another orientation: the angle each folded crease opens to, three points that rest on the table and the direction the figure looks. The figure turns from lying to standing while the creases open and its layers close up; `check:figures` refuses a pose that does not close along every crease and samples it for clashes |
| per step | `grab` (manoeuvres: the paper point dragged) and optional `keyframes` (angles where a straight interpolation clashes) |
| `parMs` | Tiempo objetivo for Contrarreloj |

A headless check (`npm run check:figures`, part of `npm run build`) replays
every figure's solution through the engine and fails if any step is refused,
any invariant breaks, any step does not match its own target, a group done in
reverse order lands elsewhere, a manoeuvre has several stackings and no pick,
or a manoeuvre's animation passes paper through paper. Step diagrams for the step card are
rendered from the target states, not drawn by hand.

An **author mode** in dev builds records a sequence folded in Papel libre and
exports it as a figure file. Figures are authored by folding them. As built:
"Exportar figura" in Papel libre writes a `FigureDef` module (copied and
downloaded) with one step per action and text keys to fill; groups,
checkpoints, manoeuvre grab points and texts are then edited by hand.

## 6. Local storage

IndexedDB, wrapped in small repository modules.

| Store | Key | Content |
|---|---|---|
| `attempts` | uuid | One row per attempt, append-only: figure id and version, mode, start timestamp, clock ms, penalty ms, final ms, completed flag, hints by level, errors, undos, per-step array (ms, errors, hints), input type, app version, action list, `syncedAt` |
| `progress` | figure id | Derived cache: best final time, medal, completions, unlock flags. Rebuildable from `attempts` |
| `inProgress` | figure id + mode | The resumable attempt |
| `profile` | singleton | Local player id (uuid), nickname, created date |
| `settings` | singleton | Sound, vibration, handedness, reduced motion, quality |

Indexes on `attempts`: by figure and final time (personal ranking), by start
time (history and streaks). Statistics are computed from `attempts` on
demand; at the expected volume (thousands of rows) no pre-aggregation is
needed.

On first run the app calls `navigator.storage.persist()`. Ajustes offers
"Exportar mis datos" and "Importar" (a JSON file) as a manual backup until
cloud sync exists. This matters on iOS, where Safari may evict storage of a
site that is not installed to the home screen and has been unused for a week.

## 7. Cloud (later milestone)

Local-first: the game is complete offline; the cloud adds backup and global
rankings.

| Piece | Design |
|---|---|
| Identity | Anonymous: the local player id plus a secret generated on device. Nickname only. Optional account linking later for multi-device |
| API | Cloudflare Worker: `POST /api/attempts` (batch upload), `GET /api/rankings/:figure` (all-time, weekly, sin pistas), `GET /api/me` (restore) |
| Database | D1 (SQLite): `players`, `attempts`, with an index on figure, version, mode, final time |
| Sync | Outbox: completed attempts without `syncedAt` are uploaded in the background when online; uploads are idempotent by attempt id |
| Cheat resistance | The Worker replays the uploaded action list through the same `fold/` engine and checks it solves the figure, and that step times are plausible. Unverifiable attempts are stored but kept off the boards |
| Privacy | No personal data beyond the nickname. A nickname filter and a "borrar mis datos" endpoint |

## 8. Internationalisation

- All visible strings live in `src/i18n/es.ts` as one typed dictionary;
  components reference keys. `<html lang="es">`.
- Numbers, dates and durations use `Intl` with `es-ES` (decimal comma:
  `"1:24,6"`).
- `npm run check:strings` (part of `npm run build`) fails if user-visible
  text is hard-coded anywhere in `src/` outside `src/i18n/` and `src/fold/`.
  A literal "no string with letters" rule would also reject class names and
  dictionary keys, so it looks where text reaches the player: JSX text,
  visible attributes (`title`, `alt`, `placeholder`, `aria-label`, …),
  strings rendered as JSX children, assignments to `textContent` /
  `innerHTML` / `title` and friends, and `alert` / `confirm` / `prompt`.
  A line can opt out with an `i18n-ignore` comment (dev-only overlays).
- The structure allows adding languages later, but only Spanish ships.

## 9. Testing

| Level | What |
|---|---|
| Unit (Vitest) | Geometry primitives; each action; invariants after random valid fold sequences (property tests); undo identity; symmetry matching |
| Figure checks | Every figure's solution replays cleanly (§5.1) |
| Golden states | Known results (blintz, windmill base, bird base) compared to stored FOLD files |
| Manual, real devices | Gesture feel, snapping and loupe, frame rate; one mid-range Android phone and one iPhone at every milestone that touches input or rendering |

## 10. Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Flap selection and layer order are wrong in edge cases | High | Invariant checks after every action; property tests; figures only ship if their check passes; authored manoeuvres bypass the hard cases |
| The pajarita's collapse is awkward to author or animate | Medium | It is the first authored manoeuvre and has its own milestone; fallback is a keyframed animation between the two states |
| Finger precision frustrates players | Medium | Snapping, loupe, folding view; immediate confirmation at Principiante; tested on a real phone from milestone 3 |
| Authoring figures is slow | Medium | Author mode; target states and diagrams generated from the solution |
| iOS storage eviction or missing haptics | Medium | Persist request, export/import, install prompt; Capacitor build for full support |
| Scope of general manoeuvres | High if attempted early | Explicitly deferred; authored first |
