/// <reference types="node" />
/**
 * `npm run check:strings`: fails if user-visible text is written directly in
 * source instead of in src/i18n/es.ts. See strings-check.ts for the rules.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { findHardcodedStrings, type StringViolation } from './strings-check';

const ROOT = 'src';
/** The dictionary itself, and the fold engine, which never shows anything. */
const SKIP = new Set(['src/i18n', 'src/fold']);
const SOURCE = /\.(ts|tsx)$/;
const TEST = /\.test\.(ts|tsx)$/;

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (SKIP.has(path)) continue;
    if (statSync(path).isDirectory()) out.push(...sources(path));
    else if (SOURCE.test(name) && !TEST.test(name) && !name.endsWith('.d.ts')) out.push(path);
  }
  return out;
}

const files = sources(ROOT);
const violations: StringViolation[] = files.flatMap((file) => findHardcodedStrings(readFileSync(file, 'utf8'), file));

if (violations.length > 0) {
  console.error(`check:strings: ${violations.length} hard-coded user-visible string(s); move them to src/i18n/es.ts:`);
  for (const v of violations) console.error(`  ${relative('.', v.file)}:${v.line}  ${v.rule}: ${JSON.stringify(v.text)}`);
  process.exit(1);
}
console.log(`check:strings: ${files.length} files, no hard-coded user-visible strings.`);
