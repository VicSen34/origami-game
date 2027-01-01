/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Dependency rules from architecture §2, checked on the import statements. */

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
}

function imports(file: string): string[] {
  const source = readFileSync(file, 'utf8');
  const specs = [...source.matchAll(/(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|import\s+['"]([^'"]+)['"]/g)];
  return specs.map((m) => m[1] ?? m[2] ?? m[3]);
}

/** Top-level folder under src/ that a relative import lands in, or the package name. */
function target(file: string, spec: string): string {
  if (!spec.startsWith('.')) return `package:${spec}`;
  const resolved = normalize(join(dirname(file), spec));
  return resolved.split(/[\\/]/)[1] ?? '';
}

const owner = (file: string) => file.split(/[\\/]/)[1];

describe('module boundaries', () => {
  const all = files('src').filter((f) => !/\.test\.tsx?$/.test(f));

  it('fold/ imports nothing from outside itself', () => {
    const bad = all
      .filter((f) => owner(f) === 'fold')
      .flatMap((f) => imports(f).map((spec) => ({ f, spec, to: target(f, spec) })))
      .filter(({ to }) => to !== 'fold');
    expect(bad).toEqual([]);
  });

  it('game/ and figures/ never import render/, input/, ui/ or storage/', () => {
    const bad = all
      .filter((f) => ['game', 'figures'].includes(owner(f)))
      .flatMap((f) => imports(f).map((spec) => ({ f, spec, to: target(f, spec) })))
      .filter(({ to }) => ['render', 'input', 'ui', 'storage'].includes(to) || to === 'package:three' || to.startsWith('package:preact'));
    expect(bad).toEqual([]);
  });

  it('data/ holds plain tables, free of Three and the DOM', () => {
    const bad = all
      .filter((f) => owner(f) === 'data')
      .flatMap((f) => imports(f).map((spec) => ({ f, spec, to: target(f, spec) })))
      .filter(({ to }) => to.startsWith('package:'));
    expect(bad).toEqual([]);
  });
});
