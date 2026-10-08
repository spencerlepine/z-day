/**
 * Floor stairs: the `stairs_<down|up>_<facing><length>` interactables (InteractableRegistry `stairDefs`).
 *
 * A flight faces the way the player walks onto it (`n` / `s` / `e` / `w`) and is 1 or 2 cells long along
 * that way. Its NEAR end is the cell the player steps on first; the two cells before it are its approach,
 * the farther of them the arrival (a cell clear of the trigger), faced away from the flight.
 *
 * A flight always leads to a flight: the same length, facing the other way (`pairedStair`) — walk north
 * down a flight, turn round at the bottom and walk south back up. A link with `stairs` set in
 * `CONFIG.interiors.levels.links` rolls one of its shapes that fits the room (`stairCandidates`).
 *
 * The interactable sits on the flight's west cell, or its south one for a vertical flight: the game draws
 * an object east and up from its cell (`tileWidth` / `tileHeight`).
 */
import { Facing } from './vocabulary.mjs';

const STEP = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
const OPPOSITE = { n: 's', s: 'n', e: 'w', w: 'e' };
const FACING_AWAY = { n: Facing.DOWN, s: Facing.UP, e: Facing.LEFT, w: Facing.RIGHT };
const SHAPE = /^stairs_(down|up)_([nsew])([12])$/;

/** Every floor stair type, by direction: `{ down: [...], up: [...] }`. */
export const STAIR_TYPES = Object.fromEntries(['down', 'up'].map((kind) => [kind,
  ['n', 's', 'e', 'w'].flatMap((facing) => [1, 2].map((length) => `stairs_${kind}_${facing}${length}`))]));

/** A floor stair type's `{ kind, facing, length }`, else null. */
export function stairShape(type) {
  const m = SHAPE.exec(type ?? '');
  return m ? { kind: m[1], facing: m[2], length: Number(m[3]) } : null;
}

/** The flight at the other end of `type`: the other direction, the same length, facing back. */
export function pairedStair(type) {
  const { kind, facing, length } = stairShape(type);
  return `stairs_${kind === 'down' ? 'up' : 'down'}_${OPPOSITE[facing]}${length}`;
}

/**
 * The ends a stair link that is not a floor flight may lead to: the north-wall `stairs_up` climbs out of
 * a cellar (down its hatch's stairwell, or the farmhouse's artless cellar-door threshold).
 */
const STAIR_ENDS = { stairs_up: ['stairs_down', 'cellar_hatch', 'doorway'], stairs_down: ['stairs_up'], cellar_hatch: ['stairs_up'] };

/** Whether a link of type `a` and its way back `b` break "stairs pair only with stairs": a floor flight only with its `pairedStair`. */
export function stairsMismatch(a, b) {
  if (stairShape(a) || stairShape(b)) return !(stairShape(a) && pairedStair(a) === b);
  return !!((STAIR_ENDS[a] && !STAIR_ENDS[a].includes(b)) || (STAIR_ENDS[b] && !STAIR_ENDS[b].includes(a)));
}

/**
 * Drops every way back that breaks `stairsMismatch` from a map that has another, matching, way back to the same
 * map: a shared network's spare `joins` slot nobody claimed (lib/networks.mjs) is one more way back to its
 * parent, of the network's join type — a wall `stairs_up` or `ladder_up` behind a flight of stairs. Run once
 * every map is built; mutates `maps`.
 */
export function dropUnpairedWaysBack(maps) {
  const byId = new Map(maps.map((m) => [m.id, m]));
  for (const map of maps) {
    const drop = new Set();
    for (const it of map.interactables ?? []) {
      const links = (byId.get(it.destination)?.interactables ?? []).filter((l) => l.destination === map.id);
      if (!links.length) continue;
      const backs = (map.interactables ?? []).filter((b) => b.destination === it.destination);
      const ok = backs.filter((b) => links.every((l) => !stairsMismatch(l.type, b.type)));
      if (ok.length) for (const b of backs) if (!ok.includes(b)) drop.add(b);
    }
    if (!drop.size) continue;
    for (const b of drop) console.log(`  ${map.id}: ${b.type} ${b.id} dropped — its way back to ${b.destination} does not pair with the stairs there`);
    map.interactables = map.interactables.filter((it) => !drop.has(it));
  }
}

/** A stair link's shapes (`kind` 'down' | 'up', optionally limited to `shapes`), shuffled by `roll`. */
export function stairCandidates(kind, roll, shapes = null) {
  const pool = STAIR_TYPES[kind].filter((t) => !shapes || shapes.includes(t.slice(`stairs_${kind}_`.length)));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(roll() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool;
}

/**
 * A floor stair with its near end on (x, y): `cells` its flight, `clear` the flight plus its two approach
 * cells, `anchor` the interactable's cell, `arrival` / `arrivalFacing` where a player coming through lands.
 */
export function stairFootprint(type, x, y) {
  const { facing, length } = stairShape(type);
  const [dx, dy] = STEP[facing];
  const cells = Array.from({ length }, (_, k) => ({ x: x + dx * k, y: y + dy * k }));
  const clear = [...cells, { x: x - dx, y: y - dy }, { x: x - 2 * dx, y: y - 2 * dy }];
  const anchor = cells.reduce((a, c) => (c.x < a.x || c.y > a.y ? c : a));
  return { cells, clear, anchor, arrival: { x: x - 2 * dx, y: y - 2 * dy }, arrivalFacing: FACING_AWAY[facing] };
}
