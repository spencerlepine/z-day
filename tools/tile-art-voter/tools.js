const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '../..');

// Each tool: `dir` (repo-relative, served at /sprites/<key>/) and `scan()` returning
// [{ itemId, artGeneratorFilePath, images: [{ file, scale }], hashFiles }]. File paths are relative to `dir`.
// `images` are what the voter shows; the item's hash covers images + hashFiles.
const ls = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []);
const files = (dir, re) => ls(dir).filter((d) => d.isFile() && re.test(d.name)).map((d) => d.name).sort();
const dirs = (dir) => ls(dir).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const has = (dir, file) => fs.existsSync(path.join(dir, file));

function tool(key, dir, scan) {
  const abs = path.join(REPO, dir);
  return { key, dir, abs, scan: () => scan(abs).map((item) => ({ hashFiles: [], ...item })) };
}

const TOOLS = [
  tool('object-tile-generator', 'tools/object-tile-generator/output', (abs) =>
    dirs(abs)
      .filter((id) => has(abs, `${id}/${id}.png`))
      .map((id) => ({
        itemId: id,
        artGeneratorFilePath: `tools/object-tile-generator/output/${id}`,
        images: [{ file: `${id}/${id}.png`, scale: 4 }, ...(has(abs, `${id}/preview.png`) ? [{ file: `${id}/preview.png`, scale: 1 }] : [])],
      })),
  ),

  // Animated previews when present; vehicle hulls only have static game/ PNGs.
  tool('character-sprite-generator', 'tools/character-sprite-generator/output', (abs) =>
    dirs(abs)
      .map((id) => {
        const sub = (d, re) => files(path.join(abs, id, d), re).map((f) => `${id}/${d ? d + '/' : ''}${f}`);
        const gifs = sub('preview', /\.gif$/);
        const images = gifs.length
          ? gifs.map((file) => ({ file, scale: 1 }))
          : [...sub('game', /\.png$/), ...sub('preview', /\.png$/), ...sub('', /\.png$/)].map((file) => ({ file, scale: 3 }));
        return {
          itemId: id,
          artGeneratorFilePath: `tools/character-sprite-generator/output/${id}`,
          images,
          hashFiles: [...sub('', /\.png$/), ...sub('game', /\.png$/)],
        };
      })
      .filter((item) => item.images.length),
  ),

  // Ships straight to src/assets; the path tool writes its sheets into the same folder.
  tool('ground-tile-generator', 'src/assets/sprites/tiles/ground', (abs) =>
    files(abs, /^16x16-.+\.png$/)
      .map((f) => f.slice(6, -4))
      .filter((name) => !/-frames$/.test(name) && !/-(path|road)$/.test(name))
      .map((name) => ({
        itemId: name,
        artGeneratorFilePath: `src/assets/sprites/tiles/ground/16x16-${name}.png`,
        images: [`16x16-${name}.png`, `16x16-${name}-frames.png`].filter((f) => has(abs, f)).map((file) => ({ file, scale: 4 })),
      })),
  ),

  tool('interior-wall-generator', 'tools/interior-wall-generator/output', (abs) =>
    files(abs, /^16x16-indoor-rooms-.+\.png$/).map((sheet) => {
      const m = sheet.slice('16x16-indoor-rooms-'.length, -4);
      const mockup = `mockups/${m}-rooms-3x.png`;
      return {
        itemId: m,
        artGeneratorFilePath: `tools/interior-wall-generator/output/${sheet}`,
        // Rooms mockup is a huge sheet; crop to the first three rooms (through hall-corridor).
        images: [has(abs, mockup) ? { file: mockup, scale: 1, crop: { w: 880, h: 1170 } } : { file: sheet, scale: 2 }],
        hashFiles: [sheet],
      };
    }),
  ),

  // 16x16-ledges.png is the grass-dirt material; water ledges have an animated patch.
  tool('ledge-tile-generator', 'tools/ledge-tile-generator/output', (abs) =>
    files(abs, /^16x16-.+\.png$/).map((sheet) => {
      const id = sheet.slice(6, -4);
      const mockup = id === 'water-ledges' ? 'water-patch-anim-3x.gif' : `materials/${id === 'ledges' ? 'grass-dirt' : id.slice('ledges-'.length)}-patch-3x.png`;
      return {
        itemId: id,
        artGeneratorFilePath: `tools/ledge-tile-generator/output/${sheet}`,
        images: [has(abs, mockup) ? { file: mockup, scale: 1 } : { file: sheet, scale: 2 }],
        hashFiles: [sheet],
      };
    }),
  ),

  tool('outdoor-building-generator', 'tools/outdoor-building-generator/output', (abs) =>
    dirs(abs)
      .filter((id) => !['mockups', 'sheets', 'homes-wip'].includes(id) && has(abs, `${id}/preview.png`))
      .map((id) => ({
        itemId: id,
        artGeneratorFilePath: `tools/outdoor-building-generator/output/${id}`,
        images: [{ file: `${id}/preview.png`, scale: 1 }],
        hashFiles: files(path.join(abs, id), /\.png$/).map((f) => `${id}/${f}`),
      })),
  ),

  tool('outdoor-wall-generator', 'tools/outdoor-wall-generator/output', (abs) =>
    files(abs, /^16x16-outdoor-walls-.+\.png$/).map((sheet) => {
      const m = sheet.slice('16x16-outdoor-walls-'.length, -4);
      const mockup = `mockups/${m}-patch-3x.png`;
      return {
        itemId: m,
        artGeneratorFilePath: `tools/outdoor-wall-generator/output/${sheet}`,
        images: [has(abs, mockup) ? { file: mockup, scale: 1 } : { file: sheet, scale: 4 }],
        hashFiles: [sheet],
      };
    }),
  ),

  tool('path-tile-generator', 'tools/path-tile-generator/output', (abs) =>
    files(abs, /^16x16-.+\.png$/).map((sheet) => ({
      itemId: sheet.slice(6, -4),
      artGeneratorFilePath: `tools/path-tile-generator/output/${sheet}`,
      images: [{ file: sheet, scale: 4 }],
    })),
  ),

  // Previews are pre-scaled; the sheet is hashed so a rebuild resets the vote.
  tool('vfx-animation-generator', 'tools/vfx-animation-generator/output', (abs) =>
    dirs(abs)
      .filter((id) => has(abs, `${id}/preview/${id}.gif`))
      .map((id) => ({
        itemId: id,
        artGeneratorFilePath: `tools/vfx-animation-generator/output/${id}`,
        images: [`${id}/preview/${id}.gif`, `${id}/preview/${id}_strip.png`].filter((f) => has(abs, f)).map((file) => ({ file, scale: 1 })),
        hashFiles: files(path.join(abs, id), /\.(png|json)$/).map((f) => `${id}/${f}`),
      })),
  ),
];

module.exports = { TOOLS, DEFAULT_TOOL: 'object-tile-generator' };
