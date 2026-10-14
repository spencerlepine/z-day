/**
 * Preloaded into the generator processes (`node --import ./cache/track.mjs <script>`). Records every file read,
 * directory listed, module loaded and file written, then appends them as one JSON line to $MAPGEN_TRACK_OUT on
 * exit. Nothing here knows what the generator reads — see run-cached.mjs.
 */
import fs from 'node:fs';
import { registerHooks, syncBuiltinESMExports } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = process.env.MAPGEN_TRACK_OUT;
if (out) {
  const reads = new Set();
  const lists = new Map();
  const writes = new Set();
  const orig = { ...fs, promises: { ...fs.promises } };

  const asPath = (p) => (typeof p === 'number' ? null : resolve(p instanceof URL ? fileURLToPath(p) : String(p)));
  const read = (p) => { const f = asPath(p); if (f) reads.add(f); };
  const wrote = (p) => { const f = asPath(p); if (f) writes.add(f); };
  const listed = (p, opts, names) => {
    const dir = asPath(p);
    const recursive = Boolean(opts && opts.recursive);
    lists.set(`${recursive ? 'r' : 'f'}:${dir}`, { dir, recursive, names });
  };
  const nameOf = (dir, e) => (typeof e === 'string' ? e : join(e.parentPath ?? e.path ?? dir, e.name).slice(dir.length + 1));
  const listing = (p, opts, res) => listed(p, opts, res.map((e) => nameOf(asPath(p), e)).sort());

  const patch = (target, name, before, after) => {
    const fn = target[name];
    if (typeof fn !== 'function') return;
    target[name] = function (...args) {
      before?.(...args);
      const res = fn.apply(this, args);
      if (after) {
        if (res && typeof res.then === 'function') return res.then((v) => (after(args, v), v));
        after(args, res);
      }
      return res;
    };
  };

  for (const name of ['readFileSync', 'existsSync', 'statSync', 'lstatSync']) patch(fs, name, read);
  for (const name of ['writeFileSync', 'appendFileSync', 'copyFileSync']) patch(fs, name, null, (a) => wrote(name === 'copyFileSync' ? a[1] : a[0]));
  patch(fs, 'readdirSync', null, (a, res) => listing(a[0], a[1], res));
  patch(fs.promises, 'readFile', read);
  patch(fs.promises, 'writeFile', null, (a) => wrote(a[0]));
  patch(fs.promises, 'readdir', null, (a, res) => listing(a[0], a[1], res));
  syncBuiltinESMExports();

  const modules = new Set();
  registerHooks({
    load(url, context, nextLoad) {
      if (url.startsWith('file:')) modules.add(fileURLToPath(url));
      return nextLoad(url, context);
    },
  });

  process.on('exit', () => {
    // A module's package.json decides how it is loaded, so every one above a loaded module is an input too.
    for (const m of modules) {
      for (let d = dirname(m); ; d = dirname(d)) {
        const pkg = join(d, 'package.json');
        if (orig.existsSync(pkg)) reads.add(pkg);
        if (dirname(d) === d) break;
      }
      reads.add(m);
    }
    orig.appendFileSync(out, JSON.stringify({ reads: [...reads], lists: [...lists.values()], writes: [...writes] }) + '\n');
  });
}
