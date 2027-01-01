/// <reference types="node" />
/**
 * `npm run fold -- [sequence]`: folds one of the known sequences (default:
 * blintz) through the engine from its action list, checks every invariant
 * after every action, and prints the result as a FOLD file on stdout.
 *
 *   npm run fold -- blintz > blintz.fold
 */
import { apply, checkInvariants, squareState, toFOLD, type FoldAction } from '../src/fold';
import { SEQUENCES, type SequenceId } from '../src/fold/sequences';

const id = (process.argv[2] ?? 'blintz') as SequenceId;
const actions: readonly FoldAction[] | undefined = SEQUENCES[id];
if (!actions) {
  console.error(`Unknown sequence "${id}". Known: ${Object.keys(SEQUENCES).join(', ')}`);
  process.exit(1);
}

let state = squareState();
actions.forEach((action, i) => {
  const r = apply(state, action);
  if (!r.ok) {
    console.error(`Action ${i + 1} (${action.kind}) refused: ${r.refusal.reason}`);
    process.exit(1);
  }
  const errors = checkInvariants(r.state);
  if (errors.length > 0) {
    console.error(`Invalid state after action ${i + 1}:\n  ${errors.join('\n  ')}`);
    process.exit(1);
  }
  state = r.state;
});

const fold = toFOLD(state);

// Structural FOLD checks, beyond the engine's own invariants.
const nv = fold.vertices_coords.length;
const problems = [
  fold.edges_vertices.length !== fold.edges_assignment.length && 'edges_vertices and edges_assignment differ in length',
  fold.edges_vertices.flat().some((v) => v < 0 || v >= nv) && 'an edge refers to a missing vertex',
  fold.faces_vertices.flat().some((v) => v < 0 || v >= nv) && 'a face refers to a missing vertex',
  fold.file_frames[0].vertices_coords.length !== nv && 'folded form has a different vertex count',
  fold.edges_assignment.some((a) => !['B', 'V', 'M', 'F'].includes(a)) && 'unknown edge assignment',
].filter(Boolean);
if (problems.length > 0) {
  console.error(`Invalid FOLD output:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}

console.error(
  `${id}: ${actions.length} actions → ${fold.faces_vertices.length} faces, ${fold.edges_vertices.length} edges, ` +
    `${fold.file_frames[0].faceOrders.length} face orders; all invariants hold.`,
);
console.log(JSON.stringify(fold, null, 2));
