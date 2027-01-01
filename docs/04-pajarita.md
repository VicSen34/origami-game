# Pajarita — step list

Companion to [03-roadmap.md](03-roadmap.md), milestone 5. Authored in
[src/figures/pajarita.ts](../src/figures/pajarita.ts); passes
`check:figures`. Coordinates: (0,0) bottom-left corner of the paper, (1,1)
top-right; the paper starts colour up.

Route: **double blintz**, as the owner folds it (2026-11-14): blintz, turn
over, blintz again, fold in half along the diagonal of the square with the
pockets outside, pull out the head, then the tail, then stretch out each leg.

| # | Step id | Kind | Group | Instruction (Spanish) |
|---|---|---|---|---|
| 1–2 | diagonal1, diagonal2 | marcar | diagonales | Marca las dos diagonales: dobla cada esquina sobre la opuesta y desdobla. |
| 3–6 | esquina1–4 | pliegue | blintz1 | Lleva las cuatro esquinas al centro. |
| 7 | vuelta | dar la vuelta | — | Never on screen: turning over does not change the paper, so it completes with the blintz. The next text says it. |
| 8–11 | esquina5–8 | pliegue | blintz2 | Por el otro lado del papel, lleva también las cuatro esquinas al centro. |
| 12 | mitad | pliegue (monte) | — | Dobla el cuadrado por la mitad hacia atrás, por su diagonal (pliegue en monte). |
| 13 | cabeza | maniobra | — | Saca la cabeza: tira de una punta escondida hacia cualquiera de los dos lados. |
| 14 | cola | maniobra | — | Saca la cola por el otro lado. |
| 15–16 | pata1, pata2 | maniobra | patas | Estira y saca las dos patas. |
| — | final pose | 3D | — | Opens and stands by itself (see below). |

Step 12 can also be done by turning the paper over and folding a valley: it is
the same paper, and the game accepts both. After it the paper is symmetric, so
the head can come out on either side of the folded edge; the tail then goes to
the other.

## How the points were found

Each point is a corner of the paper, hidden at the centre after the double
blintz. Pulling it out, computed and checked by the engine: its little corner
square (¼ of the side) unfolds its two sides, and folds along its own diagonal
(why **both** diagonals are marked at the start, not one). The half fold
already folds two of those corner squares along their diagonals: those two
are the head and the tail. The other two are the legs.

Where each point ends up depends on the two creases of the first blintz next
to it:

| Point | Blintz creases beside it | Lands at |
|---|---|---|
| Head | both stay folded | (0, −2) |
| Each leg | the one on the tail's side stays folded | (2, 0) |
| Tail | both open | (0, 2) |

Units of ¼ of the side from the centre of the paper. This is the outline of
the EMOZ side view: beak and tail opposite each other, the legs between.

The straight animations of the tail and the legs pass paper through paper (the
check catches it); authored keyframes move their creases one after another,
which is clean, with the legs in either order.

## Corrected on 2026-12-29 (version 2)

Version 1 did not look like a pajarita, and this document blamed creases the
model lacked. **None were missing.** The mistakes were:

1. The tail kept its two blintz creases folded, so it landed on the legs.
2. The half fold was a valley. With the pockets inside, the correct tail has
   no possible stacking.
3. The display pose had the back level, as a roof ridge. It is upright.
4. The pose was written in screen coordinates: on a paper folded in another
   orientation it opened wrongly (4 of 8) or threw an error (2 of 8).
5. When played by hand the pose was never seen: it was queued before the last
   gesture's own animation, which then laid the paper flat again.

## Final pose

It rests on the tips of both legs and the foot of the tail, whose tip points
slightly up. The back (top of the head – centre – foot of the tail) is upright,
the beak looks forward, the head is a cone open downwards.

The angles are the ones at which the paper closes with every face flat. Then
one number decides the rest, the opening of the back. Solved numerically
(180° = folded flat):

| Back and tail | Head's upper edge | Body, tail's side; leg fronts; inside of the head | Body, head's side; leg blintz creases |
|---|---|---|---|
| 140 | 92.7 | 151.2 | 116.4 |
| **150 (used)** | **111.8** | **158.6** | **130.9** |
| 160 | 133.1 | 165.8 | 146.6 |

`check:figures` refuses a pose that does not close. The check poses the paper
from every face in turn: from a single one, a wrong angle can go unseen.

## The owner's order (2026-11-15, with photos and videos in `pajarita/`)

1. Mark both diagonals; blintz; turn over; blintz again.
2. **From the double blintz, open the head and the tail** (two opposite
   pockets pulled out) — before any fold in half.
3. Fold in half along the diagonal.
4. **Each leg**: open the head, stretch the leg out, and fold it in half
   along its length.
5. Shape: the body as a tent, the head opened into a beak, the tail opened.

The authored figure differs at 2–4: it folds in half first and pulls all four
points out flat. With the paper not yet folded in half, a pulled-out head or
tail does not lie flat, and the engine only has flat states between steps. The
finished bird is the same.

## Reference for the final shape: the EMOZ sculpture (photos 20261116_*)

A large metal pajarita outside the Escuela Museo Origami Zaragoza, seen from
six sides. Every facet is flat, so it reads as a clean 3D reference:

- Side view (185244): the body is a rhombus standing on a corner; the head
  is a large triangle above it, its tip pointing forward and up; the tail is
  a long flat triangle running back along the ground; the front leg goes down
  to the front foot; under the body, an open V between leg and tail.
- Front and back views (185309, 185314): the body is a tent, the two halves
  joined along the top and splayed at the bottom, a leg at the foot of each
  half, the tail's point in the middle at the back.
- Three-quarter views (185254, 185258, 185302): the head is two layers
  meeting along its top edge and opening downwards (the beak's cone), and the
  ridge of the tent runs from the head back down to the tail.

These fix the display pose (proportions and directions).

## Still open

1. **Real paper**: the sequence must be folded once with real paper and
   compared before it ships (roadmap, milestone 5).
2. **Colour**: started colour up, the bird has a coloured body and a white
   head; started white up, the other way round. Kept colour up.
