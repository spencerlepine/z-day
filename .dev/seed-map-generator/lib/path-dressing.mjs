// The path sheets' extra pieces (.claude/tools/art/world/terrain/paths): 45° chamfers on diagonal staircases,
// alternate edges, a paved road's edge lines and centre dash, and a rail bed's track. One pass over
// the FINISHED overlay gids, run just before the centre variants (`applyCenterVariants`), so every
// earlier pass still reads a path tile as the plain 15-tile set.
//
// The tool's preview (`dress` / `lay_track` in generate-path-tiles.py) draws its sample layouts by
// these same rules; keep the two in step.

import { cellHash } from './biome.mjs';
import { idx, inBounds } from './grid.mjs';
import { isMaterialGid, PATH_SHEETS, pathPieceGid, pathPieceOf } from './tiles.mjs';

/**
 * 'ns', 'ew' or null: the axis `material` runs along through cell (x, y) of `layer` — the one whose
 * unbroken run of that material's tiles through the cell is at least twice the other's. A 3-wide
 * road reads as its length; a junction, a wide patch or a 45° stretch reads as neither.
 */
export function roadHeading(layer, width, height, x, y, material) {
  const run = (dx, dy) => {
    let n = 1;
    for (const sign of [1, -1]) {
      let cx = x + sign * dx, cy = y + sign * dy;
      while (inBounds(cx, cy, width, height) && isMaterialGid(layer[idx(cx, cy, width)], material)) {
        n++;
        cx += sign * dx;
        cy += sign * dy;
      }
    }
    return n;
  };
  const ns = run(0, 1), ew = run(1, 0);
  if (ns >= 2 * ew) return 'ns';
  if (ew >= 2 * ns) return 'ew';
  return null;
}

const STEP = { N: [0, -1], S: [0, 1], W: [-1, 0], E: [1, 0] };

// A rail centre's track, by which of its four neighbours are centres too (in N, S, E, W order).
const TRACK_LINKS = {
  NS: 'TRACK_NS', EW: 'TRACK_EW', NSEW: 'TRACK_CROSS', N: 'TRACK_NS', S: 'TRACK_NS', E: 'TRACK_EW', W: 'TRACK_EW',
  NE: 'TRACK_NE', NW: 'TRACK_NW', SE: 'TRACK_SE', SW: 'TRACK_SW',
  NSE: 'TRACK_SWITCH_E', NSW: 'TRACK_SWITCH_W', NEW: 'TRACK_SWITCH_N', SEW: 'TRACK_SWITCH_S',
};

// A wide turn's 2x2 block, from its corner cell C: the cells toward each of its two sides, and D, the
// one diagonal to C — the bed's inner corner (`WIDE_TURNS` in the tool).
const WIDE_TURN_CELLS = {
  NE: { C: [0, 0], N: [0, -1], E: [1, 0], D: [1, -1] },
  NW: { C: [0, 0], N: [0, -1], W: [-1, 0], D: [-1, -1] },
  SE: { C: [0, 0], S: [0, 1], E: [1, 0], D: [1, 1] },
  SW: { C: [0, 0], S: [0, 1], W: [-1, 0], D: [-1, 1] },
};
const STRAIGHT = { N: 'TRACK_NS', S: 'TRACK_NS', E: 'TRACK_EW', W: 'TRACK_EW' };

// 45° rail ends: the inner chamfer beside 45° track takes them, from track on either of two sides.
const RAIL_ENDS = {
  NW: ['FWD', [[1, 0], [0, 1]]], SE: ['FWD', [[-1, 0], [0, -1]]],
  NE: ['BACK', [[-1, 0], [0, 1]]], SW: ['BACK', [[1, 0], [0, -1]]],
};

// An outer corner is a step of a diagonal staircase when road carries on at either of these
// diagonals; an inner corner is when grass lies two cells off on either of these sides.
const STAIR_STEPS = { NW: [[1, -1], [-1, 1]], NE: [[-1, -1], [1, 1]], SW: [[-1, -1], [1, 1]], SE: [[1, -1], [-1, 1]] };
const STAIR_AWAY = { NW: [[0, -2], [-2, 0]], NE: [[0, -2], [2, 0]], SW: [[0, 2], [-2, 0]], SE: [[0, 2], [2, 0]] };

/** Share of a path sheet's plain edges swapped for its `_ALT` (other bumps), by a hash of the world tile. */
const ALT_EDGE_SHARE = 0.5;

/**
 * Redraws every path-sheet cell of `layer` with its extra pieces and returns counts per kind. Off the
 * chunk counts as the same material, as in `pickOverlayTile`.
 */
