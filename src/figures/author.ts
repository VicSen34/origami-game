import type { FoldAction } from '../fold';

/**
 * Author mode (dev builds, architecture §5.1): a sequence folded in Papel
 * libre becomes a figure file. Steps get ids and text keys to fill in;
 * manoeuvres keep their spec and need a grab point. The author then groups
 * independent steps, marks checkpoints and writes the texts in es.ts.
 */
export function figureSource(id: string, actions: readonly FoldAction[]): string {
  const constName = id.toUpperCase().replace(/[^A-Z0-9]/g, '_');
  const steps = actions.map((action, i) => {
    const step = `paso${i + 1}`;
    const lines = [
      `    {`,
      `      id: '${step}',`,
      `      action: ${JSON.stringify(action)},`,
      `      text: 'figures.${id}.${step}',`,
      `      hint: 'figures.${id}.${step}Hint',`,
    ];
    if (action.kind === 'manoeuvre') lines.push(`      grab: { x: 0, y: 0 }, // TODO: the paper point the player drags`);
    lines.push(`    },`);
    return lines.join('\n');
  });
  return [
    `import type { FigureDef } from './types';`,
    ``,
    `/** Exported from Papel libre (author mode). TODO: name, level, groups, checkpoints, texts. */`,
    `export const ${constName}: FigureDef = {`,
    `  id: '${id}',`,
    `  version: 1,`,
    `  name: 'figures.${id}.name',`,
    `  level: 'principiante',`,
    `  paper: { front: 0xc8423a },`,
    `  steps: [`,
    ...steps,
    `  ],`,
    `};`,
    ``,
  ].join('\n');
}
