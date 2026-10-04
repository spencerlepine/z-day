// Preview only: picks wall pieces with the map generator's own `autotileWallCells`, so a mockup
// patch is assembled exactly as a map is. Reads { width, height, wall: [i], yard: [i] } on stdin,
// prints { "<i>": gid } on stdout.
import { autotileWallCells } from '../seed-map-generator/lib/perimeter.mjs';

let input = '';
process.stdin.on('data', (chunk) => { input += chunk; });
process.stdin.on('end', () => {
  const { width, height, wall, yard } = JSON.parse(input);
  const walls = new Set(wall);
  const yards = new Set(yard);
  const inside = (x, y) => x >= 0 && y >= 0 && x < width && y < height;
  const bounds = { minX: 0, minY: 0, maxX: width - 1, maxY: height - 1 };
  const { resolved } = autotileWallCells(bounds,
    (x, y) => inside(x, y) && walls.has(y * width + x),
    (x, y) => inside(x, y) && yards.has(y * width + x), width);
  const out = {};
  for (let k = 0; k < resolved.length; k += 2) out[resolved[k]] = resolved[k + 1];
  process.stdout.write(JSON.stringify(out));
});