export function dressPathSheets(layer, width, height, globalX, globalY, salt) {
  const counts = { chamfered: 0, alternate: 0, lined: 0, dashed: 0, track: 0 };
  for (const material of Object.keys(PATH_SHEETS)) {
    const has = (name) => pathPieceGid(material, name) !== null;
    const piece = new Map();
    for (let i = 0; i < layer.length; i++) {
      const name = pathPieceOf(layer[i], material);
      if (name) piece.set(i, name);
    }
    if (!piece.size) continue;
    const same = (x, y) => !inBounds(x, y, width, height) || piece.has(idx(x, y, width));
    const nameAt = (x, y) => (inBounds(x, y, width, height) ? piece.get(idx(x, y, width)) : undefined);
    const set = (i, name, kind) => {
      layer[i] = pathPieceGid(material, name);
      counts[kind]++;
    };

    // 1. Chamfers, from the plain pieces — every later step reads the chamfered names.
    const chamfered = new Map(piece);
    if (has('CHAMFER_NW')) {
      for (const [i, name] of piece) {
        const x = i % width, y = (i - x) / width;
        const stairs = (c) => STAIR_AWAY[c].some(([dx, dy]) => !same(x + dx, y + dy));
        let cut = null;
        if (name.startsWith('CORNER_') && STAIR_STEPS[name.slice(-2)].some(([dx, dy]) => same(x + dx, y + dy))) cut = `CHAMFER_${name.slice(-2)}`;
        else if (name.startsWith('INNER_') && stairs(name.slice(-2))) cut = `CHAMFER_INNER_${name.slice(-2)}`;
        else if (name === 'BACK_SLASH' && stairs('NE') && stairs('SW')) cut = 'CHAMFER_BACK_SLASH';
        else if (name === 'FORWARD_SLASH' && stairs('NW') && stairs('SE')) cut = 'CHAMFER_FORWARD_SLASH';
        if (cut) {
          chamfered.set(i, cut);
          set(i, cut, 'chamfered');
        }
      }
    }
    const cutAt = (x, y) => (inBounds(x, y, width, height) ? chamfered.get(idx(x, y, width)) : undefined);

    // 2. Track along a rail bed's centre cells.
    const track = new Map();
    if (has('TRACK_NS')) {
      const centre = (x, y) => nameAt(x, y) === 'CENTER';
      for (const [i, name] of piece) {
        if (name !== 'CENTER') continue;
        const x = i % width, y = (i - x) / width;
        const links = 'NSEW'.split('').filter((d) => centre(x + STEP[d][0], y + STEP[d][1])).join('');
        if (links) track.set(i, TRACK_LINKS[links]);
        else if (centre(x + 1, y - 1) || centre(x - 1, y + 1)) track.set(i, 'TRACK_FWD');
        else if (centre(x - 1, y - 1) || centre(x + 1, y + 1)) track.set(i, 'TRACK_BACK');
      }
      // A turn whose two arms run straight on, round the bed's inner corner, sweeps the wide turn.
      for (const [i, name] of [...track]) {
        const turn = name.slice('TRACK_'.length);
        const cells = WIDE_TURN_CELLS[turn];
        if (!cells) continue;
        const x = i % width, y = (i - x) / width;
        const at = Object.fromEntries(Object.entries(cells).map(([k, [dx, dy]]) => [k, [x + dx, y + dy]]));
        const [a, b] = turn;
        const trackAt = ([cx, cy]) => (inBounds(cx, cy, width, height) ? track.get(idx(cx, cy, width)) : undefined);
        if (trackAt(at[a]) !== STRAIGHT[a] || trackAt(at[b]) !== STRAIGHT[b] || cutAt(...at.D) !== `INNER_${turn}`) continue;
        for (const [k, [cx, cy]] of Object.entries(at)) track.set(idx(cx, cy, width), `TRACK_WIDE_${turn}_${k}`);
      }
      for (const [i, name] of chamfered) {
        if (!name.startsWith('CHAMFER_INNER_')) continue;
        const x = i % width, y = (i - x) / width;
        const [diag, beside] = RAIL_ENDS[name.slice(-2)];
        if (beside.some(([dx, dy]) => inBounds(x + dx, y + dy, width, height) && track.get(idx(x + dx, y + dy, width)) === `TRACK_${diag}`)) {
          track.set(i, `TRACK_${diag}_${name.slice(-2)}`);
        }
      }
      for (const [i, name] of track) set(i, name, 'track');
    }

    // 3. A paved road's centre dash and edge lines; 4. everyone else's alternate edges.
    for (const [i, name] of chamfered) {
      if (track.has(i)) continue;
      const x = i % width, y = (i - x) / width;
      if (name === 'CENTER' && has('LANE_DASH_NS')) {
        const h = roadHeading(layer, width, height, x, y, material);
        // The middle of a 3-wide road: edge pieces either side, across the heading.
        const across = h === 'ns' ? [[x - 1, y], [x + 1, y]] : [[x, y - 1], [x, y + 1]];
        if (h && across.every(([ax, ay]) => same(ax, ay) && nameAt(ax, ay) !== 'CENTER')) {
          set(i, h === 'ns' ? 'LANE_DASH_NS' : 'LANE_DASH_EW', 'dashed');
        }
      } else if (has(`${name}_LINED`)) {
        set(i, `${name}_LINED`, 'lined');
      } else if (has(`${name}_ALT`) && cellHash(globalX + x, globalY + y, salt) < ALT_EDGE_SHARE) {
        set(i, `${name}_ALT`, 'alternate');
      }
    }
  }
  return counts;
}
