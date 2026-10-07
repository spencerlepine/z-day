import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';

/** Shared by the source guards (`timing.test.ts`, `rng.test.ts`): walking `src/` and reading it without comments. */

export const SRC = join(__dirname, '..');

/** Every `.ts` file under `dir`, tests excluded. */
export function sourceFiles(dir: string = SRC): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name !== '__tests__') out.push(...sourceFiles(path));
    } else if (name.endsWith('.ts') && !name.endsWith('.d.ts')) {
      out.push(path);
    }
  }
  return out;
}

/** Drops block and line comments, so docblocks may name the APIs freely. */
export function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
}

/** `file → match → count` of every `pattern` match (group 1) in `src/`, with `/` paths relative to it. */
export function scanSource(pattern: RegExp): Map<string, Map<string, number>> {
  const found = new Map<string, Map<string, number>>();
  for (const path of sourceFiles()) {
    const file = relative(SRC, path).split(/[\\/]/).join('/');
    for (const match of stripComments(readFileSync(path, 'utf8')).matchAll(pattern)) {
      const calls = found.get(file) ?? new Map<string, number>();
      calls.set(match[1], (calls.get(match[1]) ?? 0) + 1);
      found.set(file, calls);
    }
  }
  return found;
}
