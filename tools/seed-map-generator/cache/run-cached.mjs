/**
 * Runs the map generator + minimap under cache/track.mjs and skips the whole step when none of the files it read,
 * directories it listed, or files it wrote have changed since the last successful run. Inputs are discovered by
 * the tracker at runtime, so this file never lists any. See "Caching" in ../README.md.
 *
 * Usage: node cache/run-cached.mjs [--force]      (or MAPGEN_NO_CACHE=1)
 */
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const toolDir = resolve(here, '..');
const repoRoot = resolve(toolDir, '../..');
const cacheDir = join(toolDir, '.cache');
const manifestPath = join(cacheDir, 'manifest.json');
const trackPath = join(here, 'track.mjs');
const scripts = ['generate-maps.mjs', 'gen-minimap.mjs'];
const commands = scripts.map((s) => `node --import ./cache/track.mjs ${s}`);
const force = process.argv.includes('--force') || process.env.MAPGEN_NO_CACHE === '1';

const rel = (p) => relative(repoRoot, p);
const abs = (p) => resolve(repoRoot, p);
const sha = (data) => createHash('sha256').update(data).digest('hex');
const fileHash = (p) => (existsSync(p) ? sha(readFileSync(p)) : 'absent');
const listHash = (dir, recursive) => {
  if (!existsSync(dir)) return 'absent';
  const names = readdirSync(dir, { recursive }).map((e) => String(e)).sort();
  return sha(JSON.stringify(names));
};
const toolHash = () => sha([trackPath, fileURLToPath(import.meta.url)].map((f) => readFileSync(f)).join('\0'));

/** First reason the manifest no longer matches the disk, or null when everything does. */
function staleReason(m) {
  if (m.node !== process.version) return `node version ${m.node} -> ${process.version}`;
  if (JSON.stringify(m.commands) !== JSON.stringify(commands)) return 'command changed';
  if (m.tool !== toolHash()) return 'cache tooling changed';
  for (const [f, h] of Object.entries(m.inputs.files)) if (fileHash(abs(f)) !== h) return `input changed: ${f}`;
  for (const [k, h] of Object.entries(m.inputs.lists)) {
    const [mode, d] = [k[0], k.slice(2)];
    if (listHash(abs(d), mode === 'r') !== h) return `input directory listing changed: ${d}`;
  }
  for (const [f, h] of Object.entries(m.outputs.files)) {
    if (!existsSync(abs(f))) return `output missing: ${f}`;
    if (fileHash(abs(f)) !== h) return `output modified: ${f}`;
  }
  for (const [d, h] of Object.entries(m.outputs.lists)) if (listHash(abs(d), false) !== h) return `output directory listing changed: ${d}`;
  return null;
}

function run() {
  const trackOut = join(cacheDir, 'track.ndjson');
  mkdirSync(cacheDir, { recursive: true });
  rmSync(trackOut, { force: true });
  const startedAt = Date.now();
  for (const s of scripts) {
    const r = spawnSync(process.execPath, ['--import', trackPath, s], {
      cwd: toolDir,
      stdio: 'inherit',
      env: { ...process.env, MAPGEN_TRACK_OUT: trackOut },
    });
    if (r.status !== 0) {
      rmSync(trackOut, { force: true });
      process.exit(r.status ?? 1);
    }
  }
  const records = readFileSync(trackOut, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  rmSync(trackOut, { force: true });

  const writes = new Set(records.flatMap((r) => r.writes));
  const outDirs = new Set([...writes].map((w) => dirname(w)));
  const inputs = { files: {}, lists: {} };
  const outputs = { files: {}, lists: {} };
  // Anything the run wrote is an output, even if a later stage read it back (maps -> minimap).
  for (const f of records.flatMap((r) => r.reads)) if (!writes.has(f) && !outDirs.has(dirname(f))) inputs.files[rel(f)] = fileHash(f);
  for (const l of records.flatMap((r) => r.lists)) {
    if (outDirs.has(l.dir)) continue;
    inputs.lists[`${l.recursive ? 'r' : 'f'}:${rel(l.dir)}`] = listHash(l.dir, l.recursive);
  }
  for (const f of writes) outputs.files[rel(f)] = fileHash(f);
  for (const d of outDirs) outputs.lists[rel(d)] = listHash(d, false);

  // An input edited mid-run may or may not have been seen by the generator, so its hash can't vouch for the outputs.
  const edited = Object.keys(inputs.files).find((f) => existsSync(abs(f)) && statSync(abs(f)).mtimeMs > startedAt);
  if (edited) {
    console.log(`[mapgen-cache] ${edited} changed during the run, manifest not written`);
    return;
  }

  const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
  const manifest = {
    node: process.version,
    commands,
    tool: toolHash(),
    inputs: { files: sorted(inputs.files), lists: sorted(inputs.lists) },
    outputs: { files: sorted(outputs.files), lists: sorted(outputs.lists) },
  };
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
  console.log(`[mapgen-cache] manifest written (${Object.keys(manifest.inputs.files).length} input files, ${Object.keys(manifest.inputs.lists).length} listings, ${Object.keys(manifest.outputs.files).length} outputs)`);
}

if (force) {
  console.log('[mapgen-cache] cache bypassed, regenerating');
} else if (existsSync(manifestPath)) {
  let m;
  try { m = JSON.parse(readFileSync(manifestPath, 'utf8')); } catch { m = null; }
  const reason = m ? staleReason(m) : 'manifest unreadable';
  if (!reason) {
    const n = Object.keys(m.inputs.files).length + Object.keys(m.inputs.lists).length;
    console.log(`[mapgen-cache] maps up to date, skipped (${n} inputs checked)`);
    process.exit(0);
  }
  console.log(`[mapgen-cache] regenerating: ${reason}`);
} else {
  console.log('[mapgen-cache] regenerating: no manifest');
}
rmSync(manifestPath, { force: true });
run();
