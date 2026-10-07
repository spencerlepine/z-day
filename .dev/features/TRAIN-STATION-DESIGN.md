# Train Station — Design (concept)

A rural railway depot on the existing rail line through Outskirts East. **Outdoor only**, everything
stationary, no special mechanics or interiors. Art is done (below); map wiring is not.

## Layout concept

- A straight double track (`rail-road` path sheet, `rooms[].rail`) runs east-west through the chunk,
  a passing siding branching off with a switch (`switch-stand` beside it) and ending at
  `mine-props/rail-buffer-stop`.
- North of the main line: the **station house** facing south onto a platform strip (paved / concrete
  ground), a **platform shelter** canopy over benches, platform lamps, the clock post, departures
  board, ticket booth and baggage carts with luggage (`lab-entrance-props` luggage piles reused).
- The **signal box** at one end of the platform, a semaphore / colour-light signal past each end.
- A road crosses the tracks at a level crossing: crossbucks on both sides, crossing gates lowered
  (one snapped), a car wreck or two from `vehicles` stalled on it.
- Rolling stock: one intact train standing at the platform (locomotive + coaches + caboose); on the
  siding a freight consist (boxcars, tank car, flatcars); a **derailment** east of the station —
  locomotive derailed, a boxcar on its side, a leaking tank car, a spilled flatcar, burnt coaches.
  Horizontal cars sit with their track along the object's bottom cell row; vertical ones (north-south
  spurs) on the middle column. 10-cell cars couple end to end at the cell edge.
- Track-side clutter: coal spills / heaps, rail-tie stacks (+ burnt), spare rails, hand-cart (+
  derailed), water column, mail sacks; existing `junk`, `barriers`, `fences`, `street-props` fill in.

## Art (shipped sheets, unplaced)

| sheet | gids | contents |
|---|---|---|
| `train-cars` | 3000001-3001080 (block -3003000) | locomotive (+ burnt, derailed), boxcar (+ open, derailed on its side), passenger coach (+ burnt), tank car (+ derailed leaking), flatcar lumber / empty / spilled, caboose (+ burnt); each 10x4 E-W (caboose 7x4) and 3x8 N-S (caboose 3x7) |
| `train-props` | 3005001-3005131 (block -3006000) | 41 props: benches, baggage carts, ticket booth, platform lamp, semaphore / colour-light signals, crossbuck, crossing gates (lowered / raised / snapped, both axes), coal, ties, rails, hand-cart, switch stand, clock, departures board, water column |
| `buildings-train-station` | 3010001-3013710 (block -3020000) | station house clapboard / brick 6x4, signal box 3x3, platform shelter 5x2 / 8x2; 6 conditions (canopies 5); facades |

## Where it sits / world tree

A new `001-0xx` room on Outskirts East's rail line (or the line extended east), area type "train
station". No interiors: every building is a facade (`entry: facade`), no door interactables. Cars are
props, not enterable. Loot: ordinary scatter containers (luggage piles, mail sacks, ticket booth
reuse existing loot-container art if needed).

## Proposed enemies (concept only, no sprites)

- **Commuter zombies** — the default walkers, reskinned in coats/suits, spawning in clusters on the
  platform as if waiting for a train.
- **Conductor** — a tougher zombie in a uniform cap; slow, high HP; could be a mini-boss near the
  signal box.
- **Rail-yard crawlers** — legless zombies that hide under rail cars and lunge out when the player
  passes (uses existing ambush/idle behaviour).
- **Hobo pack** — a small group of feral survivors / bandits camping in the open boxcar (reuse shanty props).
- Optional boss: **The Freight Brute** — a hulking zombie in work overalls tearing through the
  derailment site, charge attack along the track line.

## Follow-ups

- Wiring: `CONFIG` room + props placement in `tools/seed-map-generator` (sheets are shipped but
  unreferenced until then).
- A platform ground material (concrete with a yellow edge line) if paved ground doesn't read.
- Sounds (Sound Design Agent): distant train horn / rail creak ambience, crossing bell, wind through
  wrecks, leaking tank drip.
- Animation (not supported by objgen): crossing lamps blinking, tank leak drip.
