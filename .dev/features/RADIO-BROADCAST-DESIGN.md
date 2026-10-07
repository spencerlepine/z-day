# Radio Broadcast Station (WKZD) and Tall Radio Towers — Design (concept)

A 1950s art-deco AM/FM station on a rise outside town, its towers visible from far off: the
GAME-IDEA "big radio signal tower building" map area, plus tall radio towers as world objects placed
like telephone poles. Art is built (see the TODO entries' art results); nothing is placed yet.

## Lore
- **WKZD 1340 AM / 98.1 FM**, "The Voice of the Valley". The night shift kept broadcasting the
  emergency loop after the outbreak; the last live voice on air tells listeners to head for the
  military base. The tape loop still plays on the backup generator (a clue/audio-log hook).

## Tower heights (radio-towers sheet)
| object | cells | real height | use |
|---|---|---|---|
| `industrial-props` radio-mast medium / full (existing) | 1x3 / 1x4 | 2.4 / 3.6 m | radio shacks, military |
| `lattice-tower-tall` (+ `-dark`) | 1x6 | 5.4 m + whip | roadside / hilltop relays, like telephone poles |
| `lattice-tower-leaning` / `-snapped` / `-collapsed` | 2x6 / 2x3 / 7x2 E-W | — | wreck variants of the 1x6 |
| `microwave-relay-tower` (+ `-damaged`) | 2x7 | 5.7 m | relay chains along roads, the station's STL link |
| `lattice-tower-giant` (+ `-dark`) | 2x8 | 7.4 m + FM pole | the station's main self-supporting tower |
| `guyed-mast` (+ `-dark`) | 3x9 | 8.6 m | the station's AM mast, guyed to three anchors |

Small pieces: `guy-anchor`, `tower-equipment-cabinet` (+ smashed), `ice-bridge-horizontal` (coax
from tower to hut). Lit beacons are static art (no blink animation). Engine note: every cell of a
tower carries its foot boxes, so the whole tower sorts at its foot; tall upper rows only block other
objects from those cells, not entities.

## Buildings (buildings-broadcast sheet)
| building | size | notes |
|---|---|---|
| Transmitter hall | 9x5, tower h5 | stepped deco: rounded streamline wings, ziggurat portal pavilion (S door), 5-storey fin tower, setbacks, spire mast with lit beacon (snapped when damaged / burnt) |
| Studio wing | 7x4 h2 | streamline moderne, half-round east end, ribbon windows round the curve, pylon with spire, STL dish |
| Generator shed | 3x2 h1 | ribbed steel, louvres, exhaust stack, day tank |
| Helix (tuning) house | 2x2 h1 | concrete block hut at a tower foot, coax port |

## Site layout (proposed)
Fenced compound (`chain-link-fence`): hall + studio facing a car park, entrance sign
(`broadcast-sign`) by the gate; behind it the antenna farm: guyed mast with helix house and ice
bridge, giant tower, uplink dish, log-periodic and whip antennas, a wire dipole between poles,
generator shed with `utility-props` generators. Relay `lattice-tower-tall` / `microwave-relay-tower`
dotted along roads leading out.

## Interior (optional, art only)
Transmitter hall: `transmitter-bank` rows, `comms-props` racks, `utility-props` switchgear, cable
runs. Studio: `mixing-console`, `studio-desk-mic`, `microphone-stand`, `tape-reel-shelf`,
`lab-office-props` reel-to-reel drive, `on-air-sign`. Walls `drywall` / `military-block` (no new
material). Enemies (concept): a DJ zombie still in headphones; static-hiss "screamer" zombies drawn
by the loop; a boss option, **The Night Jock**, fought in the studio while the loop blares.

## Follow-ups
Map wiring (room, `rooms[].art`, `CONFIG.props`, furnitureSets), wall-decor ON AIR sign and acoustic
foam (interior-wall-generator slots), beacon blink / sounds (static hiss, tape loop, wind in guys).
