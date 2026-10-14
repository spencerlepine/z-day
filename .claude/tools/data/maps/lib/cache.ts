// Build cache, like Docker layers: each step's output is stored under a key hashed from everything
// that step depends on — the source of its code (and everything that code requires), its inputs, and
// the keys of the steps before it. Same key → the stored output is reused; anything changed → that
// step reruns, and only the steps downstream of it see a new key.
//
// Entries live in .cache/<step>/<key>.json. After a run, entries of the steps it ran that it did not
// use are pruned. Delete .cache/ to force a full rebuild.
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { WORLD_SEED } from './config/seed.ts';

const CACHE_DIR = path.resolve(import.meta.dirname, '../.cache');

// Hash of any mix of strings and JSON-able values.
function hash(...parts: unknown[]): string {
  const h = crypto.createHash('sha1');
  for (const p of parts) h.update(typeof p === 'string' ? p : JSON.stringify(p)).update('\0');
  return h.digest('hex').slice(0, 16);
}

// Hash of a module's source plus every local module it imports, transitively — editing any file under
// it changes the hash. node_modules is left out (pinned by package-lock). Takes a file URL:
// `codeHash(import.meta.resolve('./area.ts'))`.
const IMPORT_RE = /^(?:import|export)\b[^;]*?\sfrom\s+'(\.[^']+)'/gm;
const codeHashes = new Map<string, string>();
function codeHash(url: string): string {
  if (!codeHashes.has(url)) {
    const files = new Set<string>();
    const walk = (file: string) => {
      if (files.has(file)) return;
      files.add(file);
      const source = fs.readFileSync(file, 'utf-8');
      for (const [, spec] of source.matchAll(IMPORT_RE)) walk(path.resolve(path.dirname(file), spec));
    };
    walk(fileURLToPath(url));
    codeHashes.set(url, hash(...[...files].sort().flatMap((f) => [f, fs.readFileSync(f, 'utf-8')])));
  }
  return codeHashes.get(url)!;
}

// Hash of every file under `dir` by path, size and mtime — for art, where reading every byte is slow.
function filesHash(dir: string): string {
  const parts: string[] = [];
  for (const entry of fs.readdirSync(dir, { recursive: true, encoding: 'utf-8' }).sort()) {
    const stat = fs.statSync(path.join(dir, entry));
    if (stat.isFile()) parts.push(`${entry}:${stat.size}:${stat.mtimeMs}`);
  }
  return hash(...parts);
}

// Hash of the contents of the given files — for art and keys a step reads, where size and mtime would
// also change when a tool rewrites identical bytes.
function contentHash(files: string[]): string {
  return hash(...files.flatMap((f) => [f, crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex')]));
}

export interface Cache {
  step: <T>(name: string, stepKey: string, run: () => T) => T;
  prune: () => void;
  report: () => string[];
}

function createCache(): Cache {
  const used = new Map(); // step → keys used this run
  const stats = new Map(); // step → { hit, miss }

  // The stored output of `step` under `key`, or `run()`'s output, stored. Every key is salted with
  // WORLD_SEED, so a step that rolls dice never reuses another seed's output.
  function step<T>(name: string, stepKey: string, run: () => T): T {
    const key = hash(WORLD_SEED, stepKey);
    const file = path.join(CACHE_DIR, name, `${key}.json`);
    if (!used.has(name)) used.set(name, new Set());
    used.get(name).add(`${key}.json`);
    const s = stats.get(name) ?? { hit: 0, miss: 0 };
    stats.set(name, s);
    if (fs.existsSync(file)) {
      s.hit++;
      return JSON.parse(fs.readFileSync(file, 'utf-8'));
    }
    s.miss++;
    const value = run();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(value));
    return value;
  }

  // Drops the entries of every step run this time that this run did not use.
  function prune() {
    for (const [name, keys] of used) {
      const dir = path.join(CACHE_DIR, name);
      for (const f of fs.readdirSync(dir)) if (!keys.has(f)) fs.rmSync(path.join(dir, f));
    }
  }

  // One line per step, e.g. `area      CACHED 9/10`.
  function report() {
    return [...stats].map(([name, { hit, miss }]) => {
      const total = hit + miss;
      const state = miss === 0 ? 'CACHED' : hit === 0 ? 'BUILT ' : 'PARTIAL';
      return `  ${name.padEnd(14)} ${state} ${hit}/${total} cached`;
    });
  }

  return { step, prune, report };
}

export { hash, codeHash, filesHash, contentHash, createCache };
