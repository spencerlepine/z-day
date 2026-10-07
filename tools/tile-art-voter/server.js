const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { TOOLS, DEFAULT_TOOL } = require('./tools');

const PORT = process.env.PORT || 3456;
const DATA_DIR = path.join(__dirname, 'data');
const toolsByKey = new Map(TOOLS.map((t) => [t.key, t]));

const readJson = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback);
const writeJson = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 2));
  fs.renameSync(file + '.tmp', file);
};
const viewedFile = (tool) => path.join(DATA_DIR, tool.key, 'viewed.json');
const deleteFile = (tool) => path.join(DATA_DIR, tool.key, 'to-delete.json');

// Per-file hashes are cached on mtime + size so re-scanning every batch stays cheap.
const fileHashes = new Map();
function hashFile(abs) {
  const { mtimeMs, size } = fs.statSync(abs);
  const cached = fileHashes.get(abs);
  if (cached && cached.mtimeMs === mtimeMs && cached.size === size) return cached.hash;
  const hash = crypto.createHash('sha1').update(fs.readFileSync(abs)).digest('hex');
  fileHashes.set(abs, { mtimeMs, size, hash });
  return hash;
}
function hashItem(tool, item) {
  const rels = [...new Set([...item.images.map((i) => i.file), ...item.hashFiles])].sort();
  const h = crypto.createHash('sha1');
  for (const rel of rels) h.update(`${rel}:${hashFile(path.join(tool.abs, rel))}\n`);
  return h.digest('hex');
}

// viewed.json: master list per tool, tracks `viewed` + `spriteHash`. New items are appended; items whose
// shown images (or source sheet) changed are reset to unviewed and dropped from to-delete.json.
function syncItems(tool) {
  const items = readJson(viewedFile(tool), []);
  const byId = new Map(items.map((i) => [i.itemId, i]));
  const changed = new Set();
  for (const scanned of tool.scan()) {
    const spriteHash = hashItem(tool, scanned);
    const item = byId.get(scanned.itemId);
    if (!item) {
      items.push({ itemId: scanned.itemId, itemTitle: scanned.itemId, artGeneratorFilePath: scanned.artGeneratorFilePath, images: scanned.images, viewed: false, spriteHash });
      continue;
    }
    item.images = scanned.images;
    if (item.spriteHash !== spriteHash) {
      item.spriteHash = spriteHash;
      item.viewed = false;
      changed.add(item.itemId);
    }
  }
  writeJson(viewedFile(tool), items);
  if (changed.size) {
    writeJson(deleteFile(tool), readJson(deleteFile(tool), []).filter((e) => !changed.has(e.itemId)));
    console.log(`[${tool.key}] reset ${changed.size} changed item(s): ${[...changed].join(', ')}`);
  }
  return items;
}

const stats = (tool, items) => ({
  total: items.length,
  viewed: items.filter((i) => i.viewed).length,
  disapproved: readJson(deleteFile(tool), []).length,
});

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
for (const tool of TOOLS) app.use(`/sprites/${tool.key}`, express.static(tool.abs));

function withTool(handler) {
  return (req, res) => {
    const tool = toolsByKey.get(req.query.tool || req.body?.tool);
    if (!tool) return res.status(400).json({ error: 'unknown tool' });
    handler(tool, req, res);
  };
}

app.get('/api/tools', (req, res) => {
  res.json({ defaultTool: DEFAULT_TOOL, tools: TOOLS.map((tool) => ({ key: tool.key, dir: tool.dir, ...stats(tool, syncItems(tool)) })) });
});

app.get(
  '/api/next',
  withTool((tool, req, res) => {
    const count = Math.min(Number(req.query.count) || 1, 50);
    const items = syncItems(tool);
    res.json({ items: items.filter((i) => !i.viewed).slice(0, count), ...stats(tool, items) });
  }),
);

app.post(
  '/api/vote',
  withTool((tool, req, res) => {
    const { votes } = req.body;
    if (!Array.isArray(votes) || votes.some((v) => !['approve', 'disapprove'].includes(v.vote))) {
      return res.status(400).json({ error: 'bad votes' });
    }
    const items = readJson(viewedFile(tool), []);
    let toDelete = readJson(deleteFile(tool), []);
    for (const { itemId, vote } of votes) {
      const item = items.find((i) => i.itemId === itemId);
      if (!item) continue;
      item.viewed = true;
      toDelete = toDelete.filter((e) => e.itemId !== itemId);
      if (vote === 'disapprove') {
        toDelete.push({ itemTitle: item.itemTitle, itemId: item.itemId, artGeneratorFilePath: item.artGeneratorFilePath });
      }
    }
    writeJson(viewedFile(tool), items);
    writeJson(deleteFile(tool), toDelete);
    res.json(stats(tool, items));
  }),
);

// Undo: un-view an item and drop it from the delete list.
app.post(
  '/api/undo',
  withTool((tool, req, res) => {
    const items = readJson(viewedFile(tool), []);
    const item = items.find((i) => i.itemId === req.body.itemId);
    if (!item) return res.status(404).json({ error: 'unknown item' });
    item.viewed = false;
    writeJson(viewedFile(tool), items);
    writeJson(deleteFile(tool), readJson(deleteFile(tool), []).filter((e) => e.itemId !== item.itemId));
    res.json({ item, ...stats(tool, items) });
  }),
);

for (const tool of TOOLS) {
  syncItems(tool);
  if (!fs.existsSync(deleteFile(tool))) writeJson(deleteFile(tool), []);
}
app.listen(PORT, () => console.log(`http://localhost:${PORT}`));
