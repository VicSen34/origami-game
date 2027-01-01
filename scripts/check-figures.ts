/// <reference types="node" />
/** `npm run check:figures`: every figure's solution replays cleanly (see figures-check.ts). */
import { DEV_FIGURES, FIGURES } from '../src/figures';
import { checkFigure } from './figures-check';

let failed = 0;
for (const def of [...FIGURES, ...DEV_FIGURES]) {
  const t0 = performance.now();
  const problems = checkFigure(def);
  const ms = Math.round(performance.now() - t0);
  if (problems.length === 0) {
    console.log(`✓ ${def.id} v${def.version}: ${def.steps.length} steps (${ms} ms)`);
  } else {
    failed++;
    console.error(`✗ ${def.id} v${def.version}:`);
    for (const p of problems) console.error(`    ${p}`);
  }
}
if (failed > 0) process.exit(1);
