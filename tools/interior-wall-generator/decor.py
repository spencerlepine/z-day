"""
Wall decor: baked variants of face-bearing pieces — fake windows, posters, vents, grime.

A decor tile is a COPY of a painted base piece with a decal drawn over its FACE pixels only, so its
silhouette, collider and every connecting edge are byte-identical to the base piece and it can stand
anywhere in a run the base piece can. Fake windows are decals, not openings: there is no outside
behind an interior wall.

Decor tiles are APPENDED after the template's 10x10 — rows 10+ of a generated sheet, gids
firstgid + 100 + k — so the base layout never moves (append-only, like every sheet).
"""
import math

import numpy as np

from materials import ihash, shade
from template import FACE, FLOOR, T

# What each decor applies to. `wall_run_north` is the 1-high wall (face in its own cell, y6-15);
# `face_fill` is a tall wall's middle cell (full-height face); `face_end` is the bottom cell, where
# low decals (vents) and floor-level grime live.
DECOR = [
    ('window_boarded', ('wall_run_north', 'face_fill')),
    ('window_curtain', ('wall_run_north', 'face_fill')),
    ('window_dark', ('wall_run_north', 'face_fill')),
    ('poster', ('wall_run_north', 'face_fill')),
    ('vent', ('wall_run_north', 'face_end')),
    # Streaks start under a cap, so only pieces that carry one: a mid-wall cell would start a streak
    # out of nowhere at its top seam.
    ('stain', ('wall_run_north', 'mass_face_start')),
    # APPEND-ONLY below: each entry's tiles take the next gids, so a new decor never moves a shipped one.
    ('pipe', ('wall_run_north', 'face_fill', 'face_end')),
    ('calendar', ('wall_run_north', 'face_fill')),
    ('blood_symbol', ('wall_run_north', 'face_fill')),
    ('wall_map', ('wall_run_north', 'face_fill')),
    ('crack', ('wall_run_north', 'face_fill', 'face_end')),
    # Lore on a free-standing MASS wall's face-start row (the cap's south edge, then the face): every
    # piece of the row, so a pin can land on a mass of any width. Same kinds as the run's, later gids.
    ('calendar', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east')),
    ('blood_symbol', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east')),
    ('wall_map', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east')),
    ('poster', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east')),
    # The veteran bunkers' lore, one look per variant: a prepper's neat clipboard checklist, a dying
    # occupant's tally marks and last scrawl, and a raided wall's pale outline and empty brackets.
    ('checklist', ('wall_run_north', 'face_fill')),
    ('tally_marks', ('wall_run_north', 'face_fill')),
    ('last_words', ('wall_run_north', 'face_fill')),
    ('bare_outline', ('wall_run_north', 'face_fill')),
    ('empty_brackets', ('wall_run_north', 'face_fill')),
    # The house wall set's dressing: framed family photos (straight, and knocked crooked with the
    # glass cracked for a ransacked house), a light switch, a low outlet, and the wood casing of an
    # interior door frame on a band's cut end, the jamb either side of a doorway.
    ('photo_frame', ('wall_run_north', 'face_fill')),
    ('photo_frame_crooked', ('wall_run_north', 'face_fill')),
    ('light_switch', ('wall_run_north', 'face_fill')),
    ('outlet', ('wall_run_north', 'face_end')),
    ('door_trim', ('wall_run_north_end_east', 'wall_run_north_west_end_faced', 'face_fill_east', 'face_fill_west',
                   'face_end_east', 'face_end_west')),
    # Shelter dressing (storm cellars, bunkers, school basements): a civil-defense tornado-safety
    # poster with its supply checklist, and the yellow-and-black shelter sign.
    ('emergency_poster', ('wall_run_north', 'face_fill')),
    ('shelter_sign', ('wall_run_north', 'face_fill')),
    # Root cellar dressing: roots broken through the lagging and snaking down it, and a mat of fine
    # roots hanging from under the cap with a cobweb in its corner.
    ('root_tendrils', ('wall_run_north', 'face_fill')),
    ('root_tendrils_hanging', ('wall_run_north', 'face_fill')),
    # Trailer dressing: a small aluminium-framed window with closed venetian blinds (and the same
    # blinds yanked half out, dark glass behind), and a water stain where the ceiling sags under the cap.
    ('window_blinds', ('wall_run_north', 'face_fill')),
    ('window_blinds_broken', ('wall_run_north', 'face_fill')),
    ('ceiling_sag', ('wall_run_north', 'mass_face_start')),
    # Log cabin dressing (cabins, ranger stations, farmhouses): a small four-pane window between plank
    # shutters with a sill, mounted antlers on a wood plaque, and a fieldstone fireplace — chimney
    # breast, plank mantel, firebox with dying embers, hearthstone.
    ('window_shuttered', ('wall_run_north', 'face_fill')),
    ('antlers', ('wall_run_north', 'face_fill')),
    ('fireplace', ('wall_run_north', 'face_fill')),
    # Garage / workshop dressing (garages, auto shops, sheds, barns): a pegboard with its tools hung
    # inside their painted outlines (and stripped bare, only the outlines left), a closed roll-up door
    # three cells wide (west, middle, east pieces on a north run), and the open door's steel tracks on
    # the band ends either side of an entrance (`doorTrim`: the door rolled up out of sight).
    ('pegboard', ('wall_run_north',)),
    ('pegboard_empty', ('wall_run_north',)),
    ('rollup_door_west', ('wall_run_north',)),
    ('rollup_door', ('wall_run_north',)),
    ('rollup_door_east', ('wall_run_north',)),
    ('rollup_track', ('wall_run_north_end_east', 'wall_run_north_west_end_faced')),
    # Storefront dressing (video rental, pharmacy, liquor store; gas station kiosk, diner, gun shop): a
    # full-width plate-glass pane in an aluminium storefront frame — a run of them reads as one long
    # shop window — and the same pane boarded over with plywood; then per-shop packs on the 1-high run
    # (movie one-sheets, a NEW RELEASES banner, the green pharmacy cross, a health poster, a beer neon,
    # a lotto placard), and an EMPLOYEES ONLY plate beside the stock-room door's casing.
    ('window_storefront', ('wall_run_north', 'face_fill')),
    ('window_storefront_boarded', ('wall_run_north', 'face_fill')),
    ('movie_posters', ('wall_run_north',)),
    ('new_releases', ('wall_run_north',)),
    ('pharmacy_cross', ('wall_run_north',)),
    ('health_poster', ('wall_run_north',)),
    ('beer_neon', ('wall_run_north',)),
    ('lotto_sign', ('wall_run_north',)),
    ('employees_only', ('wall_run_north_end_east', 'wall_run_north_west_end_faced')),
    # Motel dressing (motel rooms and office; reusable for cheap apartments): a cheap bolted-on
    # seascape print in a thin gilt frame (and knocked crooked, its print torn), the picture window
    # behind heavy lined drapes drawn shut under a valance, and the office's numbered key board — every
    # hook with its key and diamond fob (the key mechanic's prop), and the same board stripped.
    ('art_cheap', ('wall_run_north', 'face_fill')),
    ('art_cheap_crooked', ('wall_run_north', 'face_fill')),
    ('window_curtain_heavy', ('wall_run_north', 'face_fill')),
    ('key_rack', ('wall_run_north',)),
    ('key_rack_empty', ('wall_run_north',)),
    # Gas station kiosk dressing: the tobacco price board behind the register (red CIGARETTES header,
    # three no-name packs on their price tags), and a blue ICE COLD drinks sign with a frosted edge.
    ('cigarette_ad', ('wall_run_north',)),
    ('ice_cold_sign', ('wall_run_north',)),
    # Farmhouse dressing (the house wall set, farm flavour): a framed cross-stitch sampler (and knocked
    # crooked, its glass cracked), a wall gun rack with its double-barrel shotgun (and looted bare), and
    # the root-cellar door — a padlocked Z-braced plank door in its casing, decor only.
    ('cross_stitch', ('wall_run_north',)),
    ('cross_stitch_crooked', ('wall_run_north',)),
    ('shotgun_rack', ('wall_run_north',)),
    ('shotgun_rack_empty', ('wall_run_north',)),
    ('cellar_door', ('wall_run_north',)),
    # Notice-board dressing (ranger stations; reusable for police stations, military offices, schools):
    # a cork board in a wood frame with pinned notices — a red-headed trail closure notice, a fire
    # danger card with its dial, a MISSING flyer with a photo — and the same board torn down: unfaded
    # patches and empty pin holes where notices hung, the flyer hanging by its last pin, scraps left.
    ('corkboard', ('wall_run_north', 'face_fill')),
    ('corkboard_torn', ('wall_run_north', 'face_fill')),
    # Diner dressing: a full-width chrome-framed window with venetian blinds drawn (a run reads as one
    # long diner window; and the blinds torn out onto dark glass), the black letter-board menu, the
    # kitchen's stainless swinging door on the pier end beside its gap (porthole high, kick plate low),
    # and the walk-in freezer's heavy insulated door jamb on a band end — strap hinges, the lever latch,
    # frost round the seal. Decor only: the freezer door does not open.
    ('window_diner', ('wall_run_north', 'face_fill')),
    ('window_diner_broken', ('wall_run_north', 'face_fill')),
    ('menu_board', ('wall_run_north', 'face_fill')),
    ('swing_door', ('pier_face_start', 'pier_face_end')),
    ('freezer_door', ('wall_run_north_end_east', 'wall_run_north_west_end_faced')),
    # Survivor shanty dressing (shanties, squats, scavenger camps; any material): the "someone was here"
    # clue chain — paper scraps nailed up and scrawled over under a sprayed arrow, and a torn map scrap
    # with a route inked to a circled X, the scrawl under it struck out — and wall gaps: a torn hole
    # with the dark outside showing through, the same hole half-patched with a nailed-up tarp, and a
    # blue tarp nailed flat over a gap, creased and sagging.
    ('scrawled_notes', ('wall_run_north', 'face_fill')),
    ('scrawled_map', ('wall_run_north', 'face_fill')),
    ('wall_gap', ('wall_run_north', 'face_fill')),
    ('wall_gap_tarp', ('wall_run_north', 'face_fill')),
    ('tarp_patch', ('wall_run_north', 'face_fill')),
    # Greenhouse dressing (made for `glass-greenhouse`; reusable on any glazing): a pane cracked in a
    # star, a pane smashed out onto the weeds outside (shards in the frame, grit on the kickboard), the
    # glass fogged with condensation and drip trails, ivy creeping over the wall, a coiled garden hose
    # on a bracket.
    ('pane_cracked', ('wall_run_north',)),
    ('pane_shattered', ('wall_run_north',)),
    ('pane_misted', ('wall_run_north',)),
    ('vine_creep', ('wall_run_north',)),
    ('hose_hanging', ('wall_run_north',)),
    # Boathouse dressing (made for `weathered-plank`; reusable for fishing shacks, bait shops, docks): a
    # fishing net hung from two nails with its cork floats, rods racked on pegs (and the pegs bare), an
    # oil lantern hanging off an iron wall hook, a red-and-white life ring on its peg.
    ('fishing_net', ('wall_run_north', 'face_fill')),
    ('fishing_rods', ('wall_run_north',)),
    ('fishing_rods_empty', ('wall_run_north',)),
    ('lantern_hook', ('wall_run_north', 'face_fill')),
    ('life_ring', ('wall_run_north',)),
    # Church dressing (made for `stone`; the mausoleum and crypt reuse the sconces): a lancet window of
    # jewel-tone stained glass in its dressed-stone surround (and shattered, dark beyond, shards in the
    # leading), the same window two cells tall — its pointed head on the run, its lower lights and sill
    # on the face under it (`decor.continueDown`) — an iron two-arm candle sconce (lit, and burnt out to
    # wax stubs under soot), and the arched doorway's dressed-stone jamb on the band ends beside a doorway.
    ('stained_glass', ('wall_run_north', 'face_fill')),
    ('stained_glass_shattered', ('wall_run_north', 'face_fill')),
    ('stained_glass_tall', ('wall_run_north', 'face_end')),
    ('stained_glass_tall_shattered', ('wall_run_north', 'face_end')),
    ('candle_sconce', ('wall_run_north', 'face_fill')),
    ('candle_sconce_out', ('wall_run_north', 'face_fill')),
    ('arch_trim', ('wall_run_north_end_east', 'wall_run_north_west_end_faced', 'face_end_east', 'face_end_west')),
    # Gun shop dressing (sporting goods, hunting lodges; the empty racks tell the looted story): a
    # long-gun wall rack — rifles standing in its notched rails, two left (and stripped, only unfaded
    # outlines) — a pegboard of handgun hooks picked almost bare, a mounted deer head on its plaque, a red
    # GUNS / AMMO sign, and the back cage's locked door on the partition's cut end — the latch post, a
    # strap hasp and a hanging padlock, a KEEP LOCKED tag. Decor only: the cage door does not open.
    ('gun_rack', ('wall_run_north',)),
    ('gun_rack_empty', ('wall_run_north',)),
    ('handgun_board', ('wall_run_north',)),
    ('deer_head', ('wall_run_north', 'face_fill')),
    ('cage_door', ('wall_run_north_end_east', 'wall_run_north_west_end_faced')),
    ('guns_ammo_sign', ('wall_run_north',)),
    # Military dressing (made for `military-block`; barracks, mess hall, armory, radio shack, command
    # building, bunker level 1): the duty roster on its clipboard (names and shift boxes; and ripped off
    # the clip, a scrap left), a 90s "LOOSE LIPS" recruit-style poster (and torn half away, tape left),
    # and the small high slit window under the ceiling — wired glass, boarded over, or knocked out.
    ('duty_roster', ('wall_run_north', 'face_fill')),
    ('duty_roster_torn', ('wall_run_north', 'face_fill')),
    ('propaganda_poster', ('wall_run_north', 'face_fill')),
    ('propaganda_poster_torn', ('wall_run_north', 'face_fill')),
    ('window_high', ('wall_run_north', 'face_fill')),
    ('window_high_boarded', ('wall_run_north', 'face_fill')),
    ('window_high_broken', ('wall_run_north', 'face_fill')),
    # Auto repair shop dressing (garages, motor pools, gas station service bays): a steel wall rack of
    # tires stood on their treads (and stripped bare, rubber scuffs left), fan belts and a radiator hose
    # hung off a peg rail, a parts-supplier calendar (a classic car photo over the month grid), and a
    # vintage motor-oil tin sign. 1-high only: the overflow block is nearly full.
    ('tire_rack', ('wall_run_north',)),
    ('tire_rack_empty', ('wall_run_north',)),
    ('fan_belts', ('wall_run_north',)),
    ('shop_calendar', ('wall_run_north',)),
    ('oil_sign', ('wall_run_north',)),
    # Stilt / fishing shack dressing (the swamp hermit): his string-and-newspaper conspiracy wall (lore;
    # torn down when ransacked) and small fish hung by their tails to dry on a cord. 1-high only.
    ('conspiracy_wall', ('wall_run_north',)),
    ('conspiracy_wall_torn', ('wall_run_north',)),
    ('dried_fish', ('wall_run_north',)),
    # Mausoleum / crypt dressing (made for `stone`): a burial niche — a loculus slot sealed by an inscribed
    # marble name plate (and robbed: the plate smashed off, bones in the dark void) — a sealed wrought-iron
    # gate over a dark ossuary bay, and a cobweb strung from under the cap. 1-high only.
    ('crypt_niche', ('wall_run_north',)),
    ('crypt_niche_robbed', ('wall_run_north',)),
    ('iron_gate', ('wall_run_north',)),
    ('cobweb', ('wall_run_north',)),
    # Police station dressing: a cluster of pinned WANTED / MISSING posters with mugshot silhouettes (and
    # torn down — unfaded patches, a scrap under a pin, one hanging askew), a framed precinct street map
    # with tinted patrol sectors and pushpins, and the armory's reinforced steel door jamb on the band ends
    # and a tall wall's `face_end_east/west` — riveted plate, hazard-striped edge, keypad, padlocked hasp,
    # an ARMORY plate. Decor only: the armory door is not key-gated.
    ('wanted_posters', ('wall_run_north', 'face_fill')),
    ('wanted_posters_torn', ('wall_run_north', 'face_fill')),
    ('precinct_map', ('wall_run_north',)),
    ('armory_door', ('wall_run_north_end_east', 'wall_run_north_west_end_faced', 'face_end_east', 'face_end_west')),
    # Mess hall dressing (military-block; any canteen): a 50s-60s "BASIC 7" chow-line nutrition chart —
    # the food-group wheel under an olive header (and torn half away) — and the serving window, a
    # pass-through hatch onto the dark kitchen behind a stainless sill / counter (and its roll-down steel
    # shutter pulled shut and padlocked). Decor only: the hatch is not an opening.
    ('nutrition_poster', ('wall_run_north', 'face_fill')),
    ('nutrition_poster_torn', ('wall_run_north', 'face_fill')),
    ('serving_window', ('wall_run_north',)),
    ('serving_window_shuttered', ('wall_run_north',)),
    # Radio shack / comms dressing (military-block; any comms room): a laminated frequency / call-sign
    # chart (and ripped half away), a galvanized cable tray along the top of the face — a middle that
    # tiles edge to edge, west / east ends where the bundle drops down the wall to the desks, a short
    # single length (`decor.runs` joins them), and a ransacked length torn down, hanging off one bracket —
    # and the last transmissions log on its clipboard (art only). 1-high only.
    ('frequency_chart', ('wall_run_north',)),
    ('frequency_chart_torn', ('wall_run_north',)),
    ('cable_tray', ('wall_run_north',)),
    ('cable_tray_sagging', ('wall_run_north',)),
    ('cable_tray_west', ('wall_run_north',)),
    ('cable_tray_east', ('wall_run_north',)),
    ('cable_tray_single', ('wall_run_north',)),
    ('transmission_log', ('wall_run_north',)),
    # Quonset hut dressing (made for `quonset`; field hospitals, motor pool sheds, any steel hut): a louvred
    # vent high in the end wall (angled steel slats, rust run down under it), the end wall's door leaf
    # swung open flat beside the doorway on the band ends and a tall wall's `face_end_east/west` (steel
    # frame, olive plywood, cross brace, strap hinges, a drop bolt; decor only), and a steel arch rib, a
    # bolted T-rib from the floor curving away overhead (run + the face under it, `decor.continueDown`).
    ('louvre_vent', ('wall_run_north', 'face_fill')),
    ('end_door', ('wall_run_north_end_east', 'wall_run_north_west_end_faced', 'face_end_east', 'face_end_west')),
    ('arch_rib', ('wall_run_north', 'face_end')),
    # Motor pool dressing (motor pools, warehouses, factories, auto shops): a chain hoist off an I-beam stub
    # under the ceiling — trolley, safety-yellow chain-fall block, load chain to a hook, the hand-chain loop
    # — one cell on a 1-high run and two cells tall on a 2-high wall (`decor.continueDown`), and the tall
    # wall's bare chain and hook off an eye bolt; then the closed roll-up bay door two cells tall (west,
    # middle, east, the run and the face under it) for 2-high walls — the 1-high `rollup_door*` stay as they are.
    ('hoist_chain', ('wall_run_north',)),
    ('hoist_chain_tall', ('wall_run_north', 'face_end')),
    ('hoist_chain_tall_hook', ('wall_run_north', 'face_end')),
    ('rollup_door_tall_west', ('wall_run_north', 'face_end')),
    ('rollup_door_tall', ('wall_run_north', 'face_end')),
    ('rollup_door_tall_east', ('wall_run_north', 'face_end')),
    # Fire station dressing (made for the station's block / drywall; any firehouse): the duty roster chalked on
    # a wood-framed slate board — ENGINE 1 / LADDER shift columns, chalk names, a chalk tray (and wiped to a
    # smear, scrawled over) — the turnout gear wall: a steel shelf of helmets over a row of hooks, tan coats
    # with reflective stripes hung on them, one cell on a 1-high run and the bunker pants and boots stood
    # under them on a 2-high wall's face (`decor.continueDown`; and stripped: bare hooks, one helmet left) —
    # the red Maltese cross station emblem and a wall-bracketed fire extinguisher.
    ('chalkboard_roster', ('wall_run_north', 'face_fill')),
    ('chalkboard_roster_smudged', ('wall_run_north', 'face_fill')),
    ('turnout_hooks', ('wall_run_north', 'face_end')),
    ('turnout_hooks_empty', ('wall_run_north', 'face_end')),
    ('maltese_cross', ('wall_run_north',)),
    ('extinguisher', ('wall_run_north',)),
    # Warehouse dressing (made for `corrugated`; factories, depots, any big shed): a clerestory strip of grimy
    # wired glass high on the run — mullions on the cell edges, so a run of them (`decor.runs`) reads as one
    # long band of dirty daylight; and its panes knocked out, shards left, a pigeon streak — the green-and-white
    # SAFETY FIRST placard with its DAYS WITHOUT AN ACCIDENT counter stuck at 0 (and sun-faded, torn half
    # away), a stenciled dock number on a yellow board, and a yellow FORKLIFT TRAFFIC caution sign. 1-high only.
    ('window_clerestory', ('wall_run_north',)),
    ('window_clerestory_broken', ('wall_run_north',)),
    ('safety_first', ('wall_run_north',)),
    ('safety_first_torn', ('wall_run_north',)),
    ('dock_number', ('wall_run_north',)),
    ('forklift_sign', ('wall_run_north',)),
    # Pump house / substation dressing (shared: power plant, lab, sewers, bunker generator room, factory): a
    # horizontal service pipe along the face top over a thin conduit, on strap hangers — a middle that tiles
    # edge to edge, west / east ends elbowing down the wall into the floor, a short single length (`decor.runs`
    # joins them), a run cell with a gate valve's red hand wheel and a ransacked one weeping rust and water at
    # a joint — then a riser with a big hand wheel, a gauge cluster on a manifold, the yellow-and-black DANGER
    # HIGH VOLTAGE sign (iconography, no lettering), a grey breaker panel (and its door hanging open, breakers
    # bared), and a wall-mounted transformer behind its mesh guard, bus bars up into the ceiling. 1-high only.
    ('pipe_run', ('wall_run_north',)),
    ('pipe_run_west', ('wall_run_north',)),
    ('pipe_run_east', ('wall_run_north',)),
    ('pipe_run_single', ('wall_run_north',)),
    ('pipe_run_valve', ('wall_run_north',)),
    ('pipe_run_leaking', ('wall_run_north',)),
    ('valve_wheel', ('wall_run_north',)),
    ('pressure_gauges', ('wall_run_north',)),
    ('high_voltage_sign', ('wall_run_north',)),
    ('breaker_panel', ('wall_run_north',)),
    ('breaker_panel_open', ('wall_run_north',)),
    ('transformer_cage', ('wall_run_north',)),
    # Infirmary / medical dressing (made for `clinical`; shared: medical clinic, hospital, lab levels): a white
    # wall-mounted first-aid cabinet with its red cross (and looted: door wrenched open, stripped, gauze
    # trailing), the stenciled QUARANTINE bulletin with its biohazard trefoil and hazard stripe (the lab
    # experiment's breadcrumb; and torn half away), a small yellow biohazard sign, a Snellen eye chart, an
    # anatomy chart, and the privacy curtain on its ceiling rail — a middle that tiles edge to edge, west / east
    # ends with the end stop and hemmed leading edge, a short single length (`decor.runs` joins them), the
    # curtain pushed open into a bunch at one end, and torn half off its hooks. Posters also on `face_fill`.
    ('first_aid_station', ('wall_run_north', 'face_fill')),
    ('first_aid_station_looted', ('wall_run_north', 'face_fill')),
    ('quarantine_notice', ('wall_run_north', 'face_fill')),
    ('quarantine_notice_torn', ('wall_run_north', 'face_fill')),
    ('biohazard_sign', ('wall_run_north',)),
    ('eye_chart', ('wall_run_north', 'face_fill')),
    ('anatomy_poster', ('wall_run_north', 'face_fill')),
    ('curtain_rail', ('wall_run_north',)),
    ('curtain_rail_west', ('wall_run_north',)),
    ('curtain_rail_east', ('wall_run_north',)),
    ('curtain_rail_single', ('wall_run_north',)),
    ('curtain_rail_open', ('wall_run_north',)),
    ('curtain_rail_torn', ('wall_run_north',)),
    # Command building dressing (made for `military-block`; any HQ / bunker briefing room): the briefing room's
    # regional operations map three cells wide and two tall (west / middle / east, run + the face under it,
    # `decor.continueDown`; west + east alone also join) — the town in its red QUARANTINE cordon, blue
    # evacuation arrows to a helipad, the skull site ringed in red, pinned notes — and its ransacked twin
    # (slashed, a corner ripped away, a flap hanging, a bloody drag); a time-zone clock row on a walnut rail
    # (one clock per cell, west / middle / east, and a stopped one with starred glass); the records room's locked
    # door (olive steel jamb, RECORDS / AUTHORIZED PERSONNEL plate, card reader, padlocked hasp; band ends + a
    # tall wall's `face_end_east/west`, decor only); and a two-cell CLASSIFIED research board (memos, a virus
    # blueprint, a test-subject photo, an EYES ONLY folder; and torn down).
    ('briefing_map_west', ('wall_run_north', 'face_end')),
    ('briefing_map', ('wall_run_north', 'face_end')),
    ('briefing_map_east', ('wall_run_north', 'face_end')),
    ('briefing_map_torn_west', ('wall_run_north', 'face_end')),
    ('briefing_map_torn', ('wall_run_north', 'face_end')),
    ('briefing_map_torn_east', ('wall_run_north', 'face_end')),
    ('clocks_row_west', ('wall_run_north',)),
    ('clocks_row', ('wall_run_north',)),
    ('clocks_row_east', ('wall_run_north',)),
    ('clocks_row_stopped', ('wall_run_north',)),
    ('records_door', ('wall_run_north_end_east', 'wall_run_north_west_end_faced', 'face_end_east', 'face_end_west')),
    ('classified_board', ('wall_run_north', 'face_end')),
    ('classified_board_torn', ('wall_run_north', 'face_end')),
    # Armory dressing (made for `military-block` / `concrete`; police armory, bunker armory, ammo dumps): the
    # AMMUNITION HANDLING placard — red header, the orange explosives hazard diamond, NO SMOKING / NO OPEN
    # FLAME print (and sun-faded, torn half away) — the outer door's heavier `armory_door` (wider riveted jamb,
    # a lintel bolted across the run, an ARMORY / AUTHORIZED PERSONNEL ONLY plate; band ends + a tall wall's
    # `face_end_east/west`, decor only — not key-gated), and the weapons sign-out board (a log sheet under a
    # rifle silhouette, the last entries never signed back in).
    ('ammo_sign', ('wall_run_north', 'face_fill')),
    ('ammo_sign_torn', ('wall_run_north', 'face_fill')),
    ('armory_door_front', ('wall_run_north_end_east', 'wall_run_north_west_end_faced', 'face_end_east', 'face_end_west')),
    ('sign_out_board', ('wall_run_north', 'face_fill')),
    # Medical clinic dressing (made for `clinical`; shared: hospital, lab levels): the operating room's double
    # swing doors (two pale steel-blue leaves with vision panels under a red IN USE light, kick plates; on the
    # pier end beside its gap — `doorTrim.zones`), the pharmacy closet's raised roll-down security grille (guide
    # rail, coil housing, floor lock, a green Rx plate; band ends), the check-in window (two sliding panes onto
    # the dark office, PLEASE SIGN IN plate, clipboard and bell on the ledge; and smashed), the OR's stainless
    # scrub sink, an X-ray film lightbox (a chest film lit cold blue; and dead, the film hanging by one clip),
    # an exam room's numbered blue plate with its status flags, the waiting room's CRT up on a wall bracket (and
    # smashed, knocked askew), and the office-hours board with a taped red CLOSED card. Pinned to slots 523-537.
    ('or_doors', ('pier_face_start', 'pier_face_end'), 523),
    ('pharmacy_shutter', ('wall_run_north_end_east', 'wall_run_north_west_end_faced'), 525),
    ('reception_window', ('wall_run_north',), 527),
    ('reception_window_broken', ('wall_run_north',), 528),
    ('scrub_sink', ('wall_run_north',), 529),
    ('x_ray_viewer', ('wall_run_north', 'face_fill'), 530),
    ('x_ray_viewer_dark', ('wall_run_north', 'face_fill'), 532),
    ('exam_room_sign', ('wall_run_north',), 534),
    ('waiting_room_tv', ('wall_run_north',), 535),
    ('waiting_room_tv_smashed', ('wall_run_north',), 536),
    ('clinic_hours_sign', ('wall_run_north',), 537),
    # Factory floor dressing (made for `corrugated` / `cinderblock-painted`; shared: power plant, mills,
    # depots): the control room's shift / production quota board (and its taped schedule ripped away), the
    # locker room's punch clock beside its time-card rack (and stripped to one card, the glass starred), a
    # yellow EMERGENCY STOP box with its red mushroom button, a wall exhaust fan, a galvanized ventilation
    # duct dropping to a louvred register, hard hat hooks with a hi-vis vest (and bare, one cracked hat
    # left), and the blue HEARING PROTECTION mandatory sign. 1-high only; pinned to slots 563-572.
    ('shift_board', ('wall_run_north',), 563),
    ('shift_board_torn', ('wall_run_north',), 564),
    ('punch_clock', ('wall_run_north',), 565),
    ('punch_clock_empty', ('wall_run_north',), 566),
    ('emergency_stop', ('wall_run_north',), 567),
    ('exhaust_fan', ('wall_run_north',), 568),
    ('ventilation_duct', ('wall_run_north',), 569),
    ('hard_hat_hooks', ('wall_run_north',), 570),
    ('hard_hat_hooks_empty', ('wall_run_north',), 571),
    ('hearing_protection_sign', ('wall_run_north',), 572),
    # The pump house's pipe run ends on a tall wall's face row: the drop carries on down into the floor.
    ('pipe_run_west', ('face_end',), 573),
    ('pipe_run_east', ('face_end',), 574),
    ('pipe_run_single', ('face_end',), 575),
    # Barn dressing (made for `barn-board`; stables, farm outbuildings), slots firstgid+583..597: tack on a peg
    # rail (bridle, coiled lead rope, horse collar; stripped to bare pegs), a pitchfork / hay fork / scoop
    # rack (bare rails), these two and the hay chute two cells tall on a 2-high wall (`decor.continueDown`),
    # a lucky horseshoe over a halter hook, a whitewashed four-light barn window (smashed), a saddle rack.
    ('hanging_tackle', ('wall_run_north', 'face_end'), 583),
    ('hanging_tackle_empty', ('wall_run_north', 'face_end'), 585),
    ('fork_rack', ('wall_run_north', 'face_end'), 587),
    ('fork_rack_empty', ('wall_run_north', 'face_end'), 589),
    ('horseshoe_hook', ('wall_run_north',), 591),
    ('feed_chute', ('wall_run_north', 'face_end'), 592),
    ('barn_window', ('wall_run_north',), 594),
    ('barn_window_broken', ('wall_run_north',), 595),
    ('saddle_rack', ('wall_run_north',), 596),
    ('saddle_rack_empty', ('wall_run_north',), 597),
    # Concrete ruin dressing (made for `concrete-shelled` / `concrete-scorched`; any war-torn interior). Pinned
    # to slots 543-562 (`at`): a shell-blown hole through the wall onto the dark beyond, bent rebar strung
    # across it (and choked with rubble spilling down the face); a knocked-out notch under the cap with rebar
    # stubs bleeding rust; a stitched burst of bullet pocks (and a full magazine's worth, spalled); a soot
    # starburst blast scar; a soot plume up from a fire at the foot; a fake window blown out to a ragged hole,
    # and one stacked with sandbags round a firing slit; a riser pipe snapped off mid-wall; plaster peeled off
    # the raw pour; and the blown doorway's ragged jamb (band ends + a pier's end beside its gap). Decor only:
    # no breach is an opening.
    ('wall_breach', ('wall_run_north', 'face_fill'), 543),
    ('wall_breach_rubble', ('wall_run_north', 'face_fill'), 545),
    ('rebar_stub', ('wall_run_north',), 547),
    ('bullet_pocks', ('wall_run_north', 'face_fill'), 548),
    ('bullet_pocks_heavy', ('wall_run_north', 'face_fill'), 550),
    ('blast_scar', ('wall_run_north', 'face_fill'), 552),
    ('soot_plume', ('wall_run_north',), 554),
    ('window_blown', ('wall_run_north',), 555),
    ('window_sandbagged', ('wall_run_north',), 556),
    ('pipe_snapped', ('wall_run_north',), 557),
    ('plaster_peel', ('wall_run_north',), 558),
    ('breach_trim', ('wall_run_north_end_east', 'wall_run_north_west_end_faced', 'pier_face_start', 'pier_face_end'), 559),
    # Lab surface-entrance dressing (THE bunker set; made for `bunker-steel` / `bunker-concrete`, reused by every
    # bunker level), slots firstgid+603..622: the vault's massive blast door three cells wide and two tall
    # (west / middle / east, run + the face under it, `decor.continueDown`) — sealed, ransacked (dented, scorched,
    # clawed, bloody) and the lockdown middle (red lamp lit, LOCKED DOWN plate) — the security checkpoint's
    # armoured window, a warning-signage cluster, the EVACUATION NOTICE (and torn), and the freight elevator's
    # bi-parting doors two cells tall (decor only, the car gone down).
    ('blast_door_west', ('wall_run_north', 'face_end'), 603),
    ('blast_door', ('wall_run_north', 'face_end'), 605),
    ('blast_door_east', ('wall_run_north', 'face_end'), 607),
    ('blast_door_dented_west', ('wall_run_north', 'face_end'), 609),
    ('blast_door_dented', ('wall_run_north', 'face_end'), 611),
    ('blast_door_dented_east', ('wall_run_north', 'face_end'), 613),
    ('blast_door_lockdown', ('wall_run_north', 'face_end'), 615),
    ('checkpoint_window', ('wall_run_north',), 617),
    ('warning_signs', ('wall_run_north',), 618),
    ('evacuation_notice', ('wall_run_north',), 619),
    ('evacuation_notice_torn', ('wall_run_north',), 620),
    ('freight_elevator', ('wall_run_north', 'face_end'), 621),
    # Blast-door entry vestibule (bunker set), slots firstgid+763..782: the near blast door jammed open round the
    # stair slot (`doorTrim.front`: band ends + a tall wall's `face_end_east/west` — hazard lintel and jambs, the
    # leaf stuck half out with a buckled edge and a rubble wedge under it, the receiving jamb's sheared bolt
    # sockets and lit amber fault lamp), the airlock cycle panel's status lamp red / green / amber / dead, the
    # intercom (and smashed) and the DECONTAMINATION PROCEDURE sheet (and torn out of its frame); 1-high.
    ('blast_door_jammed', ('wall_run_north_end_east', 'wall_run_north_west_end_faced', 'face_end_east', 'face_end_west'), 763),
    ('airlock_light_red', ('wall_run_north',), 767),
    ('airlock_light_green', ('wall_run_north',), 768),
    ('airlock_light_amber', ('wall_run_north',), 769),
    ('airlock_light_dead', ('wall_run_north',), 770),
    ('intercom_panel', ('wall_run_north',), 771),
    ('intercom_panel_smashed', ('wall_run_north',), 772),
    ('decon_procedure', ('wall_run_north',), 773),
    ('decon_procedure_torn', ('wall_run_north',), 774),
    # Level 1 — Military bunker wing (bunker set; slots firstgid+803..827), the corridor network's face START row: the
    # heavy riveted `bulkhead_frame` round every door slot (a network `doorTrim`; START `_east` / `_west` and the face
    # END under it via `decor.continueDownMass`), the emergency-lighting strip along the face top (conduit + caged lamp,
    # tiling edge to edge, `_west` / `_east` wall-end junction boxes; lit / red battery lamps / smashed and sagging), the
    # wing placards read by pictogram (dorms, armory, mess, generator, guard post, stairs down) and a B1 wall stencil.
    ('bulkhead_frame', ('mass_face_start_east', 'mass_face_start_west', 'face_end_east', 'face_end_west'), 803),
    ('emergency_strip', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 807),
    ('emergency_strip_red', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 810),
    ('emergency_strip_dead', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 813),
    ('wing_sign_dorms', ('mass_face_start',), 816),
    ('wing_sign_armory', ('mass_face_start',), 817),
    ('wing_sign_mess', ('mass_face_start',), 818),
    ('wing_sign_power', ('mass_face_start',), 819),
    ('wing_sign_guard', ('mass_face_start',), 820),
    ('wing_sign_down', ('mass_face_start',), 821),
    ('level_stencil', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 822),
    ('bulkhead_frame', ('pier_face_start', 'pier_face_end'), 825),
    # Storefront skins dressing (arcade, pawn shop, laundromat, office; 1-high only), slots firstgid+623..643: the
    # arcade's neon joystick marquee, two cabinet-art posters, a HIGH SCORES board, the prize counter's plush wall
    # and a wall bill changer (and pried open, shared with the laundromat); the pawnbroker's three gold balls by a
    # WE BUY GOLD board, guitars hung off slatwall hooks (and the hooks bare), a pawned power-tool wall, a shelf of
    # CRT sets, the shop window behind welded security bars (and its glass smashed, the bars holding); the coin
    # laundry's lit washer sign, its taped-up rules sheet, a lint-furred dryer vent; the office lobby's suite
    # directory, a whiteboard (and wiped to a smear), a motivational poster and a stopped wall clock.
    ('arcade_marquee', ('wall_run_north',), 623),
    ('arcade_posters', ('wall_run_north',), 624),
    ('high_score_board', ('wall_run_north',), 625),
    ('prize_wall', ('wall_run_north',), 626),
    ('change_machine', ('wall_run_north',), 627),
    ('change_machine_smashed', ('wall_run_north',), 628),
    ('pawn_sign', ('wall_run_north',), 629),
    ('guitar_wall', ('wall_run_north',), 630),
    ('guitar_wall_empty', ('wall_run_north',), 631),
    ('tool_wall', ('wall_run_north',), 632),
    ('tv_shelf', ('wall_run_north',), 633),
    ('window_barred', ('wall_run_north',), 634),
    ('window_barred_broken', ('wall_run_north',), 635),
    ('laundromat_sign', ('wall_run_north',), 636),
    ('laundry_rules', ('wall_run_north',), 637),
    ('dryer_vent', ('wall_run_north',), 638),
    ('office_directory', ('wall_run_north',), 639),
    ('whiteboard', ('wall_run_north',), 640),
    ('whiteboard_smeared', ('wall_run_north',), 641),
    ('motivational_poster', ('wall_run_north',), 642),
    ('wall_clock', ('wall_run_north',), 643),
    # House basement (made for `cinderblock` / `concrete`): the hopper window up in its window well (and boarded,
    # and knocked in with dirt spilling down), the flood's tide mark, black mould blooming off the floor, the
    # old screw-fuse box, a jar shelf, the laundry shelf over the washer, a clothesline, the dark crawlspace
    # opening under the ceiling (`void_` dark, decor only), the creepy skin's candle stubs and fingernail
    # gouges, and the hidden stash's loose block (and pulled out, a cash tin inside). 1-high only; pinned 693-706.
    ('window_well', ('wall_run_north',), 693),
    ('window_well_boarded', ('wall_run_north',), 694),
    ('window_well_broken', ('wall_run_north',), 695),
    ('water_line', ('wall_run_north',), 696),
    ('mildew_bloom', ('wall_run_north',), 697),
    ('fuse_box_old', ('wall_run_north',), 698),
    ('shelf_brackets', ('wall_run_north',), 699),
    ('laundry_shelf', ('wall_run_north',), 700),
    ('clothesline', ('wall_run_north',), 701),
    ('crawlspace_dark', ('wall_run_north',), 702),
    ('ritual_candles', ('wall_run_north',), 703),
    ('scratch_marks', ('wall_run_north',), 704),
    ('loose_block', ('wall_run_north',), 705),
    ('loose_block_open', ('wall_run_north',), 706),
    # Morgue / evidence room / catacomb / basement dressing (lower levels: clinic morgue, police evidence room,
    # mausoleum catacomb, church crypt; any basement): the morgue's stainless 2x2 body-drawer bank (one pulled
    # out, a sheeted body's feet and toe tag; ransacked, bloody handprints, a door hanging open), its MORGUE plate,
    # frost creeping down from a cold vent, the EVIDENCE / PROPERTY ROOM placard, the lockup's wire-mesh
    # pass-through window over a sill and bell (and kicked in), the chain-of-custody clipboard with its pen on a
    # string, the ossuary wall of stacked skulls and long bones that tiles edge to edge (and collapsed), and a
    # caged bare bulb on a conduit (and dead, broken). 1-high run only, pinned to slots 713-725.
    ('body_drawers', ('wall_run_north',), 713),
    ('body_drawers_open', ('wall_run_north',), 714),
    ('body_drawers_bloodied', ('wall_run_north',), 715),
    ('morgue_sign', ('wall_run_north',), 716),
    ('frost_creep', ('wall_run_north',), 717),
    ('evidence_sign', ('wall_run_north',), 718),
    ('property_window', ('wall_run_north',), 719),
    ('property_window_broken', ('wall_run_north',), 720),
    ('custody_log', ('wall_run_north',), 721),
    ('ossuary_wall', ('wall_run_north',), 722),
    ('ossuary_wall_collapsed', ('wall_run_north',), 723),
    ('bare_bulb', ('wall_run_north',), 724),
    ('bare_bulb_out', ('wall_run_north',), 725),
    # Multi-level rooms' upper-floor dressing (1-high; slots firstgid+738..747): the barn hayloft's gable hay door
    # under its hay-hook beam and pulley (and swung open onto daylight and distant fields, the rope hanging), the
    # factory's raised control-room observation window looking down onto the floor (tiles edge to edge, a run reads
    # as one long window; and cracked / knocked out), the church belfry's louvered opening under a stone arch (and
    # the slats snapped to the grey sky), the auto shop service pit's caged trouble light and magnetic tool strip,
    # heavy black oil streaks, and the fire station's red alarm gong.
    ('hay_door', ('wall_run_north',), 738),
    ('hay_door_open', ('wall_run_north',), 739),
    ('observation_window', ('wall_run_north',), 740),
    ('observation_window_broken', ('wall_run_north',), 741),
    ('belfry_louver', ('wall_run_north',), 742),
    ('belfry_louver_broken', ('wall_run_north',), 743),
    ('pit_lamp', ('wall_run_north',), 744),
    ('pit_tool_tray', ('wall_run_north',), 745),
    ('oil_streaks', ('wall_run_north',), 746),
    ('alarm_bell', ('wall_run_north',), 747),
    # Two-story house dressing (the house wall set; slots firstgid+673..691). Downstairs, 2-high: the stairwell's
    # trim on the cut ends beside a stairs-up slot (`doorTrim.link`: the oak handrail and balusters on the run,
    # the newel post and stringer on the face under it), the stairwell wall's frosted sconce over its handrail
    # (`decor.continueDown`), family photos stepping up the stairs. Upstairs, 1-high: the landing's railing over
    # the stairwell (joined by house `decor.runs`, newel posts at its ends; and kicked through), the kids' room's
    # crayon drawings, giraffe growth chart, dinosaur poster (and torn), glow-in-the-dark stars, and the attic
    # hatch's pull cord hanging under the ceiling.
    ('stair_trim', ('wall_run_north_end_east', 'wall_run_north_west_end_faced', 'face_end_east', 'face_end_west'), 673),
    ('stair_rail_wall', ('wall_run_north', 'face_end'), 677),
    ('stairwell_photo_row', ('wall_run_north', 'face_end'), 679),
    ('banister_rail', ('wall_run_north',), 681),
    ('banister_rail_west', ('wall_run_north',), 682),
    ('banister_rail_east', ('wall_run_north',), 683),
    ('banister_rail_single', ('wall_run_north',), 684),
    ('banister_rail_broken', ('wall_run_north',), 685),
    ('kid_drawings', ('wall_run_north',), 686),
    ('growth_chart', ('wall_run_north',), 687),
    ('kid_poster', ('wall_run_north',), 688),
    ('kid_poster_torn', ('wall_run_north',), 689),
    ('glow_stars', ('wall_run_north',), 690),
    ('attic_hatch_cord', ('wall_run_north',), 691),
    # Power plant (on `bunker-steel` / `bunker-concrete`; shared: sludge pipeline galleries, lab levels, boss lair):
    # the `pipe_run` family's glowing sludge main (+ `face_end` twins of its ends, `decor.continueDown`), the
    # CAUTION RADIATION trefoil sign (+ faded / torn) and a sludge seep (both also on a mass face START row, for
    # networks), the control room's annunciator lamp panel (+ dead), a sludge-tank level gauge (+ cracked), a
    # chained-off ladder up to the catwalk (2-cell) and an area radiation monitor (slots pinned at 878+).
    ('pipe_run_sludge', ('wall_run_north',), 878),
    ('pipe_run_sludge_west', ('wall_run_north',), 879),
    ('pipe_run_sludge_east', ('wall_run_north',), 880),
    ('pipe_run_sludge_single', ('wall_run_north',), 881),
    ('pipe_run_sludge_leaking', ('wall_run_north',), 882),
    ('pipe_run_sludge_valve', ('wall_run_north',), 883),
    ('pipe_run_sludge_west', ('face_end',), 884),
    ('pipe_run_sludge_east', ('face_end',), 885),
    ('pipe_run_sludge_single', ('face_end',), 886),
    ('radiation_sign', ('wall_run_north', 'mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 887),
    ('radiation_sign_faded', ('wall_run_north',), 891),
    ('sludge_seep', ('wall_run_north', 'mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 892),
    ('control_annunciator', ('wall_run_north',), 896),
    ('control_annunciator_dead', ('wall_run_north',), 897),
    ('sludge_level_gauge', ('wall_run_north',), 898),
    ('sludge_level_gauge_cracked', ('wall_run_north',), 899),
    ('catwalk_ladder', ('wall_run_north', 'face_end'), 900),
    ('radiation_monitor', ('wall_run_north',), 902),
    # Level 2 — Research offices (bunker / underground lab; slots firstgid+828..852): the meeting room's pinned PROJECT
    # zombie design sheet, 3 cells wide and 2 tall (head on the run, lower half on `face_end`, `decor.continueDown`) —
    # the anatomical figure with the stitched-open brain and the octopus-tentacle arm, rot-stage callouts, the brain
    # and its arms (+ torn: corners ripped, slashed, a bloody handprint) — a 2-high cyanotype brain-and-tentacles
    # specimen sheet (+ torn), a 1-high rot-stage chart (+ torn), the formula / molecule whiteboard, a research chart
    # with its red infection curve, the computer room's COMPUTER ROOM / HALON PROTECTED sign and fire-suppression
    # panel, and the corridor's B2 RESEARCH wayfinding plate (mass face START row only, for networks).
    ('zombie_design_west', ('wall_run_north', 'face_end'), 828),
    ('zombie_design', ('wall_run_north', 'face_end'), 830),
    ('zombie_design_east', ('wall_run_north', 'face_end'), 832),
    ('zombie_design_torn_west', ('wall_run_north', 'face_end'), 834),
    ('zombie_design_torn', ('wall_run_north', 'face_end'), 836),
    ('zombie_design_torn_east', ('wall_run_north', 'face_end'), 838),
    ('brain_diagram', ('wall_run_north', 'face_end'), 840),
    ('brain_diagram_torn', ('wall_run_north', 'face_end'), 842),
    ('rot_stages', ('wall_run_north',), 844),
    ('rot_stages_torn', ('wall_run_north',), 845),
    ('whiteboard_formulas', ('wall_run_north',), 846),
    ('research_chart', ('wall_run_north',), 847),
    ('computer_room_sign', ('wall_run_north',), 848),
    ('halon_panel', ('wall_run_north',), 849),
    ('wing_sign', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 850),
    # Level 3 experiment labs — clinical gone wrong (slots firstgid+853..877): the specimen hall's containment viewing
    # window (2-high on a run via `decor.continueDown`, one cell on a corridor's mass face; cracked, breached), fallen
    # tiles, early biomass creeping out of the grout (heavy when breached), specimen-tank labels, the containment
    # status panel (+ alarm), a red emergency beacon, the decon corridor's pressure door (`doorTrim.zones` pier trim),
    # and the animal pens' wire cage bank (the rat; + wrenched open).
    ('containment_window', ('wall_run_north', 'face_end', 'mass_face_start'), 853),
    ('containment_window_cracked', ('wall_run_north', 'face_end'), 856),
    ('containment_window_breached', ('wall_run_north', 'face_end'), 858),
    ('cracked_tile', ('wall_run_north', 'mass_face_start'), 860),
    ('biomass_creep', ('wall_run_north', 'face_end', 'mass_face_start'), 862),
    ('biomass_creep_heavy', ('wall_run_north', 'mass_face_start'), 865),
    ('specimen_label', ('wall_run_north',), 867),
    ('containment_panel', ('wall_run_north', 'mass_face_start'), 868),
    ('containment_panel_alarm', ('wall_run_north', 'mass_face_start'), 870),
    ('emergency_light', ('wall_run_north', 'mass_face_start'), 872),
    ('decon_door', ('pier_face_start', 'pier_face_end'), 874),
    ('kennel_cages', ('wall_run_north',), 876),
    ('kennel_cages_open', ('wall_run_north',), 877),
    # Sludge pipeline galleries (on `tunnel-rock` / `bunker-concrete` / `bunker-steel`; slots firstgid+960..979): the
    # `pipe_run_sludge` family on a network's face START row (a network `strips` run with `west` / `east` / `single`
    # ends and `inner` valve / leaking cells; the end drops on down the face END via `decor.continueDownMass`), a
    # caged tunnel work lamp (+ dead) and a stencilled distance-marker plate pointing the way to the lab.
    ('pipe_run_sludge', ('mass_face_start',), 960),
    ('pipe_run_sludge_west', ('mass_face_start', 'mass_face_start_west', 'face_end_west'), 961),
    ('pipe_run_sludge_east', ('mass_face_start', 'mass_face_start_east', 'face_end_east'), 964),
    ('pipe_run_sludge_single', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east', 'face_end_west', 'face_end_east'), 967),
    ('pipe_run_sludge_leaking', ('mass_face_start',), 972),
    ('pipe_run_sludge_valve', ('mass_face_start',), 973),
    ('tunnel_lamp', ('wall_run_north', 'mass_face_start'), 974),
    ('tunnel_lamp_dead', ('wall_run_north', 'mass_face_start'), 976),
    ('distance_marker', ('wall_run_north', 'mass_face_start'), 978),

    # Mine / cave tunnel (`mine-rock`; slots firstgid+903..939), on a network's face START row (+ the face END under
    # it via `decor.continueDownMass`) and the 1-high run: the timber post-and-lintel `timber_support` set against the
    # rock (+ `_broken`: lintel cracked and sagging, a post snapped), the `timber_frame` jamb round every door / exit
    # slot (a network `doorTrim`, like `bulkhead_frame`), quartz `ore_vein` seams (+ `_glint`, gold catching the
    # light), a `water_seep` from a fissure, a plank DANGER / KEEP OUT `mine_warning_sign`; and mass face START twins
    # of the root cellar's `root_tendrils` / `root_tendrils_hanging` and the boathouse's `lantern_hook`.
    ('timber_support', ('mass_face_start', 'face_end', 'wall_run_north'), 903),
    ('timber_support_broken', ('mass_face_start', 'face_end', 'wall_run_north'), 906),
    ('timber_frame', ('mass_face_start_east', 'mass_face_start_west', 'face_end_east', 'face_end_west',
                      'pier_face_start', 'pier_face_end', 'wall_run_north_end_east', 'wall_run_north_west_end_faced'), 909),
    ('ore_vein', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east', 'wall_run_north'), 917),
    ('ore_vein_glint', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east', 'wall_run_north'), 921),
    ('water_seep', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east', 'wall_run_north'), 925),
    ('mine_warning_sign', ('mass_face_start', 'wall_run_north'), 929),
    ('root_tendrils', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 931),
    ('root_tendrils_hanging', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 934),
    ('lantern_hook', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 937),
    # Ventilation crawl network (on `duct-steel`; slots firstgid+940..957, all on a network's face START row): the
    # inline duct fan behind its guard, spinning (+ dead: stopped, a blade snapped, the guard bent), a flanged duct
    # joint band (its face END twin via `decor.continueDownMass`), a side louver, a crumpled panel, claw marks raked
    # down the sheet, a screwed access hatch (+ open, hanging off its hinge) and lamplight leaking through a split
    # seam from a room beside. And the bunker side's closed louvered wall-vent grille (slots 980..983), the dressing
    # beside the real `wall_vent` interactable on `bunker-steel` / `bunker-concrete` / `clinical` walls.
    ('fan_unit', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 940),
    ('fan_unit_dead', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 943),
    ('duct_seam', ('mass_face_start', 'face_end'), 946),
    ('duct_louver', ('mass_face_start',), 948),
    ('duct_dent', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 949),
    ('duct_scratches', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 952),
    ('duct_access_panel', ('mass_face_start',), 955),
    ('duct_access_panel_open', ('mass_face_start',), 956),
    ('duct_light_slot', ('mass_face_start',), 957),
    ('wall_vent_cover', ('wall_run_north', 'mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 980),
    # Tentacle infection (lab / bunker reskin, `CONFIG.infection.walls`; reused by the boss lair at level 3; slots
    # firstgid+644..668): tentacles burst through the wall (`small` / `medium` / 2-cell `large`, `decor.continueDown`),
    # biomass climbing a wall corner (`biomass_corner` on a network's face START ends + the face END under them;
    # `_west` / `_east` twins on the 1-high run + `face_end`), mucus `ooze_drip` from under the cap, a `pustule_wall`
    # cluster and pulsing `vein_spread` (tiles edge to edge along a run). Any material; at its worst on `bunker-infested`.
    ('tentacle_burst_small', ('wall_run_north', 'mass_face_start'), 644),
    ('tentacle_burst_medium', ('wall_run_north', 'mass_face_start'), 646),
    ('tentacle_burst_large', ('wall_run_north', 'face_end', 'mass_face_start'), 648),
    ('biomass_corner', ('mass_face_start_west', 'mass_face_start_east', 'face_end_west', 'face_end_east'), 651),
    ('biomass_corner_west', ('wall_run_north', 'face_end'), 655),
    ('biomass_corner_east', ('wall_run_north', 'face_end'), 657),
    ('ooze_drip', ('wall_run_north', 'face_end', 'mass_face_start'), 659),
    ('pustule_wall', ('wall_run_north', 'mass_face_start'), 662),
    ('vein_spread', ('wall_run_north', 'face_end', 'mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 664),
    # Level 4 — Boss lair ("brain hub"; on `bunker-infested` / `tunnel-rock`; slots firstgid+984..999 and 538..541,
    # 576..579), on a network's face START row (+ the face END under it via `decor.continueDownMass`): the riveted,
    # flesh-gripped `boss_door` shutter three cells wide and two tall (`_west` / middle / `_east`; sealed, the brain's
    # eye lit red; `boss_door_half` stopped half down over the dark, the eye sludge-green), `boss_door_open` its jambs
    # round a slot wound open (a network `doorTrim`), and the glowing `vein_radiate` trunks radiating along the arena
    # walls from the pool (a network `strips` run; `_awakened` lit hot once the boss wakes).
    ('boss_door_west', ('mass_face_start', 'face_end'), 984),
    ('boss_door', ('mass_face_start', 'face_end'), 986),
    ('boss_door_east', ('mass_face_start', 'face_end'), 988),
    ('boss_door_half_west', ('mass_face_start', 'face_end'), 990),
    ('boss_door_half', ('mass_face_start', 'face_end'), 992),
    ('boss_door_half_east', ('mass_face_start', 'face_end'), 994),
    ('boss_door_open', ('mass_face_start_east', 'mass_face_start_west', 'face_end_east', 'face_end_west'), 996),
    ('vein_radiate', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east', 'face_end'), 576),
    ('vein_radiate_awakened', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east', 'face_end'), 538),
    # Sewer network (on `sewer-brick` / `sewer-brick-arch`; slots firstgid+726..736, 748..762 and 783..800), on a network's face
    # START row (+ the face END under it via `decor.continueDownMass`) and the 1-high run: the barred `grate_gate` over a
    # dark culvert (+ `_locked`: chained and padlocked; `_pried`: bars wrenched apart, the lock rail snapped), two cells
    # tall; `grate_gate_open`, the gate swung back as the jamb of every tunnel slot (a network `doorTrim`); a dripping
    # cast-iron `drip_pipe` stub, the storm drain's `outfall_pipe` mouth pouring into the tunnel, `rusted_rungs` up a
    # wall; `slime_streaks` from the vault, the cast-iron `water_main` along the face top (a network `strips` run, `_west`
    # / `_east` wall flanges; + `_leaking`), `sewer_stencil_storm` / `_main` section stencils (SD / ML) and a
    # `void_breach` knocked through the brick onto the dark.
    ('grate_gate', ('wall_run_north', 'mass_face_start', 'face_end'), 748),
    ('grate_gate_locked', ('wall_run_north', 'mass_face_start', 'face_end'), 751),
    ('grate_gate_pried', ('wall_run_north', 'mass_face_start', 'face_end'), 754),
    ('grate_gate_open', ('mass_face_start_east', 'mass_face_start_west', 'face_end_east', 'face_end_west',
                         'pier_face_start', 'pier_face_end'), 757),
    ('drip_pipe', ('wall_run_north', 'mass_face_start', 'mass_face_start_west', 'mass_face_start_east', 'face_end'), 726),
    ('outfall_pipe', ('wall_run_north', 'mass_face_start', 'face_end'), 731),
    ('rusted_rungs', ('wall_run_north', 'mass_face_start', 'face_end'), 734),
    ('slime_streaks', ('wall_run_north', 'mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 783),
    ('water_main', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 787),
    ('water_main_leaking', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 790),
    ('sewer_stencil_storm', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 793),
    ('sewer_stencil_main', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 796),
    ('void_breach', ('wall_run_north', 'mass_face_start'), 799),
    # Haunted church (made for `gothic-stone`; slots firstgid+669..672): the tall lancet window in Halloween
    # jewel tones — amber / orange, violet, sickly green — a bat on an orange moon in its lower lights, in a
    # charcoal surround (`stained_glass_tall_haunted`, and `_shattered` smashed out onto the dark). Run + face_end.
    ('stained_glass_tall_haunted', ('wall_run_north', 'face_end'), 669),
    ('stained_glass_tall_haunted_shattered', ('wall_run_north', 'face_end'), 671),
    # St. Vesper's haunted church levels (house: the Vesper house rooms in `haunted-wallpaper`; nave `gothic-stone`;
    # crypt `crypt-stone`; ossuary `ossuary-bone`; the Hollow `mine-rock`), in the EXTENSION sheet (slots 1000-1065).
    # Every level is a network, so each kind is also on the face START row (`mass_face_start*`); a 2-cell kind
    # carries on down the face END under it (`face_end`, `decor.continueDown` / `continueDownMass`). The Vesper
    # ancestor's portrait in a gilt frame, eyes glowing (+ `_slashed`, the canvas cut to ribbons), a cracked
    # mirror with a face in it, the damask torn away to plaster and lath (the strip hanging down the wainscot on
    # a tall wall), bats roosting under the cap, wall chains and manacles (leg irons on the face under them),
    # an iron torch bracket (+ `_out`), the Wick's sigil (a candle flame in an inverted arch, wax dripped over
    # it), an inverted cross, and the cult's black wax run down the wall.
    ('portrait_haunted', ('wall_run_north', 'mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 1000),
    ('portrait_haunted_slashed', ('wall_run_north', 'mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 1004),
    ('mirror_cracked', ('wall_run_north', 'mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 1008),
    ('wallpaper_torn', ('wall_run_north', 'mass_face_start', 'face_end'), 1012),
    ('bat_roost', ('wall_run_north', 'mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 1015),
    ('wall_chains', ('wall_run_north', 'mass_face_start', 'face_end'), 1019),
    ('torch_sconce', ('wall_run_north', 'mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 1022),
    ('torch_sconce_out', ('wall_run_north', 'mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 1026),
    ('wick_sigil', ('wall_run_north', 'mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 1030),
    ('inverted_cross', ('wall_run_north', 'mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 1034),
    ('wax_drip_wall', ('wall_run_north', 'mass_face_start', 'face_end'), 1038),
    # Face START twins of the existing church / crypt decor, for the networks (the tall windows' and the ossuary's
    # lower halves are their `face_end` pieces; the ossuary's is new here, a shelf and the stack carried on down).
    ('stained_glass_tall', ('mass_face_start',), 1041),
    ('stained_glass_tall_shattered', ('mass_face_start',), 1042),
    ('stained_glass_tall_haunted', ('mass_face_start',), 1043),
    ('stained_glass_tall_haunted_shattered', ('mass_face_start',), 1044),
    ('candle_sconce', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 1045),
    ('candle_sconce_out', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 1048),
    ('cobweb', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 1051),
    ('crypt_niche', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 1054),
    ('crypt_niche_robbed', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 1057),
    ('iron_gate', ('mass_face_start', 'mass_face_start_west', 'mass_face_start_east'), 1060),
    ('ossuary_wall', ('mass_face_start', 'face_end'), 1063),
    ('ossuary_wall_collapsed', ('mass_face_start',), 1065),
    # North-wall door OPENINGS (phase 1: candidate looks, one will be picked): a passage painted over the FLOOR cell
    # a doorway leaves in the north wall, no door leaf. Per look: the 1-high wall's cell, a tall wall's two cells
    # (`_tall_top` over the run row, `_tall_foot` over its end row), and for `light` the floor cell it spills onto.
    ('opening_dark', ('floor_plain_b',), 1066),
    ('opening_dark_tall_top', ('floor_plain_b',), 1067),
    ('opening_dark_tall_foot', ('floor_plain_b',), 1068),
    ('opening_light', ('floor_plain_b',), 1069),
    ('opening_light_tall_top', ('floor_plain_b',), 1070),
    ('opening_light_tall_foot', ('floor_plain_b',), 1071),
    ('opening_light_spill', ('floor_plain_b',), 1072),
    ('opening_corridor', ('floor_plain_b',), 1073),
    ('opening_corridor_tall_top', ('floor_plain_b',), 1074),
    ('opening_corridor_tall_foot', ('floor_plain_b',), 1075),
    # South-wall opening: the floor running out through a gap in the SOUTH wall, between the existing
    # `wall_south_opening_jamb_*` U, sinking into the dark toward the map's edge.
    ('opening_south_fade', ('floor_plain_b',), 1076),
    ('opening_south_fade_tall_top', ('floor_plain_b',), 1077),
    ('opening_south_fade_tall_foot', ('floor_plain_b',), 1078),
]

PIPE = [(92, 86, 78), (120, 112, 100), (68, 62, 56)]  # body, highlight, shadow
VALVE = (128, 46, 38)
CAL_PAGE = (192, 184, 166)
CAL_HEAD = (128, 44, 40)
CAL_GRID = (132, 124, 110)
CAL_MARK = (150, 36, 32)
BLOOD = [(104, 22, 22), (78, 16, 18)]
MAP_PAPER = (170, 162, 128)
MAP_LAND = (128, 132, 98)
MAP_ROAD = (96, 82, 66)
MAP_PIN = (164, 40, 34)
CRACK = (0.62, 0.8)  # dark core, light edge (shade factors)

GLASS_DARK = (34, 36, 46)
GLASS_GLINT = (62, 66, 82)
FRAME = (52, 46, 42)
BOARD = [(118, 92, 64), (96, 74, 52)]
CURTAIN = [(142, 128, 110), (120, 108, 92)]
PAPER = (176, 166, 142)
PAPER_EDGE = (150, 140, 118)
INK = (84, 78, 66)
VENT_METAL = (108, 110, 112)
VENT_SLAT = (72, 74, 78)
CLIPBOARD = (110, 84, 58)
TICK = (64, 118, 60)
CHARCOAL = (44, 40, 40)
SCRAWL = (70, 34, 30)
PHOTO_FRAME = [(92, 66, 44), (66, 46, 32)]  # gilt-brown wood, shadow edge
PHOTO = [(150, 128, 100), (122, 102, 80), (96, 80, 66)]  # faded sepia print: sky, figures, ground
PHOTO_GLINT = (182, 170, 150)
SWITCH_PLATE = [(206, 198, 178), (166, 158, 140)]  # almond plastic, its edge
SWITCH_SLOT = (92, 86, 76)
ALERT = (150, 64, 40)  # faded civil-defense red-orange
FUNNEL = [(70, 70, 76), (100, 100, 106)]
TAPE = (196, 190, 168)
SIGN_YELLOW = [(196, 168, 62), (160, 136, 52)]
SIGN_BLACK = (36, 34, 32)
CASING = [(132, 104, 76), (104, 80, 58), (78, 60, 44)]  # trim face, its bevel, the shadow line
ROOT = [(206, 188, 150), (170, 146, 108), (50, 38, 28)]  # pale root, its body, the shadow beside it
ROOT_HOLE = [(30, 24, 20), (52, 40, 32)]  # the broken earth a root came through, its crumbled rim
BLIND = [(198, 190, 168), (146, 138, 120), (112, 108, 98)]  # slat, the shadow between slats, headrail and wand
SAG = [(0.86, 0.8, 0.66), (0.64, 0.56, 0.42)]  # water stain body, its tide line (per-channel)
COBWEB = (196, 194, 186)
SHUTTER = [(78, 98, 70), (58, 74, 52), (40, 50, 36)]  # faded green plank, its batten, the shadow edge
SILL = (138, 110, 78)
ANTLER = [(214, 202, 174), (170, 156, 128), (120, 108, 88)]  # bone tip, tine body, shadow
PLAQUE = [(96, 66, 42), (68, 46, 30)]
FIELDSTONE = [(140, 134, 124), (122, 116, 108), (156, 148, 136), (112, 108, 104)]
STONE_MORTAR = (80, 74, 68)
MANTEL = [(118, 86, 56), (84, 60, 40)]  # plank face, its shadowed underside
FIREBOX = (22, 18, 18)
EMBER = [(176, 78, 38), (118, 44, 28), (210, 140, 64)]  # coal, cooled coal, glow
PEGBOARD = [(152, 120, 84), (112, 86, 58), (82, 62, 42)]  # hardboard, its frame, a peg hole
TOOL_MARK = (46, 40, 36)  # the painted outline a tool hangs inside
TOOL_STEEL = [(150, 154, 158), (102, 106, 112)]
TOOL_GRIP = [(156, 58, 44), (186, 152, 62)]  # red hammer grip, yellow screwdriver handle
ROLLUP = [(170, 168, 158), (198, 196, 186), (126, 124, 116)]  # steel slat, its lit lip, the rib groove
TRACK = [(66, 68, 72), (104, 106, 110)]  # the steel track, its lit edge
SEAL = (42, 40, 38)
RUST = (124, 84, 56)
ROPE = [(176, 156, 116), (134, 116, 84)]
ALU = [(160, 162, 160), (124, 126, 128), (84, 86, 92)]  # storefront aluminium: lit face, rail, shadowed jamb
PLATE_GLASS = [(40, 50, 58), (52, 64, 72), (30, 36, 42)]  # dark plate glass, its upper sheen, the grimy foot
PLATE_GLINT = [(98, 114, 122), (72, 86, 94)]
PLYWOOD = [(156, 124, 84), (134, 104, 70), (104, 80, 54)]  # sheet, grain, the seam between sheets
NAIL = (62, 58, 54)
SNAP_FRAME = (28, 26, 30)
ONE_SHEET = [((116, 30, 34), (206, 176, 82)), ((40, 54, 104), (214, 128, 54))]  # (art, title) per poster
BANNER = [(164, 40, 36), (124, 30, 28)]
STAR = (222, 190, 70)
VHS = [(34, 32, 36), (150, 46, 40), (62, 98, 150), (196, 170, 70)]  # clamshell, three cover colours
RX_BOX = [(38, 44, 42), (24, 28, 28)]
RX_CROSS = [(70, 150, 90), (136, 204, 146), (48, 108, 64)]  # tube, its lit core, the shadow edge
HEALTH = [(64, 98, 150), (176, 54, 50)]  # header blue, the red pill half
NEON = [(232, 92, 84), (102, 170, 230), (236, 204, 104)]  # red, blue, yellow tubes
LOTTO = [(206, 176, 64), (170, 142, 50), (168, 44, 38)]  # yellow placard, its edge, red header
BALL = (220, 216, 206)
STAFF_PLATE = [(208, 204, 192), (176, 44, 40), (150, 146, 136)]  # plate, red lettering, its shadow edge
GILT = [(176, 148, 82), (128, 104, 58)]  # thin gilt frame, its shadow edge
SEASCAPE = [(150, 168, 170), (176, 180, 164), (72, 104, 112), (96, 128, 132), (186, 168, 124), (210, 150, 84)]  # sky, haze, sea, swell, sand, sun
PRINT_BACK = (204, 196, 176)  # the torn print's pale backing board
DRAPE = [(124, 60, 52), (100, 46, 42), (142, 76, 64), (78, 36, 34)]  # lined drape, its fold, the lit fold, valance shadow
KEY_BOARD = [(112, 82, 54), (84, 60, 40)]  # stained pine board, its edge
BRASS = [(190, 160, 78), (140, 114, 54)]  # hook, its shadow
KEY = (182, 186, 190)
FOB = [(170, 52, 44), (60, 110, 160), (70, 140, 80), (210, 140, 50)]  # red, blue, green, orange plastic fobs
SMOKES_BOARD = [(214, 208, 192), (170, 164, 150), (172, 40, 36)]  # white price board, its edge, red header
PACKS = [((178, 42, 38), (226, 222, 210)), ((54, 84, 150), (226, 222, 210)), ((60, 132, 84), (206, 220, 200))]  # (lid, body)
PRICE_TAG = (230, 196, 70)
ICE = [(56, 98, 168), (40, 70, 128), (222, 236, 246), (156, 200, 232)]  # sign blue, its edge, white lettering, frost
LINEN = [(218, 206, 178), (202, 190, 162)]  # cream linen, its weave
STITCH = [(168, 44, 42), (70, 120, 64)]  # red thread, green thread
STITCH_FRAME = [(120, 88, 58), (86, 62, 40)]  # plain wood frame, its shadow edge
GUN_RACK = [(112, 80, 52), (80, 56, 36)]  # peg block, its shadow
GUN_STEEL = [(84, 88, 96), (46, 48, 54), (128, 132, 140)]  # barrel, the lower barrel, receiver highlight
WALNUT = [(110, 64, 36), (82, 46, 26), (60, 34, 20)]  # stock, its grain, the butt plate
PLANK = [(112, 84, 56), (150, 116, 78), (66, 50, 34), (104, 78, 52)]  # door board, batten and brace, seam/shadow, grain
IRON = [(52, 50, 50), (92, 90, 88)]  # strap iron, its lit edge
CORK = [(170, 126, 80), (148, 106, 64), (190, 148, 100), (126, 90, 54)]  # cork, its speckle, an unfaded patch, a pin hole
CORK_FRAME = [(98, 70, 46), (70, 50, 32)]  # wood frame, its shadow edge
NOTICE = [(222, 216, 200), (190, 182, 164)]  # white notice paper, its torn / shadowed edge
CLOSURE_RED = (172, 46, 38)
DANGER = [(214, 150, 58), (70, 136, 64), (220, 196, 64), (180, 50, 38), (40, 36, 34)]  # card, green, yellow, red, the needle
MUG = [(118, 112, 104), (82, 76, 70)]  # the flyer's grey photo, the face in it
PINS = [(200, 52, 44), (60, 100, 176), (214, 186, 60)]  # red, blue, yellow push-pins
CHROME = [(206, 210, 214), (150, 156, 164), (98, 102, 112)]  # lit chrome, its rail, the shadowed jamb
MENU = [(36, 34, 38), (214, 210, 198), (196, 64, 56), (200, 176, 92)]  # felt board, letters, red header, prices
STAINLESS = [(168, 172, 176), (140, 144, 150), (110, 114, 120), (190, 194, 198)]  # leaf, brushed streak, edge, glint
FREEZER = [(176, 182, 186), (128, 134, 140), (84, 88, 96), (226, 236, 242)]  # insulated jamb, its bevel, gasket, frost
SPRAY = [(158, 42, 36), (118, 32, 30)]  # sprayed red, its drip
NIGHT = [(12, 14, 22), (24, 28, 40), (70, 78, 98)]  # the dark outside, its dim rim, a far glint
TARP = [(54, 92, 150), (40, 70, 118), (82, 122, 178)]  # blue tarp, its fold shadow, the lit fold
NET = [(74, 68, 58), (54, 50, 44)]  # tarred twine, the knot / shadow
FLOAT = [(190, 118, 60), (214, 196, 148)]  # orange float, cream cork
ROD = [(70, 56, 40), (164, 136, 92), (40, 40, 44), (176, 178, 182)]  # blank, cork grip, reel, line / guides
LANTERN = [(62, 58, 54), (98, 92, 84), (150, 118, 62), (214, 196, 150), (118, 82, 50)]  # iron, lit iron, sooty globe, glint, tank
RING = [(214, 208, 196), (176, 62, 48), (140, 134, 124)]  # white quarter, red quarter, the inner shadow
FUR = [(134, 98, 64), (104, 74, 48), (72, 50, 32), (196, 182, 158)]  # hide, its shadow, the dark muzzle, the pale throat
CAGE_STEEL = [(64, 66, 72), (150, 154, 162), (110, 114, 122)]  # latch post, its lit edge, a rail
PADLOCK = [(186, 156, 70), (132, 108, 50), (170, 174, 180)]  # brass body, its shadow, the steel shackle
GUN_SIGN = [(168, 40, 36), (124, 28, 26), (226, 220, 206), (36, 34, 32)]  # red board, its edge, white lettering, the crosshair


def face_span(cell, x):
    """The face pixels of column `x`, as (top, bottom) inclusive, or None."""
    ys = [y for y in range(T) if cell.c[y, x] == FACE]
    return (ys[0], ys[-1]) if ys else None


def face_box(cell):
    """The widest rectangle of pure face the cell offers: (x0, x1, y0, y1) inclusive."""
    spans = {x: face_span(cell, x) for x in range(T)}
    xs = [x for x, s in spans.items() if s]
    x0, x1 = min(xs), max(xs)
    y0 = max(spans[x][0] for x in range(x0, x1 + 1) if spans[x])
    y1 = min(spans[x][1] for x in range(x0, x1 + 1) if spans[x])
    return x0, x1, y0, y1


def put(img, cell, x, y, colour):
    if 0 <= x < T and 0 <= y < T and cell.c[y, x] == FACE:
        img[y, x] = (*colour, 255)


def rect(img, cell, x0, y0, x1, y1, colour):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            put(img, cell, x, y, colour)


def window(img, cell, kind):
    """An 8x6 window decal, centred high on the face: frame, then boards, curtains or dark glass."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 11
    y0 = by0 + 1
    y1 = min(y0 + 5, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, FRAME)
    gx0, gy0, gx1, gy1 = x0 + 1, y0 + 1, x1 - 1, y1 - 1
    rect(img, cell, gx0, gy0, gx1, gy1, GLASS_DARK)
    if kind == 'dark':
        put(img, cell, gx0 + 1, gy0 + 1, GLASS_GLINT)
        put(img, cell, gx1 - 1, gy1 - 1, GLASS_GLINT)
    elif kind == 'curtain':
        for y in range(gy0, gy1 + 1):
            for x in (gx0, gx0 + 1, gx1 - 1, gx1):
                put(img, cell, x, y, CURTAIN[(x + y) % 2])
        for x in range(gx0, gx1 + 1):
            put(img, cell, x, gy0, CURTAIN[x % 2])
    elif kind == 'boarded':
        for x in range(gx0, gx1 + 1):
            put(img, cell, x, gy0 + (x - gx0) % 3, BOARD[0])
            put(img, cell, x, gy1 - (x - gx0) % 3, BOARD[1])
    # Mullion cross on anything not boarded over.
    if kind != 'boarded':
        mx = (gx0 + gx1) // 2
        my = (gy0 + gy1) // 2
        for y in range(gy0, gy1 + 1):
            put(img, cell, mx, y, FRAME)
        for x in range(gx0, gx1 + 1):
            put(img, cell, x, my, FRAME)


def poster(img, cell, seed):
    """A 7-wide aged poster, header band, text dashes, one lifted corner."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 10
    y0 = by0 + 1
    y1 = min(y0 + 6, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, PAPER)
    for x in range(x0, x1 + 1):
        put(img, cell, x, y0, PAPER_EDGE)
        put(img, cell, x, y1, PAPER_EDGE)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y0 + 2, INK)  # header band
    for y in range(y0 + 4, y1, 2):  # text lines, raggedly ended
        rect(img, cell, x0 + 1, y, x1 - 2 - ihash('line', seed, y) % 2, y, INK)
    put(img, cell, x1, y1, FRAME)  # the lifted corner's shadow
    put(img, cell, x1 - 1, y1, PAPER_EDGE)


def vent(img, cell):
    """A 6x4 slatted vent low on the wall, above the baseboard."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 5, 10
    y1 = by1 - 2
    y0 = max(by0, y1 - 3)
    rect(img, cell, x0, y0, x1, y1, VENT_METAL)
    for y in range(y0 + 1, y1, 2):
        rect(img, cell, x0 + 1, y, x1 - 1, y, VENT_SLAT)


def stain(img, cell, seed):
    """Water/grime streaks running down from the top of the face, fading as they run. Columns 0-1 and
    14-15 are left alone so a stained piece still joins its neighbours seamlessly."""
    for x in range(2, T - 2):
        r = ihash('stain', seed, x) % 6
        if r > 1:
            continue
        length = 4 + ihash('len', seed, x) % 6
        depth = 0
        for y in range(T):
            if cell.c[y, x] != FACE:
                continue
            if depth >= length:
                break
            k = 0.72 + 0.2 * depth / length if r == 0 else 0.82 + 0.12 * depth / length
            img[y, x] = (*shade(tuple(int(v) for v in img[y, x][:3]), k), 255)
            depth += 1


def pipe(img, cell):
    """A vertical riser pipe the full height of the face, flanged, with a red valve wheel. Runs off
    the face's top and bottom so stacked tall-wall cells continue it unbroken."""
    bx0, bx1, by0, by1 = face_box(cell)
    x = 11
    for y in range(by0, by1 + 1):
        put(img, cell, x, y, PIPE[0])
        put(img, cell, x + 1, y, PIPE[1])
        put(img, cell, x + 2, y, PIPE[2])
    # A flange band every 8 rows of face depth, then the valve on the 1-high and fill cells only.
    for y in range(by0, by1 + 1):
        if (y - by0) % 8 == 3:
            for dx in range(-1, 4):
                put(img, cell, x + dx, y, PIPE[2] if dx in (-1, 3) else PIPE[1])
    if not cell.name.startswith('face_end'):
        # The valve: a 3x3 wheel rim, hollow, on a stem out of the pipe's west side.
        vx, vy = x - 3, by0 + 5
        put(img, cell, x - 1, vy, PIPE[2])
        for dx, dy in ((-1, -1), (0, -1), (1, -1), (-1, 0), (1, 0), (-1, 1), (0, 1), (1, 1)):
            put(img, cell, vx + dx, vy + dy, VALVE)
        put(img, cell, vx, vy, PIPE[2])


def calendar(img, cell):
    """A wall calendar: red header, month grid, days crossed off — the 'Day 20' intro prop."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 5, 10
    y0 = by0 + 1
    y1 = min(y0 + 7, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, CAL_PAGE)
    rect(img, cell, x0, y0, x1, y0 + 1, CAL_HEAD)
    for y in range(y0 + 3, y1 + 1, 2):
        for x in range(x0 + 1, x1, 2):
            put(img, cell, x, y, CAL_GRID)
    for x, y in ((x0 + 1, y0 + 3), (x0 + 3, y0 + 3), (x0 + 1, y0 + 5)):
        put(img, cell, x, y, CAL_MARK)
    put(img, cell, (x0 + x1) // 2, y0 - 1, FRAME)  # the nail


def blood_symbol(img, cell, seed):
    """A daubed symbol in dried blood — a circle struck through, with drips (the scientist's mark)."""
    bx0, bx1, by0, by1 = face_box(cell)
    cx, cy = 8, by0 + 4
    ring = [(-2, -2), (-1, -3), (0, -3), (1, -3), (2, -2), (3, -1), (3, 0), (3, 1), (2, 2), (1, 3), (0, 3),
            (-1, 3), (-2, 2), (-3, 1), (-3, 0), (-3, -1)]
    for dx, dy in ring:
        put(img, cell, cx + dx, cy + dy, BLOOD[(dx + dy) % 2])
    for d in range(-3, 4):
        put(img, cell, cx + d, cy + d, BLOOD[0])
    for dx in (-2, 1, 3):
        n = 2 + ihash('drip', seed, dx) % 4
        for dy in range(n):
            put(img, cell, cx + dx, cy + 3 + dy if dx != 3 else cy + 1 + dy, BLOOD[1])


def wall_map(img, cell):
    """A pinned area map: land, a road, a river, red pins — readable plot exposition."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 2, 13
    y0 = by0 + 1
    y1 = min(y0 + 6, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, FRAME)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 1, MAP_PAPER)
    for y in range(y0 + 1, y1):
        for x in range(x0 + 1, x1):
            if ihash('land', x // 3, y // 2) % 3 == 0:
                put(img, cell, x, y, MAP_LAND)
    for x in range(x0 + 1, x1):
        put(img, cell, x, y0 + 1 + (x // 3) % (y1 - y0 - 1), MAP_ROAD)
    for x, y in ((x0 + 3, y0 + 2), (x1 - 3, y1 - 2), (x0 + 7, y0 + 3)):
        put(img, cell, x, y, MAP_PIN)


def crack(img, cell, seed):
    """A hairline plaster crack wandering down the face, kept off the joining columns."""
    bx0, bx1, by0, by1 = face_box(cell)
    x = 4 + ihash('crack', seed) % 8
    for y in range(by0, by1):
        if ihash('step', seed, y) % 3 == 0:
            x = max(3, min(12, x + (1 if ihash('dir', seed, y) % 2 else -1)))
        if cell.c[y, x] == FACE:
            img[y, x] = (*shade(tuple(int(v) for v in img[y, x][:3]), CRACK[0]), 255)
        if cell.c[y, x + 1] == FACE:
            img[y, x + 1] = (*shade(tuple(int(v) for v in img[y, x + 1][:3]), CRACK[1]), 255)


def checklist(img, cell, seed):
    """A prepper's clipboard: metal clip, ruled list, every line ticked off in green."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 5, 10
    y0 = by0 + 1
    y1 = min(y0 + 8, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, CLIPBOARD)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 1, PAPER)
    rect(img, cell, x0 + 2, y0, x1 - 2, y0, VENT_METAL)
    for y in range(y0 + 2, y1 - 1, 2):
        put(img, cell, x0 + 1, y, TICK)
        rect(img, cell, x0 + 2, y, x1 - 1 - ihash('item', seed, y) % 2, y, INK)


def tally_marks(img, cell, seed):
    """Days counted in charcoal: a struck group of five, then a second group never finished."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0 = by0 + 1
    for x in (4, 6, 8, 10):
        for y in range(y0 + ihash('top', seed, x) % 2, y0 + 4):
            put(img, cell, x, y, CHARCOAL)
    for x in range(3, 12):
        put(img, cell, x, y0 + 3 - (x - 3) * 3 // 8, CHARCOAL)
    for x in (4, 6, 8):
        for y in range(y0 + 5, min(y0 + 9, by1) - ihash('short', seed, x) % 2):
            put(img, cell, x, y, CHARCOAL)


def last_words(img, cell, seed):
    """A dying hand's scrawl in dried blood: shaky lines that shorten, the last trailing off down the wall."""
    bx0, bx1, by0, by1 = face_box(cell)
    y = by0 + 1
    for x0, x1 in ((3, 12), (3, 10), (4, 7)):
        for x in range(x0, x1 + 1):
            if ihash('gap', seed, x, y) % 5 == 0:
                continue
            put(img, cell, x, y + ihash('jit', seed, x, y) % 2, SCRAWL)
        y += 3
    x, y = 8, y - 3
    while y < by1:
        y += 1
        x += ihash('drag', seed, y) % 2
        put(img, cell, x, y, SCRAWL)


def bare_outline(img, cell, seed):
    """Where something hung and was taken: a paler unfaded patch, a grime ring, the nail, a torn scrap."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 11
    y0 = by0 + 1
    y1 = min(y0 + 6, by1 - 1)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if cell.c[y, x] == FACE:
                edge = x in (x0, x1) or y in (y0, y1)
                img[y, x] = (*shade(tuple(int(v) for v in img[y, x][:3]), 0.8 if edge else 1.12), 255)
    put(img, cell, (x0 + x1) // 2, y0 - 1, FRAME)
    corner = ihash('scrap', seed) % 2
    put(img, cell, x1 - 1 if corner else x0 + 1, y0 + 1, PAPER_EDGE)


def empty_brackets(img, cell, seed):
    """A stripped rack: two bare shelf brackets, the clean stripe where the shelf sat, empty screw holes."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0 = by0 + 2
    for x in range(4, 12):
        put(img, cell, x, y0 - 1, shade(tuple(int(v) for v in img[y0 - 1, x][:3]), 1.1))
    for x, inward in ((3, 1), (12, -1)):
        rect(img, cell, x, y0, x, y0 + 3, VENT_SLAT)
        put(img, cell, x + inward, y0, VENT_SLAT)
        put(img, cell, x + 2 * inward, y0, VENT_SLAT)
        put(img, cell, x + inward, y0 + 1, FRAME)
        put(img, cell, x, y0 + 4, FRAME)
    for x in range(5, 11, 2):
        if ihash('hole', seed, x) % 3:
            put(img, cell, x, y0 + 4, FRAME)


def frame(img, cell, x0, y0, x1, y1, skew=0):
    """A framed photo: wood frame, a faded print of two figures on a horizon, hung on a nail. `skew`
    shifts each pair of rows one pixel, for a frame knocked crooked."""
    def at(x, y):
        return x + ((y - y0) // 2) * skew
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            edge = x in (x0, x1) or y in (y0, y1)
            if edge:
                colour = PHOTO_FRAME[1] if x == x1 or y == y1 else PHOTO_FRAME[0]
            else:
                colour = PHOTO[0] if y < (y0 + y1) // 2 else PHOTO[2]
                if x in (x0 + 1 + (x1 - x0) // 3, x1 - 1 - (x1 - x0) // 3) and y >= y0 + 2:
                    colour = PHOTO[1]  # the figures
            put(img, cell, at(x, y), y, colour)
    put(img, cell, at((x0 + x1) // 2, y0), y0 - 1, FRAME)


def photo_frame(img, cell, crooked):
    """Framed family photos: a big one and a small one beside it — or, crooked, the big one knocked
    askew with its glass cracked and the small one gone, only its nail and an unfaded patch left."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0 = by0 + 1
    if not crooked:
        frame(img, cell, 3, y0, 8, min(y0 + 5, by1 - 2))
        frame(img, cell, 10, y0 + 1, 13, min(y0 + 4, by1 - 2))
        put(img, cell, 5, y0 + 1, PHOTO_GLINT)
        return
    frame(img, cell, 3, y0, 8, min(y0 + 5, by1 - 2), skew=1)
    for d in range(4):
        put(img, cell, 4 + d + (d // 2), y0 + 1 + d, PHOTO_GLINT)  # the cracked glass
    for y in range(y0 + 1, min(y0 + 5, by1 - 1)):
        for x in range(10, 14):
            if cell.c[y, x] == FACE:
                img[y, x] = (*shade(tuple(int(v) for v in img[y, x][:3]), 1.1), 255)
    put(img, cell, 11, y0, FRAME)


def light_switch(img, cell):
    """An almond toggle-switch plate at shoulder height, by where a door would be."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, y0 = 11, by0 + 3
    rect(img, cell, x0, y0, x0 + 2, y0 + 3, SWITCH_PLATE[0])
    for y in range(y0, y0 + 4):
        put(img, cell, x0 + 2, y, SWITCH_PLATE[1])
    rect(img, cell, x0, y0 + 3, x0 + 2, y0 + 3, SWITCH_PLATE[1])
    put(img, cell, x0 + 1, y0 + 1, SWITCH_SLOT)


def outlet(img, cell):
    """A wall outlet low on the wall, just above the baseboard: plate and its two sockets."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, y1 = 3, by1 - 3
    y0 = max(by0, y1 - 3)
    rect(img, cell, x0, y0, x0 + 2, y1, SWITCH_PLATE[0])
    for y in range(y0, y1 + 1):
        put(img, cell, x0 + 2, y, SWITCH_PLATE[1])
    put(img, cell, x0 + 1, y0 + 1, SWITCH_SLOT)
    put(img, cell, x0 + 1, y1 - 1, SWITCH_SLOT)


def door_trim(img, cell):
    """An interior door frame's wood casing down the face at the cut end of a band — the jamb beside a
    doorway — floor to cap: bevel at the edge, the casing, a shadow line on the wall inward of it."""
    east = 'east' in cell.name
    cols = [x for x in range(T) if face_span(cell, x)]
    cols = sorted(cols, reverse=east)[:3]
    for colour, x in zip((CASING[1], CASING[0]), cols):
        top, bottom = face_span(cell, x)
        for y in range(top, bottom + 1):
            put(img, cell, x, y, colour)
    top, bottom = face_span(cell, cols[2])
    for y in range(top, bottom + 1):
        if cell.c[y, cols[2]] == FACE:
            img[y, cols[2]] = (*shade(tuple(int(v) for v in img[y, cols[2]][:3]), 0.78), 255)


def emergency_poster(img, cell, seed):
    """A taped-up TORNADO SAFETY poster: red header band, a funnel cloud, the supply checklist beside it."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 3, 12
    y0 = by0 + 1
    y1 = min(y0 + 8, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, PAPER)
    rect(img, cell, x0, y1, x1, y1, PAPER_EDGE)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y0 + 2, ALERT)
    for x in range(x0 + 2, x1 - 1, 2):
        put(img, cell, x, y0 + 1 + ihash('head', seed, x) % 2, PAPER)  # the header's lettering
    fx = x0 + 1
    for dy, (a, b) in enumerate(((0, 3), (1, 3), (1, 2), (2, 2))):
        for x in range(fx + a, fx + b + 1):
            put(img, cell, x, y0 + 4 + dy, FUNNEL[(x + dy) % 2])
    for y in range(y0 + 4, y1, 2):
        put(img, cell, x0 + 5, y, TICK)
        rect(img, cell, x0 + 6, y, x1 - 1 - ihash('item', seed, y) % 2, y, INK)
    for x in (x0, x1):
        put(img, cell, x, y0, TAPE)


def shelter_sign(img, cell):
    """The yellow-and-black shelter sign: a black disc on yellow, three yellow wedges pointing down."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 11
    y0 = by0 + 1
    y1 = min(y0 + 7, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, SIGN_YELLOW[0])
    rect(img, cell, x0, y1, x1, y1, SIGN_YELLOW[1])
    rect(img, cell, x1, y0, x1, y1, SIGN_YELLOW[1])
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    for y in range(y0 + 1, y1):
        for x in range(x0 + 1, x1):
            if (x - cx) ** 2 + (y - cy) ** 2 <= 7.5:
                put(img, cell, x, y, SIGN_BLACK)
    mx, my = int(cx), int(cy)
    for x, y in ((mx - 1, my - 1), (mx, my - 1), (mx - 1, my), (mx + 1, my - 1), (mx + 2, my - 1), (mx + 2, my),
                 (mx, my + 1), (mx + 1, my + 1), (mx, my + 2), (mx + 1, my + 2)):
        put(img, cell, x, y, SIGN_YELLOW[0])
    put(img, cell, (x0 + x1) // 2, y0 - 1, FRAME)


def root_strand(img, cell, x, y0, y1, seed, key, thick=True):
    """One root wandering down from (x, y0) to y1, kept off the joining columns: pale-banded body, its
    shadow east of it, now and then a hair off its west side."""
    for y in range(y0, y1 + 1):
        if y > y0 and ihash(key, seed, y) % 3 == 0:
            x = max(3, min(11, x + (1 if ihash('dir', key, seed, y) % 2 else -1)))
        put(img, cell, x, y, ROOT[0] if (y - y0) % 3 == 0 else ROOT[1])
        if thick:
            put(img, cell, x + 1, y, ROOT[2])
        if ihash('hair', key, seed, y) % 5 == 0:
            put(img, cell, x - 1, y + 1, ROOT[1])
    put(img, cell, x, y1 + 1, ROOT[0])  # the pale growing tip


def root_tendrils(img, cell, seed):
    """Roots broken through the shoring: a crumbled hole high on the face, two roots out of it snaking
    down the lagging, and a lone thin one squeezed out between the boards further along."""
    bx0, bx1, by0, by1 = face_box(cell)
    hx, hy = 5 + ihash('hole', seed) % 2, by0 + 1
    rect(img, cell, hx - 1, hy, hx + 2, hy + 1, ROOT_HOLE[0])
    for dx, dy in ((-2, 0), (-1, -1), (3, 1), (2, 2), (0, 2), (3, 0)):
        put(img, cell, hx + dx, hy + dy, ROOT_HOLE[1])
    root_strand(img, cell, hx, hy + 1, min(by1 - 2, hy + 9), seed, 'a')
    root_strand(img, cell, hx + 2, hy + 2, min(by1 - 3, hy + 5), seed, 'b')
    root_strand(img, cell, 11, by0, min(by1 - 3, by0 + 4), seed, 'c', thick=False)


def root_tendrils_hanging(img, cell, seed):
    """Fine roots hanging from under the cap: a dark matted fringe along the face top, strands of
    uneven length dangling from it with pale tips, and a cobweb strung in its west corner."""
    bx0, bx1, by0, by1 = face_box(cell)
    for x in range(3, 13):
        put(img, cell, x, by0, ROOT[2])
        if ihash('mat', seed, x) % 2:
            put(img, cell, x, by0 + 1, ROOT[1 + ihash('knot', seed, x) % 2])
    for x in range(6, 13):
        if ihash('hang', seed, x) % 3 == 0:
            continue
        n = 2 + ihash('len', seed, x) % 6
        xx = x
        for d in range(n):
            y = by0 + 1 + d
            if y >= by1 - 1:
                break
            if d and ihash('sway', seed, x, d) % 4 == 0:
                xx = max(3, min(12, xx + (1 if ihash('way', seed, x, d) % 2 else -1)))
            put(img, cell, xx, y, ROOT[0] if d == n - 1 else ROOT[1])
    for x, y in ((3, 1), (4, 2), (5, 3), (6, 4), (3, 3), (4, 4), (5, 1), (6, 2), (7, 1), (3, 5), (4, 6)):
        if cell.c[by0 + y, x] == FACE:
            c = tuple(int(v) for v in img[by0 + y, x][:3])
            img[by0 + y, x] = (*((a + b) // 2 for a, b in zip(c, COBWEB)), 255)


def window_blinds(img, cell, seed, broken):
    """A small trailer window in an aluminium frame, venetian blinds drawn shut: headrail, slats with a
    shadow line between each, the tilt wand hanging past the sill. Broken: slats torn out of the middle
    onto dark glass, one dangling askew across the hole, another kinked, the wand gone."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 11
    y0 = by0 + 1
    y1 = min(y0 + 6, by1 - 3)
    rect(img, cell, x0, y0, x1, y1, VENT_METAL)
    gx0, gy0, gx1, gy1 = x0 + 1, y0 + 1, x1 - 1, y1 - 1
    rect(img, cell, gx0, gy0, gx1, gy0, BLIND[2])
    for y in range(gy0 + 1, gy1 + 1):
        rect(img, cell, gx0, y, gx1, y, BLIND[(y - gy0 + 1) % 2])
    if not broken:
        put(img, cell, gx1, y1 + 1, BLIND[2])
        put(img, cell, gx1, y1 + 2, BLIND[2])
        return
    hx = gx0 + ihash('tear', seed) % 2
    rect(img, cell, hx, gy0 + 1, hx + 3, gy1, GLASS_DARK)
    put(img, cell, hx + 3, gy0 + 1, GLASS_GLINT)
    for d in range(4):
        put(img, cell, hx + d, gy0 + 1 + d * (gy1 - gy0 - 1) // 3, BLIND[0])
    kx = gx1
    put(img, cell, kx, gy0 + 1, BLIND[1])
    put(img, cell, kx, gy0 + 2, BLIND[0])
    put(img, cell, gx0, y1 + 1, BLIND[0])  # a slat dropped below the sill
    put(img, cell, gx0 + 1, y1 + 1, BLIND[1])


def ceiling_sag(img, cell, seed):
    """Water stain where the ceiling sags: a bowl of brown blooming down from under the cap, deepest
    mid-cell, edged with a darker tide line, the bowed ceiling's shadow along the face top, and a drip
    or two run down from the bottom. Columns 0-1 and 14-15 stay plain so the piece joins seamlessly."""
    bx0, bx1, by0, by1 = face_box(cell)
    cx = 7.5 + (ihash('sag', seed) % 3 - 1) * 0.5

    def tint(x, y, k):
        if 0 <= y < T and cell.c[y, x] == FACE:
            img[y, x] = (*(max(0, min(255, int(c * f))) for c, f in zip(img[y, x][:3], k)), 255)

    bottom = {}
    for x in range(2, T - 2):
        depth = int(round(5.5 - (x - cx) ** 2 / 5 + (ihash('edge', seed, x) % 3 - 1) * 0.6))
        if depth <= 0:
            continue
        bottom[x] = by0 + depth
        for y in range(by0, by0 + depth):
            tint(x, y, SAG[0] if y > by0 + depth // 2 else tuple(f * 0.92 for f in SAG[0]))
        if ihash('tide', seed, x) % 3:
            tint(x, by0 + depth, SAG[1])
        if abs(x - cx) < 2.5:
            tint(x, by0, (0.8, 0.8, 0.8))
    for x in (int(cx) - 1 - ihash('d1', seed) % 2, int(cx) + 2):
        if x in bottom:
            for d in range(1, 2 + ihash('drip', seed, x) % 3):
                tint(x, bottom[x] + d, SAG[0])


def window_shuttered(img, cell):
    """A small four-pane cabin window opened between two plank shutters — battened, a Z brace — over
    a plank sill with its shadow under it."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 5, 10
    y0 = by0 + 1
    y1 = min(y0 + 5, by1 - 2)
    rect(img, cell, x0, y0, x1, y1, FRAME)
    gx0, gy0, gx1, gy1 = x0 + 1, y0 + 1, x1 - 1, y1 - 1
    rect(img, cell, gx0, gy0, gx1, gy1, GLASS_DARK)
    put(img, cell, gx0, gy0, GLASS_GLINT)
    mx, my = (gx0 + gx1) // 2, (gy0 + gy1) // 2
    rect(img, cell, mx, gy0, mx, gy1, FRAME)
    rect(img, cell, gx0, my, gx1, my, FRAME)
    for sx0, outer in ((2, 2), (11, 13)):
        rect(img, cell, sx0, y0, sx0 + 2, y1, SHUTTER[0])
        rect(img, cell, outer, y0, outer, y1, SHUTTER[2])
        for y in (y0 + 1, y1 - 1):
            rect(img, cell, sx0, y, sx0 + 2, y, SHUTTER[1])
        put(img, cell, sx0 + 1, (y0 + y1) // 2, SHUTTER[1])
    rect(img, cell, x0 - 1, y1 + 1, x1 + 1, y1 + 1, SILL)
    for x in range(x0 - 1, x1 + 2):
        if y1 + 2 < T and cell.c[y1 + 2, x] == FACE:
            img[y1 + 2, x] = (*shade(tuple(int(v) for v in img[y1 + 2, x][:3]), 0.72), 255)


def antlers(img, cell):
    """A mounted rack of antlers on a shield-shaped wood plaque: two beams sweeping up and out, a tine
    off each, pale bone tips, shadowed undersides."""
    bx0, bx1, by0, by1 = face_box(cell)
    y = by0
    rect(img, cell, 6, y + 4, 9, y + 7, PLAQUE[0])
    rect(img, cell, 9, y + 4, 9, y + 7, PLAQUE[1])
    rect(img, cell, 6, y + 7, 9, y + 7, PLAQUE[1])
    rect(img, cell, 7, y + 8, 8, y + 8, PLAQUE[1])
    left = [((6, 3), 1), ((5, 2), 1), ((4, 2), 2), ((3, 1), 1), ((2, 0), 0), ((5, 1), 1), ((5, 0), 0),
            ((4, 3), 2), ((7, 4), 1), ((7, 3), 1)]
    for (x, dy), tone in left:
        put(img, cell, x, y + dy, ANTLER[tone])
        put(img, cell, T - 1 - x, y + dy, ANTLER[tone])


def fireplace(img, cell, seed):
    """A fieldstone fireplace built into the wall: chimney breast rising to the cap, a plank mantel
    across it, the firebox's arched opening with a bed of dying embers, a hearthstone at its foot."""
    bx0, bx1, by0, by1 = face_box(cell)
    ym = by0 + 2
    fy0 = max(ym + 2, by1 - 5)

    def stone(x, y, yb):
        row = (y - yb) // 3
        off = ihash('bond', seed, row) % 4
        if (y - yb) % 3 == 2 or (x + off) % 4 == 0:
            return STONE_MORTAR
        return FIELDSTONE[ihash('stone', seed, row, (x + off) // 4) % len(FIELDSTONE)]

    for y in range(by0, by1 + 1):
        for x in range(2, 14):
            if y < ym and not 4 <= x <= 11:
                continue
            edge = x in (2, 13) or (y < ym and x in (4, 11))
            put(img, cell, x, y, shade(STONE_MORTAR, 0.8) if edge else stone(x, y, by0))
    rect(img, cell, 1, ym, 14, ym, MANTEL[0])
    rect(img, cell, 2, ym + 1, 13, ym + 1, MANTEL[1])
    rect(img, cell, 5, fy0, 10, by1 - 1, FIREBOX)
    put(img, cell, 5, fy0, shade(STONE_MORTAR, 0.8))
    put(img, cell, 10, fy0, shade(STONE_MORTAR, 0.8))
    for x in range(6, 10):
        put(img, cell, x, by1 - 1, EMBER[ihash('coal', seed, x) % 2])
    put(img, cell, 7 + ihash('glow', seed) % 2, by1 - 2, EMBER[2])
    for x in range(2, 14):
        put(img, cell, x, by1, STONE_MORTAR if x % 5 == 0 else FIELDSTONE[2])


def pegboard(img, cell, empty):
    """A pegboard of hardboard punched every 2px, its tools — hammer, open-end wrench, screwdriver —
    hung on pegs inside the outlines painted round them. Empty: the tools gone, only the outlines and
    one bent peg left."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 2, 13
    y0 = by0 + 1
    y1 = min(y0 + 7, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, PEGBOARD[0])
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if x in (x0, x1) or y in (y0, y1):
                put(img, cell, x, y, PEGBOARD[1])
            elif (x - x0) % 2 == 0 and (y - y0) % 2 == 0:
                put(img, cell, x, y, PEGBOARD[2])
    t = {}
    for x in range(x0 + 2, x0 + 5):
        t[(x, y0 + 2)] = TOOL_STEEL[0] if x < x0 + 4 else TOOL_STEEL[1]  # hammer head
    for y in range(y0 + 3, y1 - 1):
        t[(x0 + 3, y)] = TOOL_GRIP[0] if y >= y0 + 4 else TOOL_STEEL[1]
    wx = x0 + 6
    t[(wx - 1, y0 + 2)] = t[(wx + 1, y0 + 2)] = TOOL_STEEL[0]  # wrench jaw
    t[(wx - 1, y0 + 3)] = t[(wx, y0 + 3)] = t[(wx + 1, y0 + 3)] = TOOL_STEEL[1]
    for y in range(y0 + 4, y1 - 1):
        t[(wx, y)] = TOOL_STEEL[0]
    sx = x0 + 9
    for y in range(y0 + 2, y0 + 4):
        t[(sx, y)] = TOOL_GRIP[1]
        t[(sx + 1, y)] = shade(TOOL_GRIP[1], 0.8)
    for y in range(y0 + 4, y1 - 1):
        t[(sx, y)] = TOOL_STEEL[0]
    for (x, y) in t:
        for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            n = (x + dx, y + dy)
            if n not in t and x0 < n[0] < x1 and y0 < n[1] < y1:
                put(img, cell, *n, TOOL_MARK)
    if empty:
        put(img, cell, wx, y0 + 1, TOOL_STEEL[1])  # a bent peg where the wrench hung
        put(img, cell, wx + 1, y0 + 2, TOOL_STEEL[1])
        return
    for (x, y), colour in t.items():
        put(img, cell, x, y, colour)


def rollup_door(img, cell, part, seed):
    """One third of a closed sectional roll-up door, seen from inside: steel slats in three ribbed
    sections, the header bar under the cap, the rubber seal along the floor, the lift handle on the
    middle piece, a steel track down each outer end, the odd rust speck."""
    bx0, bx1, by0, by1 = face_box(cell)
    lo = 5 if part == 'west' else 0
    hi = 10 if part == 'east' else T - 1
    for y in range(by0, by1 + 1):
        r = (y - by0 - 1) % 3
        for x in range(lo, hi + 1):
            if y == by0:
                c = TRACK[0]
            elif y == by1:
                c = SEAL
            else:
                c = ROLLUP[1] if r == 0 else ROLLUP[2] if r == 2 else ROLLUP[0]
                if ihash('rust', seed, x, y) % 41 == 0:
                    c = RUST
            put(img, cell, x, y, c)
    if part == 'west':
        rect(img, cell, 3, by0, 3, by1, TRACK[0])
        rect(img, cell, 4, by0, 4, by1, TRACK[1])
    elif part == 'east':
        rect(img, cell, 11, by0, 11, by1, TRACK[1])
        rect(img, cell, 12, by0, 12, by1, TRACK[0])
    else:
        rect(img, cell, 6, by1 - 2, 9, by1 - 2, TRACK[0])  # the lift handle
        put(img, cell, 6, by1 - 3, TRACK[0])
        put(img, cell, 9, by1 - 3, TRACK[0])


def rollup_track(img, cell):
    """The open roll-up door's steel track on the jamb beside the opening, bolted on by two brackets,
    curving back into the ceiling under the cap; on the west jamb the pull rope hangs down it."""
    east = 'end_east' in cell.name
    fx = (lambda x: x) if east else (lambda x: T - 1 - x)
    bx0, bx1, by0, by1 = face_box(cell)
    for y in range(by0, by1 + 1):
        put(img, cell, fx(12), y, shade(tuple(int(v) for v in img[y, fx(12)][:3]), 0.72))
        put(img, cell, fx(13), y, TRACK[1])
        put(img, cell, fx(14), y, TRACK[0])
    for x in range(8, 15):
        put(img, cell, fx(x), by0, TRACK[0])
        put(img, cell, fx(x), by0 + 1, TRACK[1] if x > 8 else TRACK[0])
    for y in (by0 + 3, by1 - 2):
        put(img, cell, fx(11), y, TRACK[0])
        put(img, cell, fx(12), y, TRACK[1])
    if east:
        for y in range(by0 + 2, by1 - 2):
            put(img, cell, 10, y, ROPE[(y - by0) % 2])
        put(img, cell, 10, by1 - 2, ROPE[1])
        put(img, cell, 9, by1 - 2, ROPE[0])


def window_storefront(img, cell, seed, boarded):
    """A full-width plate-glass storefront pane: aluminium head rail and sill, a lit jamb west and a
    shadowed one east (two side by side meet as one mullion), dark glass with diagonal glints and
    grime at its foot. Boarded: plywood sheets nailed over it, a sliver of dark glass above them."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0 = by0 + 1
    y1 = by1 - 2 if cell.name.startswith('wall_run_north') else by1 - 1
    rect(img, cell, 0, y0, T - 1, y0, ALU[1])
    rect(img, cell, 0, y1, T - 1, y1, ALU[0])
    rect(img, cell, 0, y0, 0, y1, ALU[0])
    rect(img, cell, T - 1, y0, T - 1, y1, ALU[2])
    for y in range(y0 + 1, y1):
        for x in range(1, T - 1):
            c = PLATE_GLASS[1] if y == y0 + 1 else PLATE_GLASS[2] if y == y1 - 1 else PLATE_GLASS[0]
            g = x + y - y0
            if g in (6, 7):
                c = PLATE_GLINT[0]
            elif g == 13:
                c = PLATE_GLINT[1]
            put(img, cell, x, y, c)
    if not boarded:
        return
    for y in range(y0 + 2, y1):
        for x in range(1, T - 1):
            c = PLYWOOD[2] if x == 8 else PLYWOOD[1] if ihash('ply', seed, x // 4, y) % 5 == 0 else PLYWOOD[0]
            put(img, cell, x, y, c)
    for x in (2, 6, 10, 14):
        put(img, cell, x, y0 + 2, NAIL)
        put(img, cell, x, y1 - 1, NAIL)


def one_sheet(img, cell, x0, y0, x1, y1, art, title, seed):
    """A movie one-sheet in a black snap frame: title band, a lone figure on the art, credits line."""
    rect(img, cell, x0, y0, x1, y1, SNAP_FRAME)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 1, art)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y0 + 1, title)
    put(img, cell, x0 + 1 + ihash('gap', seed, x0) % (x1 - x0 - 1), y0 + 1, art)
    fx = (x0 + x1) // 2
    for y in range(y0 + 3, y1 - 1):
        put(img, cell, fx, y, SNAP_FRAME)
    put(img, cell, fx + 1, y1 - 2, SNAP_FRAME)
    for x in range(x0 + 1, x1, 2):
        put(img, cell, x, y1 - 1, PAPER_EDGE)


def movie_posters(img, cell, seed):
    """Two framed movie one-sheets side by side — a red horror bill and a blue action one."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0, y1 = by0 + 1, by1 - 2
    for (x0, x1), (art, title) in zip(((2, 7), (9, 14)), ONE_SHEET):
        one_sheet(img, cell, x0, y0, x1, y1, art, title, seed)


def new_releases(img, cell):
    """The NEW RELEASES banner — red, white lettering, a gold starburst — over three tapes face-out."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0 = by0 + 1
    rect(img, cell, 1, y0, 14, y0 + 2, BANNER[0])
    rect(img, cell, 1, y0 + 3, 14, y0 + 3, BANNER[1])
    for x in range(6, 14):
        if x % 3 != 2:
            put(img, cell, x, y0 + 1, PAPER)
    for x, y in ((3, y0), (2, y0 + 1), (3, y0 + 1), (4, y0 + 1), (3, y0 + 2)):
        put(img, cell, x, y, STAR)
    for i, x0 in enumerate((3, 7, 11)):
        rect(img, cell, x0, y0 + 5, x0 + 2, by1 - 2, VHS[0])
        rect(img, cell, x0 + 1, y0 + 6, x0 + 1, by1 - 3, VHS[1 + i])


def pharmacy_cross(img, cell):
    """The green pharmacy cross, lit, on its dark sign box."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1, y0, y1 = 4, 11, by0 + 1, by1 - 2
    rect(img, cell, x0, y0, x1, y1, RX_BOX[0])
    rect(img, cell, x0, y1, x1, y1, RX_BOX[1])
    rect(img, cell, x1, y0, x1, y1, RX_BOX[1])
    my = (y0 + y1) // 2
    rect(img, cell, 7, y0 + 1, 8, y1 - 1, RX_CROSS[0])
    rect(img, cell, x0 + 1, my - 1, x1 - 1, my, RX_CROSS[0])
    rect(img, cell, 7, my - 1, 7, my, RX_CROSS[1])
    put(img, cell, 8, y1 - 1, RX_CROSS[2])
    put(img, cell, x1 - 1, my, RX_CROSS[2])


def health_poster(img, cell, seed):
    """A pharmacy health poster: blue header, a red-and-white capsule, the small print beside it."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1, y0, y1 = 3, 12, by0 + 1, by1 - 2
    rect(img, cell, x0, y0, x1, y1, PAPER)
    rect(img, cell, x0, y1, x1, y1, PAPER_EDGE)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y0 + 2, HEALTH[0])
    for x in range(x0 + 2, x1 - 1, 2):
        put(img, cell, x, y0 + 1 + ihash('head', seed, x) % 2, PAPER)
    rect(img, cell, x0 + 1, y0 + 4, x0 + 2, y0 + 5, HEALTH[1])
    rect(img, cell, x0 + 3, y0 + 4, x0 + 4, y0 + 5, SWITCH_PLATE[0])
    for y in range(y0 + 4, y1, 2):
        rect(img, cell, x0 + 6, y, x1 - 1 - ihash('line', seed, y) % 2, y, INK)
    for x in (x0, x1):
        put(img, cell, x, y0, TAPE)


def neon(img, cell, tubes):
    """Neon tubes {(x, y): colour}: a soft glow on the wall round them, then the tubes."""
    for (x, y), colour in tubes.items():
        for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            n = (x + dx, y + dy)
            if n in tubes or not (0 <= n[0] < T and 0 <= n[1] < T) or cell.c[n[1], n[0]] != FACE:
                continue
            c = tuple(int(v) for v in img[n[1], n[0]][:3])
            img[n[1], n[0]] = (*((a * 4 + b) // 5 for a, b in zip(c, colour)), 255)
    for (x, y), colour in tubes.items():
        put(img, cell, x, y, colour)


def beer_neon(img, cell):
    """A beer neon in the window: a red oval ring round a blue script swash, a yellow underline."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0, y1 = by0 + 1, by0 + 6
    tubes = {}
    for x in range(4, 12):
        tubes[(x, y0)] = NEON[0]
        tubes[(x, y1)] = NEON[0]
    for y in range(y0 + 1, y1):
        tubes[(2 if y in (y0 + 2, y1 - 2) else 3, y)] = NEON[0]
        tubes[(13 if y in (y0 + 2, y1 - 2) else 12, y)] = NEON[0]
    for x in range(5, 11):
        tubes[(x, y0 + 2 + (x % 3 == 0) + (x % 3 == 1))] = NEON[1]
    for x in range(6, 10):
        tubes[(x, y1 + 2)] = NEON[2]
    neon(img, cell, tubes)


def lotto_sign(img, cell):
    """A LOTTO placard: yellow, red header, three numbered balls."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1, y0, y1 = 3, 12, by0 + 1, by1 - 2
    rect(img, cell, x0, y0, x1, y1, LOTTO[0])
    rect(img, cell, x0, y1, x1, y1, LOTTO[1])
    rect(img, cell, x1, y0, x1, y1, LOTTO[1])
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y0 + 2, LOTTO[2])
    for x in range(x0 + 2, x1 - 1, 2):
        put(img, cell, x, y0 + 1, LOTTO[0])
    for i, bx in enumerate((x0 + 1, x0 + 4, x0 + 7)):
        rect(img, cell, bx, y0 + 4, bx + 1, y0 + 5, BALL)
        put(img, cell, bx + 1, y0 + 5, (NEON[0], NEON[1], LOTTO[2])[i])


def employees_only(img, cell):
    """The stock-room doorway: the door casing on the jamb, an EMPLOYEES ONLY plate on the wall beside it."""
    door_trim(img, cell)
    east = 'east' in cell.name
    x0 = 6 if east else 5
    bx0, bx1, by0, by1 = face_box(cell)
    y0 = by0 + 2
    rect(img, cell, x0, y0, x0 + 4, y0 + 2, STAFF_PLATE[0])
    rect(img, cell, x0, y0 + 2, x0 + 4, y0 + 2, STAFF_PLATE[2])
    rect(img, cell, x0 + 1, y0 + 1, x0 + 3, y0 + 1, STAFF_PLATE[1])


def art_cheap(img, cell, seed, crooked):
    """A cheap motel print bolted to the wall: a faded seascape — sky, a low sun, the sea and a strip of
    sand — in a thin gilt frame. Crooked: knocked askew on its one bolt, the print torn from a corner
    down to the pale backing, a crack across the glass."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 2, 12 if crooked else 13
    y0 = by0 + 1
    y1 = min(y0 + 5, by1 - 2)
    sea = y0 + (y1 - y0) // 2 + 1
    px = {}
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if x in (x0, x1) or y in (y0, y1):
                c = GILT[1] if x == x1 or y == y1 else GILT[0]
            elif y < sea - 1:
                c = SEASCAPE[0] if y < sea - 2 else SEASCAPE[1]
            elif y < y1 - 1:
                c = SEASCAPE[3] if (x + y + ihash('swell', seed, y) % 3) % 4 == 0 else SEASCAPE[2]
            else:
                c = SEASCAPE[4]
            px[(x, y)] = c
    px[(x1 - 3, sea - 2)] = SEASCAPE[5]
    px[(x1 - 4, sea - 2)] = SEASCAPE[5]
    if crooked:
        for d in range(3):
            for x in range(x0 + 1, x0 + 1 + 3 - d):
                px[(x, y1 - 1 - d)] = PRINT_BACK  # the torn corner, the backing behind it
        for d in range(4):
            px[(x0 + 4 + d, y0 + 1 + d // 2)] = PHOTO_GLINT
    for (x, y), c in px.items():
        put(img, cell, x + (((y - y0) // 3) if crooked else 0), y, c)
    put(img, cell, (x0 + x1) // 2, y0 - 1, FRAME)


def window_curtain_heavy(img, cell, seed):
    """The motel's picture window behind heavy lined drapes drawn shut: a valance across the top, the
    drapes hanging in deep folds past the sill, a crack of dark glass where they don't quite meet."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 2, 13
    y0 = by0 + 1
    y1 = min(y0 + 6, by1 - 2)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 2, FRAME)
    gap = 7 + ihash('gap', seed) % 2
    for y in range(y0 + 1, y1 + 1):
        for x in range(x0, x1 + 1):
            if x == gap and y < y1 - 1:
                c = GLASS_GLINT if y == y0 + 2 else GLASS_DARK
            elif x in (x0, x1):
                c = DRAPE[1]
            else:
                c = (DRAPE[0], DRAPE[2], DRAPE[0], DRAPE[1])[(x - x0) % 4]
            put(img, cell, x, y, c)
    rect(img, cell, x0, y0, x1, y0, DRAPE[2])
    for x in range(x0, x1 + 1, 2):
        put(img, cell, x, y0 + 1, DRAPE[3])
    for x in range(x0, x1 + 1):
        if y1 + 1 < T and cell.c[y1 + 1, x] == FACE and x % 4 != 0:
            img[y1 + 1, x] = (*shade(tuple(int(v) for v in img[y1 + 1, x][:3]), 0.8), 255)


def key_rack(img, cell, seed, empty):
    """The motel office's key board: a stained pine board, two rows of brass hooks, a key and a
    coloured plastic fob on every hook. Empty: the hooks bare, one torn off, its
    screw hole left."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 2, 13
    y0 = by0 + 1
    y1 = min(y0 + 6, by1 - 2)
    rect(img, cell, x0, y0, x1, y1, KEY_BOARD[0])
    rect(img, cell, x0, y1, x1, y1, KEY_BOARD[1])
    rect(img, cell, x1, y0, x1, y1, KEY_BOARD[1])
    gone = ihash('gone', seed) % 10
    for r, hy in enumerate((y0 + 1, y0 + 4)):
        for i, x in enumerate(range(x0 + 1, x1 - 1, 2)):
            if empty and r * 5 + i == gone:
                put(img, cell, x, hy, KEY_BOARD[1])
                continue
            put(img, cell, x, hy, BRASS[0])
            put(img, cell, x + 1, hy, BRASS[1])
            if empty:
                continue
            put(img, cell, x, hy + 1, KEY)
            put(img, cell, x, hy + 2, FOB[ihash('fob', seed, r, i) % len(FOB)])


def cigarette_ad(img, cell):
    """The kiosk's tobacco price board: a red CIGARETTES header over three packs (red, blue, menthol
    green; flip-top lid, white body, a brand chevron) each on a yellow price tag."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1, y0, y1 = 2, 13, by0 + 1, by1 - 2
    rect(img, cell, x0, y0, x1, y1, SMOKES_BOARD[0])
    rect(img, cell, x0, y1, x1, y1, SMOKES_BOARD[1])
    rect(img, cell, x1, y0, x1, y1, SMOKES_BOARD[1])
    rect(img, cell, x0, y0, x1 - 1, y0 + 1, SMOKES_BOARD[2])
    for x in range(x0 + 1, x1 - 1):
        if x % 3 != 0:
            put(img, cell, x, y0, SMOKES_BOARD[0])
    for i, (lid, body) in enumerate(PACKS):
        px = x0 + 1 + i * 4
        rect(img, cell, px, y0 + 3, px + 2, y0 + 3, lid)
        rect(img, cell, px, y0 + 4, px + 2, y0 + 5, body)
        put(img, cell, px + 1, y0 + 4, lid)
        rect(img, cell, px, y0 + 6, px + 2, y0 + 6, PRICE_TAG)
        put(img, cell, px + 1, y0 + 6, INK)


def ice_cold_sign(img, cell):
    """A blue ICE COLD drinks sign: white lettering in two lines, frost dripping off its lower edge."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1, y0, y1 = 3, 12, by0 + 1, by1 - 3
    rect(img, cell, x0, y0, x1, y1, ICE[0])
    rect(img, cell, x0, y1, x1, y1, ICE[1])
    rect(img, cell, x1, y0, x1, y1, ICE[1])
    for row in (y0 + 1, y0 + 3):
        for x in range(x0 + 1, x1 - 1):
            if x % 3 != 0:
                put(img, cell, x, row, ICE[2])
    for x in range(x0, x1 + 1):
        put(img, cell, x, y0, ICE[3])
        if x % 3 == 1:
            put(img, cell, x, y1 + 1, ICE[3])
        if x % 6 == 4:
            put(img, cell, x, y1 + 2, ICE[3])


def cross_stitch(img, cell, seed, crooked):
    """A framed cross-stitch sampler: cream linen in a plain wood frame, a red stitched heart between
    two rows of green stitched 'lettering'. Crooked: knocked askew on its nail, a crack across the glass
    and a loose thread hanging from the bottom."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 12
    y0 = by0 + 1
    y1 = min(y0 + 7, by1 - 1)
    heart = ((1, 0), (3, 0), (0, 1), (1, 1), (2, 1), (3, 1), (4, 1), (1, 2), (2, 2), (3, 2), (2, 3))
    px = {}
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if x in (x0, x1) or y in (y0, y1):
                px[(x, y)] = STITCH_FRAME[1] if x == x1 or y == y1 else STITCH_FRAME[0]
            else:
                px[(x, y)] = LINEN[(x + y) % 2]
    for x in range(x0 + 1, x1):
        if ihash('word', seed, x) % 4:
            px[(x, y0 + 1)] = STITCH[1]
        if x % 2:
            px[(x, y1 - 1)] = STITCH[1]
    for dx, dy in heart:
        px[(x0 + 2 + dx, y0 + 2 + dy)] = STITCH[0]
    if crooked:
        for d in range(4):
            px[(x0 + 2 + d, y0 + 1 + d)] = PHOTO_GLINT
        px[(x0 + 5, y1 + 1)] = STITCH[0]
        px[(x0 + 5, y1 + 2)] = STITCH[0]
    for (x, y), c in px.items():
        put(img, cell, x + (((y - y0) // 3) if crooked else 0), y, c)
    put(img, cell, (x0 + x1) // 2, y0 - 1, FRAME)


def shotgun_rack(img, cell, empty):
    """A wall gun rack: two wood peg blocks with a cradle lip each, a double-barrel shotgun laid across
    them — dark steel barrels west, a lit receiver, trigger guard, walnut fore-end and dropped stock.
    Empty: the pegs bare, a paler unfaded stripe where the gun hung."""
    bx0, bx1, by0, by1 = face_box(cell)
    gy = by0 + 3
    for px0 in (3, 11):
        rect(img, cell, px0, gy - 2, px0 + 1, gy + 3, GUN_RACK[0])
        rect(img, cell, px0 + 1, gy - 2, px0 + 1, gy + 3, GUN_RACK[1])
        rect(img, cell, px0 - 1, gy + 2, px0 + 2, gy + 2, GUN_RACK[0])
        put(img, cell, px0 - 1, gy + 1, GUN_RACK[0])
        put(img, cell, px0 + 2, gy + 1, GUN_RACK[1])
    if empty:
        for y in (gy, gy + 1):
            for x in range(1, 15):
                if cell.c[y, x] == FACE and not 3 <= x <= 4 and not 11 <= x <= 12:
                    img[y, x] = (*shade(tuple(int(v) for v in img[y, x][:3]), 1.1), 255)
        return
    rect(img, cell, 1, gy, 8, gy, GUN_STEEL[0])
    rect(img, cell, 1, gy + 1, 8, gy + 1, GUN_STEEL[1])
    rect(img, cell, 4, gy + 1, 7, gy + 1, WALNUT[1])
    rect(img, cell, 9, gy, 10, gy + 1, GUN_STEEL[2])
    put(img, cell, 10, gy + 1, GUN_STEEL[0])
    put(img, cell, 9, gy + 2, GUN_STEEL[1])
    put(img, cell, 10, gy + 2, GUN_STEEL[1])
    rect(img, cell, 11, gy, 13, gy, WALNUT[0])
    rect(img, cell, 11, gy + 1, 14, gy + 1, WALNUT[0])
    rect(img, cell, 12, gy + 2, 14, gy + 2, WALNUT[1])
    rect(img, cell, 14, gy, 14, gy + 2, WALNUT[2])
    put(img, cell, 1, gy, GUN_STEEL[2])


def cellar_door(img, cell, seed):
    """The root-cellar door: vertical plank boards in a wood casing, floor to just under the cap, two
    battens and a Z brace across them, a strap-iron hasp and padlock on the latch side."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 2, 13
    rect(img, cell, x0, by0, x1, by0, CASING[0])
    rect(img, cell, x0, by0, x0, by1, CASING[0])
    rect(img, cell, x1, by0, x1, by1, CASING[1])
    for x in (x0 - 1, x1 + 1):
        for y in range(by0, by1 + 1):
            if cell.c[y, x] == FACE:
                img[y, x] = (*shade(tuple(int(v) for v in img[y, x][:3]), 0.78), 255)
    for y in range(by0 + 1, by1 + 1):
        for x in range(x0 + 1, x1):
            c = PLANK[2] if (x - x0) % 3 == 0 else PLANK[0]
            if c == PLANK[0] and ihash('grain', seed, x, y // 4) % 9 == 0:
                c = PLANK[3]
            put(img, cell, x, y, c)
    ya, yb = by0 + 2, by1 - 2
    for y in (ya, yb):
        rect(img, cell, x0 + 1, y, x1 - 1, y, PLANK[1])
        rect(img, cell, x0 + 1, y + 1, x1 - 1, y + 1, PLANK[2])
    rows = yb - ya - 1
    for i in range(rows):
        y = yb - 1 - i
        xa = x0 + 1 + i * (x1 - x0 - 2) // rows
        xb = x0 + 1 + (i + 1) * (x1 - x0 - 2) // rows
        rect(img, cell, xa, y, xb, y, PLANK[1])
        if i:
            put(img, cell, xa, y + 1, PLANK[2])
    hy = by0 + 5
    rect(img, cell, x1 - 4, hy, x1 - 1, hy, IRON[0])
    put(img, cell, x1 - 4, hy - 1, IRON[1])
    rect(img, cell, x1 - 2, hy + 1, x1 - 1, hy + 2, BRASS[0])
    put(img, cell, x1 - 1, hy + 2, BRASS[1])
    put(img, cell, x1 - 2, hy + 1, IRON[0])


def corkboard(img, cell, seed, torn):
    """A cork notice board in a wood frame, three notices pinned on it: a trail closure notice (red
    header, ruled text), a fire danger card (green-yellow-red dial, the needle at red) and a MISSING
    flyer (dark heading, grey photo, a text line). Torn: the closure notice and card torn down — paler
    unfaded patches, a pin left with scraps under it, empty pin holes — the flyer hanging askew by its
    last pin, its free corner dropped past the frame."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 1, 14
    y0 = by0 + 1
    y1 = min(y0 + 6, by1 - 2)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if x in (x0, x1) or y in (y0, y1):
                c = CORK_FRAME[1] if x == x1 or y == y1 else CORK_FRAME[0]
            else:
                c = CORK[1] if ihash('cork', seed, x, y) % 4 == 0 else CORK[0]
            put(img, cell, x, y, c)
    a = y0 + 1
    closure = {}
    for x in range(2, 6):
        closure[(x, a)] = CLOSURE_RED
        closure[(x, a + 1)] = NOTICE[0]
        closure[(x, a + 2)] = INK if x < 5 - ihash('rule', seed) % 2 else NOTICE[0]
        closure[(x, a + 3)] = NOTICE[1]
    closure[(3, a)] = PINS[1]
    card = {}
    for x in range(7, 10):
        card[(x, a)] = DANGER[0]
        card[(x, a + 3)] = shade(DANGER[0], 0.8)
    card[(8, a)] = PINS[0]
    card[(7, a + 1)], card[(8, a + 1)], card[(9, a + 1)] = DANGER[1], DANGER[2], DANGER[3]
    card[(7, a + 2)], card[(8, a + 2)], card[(9, a + 2)] = DANGER[0], DANGER[4], DANGER[0]
    flyer = {}
    for y in range(a, min(a + 5, y1)):
        for x in range(10, 14):
            flyer[(x, y)] = NOTICE[0]
    for x in range(10, 14):
        flyer[(x, a)] = INK if x != 13 else NOTICE[0]
        flyer[(x, min(a + 4, y1 - 1))] = NOTICE[1]
    for y in (a + 1, a + 2):
        flyer[(11, y)] = flyer[(12, y)] = MUG[0]
    flyer[(11, a + 1)] = MUG[1]
    if a + 3 < y1:
        flyer[(10, a + 3)] = flyer[(11, a + 3)] = flyer[(12, a + 3)] = INK
    flyer[(10, a)] = PINS[2]
    if not torn:
        for px in (closure, card, flyer):
            for (x, y), c in px.items():
                put(img, cell, x, y, c)
        return
    for px in (closure, card, flyer):
        for (x, y) in px:
            if y < y1:
                put(img, cell, x, y, CORK[2])
    put(img, cell, 3, a, PINS[1])
    put(img, cell, 2, a, NOTICE[0])
    put(img, cell, 4, a, NOTICE[1])
    put(img, cell, 2, a + 1, NOTICE[1])
    put(img, cell, 8, a, CORK[3])
    put(img, cell, 7, a + 2, CORK[3])
    for x in (12, 13):
        put(img, cell, x, a, CORK[3])
    for (x, y), c in flyer.items():
        if (x, y) == (13, a + 4):
            continue  # the torn-off corner
        put(img, cell, x, y + (x - 10 + 1) // 2, c)


def window_diner(img, cell, seed, broken):
    """A full-width diner window in a chrome frame, venetian blinds drawn: headrail, slats with a shadow
    line between each, now and then the pull cord past the sill; jambs lit west and shadowed east, so a run
    reads as one long window. Broken: slats torn out of a stretch onto dark glass, one dangling across it."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0 = by0 + 1
    y1 = by1 - 2 if cell.name.startswith('wall_run_north') else by1 - 1
    rect(img, cell, 0, y0, T - 1, y0, CHROME[1])
    rect(img, cell, 0, y1, T - 1, y1, CHROME[0])
    rect(img, cell, 0, y0, 0, y1, CHROME[0])
    rect(img, cell, T - 1, y0, T - 1, y1, CHROME[2])
    rect(img, cell, 1, y0 + 1, T - 2, y0 + 1, BLIND[2])
    for y in range(y0 + 2, y1):
        rect(img, cell, 1, y, T - 2, y, BLIND[(y - y0) % 2])
    if not broken:
        if ihash('cord', seed) % 2:
            put(img, cell, 13, y1 + 1, BLIND[2])
        return
    hx = 3 + ihash('tear', seed) % 5
    rect(img, cell, hx, y0 + 2, hx + 4, y1 - 1, GLASS_DARK)
    put(img, cell, hx + 4, y0 + 2, GLASS_GLINT)
    for d in range(5):
        put(img, cell, hx + d, y0 + 2 + d * (y1 - y0 - 3) // 4, BLIND[0])
    kx = 1 + ihash('kink', seed) % 2
    put(img, cell, kx, y0 + 3, BLIND[1])
    put(img, cell, kx + 1, y0 + 4, BLIND[0])
    put(img, cell, hx + 1, y1 + 1, BLIND[0])  # a slat dropped below the sill
    put(img, cell, hx + 2, y1 + 1, BLIND[1])


def menu_board(img, cell, seed):
    """The diner's black letter-board menu on two short chains: a chrome frame, a red header with pale
    lettering, two rows of white letter strips each ending in a yellow price."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 1, 14
    y0 = by0 + 1
    y1 = min(y0 + 7, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, CHROME[1])
    rect(img, cell, x0, y0, x1, y0, CHROME[0])
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 1, MENU[0])
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y0 + 1, MENU[2])
    for x in range(5, 11):
        if x % 2:
            put(img, cell, x, y0 + 1, MENU[1])
    for y in range(y0 + 3, y1, 2):
        rect(img, cell, x0 + 2, y, x1 - 4 - ihash('item', seed, y) % 3, y, MENU[1])
        put(img, cell, x1 - 2, y, MENU[3])
    for x in (3, 12):
        put(img, cell, x, y0 - 1, CHROME[2])


def swing_door(img, cell):
    """The kitchen's stainless swinging door, standing on the pier end beside its gap: brushed leaf
    between dark edges, a chrome-ringed porthole high (the face-start cell), a push plate and the kick
    plate low (the face-end cell)."""
    top = cell.name.startswith('pier_face_start')
    bx0, bx1, by0, by1 = face_box(cell)
    for y in range(by0, by1 + 1):
        for x in (2, 13):
            if cell.c[y, x] == FACE:
                img[y, x] = (*shade(tuple(int(v) for v in img[y, x][:3]), 0.78), 255)
        for x in range(3, 13):
            c = STAINLESS[2] if x in (3, 12) else STAINLESS[1] if ihash('brush', x) % 4 == 0 else STAINLESS[0]
            put(img, cell, x, y, c)
    if top:
        rect(img, cell, 3, by0 + 1, 12, by0 + 1, STAINLESS[2])
        cx, cy = 7.5, by0 + 5.5
        for y in range(by0 + 2, by0 + 10):
            for x in range(4, 12):
                r = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
                if r <= 1.6:
                    put(img, cell, x, y, GLASS_DARK)
                elif r <= 2.6:
                    put(img, cell, x, y, CHROME[0] if y < cy else CHROME[1])
        put(img, cell, 7, by0 + 5, GLASS_GLINT)
    else:
        rect(img, cell, 5, by0 + 2, 10, by0 + 3, STAINLESS[3])
        rect(img, cell, 3, by1 - 4, 12, by1 - 4, STAINLESS[3])
        rect(img, cell, 3, by1 - 3, 12, by1, STAINLESS[1])


def freezer_door(img, cell, seed):
    """The walk-in freezer's doorway: a heavy insulated jamb on the band end (black gasket at the opening,
    the jamb's bevel, its shadow on the wall), two strap hinges, frost crusted round the top of the seal,
    and a dial thermometer on the wall beside it, its needle in the red."""
    east = 'east' in cell.name
    cols = sorted([x for x in range(T) if face_span(cell, x)], reverse=east)
    bx0, bx1, by0, by1 = face_box(cell)
    for x, colour in zip(cols, (FREEZER[2], FREEZER[0], FREEZER[0], FREEZER[1])):
        for y in range(by0, by1 + 1):
            put(img, cell, x, y, colour)
    for y in range(by0, by1 + 1):
        if cell.c[y, cols[4]] == FACE:
            img[y, cols[4]] = (*shade(tuple(int(v) for v in img[y, cols[4]][:3]), 0.72), 255)
    for y in (by0 + 2, by1 - 3):
        for x in cols[1:6]:
            put(img, cell, x, y, CHROME[2])
        put(img, cell, cols[5], y, CHROME[0])
    for x in cols[:4]:
        put(img, cell, x, by0, FREEZER[3])
        if ihash('frost', seed, x) % 2:
            put(img, cell, x, by0 + 1, FREEZER[3])
    for y in range(by0 + 3, by1 - 3):
        if ihash('rime', seed, y) % 3 == 0:
            put(img, cell, cols[1], y, FREEZER[3])
    dx = cols[8]
    for x, y in ((dx - 1, by0 + 3), (dx, by0 + 3), (dx + 1, by0 + 3), (dx - 1, by0 + 5), (dx, by0 + 5), (dx + 1, by0 + 5),
                 (dx - 2, by0 + 4), (dx + 2, by0 + 4)):
        put(img, cell, x, y, CHROME[1])
    rect(img, cell, dx - 1, by0 + 4, dx + 1, by0 + 4, FREEZER[3])
    put(img, cell, dx + 1, by0 + 4, MENU[2])


def scrap(img, cell, x0, y0, x1, y1, seed, skew=0):
    """A paper scrap nailed up by its top, scrawled over in ink, `skew` hanging it askew."""
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            c = PAPER_EDGE if x == x1 or y == y1 else PAPER
            if y in (y0 + 1, y0 + 3) and x0 < x < x1 and ihash('scrawl', seed, x, y) % 4:
                c = INK
            put(img, cell, x + ((y - y0) // 2) * skew, y, c)
    put(img, cell, (x0 + x1) // 2, y0, NAIL)


def scrawled_notes(img, cell, seed):
    """Someone was here: two paper scraps nailed up and scrawled over, a third torn to a corner, and a
    red arrow sprayed under them pointing on east — the next clue's way."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0 = by0 + 1
    scrap(img, cell, 2, y0, 6, min(y0 + 4, by1 - 3), seed)
    scrap(img, cell, 8, y0 + 1, 12, min(y0 + 5, by1 - 3), seed + 1, skew=1)
    put(img, cell, 13, y0, PAPER_EDGE)
    put(img, cell, 14, y0, NAIL)
    ya = min(y0 + 6, by1 - 1)
    for x in range(3, 12):
        put(img, cell, x, ya, SPRAY[0])
    for x, y in ((10, ya - 1), (11, ya - 1), (12, ya), (10, ya + 1), (11, ya + 1)):
        put(img, cell, x, y, SPRAY[0])
    for x in (4, 7):
        put(img, cell, x, ya + 1, SPRAY[1])


def scrawled_map(img, cell, seed):
    """A torn map scrap nailed up: land and a road, a route inked in red dashes to a circled X, and the
    charcoal scrawl under it struck through — they changed their mind about where to go."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 3, 12
    y0 = by0 + 1
    y1 = min(y0 + 5, by1 - 3)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if (x, y) in ((x1, y0), (x1, y0 + 1), (x0, y1)):
                continue  # the torn corners
            c = MAP_LAND if ihash('land', seed, x // 3, y // 2) % 3 == 0 else MAP_PAPER
            if x == x1 or y == y1:
                c = shade(c, 0.82)
            put(img, cell, x, y, c)
    for x in range(x0 + 1, x1):
        put(img, cell, x, y0 + 2 + (x // 4) % 2, MAP_ROAD)
    for x in range(x0 + 1, x1 - 3, 2):
        put(img, cell, x, y1 - 1, CAL_MARK)
    cx, cy = x1 - 2, y0 + 2
    for dx, dy in ((-1, -1), (0, -1), (1, -1), (-1, 0), (1, 0), (-1, 1), (0, 1), (1, 1)):
        put(img, cell, cx + dx, cy + dy, CAL_MARK)
    put(img, cell, cx, cy, INK)
    put(img, cell, (x0 + x1) // 2, y0, NAIL)
    ys = min(y1 + 2, by1 - 1)
    for x in range(x0, x1 - 1):
        if ihash('word', seed, x) % 4:
            put(img, cell, x, ys - ihash('jit', seed, x) % 2, CHARCOAL)
    for x in range(x0 - 1, x1):
        put(img, cell, x, ys - 1 + (x - x0) * 2 // (x1 - x0), SCRAWL)


def wall_hole(cell, seed):
    """A torn hole's pixels, kept off the joining columns: a jagged blob high-middle on the face."""
    bx0, bx1, by0, by1 = face_box(cell)
    cx = 7.5 + (ihash('hx', seed) % 3 - 1) * 0.5
    cy = by0 + 4
    hole = set()
    for y in range(by0 + 1, min(by0 + 8, by1 - 1)):
        for x in range(3, 13):
            r = ((x - cx) / 4.2) ** 2 + ((y - cy) / 3.2) ** 2
            if r <= 1 + (ihash('jag', seed, x, y) % 3 - 1) * 0.22:
                hole.add((x, y))
    return hole


def wall_gap(img, cell, seed, patched):
    """A torn hole in the wall, the dark outside showing through: bent-back lit edges where the sheet
    tore, its shadowed lower lip, a sharp tab bent into the hole, a far glint out in the night.
    Patched: a tarp nailed over its west half, sagging, the dark still showing east of it."""
    hole = wall_hole(cell, seed)
    for x, y in hole:
        put(img, cell, x, y, NIGHT[1] if (x, y - 1) not in hole or (x - 1, y) not in hole else NIGHT[0])
    for x, y in hole:
        for dx, dy, k in ((0, -1, 1.32), (-1, 0, 1.2), (1, 0, 0.72), (0, 1, 0.62)):
            n = (x + dx, y + dy)
            if n not in hole and 0 <= n[0] < T and 0 <= n[1] < T and cell.c[n[1], n[0]] == FACE:
                img[n[1], n[0]] = (*shade(tuple(int(v) for v in img[n[1], n[0]][:3]), k), 255)
    xs = sorted({x for x, _ in hole})
    top = min(y for _, y in hole)
    tx = xs[len(xs) // 3]
    put(img, cell, tx, top + 1, shade(tuple(int(v) for v in img[top - 1, tx][:3]), 1.0))
    gx, gy = sorted(hole)[len(hole) * 2 // 3]
    put(img, cell, gx, gy, NIGHT[2])
    if not patched:
        return
    mid = xs[len(xs) // 2] + 1
    ys = sorted({y for _, y in hole})
    for y in range(ys[0] - 1, ys[-1] + 2):
        for x in range(xs[0] - 1, mid + 1):
            sag = (x - xs[0]) // 3
            if y > ys[-1] + (1 if sag else 0):
                continue
            c = TARP[2] if (x + y) % 4 == 0 else TARP[1] if x == mid or y == ys[-1] + (1 if sag else 0) else TARP[0]
            put(img, cell, x, y, c)
    for x, y in ((xs[0] - 1, ys[0] - 1), (mid, ys[0] - 1), (xs[0] - 1, ys[-1])):
        put(img, cell, x, y, NAIL)

def tarp_patch(img, cell, seed):
    """A blue tarp nailed flat over a gap in the wall: grommet-nailed corners, diagonal creases, its
    lower edge sagging between the bottom nails, the shadow it casts under that edge."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0 = 3 + ihash('tx', seed) % 2
    x1 = x0 + 8
    y0 = by0 + 1
    y1 = min(y0 + 6, by1 - 2)
    for x in range(x0, x1 + 1):
        sag = 1 if x0 + 2 <= x <= x1 - 2 else 0
        for y in range(y0, y1 + sag + 1):
            c = TARP[1] if y == y1 + sag or x == x1 else TARP[2] if (x + y) % 5 == 0 else TARP[1] if (x + y) % 5 == 1 else TARP[0]
            put(img, cell, x, y, c)
        yb = y1 + sag + 1
        if yb < T and cell.c[yb, x] == FACE:
            img[yb, x] = (*shade(tuple(int(v) for v in img[yb, x][:3]), 0.72), 255)
    for x, y in ((x0, y0), (x1, y0), (x0, y1), (x1, y1), ((x0 + x1) // 2, y0)):
        put(img, cell, x, y, NAIL)

GH_BEYOND = [(24, 30, 26), (40, 54, 36), (58, 76, 46)]  # the dark outside a broken pane, weeds, a lit leaf
SHARD = (1.38, 0.66)  # a pane's broken edge: the lit fracture, its shadowed lip (shade factors)
MIST = [(196, 206, 198), (214, 222, 214)]  # condensation fog, a bead of water
IVY = [(56, 74, 40), (82, 114, 56), (62, 90, 44), (112, 142, 70)]  # stem, leaf, leaf shadow, lit leaf
HOSE = [(68, 118, 58), (42, 76, 38), (96, 150, 78)]  # green garden hose, its underside, the lit coil
BRACKET = [(96, 98, 100), (62, 64, 68)]
NOZZLE = (184, 154, 76)


def pane_shade(img, x, y, k):
    img[y, x] = (*shade(tuple(int(v) for v in img[y, x][:3]), k), 255)


def pane_blend(img, cell, x, y, colour, t):
    if 0 <= x < T and 0 <= y < T and cell.c[y, x] == FACE:
        c = tuple(int(v) for v in img[y, x][:3])
        img[y, x] = (*(int(round(a * (1 - t) + b * t)) for a, b in zip(c, colour)), 255)


def pane_cracked(img, cell, seed):
    """A pane struck once: a star of fractures from a strike point — lit fracture lines with a shadowed
    lip, a pale crush ring at the point. Kept off the joining columns."""
    bx0, bx1, by0, by1 = face_box(cell)
    cx = 3 + ihash('strike', seed) % 9
    cy = by0 + 2 + ihash('strike-y', seed) % max(1, by1 - by0 - 4)
    for ray in range(5):
        dx, dy = [(1, 0), (-1, 0), (1, 1), (-1, 1), (0, -1), (1, -1), (-1, -1)][(ihash('ray', seed, ray) + ray) % 7]
        x, y = cx, cy
        for step in range(2 + ihash('len', seed, ray) % 5):
            if ihash('wobble', seed, ray, step) % 3 == 0:
                x, y = x + dx, y + (dy or (1 if step % 2 else -1))
            else:
                x, y = x + dx, y + dy
            if not (2 <= x <= T - 3 and by0 <= y <= by1 - 1) or cell.c[y, x] != FACE:
                break
            pane_shade(img, x, y, SHARD[0])
            if y + 1 <= by1 - 1 and cell.c[y + 1, x] == FACE:
                pane_shade(img, x, y + 1, 0.86)
    for x, y in ((cx, cy), (cx + 1, cy), (cx, cy + 1)):
        put(img, cell, x, y, MIST[1])


def pane_shattered(img, cell, seed):
    """A pane smashed out: a jagged hole onto the dark weedy outside, shards still stuck in the frame
    at its edges (their fractures lit, long ones hanging into the hole), the glazing bar at x7 left
    standing, glass grit glinting along the foot. Kept off the joining columns."""
    bx0, bx1, by0, by1 = face_box(cell)
    for x in range(2, T - 2):
        if x == 7:
            continue
        edge = 2 if x in (2, 13) else 1 if x in (3, 12) else 0
        a = by0 + ihash('top', seed, x) % 2 + edge + (3 if ihash('spike', seed, x) % 4 == 0 else 0)
        b = by1 - 1 - ihash('bot', seed, x) % 2 - edge - (3 if ihash('spike-b', seed, x) % 5 == 0 else 0)
        for y in range(a, b + 1):
            if cell.c[y, x] != FACE:
                continue
            if y == a or y == b:
                pane_shade(img, x, y, SHARD[0])
            else:
                weed = ihash('weed', seed, x, y) % 7
                low = y > (a + b) // 2
                put(img, cell, x, y, GH_BEYOND[2] if weed == 0 and low else GH_BEYOND[1] if weed < 3 and low
                    else GH_BEYOND[0])
        for y in (a - 1, b + 1):
            if by0 <= y <= by1 and cell.c[y, x] == FACE:
                pane_shade(img, x, y, SHARD[1])
        if ihash('grit', seed, x) % 3 == 0 and cell.c[by1, x] == FACE:
            pane_shade(img, x, by1, 1.3)


def pane_misted(img, cell, seed):
    """Fogged glass: condensation clouding the panes (thicker high up, patchy), a few drip trails run
    clear down through it ending in a water bead, over the glazing bars too."""
    bx0, bx1, by0, by1 = face_box(cell)
    bot = by1 - 1
    drips = {2 + ihash('drip', seed, i) % 12 for i in range(3)}
    for x in range(T):
        run = 4 + ihash('run', seed, x) % 4
        for y in range(by0, bot + 1):
            if cell.c[y, x] != FACE:
                continue
            fog = 0.72 - 0.04 * (y - by0) + 0.14 * (ihash('fog', seed, x // 2, y // 2) % 3 - 1)
            if x in drips and by0 + 1 <= y <= by0 + run:
                fog *= 0.25
            pane_blend(img, cell, x, y, MIST[0], max(0.0, min(0.8, fog)))
            if x in drips and y == by0 + run + 1:
                put(img, cell, x, y, MIST[1])


def vine_creep(img, cell, seed):
    """Ivy over the wall: a stem climbing in from the foot of the face, wandering up and across, with
    leaf pairs (lit tip, shadowed underside) and a runner tip. Columns 0-1 / 14-15 stay clear."""
    bx0, bx1, by0, by1 = face_box(cell)
    x = 3 + ihash('root', seed) % 4
    stem = []
    for y in range(by1, by0 - 1, -1):
        stem.append((x, y))
        if ihash('turn', seed, y) % 2:
            x = max(2, min(T - 3, x + (1 if ihash('dir', seed, y) % 3 else -1)))
            stem.append((x, y))
    for x, y in stem:
        put(img, cell, x, y, IVY[0])
    for n, (x, y) in enumerate(stem[2::3]):
        side = 1 if n % 2 else -1
        lx = x + side
        put(img, cell, lx, y, IVY[1])
        put(img, cell, lx + side, y, IVY[3] if ihash('lit', seed, n) % 2 else IVY[1])
        put(img, cell, lx, y + 1, IVY[2])
        if ihash('pair', seed, n) % 2:
            put(img, cell, x - side, y - 1, IVY[1])
            put(img, cell, x - side, y, IVY[2])


def hose_hanging(img, cell, seed):
    """A green garden hose coiled over a steel bracket: the bracket plate high on the face, the coil
    looped under it (lit on top, shadowed beneath), the free end hanging down to a brass nozzle."""
    bx0, bx1, by0, by1 = face_box(cell)
    cx, cy = 7, by0 + 4
    rect(img, cell, cx - 1, by0, cx + 1, by0 + 1, BRACKET[0])
    put(img, cell, cx + 1, by0 + 1, BRACKET[1])
    for y in range(cy - 3, cy + 4):
        for x in range(cx - 4, cx + 5):
            e = ((x - cx) / 4.2) ** 2 + ((y - cy) / 3.2) ** 2
            if 0.45 <= e <= 1.05:
                put(img, cell, x, y, HOSE[2] if y < cy - 1 else HOSE[1] if y > cy + 1 else HOSE[0])
    x = cx + 3 + ihash('end', seed) % 2
    for y in range(cy + 2, min(by1 - 1, cy + 7)):
        put(img, cell, x, y, HOSE[0])
        put(img, cell, x + 1, y, HOSE[1])
    put(img, cell, x, min(by1 - 1, cy + 7), NOZZLE)


def fishing_net(img, cell, seed):
    """A fishing net hung from two nails: a head rope strung with orange floats and cream corks, the
    diamond mesh sagging below it, deepest in the middle, a loose strand trailing off one side."""
    bx0, bx1, by0, by1 = face_box(cell)
    ry = by0 + 1
    deep = min(by1 - 1, by0 + 7)
    for x in range(3, 13):
        for y in range(ry + 1, deep - int(abs(x - 7.5) // 2.5) + 1):
            a, b = (x + y) % 3 == 0, (x - y) % 3 == 0
            if a and b:
                put(img, cell, x, y, NET[1])
            elif a or b:
                put(img, cell, x, y, NET[0])
    rect(img, cell, 3, ry, 12, ry, ROPE[1])
    for i, x in enumerate(range(4, 12, 3)):
        put(img, cell, x, ry, FLOAT[i % 2])
        put(img, cell, x + 1, ry, FLOAT[i % 2])
    for x in (2, 13):
        put(img, cell, x, ry, NAIL)
    sx = 4 + ihash('strand', seed) % 7
    for d in range(1, 3):
        put(img, cell, sx, deep - int(abs(sx - 7.5) // 2.5) + d, NET[1])


def fishing_rods(img, cell, empty):
    """Two fishing rods racked level on four wall pegs: dark blanks, cork grips, a reel under each
    butt, a line guide or two, the line looping off the tip. Empty: the pegs bare, paler unfaded
    stripes where the rods lay."""
    bx0, bx1, by0, by1 = face_box(cell)
    rows = (by0 + 2, min(by1 - 3, by0 + 5))
    for gy in rows:
        for px in (4, 10):
            put(img, cell, px, gy + 1, GUN_RACK[0])
            put(img, cell, px, gy + 2, GUN_RACK[1])
    if empty:
        for gy in rows:
            for x in range(1, 15):
                if cell.c[gy, x] == FACE:
                    img[gy, x] = (*shade(tuple(int(v) for v in img[gy, x][:3]), 1.1), 255)
        return
    for i, gy in enumerate(rows):
        rect(img, cell, 1, gy, 14, gy, ROD[0])
        rect(img, cell, 11 + i, gy, 13 + i, gy, ROD[1])
        put(img, cell, 10 + i, gy + 1, ROD[2])
        put(img, cell, 3 + i * 2, gy - 1, ROD[3])
        put(img, cell, 1, gy + 1, ROD[3])
        put(img, cell, 2, gy + 2, ROD[3])


def lantern_hook(img, cell):
    """An oil lantern hung off an iron wall hook: the hook's wall plate and arm, the lantern's bail
    hooked over it, a vented cap, a sooty glass globe in its wire guard, the brass fuel tank."""
    bx0, bx1, by0, by1 = face_box(cell)
    y = by0
    rect(img, cell, 5, y, 5, y + 1, LANTERN[0])
    rect(img, cell, 6, y, 8, y, LANTERN[1])
    put(img, cell, 8, y + 1, LANTERN[0])
    put(img, cell, 7, y + 2, LANTERN[0])
    put(img, cell, 9, y + 2, LANTERN[0])
    rect(img, cell, 7, y + 3, 9, y + 3, LANTERN[1])
    rect(img, cell, 6, y + 4, 10, y + 6, LANTERN[2])
    rect(img, cell, 6, y + 4, 6, y + 6, LANTERN[0])
    rect(img, cell, 10, y + 4, 10, y + 6, LANTERN[0])
    rect(img, cell, 8, y + 4, 8, y + 6, shade(LANTERN[2], 0.8))
    put(img, cell, 7, y + 4, LANTERN[3])
    rect(img, cell, 6, y + 7, 10, y + 7, LANTERN[4])
    if y + 8 <= by1:
        rect(img, cell, 7, y + 8, 9, y + 8, shade(LANTERN[4], 0.7))


def life_ring(img, cell):
    """A ring buoy on a wall peg: white and red quarters, its hollow showing the wall, a shadowed
    inner rim and the grab line's lashings where the quarters meet."""
    bx0, bx1, by0, by1 = face_box(cell)
    cx, cy = 7.5, by0 + min(4.5, (by1 - by0) / 2)
    for y in range(by0, by1 + 1):
        for x in range(2, 14):
            r = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
            if 1.6 <= r <= 4.3:
                if abs(x - cx) < 1 or abs(y - cy) < 1:
                    c = ROPE[0] if r > 3.4 else RING[2]
                else:
                    c = RING[1] if (x > cx) == (y > cy) else RING[0]
                    if r < 2.4 or (y > cy and r > 3.6):
                        c = shade(c, 0.78)
                put(img, cell, x, y, c)
    put(img, cell, 7, by0, NAIL)
    put(img, cell, 8, by0, NAIL)


TACK = [(112, 70, 40), (78, 48, 28), (152, 106, 64)]  # tack leather, its shadow, the lit edge
TACK_METAL = [(186, 182, 170), (120, 116, 108)]  # bit ring / buckle / snap, its shadow
COLLAR = [(70, 52, 36), (132, 100, 64), (196, 164, 84)]  # padded collar, its lit roll, brass hames
HORSESHOE = [(150, 112, 80), (196, 160, 120), (40, 34, 30)]  # rusted shoe, its lit edge, a nail hole
FORK_WOOD = [(180, 150, 104), (132, 106, 72)]  # ash handle, its shadow side
SADDLE = [(140, 86, 48), (100, 60, 34), (178, 126, 78), (62, 40, 24)]  # seat, shadow, lit edge, the dark skirt
CHUTE = [(118, 98, 72), (92, 74, 54), (140, 120, 90), (26, 20, 16)]  # plank, its shadow, the lit edge, the dark mouth
STRAW = [(206, 178, 102), (168, 140, 76)]
BARN_SASH = [(204, 198, 180), (156, 150, 134)]  # whitewashed sash, its shadow
DAYLIGHT = [(214, 210, 182), (186, 184, 160), (232, 228, 200)]  # dusty lit glass, a dirtier pane, the glare
PROP_EDGE = (32, 24, 20)  # the dark line round a hung prop, so it reads off busy boards


def face_lighten(img, cell, x, y, k=1.14):
    if 0 <= x < T and 0 <= y < T and cell.c[y, x] == FACE:
        img[y, x] = (*shade(tuple(int(v) for v in img[y, x][:3]), k), 255)


def outlined(px, pts, colour):
    """Pixels `pts` (stacked coords) drawn by `colour(x, Y)`, ringed by a dark edge line."""
    s = set(pts)
    for x, Y in s:
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            if (x + dx, Y + dy) not in s:
                px(x + dx, Y + dy, PROP_EDGE)
    for x, Y in s:
        px(x, Y, colour(x, Y))


def stacked_drawers(img, cell):
    off = stacked(cell)

    def px(x, Y, c):
        put(img, cell, x, Y - off, c)

    def dark(x, Y, k):
        if 0 <= Y - off < T:
            face_darken(img, cell, x, Y - off, k)

    def ghost(x, Y):
        face_lighten(img, cell, x, Y - off)

    return px, dark, ghost


def ring(cx, cy, rx, ry, inner):
    """The pixels of an elliptical ring: inside radius 1, outside `inner` (both scaled to rx / ry)."""
    return [(x, y) for x in range(int(cx - rx) - 1, int(cx + rx) + 2) for y in range(int(cy - ry) - 1, int(cy + ry) + 2)
            if inner <= ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1]


def hanging_tackle(img, cell, seed, empty):
    """Barn tack hung off pegs in the girt: a bridle (headstall loop, noseband, bit ring, the reins
    hanging down), a coiled lead rope and a padded horse collar with its brass hames. On a 2-high wall
    the reins, the rope's tail and a lead rope off the collar carry on down the face under the run
    (`decor.continueDown`). Empty: the pegs bare, the unfaded shapes where the tack hung, one frayed
    rope end left on the middle peg."""
    px, dark, ghost = stacked_drawers(img, cell)
    bridle = [(x, 11) for x in range(2, 6)] + [(x, Y) for x in (2, 5) for Y in range(12, 18)] + \
        [(x, 16) for x in range(3, 5)] + [(3, 18), (4, 18)] + [(3, Y) for Y in range(19, 28)] + \
        [(5 - (Y > 23), Y) for Y in range(19, 28)] + [(4, 28)]
    coil = ring(8.5, 14.5, 2.6, 3.2, 0.25) + [(9, Y) for Y in range(18, 23 + ihash('tail', seed) % 3)]
    collar = ring(12.5, 15.5, 2.4, 4.4, 0.22) + [(12, Y) for Y in range(20, 28)] + [(12, 28)]
    if empty:
        for x, Y in bridle + coil + collar:
            ghost(x, Y)
        outlined(px, [(8, Y) for Y in range(11, 15)] + [(9, 15)], lambda x, Y: ROPE[Y % 2])
    else:
        outlined(px, bridle, lambda x, Y: TACK_METAL[0] if Y == 18 else TACK[2] if x == 2 and Y < 18 else TACK[0])
        outlined(px, coil, lambda x, Y: ROPE[(x + Y) % 3 == 0])
        outlined(px, collar, lambda x, Y: TACK_METAL[0] if Y == 28 else ROPE[0] if Y >= 20 else
                 COLLAR[2] if x in (10, 15) and 13 <= Y <= 17 else COLLAR[1] if x < 12 else COLLAR[0])
    for x in (3, 8, 12):
        px(x, 10, GUN_RACK[1])
        px(x, 11 if empty else 10, GUN_RACK[0])


def fork_rack(img, cell, seed, empty):
    """A barn tool rack: a pitchfork stood tines-up, a grain scoop shovel blade-down and a hay rake,
    held to the wall by plank rails (a second rail low on a 2-high wall, the handles running down to
    the floor under the run, `decor.continueDown`). Empty: the rails alone, the unfaded outlines of
    the tools on the boards."""
    px, dark, ghost = stacked_drawers(img, cell)
    fork = [(x, Y) for x in (1, 3, 5) for Y in range(6, 11)] + [(x, 11) for x in range(1, 6)] + \
        [(3, Y) for Y in range(12, 31)]
    shovel = [(x, Y) for x in range(7, 12) for Y in range(23, 30)] + [(9, Y) for Y in range(9, 23)] + \
        [(8, 6), (9, 6), (10, 6), (8, 7), (10, 7), (8, 8), (9, 8), (10, 8)]
    rake = [(x, 6) for x in range(12, 16)] + [(12, 7), (14, 7)] + [(13, Y) for Y in range(7, 31)]
    steel = lambda x, Y: TOOL_STEEL[1] if x in (11, 1) or Y == 29 else TOOL_STEEL[0]
    if empty:
        for x, Y in fork + shovel + rake:
            ghost(x, Y)
    else:
        outlined(px, fork, lambda x, Y: steel(x, Y) if Y <= 11 else FORK_WOOD[0])
        outlined(px, shovel, lambda x, Y: steel(x, Y) if Y >= 23 else FORK_WOOD[1] if Y <= 8 else FORK_WOOD[0])
        outlined(px, rake, lambda x, Y: TOOL_STEEL[1] if Y <= 7 else FORK_WOOD[0])
    for Y in (13, 22):
        for x in range(0, 16):
            px(x, Y, GUN_RACK[0])
            dark(x, Y + 1, 0.74)
        px(1, Y, NAIL)
        px(14, Y, NAIL)


def horseshoe_hook(img, cell, seed):
    """A horseshoe nailed up open-end up for luck, its nail holes dark, and beside it an iron wall
    hook with a rope halter hung off it."""
    px, dark, ghost = stacked_drawers(img, cell)
    shoe = [(x, Y) for x in (2, 3, 7, 8) for Y in range(7, 12)] + [(x, Y) for x in range(3, 8) for Y in (12, 13)]
    outlined(px, shoe, lambda x, Y: HORSESHOE[2] if (x, Y) in ((2, 8), (8, 8), (3, 10), (7, 10)) else
             HORSESHOE[1] if x in (2, 3) and Y < 12 else HORSESHOE[0])
    outlined(px, [(12, 7), (12, 8), (13, 9)], lambda x, Y: IRON[1])
    loop = [(x, Y) for x in range(10, 15) for Y in range(10, 16) if (x in (10, 14)) != (Y in (10, 15))]
    outlined(px, loop, lambda x, Y: ROPE[(x + Y) % 3 == 0])


def feed_chute(img, cell, seed):
    """The hay chute down from the loft: a boxed plank shaft standing off the wall (lit west edge,
    shadow cast east, battens across it), its open mouth at feeding height on the face under the run
    with loose straw spilling out (`decor.continueDown`)."""
    px, dark, ghost = stacked_drawers(img, cell)
    for Y in range(6, 27):
        px(3, Y, PROP_EDGE)
        px(12, Y, PROP_EDGE)
        for x in range(4, 12):
            c = CHUTE[2] if x == 4 else CHUTE[1] if x == 11 or (x - 4) % 3 == 2 else CHUTE[0]
            if Y in (8, 17):
                c = shade(CHUTE[2], 0.95) if x < 11 else CHUTE[1]
            px(x, Y, c)
        dark(13, Y, 0.7)
        dark(14, Y, 0.86)
    for x in (5, 10):
        px(x, 8, NAIL)
        px(x, 17, NAIL)
    for Y in range(20, 26):
        for x in range(5, 11):
            px(x, Y, PROP_EDGE if Y == 20 else CHUTE[3])
    for x in range(5, 11):
        if ihash('spill', seed, x) % 3:
            px(x, 25, STRAW[ihash('straw', seed, x) % 2])
    for x in range(3, 13):
        px(x, 27 + ihash('pile', x) % 2, STRAW[(x + ihash('pile', seed)) % 2])
        px(x, 28, STRAW[0] if x % 2 else STRAW[1])


def barn_window(img, cell, seed, broken):
    """A small barn window: a whitewashed four-light sash in a plank casing, the glass dusty and
    bright with daylight, a cobweb in the top corner, a plank sill. Broken: two lights smashed out
    to the dark, shards left in the sash."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 11
    y0 = by0 + 1
    y1 = min(y0 + 6, by1 - 2)
    rect(img, cell, x0 - 2, y0 - 2, x1 + 2, y1 + 1, PROP_EDGE)
    rect(img, cell, x0 - 1, y0 - 1, x1 + 1, y1 + 1, CHUTE[1])
    rect(img, cell, x0, y0, x1, y1, BARN_SASH[0])
    rect(img, cell, x1, y0, x1, y1, BARN_SASH[1])
    mx, my = (x0 + x1) // 2, (y0 + y1) // 2
    out = {(0, 1), (1, 0)} if broken else set()
    for i, (gx0, gx1) in enumerate(((x0 + 1, mx - 1), (mx + 1, x1 - 1))):
        for j, (gy0, gy1) in enumerate(((y0 + 1, my - 1), (my + 1, y1 - 1))):
            for y in range(gy0, gy1 + 1):
                for x in range(gx0, gx1 + 1):
                    if (i, j) in out:
                        c = GLASS_DARK if (x + y + ihash('shard', seed, i, j)) % 5 else DAYLIGHT[1]
                        if (x, y) in ((gx0, gy0), (gx1, gy1)):
                            c = DAYLIGHT[1]
                    else:
                        c = DAYLIGHT[2] if (x - gx0) == (y - gy0) else DAYLIGHT[(i + j) % 2]
                    put(img, cell, x, y, c)
    if not broken:
        put(img, cell, x0 + 1, y0 + 1, COBWEB)
        put(img, cell, x0 + 2, y0 + 1, shade(COBWEB, 0.85))
        put(img, cell, x0 + 1, y0 + 2, shade(COBWEB, 0.85))
    rect(img, cell, x0 - 2, y1 + 2, x1 + 2, y1 + 2, SILL)
    for x in range(x0 - 2, x1 + 3):
        if y1 + 3 < T:
            face_darken(img, cell, x, y1 + 3, 0.6)


def saddle_rack(img, cell, seed, empty):
    """A saddle on a wall-mounted plank rack: the seat's dip between horn and cantle, the dark skirt
    hanging below, the fender and a stirrup on the near side. Empty: the bare rack arm, the unfaded
    shape where the saddle sat."""
    px, dark, ghost = stacked_drawers(img, cell)
    seat = [(3, 6), (3, 7), (12, 6), (11, 6), (12, 7)] + [(x, 8 + (4 < x < 11)) for x in range(3, 13)] + \
        [(x, Y) for x in range(3, 13) for Y in range(9 + (4 < x < 11), 11)]
    skirt = [(x, Y) for Y in range(11, 15) for x in range(2 + (Y == 14), 14 - (Y == 14))]
    stirrup = [(5, 15), (6, 15), (7, 15)]
    arm = [(x, Y) for x in range(6, 10) for Y in (11, 12)]
    if empty:
        for x, Y in seat + skirt + stirrup:
            ghost(x, Y)
        outlined(px, arm + [(7, 13), (8, 13)], lambda x, Y: GUN_RACK[0] if Y == 11 else GUN_RACK[1])
        return
    outlined(px, seat + skirt + stirrup, lambda x, Y: TACK_METAL[0] if Y == 15 else
             SADDLE[2] if Y == 8 + (4 < x < 11) else SADDLE[0] if Y <= 10 else
             SADDLE[1] if x in (5, 6) else SADDLE[3])
    for Y in range(8, 15):
        dark(15, Y, 0.78)


SG_JEWEL = [(164, 36, 46), (48, 78, 170), (52, 138, 84), (214, 166, 58), (118, 60, 140)]  # ruby, sapphire, emerald, amber, violet
SG_LEAD = (28, 26, 32)
SG_STONE = [(170, 166, 156), (140, 136, 128), (92, 90, 94)]  # dressed stone: lit, body, joint
WAX = [(228, 218, 186), (194, 180, 144)]
FLAME = [(252, 234, 156), (236, 146, 54)]  # core, outer
CANDLE_GLOW = (255, 196, 110)


def glow_tint(img, cell, x, y, colour, a):
    if 0 <= x < T and 0 <= y < T and cell.c[y, x] == FACE:
        c = img[y, x][:3].astype(float)
        img[y, x] = (*(int(round(v * (1 - a) + w * a)) for v, w in zip(c, colour)), 255)


def face_darken(img, cell, x, y, k):
    if 0 <= x < T and 0 <= y < T and cell.c[y, x] == FACE:
        img[y, x] = (*shade(tuple(int(v) for v in img[y, x][:3]), k), 255)


HAUNT_JEWEL = [(226, 112, 24), (112, 50, 156), (96, 164, 44), (236, 168, 44), (82, 38, 122)]  # orange, violet, sickly green, amber, deep violet
HAUNT_STONE = [(112, 118, 128), (78, 84, 94), (36, 40, 46)]
HAUNT_MOON = (244, 150, 34)
BAT = {(4, 0), (5, 0), (6, 0), (8, 0), (9, 0), (10, 0), (4, 1), (5, 1), (6, 1), (7, 1), (8, 1), (9, 1), (10, 1),
       (5, 2), (6, 2), (7, 2), (8, 2), (9, 2), (6, 3), (7, 3), (8, 3)}
BAT_EYES = set()


def stained_glass(img, cell, shattered, tall, haunted=False):
    """A lancet window of stained glass in a dressed-stone surround, pointed at the head: an amber head
    under the apex, then jewel-tone lights (ruby, sapphire, emerald, amber, violet) in lead cames, a
    centre came down the middle, each pane lit at its upper corner, a stone sill and its shadow under
    it. Two cells tall (`stained_glass_tall*`): the head and upper lights on the run run off its foot,
    the face under it carries them on to the sill. Shattered: most panes smashed out onto the dark
    beyond, shards left in the cames, a came torn loose. Haunted: Halloween jewel tones in charcoal stone,
    a bat on an orange moon across the lower lights."""
    jewel, stone = (HAUNT_JEWEL, HAUNT_STONE) if haunted else (SG_JEWEL, SG_STONE)
    tall_foot = cell.name.startswith('face_end')
    off = 16 if tall_foot else 0  # rows in the stacked wall's coordinates, so a tall window's cells meet
    if cell.name.startswith(('wall_run_north', 'mass_face_start')):
        ya, yb = 6, (T - 1 if tall else 13)
    elif tall_foot:
        ya, yb = 6, 16 + 10
    else:
        ya, yb = 1, 12

    def span(Y):
        d = Y - ya
        if d < 0:
            return None
        return [(6, 8, None), (5, 9, (6, 8)), (4, 10, (5, 9))][d] if d < 3 else (3, 11, (4, 10))

    for y in range(T):
        Y = y + off
        if Y > yb:
            break
        s = span(Y)
        if not s:
            continue
        x0, x1, glass = s
        if not glass:
            for x in range(x0, x1 + 1):
                put(img, cell, x, y, stone[0] if x < 8 else stone[1])
            face_darken(img, cell, x1 + 1, y, 0.72)
            continue
        put(img, cell, x0, y, stone[0])
        put(img, cell, x1, y, stone[1])
        face_darken(img, cell, x1 + 1, y, 0.72)
        d = Y - ya
        for x in range(glass[0], glass[1] + 1):
            band = (d - 3) // 4 if d >= 3 else -1
            side = int(x > 7)
            came = (d >= 3 and (d - 3) % 4 == 3 and Y < yb) or (d >= 2 and x == 7)
            if band < 0:
                c = jewel[3]
            else:
                c = jewel[(band * 2 + side + 1) % len(jewel)]
            pane_top = d == 3 or (d > 3 and (d - 4) % 4 == 3) or d == 1
            pane_left = x in (glass[0], 8)
            if pane_top and pane_left:
                c = shade(c, 1.35)
            elif x in (6, glass[1]) and not came:
                c = shade(c, 0.82)
            if haunted and band >= 0:
                c = jewel[(1, 2, 3)[(band + side) % 3]] if not pane_top or pane_left else c
                c = shade(c, 1.35) if pane_top and pane_left else c
            moon = haunted and tall and (x - 7.5) ** 2 + (Y - 20.5) ** 2 < 19
            if came and not moon:
                c = SG_LEAD
            if moon:
                c = shade(HAUNT_MOON, 1.12 - 0.12 * (x > 8) - 0.1 * (Y > 22))
            if haunted and tall and (x, Y - 18) in BAT:
                c = (255, 214, 96) if (x, Y - 18) in BAT_EYES else SG_LEAD
            if shattered and band >= 0 and ihash('smash', band, side) % 5 < 3:
                edge = x in (glass[0], glass[1], 6, 8) or (d - 3) % 4 in (0, 2)
                if came and ihash('came', x, Y) % 4 == 0:
                    c = NIGHT[0]
                elif not came and not (edge and ihash('shard', x, Y) % 3 == 0):
                    c = NIGHT[2] if ihash('glint', x, Y) % 23 == 0 else NIGHT[1] if (x + Y) % 5 == 0 else NIGHT[0]
            put(img, cell, x, y, c)
    sill = yb + 1 - off
    if not (tall and not tall_foot):
        for x in range(2, 13):
            put(img, cell, x, sill, stone[0] if x < 12 else stone[1])
        for x in range(2, 13):
            face_darken(img, cell, x, sill + 1, 0.7)


def candle_sconce(img, cell, out):
    """An iron two-arm candle sconce: a backplate with its finial, an arm curving out each side to a
    drip pan and cup, a white candle in each, flames lit with a warm glow on the wall round them. Out:
    burnt down to stubs, black wicks, wax run over the pans, soot climbing the wall above."""
    t = 6 if cell.name.startswith(('wall_run_north', 'mass_face_start')) else 3
    flames = ((4, t), (11, t))
    if not out:
        for fx, fy in flames:
            for y in range(fy - 3, fy + 5):
                for x in range(fx - 4, fx + 5):
                    r = ((x - fx) ** 2 + (y - fy - 0.5) ** 2) ** 0.5
                    if r < 3.8:
                        glow_tint(img, cell, x, y, CANDLE_GLOW, 0.32 * (1 - r / 3.8))
    else:
        for fx, fy in flames:
            for y in range(fy - 4, fy + 2):
                for x in (fx - 1, fx, fx + 1):
                    face_darken(img, cell, x, y, 0.62 + 0.05 * (fy + 1 - y) if x == fx else 0.82)
    for cx in (3, 11):
        top = t + (3 if out else 2)
        if out:
            put(img, cell, cx + (cx == 3), t + 2, CHARCOAL)
        else:
            fx = cx + (cx == 3)
            put(img, cell, fx, t, FLAME[1])
            put(img, cell, fx, t + 1, FLAME[0])
            put(img, cell, fx + (-1 if cx == 3 else 1), t + 1, FLAME[1])
        for y in range(top, t + 5):
            put(img, cell, cx, y, WAX[0])
            put(img, cell, cx + 1, y, WAX[1])
        for x in range(cx - 1, cx + 3):
            put(img, cell, x, t + 5, IRON[1])
        put(img, cell, cx, t + 6, IRON[0])
        put(img, cell, cx + 1, t + 6, IRON[0])
        if out:
            put(img, cell, cx - 1 if cx == 3 else cx + 2, t + 6, WAX[1])
            put(img, cell, cx + 1 if cx == 3 else cx, t + 5, WAX[0])
    for x in range(5, 11):
        put(img, cell, x, t + 7 if 6 <= x <= 9 else t + 6, IRON[0])
    put(img, cell, 7, t + 3, IRON[1])
    put(img, cell, 8, t + 3, IRON[0])
    for y in range(t + 4, t + 9):
        put(img, cell, 7, y, IRON[1])
        put(img, cell, 8, y, IRON[0])
    face_darken(img, cell, 9, t + 8, 0.75)


def arch_trim(img, cell):
    """The arched doorway's dressed-stone jamb on a band's cut end: quoins down the reveal, long and
    short blocks by turns with their joints, a shadow on the wall inward of them; on the run the impost
    moulding and the voussoirs above it springing toward the opening; on a tall wall's face under it
    the jamb carries down to a plinth."""
    east = 'east' in cell.name
    cols = sorted([x for x in range(T) if face_span(cell, x)], reverse=east)
    foot = cell.name.startswith('face_end')
    off = 16 if foot else 0
    bx0, bx1, by0, by1 = face_box(cell)
    for y in range(by0, by1 + 1):
        Y = y + off
        if not foot and y <= 9:
            w = {6: 6, 7: 5, 8: 4, 9: 5}[y] if y >= 6 else 0
        elif foot and y >= by1 - 2:
            w = 5
        else:
            w = 4 if ((Y - 10) // 4) % 2 == 0 else 3
        for k, x in enumerate(cols[:w]):
            c = SG_STONE[1] if k == 0 else SG_STONE[0]
            if not foot and y <= 8 and k == 8 - y + 1:
                c = SG_STONE[2]  # the voussoir joint, leaning to the opening
            if not foot and y == 9:
                c = SG_STONE[0] if k else SG_STONE[1]
            elif foot and y == by1 - 2:
                c = SG_STONE[0]
            elif (not foot and y > 9 or foot and y < by1 - 2) and (Y - 10) % 4 == 3:
                c = SG_STONE[2]
            put(img, cell, x, y, c)
        if w:
            face_darken(img, cell, cols[w], y, 0.74)
    if not foot:
        for k in range(1, 5):
            face_darken(img, cell, cols[k], 10, 0.8)  # under the impost


def gun_rack(img, cell, empty):
    """A gun shop's long-gun wall rack: a notched top rail and a cradle rail, four rifles' worth of slots,
    two rifles left standing muzzle-up (steel barrel, receiver, walnut stock) and a price tag on a bare
    slot. Empty: every slot bare, the unfaded outline of each rifle on the wall between the rails."""
    bx0, bx1, by0, by1 = face_box(cell)
    ya, yb = by0 + 1, by1 - 2
    slots = (2, 5, 8, 11)
    for y in range(ya + 2, yb):
        for i, sx in enumerate(slots):
            if empty or i in (1, 3):
                for x in (sx, sx + 1) if y > ya + 3 else (sx + 1,):
                    if cell.c[y, x] == FACE:
                        img[y, x] = (*shade(tuple(int(v) for v in img[y, x][:3]), 1.12), 255)
    for y, tone in ((ya, 0), (ya + 1, 1), (yb, 0), (yb + 1, 1)):
        rect(img, cell, 1, y, 14, y, GUN_RACK[tone])
    for sx in slots:
        put(img, cell, sx + 1, ya, GUN_RACK[1])
        put(img, cell, sx, yb, GUN_RACK[1])
        put(img, cell, sx + 1, yb, GUN_RACK[1])
    if empty:
        return
    for sx in (slots[0], slots[2]):
        for y in range(by0, ya + 3):
            put(img, cell, sx + 1, y, GUN_STEEL[0])
        put(img, cell, sx + 1, by0, GUN_STEEL[2])
        rect(img, cell, sx, ya + 3, sx + 1, ya + 3, GUN_STEEL[2])
        put(img, cell, sx, ya + 4, GUN_STEEL[1])
        for y in range(ya + 4, yb + 1):
            put(img, cell, sx + 1, y, WALNUT[0])
            if y > ya + 5:
                put(img, cell, sx, y, WALNUT[1])
        put(img, cell, sx, yb, WALNUT[2])
        put(img, cell, sx + 1, yb, WALNUT[2])
    put(img, cell, slots[3] + 1, ya + 2, NAIL)
    rect(img, cell, slots[3], ya + 3, slots[3] + 2, ya + 4, PRICE_TAG)


def handgun_board(img, cell, seed):
    """The handgun wall behind the counter: a framed pegboard, two rows of hooks each with its pistol's
    painted outline, all picked bare but one pistol (steel slide, dark grip) still hanging on its hook."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1, y0, y1 = 2, 13, by0 + 1, by1 - 2
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            edge = x in (x0, x1) or y in (y0, y1)
            c = PEGBOARD[1] if edge else PEGBOARD[2] if x % 4 == 0 and y % 3 == 0 else PEGBOARD[0]
            put(img, cell, x, y, c)
    left = ihash('left', seed) % 6
    for i, (hx, hy) in enumerate((hx, hy) for hy in (y0 + 2, y0 + 5) for hx in (x0 + 1, x0 + 5, x0 + 8)):
        put(img, cell, hx + 1, hy - 1, GUN_STEEL[2])
        if i == left:
            rect(img, cell, hx, hy, hx + 2, hy, GUN_STEEL[0])
            put(img, cell, hx + 2, hy, GUN_STEEL[2])
            put(img, cell, hx, hy + 1, GUN_STEEL[1])
        else:
            rect(img, cell, hx, hy, hx + 2, hy, TOOL_MARK)
            put(img, cell, hx, hy + 1, TOOL_MARK)


def deer_head(img, cell):
    """A mounted whitetail deer head on a shield-shaped wood plaque: antlers branching up off its crown,
    ears out to the sides, dark eyes, the face tapering to a black nose."""
    bx0, bx1, by0, by1 = face_box(cell)
    y = by0 + (3 if by1 - by0 > 12 else 0)
    rect(img, cell, 5, y + 6, 10, y + 8, PLAQUE[0])
    rect(img, cell, 10, y + 6, 10, y + 8, PLAQUE[1])
    rect(img, cell, 5, y + 8, 10, y + 8, PLAQUE[1])
    rect(img, cell, 7, y + 9, 8, y + 9, PLAQUE[1])
    tines = [((3, 0), 0), ((5, 0), 0), ((3, 1), 1), ((4, 1), 1), ((5, 1), 1), ((4, 2), 2), ((5, 2), 1), ((6, 2), 1)]
    for (x, dy), tone in tines:
        put(img, cell, x, y + dy, ANTLER[tone])
        put(img, cell, T - 1 - x, y + dy, ANTLER[tone])
    for x in (3, 4, 11, 12):
        put(img, cell, x, y + 3, FUR[1] if x in (3, 12) else FUR[0])
    rect(img, cell, 6, y + 3, 9, y + 5, FUR[0])
    rect(img, cell, 9, y + 4, 9, y + 5, FUR[1])
    put(img, cell, 6, y + 4, FUR[2])
    put(img, cell, 9, y + 4, FUR[2])
    rect(img, cell, 7, y + 6, 8, y + 6, FUR[0])
    put(img, cell, 8, y + 6, FUR[1])
    rect(img, cell, 7, y + 7, 8, y + 7, FUR[2])
    put(img, cell, 7, y + 5, FUR[3])
    put(img, cell, 8, y + 5, FUR[3])


def guns_ammo_sign(img, cell):
    """The shop's red GUNS / AMMO sign: a white crosshair at its west end, two lines of block lettering,
    screwed to the wall at its corners."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1, y0, y1 = 2, 13, by0 + 1, by0 + 6
    rect(img, cell, x0, y0, x1, y1, GUN_SIGN[0])
    rect(img, cell, x0, y1, x1, y1, GUN_SIGN[1])
    rect(img, cell, x1, y0, x1, y1, GUN_SIGN[1])
    cx, cy = x0 + 2, y0 + 3
    for dx, dy in ((-1, -2), (0, -2), (1, -2), (-2, -1), (2, -1), (-2, 0), (2, 0), (-2, 1), (2, 1), (-1, 2), (0, 2),
                   (1, 2), (0, 0)):
        put(img, cell, cx + dx, cy + dy, GUN_SIGN[2])
    rect(img, cell, x0 + 6, y0 + 1, x1 - 1, y0 + 2, GUN_SIGN[2])
    rect(img, cell, x0 + 6, y0 + 4, x1 - 2, y0 + 4, GUN_SIGN[2])
    put(img, cell, x0 + 9, y0 + 1, GUN_SIGN[0])
    put(img, cell, x0 + 9, y0 + 2, GUN_SIGN[0])
    for x, y in ((x0, y0), (x1, y0), (x0, y1), (x1, y1)):
        put(img, cell, x, y, NAIL)


def cage_door(img, cell):
    """The back cage's locked door on the partition's cut end: a heavy square-tube latch post beside the
    opening, the door leaf's top and bottom rails and hinge stile, a strap hasp across to the post, a brass
    padlock hanging shut through its staple, and a yellow KEEP LOCKED tag wired up beside it."""
    east = 'east' in cell.name
    cols = sorted([x for x in range(T) if face_span(cell, x)], reverse=east)
    bx0, bx1, by0, by1 = face_box(cell)
    for x, colour in ((cols[0], CAGE_STEEL[0]), (cols[1], CAGE_STEEL[1]), (cols[6], CAGE_STEEL[2])):
        for y in range(by0, by1 + 1):
            put(img, cell, x, y, colour)
    for y in (by0, by1 - 1):
        for x in cols[2:7]:
            put(img, cell, x, y, CAGE_STEEL[2])
    my = by0 + (by1 - by0) // 2 - 1
    for x in cols[:5]:
        put(img, cell, x, my, IRON[0])
    put(img, cell, cols[4], my, IRON[1])
    put(img, cell, cols[2], my - 1, IRON[1])
    put(img, cell, cols[1], my + 1, PADLOCK[2])
    put(img, cell, cols[3], my + 1, PADLOCK[2])
    for y in range(my + 2, my + 5):
        for x in cols[1:4]:
            put(img, cell, x, y, PADLOCK[1] if y == my + 4 or x == cols[3] else PADLOCK[0])
    put(img, cell, cols[2], my + 3, CAGE_STEEL[0])
    tx = sorted(cols[8:12])
    for y in range(by0 + 2, by0 + 5):
        for x in tx:
            put(img, cell, x, y, SIGN_YELLOW[1] if y == by0 + 4 else SIGN_BLACK if y == by0 + 3 and x in tx[1:3] else SIGN_YELLOW[0])
    put(img, cell, cols[7], by0 + 2, IRON[1])


WANTED_PAPER = [(222, 216, 200), (198, 186, 150), (164, 160, 152)]  # white bulletin, the yellowed one, the mugshot grey
STREETS = [(206, 204, 194), (172, 168, 156), (226, 224, 216)]  # map paper, a city block, a street
SECTORS = [(150, 172, 204), (162, 192, 152), (214, 200, 132)]  # blue, green, yellow patrol sectors
PRECINCT_STAR = (214, 176, 60)
ARMOR = [(86, 92, 102), (128, 134, 144), (40, 42, 48), (168, 174, 182)]  # steel plate, its lit edge, the seal, a rivet
KEYPAD = [(38, 40, 44), (146, 150, 156), (200, 52, 42)]  # housing, buttons, red LED
ARMORY_PLATE = [(226, 222, 210), (164, 40, 36), (36, 34, 32)]  # white plate, red band, black lettering


def wanted_poster(x0, y0, header, paper):
    """One 4x6 bulletin as {(x, y): colour}: a WANTED (black) or MISSING (red) header, a grey mugshot
    with a dark head-and-shoulders silhouette, a line of text, the shadowed foot."""
    px = {}
    for x in range(x0, x0 + 4):
        px[(x, y0)] = header
        for y in range(y0 + 1, y0 + 5):
            px[(x, y)] = paper
        px[(x, y0 + 5)] = shade(paper, 0.82)
    px[(x0 + 1, y0 + 1)] = px[(x0 + 2, y0 + 1)] = WANTED_PAPER[2]
    px[(x0 + 1, y0 + 2)] = px[(x0 + 2, y0 + 2)] = MUG[1]
    for x in range(x0, x0 + 4):
        px[(x, y0 + 3)] = MUG[1]
    px[(x0 + 1, y0 + 4)] = px[(x0 + 2, y0 + 4)] = INK
    return px


def wanted_posters(img, cell, seed, torn):
    """Three bulletins pinned to the wall in a staggered row: WANTED, a yellowed WANTED a row lower,
    MISSING; each with a push-pin and a drop shadow. Torn: the first ripped down to an unfaded patch and a
    scrap under its pin, the middle hanging askew by its last pin, the last torn across, its foot left."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0 = by0 + 1
    posters = [(1, y0, INK, WANTED_PAPER[0], 0), (6, y0 + 1, INK, WANTED_PAPER[1], 1),
               (11, y0, CLOSURE_RED, WANTED_PAPER[0], 2)]
    for x0, py, header, paper, pin in posters:
        px = wanted_poster(x0, py, header, paper)
        pin_at = (x0 + 1 + ihash('pin', seed, x0) % 2, py)
        if torn and x0 == 1:
            for (x, y) in px:
                face_darken(img, cell, x, y, 1.1)
            put(img, cell, *pin_at, PINS[pin])
            put(img, cell, pin_at[0] - 1, py, paper)
            put(img, cell, pin_at[0], py + 1, shade(paper, 0.82))
            continue
        if torn and x0 == 6:
            for (x, y) in px:
                face_darken(img, cell, x, y, 1.1)
            for (x, y), c in px.items():
                put(img, cell, x, y + (x - x0 + 1) // 2, c)
            for y in range(py + 1, py + 7):
                face_darken(img, cell, x0 + 4, y, 0.8)
            put(img, cell, x0, py, PINS[pin])
            continue
        if torn:
            for (x, y), c in px.items():
                if y >= py + 3 - (x + seed) % 2:
                    put(img, cell, x, y, c)
                else:
                    face_darken(img, cell, x, y, 1.1)
            put(img, cell, x0, py + 2, WANTED_PAPER[0])
            continue
        for (x, y), c in px.items():
            put(img, cell, x, y, c)
        for y in range(py + 1, py + 6):
            face_darken(img, cell, x0 + 4, y, 0.8)
        put(img, cell, *pin_at, PINS[pin])


def precinct_map(img, cell, seed):
    """A framed precinct street map: a black frame, pale paper ruled into city blocks by white streets,
    the blocks tinted into three patrol sectors, a gold star on the precinct house and coloured pushpins."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 1, 14
    y0 = by0 + 1
    y1 = min(y0 + 7, by1 - 1)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if x in (x0, x1) or y in (y0, y1):
                c = SNAP_FRAME
            elif (x - x0) % 3 == 0 or (y - y0) % 3 == 0:
                c = STREETS[2]
            else:
                c = SECTORS[0 if x < 6 else 1 if x < 10 else 2] if (x + y) % 5 else STREETS[1]
            put(img, cell, x, y, c)
    for y in range(y0 + 1, y1):
        put(img, cell, 6, y, shade(SECTORS[0], 0.7))
        put(img, cell, 10, y, shade(SECTORS[1], 0.7))
    put(img, cell, 8, y0 + 2, PRECINCT_STAR)
    pins = ((3, y0 + 2), (4, y0 + 5), (12, y0 + 2), (11, y0 + 5), (8, y0 + 5))
    for i, (x, y) in enumerate(pins):
        put(img, cell, x, y, PINS[(i + ihash('ppin', seed)) % 3])
    for x in range(x0 + 1, x1 + 1):
        face_darken(img, cell, x, y1 + 1, 0.78)


def armory_door(img, cell, front=False):
    """The armory's reinforced doorway on a band's cut end: a black seal at the opening, a heavy riveted
    steel jamb, a yellow-and-black hazard-striped edge, the jamb's shadow on the wall; on the run a header
    plate and a red-banded ARMORY plate on the wall beside it; on a tall wall's face under it a keypad with
    its red LED, a strap hasp padlocked across the jamb and a kick plate at the foot. Front: the military
    armory's outer door — a wider jamb, a lintel bolted across the run's top, a second rivet column, and a
    bigger ARMORY / AUTHORIZED PERSONNEL ONLY plate."""
    east = 'east' in cell.name
    cols = sorted([x for x in range(T) if face_span(cell, x)], reverse=east)
    foot = cell.name.startswith('face_end')
    off = 16 if foot else 0
    hazard, lit = ((5, 6), 7) if front else ((4, 5), 6)
    bx0, bx1, by0, by1 = face_box(cell)
    for y in range(by0, by1 + 1):
        Y = y + off
        header = not foot and y <= 7
        w = (len(cols) if header else 7) if front else 7 if header else 6
        for k, x in enumerate(cols[:w]):
            if k == 0:
                c = ARMOR[2]
            elif k == 1 or header and y == 7:
                c = ARMOR[1]
            elif k in hazard and not header:
                c = SIGN_YELLOW[0] if ((k + Y) // 2) % 2 else SIGN_BLACK
            elif k == lit:
                c = ARMOR[1]
            else:
                c = ARMOR[0]
            if not header and (k == 3 and Y % 4 == 1 or front and k == 2 and Y % 4 == 3):
                c = ARMOR[3]
            if front and header and y == 6 and k % 4 == 2:
                c = ARMOR[3]
            if foot and y >= by1 - 2 and k <= hazard[1]:
                c = ARMOR[3] if (k + y) % 2 else ARMOR[1]
            put(img, cell, x, y, c)
        if w < len(cols):
            face_darken(img, cell, cols[w], y, 0.72)
    if front and not foot:
        px = sorted(cols[9:15])
        py = by0 + 2
        for y in range(py, py + 7):
            for x in px:
                c = ARMORY_PLATE[0]
                if y in (py, py + 1):
                    c = ARMORY_PLATE[0] if y == py + 1 and x not in (px[0], px[-1]) and (x - px[0]) % 3 else ARMORY_PLATE[1]
                elif y == py + 3 and x not in (px[0], px[-1]) and x - px[0] != 3:
                    c = ARMORY_PLATE[2]
                elif y == py + 4 and x not in (px[0], px[-1]) and (x - px[0]) % 2:
                    c = shade(ARMORY_PLATE[2], 2.4)
                elif y == py + 6:
                    c = shade(ARMORY_PLATE[0], 0.78)
                put(img, cell, x, y, c)
        for x in (px[0], px[-1]):
            put(img, cell, x, py + 5, NAIL)
        return
    if not foot:
        px = sorted(cols[8:14])
        py = by0 + 3
        for y in range(py, py + 4):
            for x in px:
                c = ARMORY_PLATE[1] if y == py else ARMORY_PLATE[0]
                if y == py + 2 and x not in (px[0], px[-1]) and (x - px[0]) % 3:
                    c = ARMORY_PLATE[2]
                if y == py + 3:
                    c = shade(ARMORY_PLATE[0], 0.78)
                put(img, cell, x, y, c)
        for x in (px[0], px[-1]):
            put(img, cell, x, py + 1, NAIL)
        return
    kx = sorted(cols[7:10])
    for y in range(by0 + 1, by0 + 6):
        for x in kx:
            button = by0 + 2 <= y <= by0 + 4 and (x != kx[1] or y != by0 + 3)
            put(img, cell, x, y, KEYPAD[1] if button else KEYPAD[0])
    put(img, cell, kx[1], by0 + 1, KEYPAD[2])
    for x in cols[6:10]:
        face_darken(img, cell, x, by0 + 6, 0.8)
    my = by0 + 7
    for x in cols[:5]:
        put(img, cell, x, my, IRON[0])
    put(img, cell, cols[4], my, IRON[1])
    put(img, cell, cols[2], my - 1, IRON[1])
    put(img, cell, cols[1], my + 1, PADLOCK[2])
    put(img, cell, cols[3], my + 1, PADLOCK[2])
    for y in range(my + 2, my + 5):
        for x in cols[1:4]:
            put(img, cell, x, y, PADLOCK[1] if y == my + 4 or x == cols[3] else PADLOCK[0])
    put(img, cell, cols[2], my + 3, ARMOR[2])


OD_BOARD = [(92, 98, 66), (66, 72, 48)]  # olive-drab hardboard, its shadow edge
ROSTER_MARK = [(64, 118, 60), (160, 44, 38)]  # green tick (on duty), red cross (AWOL)
PROPAGANDA = [(196, 184, 146), (156, 42, 36), (46, 54, 84), (222, 214, 190), (36, 34, 32)]  # khaki, red, navy, cream, black
SLIT_FRAME = [(84, 90, 86), (60, 64, 62), (118, 124, 120)]  # painted steel frame, its shadow, the lit sill
WIRE = (58, 64, 74)


def duty_roster(img, cell, seed, torn):
    """The duty roster on an olive-drab clipboard: steel clip, a black DUTY ROSTER header, a column of
    names (ink dashes) beside a ruled column of shift boxes, ticked green, one crossed red. Torn: the
    sheet ripped off under the clip — a jagged strip left in it, the bare board, pin holes, one name."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 11
    y0 = by0 + 1
    y1 = min(y0 + 8, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, OD_BOARD[0])
    rect(img, cell, x0, y1, x1, y1, OD_BOARD[1])
    rect(img, cell, x1, y0, x1, y1, OD_BOARD[1])
    rect(img, cell, x0 + 2, y0, x1 - 2, y0, VENT_METAL)
    put(img, cell, (x0 + x1) // 2, y0 - 1, FRAME)  # the nail
    if torn:
        for x in range(x0 + 1, x1):
            for y in range(y0 + 1, y0 + 2 + ihash('rip', seed, x) % 2):
                put(img, cell, x, y, NOTICE[0])
        put(img, cell, x0 + 2, y0 + 1, INK)
        put(img, cell, x0 + 3, y0 + 1, INK)
        for x, y in ((x0 + 2, y0 + 5), (x1 - 2, y0 + 6)):
            put(img, cell, x, y, OD_BOARD[1])
        if ihash('scrap', seed) % 2:
            put(img, cell, x0 + 1, y1 - 1, NOTICE[1])
            put(img, cell, x0 + 2, y1 - 1, NOTICE[1])
        return
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 1, NOTICE[0])
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y0 + 1, INK)
    for y in range(y0 + 3, y1, 2):
        rect(img, cell, x0 + 1, y, x0 + 3 - ihash('name', seed, y) % 2, y, INK)
        put(img, cell, x0 + 4, y, NOTICE[1])
        put(img, cell, x0 + 5, y, ROSTER_MARK[1] if ihash('awol', seed, y) % 5 == 0 else ROSTER_MARK[0])
    for y in range(y0 + 2, y1):
        put(img, cell, x0 + 4, y, NOTICE[1])


def propaganda_poster(img, cell, seed, torn):
    """A 90s recruit-office / LOOSE LIPS style poster: a red header band with cream lettering, a navy
    field with a white star over a black helmet silhouette, a khaki foot with the slogan in black.
    Torn: ripped away from one lower corner in a jagged diagonal — the wall showing through, the flap
    curled, the tape left at the top corners."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 11
    y0 = by0 + 1
    y1 = min(y0 + 8, by1 - 1)
    khaki, red, navy, cream, black = PROPAGANDA
    px = {}
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            px[(x, y)] = khaki
    for x in range(x0, x1 + 1):
        px[(x, y0)] = red
        px[(x, y0 + 1)] = cream if x0 < x < x1 and (x + ihash('head', seed)) % 3 else red
    for y in range(y0 + 2, y1 - 2):
        for x in range(x0, x1 + 1):
            px[(x, y)] = navy
    sx, sy = (x0 + x1) // 2, y0 + 3
    for dx, dy in ((0, -1), (-2, 0), (-1, 0), (0, 0), (1, 0), (2, 0), (-1, 1), (0, 1), (1, 1), (-1, 2), (1, 2)):
        px[(sx + dx, sy + dy)] = cream  # the star
    for x in range(x0 + 1, x1):
        if (x - x0) % 4 != 3:
            px[(x, y1 - 1)] = black  # the slogan
    for x in range(x0 + 2, x1 - 1 - ihash('slogan', seed) % 2):
        px[(x, y1)] = shade(khaki, 0.7)
    torn_edge = {}
    if torn:
        flip = ihash('tear', seed) % 2
        for (x, y) in list(px):
            u = x1 - x if flip else x - x0
            if y - y0 > 3 + u // 2 + ihash('jag', seed, x) % 2:
                del px[(x, y)]
            elif y - y0 == 3 + u // 2 + ihash('jag', seed, x) % 2:
                torn_edge[(x, y)] = PAPER_EDGE
    for (x, y), c in px.items():
        put(img, cell, x, y, torn_edge.get((x, y), c))
    for x in (x0, x1):
        put(img, cell, x, y0, TAPE)
    if torn:
        put(img, cell, x0 + (x1 - x0) * (1 - ihash('tear', seed) % 2), y1, TAPE)  # the tape the foot tore off
    else:
        put(img, cell, x1, y1, shade(khaki, 0.6))  # the lifted corner


def window_high(img, cell, seed, state):
    """A small high slit window under the ceiling: a painted steel frame, two panes of wired glass over a
    dark outside (the wire mesh, a glint), a lit sill with grime run down under it. Boarded: a plywood
    board nailed over the frame. Broken: the panes knocked out to the night, shards left in the frame."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 3, 12
    y0 = by0 + 1
    y1 = y0 + 4
    rect(img, cell, x0, y0, x1, y1, SLIT_FRAME[0])
    rect(img, cell, x0, y1, x1, y1, SLIT_FRAME[2])
    for x in range(x0 + 1, x1):
        face_darken(img, cell, x, y1 + 1, 0.8 if ihash('drip', seed, x) % 3 else 0.7)
    gy0, gy1 = y0 + 1, y1 - 1
    mx = (x0 + x1) // 2
    for y in range(gy0, gy1 + 1):
        for x in range(x0 + 1, x1):
            if x == mx:
                c = SLIT_FRAME[1]
            elif state == 'broken':
                edge = x in (x0 + 1, x1 - 1, mx - 1, mx + 1) and ihash('shard', seed, x, y) % 3 == 0
                c = GLASS_DARK if edge else NIGHT[2] if ihash('star', seed, x, y) % 19 == 0 else NIGHT[0]
            else:
                c = WIRE if (x + y) % 3 == 0 else GLASS_DARK
            put(img, cell, x, y, c)
    if state == 'clear':
        put(img, cell, x0 + 2, gy0, GLASS_GLINT)
        put(img, cell, mx + 2, gy0, GLASS_GLINT)
    elif state == 'boarded':
        for y in range(y0 - 1, y1 + 1):
            for x in range(x0 - 1, x1 + 2):
                put(img, cell, x, y, PLYWOOD[1] if (x + ihash('grain', seed, y)) % 5 == 0 else PLYWOOD[0])
        for x in range(x0 - 1, x1 + 2):
            put(img, cell, x, y1 + 1, PLYWOOD[2])
        for x, y in ((x0, y0), (x1, y0), (x0, y1), (x1, y1)):
            put(img, cell, x, y, NAIL)


RUBBER = [(40, 38, 38), (26, 24, 26), (64, 62, 60)]  # tread, groove / shadow, the lit shoulder
RACK_STEEL = [(122, 128, 136), (84, 88, 96)]  # painted rack tube, its shadow
BELT = [(30, 28, 30), (58, 56, 54)]  # V-belt, its lit edge
HOSE = [(52, 62, 56), (96, 108, 100), (168, 172, 178)]  # radiator hose, its highlight, the clamp
PART_TAG = (214, 196, 120)
SHOP_CAL = [(226, 222, 210), (40, 72, 150), (230, 196, 60), (132, 124, 110)]  # page, supplier blue, yellow, grid
CAL_PHOTO = [(132, 170, 196), (110, 108, 104), (178, 42, 36), (196, 220, 232), (30, 28, 30)]  # sky, road, car, glass / chrome glint, tyres
OIL_TIN = [(54, 112, 70), (40, 84, 52), (222, 214, 190), (206, 170, 64), (34, 32, 30)]  # green field, rim, cream, gold can, black


TIRE = ('.####.', '#@##@#', '##..##', '##..##', '#@##@#', '.####.')  # side-on tire: rubber, bead, the open middle


def tire_rack(img, cell, seed, empty):
    """A steel wall rack of tires: a cradle rail on two wall brackets, two tires stood side-on in it
    (black rubber, a lit shoulder, the wall seen through the bead). Empty: the rail bare but for one tire,
    rubber scuffs left on the wall where the other leaned."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0 = by0 + 1
    ry = y0 + len(TIRE)
    rect(img, cell, 1, ry, 14, ry, RACK_STEEL[0])
    for x in (3, 12):
        put(img, cell, x, ry + 1, RACK_STEEL[1])
    left = ihash('tire', seed) % 2
    for i, tx in enumerate((2, 8)):
        if empty and i != left:
            for dx, dy in ((0, 2), (0, 3), (5, 2), (1, 5), (4, 5)):
                face_darken(img, cell, tx + dx, y0 + dy, 0.7)
            continue
        for dy, row in enumerate(TIRE):
            for dx, ch in enumerate(row):
                x, y = tx + dx, y0 + dy
                if ch == '#':
                    put(img, cell, x, y, RUBBER[2] if dy == 0 or (dx == 0 and dy < 3) else RUBBER[0])
                elif ch == '@':
                    put(img, cell, x, y, RUBBER[1])
                elif ch == '.' and 0 < dy < len(TIRE) - 1:
                    face_darken(img, cell, x, y, 0.6)
        put(img, cell, tx + 6, y0 + 4, RUBBER[1])  # its shadow on the wall


def fan_belts(img, cell, seed):
    """Fan belts and a radiator hose hung off a wooden peg rail: steel hooks, three black V-belt loops of
    different lengths (a yellow parts tag on one), a moulded hose bent at the elbow with a clamp at its end."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0, y1 = by0 + 1, by1 - 1
    rect(img, cell, 1, y0, 14, y0, KEY_BOARD[0])
    rect(img, cell, 1, y0 + 1, 14, y0 + 1, KEY_BOARD[1])
    for i, hx in enumerate((3, 6, 9)):
        put(img, cell, hx, y0 + 2, TOOL_STEEL[0])
        drop = min(y0 + 4 + (i * 2 + ihash('belt', seed, i)) % 4, y1)
        for y in range(y0 + 2, drop + 1):
            put(img, cell, hx - 1, y, BELT[1] if y == y0 + 2 else BELT[0])
            put(img, cell, hx + 1, y, BELT[0])
        put(img, cell, hx, drop, BELT[0])
        if i == 1:
            rect(img, cell, hx - 1, y0 + 4, hx, y0 + 5, PART_TAG)
    put(img, cell, 12, y0 + 2, TOOL_STEEL[0])
    for y in range(y0 + 3, y0 + 6):
        put(img, cell, 11, y, HOSE[1])
        put(img, cell, 12, y, HOSE[0])
    for x, y in ((12, y0 + 6), (13, y0 + 6), (13, y0 + 7)):
        put(img, cell, x, y, HOSE[0])
    put(img, cell, 11, y0 + 6, HOSE[0])
    put(img, cell, 12, y0 + 7, HOSE[1])
    rect(img, cell, 12, y0 + 8, 13, y0 + 8, HOSE[2])  # the clamp


def shop_calendar(img, cell, seed):
    """A parts-supplier wall calendar, the 90s shop staple kept clean: a blue supplier header with a
    yellow logo stripe, a photo of a red classic car on a grey road under a blue sky, the month grid
    below with a few days crossed off, hung on a nail."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 11
    y0 = by0
    y1 = by1 - 1
    page, blue, yellow, grid = SHOP_CAL
    sky, road, car, lit, tyre = CAL_PHOTO
    rect(img, cell, x0, y0, x1, y1, page)
    rect(img, cell, x0, y0, x1, y0, blue)
    rect(img, cell, x0 + 2, y0, x1 - 2, y0, yellow)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y0 + 2, sky)
    rect(img, cell, x0 + 1, y0 + 3, x1 - 1, y0 + 3, road)
    rect(img, cell, x0 + 2, y0 + 1, x0 + 4, y0 + 1, car)  # the cab
    rect(img, cell, x0 + 1, y0 + 2, x1 - 1, y0 + 2, car)  # the body
    put(img, cell, x0 + 4, y0 + 1, lit)  # the windscreen
    put(img, cell, x1 - 1, y0 + 2, yellow)  # a headlight
    put(img, cell, x0 + 2, y0 + 3, tyre)
    put(img, cell, x1 - 2, y0 + 3, tyre)
    for y in range(y0 + 5, y1 + 1, 2):
        for x in range(x0 + 1, x1, 2):
            put(img, cell, x, y, grid)
    for n in range(2 + ihash('days', seed) % 3):
        put(img, cell, x0 + 1 + 2 * n, y0 + 5, CAL_MARK)
    rect(img, cell, x0, y1, x1, y1, PAPER_EDGE)
    put(img, cell, (x0 + x1) // 2, y0 - 1, NAIL)


def oil_sign(img, cell, seed):
    """A vintage motor-oil tin sign: a green field in a darker rolled rim, a gold oil can pouring a drop,
    cream lettering in two lines, rust bloomed at its corners and screwed to the wall."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1, y0, y1 = 2, 13, by0 + 1, by0 + 7
    green, rim, cream, gold, black = OIL_TIN
    rect(img, cell, x0, y0, x1, y1, green)
    for x in range(x0, x1 + 1):
        put(img, cell, x, y0, rim)
        put(img, cell, x, y1, rim)
    for y in range(y0, y1 + 1):
        put(img, cell, x0, y, rim)
        put(img, cell, x1, y, rim)
    rect(img, cell, x0 + 2, y0 + 3, x0 + 4, y0 + 5, gold)  # the can
    put(img, cell, x0 + 3, y0 + 2, gold)  # its spout
    put(img, cell, x0 + 4, y0 + 2, black)
    put(img, cell, x0 + 5, y0 + 3, black)  # the drop
    for x in range(x0 + 6, x1 - 1):
        if x != x0 + 8:
            put(img, cell, x, y0 + 2, cream)
    for x in range(x0 + 6, x1 - 1):
        if (x - x0) % 3:
            put(img, cell, x, y0 + 4, cream)
    for x in range(x0 + 6, x1 - 2):
        put(img, cell, x, y0 + 5, shade(cream, 0.8))
    for x, y in ((x0, y0), (x1, y0), (x0, y1), (x1, y1)):
        put(img, cell, x, y, NAIL)
    for i, (x, y) in enumerate(((x0 + 1, y1), (x1 - 1, y0), (x1, y0 + 1), (x0, y1 - 1))):
        if ihash('rust', seed, i) % 3:
            put(img, cell, x, y, RUST)


NEWSPRINT = [(214, 202, 156), (174, 160, 118), (62, 58, 52)]  # yellowed clipping, its edge, the print
SNAPSHOT = [(226, 222, 210), (112, 110, 104), (64, 62, 60)]  # photo's white border, grey print, the figure
RED_STRING = (176, 36, 32)
FISH = [(156, 128, 84), (198, 192, 172), (96, 78, 54), (30, 26, 22)]  # dried flank, silver belly, dark back / tail, eye


def string_line(img, cell, a, b, colour, upto=1.0):
    """A taut string from pin `a` to pin `b` (or only the first `upto` of it — a snapped end)."""
    (ax, ay), (bx, by) = a, b
    n = max(abs(bx - ax), abs(by - ay))
    for i in range(int(n * upto) + 1):
        put(img, cell, round(ax + (bx - ax) * i / n), round(ay + (by - ay) * i / n), colour)


def clipping(img, cell, x0, y0, x1, y1, seed):
    """A yellowed newspaper clipping: a dark headline row, sparse print below, a shadowed edge."""
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            c = NEWSPRINT[1] if x == x1 or y == y1 else NEWSPRINT[0]
            if y == y0 + 1 and x0 < x < x1:
                c = NEWSPRINT[2]
            elif y0 + 1 < y < y1 and x0 < x < x1 and ihash('print', seed, x, y) % 3 == 0:
                c = NEWSPRINT[1]
            put(img, cell, x, y, c)


def conspiracy_wall(img, cell, seed, torn):
    """A hermit's conspiracy wall tacked straight onto the boards: three yellowed newspaper clippings (a
    dark headline, dotted print), a snapshot, a circled spot, red string zig-zagging pin to pin across
    them, charcoal question marks. Torn: the clippings ripped off — paler unfaded patches, scraps left
    under the pins, one clipping hanging askew by its last pin — the string snapped, its ends dangling."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0 = by0 + 1
    clips = [(1, y0, 4, y0 + 3), (10, y0, 14, y0 + 2), (2, y0 + 5, 5, y0 + 7)]
    photo = (7, y0 + 1, 9, y0 + 3)
    ring = (12, y0 + 5)
    pins = [(2, y0), (8, y0 + 1), (12, y0), (3, y0 + 5), (ring[0], ring[1] - 1)]
    ring_px = [(ring[0] + dx, ring[1] + dy) for dx, dy in ((-1, -1), (0, -1), (1, -1), (-1, 0), (1, 0),
                                                           (-1, 1), (0, 1), (1, 1))]
    if not torn:
        for k, (x0, ya, x1, yb) in enumerate(clips):
            clipping(img, cell, x0, ya, x1, yb, seed + k)
        x0, ya, x1, yb = photo
        rect(img, cell, x0, ya, x1, yb, SNAPSHOT[0])
        put(img, cell, x0 + 1, ya + 1, SNAPSHOT[1])
        put(img, cell, x0 + 1, yb - 1 + 1, SNAPSHOT[2])
        for x, y in ring_px:
            put(img, cell, x, y, CAL_MARK)
        put(img, cell, ring[0], ring[1], CHARCOAL)
        for a, b in ((0, 1), (1, 3), (1, 4), (2, 4)):
            string_line(img, cell, pins[a], pins[b], RED_STRING)
        for k, (px, py) in enumerate(pins):
            put(img, cell, px, py, PINS[k % 3])
        for x, y in ((14, y0 + 4), (14, y0 + 6), (7, y0 + 6), (8, y0 + 5)):
            put(img, cell, x, y, CHARCOAL)
        return
    for x0, ya, x1, yb in clips[:2] + [photo]:
        for y in range(ya, yb + 1):
            for x in range(x0, x1 + 1):
                if cell.c[y, x] == FACE:
                    img[y, x] = (*shade(tuple(int(v) for v in img[y, x][:3]), 1.14), 255)
    put(img, cell, 1, y0, NEWSPRINT[0])
    put(img, cell, 3, y0, NEWSPRINT[1])
    put(img, cell, 2, y0 + 1, NEWSPRINT[0])
    put(img, cell, 11, y0, NEWSPRINT[1])
    x0, ya, x1, yb = clips[2]
    for y in range(ya, yb + 1):
        for x in range(x0, x1 + 1):
            if (x, y) in ((x1, yb), (x1 - 1, yb)):
                continue  # the torn-off corner
            c = NEWSPRINT[1] if x == x1 or y == yb else NEWSPRINT[2] if y == ya + 1 and x > x0 else NEWSPRINT[0]
            put(img, cell, x + (y - ya + 1) // 2 - 1 + (x - x0 > 1), y + (x - x0) // 2, c)
    for x, y in ring_px[:5]:
        put(img, cell, x, y, CAL_MARK)
    string_line(img, cell, pins[0], (4, y0 + 3), RED_STRING, upto=0.7)
    string_line(img, cell, pins[2], (13, y0 + 3), RED_STRING)
    string_line(img, cell, pins[4], (10, y0 + 6), RED_STRING, upto=0.8)
    for k, (px, py) in enumerate(pins):
        put(img, cell, px, py, PINS[k % 3] if k != 1 else CORK[3])


def dried_fish(img, cell, seed):
    """A cord strung between two nails, sagging a pixel mid-span, four small fish hung from it by their
    tails to dry: the forked dark tail above the knot, a shrivelled brown flank over a silver belly, the
    dark head hanging lowest with its eye — one shorter, one hung askew."""
    bx0, bx1, by0, by1 = face_box(cell)
    cy = by0 + 1
    for x in range(1, 15):
        put(img, cell, x, cy + (1 if 5 <= x <= 10 else 0), ROPE[1])
    for x in (1, 14):
        put(img, cell, x, cy, NAIL)
    for i, fx in enumerate((2, 5, 8, 11)):
        ky = cy + (1 if 5 <= fx <= 10 else 0)
        size = 3 - (1 if ihash('fish', seed, i) % 3 == 0 else 0)
        lean = 1 if ihash('lean', seed, i) % 4 == 0 else 0
        put(img, cell, fx - 1, ky - 1, FISH[2])
        put(img, cell, fx + 1, ky - 1, FISH[2])
        put(img, cell, fx, ky, FISH[2])
        put(img, cell, fx, ky + 1, FISH[0])
        for d in range(2, size + 2):
            x = fx + (lean if d > 2 else 0)
            put(img, cell, x, ky + d, FISH[0])
            put(img, cell, x + 1, ky + d, FISH[1])
        x = fx + (lean if size > 1 else 0)
        put(img, cell, x, ky + size + 2, FISH[2])
        put(img, cell, x + 1, ky + size + 2, FISH[3])


NICHE_VOID = [(16, 14, 18), (30, 28, 34)]  # the dark loculus, its dim inner lip
MARBLE = [(204, 200, 190), (176, 172, 162), (150, 146, 138)]  # name plate, its veining / lower edge, a chip
BRONZE = [(150, 116, 58), (104, 80, 42)]  # rosette bolt, its shadow
BONE = [(214, 206, 184), (172, 164, 142), (96, 90, 78)]  # bone, its shaded side, the eye sockets
GATE_IRON = [(36, 34, 38), (70, 68, 72), (112, 84, 62)]  # wrought bar, its lit edge, a rust bloom
WEB = [(196, 194, 186), (156, 154, 150)]  # fresh strand, the dusty sag between them


def crypt_niche_frame(img, cell):
    """A burial niche's recess on the stone: a dressed-stone surround with its joints, the slot itself
    sunk under a shadowed lintel, a sill below it. Returns the slot box (x0, x1, y0, y1)."""
    x0, x1, y0, y1 = 3, 12, 8, 12
    for x in range(x0 - 1, x1 + 2):
        put(img, cell, x, y0 - 1, SG_STONE[0] if x < x1 + 1 else SG_STONE[1])
        put(img, cell, x, y1 + 1, SG_STONE[0] if x < x1 + 1 else SG_STONE[1])
        face_darken(img, cell, x, y1 + 2, 0.7)
    for y in range(y0, y1 + 1):
        put(img, cell, x0 - 1, y, SG_STONE[1])
        put(img, cell, x1 + 1, y, SG_STONE[2])
        face_darken(img, cell, x1 + 2, y, 0.78)
    put(img, cell, 8, y0 - 1, SG_STONE[2])
    return x0, x1, y0, y1


def crypt_niche(img, cell, seed, robbed):
    """A loculus in the crypt wall. Sealed: a marble name plate set in the slot, a bronze rosette at each
    corner, two lines of inscription (a name, the dates) and a faint vein. Robbed: the plate smashed off,
    a jagged corner left under its bolt, the dark slot showing a skull and a long bone, chips on the sill."""
    x0, x1, y0, y1 = crypt_niche_frame(img, cell)
    if not robbed:
        rect(img, cell, x0, y0, x1, y1, MARBLE[0])
        for x in range(x0, x1 + 1):
            put(img, cell, x, y1, MARBLE[1])
        for x, y in ((x0, y0), (x1, y0), (x0, y1), (x1, y1)):
            put(img, cell, x, y, BRONZE[0] if y == y0 else BRONZE[1])
        for x in range(x0 + 2, x1 - 1):
            if ihash('name', seed, x) % 4:
                put(img, cell, x, y0 + 1, INK)
        for x in range(x0 + 3, x1 - 2):
            if x != 7 + ihash('dash', seed) % 2:
                put(img, cell, x, y0 + 3, MARBLE[2])
        vx = x0 + 1 + ihash('vein', seed) % 3
        for y in range(y0, y1):
            put(img, cell, vx + (y - y0) // 2, y, MARBLE[1])
        return
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            put(img, cell, x, y, NICHE_VOID[1] if y == y0 or x == x0 else NICHE_VOID[0])
    for x, y, c in ((x0, y0, BRONZE[0]), (x0 + 1, y0, MARBLE[1]), (x0 + 2, y0, MARBLE[2]), (x0, y0 + 1, MARBLE[1]),
                    (x0 + 1, y0 + 1, MARBLE[2]), (x0, y0 + 2, MARBLE[2]), (x1, y1, BRONZE[1]), (x1 - 1, y1, MARBLE[2])):
        put(img, cell, x, y, c)
    flip = ihash('skull', seed) % 2
    sx = x1 - 4 if flip else x0 + 2
    for dx, dy, c in ((0, 0, BONE[0]), (1, 0, BONE[0]), (2, 0, BONE[0]), (3, 0, BONE[1]),
                      (0, 1, BONE[2]), (1, 1, BONE[0]), (2, 1, BONE[2]), (3, 1, BONE[1]),
                      (1, 2, BONE[1]), (2, 2, BONE[1])):
        put(img, cell, sx + dx, y1 - 2 + dy, c)
    bx = list(range(x0 + 1, x1 - 4)) if flip else list(range(x0 + 7, x1))
    for x in bx:
        put(img, cell, x, y1, BONE[1])
    put(img, cell, bx[0], y1 - 1, BONE[0])
    put(img, cell, bx[-1], y1 - 1, BONE[0])
    for x in (x0 + 2 + ihash('chip', seed) % 3, x1 - 3):
        put(img, cell, x, y1 + 1, MARBLE[1])
    put(img, cell, x1 - 1, y1 + 3, MARBLE[2])


def iron_gate(img, cell, seed):
    """A sealed wrought-iron gate over a dark ossuary bay: a stone round-headed opening, the dark beyond
    with a far row of skulls just catching the light, iron bars with spear finials under the arch, a
    lock rail and a padlock hanging off it, rust blooming at the bars' feet."""
    x0, x1, y0, y1 = 3, 12, 8, 15
    for y in range(y0 - 1, y1 + 1):
        inset = 2 if y == y0 - 1 else 1 if y == y0 else 0
        for x in range(x0 + inset, x1 - inset + 1):
            put(img, cell, x, y, NICHE_VOID[0] if y > y0 or x in range(x0 + 2, x1 - 1) else NICHE_VOID[1])
        put(img, cell, x0 - 1 + inset, y, SG_STONE[0])
        put(img, cell, x1 + 1 - inset, y, SG_STONE[1])
        face_darken(img, cell, x1 + 2 - inset, y, 0.76)
    for x in range(x0 + 2, x1 - 1):
        put(img, cell, x, y0 - 2, SG_STONE[0])
    put(img, cell, 8, y0 - 2, SG_STONE[2])
    for x in range(x0 + 1, x1, 3):
        put(img, cell, x, y1 - 1, BONE[2])
        put(img, cell, x + 1, y1 - 1, BONE[2])
    for x in range(x0 + 1, x1 + 1, 2):
        top = y0 + (1 if x in (x0 + 1, x1) else 0)
        put(img, cell, x, top - 1, GATE_IRON[1])
        for y in range(top, y1 + 1):
            put(img, cell, x, y, GATE_IRON[2] if y >= y1 - ihash('rust', seed, x) % 2 else GATE_IRON[0])
    for x in range(x0, x1 + 1):
        put(img, cell, x, y0 + 3, GATE_IRON[0])
        put(img, cell, x, y1 - 1, GATE_IRON[0] if x % 2 else GATE_IRON[1])
    lx = 7
    put(img, cell, lx, y0 + 4, IRON[1])
    put(img, cell, lx + 1, y0 + 5, IRON[1])
    for y in range(y0 + 6, y0 + 8):
        for x in (lx, lx + 1):
            put(img, cell, x, y, PADLOCK[1] if y == y0 + 7 else PADLOCK[0])


def cobweb(img, cell, seed):
    """A cobweb strung in the corner under the cap: thin translucent radials fanning from the corner,
    sagging rings across them, a loose strand down the wall with a dust-grey spider at its end. Its
    side by seed."""
    east = ihash('web', seed) % 2
    fx = (lambda x: T - 1 - x) if east else (lambda x: x)
    by0 = 6
    strands = {}
    radials = ((1, 8), (4, 6), (6, 3), (8, 1))
    for ex, ey in radials:
        n = max(ex, ey)
        for i in range(n + 1):
            p = (round(ex * i / n), round(ey * i / n))
            strands[p] = max(strands.get(p, 0), 0.62 - 0.03 * i)
    for r in (3, 5, 7):
        pts = [(round(ex * r / 8), round(ey * r / 8)) for ex, ey in radials]
        for (ax, ay), (bx, by) in zip(pts, pts[1:]):
            for i in range(1, 4):
                t = i / 4
                sag = 1 if i == 2 and r > 3 else 0
                p = (round(ax + (bx - ax) * t + sag * 0.5), round(ay + (by - ay) * t + sag))
                strands[p] = max(strands.get(p, 0), 0.4)
    for (x, y), a in strands.items():
        glow_tint(img, cell, fx(x), by0 + y, WEB[0], a)
    sx = 10 + ihash('drop', seed) % 3
    n = 4 + ihash('len', seed) % 3
    for y in range(by0, by0 + n):
        glow_tint(img, cell, fx(sx), y, WEB[1], 0.5)
    put(img, cell, fx(sx), by0 + n, CHARCOAL)
    put(img, cell, fx(sx - 1), by0 + n, GATE_IRON[1])
    put(img, cell, fx(sx + 1), by0 + n, GATE_IRON[1])
    put(img, cell, fx(sx), by0 + n + 1, CHARCOAL)


CHOW_CHART = [(214, 204, 172), (92, 98, 66), (226, 218, 192), (36, 34, 32)]  # aged cream paper, olive header, its lettering, the slogan
FOOD_GROUPS = {'G': (78, 132, 62), 'O': (210, 132, 50), 'R': (166, 48, 40), 'Y': (220, 192, 70), 'B': (150, 104, 62),
               'W': (232, 230, 220), 'P': (122, 78, 120), '+': (60, 56, 50)}  # the BASIC 7: leafy, citrus, meat, butter, bread, milk, potato / fruit, the hub
FOOD_WHEEL = ('.GGOO.', 'GGGOOR', 'YY+RRR', 'BBWWPP', '.BWWP.')
KITCHEN_DARK = [(30, 28, 28), (46, 42, 40), (64, 60, 58)]  # the dark kitchen through the hatch, a far shelf, a pot's rim
TRAY = [(138, 142, 146), (100, 104, 110)]  # a steel mess tray, its shadowed lip


def nutrition_poster(img, cell, seed, torn):
    """A 50s-60s military chow-line nutrition chart: an olive header with cream lettering, the BASIC 7
    food-group wheel (leafy green, citrus orange, meat red, butter yellow, bread brown, milk white, potato
    purple round a dark hub) on aged cream paper, a black slogan line under it, taped at the top. Torn:
    ripped away from one lower corner in a jagged diagonal, the tape the foot tore off left behind."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 11
    y0 = by0 + 1
    y1 = min(y0 + 8, by1 - 1)
    paper, olive, letter, black = CHOW_CHART
    px = {(x, y): paper for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)}
    for x in range(x0, x1 + 1):
        px[(x, y0)] = olive
        px[(x, y0 + 1)] = letter if x0 < x < x1 and (x + ihash('head', seed)) % 3 else olive
    for dy, row in enumerate(FOOD_WHEEL):
        for dx, ch in enumerate(row):
            if ch != '.' and y0 + 2 + dy <= y1:
                px[(x0 + 1 + dx, y0 + 2 + dy)] = FOOD_GROUPS[ch]
    if y0 + 7 <= y1:
        for x in range(x0 + 1, x1):
            if (x - x0) % 3 != 2:
                px[(x, y0 + 7)] = black
    for y in range(y0 + 8, y1 + 1):
        for x in range(x0 + 2, x1 - 1 - ihash('foot', seed) % 2):
            px[(x, y)] = shade(paper, 0.78)
    torn_edge = {}
    if torn:
        flip = ihash('tear', seed) % 2
        for (x, y) in list(px):
            u = x1 - x if flip else x - x0
            cut = 3 + u // 2 + ihash('jag', seed, x) % 2
            if y - y0 > cut:
                del px[(x, y)]
            elif y - y0 == cut:
                torn_edge[(x, y)] = PAPER_EDGE
    for (x, y), c in px.items():
        put(img, cell, x, y, torn_edge.get((x, y), c))
    for x in (x0, x1):
        put(img, cell, x, y0, TAPE)
    if torn:
        put(img, cell, x0 + (x1 - x0) * (1 - ihash('tear', seed) % 2), y1, TAPE)
    else:
        put(img, cell, x1, y1, shade(paper, 0.6))  # the lifted corner


def serving_window(img, cell, seed, shuttered):
    """The mess hall's serving window: a pass-through hatch in a stainless frame (lit west jamb, shadowed
    east), the dark kitchen beyond it — a far shelf of pots, a ladle hung off the lintel — over a stainless
    sill-counter with its lit top, front lip and shadow on the wall below, a steel tray or two left on it.
    Shuttered: the roll-down steel shutter pulled shut over the hatch, its bottom rail padlocked to the sill."""
    bx0, bx1, by0, by1 = face_box(cell)
    top, sill = by0 + 1, by0 + 6
    rect(img, cell, 1, top, 14, top, STAINLESS[0])
    rect(img, cell, 1, top, 1, sill - 1, STAINLESS[3])
    rect(img, cell, 14, top, 14, sill - 1, STAINLESS[2])
    if shuttered:
        for y in range(top + 1, sill):
            rect(img, cell, 2, y, 13, y, ROLLUP[0] if (y - top) % 2 else ROLLUP[2])
        rect(img, cell, 2, sill - 1, 13, sill - 1, ROLLUP[1])
        put(img, cell, 7, sill - 1, PADLOCK[2])
        put(img, cell, 8, sill - 1, PADLOCK[2])
        put(img, cell, 3 + ihash('dent', seed) % 6, top + 2, ROLLUP[2])  # a dent in a slat
    else:
        rect(img, cell, 2, top + 1, 13, sill - 1, KITCHEN_DARK[0])
        rect(img, cell, 2, top + 1, 13, top + 1, shade(STAINLESS[2], 0.6))  # the lintel's shadow inside
        rect(img, cell, 3, top + 3, 12, top + 3, KITCHEN_DARK[1])  # the far shelf
        for x in (4, 6, 10):
            put(img, cell, x + ihash('pot', seed, x) % 2, top + 2, KITCHEN_DARK[2])
        lx = 9 + ihash('ladle', seed) % 3
        put(img, cell, lx, top + 1, STAINLESS[1])
        put(img, cell, lx, top + 2, STAINLESS[1])
        put(img, cell, lx, top + 3, STAINLESS[3])
    rect(img, cell, 0, sill, 15, sill, STAINLESS[3])  # the counter's lit top
    rect(img, cell, 0, sill + 1, 15, sill + 1, STAINLESS[1])  # its front lip
    for x in range(0, 16):
        face_darken(img, cell, x, sill + 2, 0.72)
    if not shuttered:
        tx = 3 + ihash('tray', seed) % 3
        rect(img, cell, tx, sill - 1, tx + 3, sill - 1, TRAY[0])
        put(img, cell, tx + 3, sill - 1, TRAY[1])
        if ihash('stack', seed) % 2:
            rect(img, cell, 10, sill - 1, 12, sill - 1, TRAY[1])
    else:
        put(img, cell, 7, sill, PADLOCK[0])
        put(img, cell, 8, sill, PADLOCK[1])


LAMINATE = [(226, 228, 220), (196, 198, 190), (244, 246, 240)]  # chart white, its ruling / edge, the laminate glare
FREQ_HEAD = [(52, 74, 112), (214, 220, 230)]  # navy header band, its lettering
CHANNEL = [(70, 138, 72), (214, 180, 58), (176, 52, 44)]  # green (primary), yellow (alternate), red (emergency) tabs
TRAY_STEEL = [(150, 156, 160), (112, 118, 124), (78, 82, 88), (186, 192, 196)]  # galvanized rail, its body, the lower lip, a lit edge
CABLE = [(32, 32, 36), (74, 76, 80), (156, 54, 44), (198, 170, 62), (62, 92, 142)]  # black, grey, red, yellow, blue jackets
COPPER = (196, 128, 70)
LOG_PAD = [(226, 212, 150), (196, 180, 120), (156, 54, 50)]  # yellow log form, its ruling, the red margin line
ALU_BOARD = [(150, 154, 158), (110, 114, 120)]  # aluminium clipboard, its shadow edge
PENCIL = [(206, 168, 62), (60, 56, 52)]


def frequency_chart(img, cell, seed, torn):
    """A laminated radio frequency / call-sign chart taped to the wall: a navy header band, a ruled grid
    of call signs (ink dashes) against frequencies, each row's channel tab green / yellow / red, a glare
    stripe across the laminate. Torn: ripped away from a lower corner, a jagged flap of laminate left
    under the top tape, the rest gone but a torn-off scrap still taped at the opposite corner."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 2, 13
    y0 = by0 + 1
    y1 = min(y0 + 7, by1 - 1)
    px = {}
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if y == y0:
                c = FREQ_HEAD[1] if x0 + 1 < x < x1 - 1 and (x + ihash('head', seed)) % 3 == 0 else FREQ_HEAD[0]
            elif x in (x0, x1) or y == y1:
                c = LAMINATE[1]
            elif x == x0 + 6 or x == x1 - 2:
                c = LAMINATE[1]  # the column rules
            elif x == x1 - 1:
                c = CHANNEL[ihash('ch', seed, y) % 3 if (y - y0) % 2 else 0]
            elif (y - y0) % 2 and x < x0 + 6 and x < x0 + 3 + ihash('sign', seed, y) % 3:
                c = INK
            elif (y - y0) % 2 and x0 + 6 < x < x1 - 2 and ihash('freq', seed, x, y) % 4:
                c = shade(INK, 1.3)
            else:
                c = LAMINATE[0]
            px[(x, y)] = c
    for d in range(5):
        if (x0 + 3 + d, y0 + 1 + d) in px:
            px[(x0 + 3 + d, y0 + 1 + d)] = LAMINATE[2]  # the glare
    edge = {}
    if torn:
        flip = ihash('tear', seed) % 2
        for (x, y) in list(px):
            u = x1 - x if flip else x - x0
            lim = 2 + u // 3 + ihash('jag', seed, x) % 2
            if y - y0 > lim:
                del px[(x, y)]
            elif y - y0 == lim:
                edge[(x, y)] = PAPER_EDGE
        sx = x0 if flip else x1 - 2
        for x in range(sx, sx + 3):
            px[(x, y1)] = LAMINATE[1]
            edge.pop((x, y1), None)
        for x, y in ((x0 + 3, y0 + 5), (x1 - 3, y0 + 4)):
            face_darken(img, cell, x, y, 0.8)  # tape marks left on the paint
    for (x, y), c in px.items():
        put(img, cell, x, y, edge.get((x, y), c))
    for x in (x0, x1):
        put(img, cell, x, y0, TAPE)
    if not torn:
        for x in (x0, x1):
            put(img, cell, x, y1, TAPE)
    else:
        put(img, cell, x0 + 1 if ihash('tear', seed) % 2 else x1 - 1, y1, TAPE)


def tray_rail(img, cell, x, ty):
    """One column of a galvanized cable tray seen face-on, top at `ty`: lit top lip, a rail body with a
    slot every 4px, the lower lip, cables bulging over the top, a contact shadow on the wall under it."""
    put(img, cell, x, ty - 1, CABLE[(0, 0, 1, 4, 0, 2, 0, 1)[x % 8]] if x % 8 not in (3, 7) else CABLE[0])
    put(img, cell, x, ty, TRAY_STEEL[3])
    put(img, cell, x, ty + 1, TRAY_STEEL[2] if x % 4 == 1 else TRAY_STEEL[1])
    put(img, cell, x, ty + 2, TRAY_STEEL[2])
    face_darken(img, cell, x, ty + 3, 0.78)


def cable_droop(img, cell, xa, xb, ya, sag, colour):
    """A cable slung from (xa, ya) to (xb, ya), sagging `sag` px at its middle."""
    for x in range(xa, xb + 1):
        u = (x - xa) / max(1, xb - xa)
        y = ya + int(round(sag * 4 * u * (1 - u)))
        put(img, cell, x, y, colour)
        face_darken(img, cell, x, y + 1, 0.86)


def cable_drop(img, cell, x, ty, side, seed):
    """Where a tray ends: its end plate at column `x`, and the bundle spilling out the end and down the
    wall to the floor (the radio desks under it), `side` the way the tray runs (-1 west, +1 east)."""
    for y in range(ty - 1, ty + 3):
        put(img, cell, x, y, TRAY_STEEL[2])
    for k, col in enumerate((0, 2, 4)):
        cx = x - side * (k + 1)
        y0 = ty + k
        for xx in range(x - side, cx, -side):
            put(img, cell, xx, y0, CABLE[col])  # out of the tray end and over
        sway = ihash('sway', seed, k) % 2
        for y in range(y0, T):
            put(img, cell, cx - side * (sway if y > ty + 5 else 0), y, CABLE[col])
        face_darken(img, cell, cx - side * (2 if k == 2 else 1), T - 1, 0.84)
    put(img, cell, x - side, ty - 1, CABLE[3])


def cable_tray(img, cell, seed, part):
    """A galvanized steel cable tray along the top of the wall face, packed with comms cable, a strut
    bracket under it: `middle` runs edge to edge (a run of them is one long tray), cables slung in loops
    under it; `west` / `east` the tray's ends, the bundle spilling out and dropping down the wall to the
    desks; `single` a short length with a drop at each end; `sagging` a ransacked length on its own — torn
    off one bracket, hanging at a slant off the other, its cables spilling to the floor, one cut, copper bared."""
    bx0, bx1, by0, by1 = face_box(cell)
    ty = by0 + 1
    xs = {'middle': range(0, T), 'sagging': (), 'west': range(5, T), 'east': range(0, T - 5),
          'single': range(5, T - 5)}[part]
    if part == 'sagging':
        # Torn down: one bracket left, the length hanging off it at a slant, its low end spilling cable.
        flip = ihash('hang', seed) % 2
        fx = (lambda x: T - 1 - x) if flip else (lambda x: x)
        for x in range(1, 12):
            tray_rail(img, cell, fx(x), ty + (x - 1) // 2)
        put(img, cell, fx(2), ty + 3, NAIL)  # the bracket it still hangs from
        face_darken(img, cell, fx(2), ty + 4, 0.8)
        put(img, cell, fx(11), ty - 1, NAIL)  # the torn-out bracket's bolt, a scar under it
        face_darken(img, cell, fx(11), ty, 0.82)
        face_darken(img, cell, fx(12), ty, 0.82)
        for k, col in enumerate((0, 2, 4)):
            cx = 12 + k // 2 + k % 2
            for y in range(ty + 5 + k, T):
                put(img, cell, fx(cx - (1 if y > ty + 7 + k else 0)), y, CABLE[col])
        cable_droop(img, cell, 3, 10, ty + 6, 2 + ihash('loop', seed) % 2, CABLE[0])
        cx = 6 + ihash('cut', seed) % 3
        for y in range(ty + 6, by1 - 1):
            put(img, cell, fx(cx), y, CABLE[1])
        put(img, cell, fx(cx), by1 - 1, COPPER)
        return
    for x in xs:
        tray_rail(img, cell, x, ty)
    if part in ('middle', 'single'):
        bx = 8 if part == 'middle' else 7
        for y in range(ty + 3, ty + 5):
            put(img, cell, bx, y, TRAY_STEEL[2])
        put(img, cell, bx + 1, ty + 4, TRAY_STEEL[1])
        put(img, cell, bx, ty + 5, NAIL)
    if part == 'middle':
        cable_droop(img, cell, 1, 6, ty + 3, 2 + ihash('loop', seed) % 2, CABLE[0])
        cable_droop(img, cell, 10, 15, ty + 3, 1 + ihash('loop2', seed) % 2, CABLE[4])
    if part in ('west', 'single'):
        cable_drop(img, cell, 5, ty, 1, seed)
    if part in ('east', 'single'):
        cable_drop(img, cell, T - 6, ty, -1, seed + 1)


def transmission_log(img, cell, seed):
    """The last transmissions log: a yellow radio log form on an aluminium clipboard, a red margin line,
    neat entries in ruled rows giving way to a hurried diagonal scrawl at the foot, a pencil hung off
    the clip on its string."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 5, 11
    y0 = by0 + 1
    y1 = min(y0 + 8, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, ALU_BOARD[0])
    rect(img, cell, x0, y1, x1, y1, ALU_BOARD[1])
    rect(img, cell, x1, y0, x1, y1, ALU_BOARD[1])
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 1, LOG_PAD[0])
    rect(img, cell, x0 + 2, y0, x1 - 2, y0, FRAME)  # the clip
    put(img, cell, (x0 + x1) // 2, y0 - 1, FRAME)
    for y in range(y0 + 1, y1):
        put(img, cell, x0 + 2, y, LOG_PAD[2])
    for y in range(y0 + 2, y1 - 2, 2):
        for x in range(x0 + 3, x1 - ihash('entry', seed, y) % 2):
            put(img, cell, x, y, INK)
    put(img, cell, x0 + 3, y1 - 2, INK)
    put(img, cell, x0 + 4, y1 - 1, INK)
    put(img, cell, x0 + 5, y1 - 2, SCRAWL)
    put(img, cell, x0 + 1, y1 - 1, SCRAWL)
    for y in range(y0 + 1, y0 + 5):
        put(img, cell, x0 - 1, y, ROPE[1])  # the string
    put(img, cell, x0 - 1, y0 + 5, PENCIL[0])
    put(img, cell, x0 - 1, y0 + 6, PENCIL[0])
    put(img, cell, x0 - 1, y0 + 7, PENCIL[1])


LOUVRE = [(112, 116, 118), (150, 154, 156), (38, 40, 44), (84, 88, 92)]  # frame, lit slat, the dark between, slat underside
LEAF = [(100, 106, 72), (84, 90, 60), (122, 128, 90)]  # olive-drab plywood leaf, its grain / shadow, the lit edge
DOOR_STEEL = [(92, 96, 100), (136, 140, 144), (36, 36, 40)]  # steel door frame, its lit edge, the seal at the opening
RIB_STEEL = [(90, 94, 100), (160, 164, 168), (54, 58, 64), (190, 190, 184)]  # arch rib web, lit flange, shadow, bolt


def rust_run(img, cell, x, y, n, k=0.82):
    for i in range(n):
        if 0 <= x < T and 0 <= y + i < T and cell.c[y + i, x] == FACE:
            px = tuple(int(v) for v in img[y + i, x][:3])
            img[y + i, x] = (*shade(tuple(int(p * 0.55 + r * 0.45) for p, r in zip(px, RUST)), k + 0.04 * i), 255)


def louvre_vent(img, cell, seed):
    """A louvred vent high in the end wall: a bolted steel frame, four angled slats (lit top edge, the dark
    gap under each), rust run down the wall from its sill."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 11
    y0 = by0 + 1
    y1 = y0 + 6
    rect(img, cell, x0, y0, x1, y1, LOUVRE[0])
    for i, y in enumerate(range(y0 + 1, y1)):
        for x in range(x0 + 1, x1):
            c = LOUVRE[1] if i % 2 == 0 else LOUVRE[2]
            if i % 2 == 0 and x == x1 - 1:
                c = LOUVRE[3]
            put(img, cell, x, y, c)
    for x, y in ((x0, y0), (x1, y0), (x0, y1), (x1, y1)):
        put(img, cell, x, y, LOUVRE[1])
    rect(img, cell, x0, y1, x1, y1, LOUVRE[3])
    for x in range(x0 + 1, x1 + 1):
        face_darken(img, cell, x, y1 + 1, 0.8)
    for x in (x0 + 2, x1 - 2):
        rust_run(img, cell, x, y1 + 1, 2 + ihash('louvre', seed, x) % 3)


def end_door(img, cell):
    """The end wall's door on a band's cut end: a steel frame at the opening, the door leaf swung open
    flat against the wall beside it — olive plywood in a steel edge, a cross brace, strap hinges at the
    frame; on the run a steel header channel over it, on a tall wall's face under it the leaf carries on
    to a drop bolt over the floor."""
    east = 'east' in cell.name
    cols = sorted([x for x in range(T) if face_span(cell, x)], reverse=east)
    foot = cell.name.startswith('face_end')
    off = 16 if foot else 0
    bx0, bx1, by0, by1 = face_box(cell)
    top = 6 + 3  # the leaf's top row, in stacked-wall coordinates
    bottom = 16 + 12
    for y in range(by0, by1 + 1):
        Y = y + off
        header = not foot and y <= by0 + 1
        w = 11 if header else 10
        for k, x in enumerate(cols[:w]):
            if k == 0:
                c = DOOR_STEEL[2]
            elif header:
                c = DOOR_STEEL[1] if y == by0 else DOOR_STEEL[0]
            elif k in (1, 2):
                c = DOOR_STEEL[1] if k == 1 else DOOR_STEEL[0]
            elif Y < top or Y > bottom:
                continue
            elif k in (3, 9) or Y in (top, bottom):
                c = LEAF[2] if k == 3 or Y == top else LEAF[1]
            else:
                brace = 4 + (Y - top) * 5 // (bottom - top)
                c = LEAF[2] if k == brace else LEAF[1] if k == brace + 1 or ihash('leaf', k, Y // 3) % 7 == 0 else LEAF[0]
            if k in (3, 4, 5) and Y in (top + 2, bottom - 2):
                c = IRON[1] if k == 3 else IRON[0]
            put(img, cell, x, y, c)
        if not header and top <= Y <= bottom:
            face_darken(img, cell, cols[10], y, 0.72)
        elif header:
            face_darken(img, cell, cols[w], y, 0.72)
    if foot:
        bx = cols[8]
        for y in range(bottom - 16 - 3, bottom - 16 + 1):
            put(img, cell, bx, y, IRON[1] if y == bottom - 16 - 3 else IRON[0])
    else:
        for k in range(1, 10):
            face_darken(img, cell, cols[k], by0 + 2, 0.78)  # under the header


def arch_rib(img, cell, seed):
    """A steel arch rib: a bolted T-rib up the wall, its flange lit and its cast shadow on the shell, a bolt
    every 8 rows bleeding rust; on the run it widens and darkens at the top as it curves away overhead,
    on the face under it a bolted base plate at the floor."""
    foot = cell.name.startswith('face_end')
    off = 16 if foot else 0
    bx0, bx1, by0, by1 = face_box(cell)
    for y in range(by0, by1 + 1):
        Y = y + off
        spread = 0 if foot else max(0, 2 - (y - by0))
        if foot and y >= by1 - 1:
            spread = 1
        x0, x1 = 5 - spread, 9 + spread
        dim = 0.7 + 0.1 * (2 - spread) if not foot and spread else 1.0
        for x in range(x0, x1 + 1):
            c = RIB_STEEL[1] if x == x0 else RIB_STEEL[2] if x == x1 else RIB_STEEL[0]
            if x == x0 + 2 and not spread:
                c = shade(RIB_STEEL[1], 0.86)  # the web standing out of the flange
            if Y % 8 == 2 and x in (x0 + 1, x1 - 1) and not spread:
                c = RIB_STEEL[3]
            put(img, cell, x, y, shade(c, dim))
        face_darken(img, cell, x1 + 1, y, 0.74)
        if Y % 8 == 3 and not spread:
            rust_run(img, cell, x0 + 1, y, 2 + ihash('rib', seed, Y) % 3)
    if foot:
        for x in (5, 10):
            put(img, cell, x, by1 - 1, RIB_STEEL[3])


BEAM = [(70, 74, 80), (112, 116, 122), (46, 48, 52)]  # I-beam web, its lit flange, the underside
HOIST = [(196, 160, 52), (226, 196, 96), (146, 114, 38), (92, 72, 30)]  # safety-yellow block, lit edge, shade, the wheel cover
CHAIN = [(98, 100, 106), (154, 156, 162), (62, 64, 68)]  # link, its lit face, the dark link
HOOK = [(190, 150, 50), (128, 98, 34)]  # painted forged hook, its shadowed side


def stacked(cell):
    """A tall decor's cell offset in the stacked wall's rows: the run's face is rows 6-15, the face_end
    under it rows 16-30 (its outline at 31)."""
    return 16 if cell.name.startswith('face_end') else 0


def hoist_chain(img, cell, seed, tall, hook_only):
    """A chain hoist off a steel I-beam stub bolted under the ceiling: a trolley on the flange, the
    safety-yellow chain-fall block, its load chain down to a painted hook and the hand-chain loop beside
    it. Tall: two cells — beam, block and the top of the chains on the run, the chains and hook on the
    face under it (`decor.continueDown`). Hook only: the block gone, a bare chain hung off an eye bolt
    under the beam, the hook at its end."""
    off = stacked(cell)

    def px(x, Y, c):
        put(img, cell, x, Y - off, c)

    def dark(x, Y, k):
        if 0 <= Y - off < T:
            face_darken(img, cell, x, Y - off, k)

    def chain(x, Y0, Y1):
        for Y in range(Y0, Y1 + 1):
            px(x, Y, CHAIN[1] if Y % 2 == 0 else CHAIN[0] if Y % 4 == 1 else CHAIN[2])
            dark(x + 1, Y, 0.8)

    def hook(x, Y, short=False):
        for dx in (-1, 0, 1):
            px(x + dx, Y, HOOK[0] if dx < 1 else HOOK[1])  # the hook block
        s = 1 if short else 2
        for k in range(1, s + 1):
            px(x, Y + k, HOOK[k % 2])
            dark(x + 1, Y + k, 0.78)
        px(x, Y + s + 1, HOOK[1])
        px(x - 1, Y + s + 2, HOOK[1])
        px(x - 2, Y + s + 1, HOOK[0])
        if not short:
            px(x - 2, Y + s, HOOK[0])  # the tip
        dark(x, Y + s + 2, 0.78)

    bx0, bx1 = (2, 13) if tall else (3, 12)
    for x in range(bx0, bx1 + 1):
        px(x, 6, RUST if ihash('beam', seed, x) % 13 == 0 else BEAM[1])
        px(x, 7, BEAM[2])
        dark(x, 8, 0.8)
    px(bx0 + 1, 7, NAIL)
    px(bx1 - 1, 7, NAIL)
    if hook_only:
        px(7, 8, CHAIN[2])
        px(9, 8, CHAIN[2])
        px(8, 8, CHAIN[1])
        if tall:
            chain(8, 9, 15)
            chain(9, 16, 22)
            hook(9, 23)
        else:
            chain(8, 9, 10)
            hook(8, 11)
        return
    if tall:
        trolley, (k0, k1), load, hand = 8, (10, 14), (15, 23), (15, 27)
    else:
        trolley, (k0, k1), load, hand = 8, (9, 11), None, (12, 14)
    for x in range(6, 10):
        px(x, trolley, BEAM[0])
    px(6, trolley - 1, CHAIN[2])  # wheels on the flange
    px(9, trolley - 1, CHAIN[2])
    if tall:
        px(7, 9, BEAM[0])
        px(8, 9, BEAM[2])
    kx0, kx1 = (5, 10) if tall else (6, 9)
    for Y in range(k0, k1 + 1):
        for x in range(kx0, kx1 + 1):
            c = HOIST[1] if x == kx0 or Y == k0 else HOIST[2] if x == kx1 or Y == k1 else HOIST[0]
            px(x, Y, c)
        dark(kx1 + 1, Y, 0.72)
    px(kx0 + 2, k0 + 1, HOIST[3])
    px(kx0 + 2 + tall, k0 + 1 + tall, HOIST[3])
    if tall:
        chain(9, *load)
        hook(9, load[1] + 1)
        chain(5, hand[0], hand[1])
        chain(7, hand[0], hand[1])
        px(6, hand[1] + 1, CHAIN[1])
    else:
        hook(9, 12, short=True)
        chain(6, *hand)
        px(7, hand[1] + 1, CHAIN[0])


def rollup_door_tall(img, cell, part, seed):
    """One third of a closed sectional roll-up door two cells tall — the vehicle bay door of a 2-high
    wall: the header bar under the cap, steel slats in four ribbed sections down the run and the face
    under it (`decor.continueDown`), a row of small dark lights across the top section, a steel track
    down each outer end, the lift handle and rubber seal at the floor, the odd rust speck."""
    off = stacked(cell)
    lo = 5 if part == 'west' else 0
    hi = 10 if part == 'east' else T - 1
    panes = [(a, b) for a, b in ((2, 6), (9, 13)) if max(a, lo + 1) + 2 <= min(b, hi - 1)]
    for y in range(T):
        Y = y + off
        if Y < 6 or Y > 30:
            continue
        r = (Y - 7) % 3
        for x in range(lo, hi + 1):
            if Y == 6:
                c = TRACK[0]
            elif Y == 30:
                c = SEAL
            elif Y in (14, 22):
                c = shade(ROLLUP[2], 0.8)  # the joint between two sections
            elif 9 <= Y <= 11 and any(a <= x <= b for a, b in panes):
                c = GLASS_GLINT if Y == 9 and any(x == a for a, _ in panes) else GLASS_DARK
            else:
                c = ROLLUP[1] if r == 0 else ROLLUP[2] if r == 2 else ROLLUP[0]
                if ihash('rust', seed, x, Y) % 41 == 0:
                    c = RUST
            put(img, cell, x, y, c)
        if part == 'west':
            put(img, cell, 3, y, TRACK[0])
            put(img, cell, 4, y, TRACK[1])
        elif part == 'east':
            put(img, cell, 11, y, TRACK[1])
            put(img, cell, 12, y, TRACK[0])
        elif Y == 27:
            rect(img, cell, 6, y, 9, y, TRACK[0])  # the lift handle
        elif Y == 26:
            put(img, cell, 6, y, TRACK[0])
            put(img, cell, 9, y, TRACK[0])


SLATE = [(44, 56, 52), (34, 44, 42), (80, 94, 88)]  # slate, its shadowed foot, a wiped chalk haze
CHALK = [(222, 222, 210), (164, 170, 162), (214, 196, 104), (206, 112, 96)]  # white chalk, a faint ghost, yellow, red
ERASER = (64, 70, 92)
TURNOUT = [(164, 140, 86), (126, 106, 64), (190, 168, 112), (54, 50, 46)]  # tan shell, its fold, lit shoulder, collar / cuffs
REFLECT = [(206, 220, 80), (204, 206, 198)]  # lime trim, its silver centre
HELMETS = [((36, 34, 36), (82, 80, 80)), ((200, 164, 50), (232, 204, 104)), ((168, 40, 36), (206, 80, 66))]  # (body, lit edge)
BOOT = [(30, 28, 30), (62, 60, 58)]
CROSS = [(180, 40, 34), (214, 76, 60), (210, 176, 76)]  # red arm, its lit edge, the gilt centre
EXTINGUISHER = [(184, 36, 32), (222, 84, 70), (122, 24, 22), (40, 38, 40), (222, 218, 206)]  # can, lit edge, shadow, valve / hose, label


def chalkboard_roster(img, cell, seed, smudged):
    """The firehouse duty roster chalked on a slate board in a wood frame: ENGINE 1 (yellow) and LADDER
    (red) column heads over a chalk divider, chalk names down both shifts, a tray with a chalk stub and a
    felt eraser. Smudged: wiped to a swirl of haze, a ghost of one name, a big chalk X scrawled over the
    ladder shift and tally strokes over the engine's; the tray bare."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 1, 14
    y0 = by0 + 1 if by0 else 3
    y1 = y0 + 6
    rect(img, cell, x0, y0, x1, y1, CORK_FRAME[0])
    rect(img, cell, x0, y1, x1, y1, CORK_FRAME[1])
    rect(img, cell, x1, y0, x1, y1, CORK_FRAME[1])
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 1, SLATE[0])
    rect(img, cell, x0 + 1, y1 - 1, x1 - 1, y1 - 1, SLATE[1])
    rect(img, cell, x0 + 1, y1 + 1, x1 - 1, y1 + 1, CORK_FRAME[1])  # the chalk tray
    for x in range(x0 + 1, x1):
        face_darken(img, cell, x, y1 + 2, 0.8)
    if smudged:
        for y in range(y0 + 1, y1):
            for x in range(x0 + 1, x1):
                if (x + 2 * y + ihash('wipe', seed, y)) % 7 < 2:
                    put(img, cell, x, y, SLATE[2])
        rect(img, cell, 3, y0 + 3, 5, y0 + 3, CHALK[1])
        for i in range(y1 - y0 - 1):
            put(img, cell, 9 + i, y0 + 1 + i, CHALK[0])
            put(img, cell, 13 - i, y0 + 1 + i, CHALK[0])
        for x in (3, 5, 7):
            rect(img, cell, x, y0 + 1 + ihash('tally', seed, x) % 2, x, y1 - 2, CHALK[0])
        return
    rect(img, cell, 3, y0 + 1, 5, y0 + 1, CHALK[2])  # ENGINE 1
    put(img, cell, 6, y0 + 1, CHALK[0])
    rect(img, cell, 10, y0 + 1, 12, y0 + 1, CHALK[3])  # LADDER
    rect(img, cell, 8, y0 + 1, 8, y1 - 1, CHALK[1])
    for y in (y0 + 3, y0 + 4):
        rect(img, cell, 3, y, 4 + ihash('name', seed, y) % 3, y, CHALK[0])
        rect(img, cell, 10, y, 11 + ihash('name', seed, y, 1) % 3, y, CHALK[0])
    put(img, cell, 4, y1 + 1, CHALK[0])
    rect(img, cell, 10, y1 + 1, 12, y1 + 1, ERASER)


def turnout_hooks(img, cell, seed, empty):
    """The turnout gear wall: a steel shelf of fire helmets over a row of brass hooks, a tan turnout coat
    on each (dark collar, lime-and-silver reflective stripes, cuffs). On a 2-high wall it carries on down
    the face under the run (`decor.continueDown`): the coat hems, and the bunker pants folded down round
    their boots, stood ready on the floor. Empty: the hooks bare, one helmet left on the shelf, a boot
    knocked over under them."""
    off = stacked(cell)

    def px(x, Y, c):
        put(img, cell, x, Y - off, c)

    def dark(x, Y, k):
        if 0 <= Y - off < T:
            face_darken(img, cell, x, Y - off, k)

    for x in range(1, 15):
        px(x, 9, RACK_STEEL[0])
        dark(x, 10, 0.8)
    px(2, 10, RACK_STEEL[1])
    px(13, 10, RACK_STEEL[1])
    keep = ihash('helmet', seed) % 2
    for i, cx in enumerate((4, 11)):
        if not empty or i == keep:
            body, lit = HELMETS[(ihash('hue', seed) + i) % len(HELMETS)]
            for x in range(cx - 1, cx + 2):
                px(x, 7, body)
            for x in range(cx - 2, cx + 4):
                px(x, 8, body)
            px(cx - 1, 7, lit)
            px(cx - 2, 8, lit)
        px(cx, 10, BRASS[0])
        if empty:
            px(cx, 11, BRASS[0])
            px(cx + 1, 11, BRASS[1])
            if i != keep:
                for x in range(cx - 1, cx + 3):
                    px(x, 30, BOOT[0])
                px(cx - 1, 29, BOOT[1])
                px(cx, 29, BOOT[0])
            continue
        for x in range(cx - 2, cx + 3):
            px(x, 11, TURNOUT[3] if abs(x - cx) <= 1 else TURNOUT[2])
        for Y in range(12, 22):
            for x in range(cx - 2, cx + 3):
                c = TURNOUT[1] if x == cx or Y == 21 else TURNOUT[0]
                if Y in (14, 19):
                    c = REFLECT[(x + Y) % 2]
                px(x, Y, c)
            dark(cx + 4, Y, 0.85)
        for Y in range(12, 21):
            for x in (cx - 3, cx + 3):
                px(x, Y, TURNOUT[3] if Y >= 19 else REFLECT[0] if Y == 17 else TURNOUT[1])
        for Y in range(23, 28):
            for x in range(cx - 2, cx + 3):
                px(x, Y, REFLECT[0] if Y == 25 else TURNOUT[1] if x == cx and Y >= 26 else TURNOUT[0])
        for Y in range(28, 31):
            for x in (cx - 2, cx - 1, cx + 1, cx + 2):
                px(x, Y, BOOT[1] if Y == 28 else BOOT[0])
        dark(cx + 3, 30, 0.75)


def maltese_cross(img, cell):
    """The fire service's red Maltese cross station emblem: four arms flaring out to notched tips round a
    gilt centre, lit along its upper edges, a drop shadow down the wall."""
    bx0, bx1, by0, by1 = face_box(cell)
    cx, cy = 7, by0 + 4 if by0 else 7
    pts = set()
    for dy in range(-4, 5):
        for dx in range(-4, 5):
            a, b = abs(dx), abs(dy)
            if (a == 0 and b == 0) or (a < b and a <= 3 and not (a == 0 and b == 4)) \
                    or (b < a and b <= 3 and not (b == 0 and a == 4)):
                pts.add((cx + dx, cy + dy))
    for x, y in pts:
        if (x + 1, y + 1) not in pts:
            face_darken(img, cell, x + 1, y + 1, 0.75)
    for x, y in pts:
        a, b = abs(x - cx), abs(y - cy)
        c = CROSS[2] if a + b <= 1 else CROSS[1] if (x - 1, y) not in pts and (x, y - 1) not in pts else CROSS[0]
        put(img, cell, x, y, c)


def extinguisher(img, cell):
    """A red fire extinguisher on its wall bracket: the steel strap round the can, a white label, the black
    valve and lever on top and the hose hooked down its side; the red arrow sign above it."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0 = by0 + 2 if by0 else 4
    rect(img, cell, 7, y0 - 2, 9, y0 - 2, EXTINGUISHER[3])  # the lever
    rect(img, cell, 7, y0 - 1, 8, y0 - 1, EXTINGUISHER[3])
    rect(img, cell, 7, y0, 8, y0, EXTINGUISHER[0])
    for y in range(y0 + 1, y0 + 7):
        rect(img, cell, 6, y, 9, y, EXTINGUISHER[0])
        put(img, cell, 6, y, EXTINGUISHER[1])
        put(img, cell, 9, y, EXTINGUISHER[2])
        face_darken(img, cell, 11, y, 0.8)
    put(img, cell, 7, y0, EXTINGUISHER[1])
    rect(img, cell, 7, y0 + 4, 8, y0 + 4, EXTINGUISHER[4])
    rect(img, cell, 5, y0 + 2, 10, y0 + 2, RACK_STEEL[0])
    put(img, cell, 9, y0 - 1, EXTINGUISHER[3])
    for y in range(y0, y0 + 5):
        put(img, cell, 10, y, EXTINGUISHER[3])
    put(img, cell, 10, y0 + 5, RACK_STEEL[1])  # the nozzle
    rect(img, cell, 12, by0, 14, by0 + 2, EXTINGUISHER[0])
    rect(img, cell, 12, by0, 14, by0, EXTINGUISHER[4])  # the arrow, pointing down at the can
    put(img, cell, 13, by0 + 1, EXTINGUISHER[4])


CLERESTORY = [(176, 170, 128), (150, 144, 108), (122, 118, 90), (200, 194, 150)]  # lit top, grimy glass, its dirty foot, a bright smear
CLERESTORY_STEEL = [(102, 106, 108), (70, 74, 78), (132, 136, 136)]  # mullion, its shadow side, the lit sill
SKY = [(184, 192, 196), (156, 166, 172)]  # the pale overcast through a knocked-out pane, its lower edge
GUANO = (214, 212, 200)
SAFETY = [(46, 122, 70), (226, 226, 216), (32, 30, 30), (184, 40, 34)]  # safety green, the white field, black lettering, the red digit
SAFETY_FADED = [(122, 160, 128), (206, 204, 190), (98, 96, 92), (168, 120, 110)]
HAZARD = [(214, 178, 48), (172, 140, 38), (30, 28, 28)]  # safety yellow, its shadowed edge, stencil black
DIGITS = {'1': ('.#.', '##.', '.#.', '.#.', '###'), '2': ('##.', '..#', '.#.', '#..', '###'),
          '3': ('##.', '..#', '.#.', '..#', '##.'), '4': ('#.#', '#.#', '###', '..#', '..#')}


def window_clerestory(img, cell, seed, broken):
    """A clerestory strip high on the run: a steel head rail and lit sill the full cell wide, a mullion on
    each cell edge and one mid-cell, two panes of grimy wired glass letting in a dirty yellowed daylight —
    lit at the head, filthy at the foot, a wiped smear — and grime run down the wall under the sill.
    Broken: panes knocked out to the pale sky, shards left in the frame, a pigeon streak down from the sill."""
    y0, y1 = 7, 12
    rect(img, cell, 0, y0, T - 1, y0, CLERESTORY_STEEL[0])
    rect(img, cell, 0, y1, T - 1, y1, CLERESTORY_STEEL[2])
    for x in (0, 8):
        rect(img, cell, x, y0, x, y1 - 1, CLERESTORY_STEEL[0])
    for x in (7, 15):
        rect(img, cell, x, y0 + 1, x, y1 - 1, CLERESTORY_STEEL[1])
    out = {p for p in (0, 1) if ihash('pane', seed, p) % 3 != 0} if broken else set()
    if broken and not out:
        out = {1}
    for p, (a, b) in enumerate(((1, 6), (9, 14))):
        for y in range(y0 + 1, y1):
            for x in range(a, b + 1):
                if p in out:
                    edge = (x in (a, b) or y in (y0 + 1, y1 - 1)) and ihash('shard', seed, x, y) % 3 == 0
                    c = CLERESTORY[2] if edge else SKY[1] if y == y1 - 1 else SKY[0]
                else:
                    c = CLERESTORY[0] if y == y0 + 1 else CLERESTORY[2] if y == y1 - 1 else CLERESTORY[1]
                    if (x + y) % 3 == 0:
                        c = shade(c, 0.82)  # the wire mesh
                    elif (x - a) + (y - y0) == 3 + p:
                        c = CLERESTORY[3]
                    elif ihash('grime', seed, x // 2, y) % 7 == 0:
                        c = shade(c, 0.86)
                put(img, cell, x, y, c)
    for x in range(T):
        face_darken(img, cell, x, y1 + 1, 0.9)
        if ihash('drip', seed, x) % 4 == 0:
            face_darken(img, cell, x, y1 + 1, 0.82)
            face_darken(img, cell, x, y1 + 2, 0.84)
    if broken:
        gx = 3 + 8 * min(out)
        for y in range(y1 + 1, y1 + 4):
            put(img, cell, gx + (y - y1) // 2, y, GUANO)


def safety_first(img, cell, seed, torn):
    """The industrial SAFETY FIRST placard screwed to the wall: a white board, a safety-green header with a
    white cross and lettering, black lettering under it and the DAYS WITHOUT AN ACCIDENT counter — a black
    box, its red digit stuck at 0. Torn: the colours sun-faded and the board's lower corner ripped away,
    one screw left in the wall where it hung."""
    green, white, black, red = SAFETY_FADED if torn else SAFETY
    x0, x1, y0, y1 = 2, 13, 7, 14
    px = {}
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            px[(x, y)] = green if y <= y0 + 2 else white
    for x in range(x0, x1 + 1):
        px[(x, y1)] = shade(white, 0.8)
    for y in range(y0, y1 + 1):
        px[(x1, y)] = shade(px[(x1, y)], 0.82)
    for x, y in ((x0 + 2, y0 + 1), (x0 + 1, y0 + 1), (x0 + 3, y0 + 1), (x0 + 2, y0), (x0 + 2, y0 + 2)):
        px[(x, y)] = white  # the cross
    for x in range(x0 + 5, x1 - 1):
        if (x - x0) % 4 != 0:
            px[(x, y0 + 1)] = white  # SAFETY FIRST
    for x in range(x0 + 1, x1 - 5):
        if (x - x0) % 3 != 0:
            px[(x, y0 + 4)] = black  # DAYS WITHOUT
    for x in range(x0 + 1, x1 - 6):
        if (x - x0) % 4 != 2:
            px[(x, y0 + 5)] = shade(black, 1.6)  # AN ACCIDENT
    for y in range(y0 + 3, y0 + 7):
        for x in range(x1 - 5, x1):
            px[(x, y)] = black
    for y in range(y0 + 4, y0 + 7):
        for x in range(x1 - 4, x1 - 1):
            if (x, y) != (x1 - 3, y0 + 5):
                px[(x, y)] = red  # the 0
    screws = [(x0, y0), (x1, y0), (x0, y1), (x1, y1)]
    if torn:
        cut = ihash('tear', seed) % 2
        for (x, y) in list(px):
            u = (x - x0) if cut else (x1 - x)
            if (y - y0) + u // 2 + ihash('jag', seed, x) % 2 > 7:
                del px[(x, y)]
        screws = [s for s in screws if s in px][:2]
        lost = (x1, y1) if cut else (x0, y1)
        put(img, cell, *lost, NAIL)
    for x, y in [(x1 + 1, y) for y in range(y0 + 1, y1 + 1)] + [(x, y1 + 1) for x in range(x0 + 1, x1 + 2)]:
        if (x - 1, y) in px or (x, y - 1) in px:
            face_darken(img, cell, x, y, 0.8)
    for (x, y), c in px.items():
        put(img, cell, x, y, c)
    for x, y in screws:
        put(img, cell, x, y, NAIL)


def dock_number(img, cell, seed):
    """A stenciled dock number over the bay: a safety-yellow painted board, hazard chevrons along its foot,
    a big black stencilled digit (stencil bridges cut through it), paint runs and scuffs."""
    yellow, edge, black = HAZARD
    x0, x1, y0, y1 = 4, 11, 7, 15
    rect(img, cell, x0, y0, x1, y1, yellow)
    rect(img, cell, x1, y0, x1, y1, edge)
    for x in range(x0, x1 + 1):
        if (x + 1) % 4 < 2:
            put(img, cell, x, y1, black)
            put(img, cell, x + 1, y1 - 1, black)
    glyph = DIGITS[sorted(DIGITS)[ihash('dock', seed) % len(DIGITS)]]
    gx, gy = x0 + 2, y0 + 1
    for j, row in enumerate(glyph):
        for i, ch in enumerate(row):
            if ch == '#' and not (j == 2 and i == 1 and row == '###'):
                put(img, cell, gx + i, gy + j, black)
    for x in range(x0 + 1, x1):
        if ihash('run', seed, x) % 5 == 0:
            put(img, cell, x, y0 + 7, edge)
    for y in range(y0 + 1, y1 + 1):
        face_darken(img, cell, x1 + 1, y, 0.8)


FORKLIFT = ('.###..#..', '.#.#..#..', '#####.#..', '#####.#..', '##.##.###')  # guard, cab post and seat, body and mast, wheels and forks


def forklift_sign(img, cell):
    """A yellow FORKLIFT TRAFFIC caution sign: a black-bordered safety-yellow board, a black side-on forklift
    pictogram — overhead guard, cab, mast, forks, two wheels — over a black CAUTION band, yellow lettering."""
    yellow, edge, black = HAZARD
    x0, x1, y0, y1 = 2, 13, 7, 14
    rect(img, cell, x0, y0, x1, y1, black)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 2, yellow)
    for x in range(x0 + 2, x1 - 1):
        if x % 3:
            put(img, cell, x, y1 - 1, yellow)  # CAUTION
    for j, row in enumerate(FORKLIFT):
        for i, ch in enumerate(row):
            if ch == '#':
                put(img, cell, x0 + 2 + i, y0 + 1 + j, black)
    for y in range(y0 + 1, y1 + 1):
        face_darken(img, cell, x1 + 1, y, 0.8)
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.8)


PIPE_RUN = [(78, 98, 104), (124, 146, 150), (48, 60, 66)]  # painted blue-grey service pipe: body, lit top, shadowed belly
WHEEL = [(176, 44, 36), (220, 92, 72), (112, 28, 24), (206, 170, 60)]  # red hand wheel, its lit rim, the shadowed rim, yellow hub
LEAK = [(96, 116, 128), (138, 160, 172)]  # a water drip, its glint
GAUGE = [(222, 220, 210), (60, 60, 64), (196, 46, 36), (150, 152, 156)]  # dial face, bezel, needle, the brass-chrome stem
HV_SIGN = [(222, 186, 44), (170, 140, 32), (30, 28, 28), (186, 40, 34), (226, 222, 210)]  # yellow, its edge, black, red, white
PANEL = [(140, 146, 148), (176, 182, 184), (96, 100, 104), (46, 48, 52)]  # grey enamel door, its lit edge, the seam, the dark inside
BREAKER = [(36, 36, 40), (196, 194, 186), (150, 46, 38)]  # breaker body, its white toggle, a tripped red flag
TANK = [(98, 110, 100), (128, 140, 128), (70, 80, 72)]  # grey-green transformer tank, a lit fin, the fin's shadow
BUSHING = [(150, 98, 62), (192, 140, 96), (226, 214, 194)]  # brown porcelain insulator, its glaze, a white skirt
COPPER_BAR = [(184, 116, 64), (222, 160, 104)]
MESH = [(52, 54, 58), (124, 128, 134)]  # cage wire, its lit strand


def pipe_seg(img, cell, x, ty, coupling=False):
    """One column of a horizontal pipe seen face-on, its top at `ty`: lit top, body, the shadowed belly,
    a contact shadow on the wall under it; a coupling collar stands a pixel proud."""
    if coupling:
        put(img, cell, x, ty - 1, PIPE_RUN[2])
        put(img, cell, x, ty + 3, PIPE_RUN[2])
    put(img, cell, x, ty, PIPE_RUN[1])
    put(img, cell, x, ty + 1, PIPE_RUN[0])
    put(img, cell, x, ty + 2, PIPE_RUN[2])
    face_darken(img, cell, x, ty + (4 if coupling else 3), 0.76)


def pipe_drop(img, cell, x, ty, side):
    """Where a run ends: an elbow turning the pipe down the wall into the floor at columns x..x+2 (`side`
    the way the run goes, -1 west / +1 east), a flange at the floor."""
    cols = (x, x + 1, x + 2)
    near, far = (cols[2], cols[0]) if side > 0 else (cols[0], cols[2])
    for y in range(ty, T):
        put(img, cell, cols[0], y, PIPE_RUN[1])
        put(img, cell, cols[1], y, PIPE_RUN[0])
        put(img, cell, cols[2], y, PIPE_RUN[2])
        face_darken(img, cell, cols[2] + 1, y, 0.78)
    put(img, cell, far, ty, PIPE_RUN[1])
    put(img, cell, near, ty, PIPE_RUN[1])
    put(img, cell, far, ty + 1 if side > 0 else ty, PIPE_RUN[1])
    for xx in range(x - 1, x + 4):
        put(img, cell, xx, T - 3, PIPE_RUN[2] if xx in (x - 1, x + 3) else PIPE_RUN[1])  # the floor flange


def thin_line(img, cell, xs, y, colour):
    for x in xs:
        put(img, cell, x, y, colour)
        face_darken(img, cell, x, y + 1, 0.84)


def pipe_run(img, cell, seed, part):
    """A horizontal service pipe along the top of the face with a thin conduit under it, on strap hangers:
    `middle` runs edge to edge (a run of them is one long pipe gallery), a coupling collar mid-cell; `west` /
    `east` the run's ends, the pipe elbowing down the wall into the floor; `single` a short length elbowing
    down at both ends; `valve` a middle cell with a gate valve's red hand wheel on it; `leaking` a middle cell
    weeping at a rusted joint — rust bloom, a drip trail down the wall, a wet stain at the foot. On a tall
    wall's `face_end` (under a run end, `decor.continueDown`) only the end's drop, on down into the floor."""
    bx0, bx1, by0, by1 = face_box(cell)
    if cell.name.startswith('face_end'):
        for x in {'west': (2,), 'east': (T - 5,), 'single': (2, T - 5)}[part]:
            for y in range(by0, T):
                put(img, cell, x, y, PIPE_RUN[1])
                put(img, cell, x + 1, y, PIPE_RUN[0])
                put(img, cell, x + 2, y, PIPE_RUN[2])
                face_darken(img, cell, x + 3, y, 0.78)
            for xx in range(x - 1, x + 4):
                put(img, cell, xx, T - 3, PIPE_RUN[2] if xx in (x - 1, x + 3) else PIPE_RUN[1])  # the floor flange
        return
    ty = by0 + 1
    xs = {'middle': range(0, T), 'valve': range(0, T), 'leaking': range(0, T), 'west': range(4, T),
          'east': range(0, T - 4), 'single': range(4, T - 4)}[part]
    for x in xs:
        pipe_seg(img, cell, x, ty, coupling=part in ('middle', 'leaking') and x in (7, 8))
    lo = {'west': 7, 'single': 7}.get(part, 0)
    hi = {'east': T - 8, 'single': T - 8}.get(part, T - 1)
    thin_line(img, cell, range(lo, hi + 1), ty + 5, PIPE_RUN[1])
    if part in ('west', 'single'):
        put(img, cell, lo, ty + 5, PIPE_RUN[2])
    if part in ('east', 'single'):
        put(img, cell, hi, ty + 5, PIPE_RUN[2])
    for hx in ((3, 12) if part in ('middle', 'leaking') else (11,) if part == 'west' else (4,) if part == 'east' else ()):
        put(img, cell, hx, ty + 3, NAIL)  # strap hanger
        put(img, cell, hx, ty + 4, NAIL)
    if part in ('west', 'single'):
        pipe_drop(img, cell, 2, ty, 1)
    if part in ('east', 'single'):
        pipe_drop(img, cell, T - 5, ty, -1)
    if part == 'valve':
        cx, cy = 8, ty + 1
        for x in range(cx - 1, cx + 2):
            put(img, cell, x, cy - 3, PIPE_RUN[2])  # the bonnet stem behind the wheel
        for dx in range(-3, 4):
            for dy in range(-3, 4):
                r = dx * dx + dy * dy
                if 6 <= r <= 10:
                    put(img, cell, cx + dx, cy + dy, WHEEL[1] if dy < 0 and dx <= 0 else WHEEL[2] if dy > 0 and dx >= 0 else WHEEL[0])
                    face_darken(img, cell, cx + dx + 1, cy + dy + 1, 0.8)
        for dx, dy in ((0, -1), (0, 1), (-1, 0), (1, 0), (-2, 0), (2, 0), (0, -2), (0, 2)):
            put(img, cell, cx + dx, cy + dy, WHEEL[0])
        put(img, cell, cx, cy, WHEEL[3])
    if part == 'leaking':
        for x in range(5, 11):
            for y in range(ty - 1, ty + 4):
                if ihash('rust', seed, x, y) % 3:
                    rust_run(img, cell, x, y, 1, 0.9)
        dx = 7 + ihash('drip', seed) % 2
        for y in range(ty + 3, T - 1):
            put(img, cell, dx, y, LEAK[0] if y % 3 else LEAK[1])
            rust_run(img, cell, dx + 1, y, 1, 0.92)
        for x in range(dx - 3, dx + 4):
            face_darken(img, cell, x, T - 1, 0.7)
            face_darken(img, cell, x, T - 2, 0.82 if abs(x - dx) < 3 else 0.92)


def valve_wheel(img, cell, seed):
    """A riser pipe the full height of the face with a big red gate-valve hand wheel on it: spoked rim,
    yellow hub, the valve body's flanges above and below, a stencilled flow arrow."""
    bx0, bx1, by0, by1 = face_box(cell)
    x = 6
    for y in range(by0, by1 + 1):
        put(img, cell, x, y, PIPE_RUN[1])
        put(img, cell, x + 1, y, PIPE_RUN[0])
        put(img, cell, x + 2, y, PIPE_RUN[2])
        face_darken(img, cell, x + 3, y, 0.78)
    cx, cy = 7, by0 + 4
    for y in (cy - 4, cy + 4):
        for dx in range(-2, 3):
            put(img, cell, cx + dx, y, PIPE_RUN[2] if abs(dx) == 2 else PIPE_RUN[1])
    for dx in range(-4, 5):
        for dy in range(-4, 5):
            r = dx * dx + dy * dy
            if 10 <= r <= 17:
                put(img, cell, cx + dx, cy + dy, WHEEL[1] if dy < 0 and dx <= 0 else WHEEL[2] if dy > 0 and dx >= 0 else WHEEL[0])
                face_darken(img, cell, cx + dx + 1, cy + dy + 1, 0.78)
    for k in range(1, 3):
        for dx, dy in ((k, 0), (-k, 0), (0, k), (0, -k)):
            put(img, cell, cx + dx, cy + dy, WHEEL[0])
    put(img, cell, cx, cy, WHEEL[3])
    for y in range(by0 + 2, by0 + 6):
        put(img, cell, 13, y, SIGN_YELLOW[0])  # the flow arrow
    put(img, cell, 12, by0 + 4, SIGN_YELLOW[0])
    put(img, cell, 14, by0 + 4, SIGN_YELLOW[0])
    put(img, cell, 13, by0 + 6, SIGN_YELLOW[1])


def pressure_gauges(img, cell, seed):
    """A gauge cluster on a short pipe manifold: the manifold across the lower face on two wall brackets,
    three risers up off it to round pressure gauges — white dials in black bezels, red needles at odd
    angles, one pinned in the red."""
    bx0, bx1, by0, by1 = face_box(cell)
    my = by0 + 6
    for x in range(1, 15):
        pipe_seg(img, cell, x, my, coupling=x in (1, 14))
    for gx in (3, 8, 13):
        for y in range(by0 + 4, my):
            put(img, cell, gx, y, GAUGE[3])
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                put(img, cell, gx + dx, by0 + 2 + dy, GAUGE[0])
        for dx, dy in ((-2, -1), (-2, 0), (-2, 1), (2, -1), (2, 0), (2, 1), (-1, -2), (0, -2), (1, -2), (-1, 2), (0, 2), (1, 2)):
            put(img, cell, gx + dx, by0 + 2 + dy, GAUGE[1])
        for dx in range(-1, 3):
            face_darken(img, cell, gx + dx, by0 + 5, 0.8)
        nx, ny = [(-1, -1), (1, -1), (1, 0), (-1, 0)][ihash('needle', seed, gx) % 4]
        put(img, cell, gx, by0 + 2, GAUGE[2])
        put(img, cell, gx + nx, by0 + 2 + ny, GAUGE[2])
    for bx in (5, 11):
        put(img, cell, bx, my + 3, NAIL)
        put(img, cell, bx, my + 4, NAIL)


def high_voltage_sign(img, cell):
    """The DANGER HIGH VOLTAGE sign: a black header band with the red DANGER lozenge, a yellow board under
    it with a black lightning bolt, screwed to the wall at its corners. Iconography only, no lettering."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 3, 12
    y0 = by0 + 1
    y1 = min(y0 + 7, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, HV_SIGN[0])
    rect(img, cell, x0, y0, x1, y0 + 1, HV_SIGN[2])
    rect(img, cell, x0 + 2, y0, x1 - 2, y0 + 1, HV_SIGN[3])
    for x in range(x0 + 3, x1 - 2, 2):
        put(img, cell, x, y0, HV_SIGN[4])  # the illegible DANGER letters
    put(img, cell, x0 + 2, y0, HV_SIGN[2])
    rect(img, cell, x0, y1, x1, y1, HV_SIGN[1])
    rect(img, cell, x1, y0 + 2, x1, y1, HV_SIGN[1])
    for x, y in ((9, y0 + 2), (8, y0 + 3), (7, y0 + 3), (8, y0 + 4), (7, y0 + 4), (6, y0 + 4), (7, y0 + 5), (6, y0 + 6), (5, y0 + 6)):
        put(img, cell, x, y, HV_SIGN[2])  # the bolt
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.8)
    for x, y in ((x0, y0 + 2), (x1, y0 + 2), (x0, y1), (x1, y1)):
        put(img, cell, x, y, NAIL)


def breaker_panel(img, cell, seed, open_):
    """A grey enamel electrical panel on the wall, a conduit running up from it into the ceiling: closed,
    its door shut with a slot latch and a white circuit card; open (ransacked), the door hanging off its
    top hinge, the inside showing — two columns of black breakers, one tripped red, a cut wire dangling."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 3, 12
    y0 = by0 + 1
    y1 = by1 - 1
    for y in range(by0, y0):
        put(img, cell, 7, y, PIPE_RUN[1])
        put(img, cell, 8, y, PIPE_RUN[2])
    rect(img, cell, x0, y0, x1, y1, PANEL[0])
    rect(img, cell, x0, y0, x1, y0, PANEL[1])
    rect(img, cell, x0, y0, x0, y1, PANEL[1])
    rect(img, cell, x1, y0, x1, y1, PANEL[2])
    rect(img, cell, x0, y1, x1, y1, PANEL[2])
    for y in range(y0 + 1, y1 + 1):
        face_darken(img, cell, x1 + 1, y, 0.72)
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.78)
    if not open_:
        rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y0 + 1, PANEL[2])  # the door seam
        put(img, cell, x1 - 2, y0 + 4, PANEL[3])  # latch
        put(img, cell, x1 - 2, y0 + 5, PANEL[2])
        rect(img, cell, x0 + 2, y0 + 3, x0 + 3, y0 + 5, SWITCH_PLATE[0])  # circuit card
        put(img, cell, x0 + 2, y0 + 4, INK)
        return
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 1, PANEL[3])
    trip = ihash('trip', seed) % 4
    for i, y in enumerate(range(y0 + 2, y1 - 1, 2)):
        for j, x in enumerate((x0 + 2, x1 - 2)):
            put(img, cell, x - 1 + 2 * j, y, BREAKER[0])
            put(img, cell, x, y, BREAKER[2] if i * 2 + j == trip else BREAKER[1])
    for y in range(y0 + 1, y1):
        put(img, cell, 7, y, CABLE[1] if y % 3 else CABLE[0])  # the bus wire
    wx = x0 + 2 + ihash('cut', seed) % 3
    for y in range(y1, min(by1 + 1, y1 + 3)):
        put(img, cell, wx, y, CABLE[2])
    put(img, cell, wx, min(by1, y1 + 2), COPPER)
    # The door: swung open off its hinge side, hanging askew beside the box.
    flip = ihash('door', seed) % 2
    dx = (lambda k: x0 - 1 - k) if flip else (lambda k: x1 + 1 + k)
    for k in range(3):
        for y in range(y0 + k, y1 + 1 - (2 - k)):
            put(img, cell, dx(k), y, PANEL[1] if k == 0 else PANEL[0] if k == 1 else PANEL[2])
    face_darken(img, cell, dx(3), y1, 0.75)


def transformer_cage(img, cell, seed):
    """A wall-mounted transformer behind its mesh guard: a grey-green tank with vertical cooling fins,
    three brown porcelain bushings on top with copper bus bars running up into the ceiling, a yellow HV
    tag, all seen through the expanded-steel mesh of its cage — a diagonal wire grid in a steel frame."""
    bx0, bx1, by0, by1 = face_box(cell)
    tx0, tx1 = 3, 12
    ty0 = by0 + 4
    for x in range(tx0, tx1 + 1):
        for y in range(ty0, by1):
            c = TANK[1] if (x - tx0) % 2 == 0 else TANK[2]
            if y == ty0:
                c = TANK[1]
            if x in (tx0, tx1):
                c = TANK[0]
            put(img, cell, x, y, c)
    for x in range(tx0, tx1 + 2):
        face_darken(img, cell, x, by1, 0.7)
    for bx in (5, 8, 11):
        put(img, cell, bx, ty0 - 1, BUSHING[2])
        put(img, cell, bx, ty0 - 2, BUSHING[1])
        put(img, cell, bx, ty0 - 3, BUSHING[0])
        for y in range(by0, ty0 - 3):
            put(img, cell, bx, y, COPPER_BAR[(bx + y) % 2])
    rect(img, cell, 6, ty0 + 2, 7, ty0 + 3, HV_SIGN[0])
    put(img, cell, 7, ty0 + 2, HV_SIGN[2])
    # The mesh guard over it all, its frame on the cell edges so a run of them is one long cage.
    for y in range(by0, by1 + 1):
        for x in range(T):
            if (x + y) % 4 == 0 and (x - y) % 4 == 0:
                put(img, cell, x, y, MESH[1])
            elif (x + y) % 4 == 0 or (x - y) % 4 == 0:
                face_darken(img, cell, x, y, 0.72)
    for x in range(T):
        put(img, cell, x, by0, CAGE_STEEL[2])
        put(img, cell, x, by1, CAGE_STEEL[0])
    for y in range(by0, by1 + 1):
        put(img, cell, 0, y, CAGE_STEEL[1])
        put(img, cell, T - 1, y, CAGE_STEEL[0])


MED_ENAMEL = [(226, 228, 222), (196, 200, 194), (150, 156, 152), (244, 246, 240)]  # white cabinet, its shade, the edge, a glint
MED_RED = [(184, 40, 36), (140, 28, 26), (214, 82, 70)]  # red cross, its shadow, the lit arm
CABINET_DARK = [(46, 48, 50), (70, 72, 74)]  # the empty cabinet's inside, a bare shelf
GAUZE = [(232, 228, 214), (198, 192, 176)]  # a bandage roll, its wound edge
BIOHAZARD = ('..#.#..', '.##.##.', '##.#.##', '...#...', '..#.#..', '..###..')  # three lobes round a hub
QUARANTINE = [(222, 214, 190), (186, 178, 154), (176, 44, 38), (32, 30, 30)]  # bulletin paper, its edge, red header, stencil black
EYE_CARD = [(230, 230, 224), (196, 196, 188), (30, 30, 32), (176, 46, 40)]  # chart card, its edge, black letters, the red line
ANATOMY = [(206, 196, 168), (172, 162, 136), (200, 150, 122), (170, 52, 46), (64, 92, 150), (150, 116, 92)]  # paper, edge, skin, artery, vein, organ
CURTAIN_MED = [(150, 178, 170), (122, 150, 144), (176, 200, 192), (98, 122, 118)]  # pale hospital green, fold shadow, lit fold, hem
RAIL = [(176, 180, 184), (118, 122, 128), (84, 88, 94)]  # chrome rail, its underside, the hanger rod / end stop
DRIED_BLOOD = [(104, 26, 24), (82, 20, 20)]


def first_aid_station(img, cell, seed, looted):
    """A wall-mounted first-aid cabinet: a white enamel box, a red cross on its door, a latch and the hinge
    edge, a contact shadow under it. Looted: the door wrenched open and hanging off its hinge to one side,
    the dark inside stripped — two bare shelves, one bandage roll left — gauze trailing out over the lip."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 11
    y0 = by0 + 1
    y1 = min(y0 + 7, by1 - 2)
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.78)
    for y in range(y0 + 1, y1 + 1):
        face_darken(img, cell, x1 + 1, y, 0.82)
    rect(img, cell, x0, y0, x1, y1, MED_ENAMEL[0])
    rect(img, cell, x0, y1, x1, y1, MED_ENAMEL[2])
    rect(img, cell, x1, y0, x1, y1, MED_ENAMEL[1])
    put(img, cell, x0, y0, MED_ENAMEL[3])
    if not looted:
        cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
        rect(img, cell, cx, cy - 2, cx + 1, cy + 2, MED_RED[0])
        rect(img, cell, cx - 2, cy, cx + 3, cy + 1, MED_RED[0])
        put(img, cell, cx, cy - 2, MED_RED[2])
        put(img, cell, cx - 2, cy, MED_RED[2])
        put(img, cell, cx + 1, cy + 2, MED_RED[1])
        put(img, cell, cx + 3, cy + 1, MED_RED[1])
        put(img, cell, x1 - 1, cy, MED_ENAMEL[2])  # the latch
        for y in (y0 + 1, y1 - 1):
            put(img, cell, x0, y, MED_ENAMEL[2])  # hinges
        return
    flip = ihash('door', seed) % 2
    fx = (lambda x: x0 + x1 - x) if flip else (lambda x: x)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 1, CABINET_DARK[0])
    for sy in (y0 + 3, y0 + 5):
        if sy < y1:
            rect(img, cell, x0 + 1, sy, x1 - 1, sy, CABINET_DARK[1])
    gx = fx(x0 + 2 + ihash('roll', seed) % 3)
    put(img, cell, gx, y0 + 2, GAUZE[0])
    put(img, cell, gx + 1, y0 + 2, GAUZE[1])
    for k, y in enumerate(range(y1 - 1, min(y1 + 3, by1))):
        put(img, cell, fx(x1 - 2 - k // 2), y, GAUZE[0 if k % 2 else 1])  # gauze trailing out over the lip
    # The door, swung open past the hinge: a narrow white leaf beside the box, a slice of the red cross.
    for y in range(y0 + 1, y1 + 2):
        for x in (x0 - 3, x0 - 2, x0 - 1):
            put(img, cell, fx(x), y + (1 if x == x0 - 3 and y > y0 + 1 else 0), MED_ENAMEL[1] if x == x0 - 3 else MED_ENAMEL[0])
    my = (y0 + y1) // 2
    put(img, cell, fx(x0 - 2), my, MED_RED[0])
    put(img, cell, fx(x0 - 2), my + 1, MED_RED[1])
    put(img, cell, fx(x0 - 1), my, MED_RED[0])
    for y in range(y0 + 2, y1 + 3):
        face_darken(img, cell, fx(x0 - 4), y, 0.82)


def biohazard_mark(img, cell, x0, y0, colour):
    for dy, row in enumerate(BIOHAZARD):
        for dx, ch in enumerate(row):
            if ch == '#':
                put(img, cell, x0 + dx, y0 + dy, colour)


def quarantine_notice(img, cell, seed, torn):
    """A stenciled QUARANTINE bulletin taped up by the door — a red header band (lettering as broken white
    dashes), the black biohazard trefoil on a yellow square, the AUTHORIZED PERSONNEL ONLY small print under
    it, a yellow-and-black hazard stripe along its foot. The lab experiment's first breadcrumb. Torn:
    ripped away down one side in a jagged diagonal, the tape the lost corner hung from left behind."""
    paper, edge, red, black = QUARANTINE
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 3, 12
    y0 = by0 + 1
    y1 = min(y0 + 8, by1 - 1)
    px = {(x, y): paper for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)}
    for x in range(x0, x1 + 1):
        px[(x, y0)] = red
        px[(x, y0 + 1)] = paper if x0 < x < x1 and (x + ihash('head', seed)) % 4 else red
        px[(x, y1)] = HAZARD[0] if (x + y1) % 4 < 2 else HAZARD[2]
    for y in range(y0 + 2, y0 + 8):
        for x in range(x0 + 1, x0 + 8):
            px[(x, y)] = HAZARD[0]
    for dy, row in enumerate(BIOHAZARD):
        for dx, ch in enumerate(row):
            if ch == '#' and y0 + 2 + dy < y1:
                px[(x0 + 1 + dx, y0 + 2 + dy)] = black
    for y in range(y0 + 3, y1 - 1, 2):
        for x in range(x0 + 9, x1):
            if ihash('print', seed, x, y) % 3:
                px[(x, y)] = shade(black, 2.2)
    for y in range(y0, y1 + 1):
        px[(x1, y)] = shade(px[(x1, y)], 0.84)
    torn_edge = {}
    if torn:
        flip = ihash('tear', seed) % 2
        for (x, y) in list(px):
            u = x1 - x if flip else x - x0
            cut = 2 + u // 2 + ihash('jag', seed, x) % 2
            if y - y0 > cut:
                del px[(x, y)]
            elif y - y0 == cut:
                torn_edge[(x, y)] = edge
    for (x, y), c in px.items():
        put(img, cell, x, y, torn_edge.get((x, y), c))
    for x in (x0, x1):
        put(img, cell, x, y0, TAPE)
    if torn:
        put(img, cell, x0 + (x1 - x0) * (1 - ihash('tear', seed) % 2), y1, TAPE)
    else:
        put(img, cell, x1, y1, shade(paper, 0.6))  # the lifted corner


def biohazard_sign(img, cell):
    """A small enamel biohazard sign screwed to the wall: the black trefoil on safety yellow, a black
    border, a screw at each top corner."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 12
    y0 = by0 + 1
    y1 = min(y0 + 7, by1 - 2)
    rect(img, cell, x0, y0, x1, y1, HAZARD[2])
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 1, HAZARD[0])
    rect(img, cell, x1 - 1, y0 + 1, x1 - 1, y1 - 1, HAZARD[1])
    biohazard_mark(img, cell, x0 + 1, y0 + 1, HAZARD[2])
    put(img, cell, x0, y0, NAIL)
    put(img, cell, x1, y0, NAIL)
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.8)


def eye_chart(img, cell, seed):
    """A Snellen eye chart: a tall white card, the big E at the top, rows of letters shrinking to specks
    down it, the red 20/20 line, a lifted corner."""
    paper, edge, black, red = EYE_CARD
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 5, 10
    y0 = by0
    y1 = by1 - 1
    rect(img, cell, x0, y0, x1, y1, paper)
    rect(img, cell, x1, y0, x1, y1, edge)
    rect(img, cell, x0, y1, x1, y1, edge)
    for x, y in ((6, 1), (7, 1), (8, 1), (6, 2), (7, 2), (6, 3), (7, 3), (8, 3)):
        put(img, cell, x, y0 + y, black)  # the big E
    rows = [(5, (6, 8)), (7, (6, 7, 9)), (8, (6, 7, 8, 9))]
    for dy, xs in rows:
        if y0 + dy < y1:
            for x in xs:
                if ihash('letter', seed, x, dy) % 5:
                    put(img, cell, x, y0 + dy, black if dy < 8 else shade(black, 2.4))
    if y0 + 6 < y1:
        rect(img, cell, x0 + 1, y0 + 6, x1 - 1, y0 + 6, red)
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.82)
    put(img, cell, x1, y1, shade(paper, 0.6))


def anatomy_poster(img, cell, seed):
    """An anatomy wall chart: a human figure on aged cream paper, its arteries red and veins blue down the
    limbs, the heart and lungs in the chest, call-out lines to small print either side, taped at the top."""
    paper, edge, skin, artery, vein, organ = ANATOMY
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 2, 13
    y0 = by0 + 1
    y1 = min(y0 + 8, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, paper)
    rect(img, cell, x0, y1, x1, y1, edge)
    rect(img, cell, x1, y0, x1, y1, edge)
    cx = 7
    figure = {(cx, y0 + 1), (cx + 1, y0 + 1), (cx, y0 + 2), (cx + 1, y0 + 2)}  # head
    for y in range(y0 + 3, y0 + 6):
        figure |= {(cx - 1, y), (cx, y), (cx + 1, y), (cx + 2, y)}  # torso
    figure |= {(cx - 2, y0 + 3), (cx + 3, y0 + 3), (cx - 2, y0 + 4), (cx + 3, y0 + 4), (cx - 3, y0 + 5), (cx + 4, y0 + 5)}  # arms
    for y in range(y0 + 6, y1):
        figure |= {(cx - 1 + (y > y0 + 7 and 0), y), (cx + 2, y)}  # legs
    for x, y in figure:
        put(img, cell, x, y, skin)
    put(img, cell, cx, y0 + 3, organ)
    put(img, cell, cx + 1, y0 + 3, artery)  # the heart
    put(img, cell, cx, y0 + 4, organ)
    put(img, cell, cx + 1, y0 + 4, organ)
    for y in range(y0 + 5, y1):
        put(img, cell, cx - 1, y, artery if y % 2 else skin)
        put(img, cell, cx + 2, y, vein if y % 2 == 0 else skin)
    put(img, cell, cx - 2, y0 + 4, artery)
    put(img, cell, cx + 3, y0 + 4, vein)
    for y in (y0 + 2, y0 + 5):
        for x in range(x0 + 1, x0 + 3):
            put(img, cell, x, y, INK if ihash('note', seed, x, y) % 3 else paper)
        for x in range(x1 - 3, x1 - 1):
            put(img, cell, x, y + 1, INK if ihash('note', seed, x, y) % 3 else paper)
    for x in (x0, x1):
        put(img, cell, x, y0, TAPE)


def curtain_fold(img, cell, x, ty, by1, seed, hook=True):
    """One column of a privacy curtain hung off the rail at `ty`: pleats every 3px (lit, body, shadow), a
    darker hem a pixel above the floor, the curtain stopping short of the baseboard."""
    put(img, cell, x, ty, RAIL[0])
    put(img, cell, x, ty + 1, RAIL[1])
    if hook and x % 3 == 1:
        put(img, cell, x, ty + 2, RAIL[2])
    c = (CURTAIN_MED[2], CURTAIN_MED[0], CURTAIN_MED[1])[x % 3]
    bottom = by1 - 2 - (ihash('hem', seed, x) % 3 == 0)
    for y in range(ty + 2 + (hook and x % 3 == 1), bottom + 1):
        put(img, cell, x, y, CURTAIN_MED[3] if y == bottom else c)
    face_darken(img, cell, x, bottom + 1, 0.86)


def curtain_rail(img, cell, seed, part):
    """A privacy curtain on a ceiling rail along the wall: the chrome rail under the cap, pleated pale
    hospital-green curtain on its hooks, stopping short of the floor. `middle` tiles edge to edge (a run is
    one long drawn curtain), `west` / `east` the rail's ends — an end stop and the hanger rod up to the
    ceiling, the curtain's leading edge pulled straight — `single` a short length with both. `open` the
    curtain pushed back into a tight bunch at one end, bare hooks along the rail; `torn` ripped half off its
    hooks, the loose end slumped to the floor, a tear and a dried blood smear down it."""
    bx0, bx1, by0, by1 = face_box(cell)
    ty = by0
    if part in ('middle', 'west', 'east', 'single'):
        xa = 2 if part in ('west', 'single') else 0
        xb = T - 3 if part in ('east', 'single') else T - 1
        for x in range(xa, xb + 1):
            curtain_fold(img, cell, x, ty, by1, seed)
        for x in [xa] * (part in ('west', 'single')) + [xb] * (part in ('east', 'single')):
            put(img, cell, x, ty, RAIL[2])
            put(img, cell, x, ty + 1, RAIL[2])
            for y in range(ty + 2, by1 - 2):
                put(img, cell, x, y, CURTAIN_MED[3] if y % 2 else CURTAIN_MED[1])  # the hemmed leading edge
        return
    flip = ihash('side', seed) % 2
    fx = (lambda x: T - 1 - x) if flip else (lambda x: x)
    for x in range(0, T):
        put(img, cell, x, ty, RAIL[0])
        put(img, cell, x, ty + 1, RAIL[1])
        if x % 3 == 1:
            put(img, cell, x, ty + 2, RAIL[2])  # bare hooks
    if part == 'open':
        for x in range(0, 5):
            c = (CURTAIN_MED[2], CURTAIN_MED[1], CURTAIN_MED[0], CURTAIN_MED[1], CURTAIN_MED[3])[x]
            for y in range(ty + 2, by1 - 1):
                put(img, cell, fx(x), y, CURTAIN_MED[3] if y == by1 - 2 else c)
            face_darken(img, cell, fx(x), by1 - 1, 0.84)
        for y in range(ty + 2, by1 - 1):
            face_darken(img, cell, fx(5), y, 0.86)
        return
    # Torn: still hooked on the first stretch, then ripped free and slumped toward the floor.
    for x in range(0, 9):
        drop = 0 if x < 5 else (x - 4) * 2
        c = (CURTAIN_MED[2], CURTAIN_MED[0], CURTAIN_MED[1])[x % 3]
        top = ty + 2 + drop
        for y in range(top, by1 - 1):
            put(img, cell, fx(x), y, CURTAIN_MED[3] if y == by1 - 2 or y == top and drop else c)
        face_darken(img, cell, fx(x), by1 - 1, 0.84)
    for y in range(ty + 4, by1 - 3):
        put(img, cell, fx(3), y, shade(CURTAIN_MED[3], 0.7) if y % 3 else CURTAIN_MED[1])  # the tear
    for k, y in enumerate(range(ty + 3, by1 - 2)):
        if ihash('blood', seed, k) % 4:
            put(img, cell, fx(1 + (k > 3)), y, DRIED_BLOOD[k % 2])
    put(img, cell, fx(11), ty + 2, NAIL)  # a hook bent open
    put(img, cell, fx(13), ty + 3, CURTAIN_MED[3])  # a shred left on its hook


OPS_MAP = [(204, 196, 160), (186, 178, 142), (166, 176, 128), (96, 116, 70)]  # map paper, its grid, lowland, forest
OPS_FRAME = [(40, 38, 36), (70, 66, 60)]  # black frame, its lit top
OPS_HEAD = [(78, 86, 56), (220, 212, 180), (176, 40, 34)]  # olive header band, cream lettering, the TOP SECRET stamp
WATER = [(78, 116, 150), (118, 152, 178)]  # river, its lit bank
OPS_ROAD = (118, 94, 70)
TOWN = [(84, 80, 78), (124, 58, 50)]  # a block, an overrun block
CORDON = [(196, 34, 28), (214, 156, 132)]  # quarantine marker red, its pale hatch
EVAC = [(36, 72, 160), (230, 230, 222)]  # evacuation blue, the helipad white
BUNKER = [(28, 28, 32), (226, 220, 200)]  # the site's black square, the bone-white skull
NOTE = [(226, 204, 92), (232, 228, 214), (60, 56, 70)]  # yellow sticky, white index card, pencil
SKULL = ('.###.', '#####', '#.#.#', '#####', '.#.#.')


def briefing_map(img, cell, part, seed, torn):
    """One third of the briefing room's regional operations map, two cells tall (the run and the face under
    it, `decor.continueDown`), framed in black under an olive header band: west — the town's blocks inside a
    red dashed QUARANTINE cordon (hatched red, one block overrun), a roadblock where the main road leaves it;
    middle — blue evacuation arrows up a side road to a white helipad; east — under a red TOP SECRET stamp, the
    road running into the woods to a black site square with a skull, ringed in red marker; pencilled notes
    pinned over it, a river along the foot. Features cross the seams at fixed rows so west + east also join.
    Torn: slashed across, a corner ripped away to the unfaded wall, a flap hanging, a bloody drag, notes gone."""
    off = stacked(cell)
    gx = {'west': 0, 'middle': 16, 'east': 32}[part]
    lo = 1 if part == 'west' else 0
    hi = 14 if part == 'east' else T - 1
    px = {}
    for Y in range(7, 29):
        for x in range(lo, hi + 1):
            if Y in (7, 28) or x in (1, 14) and x in (lo, hi):
                c = OPS_FRAME[1] if Y == 7 else OPS_FRAME[0]
            elif Y <= 10:
                c = OPS_HEAD[0]
            else:
                c = OPS_MAP[1] if x % 8 == 0 or Y % 8 == 3 else OPS_MAP[0]
                if ihash('low', part, x // 3, Y // 3) % 4 == 0:
                    c = OPS_MAP[2]
            px[(x, Y)] = c
    # header lettering: OPERATION <name> // DAY n
    for x in range(lo + 2, hi - 1):
        if part != 'east' and (x + gx) % 4 != 3 and ihash('word', part, x // 4) % 5:
            px[(x, 9)] = OPS_HEAD[1]
    bend = -1 if part == 'west' else 1
    for x in range(lo + 1 if lo else 0, hi):
        Y = 25 + (bend if 4 <= x <= 11 else 0)
        px[(x, Y)] = WATER[1]
        px[(x, Y + 1)] = WATER[0]
    road_x = range(2, hi) if part == 'west' else range(0, 3) if part == 'east' else range(0, T)
    for x in road_x:
        px[(x, 18)] = OPS_ROAD
    if part == 'west':
        ring = lambda x, Y: (x in (2, 13) and 13 <= Y <= 23) or (Y in (12, 24) and 3 <= x <= 12)
        for Y in range(13, 24):
            for x in range(3, 13):
                if (x + Y) % 4 == 0:
                    px[(x, Y)] = shade(px[(x, Y)], 0.82) if px[(x, Y)] == OPS_ROAD else CORDON[1]
        for Y in (14, 15, 20, 21):
            for x in (4, 5, 7, 8, 10, 11):
                px[(x, Y)] = TOWN[1] if x >= 10 and Y >= 20 else TOWN[0]
        k = 0
        for Y in range(12, 25):
            for x in range(2, 14):
                if ring(x, Y):
                    if k % 3 != 2:
                        px[(x, Y)] = CORDON[0]
                    k += 1
        for Y in (17, 18, 19):
            px[(13, Y)] = BUNKER[0]  # the roadblock
        px[(6, 17)] = PINS[0]
    elif part == 'middle':
        for Y in range(14, 18):
            px[(4, Y)] = OPS_ROAD
        for x in range(2, 7):
            for Y in range(11, 14):
                px[(x, Y)] = EVAC[1]
        for Y in (11, 12, 13):
            px[(3, Y)] = px[(5, Y)] = EVAC[0]
        px[(4, 12)] = EVAC[0]
        for x in range(0, 7):
            px[(x, 16)] = EVAC[0]
        for Y in range(15, 17):
            px[(7, Y)] = EVAC[0]
        px[(7, 14)] = EVAC[0]
        px[(6, 15)] = px[(8, 15)] = EVAC[0]
        for x in range(8, 14):
            for Y in range(21, 27):
                px[(x, Y)] = NOTE[0] if Y < 26 else shade(NOTE[0], 0.8)
        for x in range(9, 13):
            px[(x, 22)] = NOTE[2]
        for x in range(9, 12):
            px[(x, 24)] = NOTE[2]
        px[(10, 21)] = PINS[1]
        px[(1, 11)] = PINS[2]
        for d in range(3):
            px[(10 + d, 12 + d)] = CORDON[0]
            px[(12 - d, 12 + d)] = CORDON[0]
    else:
        for Y in range(11, 28):
            for x in range(0, 14):
                if ihash('wood', x, Y) % 5 == 0 and (x - 7) ** 2 + (Y - 18) ** 2 > 42:
                    px[(x, Y)] = OPS_MAP[3]
        for x in range(4, 11):
            for Y in range(15, 22):
                px[(x, Y)] = BUNKER[0]
        for r, row in enumerate(SKULL):
            for c, ch in enumerate(row):
                if ch == '#':
                    px[(5 + c, 16 + r)] = BUNKER[1]
        for Y in range(11, 28):
            for x in range(0, 14):
                d = ((x - 7) ** 2 + (Y - 18) ** 2) ** 0.5
                if 5.5 <= d < 6.5:
                    px[(x, Y)] = CORDON[0]
        for x in range(4, 12):
            for Y in (8, 9, 10):
                px[(x, Y)] = OPS_HEAD[2] if Y != 9 or x in (4, 11) or (x + seed) % 3 == 0 else OPS_HEAD[1]
        for x in range(9, 14):
            for Y in range(23, 28):
                px[(x, Y)] = NOTE[1] if Y < 27 else shade(NOTE[1], 0.8)
        for x in range(10, 13):
            px[(x, 24)] = NOTE[2]
            px[(x, 26)] = CORDON[0]
        px[(11, 23)] = PINS[0]
        px[(2, 12)] = PINS[1]
    keep = {}
    if torn:
        if part == 'west':
            for Y in range(20, 28):
                for x in range(3, 7):
                    if ihash('drag', x, Y // 2) % 3 and (x - 3) + (Y - 20) // 3 < 4:
                        keep[(x, Y)] = BLOOD[(x + Y) % 2]
            for Y in range(11, 28):
                x = 2 + (Y - 11) * 10 // 17
                for dx, c in ((0, CHARCOAL), (1, CHARCOAL), (2, shade(OPS_MAP[0], 1.12))):
                    if (x + dx, Y) in px:
                        keep[(x + dx, Y)] = c
        elif part == 'middle':
            for (x, Y) in list(px):
                if x >= 7 and Y < 17 - (x - 7) // 3 + ihash('rip', x) % 2:
                    del px[(x, Y)]
                    keep[(x, Y)] = None  # the unfaded wall
            for x in range(7, T):
                Y = 17 - (x - 7) // 3 + ihash('rip', x) % 2
                if (x, Y) in px:
                    keep[(x, Y)] = shade(OPS_MAP[0], 1.1)
            for x in range(8, 14):
                for Y in range(21, 27):
                    if (x, Y) != (10, 21):
                        px[(x, Y)] = WATER[1] if Y == 25 + (x <= 11) else WATER[0] if Y == 26 else OPS_MAP[0]
            px[(9, 22)] = NOTE[0]
        else:
            for x in range(9, 14):
                for Y in range(23, 28):
                    if (x, Y) != (11, 23):
                        px[(x, Y)] = OPS_MAP[0] if (x + Y) % 9 else OPS_MAP[1]
            for (x, Y) in list(px):
                if Y >= 22 and x >= 10 + (27 - Y) // 2 and x <= 14:
                    del px[(x, Y)]
                    keep[(x, Y)] = None
            for k in range(4):  # the flap curled down under the frame
                for x in range(10 + k, 15):
                    px[(x, 29 + k // 2)] = shade(OPS_MAP[1], 0.92 - 0.06 * k)
            for Y in range(11, 26):
                for s in (0, 3):
                    x = 1 + s + (Y - 11) * 9 // 15
                    if (x, Y) in px:
                        keep[(x, Y)] = CHARCOAL
                        if (x + 1, Y) in px:
                            keep[(x + 1, Y)] = shade(px[(x + 1, Y)], 1.12)
    for (x, Y), c in px.items():
        if 0 <= Y - off < T:
            put(img, cell, x, Y - off, keep.get((x, Y)) or c)
    for (x, Y), c in keep.items():
        if c is None and 0 <= Y - off < T:
            face_darken(img, cell, x, Y - off, 1.08)
    if off:
        for x in range(lo + 1, hi + 2):
            if (x, 28) in px or x == hi + 1:
                face_darken(img, cell, x, 29 - off, 0.76)
    if part == 'east':
        for Y in range(8, 30):
            if 0 <= Y - off < T:
                face_darken(img, cell, 15, Y - off, 0.76)


CLOCK_BOARD = [(86, 60, 40), (62, 42, 28), (112, 82, 56)]  # walnut rail, its shadowed foot, the lit top
CLOCK = [(36, 36, 40), (232, 228, 214), (30, 30, 34), (190, 44, 38), (212, 214, 216)]  # rim, dial, hand, red second, glint
CLOCK_PLATE = [(196, 168, 82), (52, 46, 30)]  # brass label plate, its engraving
CLOCK_FACE = ('..###..', '.#ooo#.', '#ooooo#', '#ooooo#', '#ooooo#', '.#ooo#.', '..###..')
CLOCK_HANDS = {'west': ((0, -1), (0, -2), (-1, 0)), 'middle': ((1, 0), (2, 0), (0, 1)),
               'east': ((0, 1), (0, 2), (1, -1)), 'stopped': ((0, 1), (0, 2), (-1, 1))}


def clocks_row(img, cell, part, seed):
    """A time-zone clock row, one clock per cell on a walnut rail (west / middle / east, the rail capped at
    the ends): a black-rimmed dial with quarter ticks and hands at its own zone's hour, a brass plate under
    it engraved with the city. Stopped: the glass starred, both hands dropped to half past, the plate gone."""
    lo = 1 if part == 'west' else 0
    hi = 14 if part == 'east' else T - 1
    for x in range(lo, hi + 1):
        put(img, cell, x, 7, CLOCK_BOARD[2])
        put(img, cell, x, 8, CLOCK_BOARD[0])
        put(img, cell, x, 9, CLOCK_BOARD[1])
        face_darken(img, cell, x, 10, 0.82)
    for x in (lo, hi):
        put(img, cell, x, 7, CLOCK_BOARD[1])
    cx, cy = 7, 10
    for r, row in enumerate(CLOCK_FACE):
        for c, ch in enumerate(row):
            if ch != '.':
                put(img, cell, cx - 3 + c, cy - 3 + r, CLOCK[0] if ch == '#' else CLOCK[1])
    for dx, dy in ((0, -2), (2, 0), (0, 2), (-2, 0)):
        put(img, cell, cx + dx, cy + dy, shade(CLOCK[1], 0.72))
    for x in range(cx - 1, cx + 3):
        face_darken(img, cell, x + 1, cy + 4, 0.8)
    for y in range(cy - 1, cy + 3):
        face_darken(img, cell, cx + 4, y, 0.8)
    stopped = part == 'stopped'
    for dx, dy in CLOCK_HANDS[part]:
        put(img, cell, cx + dx, cy + dy, CLOCK[2])
    put(img, cell, cx, cy, CLOCK[3] if not stopped else CLOCK[2])
    if stopped:
        for dx, dy in ((1, -2), (2, -1), (1, -1), (-1, -2)):
            put(img, cell, cx + dx, cy + dy, CLOCK[4])
        put(img, cell, cx - 2, cy + 1, CLOCK[4])
        for x in range(cx - 2, cx + 3):
            face_darken(img, cell, x, 15, 1.08)
        put(img, cell, cx - 2, 15, NAIL)
        put(img, cell, cx + 2, 15, NAIL)
        return
    put(img, cell, cx - 1, cy - 2, CLOCK[4])
    for x in range(cx - 2, cx + 3):
        put(img, cell, x, 15, CLOCK_PLATE[1] if x not in (cx - 2, cx + 2) and (x + ihash('city', part)) % 3 else CLOCK_PLATE[0])


RECORDS_STEEL = [(86, 94, 84), (128, 136, 122), (36, 38, 36), (156, 162, 150)]  # olive steel jamb, its lit edge, the seal, a rivet
RECORDS_PLATE = [(36, 36, 38), (222, 220, 210), (176, 42, 36), (234, 230, 220)]  # black plate, white lettering, the red band, its lettering
CARD_READER = [(30, 30, 34), (70, 72, 78), (200, 50, 40), (88, 170, 92)]  # housing, the card slot, red LED, its unlit green


def records_door(img, cell):
    """The records room's locked door on a band's cut end: a black seal at the opening, a riveted olive steel
    jamb, its shadow on the wall; on the run a header channel and beside it a black RECORDS plate over a red
    AUTHORIZED PERSONNEL ONLY band; on a tall wall's face under it a card reader with its red LED lit and the
    green dark, a strap hasp padlocked across the jamb, a kick plate at the foot. Decor only."""
    east = 'east' in cell.name
    cols = sorted([x for x in range(T) if face_span(cell, x)], reverse=east)
    foot = cell.name.startswith('face_end')
    off = 16 if foot else 0
    bx0, bx1, by0, by1 = face_box(cell)
    for y in range(by0, by1 + 1):
        Y = y + off
        header = not foot and y <= by0 + 1
        w = 6 if header else 5
        for k, x in enumerate(cols[:w]):
            if k == 0:
                c = RECORDS_STEEL[2]
            elif k == 1 or header and y == by0:
                c = RECORDS_STEEL[1]
            else:
                c = RECORDS_STEEL[0]
            if k == 3 and Y % 5 == 2 and not header:
                c = RECORDS_STEEL[3]
            if foot and y >= by1 - 2 and k <= 4:
                c = RECORDS_STEEL[3] if (k + y) % 2 else RECORDS_STEEL[1]
            put(img, cell, x, y, c)
        face_darken(img, cell, cols[w], y, 0.72)
    if not foot:
        px = sorted(cols[7:15])
        py = by0 + 2
        for y in range(py, py + 6):
            for x in px:
                if y < py + 3:
                    c = RECORDS_PLATE[0]
                    if y == py + 1 and x not in (px[0], px[-1]) and (x - px[0]) % 4 != 3:
                        c = RECORDS_PLATE[1]
                elif y < py + 5:
                    c = RECORDS_PLATE[2]
                    if y == py + 3 and x not in (px[0], px[-1]) and (x - px[0]) % 2:
                        c = RECORDS_PLATE[3]
                else:
                    c = None
                    face_darken(img, cell, x, y, 0.8)
                if c:
                    put(img, cell, x, y, c)
        return
    kx = sorted(cols[6:9])
    for y in range(by0 + 1, by0 + 6):
        for x in kx:
            put(img, cell, x, y, CARD_READER[1] if x == kx[1] and by0 + 3 <= y <= by0 + 4 else CARD_READER[0])
    put(img, cell, kx[0], by0 + 1, CARD_READER[2])
    put(img, cell, kx[2], by0 + 1, CARD_READER[3])
    for x in cols[5:9]:
        face_darken(img, cell, x, by0 + 6, 0.8)
    my = by0 + 7
    for x in cols[:5]:
        put(img, cell, x, my, IRON[0])
    put(img, cell, cols[4], my, IRON[1])
    put(img, cell, cols[1], my + 1, PADLOCK[2])
    put(img, cell, cols[3], my + 1, PADLOCK[2])
    for y in range(my + 2, my + 5):
        for x in cols[1:4]:
            put(img, cell, x, y, PADLOCK[1] if y == my + 4 or x == cols[3] else PADLOCK[0])
    put(img, cell, cols[2], my + 3, RECORDS_STEEL[2])


BOARD_FELT = [(70, 84, 76), (54, 66, 58)]  # green felt board, its shade
BLUEPRINT = [(52, 84, 140), (176, 200, 226), (40, 64, 112)]  # cyanotype sheet, its white linework, the shadowed edge
MANILA = [(206, 176, 110), (176, 146, 86)]  # folder, its tab / edge
PHOTO_GREY = [(150, 148, 142), (78, 76, 74), (210, 208, 200)]  # print, the figure, its white border


def classified_board(img, cell, seed, torn):
    """The records room's research board, two cells tall (`decor.continueDown`): a steel-framed green felt
    board of typed memos stamped red CLASSIFIED, a blueprint of a spiked virus particle, a paper-clipped photo
    of a test subject strapped to a gurney and a manila EYES ONLY folder, all pinned. Torn: the memos ripped
    down to corners under their pins, the blueprint slashed, the photo gone to an unfaded square."""
    off = stacked(cell)
    px = {}
    for Y in range(7, 29):
        for x in range(1, 15):
            if Y in (7, 28) or x in (1, 14):
                c = TRACK[1] if Y == 7 else TRACK[0]
            else:
                c = BOARD_FELT[0] if (x * 3 + Y) % 7 else BOARD_FELT[1]
            px[(x, Y)] = c
    papers = []
    memo = {(x, Y): NOTICE[0] for x in range(2, 8) for Y in range(9, 18)}
    for Y in (10, 12, 13, 15, 16):
        for x in range(3, 7):
            if ihash('type', x, Y) % 4:
                memo[(x, Y)] = INK
    for x in range(3, 7):
        memo[(x, 14)] = CORDON[0]  # the CLASSIFIED stamp
    memo[(2, 14)] = memo[(7, 14)] = shade(CORDON[0], 1.1)
    papers.append(('memo', memo, (4, 9)))
    bp = {(x, Y): BLUEPRINT[0] for x in range(8, 14) for Y in range(9, 17)}
    for x, Y in ((10, 11), (11, 11), (9, 12), (12, 12), (9, 13), (12, 13), (10, 14), (11, 14),
                 (10, 10), (8, 12), (13, 13), (11, 15), (10, 12), (11, 13)):
        bp[(x, Y)] = BLUEPRINT[1]
    for x in range(8, 14):
        bp[(x, 16)] = BLUEPRINT[2]
    papers.append(('blueprint', bp, (11, 9)))
    ph = {(x, Y): PHOTO_GREY[2] for x in range(2, 8) for Y in range(19, 25)}
    for x in range(3, 7):
        for Y in range(20, 24):
            ph[(x, Y)] = PHOTO_GREY[0]
    for x, Y in ((4, 21), (5, 21), (3, 22), (4, 22), (5, 22), (6, 22)):
        ph[(x, Y)] = PHOTO_GREY[1]
    ph[(6, 19)] = ph[(6, 20)] = TOOL_STEEL[0]  # paper clip
    papers.append(('photo', ph, None))
    fo = {(x, Y): MANILA[0] for x in range(8, 14) for Y in range(19, 27)}
    for x in range(8, 11):
        fo[(x, 18)] = MANILA[1]
    for x in range(9, 13):
        fo[(x, 21)] = CORDON[0]
    for Y in range(19, 27):
        fo[(13, Y)] = MANILA[1]
    for x in (9, 10, 12):
        fo[(x, 23)] = INK
    papers.append(('folder', fo, (10, 18)))
    for name, sheet, pin in papers:
        if torn and name == 'memo':
            sheet = {(x, Y): c for (x, Y), c in sheet.items() if Y <= 10 + (x % 2) and x <= 4 + (Y % 2)}
        elif torn and name == 'photo':
            sheet = {(x, Y): shade(BOARD_FELT[0], 1.18) for (x, Y) in sheet}
        elif torn and name == 'blueprint':
            sheet = dict(sheet)
            for Y in range(9, 17):
                x = 13 - (Y - 9) * 5 // 7
                sheet[(x, Y)] = BOARD_FELT[1]
                sheet[(x - 1, Y)] = BLUEPRINT[2]
        elif torn and name == 'folder':
            sheet = {(x, Y): c for (x, Y), c in sheet.items() if Y >= 23 - (x - 8) // 2} | {(10, 18): MANILA[1]}
            for x in range(8, 14):
                sheet[(x, 27)] = MANILA[1]
        px.update(sheet)
        if pin:
            px[pin] = PINS[ihash('cpin', name) % 3]
        if not (torn and name == 'photo'):
            for (x, Y) in sheet:
                if (x + 1, Y) not in sheet and (x + 1, Y) in px and px[(x + 1, Y)] in BOARD_FELT:
                    px[(x + 1, Y)] = shade(px[(x + 1, Y)], 0.8)
    for (x, Y), c in px.items():
        if 0 <= Y - off < T:
            put(img, cell, x, Y - off, c)
    if off:
        for x in range(2, 16):
            face_darken(img, cell, x, 29 - off, 0.78)
    for Y in range(8, 30):
        if 0 <= Y - off < T:
            face_darken(img, cell, 15, Y - off, 0.78)


AMMO_SIGN = [(226, 222, 210), (164, 40, 36), (36, 34, 32), (222, 120, 44), (176, 90, 34)]  # white enamel, red band, black print, explosives orange, its edge
AMMO_SIGN_FADED = [(208, 202, 186), (156, 86, 74), (84, 80, 72), (204, 146, 98), (168, 116, 76)]
SIGN_OUT = [(150, 154, 150), (104, 108, 106), (92, 98, 66), (222, 216, 200), (190, 182, 164)]  # steel frame, its shadow, olive header, log sheet, ruling


def ammo_sign(img, cell, seed, torn):
    """The arms room's AMMUNITION HANDLING placard: a white enamel board under a red header band (its lettering
    broken white dashes), the orange explosives hazard diamond with a black division mark, black NO SMOKING
    print and red NO OPEN FLAME under it, a screw at each corner. Torn: sun-faded, ripped away from one lower
    corner in a jagged diagonal, a screw left in the wall where it hung."""
    white, red, black, orange, edge = AMMO_SIGN_FADED if torn else AMMO_SIGN
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 2, 13
    y0 = by0 + 1
    y1 = min(y0 + 8, by1 - 1)
    px = {(x, y): white for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)}
    for x in range(x0, x1 + 1):
        px[(x, y0)] = red
        px[(x, y0 + 1)] = white if x0 < x < x1 and (x - x0) % 4 else red
    cx, cy = x0 + 3, y0 + 4
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            if abs(dx) + abs(dy) <= 2:
                px[(cx + dx, cy + dy)] = edge if abs(dx) + abs(dy) == 2 else orange
    px[(cx, cy)] = black
    px[(cx, cy - 1)] = black
    for x in range(x0 + 7, x1):
        if (x - x0) % 3:
            px[(x, y0 + 3)] = black  # NO SMOKING
        if (x - x0) % 4 != 1:
            px[(x, y0 + 5)] = red  # NO OPEN FLAME
    for x in range(x0 + 7, x1 - 2):
        px[(x, y0 + 4)] = shade(black, 2.2)
    for x in range(x0, x1 + 1):
        px[(x, y1)] = shade(white, 0.8)
    for y in range(y0, y1 + 1):
        px[(x1, y)] = shade(px[(x1, y)], 0.84)
    screws = [(x0, y0), (x1, y0), (x0, y1), (x1, y1)]
    if torn:
        cut = ihash('tear', seed) % 2
        for (x, y) in list(px):
            u = (x - x0) if cut else (x1 - x)
            if (y - y0) + u // 2 + ihash('jag', seed, x) % 2 > 7:
                del px[(x, y)]
        screws = [s for s in screws if s in px][:2]
        put(img, cell, *((x1, y1) if cut else (x0, y1)), NAIL)
    for x, y in [(x1 + 1, y) for y in range(y0 + 1, y1 + 1)] + [(x, y1 + 1) for x in range(x0 + 1, x1 + 2)]:
        if (x - 1, y) in px or (x, y - 1) in px:
            face_darken(img, cell, x, y, 0.8)
    for (x, y), c in px.items():
        put(img, cell, x, y, c)
    for x, y in screws:
        put(img, cell, x, y, NAIL)


def sign_out_board(img, cell, seed):
    """The arms room's weapons sign-out board: a grey steel-framed board hung on a nail, an olive header with
    a black rifle silhouette, a ruled log sheet — a serial and a name in ink dashes per row, returned rows
    ticked green, the last one signed out and never signed back in, crossed red."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 3, 12
    y0 = by0 + 1
    y1 = min(y0 + 8, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, SIGN_OUT[0])
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y0 + 2, SIGN_OUT[2])
    rect(img, cell, x0 + 3, y0 + 1, x1 - 2, y0 + 1, SIGN_BLACK)  # barrel and receiver
    rect(img, cell, x0 + 1, y0 + 2, x0 + 3, y0 + 2, SIGN_BLACK)  # the stock
    put(img, cell, x0 + 6, y0 + 2, SIGN_BLACK)  # the magazine
    rect(img, cell, x0 + 1, y0 + 3, x1 - 1, y1 - 1, SIGN_OUT[3])
    rows = list(range(y0 + 4, y1, 2))
    for y in range(y0 + 3, y1, 2):
        rect(img, cell, x0 + 1, y, x1 - 1, y, SIGN_OUT[4])
    for y in rows:
        rect(img, cell, x0 + 1, y, x0 + 2, y, INK)
        rect(img, cell, x0 + 4, y, x0 + 6 - ihash('name', seed, y) % 2, y, INK)
        put(img, cell, x1 - 2, y, ROSTER_MARK[1] if y == rows[-1] else ROSTER_MARK[0])
    rect(img, cell, x1, y0, x1, y1, SIGN_OUT[1])
    rect(img, cell, x0, y1, x1, y1, SIGN_OUT[1])
    put(img, cell, (x0 + x1) // 2, y0 - 1, FRAME)  # the nail
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.8)


SHIFT_BOARD = [(214, 216, 212), (150, 156, 160), (104, 110, 116), (52, 84, 136), (184, 52, 42), (40, 40, 44)]  # whiteboard, aluminium frame, its shadow, blue header, red marker, black marker
TIME_CLOCK = [(170, 160, 136), (198, 190, 166), (120, 112, 94), (226, 224, 214), (40, 38, 36)]  # beige enamel case, its lit edge, the shadow, dial, hands
TIME_CARD = [(218, 210, 182), (186, 176, 150), (176, 72, 56)]  # manila card, its shadowed edge, a red-striped overtime card
ESTOP = [(206, 40, 32), (238, 104, 86), (132, 24, 20)]  # red mushroom head, its glint, the shadowed rim
FAN = [(110, 114, 116), (150, 154, 156), (72, 76, 80), (34, 34, 38), (128, 130, 126)]  # housing, lit edge, shadow, the dark shroud, blade
DUCT = [(150, 156, 158), (182, 188, 190), (108, 114, 118), (64, 68, 72)]  # galvanized sheet, its sheen, the seam shadow, the dark register
HARD_HAT = [((214, 178, 48), (240, 210, 96), (160, 128, 30)), ((214, 214, 206), (240, 240, 234), (160, 160, 152))]  # yellow, white: shell, glint, brim shadow
HI_VIS = [(226, 116, 40), (176, 86, 30), (200, 204, 206)]  # safety orange, its fold, the reflective band
MANDATORY = [(40, 86, 156), (226, 222, 210)]  # mandatory blue, white


OR_LEAF = [(170, 182, 184), (142, 154, 158), (98, 108, 114), (204, 214, 216)]  # pale steel-blue leaf, its streak, the edge, a glint
OR_LIGHT = [(60, 20, 20), (204, 52, 44), (240, 120, 96)]  # the IN USE box, its red lens, the lit lettering
SHUTTER_STEEL = [(132, 136, 140), (92, 96, 102), (172, 176, 180), (60, 62, 68)]  # grille slat, the gap, lit lip, the guide rail
RECEPTION = [(176, 180, 176), (128, 132, 130), (34, 40, 44), (60, 70, 76), (150, 128, 96)]  # frame, its shadow, dark office, the slid pane, the ledge
LIGHTBOX = [(120, 124, 126), (84, 88, 92), (196, 214, 222), (226, 236, 240), (70, 78, 86)]  # frame, its shadow, lit panel, panel glare, unlit panel
FILM = [(28, 32, 38), (150, 170, 182), (98, 112, 122)]  # film, bone, soft tissue
SCRUB = [(178, 182, 186), (128, 132, 138), (90, 94, 100), (210, 214, 218)]  # stainless, its shade, the basin's dark, a glint
ROOM_SIGN = [(48, 84, 140), (34, 60, 104), (220, 226, 232)]  # blue plate, its edge, white numeral
ROOM_FLAGS = [(196, 52, 44), (62, 140, 78), (214, 176, 56)]  # red, green, yellow status flags
CRT = [(46, 44, 46), (30, 30, 32), (22, 26, 30), (70, 82, 90), (86, 84, 82)]  # cabinet, its shadow, screen, glint, bracket
HOURS = [(222, 224, 220), (172, 176, 174), (48, 84, 140), (176, 40, 36)]  # white plate, its edge, blue header, red marker


def or_doors(img, cell):
    """The operating room's double swing doors on the pier end beside its gap: two pale steel-blue leaves
    meeting on a dark centre seam, a red IN USE light box over them under the cap, a wired-glass vision
    panel in each leaf (the face-start cell); push plates and scuffed steel kick plates low (the face end)."""
    top = cell.name.startswith('pier_face_start')
    bx0, bx1, by0, by1 = face_box(cell)
    for y in range(by0, by1 + 1):
        for x in (1, 14):
            face_darken(img, cell, x, y, 0.72)
        for x in range(2, 14):
            c = OR_LEAF[2] if x in (2, 13, 7, 8) else OR_LEAF[1] if ihash('brush', x) % 5 == 0 else OR_LEAF[0]
            put(img, cell, x, y, c)
        put(img, cell, 7, y, OR_LEAF[2])
        put(img, cell, 8, y, shade(OR_LEAF[2], 0.7))
    if top:
        rect(img, cell, 4, by0, 11, by0 + 2, OR_LIGHT[0])
        rect(img, cell, 5, by0 + 1, 10, by0 + 1, OR_LIGHT[1])
        for x in (5, 7, 8, 10):
            put(img, cell, x, by0 + 1, OR_LIGHT[2])
        for x0 in (4, 9):
            rect(img, cell, x0, by0 + 4, x0 + 2, by0 + 8, OR_LEAF[2])
            rect(img, cell, x0, by0 + 4, x0 + 2, by0 + 7, GLASS_DARK)
            put(img, cell, x0 + 1, by0 + 5, GLASS_GLINT)
            put(img, cell, x0 + 2, by0 + 6, shade(GLASS_DARK, 1.4))
    else:
        for x0 in (4, 9):
            rect(img, cell, x0, by0 + 3, x0 + 2, by0 + 5, OR_LEAF[3])
            rect(img, cell, x0, by0 + 5, x0 + 2, by0 + 5, OR_LEAF[1])
        rect(img, cell, 2, by1 - 4, 13, by1 - 4, OR_LEAF[3])
        rect(img, cell, 2, by1 - 3, 13, by1, SCRUB[1])
        for x in (3, 6, 10, 12):
            put(img, cell, x, by1 - 2, SCRUB[2])
        put(img, cell, 7, by1 - 3, OR_LEAF[2])
        put(img, cell, 8, by1 - 3, OR_LEAF[2])


def pharmacy_shutter(img, cell, seed):
    """The pharmacy closet's roll-down security grille, raised: its steel guide rail down the jamb beside the
    opening, the coil housing bolted across under the cap with a few slats hanging below it, a floor lock
    bolt at the rail's foot, and a small green Rx plate on the wall beside it."""
    east = 'end_east' in cell.name
    fx = (lambda x: x) if east else (lambda x: T - 1 - x)
    bx0, bx1, by0, by1 = face_box(cell)
    for y in range(by0, by1 + 1):
        put(img, cell, fx(11), y, shade(tuple(int(v) for v in img[y, fx(11)][:3]), 0.72))
        put(img, cell, fx(12), y, SHUTTER_STEEL[3])
        put(img, cell, fx(13), y, SHUTTER_STEEL[2])
        put(img, cell, fx(14), y, SHUTTER_STEEL[3])
    for x in range(6, 15):
        put(img, cell, fx(x), by0, SHUTTER_STEEL[3])
        put(img, cell, fx(x), by0 + 1, SHUTTER_STEEL[2] if x > 6 else SHUTTER_STEEL[3])
        put(img, cell, fx(x), by0 + 2, SHUTTER_STEEL[0])
    for x in range(9, 15):
        put(img, cell, fx(x), by0 + 3, SHUTTER_STEEL[1] if x % 2 else SHUTTER_STEEL[0])
    put(img, cell, fx(7), by0 + 1, NAIL)
    rect(img, cell, min(fx(12), fx(14)), by1 - 1, max(fx(12), fx(14)), by1, SHUTTER_STEEL[1])
    put(img, cell, fx(13), by1 - 1, PADLOCK[0])
    x0 = min(fx(3), fx(7))
    y0 = by0 + 4
    rect(img, cell, x0, y0, x0 + 4, y0 + 4, RX_BOX[0])
    rect(img, cell, x0 + 2, y0 + 1, x0 + 2, y0 + 3, RX_CROSS[0])
    rect(img, cell, x0 + 1, y0 + 2, x0 + 3, y0 + 2, RX_CROSS[0])
    put(img, cell, x0 + 2, y0 + 2, RX_CROSS[1])
    for x in range(x0 + 1, x0 + 6):
        face_darken(img, cell, x, y0 + 5, 0.82)


def reception_window(img, cell, seed, broken):
    """The clinic's check-in window: an aluminium frame on a wood ledge, two sliding glass panes onto the dark
    office behind (one slid open), a PLEASE SIGN IN plate taped above, the sign-in clipboard and a desk bell
    on the ledge. Broken: both panes starred and smashed through, shards on the ledge, the clipboard gone."""
    frame, shadow, dark, pane, ledge = RECEPTION
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 1, 14
    y0 = by0 + 2
    y1 = by1 - 3
    rect(img, cell, 5, by0, 10, by0 + 1, PAPER)
    for x in (6, 7, 9):
        put(img, cell, x, by0 + 1 - (x % 2), INK)
    rect(img, cell, x0, y0, x1, y1, frame)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 1, dark)
    split = 7 + ihash('slide', seed) % 2
    rect(img, cell, x0 + 1, y0 + 1, split, y1 - 1, pane)
    rect(img, cell, split + 1, y0 + 1, split + 1, y1 - 1, shadow)
    rect(img, cell, x0 + 1, y0 + 1, x0 + 1, y1 - 1, shadow)
    put(img, cell, x0 + 2, y0 + 1, GLASS_GLINT)
    put(img, cell, x0 + 3, y0 + 2, GLASS_GLINT)
    rect(img, cell, x0 - 1 if x0 > 0 else x0, y1 + 1, x1 + 1, y1 + 1, ledge)
    rect(img, cell, x0, y1 + 2, x1, y1 + 2, shade(ledge, 0.7))
    for x in range(x0, x1 + 1):
        face_darken(img, cell, x, y1 + 3, 0.8)
    if not broken:
        rect(img, cell, 3, y1, 5, y1, CLIPBOARD)
        put(img, cell, 4, y1 - 1, PAPER)
        put(img, cell, 11, y1, BRASS[0])
        put(img, cell, 12, y1, BRASS[1])
        put(img, cell, 11, y1 - 1, BRASS[1])
        return
    for y in range(y0 + 1, y1):
        for x in range(x0 + 1, x1):
            h = ihash('shard', seed, x, y) % 7
            if h < 3:
                put(img, cell, x, y, dark)
            elif h == 3:
                put(img, cell, x, y, GLASS_GLINT)
    cx = split - 2
    for d in range(-2, 3):
        put(img, cell, cx + d, y0 + 2 + abs(d) // 2, GLASS_GLINT)
    for x in (4, 9, 12):
        put(img, cell, x, y1 + 1, GLASS_GLINT)


def x_ray_viewer(img, cell, seed, dark):
    """A wall-mounted X-ray film viewer: a grey steel lightbox, its panel lit cold blue-white, a chest film
    clipped up in it (ribs, spine, the heart's shadow), a second film half-slid beside it. Dark: the tube
    dead, the panel grey, the chest film hanging by one clip, the other film gone to its clip."""
    frame, shadow, lit, glare, unlit = LIGHTBOX
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 2, 13
    y0 = by0 + 1
    y1 = min(y0 + 8, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, frame)
    rect(img, cell, x0, y1, x1, y1, shadow)
    rect(img, cell, x1, y0, x1, y1, shadow)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 1, unlit if dark else lit)
    if not dark:
        put(img, cell, x0 + 1, y0 + 1, glare)
        put(img, cell, x1 - 1, y0 + 1, glare)
    fx0, fx1, fy0, fy1 = x0 + 1, x0 + 6, y0 + 1, y1 - 1
    sag = 1 if dark else 0
    film = {}
    for y in range(fy0, fy1 + 1):
        for x in range(fx0, fx1 + 1):
            dy = y - fy0 + (x - fx0) * sag // 3
            if fy0 + dy > fy1 + (1 if dark else 0):
                continue
            film[(x, fy0 + dy)] = FILM[0]
    cx = (fx0 + fx1) // 2
    for (x, y) in list(film):
        k = y - fy0
        if x == cx and k > 0:
            film[(x, y)] = FILM[1]  # the spine
        elif k in (2, 4, 6) and x != cx and abs(x - cx) <= 2:
            film[(x, y)] = FILM[1] if not dark else FILM[2]  # ribs
        elif k == 5 and x == cx + 1:
            film[(x, y)] = FILM[2]  # the heart's shadow
    for (x, y), c in film.items():
        put(img, cell, x, y, c)
    put(img, cell, fx0, fy0, CHROME[2])
    if not dark:
        put(img, cell, fx1, fy0, CHROME[2])
        for y in range(fy0 + 1 + ihash('slid', seed) % 2, fy1 + 1):
            for x in range(fx1 + 2, x1 - 1):
                put(img, cell, x, y, FILM[0] if (x + y) % 5 else FILM[2])
        put(img, cell, fx1 + 3, fy0 + 1, CHROME[2])
    else:
        put(img, cell, fx1 + 3, fy0, CHROME[2])
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.8)
    if not dark:
        for x in range(x0 + 2, x1):
            glow_tint(img, cell, x, y1 + 1, lit, 0.15)


def scrub_sink(img, cell, seed):
    """The OR's scrub sink: a stainless trough on brackets low on the wall, two tall gooseneck spouts over it,
    a knee paddle under the rim, a soap dispenser and a brush dispenser screwed up beside the splash-back."""
    st, sh, dark, glint = SCRUB
    bx0, bx1, by0, by1 = face_box(cell)
    y0 = by1 - 5
    rect(img, cell, 1, y0, 14, y0 + 2, st)
    rect(img, cell, 2, y0, 13, y0, glint)
    rect(img, cell, 2, y0 + 1, 13, y0 + 1, dark)
    rect(img, cell, 1, y0 + 3, 14, y0 + 3, sh)
    for x in (2, 13):
        put(img, cell, x, y0 + 4, sh)
    rect(img, cell, 7, y0 + 4, 8, y0 + 4, SIGN_BLACK)  # the knee paddle
    for gx in (4, 11):
        rect(img, cell, gx, by0 + 2, gx, y0 - 1, sh)
        put(img, cell, gx, by0 + 1, st)
        put(img, cell, gx + 1 if gx == 4 else gx - 1, by0 + 1, st)
        put(img, cell, gx + 1 if gx == 4 else gx - 1, by0 + 2, glint)
    rect(img, cell, 6, by0 + 1, 9, by0 + 3, SWITCH_PLATE[0])
    rect(img, cell, 6, by0 + 3, 9, by0 + 3, SWITCH_PLATE[1])
    put(img, cell, 7, by0 + 4, SWITCH_PLATE[1])
    put(img, cell, 8, by0 + 2, HEALTH[0])
    for x in range(1, 15):
        face_darken(img, cell, x, y0 + 4 if x not in (2, 7, 8, 13) else y0 + 5, 0.84)
    for x in range(3, 13):
        if ihash('splash', seed, x) % 3 == 0:
            face_darken(img, cell, x, y0 - 1, 0.9)


def exam_room_sign(img, cell, seed):
    """An exam room's door-side sign: a blue plate with its white room numeral, and the clinic's status flags
    on a bracket beside it — red, green and yellow tabs, one swung out to say the room is in use."""
    blue, edge, white = ROOM_SIGN
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 3, 9
    y0 = by0 + 1
    y1 = y0 + 4
    rect(img, cell, x0, y0, x1, y1, blue)
    rect(img, cell, x0, y1, x1, y1, edge)
    rect(img, cell, x1, y0, x1, y1, edge)
    n = ihash('room', seed) % 3
    rect(img, cell, x0 + 2, y0 + 1, x0 + 2 + (n > 0), y0 + 1, white)
    put(img, cell, x0 + 2 + (n > 1), y0 + 2, white)
    rect(img, cell, x0 + 2, y0 + 3, x0 + 3, y0 + 3, white)
    rect(img, cell, x0 + 5, y0 + 1, x0 + 5, y0 + 3, shade(white, 0.85))
    bx = x1 + 2
    rect(img, cell, bx, y0, bx, y0 + 7, CHROME[1])
    out = ihash('flag', seed) % 3
    for k, c in enumerate(ROOM_FLAGS):
        fy = y0 + 1 + k * 2
        if k == out:
            rect(img, cell, bx + 1, fy, bx + 3, fy, c)
            put(img, cell, bx + 3, fy + 1, shade(c, 0.7))
        else:
            put(img, cell, bx + 1, fy, c)
            put(img, cell, bx + 1, fy + 1, shade(c, 0.7))
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.82)


def waiting_room_tv(img, cell, seed, smashed):
    """The waiting room's TV: a boxy CRT up on a steel wall bracket under the ceiling, its dark screen with
    a glint, the arm and plate below it, the power cord hanging down the wall. Smashed: the screen caved in
    to a black hole ringed with glass, the set knocked askew on its bracket, the cord torn loose."""
    cab, cab_sh, scr, glint, arm = CRT
    bx0, bx1, by0, by1 = face_box(cell)
    tilt = 1 if smashed else 0
    x0, x1 = 3, 12
    y0 = by0
    y1 = y0 + 5
    for x in range(x0, x1 + 1):
        dy = (x - x0) * tilt // 5
        for y in range(y0 + dy, y1 + dy + 1):
            put(img, cell, x, y, cab_sh if y == y1 + dy or x == x1 else cab)
    for x in range(x0 + 1, x1 - 2):
        dy = (x - x0) * tilt // 5
        for y in range(y0 + 1 + dy, y1 - 1 + dy):
            put(img, cell, x, y, scr)
    if not smashed:
        put(img, cell, x0 + 2, y0 + 1, glint)
        put(img, cell, x0 + 3, y0 + 1, glint)
        put(img, cell, x1 - 1, y0 + 2, (120, 40, 36))  # the dead power LED
        put(img, cell, x1 - 1, y0 + 3, cab_sh)
    else:
        cx = x0 + 4
        for d in (-2, -1, 1, 2):
            put(img, cell, cx + d, y0 + 2 + (abs(d) == 2), GLASS_GLINT)
        put(img, cell, cx, y0 + 1, GLASS_GLINT)
        put(img, cell, cx, y0 + 4, GLASS_GLINT)
        for x in range(cx - 1, cx + 2):
            put(img, cell, x, y0 + 2, SIGN_BLACK)
            put(img, cell, x, y0 + 3, SIGN_BLACK)
    ax = (x0 + x1) // 2
    rect(img, cell, ax, y1 + 1 + tilt, ax + 1, y1 + 2, arm)
    rect(img, cell, ax - 1, y1 + 3, ax + 2, y1 + 3, arm)
    put(img, cell, ax - 1, y1 + 3, NAIL)
    put(img, cell, ax + 2, y1 + 3, NAIL)
    cord = x1 - 1
    for y in range(y1 + 2, by1 + 1 - (3 if smashed else 0)):
        put(img, cell, cord + (y % 3 == 0 and smashed), y, SIGN_BLACK)
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1 + (x - x0) * tilt // 5, 0.82)


def clinic_hours_sign(img, cell, seed):
    """The front desk's office-hours board: a white plate under a blue header, the week's hour rows in dashes,
    and a red marker CLOSED scrawled across it on a taped card, a corner peeling."""
    white, edge, blue, red = HOURS
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 3, 12
    y0 = by0 + 1
    y1 = min(y0 + 7, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, white)
    rect(img, cell, x0, y1, x1, y1, edge)
    rect(img, cell, x1, y0, x1, y1, edge)
    rect(img, cell, x0, y0, x1, y0 + 1, blue)
    for x in range(x0 + 2, x1 - 1, 2):
        put(img, cell, x, y0 + 1 - ihash('head', seed, x) % 2, white)
    for y in range(y0 + 3, y1, 2):
        rect(img, cell, x0 + 1, y, x0 + 2, y, INK)
        rect(img, cell, x0 + 5, y, x1 - 2 - ihash('hour', seed, y) % 2, y, shade(INK, 1.3))
    cy = y0 + 4
    rect(img, cell, x0 - 1, cy, x1 - 3, cy + 2, PAPER)
    for x in range(x0, x1 - 3):
        if (x - x0) % 3 != 2:
            put(img, cell, x, cy + 1, red)
    put(img, cell, x0 - 1, cy, TAPE)
    put(img, cell, x1 - 3, cy, TAPE)
    put(img, cell, x1 - 3, cy + 2, shade(PAPER, 0.7))
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.82)


def shift_board(img, cell, seed, torn):
    """The control room's shift / production quota board: an aluminium-framed whiteboard, a blue header,
    three shift columns of black marker names, a red quota bar under each, short of the line drawn
    across the top. Torn: the printed schedule taped over it ripped away in a jagged diagonal, marker
    ghosts and a red scrawled X left on the bare board, tape scraps at the corners."""
    white, frame, edge, blue, red, black = SHIFT_BOARD
    x0, x1, y0, y1 = 2, 13, 7, 14
    rect(img, cell, x0, y0, x1, y1, frame)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 1, white)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y0 + 1, blue)
    if torn:
        for x in range(x0 + 1, x1):
            for y in range(y0 + 2, y1):
                if ihash('ghost', seed, x, y) % 9 == 0:
                    put(img, cell, x, y, shade(white, 0.86))
        for d in range(4):
            put(img, cell, x0 + 4 + d, y0 + 3 + d, red)
            put(img, cell, x0 + 7 - d, y0 + 3 + d, red)
        cut = ihash('tear', seed) % 2
        for y in range(y0 + 2, y1):
            for x in range(x0 + 1, x1):
                u = (x - x0) if cut else (x1 - x)
                if (y - y0) + u // 2 + ihash('jag', seed, x) % 2 <= 4:
                    put(img, cell, x, y, TAPE if (x + y) % 2 else shade(TAPE, 0.9))  # the scrap still taped up
        put(img, cell, x1 - 1 if cut else x0 + 1, y1 - 1, TAPE)
    else:
        for i, cx in enumerate((x0 + 1, x0 + 5, x0 + 9)):
            put(img, cell, cx, y0 + 1, white)  # the column letters
            for y in (y0 + 3, y0 + 4):
                rect(img, cell, cx, y, cx + 1 + ihash('name', seed, i, y) % 2, y, black)
            h = 1 + ihash('quota', seed, i) % 2
            rect(img, cell, cx, y1 - h, cx + 1, y1 - 1, red)
        for x in range(x0 + 1, x1, 2):
            put(img, cell, x, y1 - 3, blue)  # the target line
    rect(img, cell, x1, y0, x1, y1, edge)
    rect(img, cell, x0, y1, x1, y1, edge)
    rect(img, cell, x0 + 3, y1 + 1, x1 - 3, y1 + 1, frame)  # the marker tray
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1 + (x0 + 3 <= x <= x1 - 3), 0.8)


def punch_clock(img, cell, seed, empty):
    """The locker room's time clock and card rack: a beige enamel punch clock — round dial, hands, the
    card throat under it — and beside it a slotted steel rack of manila time cards, one red-striped.
    Empty: the rack stripped to a single card, the clock's glass starred, the hands stopped."""
    case, lit, dark, dial, hand = TIME_CLOCK
    x0, x1, y0, y1 = 2, 7, 7, 14
    rect(img, cell, x0, y0, x1, y1, case)
    rect(img, cell, x0, y0, x1, y0, lit)
    rect(img, cell, x1, y0 + 1, x1, y1, dark)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 2, y0 + 3, dial)
    put(img, cell, x0 + 2, y0 + 2, hand)
    put(img, cell, x0 + 2, y0 + 1, hand)
    put(img, cell, x0 + 3, y0 + 2 if not empty else y0 + 3, hand)
    if empty:
        put(img, cell, x0 + 1, y0 + 3, shade(dial, 0.7))
        put(img, cell, x0 + 3, y0 + 1, shade(dial, 0.7))
    rect(img, cell, x0 + 1, y0 + 5, x1 - 2, y0 + 5, hand)  # the card throat
    rect(img, cell, x0 + 1, y1 - 1, x1 - 1, y1 - 1, dark)
    for y in range(y0 + 1, y1 + 1):
        face_darken(img, cell, x1 + 1, y, 0.78)
    rx0, rx1 = 9, 13
    keep = 1 + ihash('left', seed) % 3
    for i, y in enumerate((y0 + 1, y0 + 4, y0 + 7)):
        for j, x in enumerate(range(rx0, rx1 + 1, 2)):
            n = i * 3 + j
            if empty and n != keep:
                continue
            red = ihash('ot', seed, n) % 5 == 0
            put(img, cell, x, y, TIME_CARD[2] if red else TIME_CARD[0])
            put(img, cell, x, y + 1, TIME_CARD[1])
        rect(img, cell, rx0 - 1, y + 2, rx1 + 1, y + 2, dark)  # the slot rail
        for x in range(rx0 - 1, rx1 + 2):
            face_darken(img, cell, x, y + 3, 0.82)
    for x in (rx0 - 1, rx1 + 1):
        put(img, cell, x, y0, NAIL)


def emergency_stop(img, cell, seed):
    """The floor's EMERGENCY STOP: a yellow push-button box on a conduit run down from the ceiling, a big
    red mushroom-head button standing proud of it, a hazard-striped collar, a white legend plate under it."""
    bx0, bx1, by0, by1 = face_box(cell)
    yellow, edge, black = HAZARD
    red, glint, rim = ESTOP
    for y in range(by0, 8):
        put(img, cell, 8, y, PIPE_RUN[1])
        put(img, cell, 9, y, PIPE_RUN[2])
    x0, x1, y0, y1 = 4, 12, 8, 14
    rect(img, cell, x0, y0, x1, y1, yellow)
    rect(img, cell, x1, y0, x1, y1, edge)
    rect(img, cell, x0, y1, x1, y1, edge)
    for x in range(x0, x1 + 1):
        if (x + y0) % 3 == 0:
            put(img, cell, x, y0, black)
    cx, cy = 8, 11
    for dx in range(-2, 3):
        for dy in range(-2, 3):
            r = dx * dx + dy * dy
            if r <= 5:
                put(img, cell, cx + dx, cy + dy, glint if (dx, dy) in ((-1, -1), (-1, -2), (-2, -1)) else rim if dx + dy >= 2 else red)
    for dx in range(-1, 3):
        face_darken(img, cell, cx + dx, cy + 3, 0.7)
    rect(img, cell, x0 + 2, y1 - 1, x1 - 2, y1 - 1, (226, 222, 210))  # the legend plate
    put(img, cell, x0 + 3 + ihash('plate', seed) % 2, y1 - 1, black)
    for y in range(y0 + 1, y1 + 1):
        face_darken(img, cell, x1 + 1, y, 0.76)
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.8)
    for x, y in ((x0, y0 + 1), (x0, y1 - 1)):
        put(img, cell, x, y, NAIL)


def exhaust_fan(img, cell, seed):
    """A wall exhaust fan high on the run: a square steel housing, the dark round shroud inside it, a
    four-blade grey propeller pinwheeling round a lit hub (stopped at a seeded angle), the guard's ring
    wire round it, greasy soot streaked down the wall under it."""
    housing, lit, dark, shroud, blade = FAN
    x0, x1, y0, y1 = 3, 12, 6, 14
    rect(img, cell, x0, y0, x1, y1, housing)
    rect(img, cell, x0, y0, x1, y0, lit)
    rect(img, cell, x0, y0, x0, y1, lit)
    rect(img, cell, x1, y0, x1, y1, dark)
    rect(img, cell, x0, y1, x1, y1, dark)
    cx, cy = 7.5, 10
    turn = ihash('blades', seed) % 4 * math.pi / 8
    for y in range(y0 + 1, y1):
        for x in range(x0 + 1, x1):
            r = (x - cx) ** 2 + (y - cy) ** 2
            if r > 14:
                continue
            a = (math.atan2(y - cy, x - cx) + turn) % (math.pi / 2)
            c = shroud if a > math.pi / 4 or r > 11 else blade if a > math.pi / 10 else shade(blade, 1.2)
            if 11 < r <= 14 and (x + y) % 2 == 0:
                c = dark  # the guard ring
            put(img, cell, x, y, c)
    rect(img, cell, 7, 10, 8, 10, lit)  # the hub
    put(img, cell, 7, 9, shade(lit, 0.9))
    for x in range(x0 + 1, x1 + 1):
        face_darken(img, cell, x, y1 + 1, 0.74)
        if ihash('soot', seed, x) % 3 == 0:
            face_darken(img, cell, x, y1 + 1, 0.82)
    for y in range(y0 + 1, y1 + 1):
        face_darken(img, cell, x1 + 1, y, 0.8)


def ventilation_duct(img, cell, seed):
    """A galvanized ventilation duct dropping out of the ceiling down the face to a louvred register: the
    rectangular duct with a sheen down its lit side, a riveted joint band, the register's dark slats at its
    foot, dust gathered on them, its shadow on the wall."""
    bx0, bx1, by0, by1 = face_box(cell)
    sheet, sheen, seam, slat = DUCT
    x0, x1 = 4, 11
    for y in range(by0, 14):
        for x in range(x0, x1 + 1):
            c = sheen if x == x0 + 1 else seam if x == x1 else sheet
            if ihash('zinc', seed, x, y) % 11 == 0:
                c = shade(c, 0.92)
            put(img, cell, x, y, c)
    jy = by0 + 3
    rect(img, cell, x0, jy, x1, jy, seam)
    for x in (x0 + 1, x1 - 1):
        put(img, cell, x, jy - 1, NAIL)
    rect(img, cell, x0, 10, x1, 13, seam)
    for y in (11, 13):
        rect(img, cell, x0 + 1, y, x1 - 1, y, slat)
    for x in range(x0 + 1, x1):
        if ihash('dust', seed, x) % 3 == 0:
            put(img, cell, x, 12, shade(sheet, 1.1))
    for y in range(by0, 14):
        face_darken(img, cell, x1 + 1, y, 0.76)
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, 14, 0.78)


def hard_hat(img, cell, cx, y, colours, crack=False):
    shell, glint, shadow = colours
    rect(img, cell, cx - 1, y, cx + 1, y, shell)
    rect(img, cell, cx - 2, y + 1, cx + 2, y + 1, shell)
    put(img, cell, cx - 1, y, glint)
    rect(img, cell, cx - 2, y + 2, cx + 2, y + 2, shadow)  # the brim
    for x in range(cx - 1, cx + 3):
        face_darken(img, cell, x, y + 3, 0.78)
    if crack:
        put(img, cell, cx + 1, y, shade(shell, 0.6))
        put(img, cell, cx, y + 1, shade(shell, 0.6))


def hard_hat_hooks(img, cell, seed, empty):
    """The locker room's hard hat hooks: a steel rail on the wall, three pegs, a yellow and a white hard hat
    hung off the outer two and a hi-vis vest — safety orange, reflective bands — off the middle one. Empty:
    bare pegs, the vest gone, one cracked hard hat left knocked askew on the last peg."""
    rect(img, cell, 1, 8, 14, 8, FAN[0])
    rect(img, cell, 1, 9, 14, 9, FAN[2])
    for x in (1, 14):
        put(img, cell, x, 8, NAIL)
    pegs = (3, 8, 12)
    for x in pegs:
        put(img, cell, x, 7, FAN[1])
    if empty:
        side = ihash('askew', seed) % 2
        hard_hat(img, cell, pegs[2 * side] + (1 if side else -1), 10, HARD_HAT[ihash('hat', seed) % 2], crack=True)
        return
    hard_hat(img, cell, pegs[0], 10, HARD_HAT[0])
    hard_hat(img, cell, pegs[2], 10, HARD_HAT[1])
    orange, fold, band = HI_VIS
    for y in range(10, 15):
        for x in range(6, 10):
            if y == 10 and x in (7, 8):
                continue  # the V neck
            put(img, cell, x, y, band if y in (12, 14) else fold if x == 9 else orange)
    for y in range(11, 15):
        face_darken(img, cell, 10, y, 0.8)


def hearing_protection_sign(img, cell):
    """The blue mandatory HEARING PROTECTION sign: a white board, a blue disc with a white ear-defender
    pictogram (headband arc, two cups), a blue lettering band under it, screws at the corners."""
    blue, white = MANDATORY
    x0, x1, y0, y1 = 3, 12, 6, 14
    rect(img, cell, x0, y0, x1, y1, white)
    cx, cy = 7.5, 9.5
    for y in range(y0, y1):
        for x in range(x0, x1 + 1):
            if (x - cx) ** 2 + (y - cy) ** 2 <= 10:
                put(img, cell, x, y, blue)
    for x, y in ((6, 9), (7, 8), (8, 8), (9, 9)):
        put(img, cell, x, y, white)  # the headband
    for x in (6, 9):
        rect(img, cell, x, 10, x, 11, white)  # the cups
    rect(img, cell, x0 + 1, y1 - 1, x1 - 1, y1 - 1, blue)
    for x in range(x0 + 2, x1 - 1, 2):
        put(img, cell, x, y1 - 1, white)
    rect(img, cell, x1, y0, x1, y1, shade(white, 0.82))
    rect(img, cell, x0, y1, x1, y1, shade(white, 0.82))
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.8)
    for y in range(y0 + 1, y1 + 1):
        face_darken(img, cell, x1 + 1, y, 0.8)
    for x, y in ((x0, y0), (x1, y0), (x0, y1), (x1, y1)):
        put(img, cell, x, y, NAIL)


REBAR = [(124, 76, 48), (160, 104, 66), (80, 50, 34)]  # rusted bar, its lit top, its shadow
RUBBLE = [(132, 130, 124), (160, 156, 148), (96, 94, 90), (70, 68, 66)]  # chunk, lit face, shaded face, gap
SOOT = [(30, 28, 28), (48, 44, 42)]
SANDBAG = [(150, 134, 98), (122, 108, 78), (96, 84, 60), (176, 160, 120)]  # burlap, its shadow, the tie / seam, lit top
BARE = [(100, 98, 94), (72, 70, 68), (128, 126, 120)]  # the raw pour under a peeled coat, a pit, a lit chip


def jagged_hole(cell, seed, cx, cy, rx, ry, rough=0.3, x0=2, x1=13):
    """A blob of face pixels with a ragged rim, kept off the joining columns."""
    bx0, bx1, by0, by1 = face_box(cell)
    hole = set()
    for y in range(by0, by1 + 1):
        for x in range(x0, x1 + 1):
            r = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
            if r <= 1 + (ihash('rag', seed, x, y) % 3 - 1) * rough and cell.c[y, x] == FACE:
                hole.add((x, y))
    return hole


def hole_rim(img, cell, hole, seed, lit=1.34, lip=0.6):
    """The broken edge round a hole: lit fractured concrete above and west, a shadowed lip under it, and
    chips of exposed aggregate speckled one pixel further out."""
    for x, y in hole:
        for dx, dy, k in ((0, -1, lit), (-1, 0, lit * 0.92), (1, 0, 0.74), (0, 1, lip)):
            n = (x + dx, y + dy)
            if n not in hole:
                face_darken(img, cell, n[0], n[1], k)
                o = (x + 2 * dx, y + 2 * dy)
                if o not in hole and ihash('chip', seed, *o) % 3 == 0:
                    face_darken(img, cell, o[0], o[1], 0.8 if dy >= 0 else 1.18)


def rebar_bar(img, cell, pts, lit=True):
    """A rusted reinforcing bar through `pts`: the bar, its lit top edge."""
    for x, y in pts:
        put(img, cell, x, y, REBAR[0])
        if lit and (x, y - 1) not in pts:
            put(img, cell, x, y - 1, REBAR[1])


def wall_breach(img, cell, seed, rubble):
    """A shell-blown hole through the wall: a dark void with a ragged, lit fracture rim, bent rebar
    strung across it — one bar snapped and drooping. Rubble: the bottom of the hole choked with broken
    concrete, chunks spilt down the face under it. Decor, not an opening."""
    bx0, bx1, by0, by1 = face_box(cell)
    cy = (by0 + by1) / 2 - 0.5
    hole = jagged_hole(cell, seed, 7.5, cy, 5.2, (by1 - by0) / 2 - 0.6, 0.34)
    for x, y in hole:
        put(img, cell, x, y, NIGHT[0] if (x, y - 1) in hole and (x - 1, y) in hole else NIGHT[1])
    hole_rim(img, cell, hole, seed)
    xs = sorted({x for x, _ in hole})
    ry = int(cy) - 1
    rebar_bar(img, cell, [(x, ry + (1 if x in (xs[2], xs[3]) else 0)) for x in xs[1:-1]], lit=False)
    sx = xs[len(xs) // 2 + 1]
    rebar_bar(img, cell, [(x, ry + 3 + max(0, x - sx)) for x in xs[:len(xs) * 3 // 4] if x <= sx + 2], lit=False)
    vx = xs[len(xs) // 3]
    for y in range(min(y for _, y in hole) - 1, ry):
        put(img, cell, vx, y, REBAR[2])
    if not rubble:
        put(img, cell, xs[-2], ry + 4, NIGHT[2])
        return
    bottom = max(y for _, y in hole)
    for x, y in hole:
        h = bottom - y
        heap = 3 - abs(x - 7.5) / 3 + ihash('heap', seed, x) % 2
        if h < heap:
            c = RUBBLE[ihash('chunk', seed, x // 2, y) % 3]
            if h >= heap - 1:
                c = RUBBLE[1]
            put(img, cell, x, y, c)
    for x in range(3, 13):
        if ihash('spill', seed, x) % 3 == 0:
            for y in range(bottom + 1, min(bottom + 3, by1 + 1)):
                put(img, cell, x, y, RUBBLE[2] if y > bottom + 1 else RUBBLE[0])


def rebar_stub(img, cell, seed):
    """A chunk of the wall top knocked away: a broken notch under the cap (its fractured floor lit,
    the pocket dark), three rusted rebar stubs bent out of it, rust bleeding down the face."""
    bx0, bx1, by0, by1 = face_box(cell)
    cx = 6 + ihash('notch', seed) % 4
    hole = jagged_hole(cell, seed, cx, by0, 5.0, 4.0, 0.3)
    for x, y in hole:
        put(img, cell, x, y, NIGHT[1] if (x, y + 1) in hole else RUBBLE[3])
    hole_rim(img, cell, hole, seed, lit=1.0, lip=1.3)
    for k, bx in enumerate((cx - 3, cx, cx + 2)):
        lean = (-1, 0, 1)[k]
        pts = [(bx + lean * (t // 2), by0 + t) for t in range(3 + k % 2)]
        rebar_bar(img, cell, pts)
        lx, ly = pts[-1]
        for t in range(1, 3 + ihash('bleed', seed, k) % 4):
            face_darken(img, cell, lx, ly + t + 1, 0.86 if t % 2 else 0.9)


def pock(img, cell, x, y, big=False):
    """A bullet pock: a dark pit, a lit rim above-west, a shadowed rim below-east."""
    put(img, cell, x, y, (44, 42, 42))
    if big:
        put(img, cell, x + 1, y, (60, 58, 56))
    for dx, dy, k in ((-1, -1, 1.28), (0, -1, 1.22), (-1, 0, 1.15), (1 + big, 0, 0.72), (0, 1, 0.68), (1, 1, 0.76)):
        face_darken(img, cell, x + dx, y + dy, k)


def bullet_pocks(img, cell, seed, heavy):
    """A burst of bullet pocks stitched across the face; heavy: a full magazine's worth, the plaster
    spalled pale round a few, the worst cluster cratered."""
    bx0, bx1, by0, by1 = face_box(cell)
    n = 15 if heavy else 6
    for k in range(n):
        x = 3 + ihash('px', seed, k) % 10
        y = by0 + 1 + ihash('py', seed, k) % max(1, by1 - by0 - 2)
        if heavy and k % 4 == 0:
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, 1)):
                face_darken(img, cell, x + dx, y + dy, 1.16)
        pock(img, cell, x, y, heavy and k % 5 == 0)


def blast_scar(img, cell, seed):
    """A blast mark: a soot starburst flung out from a scorched heart, spalled pits round it."""
    bx0, bx1, by0, by1 = face_box(cell)
    cx, cy = 7.5, (by0 + by1) / 2
    for y in range(by0, by1 + 1):
        for x in range(2, 14):
            dx, dy = x - cx, y - cy
            r = (dx * dx + dy * dy) ** 0.5
            ray = ihash('ray', seed, int((np.arctan2(dy, dx) + np.pi) * 7 / np.pi)) % 3
            reach = 2.6 + ray * 1.6
            if r <= reach:
                face_darken(img, cell, x, y, 0.42 + 0.5 * (r / reach) ** 1.4)
    for k in range(5):
        x = 3 + ihash('spall', seed, k) % 10
        y = by0 + 1 + ihash('spall-y', seed, k) % max(1, by1 - by0 - 2)
        pock(img, cell, x, y)


def soot_plume(img, cell, seed):
    """Soot from a fire against the wall: a smoke plume widening upward from the foot, blackest where the
    smoke pooled under the ceiling, its edges ragged."""
    bx0, bx1, by0, by1 = face_box(cell)
    h = by1 - by0 + 1
    for y in range(by0, by1 + 1):
        up = (by1 - y) / max(1, h - 1)
        half = 1.5 + up * 5.2
        for x in range(2, 14):
            e = abs(x - 7.5) - half + (ihash('rag', seed, x, y) % 3 - 1) * 0.8
            if e <= 0:
                face_darken(img, cell, x, y, 0.72 - 0.42 * up + (0.14 if e > -1.2 else 0))
    for x in range(4, 12):
        if ihash('drip', seed, x) % 3 == 0:
            put(img, cell, x, by0, SOOT[0])


def window_blown(img, cell, seed):
    """A fake window blown out: the frame torn to stubs, a ragged dark hole bitten bigger than the frame
    was, glass teeth left in a corner, a twisted mullion hanging, the sill broken off. Decor, not an
    opening."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0 = by0 + 1
    y1 = min(y0 + 6, by1 - 1)
    hole = jagged_hole(cell, seed, 7.5, (y0 + y1) / 2, 4.9, (y1 - y0) / 2 + 0.9, 0.32, 3, 12)
    for x, y in hole:
        put(img, cell, x, y, GLASS_DARK if (x, y - 1) in hole else NIGHT[1])
    hole_rim(img, cell, hole, seed)
    for x in (4, 11):
        for y in range(y0, y0 + 2 + ihash('stub', seed, x) % 3):
            put(img, cell, x, y, FRAME)
    for x, y in ((5, y0 + 1), (6, y0 + 1), (5, y0 + 2)):
        if (x, y) in hole:
            put(img, cell, x, y, GLASS_GLINT)
    mx = 8
    for t in range(4):
        put(img, cell, mx + t // 2, y0 + 1 + t, FRAME)
    for x in range(5, 10):
        if ihash('sill', seed, x) % 3:
            put(img, cell, x, y1 + 2, RUBBLE[1] if x % 2 else RUBBLE[0])


def window_sandbagged(img, cell, seed):
    """A window opening stacked solid with sandbags, a dark firing slit left between the top courses."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 3, 12
    y0 = by0 + 1
    y1 = min(y0 + 7, by1 - 1)
    rect(img, cell, x0, y0, x1, y1, FRAME)
    rows = [(y0 + 1, y0 + 2), (y0 + 4, y0 + 5), (y0 + 6, y1 - 1)]
    for r, (ya, yb) in enumerate(rows):
        off = 2 if r % 2 else 0
        for x in range(x0 + 1, x1):
            px = (x - x0 - 1 + off) % 4
            for y in range(ya, yb + 1):
                c = SANDBAG[2] if px == 3 else SANDBAG[3] if y == ya and px in (1, 2) else SANDBAG[1] if y == yb else SANDBAG[0]
                put(img, cell, x, y, c)
    for x in range(x0 + 2, x1 - 1):
        put(img, cell, x, y0 + 3, NIGHT[0])
    face_darken(img, cell, x0 + 1, y0 + 3, 0.6)
    face_darken(img, cell, x1 - 1, y0 + 3, 0.6)


def breach_trim(img, cell, seed):
    """A blown doorway's ragged jamb, on a band's cut end or a pier's end: the face broken back to an
    uneven edge of lit fractured aggregate, rebar ends poking out of it into the opening, the dark
    pocket behind the break; rubble at the foot of a pier."""
    east = 'east' in cell.name
    pier = cell.name.startswith('pier_')
    cols = sorted([x for x in range(T) if face_span(cell, x)], reverse=east)
    for i, x in enumerate(cols):
        top, bottom = face_span(cell, x)
        for y in range(top, bottom + 1):
            bite = 2 + ihash('bite', seed, cell.name.startswith('pier_face_end'), y // 2) % 3 if not pier else \
                1 + ihash('bite', seed, x, y // 3) % 2
            if pier:
                # A pier's end faces south, so the break runs across it: the whole face broken back,
                # aggregate everywhere, darker where it bit deeper.
                h = ihash('agg', seed, x, y) % 6
                k = 0.66 if h == 0 else 1.22 if h == 1 else 0.86 if (x + y) % 5 == 0 else 1.0
                face_darken(img, cell, x, y, k * (0.9 if bite == 2 else 1.0))
            elif i < bite:
                put(img, cell, x, y, RUBBLE[3] if i < bite - 1 else RUBBLE[1])
            elif i == bite:
                face_darken(img, cell, x, y, 1.26 if ihash('lit', seed, y) % 2 else 1.1)
            elif i == bite + 1 and ihash('crk', seed, y) % 2:
                face_darken(img, cell, x, y, 0.78)
    if pier:
        for bx in (4, 11):
            top, bottom = face_span(cell, bx)
            for y in range(top + 1, bottom + 1, 1):
                if ihash('bar', seed, bx, y // 3) % 3:
                    put(img, cell, bx, y, REBAR[0])
                    put(img, cell, bx + 1, y, REBAR[2])
        if cell.name.startswith('pier_face_end'):
            top, bottom = face_span(cell, 7)
            for x in range(2, 14):
                for y in range(bottom - 1 - ihash('pile', seed, x) % 2, bottom + 1):
                    put(img, cell, x, y, RUBBLE[ihash('chunk', seed, x, y) % 3])
        return
    top, bottom = face_span(cell, cols[0])
    for y in (top + 2 + ihash('r1', seed) % 2, top + 6 + ihash('r2', seed) % 2):
        for i in range(0, 4):
            if y <= bottom:
                put(img, cell, cols[i], y, REBAR[0])
                put(img, cell, cols[i], y - 1, REBAR[1])


def pipe_snapped(img, cell, seed):
    """A riser pipe torn off mid-wall: the upper length on its bracket ending in a jagged broken mouth,
    the lower stub bent away, a wet stain run down from the break."""
    bx0, bx1, by0, by1 = face_box(cell)
    x = 10
    brk = by0 + 3 + ihash('brk', seed) % 2
    for y in range(by0, brk + 1):
        put(img, cell, x, y, PIPE[0])
        put(img, cell, x + 1, y, PIPE[1])
        put(img, cell, x + 2, y, PIPE[2])
        face_darken(img, cell, x + 3, y, 0.7)
    put(img, cell, x + 1, brk + 1, PIPE[0])
    put(img, cell, x, brk, REBAR[0])
    put(img, cell, x + 2, brk, NIGHT[0])
    for dx in (-1, 3):
        put(img, cell, x + dx, by0 + 1, VENT_METAL)
    for t in range(4):
        put(img, cell, x - 1 - t, by1 - 2 + (t + 1) // 2 - 1, PIPE[0])
        put(img, cell, x - 1 - t, by1 - 3 + (t + 1) // 2 - 1, PIPE[1])
    for y in range(brk + 2, by1 - 3):
        face_darken(img, cell, x + 1, y, 0.78)
        if y % 2:
            face_darken(img, cell, x, y, 0.88)


def plaster_peel(img, cell, seed):
    """Plaster peeled away in a sheet: the raw pour bared under it (aggregate pits), a lit curl of plaster
    lifting off the patch's top edge, its shadow on the bare wall."""
    bx0, bx1, by0, by1 = face_box(cell)
    patch = jagged_hole(cell, seed, 6.5 + ihash('pp', seed) % 3, (by0 + by1) / 2 + 0.5, 4.4, (by1 - by0) / 2 - 1, 0.36)
    for x, y in patch:
        h = ihash('pit', seed, x, y) % 7
        put(img, cell, x, y, BARE[1] if h == 0 else BARE[2] if h == 1 else BARE[0])
    for x, y in patch:
        if (x, y - 1) not in patch:
            face_darken(img, cell, x, y - 1, 1.24)
            put(img, cell, x, y, shade(BARE[0], 0.78))
        elif (x - 1, y) not in patch:
            face_darken(img, cell, x - 1, y, 1.12)


BLAST = [(98, 102, 92), (128, 132, 120), (66, 70, 62), (152, 156, 144), (36, 38, 36), (84, 88, 78)]  # leaf, lit edge, recess shadow, rivet / bolt, the seal, the raised panel
BLAST_LAMP = [(78, 34, 30), (232, 62, 42), (255, 184, 150), (40, 38, 38)]  # unlit red lens, lit red, its hot core, the smashed socket
BLAST_SOOT = (28, 24, 22)
ARMOR_GLASS = [(38, 56, 58), (30, 44, 46), (86, 112, 114), (70, 128, 92)]  # thick armoured glass, its depth, a glint, a monitor's glow beyond
SIGNS = [(46, 82, 156), (226, 222, 210), (176, 42, 36), (30, 60, 112)]  # mandatory blue, white, red, the blue edge
EVAC_GREEN = (52, 128, 72)


def _mix(a, b, t):
    return tuple(int(round(p * (1 - t) + q * t)) for p, q in zip(a, b))


def blast_door(img, cell, part, seed, state):
    """One third of the vault's massive blast door, two cells tall (the run and the face under it,
    `decor.continueDown`): a hazard-striped steel surround — lintel and both jambs — a red warning lamp
    caged on the lintel's middle, the riveted leaf with a raised panel inside its recess, two great hinge
    blocks on the west, locking bolts shot into the east jamb, the locking hand wheel in the middle, a LEVEL
    B1 stencil, chevrons along the kick and the floor seal. Dented: the leaf scorched black in blooms,
    hammered dents, claw scrapes to bare steel, a bloody handprint dragged down it, the lamp smashed.
    Lockdown (the middle): the lamp lit, its red glow over the lintel, a red LOCKED DOWN plate over the wheel,
    a padlocked pin through the hub."""
    off = stacked(cell)
    g0 = {'west': 0, 'middle': 16, 'east': 32}[part]
    dented = state == 'dented'
    lockdown = state == 'lockdown'
    hz = [HAZARD[0], HAZARD[2]]

    def colour(gx, Y):
        if not (1 <= gx <= 46 and 6 <= Y <= 30):
            return None
        if Y == 30:
            return BLAST[4]
        if Y == 6 or gx in (1, 46):
            return BLAST[2]
        if Y <= 9 or gx <= 4 or gx >= 43:
            if 22 <= gx <= 25 and 6 <= Y <= 8:  # the caged lamp
                if gx in (22, 25) or Y == 6:
                    return BLAST[4]
                if dented:
                    return BLAST_LAMP[3]
                if lockdown:
                    return BLAST_LAMP[2] if (gx, Y) in ((23, 7), (24, 7)) else BLAST_LAMP[1]
                return BLAST_LAMP[0]
            if Y == 9 or gx in (4, 43):
                return BLAST[2]
            return hz[(gx + Y) // 2 % 2]
        # the leaf, gx 5..42, Y 10..29
        if Y == 10 or gx == 5:
            return BLAST[1]
        if Y == 29 or gx == 42:
            return BLAST[2]
        if 27 <= Y <= 28:
            return hz[(gx - Y) // 2 % 2]
        if 5 <= gx <= 7 and (12 <= Y <= 14 or 23 <= Y <= 25):  # hinge blocks
            return BLAST[1] if Y in (12, 23) else BLAST[4] if gx == 7 else BLAST[2]
        if 40 <= gx <= 41 and Y in (14, 20, 25):  # locking bolts
            return BLAST[3]
        dx, dy = gx - 24, Y - 19
        r = (dx * dx + dy * dy) ** 0.5
        if 4.5 <= r < 5.5:
            return BLAST[3] if dy < 0 else BLAST[1]
        if r < 1.5:
            return BLAST[4] if lockdown else BLAST[3]
        if r < 4.5 and (dx == 0 or dy == 0):
            return BLAST[1]
        if r < 5.5:
            return BLAST[5]
        if Y == 14 and 9 <= gx <= 15 and gx % 2:  # LEVEL B1
            return HAZARD[0]
        if gx in (8, 39) or Y in (12, 26):
            return BLAST[2] if gx == 39 or Y == 26 else BLAST[1]
        if 8 < gx < 39 and 12 < Y < 26:
            if (gx in (10, 37) or Y in (14, 24)) and (gx + Y) % 4 == 0:
                return BLAST[3]
            return BLAST[5]
        return BLAST[0]

    for y in range(T):
        Y = y + off
        for x in range(T):
            gx = g0 + x
            c = colour(gx, Y)
            if lockdown and c is not None:
                if 19 <= gx <= 29 and 11 <= Y <= 13:  # the LOCKED DOWN plate
                    c = SIGNS[1] if Y == 12 and 20 <= gx <= 28 and gx % 3 else SIGNS[2]
                    if gx in (19, 29) or Y == 13:
                        c = shade(SIGNS[2], 0.7)
                elif (gx, Y) in ((24, 20), (24, 21)):
                    c = PADLOCK[0] if Y == 21 else PADLOCK[2]
                glow = max(0.0, 1 - (((gx - 23.5) ** 2 + (Y - 7) ** 2) ** 0.5) / 7)
                if glow > 0 and not (22 <= gx <= 25 and Y <= 8):
                    c = _mix(c, BLAST_LAMP[1], glow * 0.55)
            if dented and c is not None and 5 <= gx <= 42 and 10 <= Y <= 29:
                for (sx, sy, sr) in ((13, 22, 9.0), (33, 14, 7.0)):
                    t = 1 - (((gx - sx) ** 2 + (Y - sy) ** 2) ** 0.5) / sr
                    if t > 0:
                        c = _mix(c, BLAST_SOOT, min(0.85, t * (0.7 + 0.5 * (ihash('soot', seed, gx // 2, Y // 2) % 3) / 2)))
                for (cx, cy) in ((11, 17), (30, 25), (36, 12), (19, 26), (27, 15)):
                    ddx, ddy = gx - cx, Y - cy
                    if ddx * ddx + ddy * ddy <= 3:
                        c = shade(c, 1.3 if ddx + ddy < 0 else 0.6 if ddx + ddy > 0 else 0.85)
                if 26 <= gx <= 34 and 20 <= Y <= 27 and (gx - Y) in (6, 8, 10) and ihash('claw', gx, Y) % 5:
                    c = TOOL_STEEL[0]
                if 8 <= gx <= 10 and 18 <= Y <= 26 and (Y < 21 or ihash('drag', seed, gx, Y) % 3):
                    c = BLOOD[0] if Y < 21 else BLOOD[1]
            elif dented and c is not None and (gx + Y) % 7 == 0 and ihash('scorch', seed, gx, Y) % 2:
                c = shade(c, 0.6)  # the scorched surround
            if c is not None:
                put(img, cell, x, y, c)


def checkpoint_window(img, cell, seed):
    """The security checkpoint's window: a riveted steel frame round thick armoured glass, a monitor's green
    glow in the dark booth beyond, a speaking grille in the glass and the document tray slot through the
    steel sill under it."""
    rect(img, cell, 1, 6, 14, 14, BLAST[2])
    rect(img, cell, 1, 6, 14, 6, BLAST[1])
    for x in (2, 13):
        put(img, cell, x, 7, BLAST[3])
        put(img, cell, x, 13, BLAST[3])
    for y in range(7, 13):
        for x in range(3, 13):
            c = ARMOR_GLASS[1] if y >= 11 or x == 3 else ARMOR_GLASS[0]
            if (x + y) % 9 in (0, 1) and y < 11:
                c = ARMOR_GLASS[2]
            put(img, cell, x, y, c)
    put(img, cell, 10, 9, ARMOR_GLASS[3])
    put(img, cell, 11, 9, shade(ARMOR_GLASS[3], 0.7))
    for x in range(6, 10):
        put(img, cell, x, 11, BLAST[3] if x % 2 else BLAST[4])
    rect(img, cell, 2, 13, 13, 13, BLAST[1])
    rect(img, cell, 5, 13, 10, 13, BLAST[4])
    rect(img, cell, 1, 14, 14, 14, BLAST[3])
    for x in range(1, 15):
        face_darken(img, cell, x, 15, 0.75)


def warning_signs(img, cell):
    """A cluster of warning signage on the checkpoint wall: a yellow CAUTION triangle with its black
    exclamation, a red-headed RESTRICTED AREA plate, and a blue round ID REQUIRED badge sign."""
    for y in range(7, 13):
        h = (y - 7 + 1) // 2 + (1 if y >= 10 else 0)
        for x in range(4 - h, 5 + h):
            edge = x in (4 - h, 4 + h) or y == 12
            put(img, cell, x, y, SIGN_BLACK if edge else SIGN_YELLOW[0])
    put(img, cell, 4, 9, SIGN_BLACK)
    put(img, cell, 4, 10, SIGN_BLACK)
    for x in range(1, 9):
        face_darken(img, cell, x, 13, 0.8)
    rect(img, cell, 9, 7, 14, 10, SIGNS[1])
    rect(img, cell, 9, 7, 14, 8, SIGNS[2])
    for x in (10, 11, 13):
        put(img, cell, x, 8, SIGNS[1])
        put(img, cell, x, 10, SIGN_BLACK)
    for y in range(7, 12):
        face_darken(img, cell, 15, y, 0.8)
    for y in range(11, 15):
        for x in range(10, 14):
            if (y in (11, 14)) and x in (10, 13):
                continue
            put(img, cell, x, y, SIGNS[0] if not ((x, y) in ((11, 12), (12, 12), (11, 13))) else SIGNS[1])
    put(img, cell, 12, 13, SIGNS[3])


def evacuation_notice(img, cell, seed, torn):
    """The EVACUATION NOTICE taped up by the door: a white sheet under a red header, typed lines, a green
    exit arrow pointing the way out, tape at the top corners. Torn: ripped away on a diagonal, the lower
    left corner left under its tape, a scrap under the other strip, the unfaded patch where it hung."""
    x0, x1, y0, y1 = 3, 12, 7, 14
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if torn and (x - x0) + (y1 - y) > 6 + ihash('rip', seed, y) % 2:
                face_darken(img, cell, x, y, 1.07)
                continue
            if y <= y0 + 1:
                c = SIGNS[2] if not (y == y0 + 1 and x0 < x < x1 and x % 2) else SIGNS[1]
            else:
                c = NOTICE[0]
                if y in (y0 + 3, y0 + 4, y0 + 6) and x0 < x < x1 - 1 and ihash('type', seed, x, y) % 4:
                    c = INK
                if not torn and (x, y) in ((9, 12), (10, 12), (11, 12), (10, 11), (10, 13)):
                    c = EVAC_GREEN
            put(img, cell, x, y, c)
        if not torn:
            face_darken(img, cell, x1 + 1, y, 0.78)
    if not torn:
        for x in range(x0 + 1, x1 + 2):
            face_darken(img, cell, x, y1 + 1, 0.78)
    for tx, ty in ((x0, y0 - 1), (x1, y0 - 1)):
        put(img, cell, tx, ty, TAPE)
        put(img, cell, tx + (1 if tx == x0 else -1), ty, TAPE)
    if torn:
        put(img, cell, x1, y0, NOTICE[1])
        put(img, cell, x1 - 1, y0, NOTICE[0])
        put(img, cell, x0, y1, TAPE)


def freight_elevator(img, cell, seed):
    """The freight elevator's bi-parting doors, two cells tall (the run and the face under it,
    `decor.continueDown`): a steel header with the floor indicator stuck on the amber DOWN arrow, hazard-
    striped jambs, the upper leaf ribbed above the meeting rail, the lower leaf's hazard-striped lip and a
    canvas pull strap, an OUT OF SERVICE tag hung on it, a call button on the jamb, the floor seal. The car
    is gone down: decor only."""
    off = stacked(cell)
    for y in range(T):
        Y = y + off
        if Y < 6 or Y > 30:
            continue
        for x in range(1, 15):
            if Y == 30:
                c = BLAST[4]
            elif Y <= 8:
                c = BLAST[2] if Y == 6 else BLAST[0]
                if Y == 7 and 5 <= x <= 10:
                    c = BLAST[4]
                    if (x, Y) in ((7, 7), (8, 7)):
                        c = SIGN_YELLOW[0]
                if Y == 8 and 5 <= x <= 10:
                    c = SIGN_YELLOW[1] if x in (7, 8) else BLAST[2]
            elif x in (1, 14):
                c = BLAST[2]
            elif x in (2, 13):
                c = HAZARD[(x + Y) // 2 % 2 * 2]
            elif Y == 18:
                c = BLAST[4]
            elif 19 <= Y <= 20:
                c = HAZARD[(x + Y) // 2 % 2 * 2]
            else:
                r = (Y - 9) % 3
                c = BLAST[1] if r == 0 else BLAST[2] if r == 2 else BLAST[0]
                if x == 3:
                    c = BLAST[2]
            put(img, cell, x, y, c)
        if Y in (22, 23, 24, 25):
            put(img, cell, 7, y, ROPE[1] if Y == 25 else ROPE[0])
            put(img, cell, 8, y, ROPE[1] if Y == 25 else ROPE[0])
        if 12 <= Y <= 15:
            for x in range(5, 10):
                put(img, cell, x, y, SIGN_YELLOW[1] if Y == 15 else SIGN_BLACK if Y == 13 and x % 2 else SIGN_YELLOW[0])
        if Y == 11:
            put(img, cell, 7, y, NAIL)
        if Y == 16:
            put(img, cell, 13, y, BLAST[4])
        if Y == 17:
            put(img, cell, 13, y, BLAST_LAMP[0])


AMBER_LAMP = [(112, 78, 28), (242, 168, 44), (255, 228, 150)]  # unlit amber lens, lit amber, its hot core
GREEN_LAMP = [(36, 82, 48), (78, 210, 104), (196, 255, 206)]  # unlit green lens, lit green, its hot core
AIRLOCK_LAMP = {'red': BLAST_LAMP[:3], 'green': GREEN_LAMP, 'amber': AMBER_LAMP}
GRILLE = [(54, 58, 54), (24, 26, 24)]  # the speaker grille's face, its holes
JAM_LEAF = [(76, 80, 72), (116, 120, 108), (50, 54, 48), (150, 154, 142)]  # the jammed leaf's darker plate, its lit edge, shadow, rivet
PRY_BAR = [(168, 42, 34), (214, 86, 64)]  # a red-painted pry bar, its lit edge
DECON_SIGN = [(226, 224, 214), (186, 184, 172), (46, 92, 156)]  # laminated white sheet, its edge, the shower-drop blue


def blast_door_jammed(img, cell, seed):
    """The near blast door jammed open round the stair slot, on a band's cut end and a tall wall's face_end
    under it (the jamb halves either side of the opening): a hazard-striped lintel and jamb, the seal at the
    opening, the floor seal. West of the slot (`_end_east`) the riveted leaf stuck half out of its pocket,
    its leading edge buckled back in a dent, and at its foot a wedge of concrete rubble with a pry bar jammed
    under it. East of it the receiving jamb: the riveted surround, sheared locking-bolt sockets, a caged
    amber fault lamp lit on the lintel, a DOOR FAULT plate on the run, a kick plate at the foot. Decor only."""
    leaf_side = 'east' in cell.name
    cols = sorted([x for x in range(T) if face_span(cell, x)], reverse=leaf_side)
    off = stacked(cell)
    hz = [HAZARD[0], HAZARD[2]]
    dent = {15: 1, 16: 2, 17: 2, 18: 2, 19: 1}

    def colour(k, Y):
        if Y == 30:
            return BLAST[4] if k <= 9 else None
        if Y <= 9:
            if Y in (6, 9):
                return BLAST[2]
            if not leaf_side and 6 <= k <= 9 and Y <= 8:  # the caged fault lamp
                if k in (6, 9):
                    return BLAST[4]
                return AMBER_LAMP[2] if Y == 7 else AMBER_LAMP[1]
            return hz[(k + Y) // 2 % 2]
        if leaf_side:
            e = dent.get(Y, 0)
            if k < e:
                return BLAST[4]  # the dark gap the buckled edge opens
            if k == e:
                return BLAST[1]
            if k <= e + 2:
                return hz[(k - Y) // 2 % 2]
            if k == 10:
                return BLAST[4]
            if k > 10:
                return None
            if k == 4 and Y % 4 == 1:
                return JAM_LEAF[3]
            if 4 <= k <= 9 and 13 <= Y <= 22 and (k + Y) % 6 == 0:
                return TOOL_STEEL[0]  # claw scrapes to bare steel
            if 6 <= k <= 9 and 12 <= Y <= 27:
                if Y == 12 or k == 6:
                    return JAM_LEAF[1]
                if Y == 27 or k == 9:
                    return JAM_LEAF[2]
                return BLAST[5]
            return JAM_LEAF[0]
        if k == 0:
            return BLAST[4]
        if k <= 3:
            if Y in (14, 20, 25) and k <= 2:
                return BLAST[4]  # an empty bolt socket
            return hz[(k + Y) // 2 % 2]
        if k == 4:
            return BLAST[2]
        if k <= 8:
            if k == 6 and Y % 4 == 1:
                return BLAST[3]
            if off and Y >= 27:
                return BLAST[3] if (k + Y) % 2 else BLAST[1]
            return BLAST[1] if k == 5 else BLAST[0]
        return None

    for y in range(T):
        Y = y + off
        if Y < 6:
            continue
        for k, x in enumerate(cols):
            c = colour(k, Y)
            if c is None:
                if k == (11 if leaf_side else 9) and 10 <= Y <= 29:
                    face_darken(img, cell, x, y, 0.72)
                continue
            if not leaf_side and 4 <= k <= 11 and 6 <= Y <= 12 and not (6 <= k <= 9 and Y <= 8):
                glow = max(0.0, 1 - (((k - 7.5) ** 2 + (Y - 7.5) ** 2) ** 0.5) / 5)
                c = _mix(c, AMBER_LAMP[1], glow * 0.5)
            put(img, cell, x, y, c)
    if leaf_side and off:
        for Y in range(24, 30):  # the rubble wedge under the leaf's edge
            for k in range(0, Y - 22):
                if k > 6:
                    break
                h = ihash('wedge', seed, k, Y) % 4
                c = RUBBLE[3] if h == 0 and Y < 28 else RUBBLE[1] if (k + Y) % 3 == 0 or Y == k + 23 else RUBBLE[0] if h < 3 else RUBBLE[2]
                put(img, cell, cols[k], Y - off, c)
        for i in range(8):  # the red pry bar jammed under it
            put(img, cell, cols[1 + i], 28 - off - i * 3 // 4, PRY_BAR[1] if i % 2 else PRY_BAR[0])
        put(img, cell, cols[8], 22 - off, PRY_BAR[0])
    if not leaf_side and off:
        for k in (1, 2):
            put(img, cell, cols[k], 20 - off, BLAST[3])  # a sheared bolt stub
    if not leaf_side and not off:
        px = sorted(cols[10:15])
        for y in range(11, 15):
            for x in px:
                c = HAZARD[0] if y < 14 else HAZARD[1]
                if y == 12 and x not in (px[0], px[-1]) and (x - px[0]) % 2:
                    c = SIGN_BLACK
                put(img, cell, x, y, c)
        for x in px:
            face_darken(img, cell, x, 15, 0.78)


def airlock_light(img, cell, seed, state):
    """The airlock cycle panel beside a door: a riveted steel box on a conduit from the ceiling, a big caged
    status lamp — red (sealed), green (cycle complete), amber (door fault), its glow on the wall — over a
    hazard-banded CYCLE push-button. Dead: the lens smashed to a dark socket, shards left in the cage, the
    button gone, the conduit torn loose."""
    dead = state == 'dead'
    lamp = AIRLOCK_LAMP.get(state)
    if lamp:
        for y in range(6, 15):
            for x in range(1, 15):
                t = max(0.0, 1 - (((x - 7.5) ** 2 + (y - 9) ** 2) ** 0.5) / 6.5)
                if t > 0 and cell.c[y, x] == FACE and not (4 <= x <= 11 and 7 <= y <= 14):
                    img[y, x] = (*_mix(tuple(int(v) for v in img[y, x][:3]), lamp[1], t * 0.45), 255)
    put(img, cell, 7, 6, BLAST[4] if dead else BLAST[2])
    put(img, cell, 8, 6, BLAST[3])
    if dead:
        put(img, cell, 8, 6, CABLE[2])
    rect(img, cell, 4, 7, 11, 14, BLAST[0])
    rect(img, cell, 4, 7, 11, 7, BLAST[1])
    rect(img, cell, 4, 14, 11, 14, BLAST[2])
    rect(img, cell, 11, 8, 11, 13, BLAST[2])
    for x, y in ((5, 8), (10, 8), (5, 13), (10, 13)):
        put(img, cell, x, y, BLAST[3])
    for y in range(8, 12):
        for x in range(6, 10):
            ring = x in (6, 9) or y in (8, 11)
            if ring:
                c = BLAST[4]
            elif dead:
                c = BLAST_LAMP[3] if (x + y + seed) % 3 else (AMBER_LAMP[0] if seed % 2 else BLAST_LAMP[0])
            else:
                c = lamp[2] if (x, y) == (7, 9) else lamp[1]
            put(img, cell, x, y, c)
    put(img, cell, 7, 8, BLAST[3])
    rect(img, cell, 5, 12, 10, 12, HAZARD[0])
    put(img, cell, 6, 12, HAZARD[2])
    put(img, cell, 9, 12, HAZARD[2])
    if dead:
        put(img, cell, 7, 13, BLAST[4])
        put(img, cell, 8, 13, BLAST[4])
    else:
        put(img, cell, 7, 13, BLAST_LAMP[1] if state != 'green' else GREEN_LAMP[0])
        put(img, cell, 8, 13, shade(BLAST_LAMP[1], 0.7) if state != 'green' else GREEN_LAMP[0])
    for y in range(8, 15):
        face_darken(img, cell, 12, y, 0.78)
    for x in range(5, 13):
        face_darken(img, cell, x, 15, 0.8)


def intercom_panel(img, cell, seed, smashed):
    """The airlock intercom: a grey steel box with a slotted speaker grille, a red call button over a small
    white TALK plate, a green line lamp, armoured cable off its foot. Smashed: the grille stove in to a dark
    hole, its cover hanging off one screw, the button torn out, wires dangling to the floor."""
    rect(img, cell, 4, 7, 11, 14, PANEL[0])
    rect(img, cell, 4, 7, 11, 7, PANEL[1])
    rect(img, cell, 11, 8, 11, 14, PANEL[2])
    rect(img, cell, 4, 14, 10, 14, PANEL[2])
    for y in range(8, 15):
        face_darken(img, cell, 12, y, 0.78)
    for x in range(5, 13):
        face_darken(img, cell, x, 15, 0.8)
    if smashed:
        for y in range(8, 12):
            for x in range(5, 10):
                if (x, y) in ((5, 8), (9, 11)):
                    continue
                put(img, cell, x, y, PANEL[3] if 6 <= x <= 8 and 9 <= y <= 10 else GRILLE[1])
        for y in range(9, 13):
            put(img, cell, 10 + (y - 9) // 2, y, GRILLE[0])  # the cover hanging askew
        put(img, cell, 10, 8, NAIL)
        put(img, cell, 6, 13, PANEL[3])
        put(img, cell, 7, 13, PANEL[3])
        for x, c in ((6, CABLE[2]), (7, CABLE[4]), (8, CABLE[3])):
            for y in range(13, 16):
                if ihash('wire', seed, x, y) % 3 or y == 13:
                    put(img, cell, x + (y == 15 and x == 8), y, c)
        return
    rect(img, cell, 5, 8, 9, 11, GRILLE[0])
    for y in (8, 10):
        for x in range(5, 10):
            if x % 2:
                put(img, cell, x, y + 1, GRILLE[1])
    put(img, cell, 10, 8, GREEN_LAMP[1])
    put(img, cell, 6, 12, BLAST_LAMP[1])
    put(img, cell, 7, 12, BLAST_LAMP[0])
    rect(img, cell, 8, 12, 10, 12, DECON_SIGN[0])
    put(img, cell, 9, 12, INK)
    put(img, cell, 6, 13, shade(BLAST_LAMP[1], 0.6))
    put(img, cell, 7, 15, CABLE[0])
    put(img, cell, 7, 14, CABLE[0])


def decon_procedure(img, cell, seed, torn):
    """The DECONTAMINATION PROCEDURE sheet in a bolted steel frame: a hazard-yellow header with a black
    stencil band, four numbered steps typed down the sheet, a blue shower-drop pictogram beside them, the
    biohazard trefoil in the corner. Torn: the sheet ripped out of the frame on a diagonal, one top corner
    and a strip of the header left under the bolts, the frame bare steel."""
    x0, x1, y0, y1 = 2, 13, 7, 15
    rect(img, cell, x0 - 1, y0 - 1, x1 + 1, y0 - 1, BLAST[2])
    rect(img, cell, x0 - 1, y0, x0 - 1, y1 - 1, BLAST[2])
    rect(img, cell, x1 + 1, y0, x1 + 1, y1 - 1, BLAST[2])
    for x, y in ((x0 - 1, y0 - 1), (x1 + 1, y0 - 1), (x0 - 1, y1 - 1), (x1 + 1, y1 - 1)):
        put(img, cell, x, y, BLAST[3])
    for y in range(y0, y1):
        for x in range(x0, x1 + 1):
            if torn and (x - x0) + (y - y0) > 3 + ihash('rip', seed, y) % 2 and not (y == y0 and x > x1 - 3):
                c = BLAST[0] if (x + y) % 5 else BLAST[5]
                put(img, cell, x, y, c)
                continue
            if y <= y0 + 1:
                c = HAZARD[0] if y == y0 else (SIGN_BLACK if x0 < x < x1 and x % 3 else HAZARD[0])
            else:
                c = DECON_SIGN[0]
                step = (y - y0 - 2)
                if x == x0 + 1 and step % 2 == 0 and step < 6:
                    c = SIGN_BLACK
                elif x0 + 3 <= x <= x1 - 4 and step % 2 == 0 and step < 6 and ihash('step', seed, x, y) % 4:
                    c = INK
                elif x >= x1 - 2 and 2 <= y - y0 <= 5:
                    c = DECON_SIGN[2] if (x + y) % 2 else DECON_SIGN[0]
                elif (x, y) in ((x1 - 1, y1 - 2), (x1 - 2, y1 - 1), (x1, y1 - 1)):
                    c = BLAST_LAMP[1]
            put(img, cell, x, y, c)
    for x in range(x0, x1 + 2):
        face_darken(img, cell, x, y1, 0.78)


ARCADE_BOARD = [(26, 20, 34), (44, 36, 56)]  # black backboard, its lit edge
ARCADE_NEON = [(236, 84, 170), (86, 214, 232), (240, 214, 88), (150, 90, 230)]  # hot pink, cyan, yellow, violet tubes
GAME_ART = [((24, 22, 58), (240, 206, 72), (226, 224, 236)), ((150, 42, 40), (234, 140, 52), (32, 26, 30))]  # (field, figure, title)
SCORE = [(18, 18, 22), (226, 62, 52), (240, 214, 88), (226, 226, 230)]  # board, red header, yellow digits, white initials
PLUSH = [(222, 120, 160), (110, 170, 226), (232, 204, 80), (130, 196, 110), (190, 120, 72)]  # pink, blue, yellow, green, grizzly bear
TICKET = [(214, 70, 64), (240, 214, 120)]  # red ticket strip, its yellow print
CHANGER = [(136, 142, 150), (172, 178, 186), (88, 92, 100), (40, 40, 46), (100, 210, 110)]  # steel case, lit edge, shadow, slot / tray, bill LED
COIN = [(206, 176, 82), (168, 172, 176)]  # brass token, a dull quarter
PAWN_GOLD = [(222, 182, 64), (168, 128, 40), (250, 230, 150)]  # gilt ball, its shadow, the glint
PAWN_BOARD = [(150, 34, 34), (108, 24, 24), (238, 206, 92)]  # red board, its edge, gold lettering
SLATWALL = [(196, 190, 176), (150, 144, 132)]  # cream slatwall, its groove
GUITAR = [((170, 64, 36), (220, 132, 62)), ((34, 32, 36), (226, 222, 214)), ((64, 98, 160), (226, 222, 214))]  # (body, pickguard / burst)
NECK = [(108, 72, 44), (190, 186, 178)]  # rosewood neck, the strings / frets
PRICE = [(236, 232, 210), (196, 56, 46)]  # white price tag, its red price
POWER_TOOL = [(222, 182, 52), (40, 40, 44), (176, 180, 186), (200, 82, 40)]  # yellow housing, black grip, steel, orange chainsaw
BARS = [(112, 116, 124), (164, 168, 176), (26, 30, 36)]  # security bar, its lit edge, the shadow it throws
LAUNDRY = [(40, 96, 170), (28, 68, 126), (236, 238, 242), (150, 200, 236), (240, 214, 88)]  # blue box, its edge, white, porthole glass, a coin
RULES = [(232, 232, 226), (196, 196, 188), (40, 84, 150), (176, 44, 38)]  # laminated sheet, its edge, blue header, red
FOIL = [(196, 198, 200), (150, 152, 156), (110, 112, 116), (178, 172, 160)]  # foil hood, its rib, the louvre shadow, lint
DIRECTORY = [(42, 30, 26), (226, 220, 206), (184, 156, 82), (132, 106, 56)]  # brown felt, white letters, brass frame, its shadow
MARKER = [(214, 218, 220), (164, 168, 172), (52, 84, 150), (186, 50, 42), (40, 40, 44), (60, 140, 82)]  # board, frame, blue, red, black, green
MOTIVE = [(22, 22, 24), (96, 140, 196), (158, 188, 222), (90, 92, 104), (230, 232, 236)]  # black border, sky, high sky, peak, the caption / snow
WALL_CLOCK = [(36, 36, 40), (236, 234, 226), (30, 30, 34), (186, 46, 40)]  # black rim, dial, hands, red second hand


def arcade_marquee(img, cell):
    """The arcade's neon sign on a black backboard: a cyan joystick with a pink ball-top and two buttons,
    a pink ARCADE script swash beside it, a yellow tube underline and violet corner stars."""
    rect(img, cell, 1, 7, 14, 13, ARCADE_BOARD[0])
    rect(img, cell, 1, 7, 14, 7, ARCADE_BOARD[1])
    tubes = {(3, 8): ARCADE_NEON[0], (4, 8): ARCADE_NEON[0], (3, 9): ARCADE_NEON[0], (4, 9): ARCADE_NEON[0],
             (4, 10): ARCADE_NEON[1], (4, 11): ARCADE_NEON[1], (2, 12): ARCADE_NEON[1], (3, 12): ARCADE_NEON[1],
             (4, 12): ARCADE_NEON[1], (5, 12): ARCADE_NEON[1], (6, 12): ARCADE_NEON[1], (6, 11): ARCADE_NEON[2]}
    script = ('.#..##..##.', '#.#.#.#.#..', '###.##..#..', '#.#.#.#..##')
    for dy, row in enumerate(script):
        for dx, ch in enumerate(row[:7]):
            if ch == '#':
                tubes[(7 + dx, 8 + dy)] = ARCADE_NEON[0]
    for x in range(7, 14):
        tubes[(x, 12)] = ARCADE_NEON[2]
    tubes[(13, 8)] = ARCADE_NEON[3]
    tubes[(2, 7)] = ARCADE_NEON[3]
    neon(img, cell, tubes)
    for x in range(2, 16):
        face_darken(img, cell, x, 14, 0.8)


def arcade_posters(img, cell, seed):
    """Two cabinet-art posters in black snap frames: a starfield shooter (a yellow ship over a navy field,
    stars, a white title band) and a fighting game (two silhouettes squared up against an orange sunset)."""
    for (x0, x1), (field, figure, title) in zip(((1, 7), (9, 14)), GAME_ART):
        rect(img, cell, x0, 7, x1, 14, SNAP_FRAME)
        rect(img, cell, x0 + 1, 8, x1 - 1, 13, field)
        rect(img, cell, x0 + 1, 8, x1 - 1, 8, title)
        put(img, cell, x0 + 1 + ihash('title', seed, x0) % (x1 - x0 - 1), 8, field)
    for x, y in ((3, 10), (5, 11), (2, 12), (6, 9)):
        put(img, cell, x, y, GAME_ART[0][2])
    for x, y in ((4, 11), (3, 12), (4, 12), (5, 12)):
        put(img, cell, x, y, GAME_ART[0][1])
    rect(img, cell, 10, 12, 13, 13, GAME_ART[1][1])
    for x, y in ((10, 10), (10, 11), (11, 11), (13, 10), (13, 11), (12, 11)):
        put(img, cell, x, y, GAME_ART[1][2])
    for x in range(2, 16):
        face_darken(img, cell, x, 15, 0.82)


def high_score_board(img, cell, seed):
    """The HIGH SCORES board over the cabinets: a black board in a chrome frame, a red header, two rows of
    initials and yellow score digits, the top row's initials in pink."""
    rect(img, cell, 2, 7, 13, 14, CHROME[1])
    rect(img, cell, 2, 7, 13, 7, CHROME[0])
    rect(img, cell, 3, 8, 12, 13, SCORE[0])
    for x in range(4, 12):
        if x % 3 != 0:
            put(img, cell, x, 8, SCORE[1])
    for k, y in enumerate((10, 12)):
        for x in (4, 5, 6):
            put(img, cell, x, y, ARCADE_NEON[0] if k == 0 else SCORE[3])
        for x in range(8, 12 - ihash('score', seed, k) % 2):
            put(img, cell, x, y, SCORE[2])
    for x in range(3, 15):
        face_darken(img, cell, x, 15, 0.82)


def prize_wall(img, cell, seed):
    """The prize counter's back wall: a pegboard of plush toys (a pink bunny, a blue bear, a yellow duck)
    hung on hooks, ticket-price tags under them and a red ticket strip trailing down the corner."""
    rect(img, cell, 1, 7, 14, 14, PEGBOARD[0])
    for y in range(7, 15):
        for x in range(1, 15):
            if x in (1, 14) or y in (7, 14):
                put(img, cell, x, y, PEGBOARD[1])
            elif x % 2 == 1 and y % 2 == 1:
                put(img, cell, x, y, PEGBOARD[2])
    order = sorted(range(4), key=lambda k: ihash('plush', seed, k))[:3]
    for i, x0 in enumerate((2, 6, 10)):
        c = PLUSH[order[i]]
        rect(img, cell, x0, 9, x0 + 2, 11, c)
        put(img, cell, x0, 8, c)
        put(img, cell, x0 + 2, 8, c)
        put(img, cell, x0 + 1, 10, SIGN_BLACK)
        put(img, cell, x0 + 1, 11, shade(c, 0.75))
        rect(img, cell, x0, 13, x0 + 1, 13, PRICE[0])
        put(img, cell, x0 + 1, 13, PRICE[1])
    for y in range(8, 15):
        put(img, cell, 13, y, TICKET[0] if y % 2 else TICKET[1])


def change_machine(img, cell, seed, smashed):
    """A wall-mounted bill changer (arcades, laundromats): a steel case, a yellow CHANGE header, the bill slot
    with its green LED, a coin cup at the foot. Smashed: the front pried open on its hinge onto an empty
    dark cash box, the LED dead, a few coins spilled in the cup."""
    rect(img, cell, 4, 6, 11, 14, CHANGER[0])
    rect(img, cell, 4, 6, 4, 14, CHANGER[1])
    rect(img, cell, 11, 6, 11, 14, CHANGER[2])
    rect(img, cell, 5, 7, 10, 8, SIGN_YELLOW[0])
    for x in (6, 8, 9):
        put(img, cell, x, 7, SIGN_BLACK)
    rect(img, cell, 6, 13, 9, 14, CHANGER[3])
    if smashed:
        rect(img, cell, 5, 9, 10, 12, CHANGER[3])
        rect(img, cell, 12, 8, 13, 13, CHANGER[0])
        rect(img, cell, 13, 8, 13, 13, CHANGER[2])
        put(img, cell, 11, 9, NAIL)
        put(img, cell, 11, 12, NAIL)
        put(img, cell, 6, 12, CHANGER[2])
        put(img, cell, 7, 14, COIN[0])
        put(img, cell, 8, 13, COIN[1])
    else:
        rect(img, cell, 6, 10, 9, 10, CHANGER[3])
        put(img, cell, 10, 10, CHANGER[4])
        rect(img, cell, 6, 11, 9, 11, CHANGER[2])
        put(img, cell, 7 + ihash('coin', seed) % 2, 14, COIN[0])
    for y in range(7, 15):
        face_darken(img, cell, 12 if not smashed else 14, y, 0.8)
    for x in range(5, 13):
        face_darken(img, cell, x, 15, 0.8)


def pawn_sign(img, cell):
    """The pawnbroker's sign: the three gold balls hung from a black bracket, and a red board with WE BUY
    GOLD in gold lettering, two rows."""
    rect(img, cell, 1, 6, 5, 6, SIGN_BLACK)
    put(img, cell, 1, 7, SIGN_BLACK)
    for cx, cy in ((2, 9), (5, 9), (3, 12)):
        put(img, cell, cx + 1, 7 if cy == 9 else 10, SIGN_BLACK)
        if cy == 12:
            put(img, cell, cx + 1, 11, SIGN_BLACK)
        rect(img, cell, cx, cy, cx + 1, cy + 1, PAWN_GOLD[0])
        put(img, cell, cx + 1, cy + 1, PAWN_GOLD[1])
        put(img, cell, cx, cy, PAWN_GOLD[2])
        put(img, cell, cx + 1, cy - 1, SIGN_BLACK)
    rect(img, cell, 7, 7, 14, 13, PAWN_BOARD[0])
    rect(img, cell, 7, 13, 14, 13, PAWN_BOARD[1])
    rect(img, cell, 14, 7, 14, 13, PAWN_BOARD[1])
    for x in range(8, 14):
        if x != 10:
            put(img, cell, x, 9, PAWN_BOARD[2])
    for x in range(8, 13):
        if x % 2 == 0 or x == 9:
            put(img, cell, x, 11, PAWN_BOARD[2])
    for x in range(8, 16):
        face_darken(img, cell, x, 14, 0.8)


def slatwall(img, cell, x0, x1, y0, y1):
    rect(img, cell, x0, y0, x1, y1, SLATWALL[0])
    for y in range(y0 + 1, y1 + 1, 2):
        rect(img, cell, x0, y, x1, y, SLATWALL[1])


def guitar(img, cell, x, colours, seed):
    """A guitar hung by its headstock off a slatwall hook: the head at y7, the neck down, the body low."""
    body, guard = colours
    put(img, cell, x, 6, IRON[0])
    rect(img, cell, x, 7, x + 1, 7, CHROME[2])
    for y in range(8, 11):
        put(img, cell, x, y, NECK[0])
        put(img, cell, x + 1, y, NECK[1] if y % 2 else NECK[0])
    rect(img, cell, x - 1, 11, x + 2, 11, body)
    rect(img, cell, x - 2, 12, x + 3, 14, body)
    put(img, cell, x - 2, 12, shade(body, 0.8))
    put(img, cell, x + 3, 14, shade(body, 0.7))
    put(img, cell, x, 13, guard)
    put(img, cell, x + 1, 12, guard)
    put(img, cell, x + 2, 9, PRICE[0])
    put(img, cell, x + 2, 10, PRICE[1] if ihash('tag', seed, x) % 2 else PRICE[0])


def guitar_wall(img, cell, seed, empty):
    """The pawn shop's guitar wall: two guitars hung by their heads off slatwall hooks, price tags on their
    strings. Empty: the hooks bare, the guitars' unfaded outlines left, one tag hanging off a hook."""
    slatwall(img, cell, 0, 15, 6, 15)
    order = sorted(range(3), key=lambda k: ihash('guitar', seed, k))
    for i, x in enumerate((4, 10)):
        if empty:
            put(img, cell, x, 6, IRON[0])
            rect(img, cell, x, 7, x + 1, 7, IRON[1])
            for y in range(8, 15):
                for dx in range(-2, 4):
                    if (y >= 12 or (y == 11 and -1 <= dx <= 2) or 0 <= dx <= 1) and cell.c[y, x + dx] == FACE:
                        face_darken(img, cell, x + dx, y, 1.12)
            if i == 1:
                put(img, cell, x + 1, 8, PRICE[0])
                put(img, cell, x + 1, 9, PRICE[0])
        else:
            guitar(img, cell, x, GUITAR[order[i]], seed)


def tool_wall(img, cell, seed):
    """Pawned power tools on a slatwall: a yellow cordless drill, a circular saw (its steel blade showing
    under the guard), an orange chainsaw on the shelf hook, each with a white price tag."""
    slatwall(img, cell, 0, 15, 6, 15)
    yel, grip, steel, orange = POWER_TOOL
    rect(img, cell, 1, 8, 4, 9, yel)
    put(img, cell, 5, 8, steel)
    rect(img, cell, 2, 10, 3, 12, grip)
    rect(img, cell, 1, 13, 4, 13, grip)
    rect(img, cell, 7, 8, 9, 12, steel)
    put(img, cell, 8, 10, SIGN_BLACK)
    rect(img, cell, 7, 8, 9, 9, yel)
    put(img, cell, 10, 8, grip)
    rect(img, cell, 11, 11, 14, 12, orange)
    put(img, cell, 11, 10, grip)
    put(img, cell, 12, 10, grip)
    for x in range(12, 16):
        put(img, cell, x, 13, steel if x % 2 else SIGN_BLACK)
    for x in (2, 8, 13):
        put(img, cell, x, 7, PRICE[0])
        put(img, cell, x + 1, 7, PRICE[1] if ihash('price', seed, x) % 2 else PRICE[0])


def tv_shelf(img, cell, seed):
    """A steel wall shelf of pawned TVs: two small CRT sets side by side on L-brackets, dark screens with a
    glint, their price tags stuck to the glass."""
    cab, cab_sh, scr, glint, arm = CRT
    for x0, x1 in ((1, 7), (9, 14)):
        rect(img, cell, x0, 7, x1, 12, cab)
        rect(img, cell, x0, 12, x1, 12, cab_sh)
        rect(img, cell, x1, 7, x1, 12, cab_sh)
        rect(img, cell, x0 + 1, 8, x1 - 2, 11, scr)
        put(img, cell, x0 + 1, 8, glint)
        put(img, cell, x1 - 2, 11, PRICE[0])
        put(img, cell, x1 - 3, 11, PRICE[1] if ihash('tv', seed, x0) % 2 else PRICE[0])
    rect(img, cell, 0, 13, 15, 13, CHROME[1])
    for x in (2, 13):
        put(img, cell, x, 14, CHROME[2])
    for x in range(0, 16):
        face_darken(img, cell, x, 14, 0.8)


def window_barred(img, cell, seed, broken):
    """A storefront pane behind a welded security grille: vertical steel bars every 3px with a crossbar near
    the top and foot, edge to edge so a run reads as one barred shop window. Broken: the glass behind the bars
    smashed out to the dark, a few shards left in the frame, the bars still holding."""
    window_storefront(img, cell, seed, False)
    if broken:
        for y in range(8, 13):
            for x in range(2, 14):
                if abs(x - 7) + abs(y - 10) * 2 < 7 + ihash('hole', seed, x, y) % 2:
                    put(img, cell, x, y, NIGHT[0] if (x + y) % 4 else NIGHT[1])
        for x, y in ((3, 8), (12, 9), (4, 12), (11, 12)):
            put(img, cell, x, y, PLATE_GLINT[0])
    for x in range(1, 16, 3):
        rect(img, cell, x, 6, x, 14, BARS[0])
        put(img, cell, x, 6, BARS[1])
        if not broken:
            rect(img, cell, x + 1, 8, x + 1, 12, BARS[2])
    for y in (7, 13):
        rect(img, cell, 0, y, 15, y, BARS[0])
        for x in range(1, 16, 3):
            put(img, cell, x, y, BARS[1])


def laundromat_sign(img, cell):
    """The laundromat's lit sign box: blue, a white front-loader with its round porthole, COIN over LAUNDRY
    in white lettering, a yellow coin."""
    blue, edge, white, glass, coin = LAUNDRY
    rect(img, cell, 1, 7, 14, 13, blue)
    rect(img, cell, 1, 13, 14, 13, edge)
    rect(img, cell, 14, 7, 14, 13, edge)
    rect(img, cell, 2, 8, 5, 12, white)
    put(img, cell, 2, 8, edge)
    put(img, cell, 5, 8, (110, 200, 120))
    for x, y in ((3, 10), (4, 10), (3, 11), (4, 11)):
        put(img, cell, x, y, glass)
    put(img, cell, 3, 9, glass)
    put(img, cell, 4, 12, glass)
    for x in range(7, 11):
        if x != 9:
            put(img, cell, x, 9, white)
    for x in range(7, 13):
        if x % 3 != 1:
            put(img, cell, x, 11, white)
    rect(img, cell, 12, 8, 13, 9, coin)
    put(img, cell, 13, 9, shade(coin, 0.75))
    for x in range(2, 16):
        face_darken(img, cell, x, 14, 0.8)


def laundry_rules(img, cell, seed):
    """The laundromat's rules sheet taped up by the machines: a laminated white sheet under a blue header, a
    numbered list, and a hand-lettered red NO DYEING / OUT OF ORDER card taped crooked over its foot."""
    white, edge, blue, red = RULES
    x0, x1, y0, y1 = 3, 12, 7, 14
    rect(img, cell, x0, y0, x1, y1, white)
    rect(img, cell, x0, y1, x1, y1, edge)
    rect(img, cell, x1, y0, x1, y1, edge)
    rect(img, cell, x0, y0, x1, y0 + 1, blue)
    for x in range(x0 + 2, x1 - 1, 2):
        put(img, cell, x, y0 + 1 - ihash('head', seed, x) % 2, white)
    for y in (y0 + 3, y0 + 5):
        put(img, cell, x0 + 1, y, blue)
        rect(img, cell, x0 + 3, y, x1 - 2 - ihash('rule', seed, y) % 3, y, INK)
    rect(img, cell, x0 + 2, y1 - 2, x1 - 1, y1 - 1, PAPER)
    for x in range(x0 + 3, x1 - 1):
        if x % 3:
            put(img, cell, x, y1 - 2 + (x > x0 + 6), red)
    put(img, cell, x0 + 2, y1 - 2, TAPE)
    put(img, cell, x1 - 1, y1 - 2, TAPE)
    put(img, cell, x0, y0 - 1, TAPE)
    put(img, cell, x1, y0 - 1, TAPE)
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.8)


def dryer_vent(img, cell, seed):
    """A dryer's exhaust where the duct meets the wall: a round foil louvre hood, its flaps shadowed, the
    crimped duct coming in from the side, grey lint furred round it and streaked down the wall."""
    foil, rib, louvre, lint = FOIL
    for y in range(7, 13):
        for x in range(5, 11):
            if (x - 7.5) ** 2 + (y - 9.5) ** 2 <= 9.5:
                put(img, cell, x, y, foil)
    for y in (8, 10, 12):
        rect(img, cell, 6, y, 9, y, louvre)
    rect(img, cell, 11, 9, 15, 10, rib)
    for x in range(11, 16, 2):
        put(img, cell, x, 9, foil)
    for x, y in ((4, 9), (5, 12), (10, 7), (11, 11), (4, 11)):
        put(img, cell, x, y, lint)
    for x in (6, 7 + ihash('lint', seed) % 2, 9):
        put(img, cell, x, 13, lint)
        if ihash('streak', seed, x) % 3:
            face_darken(img, cell, x, 14, 0.88)


def office_directory(img, cell, seed):
    """The building's suite directory in the lobby: a brown felt letter board in a brass frame, a header strip,
    and rows of white tenant names, each with its suite number at the end."""
    felt, letter, brass, brass_sh = DIRECTORY
    rect(img, cell, 2, 6, 13, 14, brass)
    rect(img, cell, 2, 14, 13, 14, brass_sh)
    rect(img, cell, 13, 6, 13, 14, brass_sh)
    rect(img, cell, 3, 7, 12, 13, felt)
    for x in range(5, 11):
        if x != 7:
            put(img, cell, x, 7, brass)
    for y in (9, 11, 13):
        rect(img, cell, 4, y, 9 - ihash('tenant', seed, y) % 3, y, letter)
        put(img, cell, 11, y, letter)
    for x in range(3, 15):
        face_darken(img, cell, x, 15, 0.82)


def whiteboard(img, cell, seed, smeared):
    """The office whiteboard: an aluminium frame, a blue marker bar chart climbing to a red arrow, black notes,
    the marker tray under it with two markers. Smeared: wiped to a grey haze, the chart a ghost, one black
    line left and a red X scrawled over it, the tray empty."""
    board, frame, blue, red, black, green = MARKER
    rect(img, cell, 1, 6, 14, 13, frame)
    rect(img, cell, 2, 7, 13, 12, board)
    bars = (blue, blue, blue, red)
    if smeared:
        for y in range(7, 13):
            for x in range(2, 14):
                if ihash('wipe', seed, x // 3, y) % 3 == 0:
                    face_darken(img, cell, x, y, 0.88)
        for x in range(3, 10):
            put(img, cell, x, 10 + (x % 2 == 0) - 1, shade(blue, 1.6))
        rect(img, cell, 3, 8, 7, 8, black)
        for d in range(4):
            put(img, cell, 9 + d, 8 + d, red)
            put(img, cell, 12 - d, 8 + d, red)
    else:
        for k, x in enumerate((3, 5, 7, 9)):
            rect(img, cell, x, 11 - k, x, 11, bars[k])
        put(img, cell, 10, 8, red)
        put(img, cell, 9, 8, red)
        put(img, cell, 10, 9, red)
        for y in (8, 10):
            rect(img, cell, 11, y, 12 - ihash('note', seed, y) % 2, y, black)
    rect(img, cell, 1, 14, 14, 14, frame)
    if not smeared:
        rect(img, cell, 4, 14, 5, 14, black)
        rect(img, cell, 8, 14, 9, 14, green)
    for x in range(1, 16):
        face_darken(img, cell, x, 15, 0.82)


def motivational_poster(img, cell, seed):
    """A framed motivational poster: a black border round a photo of a snow-capped peak under a blue sky, the
    one-word white caption and a line of small print in the black band below."""
    black, sky, high, peak, white = MOTIVE
    rect(img, cell, 3, 6, 12, 14, black)
    rect(img, cell, 4, 7, 11, 11, sky)
    rect(img, cell, 4, 7, 11, 7, high)
    for x in range(4, 12):
        top = 9 + abs(x - 7) // 2
        for y in range(top, 12):
            put(img, cell, x, y, white if y == top and x in (6, 7, 8) else peak)
    rect(img, cell, 5, 12, 10, 12, white)
    for x in range(5, 11, 2):
        put(img, cell, x, 13, shade(white, 0.6))
    for x in range(4, 14):
        face_darken(img, cell, x, 15, 0.82)
    for y in range(7, 15):
        face_darken(img, cell, 13, y, 0.82)


def wall_clock(img, cell, seed):
    """The office's round wall clock: a black plastic rim, a white dial with its hour ticks, black hands and
    the red second hand, stopped where the power died."""
    rim, dial, hand, sec = WALL_CLOCK
    cx, cy = 7.5, 10.0
    for y in range(6, 15):
        for x in range(3, 13):
            d = (x - cx) ** 2 + (y - cy) ** 2
            if d <= 16:
                put(img, cell, x, y, rim if d > 9.5 else dial)
    for x, y in ((7, 7), (8, 7), (5, 10), (10, 10), (7, 13), (8, 13)):
        put(img, cell, x, y, hand)
    h = ihash('hour', seed) % 4
    put(img, cell, 7, 10, hand)
    put(img, cell, 8, 10, hand)
    put(img, cell, *((7, 9), (9, 10), (7, 11), (6, 10))[h], hand)
    put(img, cell, 8, 9, hand)
    put(img, cell, 8, 8, hand)
    put(img, cell, 6, 11, sec)
    for x in range(5, 12):
        face_darken(img, cell, x, 15, 0.85)



WELL = [(84, 64, 46), (62, 46, 34), (150, 152, 150), (110, 112, 112)]  # packed window-well dirt, its shadow, galvanized well liner, its rib
HOPPER = [(196, 192, 180), (150, 146, 136), (96, 92, 86)]  # white-painted hopper sash, its shade, the latch / hinge
TIDE = [(0.8, 0.74, 0.62), (0.62, 0.54, 0.42), (214, 210, 196)]  # flood stain body, the tide line (per-channel), salt bloom
MILDEW = [(52, 62, 44), (78, 90, 62), (36, 42, 32)]  # black-green mould, its lighter rim, the dark core
FUSE_BOX = [(96, 92, 86), (128, 124, 116), (62, 58, 54), (40, 38, 36)]  # old grey steel box, its lit edge, the seam, the conduit
FUSE = [(204, 170, 96), (164, 122, 54), (176, 56, 44)]  # screw-in fuse glass, its brass base, a blown fuse's red window
SHELF_PLANK = [(146, 112, 74), (108, 80, 52), (70, 66, 64)]  # raw pine plank, its shadowed edge, the steel bracket
JARS = [(178, 120, 62), (120, 140, 70), (150, 60, 50), (190, 186, 170)]  # amber preserve, pickles, a red can, a paint-can lid
DETERGENT = [(226, 120, 40), (60, 120, 190), (230, 230, 222), (176, 58, 50)]  # orange jug, blue box, white bleach, a red cap
CLOTHES = [(150, 70, 60), (90, 110, 150), (200, 196, 180), (116, 130, 94)]  # red shirt, blue jeans, a white sheet, a green towel
CANDLE = [(222, 214, 186), (190, 180, 150), (250, 214, 120), (226, 140, 56)]  # wax, its shadow, flame core, the flame
SCRATCH = [(0.6, 0.66), (0.8, 0.86)]  # gouge core, its pale lip (shade factors)
STASH_TIN = [(150, 46, 40), (194, 160, 70), (70, 110, 66)]  # red cash tin, its brass clasp, a roll of bills


def window_well(img, cell, seed, state):
    """A basement hopper window high under the ceiling: a white-painted sash hinged at its foot over the dark
    galvanized window well, the dirt banked up behind the glass and a cobweb in the corner. Boarded: a scrap
    plank nailed across it. Broken: the pane knocked in, dirt and leaves spilling over the sill and down the wall."""
    bx0, bx1, by0, by1 = face_box(cell)
    sash, sash_sh, latch = HOPPER
    dirt, dirt_sh, liner, rib = WELL
    x0, x1 = 3, 12
    y0, y1 = by0, by0 + 4
    rect(img, cell, x0, y0, x1, y1, sash)
    rect(img, cell, x0, y1, x1, y1, sash_sh)
    for y in range(y0 + 1, y1):
        for x in range(x0 + 1, x1):
            # The well's ribbed liner over the dirt banked behind it: dirt rising to the top of the pane.
            c = liner if y == y0 + 1 else (dirt if (x + ihash('dirt', seed, y)) % 4 else dirt_sh)
            if y == y0 + 1 and x % 3 == 0:
                c = rib
            put(img, cell, x, y, GLASS_DARK if state == 'broken' and y == y0 + 1 and ihash('hole', seed, x) % 2 else c)
    put(img, cell, (x0 + x1) // 2, y1, latch)
    put(img, cell, x0 + 1, y0 + 1, COBWEB)
    put(img, cell, x0 + 2, y0 + 1, COBWEB)
    put(img, cell, x0 + 1, y0 + 2, COBWEB)
    if state == 'clear':
        put(img, cell, x1 - 2, y0 + 1, GLASS_GLINT)
    elif state == 'boarded':
        for x in range(x0 - 1, x1 + 2):
            for y in (y0 + 1, y0 + 2):
                put(img, cell, x, y, PLYWOOD[1] if (x + ihash('grain', seed, y)) % 5 == 0 else PLYWOOD[0])
            put(img, cell, x, y0 + 3, PLYWOOD[2])
        put(img, cell, x0, y0 + 2, NAIL)
        put(img, cell, x1, y0 + 2, NAIL)
    elif state == 'broken':
        for x in range(x0 + 1, x1):
            if ihash('spill', seed, x) % 3:
                put(img, cell, x, y1 + 1, dirt)
            if ihash('trail', seed, x) % 4 == 0:
                for y in range(y1 + 2, y1 + 4 + ihash('len', seed, x) % 3):
                    put(img, cell, x, y, dirt_sh)
        put(img, cell, x0 + 3, y1 + 1, (132, 96, 44))  # a dead leaf
        put(img, cell, x1 - 2, y1 + 2, (150, 110, 52))
    for x in range(x0, x1 + 1):
        face_darken(img, cell, x, y1 + 1, 0.82)


def water_line(img, cell, seed):
    """The tide mark the flood left: the block stained darker below a wavering brown line, a white salt bloom
    crusted along it and furred out of the joints under it. Tiles edge to edge along a run."""
    bx0, bx1, by0, by1 = face_box(cell)
    body, tide, salt = TIDE
    for x in range(bx0, bx1 + 1):
        line = by0 + 5 + (1 if ihash('wave', seed, x // 3) % 3 == 0 else 0)
        for y in range(line, by1 + 1):
            if cell.c[y, x] == FACE:
                c = img[y, x][:3].astype(float)
                k = tide if y == line else body
                img[y, x] = (*(int(v * f) for v, f in zip(c, k)), 255)
        if ihash('salt', seed, x) % 3:
            put(img, cell, x, line - 1, salt)
        if ihash('bloom', seed, x) % 5 == 0:
            put(img, cell, x, line + 2, salt)


def mildew_bloom(img, cell, seed):
    """Black mould blooming up the damp block from the floor: dark-cored blotches with a lighter rim, spores
    spotting the face above them."""
    bx0, bx1, by0, by1 = face_box(cell)
    green, rim, core = MILDEW
    for cx, cy, r in ((4 + ihash('a', seed) % 3, by1 - 2, 2.6), (10 + ihash('b', seed) % 3, by1 - 3, 3.2), (7, by1, 2.0)):
        for y in range(by0, by1 + 1):
            for x in range(bx0, bx1 + 1):
                d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
                if d <= r - 1.2:
                    put(img, cell, x, y, core if ihash('m', seed, x, y) % 3 else green)
                elif d <= r and ihash('edge', seed, x, y) % 3:
                    put(img, cell, x, y, rim)
    for x, y in ((3, by0 + 2), (6, by0 + 4), (12, by0 + 1), (9, by0 + 3), (13, by0 + 4)):
        if ihash('spore', seed, x) % 3:
            put(img, cell, x, y, green)


def fuse_box_old(img, cell, seed):
    """The house's old screw-fuse box: a small grey steel box, its door hanging open on four glass fuses (one
    blown, its window gone red), armoured cable snaking up out of the top into the ceiling."""
    bx0, bx1, by0, by1 = face_box(cell)
    body, lit, seam, conduit = FUSE_BOX
    glass, brass, blown = FUSE
    x0, x1, y0, y1 = 4, 10, by0 + 2, by0 + 8
    for y in range(by0, y0):
        put(img, cell, 6, y, conduit)
        put(img, cell, 9, y, conduit if y % 2 else seam)
    rect(img, cell, x0, y0, x1, y1, body)
    rect(img, cell, x0, y0, x1, y0, lit)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 1, seam)
    for k, (x, y) in enumerate(((x0 + 2, y0 + 2), (x0 + 4, y0 + 2), (x0 + 2, y0 + 4), (x0 + 4, y0 + 4))):
        put(img, cell, x, y, blown if k == ihash('blown', seed) % 4 else glass)
        put(img, cell, x, y + 1, brass)
    rect(img, cell, x1 + 1, y0, x1 + 2, y1, lit)  # the open door
    rect(img, cell, x1 + 2, y0 + 1, x1 + 2, y1 - 1, body)
    for x in range(x0, x1 + 3):
        face_darken(img, cell, x, y1 + 1, 0.8)


def shelf_brackets(img, cell, seed):
    """A raw pine plank on two steel brackets screwed into the block: preserve jars, a rusty can and a paint
    can with its lid rimed in drips lined up on it, the shadow it throws on the wall below."""
    bx0, bx1, by0, by1 = face_box(cell)
    plank, plank_sh, steel = SHELF_PLANK
    amber, pickle, can, lid = JARS
    y = by0 + 5
    rect(img, cell, 1, y, 14, y, plank)
    rect(img, cell, 1, y + 1, 14, y + 1, plank_sh)
    for bx in (3, 12):
        put(img, cell, bx, y + 2, steel)
        put(img, cell, bx, y + 3, steel)
        put(img, cell, bx + 1, y + 2, steel)
    items = [(2, amber, 3), (4, pickle, 3), (7, can, 2), (9, amber, 3), (11, lid, 3)]
    for x, c, h in items:
        if ihash('item', seed, x) % 5 == 0:
            continue
        rect(img, cell, x, y - h, x + 1, y - 1, c)
        put(img, cell, x, y - h, shade(c, 1.25))
    for x in range(1, 15):
        face_darken(img, cell, x, y + 2, 0.82)


def laundry_shelf(img, cell, seed):
    """The laundry shelf over the washer: a plank on brackets holding an orange detergent jug, a blue box of
    soap powder and a white bleach bottle, a drip of detergent run down the wall under it."""
    bx0, bx1, by0, by1 = face_box(cell)
    plank, plank_sh, steel = SHELF_PLANK
    jug, box, bleach, cap = DETERGENT
    y = by0 + 5
    rect(img, cell, 1, y, 14, y, plank)
    rect(img, cell, 1, y + 1, 14, y + 1, plank_sh)
    for bx in (3, 12):
        put(img, cell, bx, y + 2, steel)
        put(img, cell, bx + 1, y + 2, steel)
    rect(img, cell, 2, y - 4, 4, y - 1, jug)
    put(img, cell, 4, y - 4, cap)
    put(img, cell, 5, y - 3, jug)  # the handle
    rect(img, cell, 7, y - 3, 9, y - 1, box)
    rect(img, cell, 7, y - 3, 9, y - 3, bleach)
    rect(img, cell, 11, y - 4, 12, y - 1, bleach)
    put(img, cell, 11, y - 5, cap)
    dx = 3 + ihash('drip', seed) % 2
    for yy in range(y + 2, y + 5):
        put(img, cell, dx, yy, shade(jug, 0.7))
    for x in range(1, 15):
        face_darken(img, cell, x, y + 2, 0.84)


def clothesline(img, cell, seed):
    """A clothesline strung along the basement wall on two hooks, clothes left pegged to dry: a shirt, jeans
    and a sheet hanging in folds. Tiles along a run (the line runs edge to edge)."""
    bx0, bx1, by0, by1 = face_box(cell)
    line = by0 + 1
    for x in range(bx0, bx1 + 1):
        put(img, cell, x, line, (176, 170, 156))
    picks = [CLOTHES[ihash('cl', seed, k) % len(CLOTHES)] for k in range(2)]
    for k, (x0, w, h) in enumerate(((2, 4, 5), (9, 4, 6))):
        c = picks[k]
        for x in range(x0, x0 + w):
            for y in range(line + 1, line + 1 + h - (1 if ihash('hem', seed, x) % 3 == 0 else 0)):
                put(img, cell, x, y, shade(c, 0.82) if (x - x0) % 2 else c)
        put(img, cell, x0, line, (120, 92, 60))  # the pegs
        put(img, cell, x0 + w - 1, line, (120, 92, 60))
        for x in range(x0, x0 + w):
            face_darken(img, cell, x, line + 1 + h, 0.84)


def crawlspace_dark(img, cell, seed):
    """An unfinished crawlspace opening up under the ceiling: the block stops at a ragged ledge, beyond it only
    black void (unlit `void_` space as decor), the dirt bank just catching the light at its lip, a cold draught
    of cobweb strung across it. Decor only — nothing to walk into."""
    bx0, bx1, by0, by1 = face_box(cell)
    dirt, dirt_sh, _, _ = WELL
    x0, x1, y0, y1 = 2, 13, by0, by0 + 5
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if y == y1 and ihash('lip', seed, x) % 3 == 0:
                continue
            put(img, cell, x, y, NIGHT[0] if y < y1 - 1 else (dirt_sh if y == y1 else NIGHT[1]))
    for x in range(x0, x1 + 1):
        if ihash('bank', seed, x) % 2:
            put(img, cell, x, y1 - 1, dirt_sh)
        face_darken(img, cell, x, y1 + 1, 0.7)
    for d in range(4):
        put(img, cell, x0 + 1 + d, y0 + d, COBWEB)
    put(img, cell, x1 - 1, y0 + 1, shade(COBWEB, 0.6))


def ritual_candles(img, cell, seed):
    """Candle stubs lined along a ledge of block, wax run down the wall in pale drips, their flames still lit,
    soot smudged above them and a smear of blood daubed between."""
    bx0, bx1, by0, by1 = face_box(cell)
    wax, wax_sh, core, flame = CANDLE
    ledge = by0 + 7
    rect(img, cell, 2, ledge, 13, ledge, shade(wax_sh, 0.6))
    for x, h in ((3, 3), (6, 2), (9, 4), (12, 2)):
        rect(img, cell, x, ledge - h, x, ledge - 1, wax)
        put(img, cell, x, ledge - h - 1, core)
        put(img, cell, x, ledge - h - 2, flame)
        for y in range(ledge - h - 5, ledge - h - 2):
            face_darken(img, cell, x, y, 0.84)
        for y in range(ledge + 1, ledge + 2 + ihash('wax', seed, x) % 3):
            put(img, cell, x, y, wax_sh)
        for y in range(ledge - h - 3, ledge + 1):
            for xx in (x - 1, x + 1):
                glow_tint(img, cell, xx, y, flame, 0.18)
    for x in range(7, 9):
        for y in range(by0 + 1, by0 + 4):
            if ihash('smear', seed, x, y) % 3:
                put(img, cell, x, y, BLOOD[(x + y) % 2])


def scratch_marks(img, cell, seed):
    """Fingernail gouges clawed down the block in sets of four, the deepest dragging to the floor, a smear of
    dried blood at the top of one set."""
    bx0, bx1, by0, by1 = face_box(cell)
    for sx in (2 + ihash('a', seed) % 2, 8 + ihash('b', seed) % 2):
        top = by0 + 1 + ihash('top', seed, sx) % 2
        for k in range(4):
            x = sx + k
            bottom = by1 - ihash('len', seed, x) % 4
            for y in range(top + (k % 2), bottom + 1):
                xx = x + (y - top) // 5
                face_darken(img, cell, xx, y, SCRATCH[0][0])
                face_darken(img, cell, xx + 1, y, SCRATCH[1][1] if y % 2 else 1.0)
    for x in range(8, 11):
        put(img, cell, x + ihash('b', seed) % 2, by0 + 1, BLOOD[1])


def loose_block(img, cell, seed, opened):
    """A hidden stash in the wall: one cinder block that doesn't match — its joint unmortared, scuffed round the
    edges where it's been worked out by hand. Opened: the block pulled out, a dark cavity behind it with a red
    cash tin and a roll of bills tucked inside, mortar crumbs under the hole."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1, y0, y1 = 5, 10, by0 + 4, by0 + 7
    if opened:
        rect(img, cell, x0, y0, x1, y1, FIREBOX)
        tin, clasp, bills = STASH_TIN
        rect(img, cell, x0 + 1, y0 + 2, x0 + 3, y1, tin)
        put(img, cell, x0 + 2, y0 + 2, clasp)
        rect(img, cell, x1 - 1, y1 - 1, x1 - 1, y1, bills)
        for x in range(x0, x1 + 1):
            face_darken(img, cell, x, y1 + 1, 0.7)
            if ihash('crumb', seed, x) % 3 == 0:
                put(img, cell, x, y1 + 2, (176, 172, 160))
    else:
        for x in range(x0 - 1, x1 + 2):
            face_darken(img, cell, x, y0 - 1, 0.6)
            face_darken(img, cell, x, y1 + 1, 0.6)
        for y in range(y0 - 1, y1 + 2):
            face_darken(img, cell, x0 - 1, y, 0.6)
            face_darken(img, cell, x1 + 1, y, 0.6)
        for x, y in ((x0, y0), (x1, y1), (x0 + 2, y1), (x1, y0 + 1)):
            face_darken(img, cell, x, y, 1.18)  # hand scuffs


MORGUE_STEEL = [(176, 182, 186), (150, 156, 162), (110, 116, 122), (214, 222, 228)]  # drawer door, the bank frame, its seam / edge, a cold glint
TOE_SKIN = [(196, 192, 182), (160, 156, 148)]  # a cold grey-white foot, its shadow
SHEET = [(222, 222, 216), (188, 190, 186)]  # the sheet, its fold
TOE_TAG = (206, 180, 120)
MORGUE_PLATE = [(44, 50, 58), (226, 228, 224), (172, 44, 40), (30, 34, 40)]  # slate plate, white letters, red band, its edge
EVIDENCE_PLATE = [(30, 60, 112), (226, 222, 210), (176, 42, 36), (22, 44, 84), (222, 216, 200)]  # navy header, white letters, red band, header edge, card
MESH = [(132, 136, 142), (90, 94, 100)]  # wire mesh, its shadowed strand
BULB = [(255, 236, 160), (250, 206, 110), (90, 88, 84), (60, 58, 56)]  # lit glass, its warm rim, a dead bulb, its shadow
BULB_GLOW = (255, 210, 120)


def body_drawers(img, cell, seed, state):
    """The morgue's cold wall: a stainless 2x2 bank of body-drawer doors in their frame, a lever handle and a
    little name-card holder on each. Open: the lower west drawer pulled out, a sheeted body on the slab, its
    feet and a toe tag showing. Bloodied: ransacked — bloody handprints smeared down the doors, the upper
    east door hanging open on the dark inside."""
    door, frame, edge, glint = MORGUE_STEEL
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1, y0, y1 = 1, 14, by0, by1 - 1
    rect(img, cell, x0, y0, x1, y1, frame)
    rows = ((y0 + 1, y0 + 3), (y0 + 5, y1 - 1))
    cols = ((x0 + 1, 7), (8, x1 - 1))
    doors = [(c, r) for r in rows for c in cols]
    for (dx0, dx1), (dy0, dy1) in doors:
        rect(img, cell, dx0, dy0, dx1, dy1, door)
        rect(img, cell, dx0, dy0, dx1, dy0, glint)
        rect(img, cell, dx1, dy0, dx1, dy1, edge)
        rect(img, cell, dx0, dy1, dx1, dy1, edge)
        rect(img, cell, dx0 + 1, dy0 + 1, dx0 + 2, dy0 + 1, NOTICE[0])
        rect(img, cell, dx1 - 3, dy1 - 1, dx1 - 1, dy1 - 1, CHROME[2])
        put(img, cell, dx1 - 1, dy1 - 2, CHROME[0])
    for x in range(x0, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.74)
    for y in range(y0, y1 + 1):
        face_darken(img, cell, x1 + 1, y, 0.8)
    if state == 'open':
        (dx0, dx1), (dy0, dy1) = doors[2]
        rect(img, cell, dx0, dy0, dx1, dy1, NICHE_VOID[0])
        rect(img, cell, dx0 - 1, dy1, dx1 + 1, y1 + 1, frame)
        rect(img, cell, dx0 - 1, y1 + 1, dx1 + 1, y1 + 1, edge)
        rect(img, cell, dx0, dy0 + 1, dx1, dy1, SHEET[0])
        put(img, cell, dx0 + 2, dy0 + 1, SHEET[1])
        put(img, cell, dx0 + 1, dy1, SHEET[1])
        for fx in (dx1 - 3, dx1 - 1):
            put(img, cell, fx, dy0, TOE_SKIN[0])
            put(img, cell, fx, dy0 + 1, TOE_SKIN[1])
        put(img, cell, dx1 - 1, dy0 + 2, ROPE[1])
        rect(img, cell, dx1, dy0 + 2, dx1 + 1, dy0 + 3, TOE_TAG)
        put(img, cell, dx1 + 1, dy0 + 3, shade(TOE_TAG, 0.8))
    elif state == 'bloodied':
        (dx0, dx1), (dy0, dy1) = doors[1]
        rect(img, cell, dx0, dy0, dx1, dy1, NICHE_VOID[0])
        rect(img, cell, dx0, dy0, dx0, dy1, NICHE_VOID[1])
        rect(img, cell, dx1 + 1, dy0 - 1, dx1 + 1, dy1 + 2, door)
        put(img, cell, dx1 + 1, dy0 - 1, glint)
        for hx, hy in ((3, y0 + 2), (9, y0 + 6)):
            for dx, dy in ((0, 0), (1, 0), (2, 0), (0, 1), (1, 1), (2, 1), (-1, 0), (3, -1), (1, -1)):
                put(img, cell, hx + dx, hy + dy, BLOOD[0])
            for d in range(2, 4 + ihash('smear', seed, hx) % 3):
                put(img, cell, hx + (d % 2), hy + d, BLOOD[1])
                put(img, cell, hx + 2, hy + d - 1, BLOOD[0] if d < 3 else BLOOD[1])
        put(img, cell, 5, y1 + 1, BLOOD[1])
        put(img, cell, 12, y1, BLOOD[1])


def morgue_sign(img, cell, seed):
    """The morgue door's plate: a slate sign screwed to the wall, MORGUE in white block letters over a red
    AUTHORIZED PERSONNEL ONLY band, its shadow on the wall under it."""
    plate, white, red, edge = MORGUE_PLATE
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 2, 13
    y0 = by0 + 1
    y1 = y0 + 6
    rect(img, cell, x0, y0, x1, y1, plate)
    rect(img, cell, x0, y1, x1, y1, edge)
    rect(img, cell, x1, y0, x1, y1, edge)
    for x in range(x0 + 2, x1 - 1):
        if (x - x0) % 3 != 1:
            put(img, cell, x, y0 + 1, white)
            put(img, cell, x, y0 + 2, white if ihash('ltr', seed, x) % 3 else plate)
    rect(img, cell, x0 + 1, y0 + 4, x1 - 1, y0 + 5, red)
    for x in range(x0 + 2, x1 - 1):
        if ihash('auth', seed, x) % 3:
            put(img, cell, x, y0 + 4 + (x % 2), NOTICE[0])
    for x, y in ((x0, y0), (x1, y0), (x0, y1), (x1, y1)):
        put(img, cell, x, y, CHROME[1])
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.8)


def frost_creep(img, cell, seed):
    """A cold vent breathing frost: a steel grille high under the cap, white rime crusted round it and
    spreading down the wall from the cap in ragged tongues, a few icicles hanging off the vent's lip."""
    bx0, bx1, by0, by1 = face_box(cell)
    for x in range(T):
        reach = 2 + ihash('rime', seed, x) % 3 + (3 if 4 <= x <= 11 else 0)
        for y in range(by0, min(by0 + reach + 1, by1 + 1)):
            a = 0.85 * (1 - (y - by0) / (reach + 2))
            glow_tint(img, cell, x, y, FREEZER[3], a)
        if ihash('glint', seed, x) % 4 == 0:
            glow_tint(img, cell, x, by0 + reach // 2, ICE[3], 0.5)
    x0, x1, y0, y1 = 5, 10, by0 + 1, by0 + 3
    rect(img, cell, x0, y0, x1, y1, VENT_METAL)
    for y in range(y0 + 1, y1 + 1):
        rect(img, cell, x0 + 1, y, x1 - 1, y, VENT_SLAT if y < y1 else VENT_METAL)
    rect(img, cell, x0, y0, x1, y0, FREEZER[3])
    for x in range(x0, x1 + 1):
        if ihash('icicle', seed, x) % 2:
            n = 1 + ihash('len', seed, x) % 3
            for y in range(y1 + 1, y1 + 1 + n):
                put(img, cell, x, y, FREEZER[3] if y < y1 + n else ICE[3])
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.86)


def evidence_sign(img, cell, seed):
    """The property room placard: a white card under a navy EVIDENCE header, two typed lines (PROPERTY ROOM)
    and a red AUTHORIZED PERSONNEL ONLY band at its foot, screwed up at the corners."""
    navy, white, red, nedge, card = EVIDENCE_PLATE
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 2, 13
    y0 = by0 + 1
    y1 = y0 + 7
    rect(img, cell, x0, y0, x1, y1, card)
    rect(img, cell, x0, y0, x1, y0 + 2, navy)
    rect(img, cell, x0, y0 + 2, x1, y0 + 2, nedge)
    for x in range(x0 + 2, x1 - 1):
        if (x - x0) % 3 != 1:
            put(img, cell, x, y0 + 1, white)
    for y in (y0 + 3, y0 + 4):
        for x in range(x0 + 2 + (y - y0 - 3), x1 - 1 - (y - y0 - 3) * 2):
            if ihash('prop', seed, x, y) % 4:
                put(img, cell, x, y, INK)
    rect(img, cell, x0, y0 + 5, x1, y1 - 1, red)
    for x in range(x0 + 1, x1):
        if ihash('auth', seed, x) % 3:
            put(img, cell, x, y0 + 5 + (x % 2), white)
    rect(img, cell, x0, y1, x1, y1, NOTICE[1])
    for x, y in ((x0, y0), (x1, y0), (x0, y1), (x1, y1)):
        put(img, cell, x, y, NAIL)
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.8)
    for y in range(y0 + 1, y1 + 1):
        face_darken(img, cell, x1 + 1, y, 0.82)


def property_window(img, cell, seed, broken):
    """The evidence lockup's pass-through: a steel-framed window of heavy wire mesh onto the dark shelves
    behind, a slot cut under it over a steel sill shelf, a sign-in bell on the sill. Broken: the mesh kicked
    in and torn open, its curled edges round a ragged hole, the bell knocked off, a dent in the frame."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 1, 14
    y0 = by0 + 1
    y1 = by1 - 4
    rect(img, cell, x0, y0, x1, y1, CAGE_STEEL[0])
    rect(img, cell, x0, y0, x1, y0, CAGE_STEEL[1])
    gx0, gx1, gy0, gy1 = x0 + 1, x1 - 1, y0 + 1, y1 - 1
    hole = set()
    if broken:
        cx, cy = 7 + ihash('kick', seed) % 2, (gy0 + gy1) // 2
        hole = {(x, y) for x in range(gx0, gx1 + 1) for y in range(gy0, gy1 + 1)
                if ((x - cx) / 3.6) ** 2 + ((y - cy) / 2.2) ** 2 + (ihash('tear', seed, x, y) % 3) * 0.15 < 1}
    for y in range(gy0, gy1 + 1):
        for x in range(gx0, gx1 + 1):
            c = KITCHEN_DARK[0]
            if y == gy0 + 1 and x % 4 == 1:
                c = KITCHEN_DARK[2]
            if (x, y) not in hole and ((x + y) % 3 == 0 or (x - y) % 3 == 0):
                c = MESH[0] if (x + y) % 3 == 0 else MESH[1]
            put(img, cell, x, y, c)
    if broken:
        for x, y in hole:
            for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if (nx, ny) not in hole and gx0 <= nx <= gx1 and gy0 <= ny <= gy1 and ihash('curl', seed, nx, ny) % 2:
                    put(img, cell, nx, ny, CHROME[1])
        put(img, cell, x1, y0 + 2, CAGE_STEEL[2])
        put(img, cell, x1 - 1, y0 + 2, CAGE_STEEL[0])
    sy = y1 + 1
    rect(img, cell, x0, sy - 1, x1, sy - 1, NICHE_VOID[0])
    rect(img, cell, x0 - 1 if x0 > 0 else x0, sy, x1 + 1, sy, STAINLESS[0])
    rect(img, cell, x0, sy + 1, x1, sy + 1, STAINLESS[2])
    for x in range(x0, x1 + 1):
        face_darken(img, cell, x, sy + 2, 0.78)
    if not broken:
        put(img, cell, 11, sy - 1, BRASS[1])
        put(img, cell, 10, sy - 1, BRASS[0])
        put(img, cell, 12, sy - 1, BRASS[1])
        put(img, cell, 11, sy - 2, BRASS[0])
        rect(img, cell, 3, sy - 1, 5, sy - 1, NOTICE[0])
    else:
        put(img, cell, 4, sy, GLASS_GLINT)
        put(img, cell, 9, sy, CHROME[1])


def custody_log(img, cell, seed):
    """The chain-of-custody log: a clipboard hung on a nail, a ruled sheet of item numbers and initials, the
    last line left blank, and a ballpoint tied to the clip on a length of string, hanging beside it."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 4, 10
    y0 = by0 + 1
    y1 = min(y0 + 8, by1 - 1)
    put(img, cell, (x0 + x1) // 2, y0 - 1 if y0 > by0 else y0, NAIL)
    rect(img, cell, x0, y0, x1, y1, CLIPBOARD)
    rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 1, NOTICE[0])
    rect(img, cell, x0 + 2, y0, x1 - 2, y0 + 1, CHROME[1])
    put(img, cell, x0 + 3, y0, CHROME[0])
    rows = list(range(y0 + 3, y1, 2))
    for y in rows:
        if y == rows[-1]:
            continue
        rect(img, cell, x0 + 1, y, x0 + 2, y, INK)
        rect(img, cell, x0 + 4, y, x1 - 1 - ihash('init', seed, y) % 2, y, SIGNS[3])
    rect(img, cell, x1, y0, x1, y1, shade(CLIPBOARD, 0.78))
    rect(img, cell, x0, y1, x1, y1, shade(CLIPBOARD, 0.78))
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.8)
    for y in range(y0 + 1, y1 + 1):
        face_darken(img, cell, x1 + 1, y, 0.82)
    sx = x1 - 1
    for i, (x, y) in enumerate(((sx + 1, y0), (sx + 2, y0 + 1), (sx + 3, y0 + 2), (sx + 3, y0 + 3), (sx + 3, y0 + 4))):
        put(img, cell, x, y, ROPE[1] if i % 2 else ROPE[0])
    px = sx + 3
    for y in range(y0 + 5, y0 + 8):
        put(img, cell, px, y, SIGNS[3] if y < y0 + 7 else CHROME[2])
    put(img, cell, px, y0 + 5, SIGN_BLACK)


def ossuary_wall(img, cell, seed, collapsed):
    """A catacomb wall of the dead stacked in the dark recess: rows of skulls staring out between courses of
    long bones laid end-on and knob to knob, tiling edge to edge along a gallery. Collapsed: a course given
    way, the bones spilled down into a heap at the foot, a dark gap left in the stack."""
    bx0, bx1, by0, by1 = face_box(cell)
    if cell.name.startswith('face_end'):
        ossuary_wall_foot(img, cell, by1)
        return
    for y in range(by0, by1 + 1):
        for x in range(T):
            put(img, cell, x, y, NICHE_VOID[1] if y == by0 else NICHE_VOID[0])

    def skulls(y, off):
        for sx in range(off, T, 4):
            for dx, dy, c in ((0, 0, BONE[0]), (1, 0, BONE[0]), (2, 0, BONE[1]),
                              (0, 1, BONE[2]), (1, 1, BONE[1]), (2, 1, BONE[2]),
                              (0, 2, BONE[1]), (1, 2, BONE[2]), (2, 2, BONE[1])):
                put(img, cell, (sx + dx) % T, y + dy, c)

    def bones(y, off):
        for bx in range(off, T, 8):
            for i in range(7):
                x = (bx + i) % T
                if i in (0, 6):
                    put(img, cell, x, y, BONE[0])
                    put(img, cell, x, y + 1, BONE[1])
                else:
                    put(img, cell, x, y, BONE[1] if i % 3 else BONE[0])
                    put(img, cell, x, y + 1, NICHE_VOID[1] if ihash('gap', bx, i) % 3 else BONE[2])

    bones(by0 + 1, 0)
    skulls(by0 + 3, 1)
    bones(by0 + 6, 4)
    if by0 + 8 <= by1 - 2:
        skulls(by0 + 8, 3)
    if not collapsed:
        return
    cx = 6 + ihash('fall', seed) % 4
    for y in range(by0 + 1, by1 + 1):
        half = 1 + max(0, y - by0 - 1) // 2
        for x in range(cx - half, cx + half + 1):
            if ihash('edge', seed, x, y) % 4 or abs(x - cx) < half:
                put(img, cell, x, y, NICHE_VOID[0])
    for y in range(by1 - 2, by1 + 1):
        w = 2 + (y - (by1 - 2)) * 2
        for x in range(cx - w, cx + w + 1):
            h = ihash('heap', seed, x, y) % 5
            if h < 3:
                put(img, cell, x, y, BONE[h % 2] if h else BONE[2])
    for dx, dy, c in ((0, 0, BONE[0]), (1, 0, BONE[0]), (0, 1, BONE[2]), (1, 1, BONE[1]), (2, 1, BONE[2]), (2, 0, BONE[1])):
        put(img, cell, cx - 1 + dx, by1 - 3 + dy, c)


def bare_bulb(img, cell, seed, out):
    """A basement work light: a grey conduit down from the ceiling to a junction box, a porcelain socket and
    a bulb in its wire guard cage, lit with a warm glow on the wall round it. Out: the glass broken off to a
    jagged dark stub, the filament bare, the cage bent, no light."""
    bx0, bx1, by0, by1 = face_box(cell)
    cx = 7
    cy = by0 + 6
    if not out:
        for y in range(cy - 5, cy + 6):
            for x in range(cx - 6, cx + 8):
                r = ((x - cx - 0.5) ** 2 + (y - cy) ** 2) ** 0.5
                if r < 5.5:
                    glow_tint(img, cell, x, y, BULB_GLOW, 0.4 * (1 - r / 5.5))
    for y in range(by0, cy - 3):
        put(img, cell, cx, y, PIPE[1])
        put(img, cell, cx + 1, y, PIPE[0])
        face_darken(img, cell, cx + 2, y, 0.8)
    rect(img, cell, cx - 1, cy - 3, cx + 2, cy - 2, PIPE[0])
    rect(img, cell, cx - 1, cy - 3, cx + 2, cy - 3, PIPE[1])
    put(img, cell, cx, cy - 1, LINEN[0])
    put(img, cell, cx + 1, cy - 1, LINEN[1])
    if out:
        for x, y, c in ((cx, cy, BULB[2]), (cx + 1, cy, BULB[3]), (cx, cy + 1, BULB[3]), (cx - 1, cy, BULB[3])):
            put(img, cell, x, y, c)
        put(img, cell, cx + 1, cy + 1, CHARCOAL)
        put(img, cell, cx + 1, cy - 1 + 3, GLASS_GLINT)
        for y in range(cy - 4, cy - 1):
            face_darken(img, cell, cx - 1, y, 0.86)
    else:
        for x, y, c in ((cx, cy, BULB[0]), (cx + 1, cy, BULB[0]), (cx, cy + 1, BULB[0]), (cx + 1, cy + 1, BULB[1]),
                        (cx - 1, cy, BULB[1]), (cx + 2, cy, BULB[1]), (cx, cy + 2, BULB[1]), (cx + 1, cy + 2, BULB[1])):
            put(img, cell, x, y, c)
    bend = 1 if out else 0
    for y in range(cy - 1, cy + 4):
        put(img, cell, cx - 2, y, CAGE_STEEL[2])
        put(img, cell, cx + 3 + (bend if y > cy + 1 else 0), y, CAGE_STEEL[0])
    for x in range(cx - 1, cx + 3):
        put(img, cell, x, cy + 3, CAGE_STEEL[2] if x % 2 else CAGE_STEEL[0])
    put(img, cell, cx + 2, cy + 1, CAGE_STEEL[1])
    put(img, cell, cx - 1, cy + 1, CAGE_STEEL[1])
    for x in range(cx - 1, cx + 4):
        face_darken(img, cell, x, cy + 4, 0.84)


HAY_BEAM = [(150, 116, 78), (104, 78, 52), (58, 44, 30)]  # hay-hook beam: lit top, body, its shadowed end grain
HAY_DOOR = [(128, 96, 62), (104, 78, 50), (152, 120, 82), (54, 40, 28)]  # board, its grain, batten / brace, seam
HAY_SKY = [(176, 198, 214), (198, 212, 220), (218, 222, 214)]  # high sky, lower sky, the hazy horizon
HAY_FIELD = [(70, 86, 60), (168, 150, 86), (120, 132, 72), (142, 126, 70)]  # far tree line, stubble, green field, furrow


def hay_door(img, cell, seed, opened):
    """The barn hayloft's gable hay door: a hay-hook beam jutting over it with an iron pulley block, and two
    vertical-board leaves in a dark plank casing, each Z-braced (two battens and a diagonal brace), hung on
    iron strap hinges, an iron latch where they meet. Open: the leaves swung back flat against the wall at
    either side, the opening full of daylight — pale sky, a hazy horizon, a tree line and distant fields —
    and the hay rope hanging down through it off the pulley, its hook at the end."""
    bx0, bx1, by0, by1 = face_box(cell)
    y = by0
    rect(img, cell, 3, y, 12, y, HAY_BEAM[0])
    rect(img, cell, 3, y + 1, 12, y + 1, HAY_BEAM[1])
    put(img, cell, 12, y, HAY_BEAM[2])
    put(img, cell, 12, y + 1, HAY_BEAM[2])
    for x in range(3, 13):
        face_darken(img, cell, x, y + 2, 0.72)
    rect(img, cell, 7, y + 1, 8, y + 2, IRON[0])  # the pulley block
    put(img, cell, 7, y + 1, IRON[1])
    rect(img, cell, 2, y + 2, 13, y + 2, HAY_DOOR[3])  # the casing head
    rect(img, cell, 2, y + 2, 2, by1, HAY_DOOR[3])
    rect(img, cell, 13, y + 2, 13, by1, HAY_DOOR[3])
    rect(img, cell, 7, y + 2, 8, y + 2, IRON[0])
    if opened:
        for yy in range(y + 3, by1 + 1):
            for x in range(3, 13):
                d = yy - (y + 3)
                if d <= 1:
                    c = HAY_SKY[d]
                elif d == 2:
                    c = HAY_SKY[2]
                elif d == 3:
                    c = HAY_FIELD[0] if ihash('trees', seed, x) % 3 else HAY_SKY[2]
                elif d == 4:
                    c = HAY_FIELD[2] if x < 8 else HAY_FIELD[1]
                else:
                    c = HAY_FIELD[1] if (x + d) % 4 else HAY_FIELD[3]
                put(img, cell, x, yy, c)
        for x0 in (0, 14):  # the leaves swung back against the wall
            rect(img, cell, x0, y + 3, x0 + 1, by1, HAY_DOOR[0])
            rect(img, cell, x0 + (1 if x0 == 0 else 0), y + 3, x0 + (1 if x0 == 0 else 0), by1, HAY_DOOR[1])
            for yy in (y + 4, by1 - 1):
                rect(img, cell, x0, yy, x0 + 1, yy, HAY_DOOR[2])
        for yy in range(y + 3, by1 - 1):  # the hay rope off the pulley
            put(img, cell, 8, yy, ROPE[0] if yy % 2 else ROPE[1])
        put(img, cell, 8, by1 - 1, IRON[1])
        put(img, cell, 9, by1 - 1, IRON[0])
        put(img, cell, 9, by1 - 2, IRON[0])
        return
    for yy in range(y + 3, by1 + 1):
        for x in range(3, 13):
            c = HAY_DOOR[3] if x == 7 else HAY_DOOR[1] if x % 3 == 0 else HAY_DOOR[0]
            put(img, cell, x, yy, c)
    top, bot = y + 4, by1 - 1
    for yy in (top, bot):
        rect(img, cell, 3, yy, 6, yy, HAY_DOOR[2])
        rect(img, cell, 8, yy, 12, yy, HAY_DOOR[2])
    for x in range(3, 7):  # the Z braces, rising from the hinge side's foot to the meeting edge
        yy = bot - 1 - (x - 3) * (bot - top - 2) // 3
        put(img, cell, x, yy, HAY_DOOR[2])
        put(img, cell, 15 - x, yy, HAY_DOOR[2])
        put(img, cell, x, yy + 1, HAY_DOOR[3])
        put(img, cell, 15 - x, yy + 1, HAY_DOOR[3])
    for yy in (top, bot):  # strap hinges
        rect(img, cell, 3, yy, 4, yy, IRON[0])
        rect(img, cell, 11, yy, 12, yy, IRON[0])
        put(img, cell, 3, yy, IRON[1])
        put(img, cell, 12, yy, IRON[1])
    for yy in (top, bot):
        for x in range(3, 13):
            if x not in (7, 8):
                face_darken(img, cell, x, yy + 1, 0.82)  # the batten's shadow
    put(img, cell, 6, top + 1, IRON[0])  # the latch across the meeting edge
    put(img, cell, 9, top + 1, IRON[0])


OBS_FLOOR = [(62, 64, 64), (52, 54, 56)]  # the factory floor far below, its darker oil-stained patches
OBS_MACHINE = [(132, 146, 124), (96, 110, 92), (34, 36, 38)]  # a machine top: lit edge, top, its shadow on the floor
OBS_BELT = [(38, 38, 40), (96, 96, 94), (138, 104, 64)]  # the conveyor belt, a roller, a carton riding it
OBS_HAZARD = [(184, 158, 62), (36, 36, 36)]  # the desaturated hazard stripe round a machine bay
OBS_GLASS = (64, 74, 82)  # the wired glass's grey-blue cast
OBS_CRACK = (176, 182, 186)


def observation_window(img, cell, seed, broken):
    """The raised control room's interior observation window: a steel head rail and lit sill the full cell
    wide, a mullion on each cell edge and one mid-cell, two panes of wired glass looking DOWN onto the factory
    floor — dim machine tops casting short shadows, a conveyor belt running across under them, a hazard stripe
    on the floor — dark and desaturated through the glass, a wire grid and a glint over it. A run of them
    reads as one long control-room window (it tiles edge to edge like `window_clerestory`). Broken: one pane
    knocked out (the floor seen clear, shards in the frame), the other star-cracked."""
    bx0, bx1, by0, by1 = face_box(cell)
    y0, y1 = by0, by0 + 7
    rect(img, cell, 0, y0, T - 1, y0, CLERESTORY_STEEL[0])
    rect(img, cell, 0, y1, T - 1, y1, CLERESTORY_STEEL[2])
    rect(img, cell, 0, y1 + 1, T - 1, y1 + 1, CLERESTORY_STEEL[1])
    for x in (0, 8):
        rect(img, cell, x, y0, x, y1 - 1, CLERESTORY_STEEL[0])
    for x in (7, 15):
        rect(img, cell, x, y0 + 1, x, y1 - 1, CLERESTORY_STEEL[1])
    out = ihash('pane', seed) % 2 if broken else None
    m = ihash('machines', seed) % 2
    machines = [((2, 5), (1, 2)), ((10, 12), (1, 2))] if m else [((1, 3), (1, 2)), ((10, 14), (1, 1))]
    for p, (a, b) in enumerate(((1, 6), (9, 14))):
        for y in range(y0 + 1, y1):
            d = y - y0
            for x in range(a, b + 1):
                c = OBS_FLOOR[1] if ihash('stain', seed, x // 2, d) % 5 == 0 else OBS_FLOOR[0]
                for (mx0, mx1), (my0, my1) in machines:
                    if mx0 <= x <= mx1 and my0 <= d <= my1:
                        c = OBS_MACHINE[0] if d == my0 else OBS_MACHINE[1]
                    elif mx0 + 1 <= x <= mx1 + 1 and d == my1 + 1:
                        c = OBS_MACHINE[2]
                if d == 4:
                    c = OBS_BELT[2] if x - a == 2 + 2 * p else OBS_BELT[1] if x % 3 == 0 else OBS_BELT[0]
                elif d == 5:
                    c = OBS_MACHINE[2]
                elif d == 6:
                    c = OBS_HAZARD[0] if (x + d) % 4 < 2 else OBS_HAZARD[1]
                if p == out:
                    edge = (x in (a, b) or y in (y0 + 1, y1 - 1)) and ihash('shard', seed, x, y) % 3 == 0
                    if edge:
                        c = shade(OBS_GLASS, 1.5)
                else:
                    g = sum(c) / 3
                    c = tuple(int(round((v * 0.65 + g * 0.35) * 0.78 + w * 0.22)) for v, w in zip(c, OBS_GLASS))
                    if x % 3 == 1 and d % 3 == 1:
                        c = shade(c, 1.1)  # the wire grid
                    elif (x - a) + d == 3 + p:
                        c = shade(c, 1.45)  # the glint
                put(img, cell, x, y, c)
        if broken and p != out:
            cx, cy = (a + b) // 2 + ihash('hit', seed) % 2, y0 + 3
            put(img, cell, cx, cy, OBS_CRACK)
            for dx, dy, n in ((1, -1, 3), (-1, -1, 2), (-1, 1, 3), (1, 1, 2), (2, 0, 2), (-2, 0, 1)):
                for r in range(1, n + 1):
                    x, y = cx + (dx * r + (1 if abs(dx) == 2 else 0)) // (2 if abs(dx) == 2 else 1), cy + dy * r
                    if a <= x <= b and y0 < y < y1:
                        put(img, cell, x, y, shade(OBS_CRACK, 0.8 if r > 1 else 1.0))
    for x in range(T):
        if y1 + 2 <= by1:
            face_darken(img, cell, x, y1 + 2, 0.86)


BELFRY_WOOD = [(150, 132, 106), (114, 98, 78), (70, 60, 50)]  # weathered louver slat: lit top, body, its shadow
BELFRY_LIGHT = (214, 216, 206)  # a sliver of daylight between slats
BELFRY_SKY = [(150, 156, 162), (170, 176, 180)]  # open grey sky, its paler lower band


def belfry_louver(img, cell, seed, broken):
    """The church belfry's sound opening: a round-arched head of dressed-stone voussoirs over its keystone,
    stone jambs and a stone sill, the opening filled with angled wooden louver slats — each a lit top edge
    over its shadowed underside, a thin sliver of daylight between. Broken: the slats snapped off to jagged
    stubs at the jambs, one hanging askew, the open grey sky behind."""
    bx0, bx1, by0, by1 = face_box(cell)
    y = by0
    stone = {}
    for yy in range(y, by1 + 1):
        lo, hi = (5, 10) if yy == y else (4, 11) if yy == y + 1 else (3, 12)
        for x in range(lo, hi + 1):
            stone[(x, yy)] = SG_STONE[1]
    opening = set()
    for yy in range(y + 2, by1):
        lo, hi = (6, 9) if yy == y + 2 else (5, 10)
        for x in range(lo, hi + 1):
            opening.add((x, yy))
    for (x, yy) in list(stone):
        if (x, yy) in opening:
            continue
        if (x - 1, yy) not in stone or (x, yy - 1) not in stone:
            stone[(x, yy)] = SG_STONE[0]
        if (x, yy) in ((5, y + 1), (10, y + 1), (4, y + 2), (11, y + 2)) or \
                (yy in (y + 5, y + 8) and x in (3, 4, 11, 12)):
            stone[(x, yy)] = SG_STONE[2]  # voussoir and coursing joints
    for x in (7, 8):
        stone[(x, y)] = shade(SG_STONE[0], 1.06)  # the keystone
        stone[(x, y + 1)] = SG_STONE[0]
    for x in range(3, 13):
        stone[(x, by1)] = SG_STONE[0]  # the sill
    for (x, yy), c in stone.items():
        if (x, yy) not in opening:
            put(img, cell, x, yy, c)
    for (x, yy) in opening:
        r = (yy - (y + 2)) % 3
        if broken:
            c = BELFRY_SKY[1] if yy >= by1 - 2 else BELFRY_SKY[0]
            stub = ihash('stub', seed, yy, x < 8) % 3
            if r in (0, 1) and (x - 5 <= stub - 1 or 10 - x <= stub - 1):
                c = BELFRY_WOOD[0] if r == 0 else BELFRY_WOOD[2]
        else:
            c = BELFRY_WOOD[0] if r == 0 else BELFRY_WOOD[2] if r == 1 else BELFRY_LIGHT
            if x in (5, 10) or (x, yy - 1) not in opening:
                c = shade(c, 0.72)  # the jamb's and the arch's shadow on the slat ends
        put(img, cell, x, yy, c)
    if broken:
        k = ihash('hang', seed) % 2
        for i in range(4):  # a snapped slat hanging askew off one jamb
            x = 6 + i if k == 0 else 9 - i
            put(img, cell, x, y + 5 + i // 2, BELFRY_WOOD[1])
            put(img, cell, x, y + 6 + i // 2, BELFRY_WOOD[2])


PIT_CORD = [(196, 104, 40), (146, 72, 30)]  # orange cord, its shadow
PIT_LAMP = [(30, 28, 28), (150, 152, 150), (252, 222, 140), (255, 246, 206)]  # black handle, wire cage, warm bulb, hot core
PIT_GLOW = (255, 196, 110)


def pit_lamp(img, cell, seed):
    """A caged trouble light hung off a wall hook in the service pit: the hook, a coil of orange cord looped
    over it, the black handle and the wire cage round a lit bulb, and its warm glow pooled on the wall."""
    bx0, bx1, by0, by1 = face_box(cell)
    y = by0
    cx, cy = 8, by1 - 3
    for yy in range(by0, by1 + 1):
        for x in range(T):
            r = ((x - cx) ** 2 + (yy - cy) ** 2) ** 0.5
            if r < 7:
                glow_tint(img, cell, x, yy, PIT_GLOW, 0.55 * (1 - r / 7) ** 1.2)
    put(img, cell, 8, y, IRON[1])  # the hook
    put(img, cell, 8, y + 1, IRON[0])
    put(img, cell, 9, y + 1, IRON[0])
    for lo, hi, top, drop in ((5, 11, y + 1, 2), (4, 12, y + 1, 3)):  # two loops of cord hung over the hook
        for x in range(lo, hi + 1):
            put(img, cell, x, top, PIT_CORD[0] if x <= 8 else PIT_CORD[1])
        for yy in range(top, top + drop + 1):
            put(img, cell, lo, yy, PIT_CORD[0])
            put(img, cell, hi, yy, PIT_CORD[1])
    rect(img, cell, 7, y + 2, 8, y + 4, PIT_LAMP[0])  # the handle
    rect(img, cell, 6, y + 5, 9, by1, PIT_LAMP[2])
    rect(img, cell, 6, y + 5, 9, y + 5, PIT_LAMP[0])  # the reflector rim
    for yy in range(y + 6, by1 + 1):
        put(img, cell, 6, yy, PIT_LAMP[1])
        put(img, cell, 9, yy, PIT_LAMP[1])
    rect(img, cell, 7, y + 6, 8, by1 - 2, PIT_LAMP[3])
    rect(img, cell, 6, by1, 9, by1, IRON[0])  # the cage's foot


PIT_STRIP = [(40, 40, 44), (78, 80, 84)]  # magnetic strip, its lit top
PIT_STEEL = [(176, 180, 184), (124, 128, 134), (70, 72, 78)]  # chrome lit, chrome body, the socket bore


def pit_tool_tray(img, cell, seed):
    """A magnetic tool strip screwed to the service pit's wall: combination wrenches stuck to it in a size
    run, box-end down, and a row of chrome sockets on a socket rail beside them, each tool's shadow on the
    wall."""
    bx0, bx1, by0, by1 = face_box(cell)
    y = by0 + 1
    rect(img, cell, 1, y, 14, y, PIT_STRIP[1])
    rect(img, cell, 1, y + 1, 14, y + 1, PIT_STRIP[0])
    put(img, cell, 1, y, NAIL)
    put(img, cell, 14, y, NAIL)
    for i, length in enumerate((7, 6, 5)):
        x = 2 + i * 3
        top = y + 1
        for yy in range(top + 1, top + length):
            put(img, cell, x, yy, PIT_STEEL[1])
            face_darken(img, cell, x - 1, yy + 1, 0.7)
            face_darken(img, cell, x + 1, yy + 1, 0.6)
        put(img, cell, x - 1, top + 1, PIT_STEEL[0])  # the open end, jaws gripping the strip
        put(img, cell, x + 1, top + 1, PIT_STEEL[1])
        rect(img, cell, x - 1, top + length, x + 1, top + length + 1, PIT_STEEL[0])  # the box end
        put(img, cell, x, top + length, PIT_STEEL[2])
        face_darken(img, cell, x + 2, top + length + 1, 0.76)
    rect(img, cell, 10, y + 2, 14, y + 2, PIT_STRIP[0])  # the socket rail
    for x, h in ((10, 3), (12, 2), (14, 1)):
        for yy in range(y + 3, y + 3 + h):
            put(img, cell, x, yy, PIT_STEEL[1])
            face_darken(img, cell, x + 1, yy, 0.8)
        put(img, cell, x, y + 3, PIT_STEEL[0])
        put(img, cell, x, y + 3 + h, PIT_STEEL[2])
    ox = 6 + ihash('grime', seed) % 5
    face_darken(img, cell, ox, by1 - 1, 0.7)  # a greasy thumbprint
    face_darken(img, cell, ox + 1, by1 - 1, 0.8)


OIL = [(24, 20, 18), (44, 38, 32), (86, 84, 92)]  # black oil, its thinner brown edge, the sheen


def oil_streaks(img, cell, seed):
    """Heavy black oil run down the wall face: a greasy smear seeping out under the cap, thick black runs of
    oil dropping from it to uneven lengths, thinning to brown at their edges, a wet sheen on the heaviest,
    and a grime haze round them."""
    bx0, bx1, by0, by1 = face_box(cell)
    for yy in range(by0, by1 + 1):
        for x in range(T):
            if ihash('haze', seed, x // 2, yy // 2) % 3 == 0:
                face_darken(img, cell, x, yy, 0.82)
    for x in range(1, T - 1):
        face_darken(img, cell, x, by0, 0.5)
        if ihash('smear', seed, x) % 3:
            put(img, cell, x, by0 + 1, OIL[0])
    x = 1 + ihash('first', seed) % 2
    while x < T - 1:
        width = 2 if ihash('w', seed, x) % 3 == 0 else 1
        length = 3 + ihash('len', seed, x) % (by1 - by0 - 2)
        for yy in range(by0 + 1, min(by1, by0 + 1 + length) + 1):
            for dx in range(width):
                put(img, cell, x + dx, yy, OIL[0])
            face_darken(img, cell, x - 1, yy, 0.72)
            face_darken(img, cell, x + width, yy, 0.78)
        put(img, cell, x, min(by1, by0 + 1 + length), OIL[1])
        if width == 2:
            put(img, cell, x, by0 + 2 + length // 3, OIL[2])
        x += 2 + width + ihash('gap', seed, x) % 2


ALARM = [(178, 36, 30), (226, 96, 78), (112, 22, 20), (70, 72, 76), (150, 152, 156)]  # red dome, its highlight, the rim shadow, striker housing, conduit / bolt


def alarm_bell(img, cell, seed):
    """The fire station's alarm bell: a round red gong dome on the wall, lit at its upper left, its rim
    darkening round the lower edge, a bolt in its centre, the black striker housing under it, the conduit
    running up into the ceiling, and its shadow on the wall."""
    bx0, bx1, by0, by1 = face_box(cell)
    cx, cy = 7.5, by0 + 4.5
    rect(img, cell, 7, by0, 8, by0, ALARM[4])  # the conduit
    rect(img, cell, 7, by0 + 1, 8, by0 + 1, ALARM[3])
    pts = [(x, yy) for yy in range(by0, by1 + 1) for x in range(T) if (x - cx) ** 2 + (yy - cy) ** 2 <= 12.5]
    s = set(pts)
    for x, yy in pts:
        face_darken(img, cell, x + 1, yy + 1, 0.7)
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            if (x + dx, yy + dy) not in s:
                put(img, cell, x + dx, yy + dy, PROP_EDGE)
    for x, yy in pts:
        r = ((x - cx) ** 2 + (yy - cy) ** 2) ** 0.5
        c = ALARM[0]
        if r > 2.9 and (x > cx or yy > cy):
            c = ALARM[2]
        elif 1.8 < r < 2.4:
            c = shade(ALARM[0], 0.84)  # the gong's turned ring
        elif (x - cx) + (yy - cy) < -2 and r < 3.2:
            c = ALARM[1]
        put(img, cell, x, yy, c)
    put(img, cell, 7, by0 + 4, ALARM[4])
    put(img, cell, 8, by0 + 5, ALARM[3])
    rect(img, cell, 6, by1 - 1, 9, by1 - 1, ALARM[3])  # the striker housing
    put(img, cell, 7, by1 - 2, ALARM[3])
    put(img, cell, 8, by1 - 2, ALARM[3])


STAIR_OAK = [(162, 114, 68), (128, 88, 50), (94, 62, 36), (62, 40, 24)]  # lit oak, body, shadow, the dark groove
SPINDLE = [(224, 218, 202), (180, 174, 160)]  # white-painted baluster, its shaded side
STAIR_VOID = [(28, 24, 24), (42, 36, 34)]  # the stairwell drop seen through the rail, its dim upper reach
SCONCE = [(236, 228, 196), (198, 188, 152), (156, 126, 66), (250, 236, 180)]  # frosted globe, its shade, brass fitter, glow
CRAYON = [(214, 62, 52), (58, 108, 204), (238, 198, 54), (68, 162, 74), (152, 80, 172)]  # red, blue, yellow, green, purple
KID_PAPER = [(238, 234, 222), (206, 200, 186)]  # drawing paper, its curled / shadowed edge
GIRAFFE = [(222, 176, 72), (150, 96, 46)]  # yellow hide, brown patches
DINO = [(70, 120, 180), (84, 150, 72), (52, 104, 52), (232, 196, 60)]  # sky, green rex, its shadow, the yellow title band
GLOW = [(192, 226, 150), (150, 184, 118)]  # faded glow-in-the-dark plastic, its dimmer edge
CORD = (210, 204, 186)


def stair_trim(img, cell):
    """The stairwell opening framed on a band's cut end beside a stairs-up slot: on the run the oak handrail
    meeting the wall over two white balusters, the newel post's top under it and the casing above; on a tall
    wall's face under it the newel post on down — a turned ring, the plinth block — the balusters standing on
    the stair's oak stringer, a shadow on the wall inward of it all."""
    east = 'east' in cell.name
    cols = sorted([x for x in range(T) if face_span(cell, x)], reverse=east)
    foot = cell.name.startswith('face_end')
    lit, body, sh, dark = STAIR_OAK
    post = sorted(cols[:2])
    bx0, bx1, by0, by1 = face_box(cell)
    if not foot:
        for y in range(by0, by0 + 2):
            put(img, cell, cols[0], y, sh)
            put(img, cell, cols[1], y, body)
        for k in range(7):
            put(img, cell, cols[k], by0 + 2, dark if k == 6 else lit)
            put(img, cell, cols[k], by0 + 3, dark if k == 6 else body)
        for k in range(2, 7):
            face_darken(img, cell, cols[k], by0 + 4, 0.8)
        for y in range(by0 + 4, by1 + 1):
            for x in post:
                put(img, cell, x, y, lit if x == post[0] else body)
            for k in (3, 5):
                put(img, cell, cols[k], y, SPINDLE[0] if y > by0 + 4 else SPINDLE[1])
        for y in range(by0, by1 + 1):
            face_darken(img, cell, cols[7], y, 0.78)
        return
    for y in range(by0, by1 + 1):
        if y <= by0 + 10:
            for x in post:
                put(img, cell, x, y, dark if y == by0 + 5 else (lit if x == post[0] else body))
        if y <= by0 + 9:
            for k in (3, 5):
                put(img, cell, cols[k], y, SPINDLE[0])
        elif y <= by0 + 13:
            for k in range(2, 7):
                put(img, cell, cols[k], y, lit if y == by0 + 10 else (sh if y == by0 + 13 else body))
        if y >= by0 + 11:
            for k in range(3):
                put(img, cell, cols[k], y, lit if y == by0 + 11 else (sh if y == by1 else body))
        face_darken(img, cell, cols[7], y, 0.78)


def banister_rail(img, cell, seed, part):
    """The upstairs landing's railing over the stairwell, standing where the run's wall face would be: the far
    stairwell wall dim above, the oak handrail, white balusters with the dark drop seen between them, the oak
    nosing at the floor. `middle` tiles edge to edge (a run is one long railing), `west` / `east` its ends — a
    capped oak newel post — `single` a short length with both. `broken` a middle with balusters kicked out, one
    snapped stub hanging off the cracked rail."""
    bx0, bx1, by0, by1 = face_box(cell)
    lit, body, sh, dark = STAIR_OAK
    rail = by0 + 2
    for y in range(by0, by1 + 1):
        for x in range(bx0, bx1 + 1):
            if y < rail:
                face_darken(img, cell, x, y, 0.55)
            elif y == rail:
                put(img, cell, x, y, lit)
            elif y == rail + 1:
                put(img, cell, x, y, body)
            elif y == by1:
                put(img, cell, x, y, sh if x % 4 else dark)
            else:
                put(img, cell, x, y, STAIR_VOID[1] if y <= rail + 3 else STAIR_VOID[0])
    gone = set()
    if part == 'broken':
        gone = {5 + ihash('kick', seed) % 2 * 4, 9 + ihash('kick2', seed) % 2 * 4}
    for x in range(bx0, bx1 + 1):
        if x % 4 in (1, 2) and (x - x % 4) not in gone:
            for y in range(rail + 2, by1):
                put(img, cell, x, y, SPINDLE[0] if x % 4 == 1 else SPINDLE[1])
    if part == 'broken':
        stub = min(gone) + 1
        for y in range(rail + 2, rail + 5):
            put(img, cell, stub + (y - rail - 2) // 2, y, SPINDLE[1])
        put(img, cell, max(gone) + 1, rail, dark)  # the crack in the rail
        put(img, cell, max(gone) + 2, rail + 1, dark)
        for x in (max(gone), max(gone) + 2):
            put(img, cell, x, by1 - 1, SPINDLE[1])  # splinters on the nosing
        return
    ends = [p for p in ('west', 'east') if part in (p, 'single')]
    for p in ends:
        xs = (1, 2, 3) if p == 'west' else (T - 4, T - 3, T - 2)
        for y in range(by0, by1 + 1):
            for x in xs:
                put(img, cell, x, y, lit if x == xs[0] else (body if x == xs[1] else sh))
            if y == by0 + 3:
                for x in xs:
                    put(img, cell, x, y, dark)
        for x in range(xs[0] - 1, xs[-1] + 2):
            put(img, cell, x, by0, lit)  # the post's cap
        face_darken(img, cell, xs[-1] + 1 if p == 'west' else xs[0] - 1, by0 + 1, 0.7)


def stair_rail_wall(img, cell, seed):
    """The stairwell's wall: on the run a frosted-glass wall sconce on its brass fitter, a glow on the wall
    round it; on the face under it the oak handrail on two brass brackets, its ends returned into the wall,
    the paint above it greyed where hands slid along."""
    bx0, bx1, by0, by1 = face_box(cell)
    globe, globe_sh, brass, glow = SCONCE
    lit, body, sh, dark = STAIR_OAK
    if not cell.name.startswith('face_end'):
        cx = 7
        rect(img, cell, cx - 1, by0 + 1, cx + 2, by0 + 1, brass)
        for y in range(by0 + 2, by0 + 6):
            w = 1 if y in (by0 + 2, by0 + 5) else 2
            for x in range(cx - w + 1, cx + w + 1):
                put(img, cell, x, y, globe if x <= cx else globe_sh)
        put(img, cell, cx, by0 + 6, brass)
        for y in range(by0, by0 + 9):
            for x in range(cx - 4, cx + 6):
                if abs(x - cx - 0.5) > 2 or y > by0 + 6:
                    glow_tint(img, cell, x, y, glow, 0.07 if abs(x - cx - 0.5) > 3.5 or y > by0 + 7 else 0.12)
        return
    y = by0 + 4
    for x in range(1, T - 1):
        put(img, cell, x, y, lit)
        put(img, cell, x, y + 1, body)
        face_darken(img, cell, x, y + 2, 0.8)
        if 3 <= x <= 12 and ihash('grime', seed, x) % 3:
            face_darken(img, cell, x, y - 1 - ihash('g2', seed, x) % 2, 0.92)
    for x in (1, T - 2):
        put(img, cell, x, y + 2, sh)
    for x in (4, 11):
        put(img, cell, x, y + 2, brass)
        put(img, cell, x, y + 3, brass)


def stairwell_photo_row(img, cell, seed):
    """Family photos hung going up the stairs: small frames stepping up the run toward the east, a
    school portrait among them; on a tall wall's face under it two bigger frames carry the climb on down."""
    bx0, bx1, by0, by1 = face_box(cell)
    if not cell.name.startswith('face_end'):
        boxes = ((1, by0 + 5, 4, by0 + 8), (6, by0 + 3, 9, by0 + 6), (11, by0 + 1, 14, by0 + 4))
    else:
        boxes = ((1, by0 + 7, 5, by0 + 11), (8, by0 + 2, 13, by0 + 7))
    for k, (x0, y0, x1, y1) in enumerate(boxes):
        frame(img, cell, x0, y0, x1, y1)
        if ihash('portrait', seed, k) % 3 == 0:
            rect(img, cell, x0 + 1, y0 + 1, x1 - 1, y1 - 1, (110, 132, 164))  # the school portrait's blue backdrop
            put(img, cell, (x0 + x1 + 1) // 2, y0 + 2, PHOTO[0])
    put(img, cell, boxes[0][0] + 1, boxes[0][1] + 1, PHOTO_GLINT)


def kid_drawings(img, cell, seed):
    """Crayon drawings taped up on the kid's wall: a house under a big yellow sun on green scribble grass,
    and a stick-figure family holding hands, one taped crooked, the tape gone yellow."""
    bx0, bx1, by0, by1 = face_box(cell)
    red, blue, yellow, green, purple = CRAYON
    swap = ihash('order', seed) % 2
    a, b = ((2, by0 + 1), (9, by0 + 2)) if not swap else ((9, by0 + 1), (2, by0 + 2))
    x0, y0 = a
    rect(img, cell, x0, y0, x0 + 5, y0 + 6, KID_PAPER[0])
    rect(img, cell, x0, y0 + 6, x0 + 5, y0 + 6, KID_PAPER[1])
    for x, y in ((x0 + 4, y0 + 1), (x0 + 5, y0 + 1), (x0 + 4, y0 + 2)):
        put(img, cell, x, y, yellow)
    rect(img, cell, x0 + 1, y0 + 3, x0 + 3, y0 + 4, red)
    put(img, cell, x0 + 2, y0 + 2, red)
    put(img, cell, x0 + 2, y0 + 4, blue)  # the door
    for x in range(x0, x0 + 6):
        put(img, cell, x, y0 + 5, green)
    x0, y0 = b
    for y in range(y0, y0 + 7):
        for x in range(x0, x0 + 6):
            put(img, cell, x + (1 if y >= y0 + 4 else 0), y, KID_PAPER[1] if y == y0 + 6 else KID_PAPER[0])
    for k, (fx, h, c) in enumerate(((x0 + 1, 3, blue), (x0 + 3, 3, red), (x0 + 5, 2, purple))):
        put(img, cell, fx + (fx >= x0 + 4), y0 + 1 + (3 - h), c)  # the heads
        for y in range(y0 + 2 + (3 - h), y0 + 5):
            put(img, cell, fx + (y >= y0 + 4), y, c)
    for x in range(x0 + 1, x0 + 5):
        put(img, cell, x + (x >= x0 + 4), y0 + 3, yellow)  # the held hands
    for x, y in ((a[0], a[1]), (a[0] + 5, a[1]), (b[0], b[1]), (b[0] + 5, b[1])):
        put(img, cell, x, y, TAPE)


def growth_chart(img, cell, seed):
    """The kids' growth chart: a paper giraffe ruler taped up the wall — the inch ticks down its edge, the long
    yellow neck patched brown — and beside it pencil lines on the paint with initials, the last one high."""
    bx0, bx1, by0, by1 = face_box(cell)
    hide, patch = GIRAFFE
    x0, x1 = 4, 8
    rect(img, cell, x0, by0, x1, by1, KID_PAPER[0])
    for y in range(by0, by1 + 1):
        put(img, cell, x0, y, INK if y % 2 == 0 else KID_PAPER[1])
        put(img, cell, x1, y, KID_PAPER[1])
    for y in range(by0 + 1, by1 - 1):
        for x in (x0 + 2, x0 + 3):
            put(img, cell, x, y, patch if ihash('spot', seed, x, y // 2) % 3 == 0 else hide)
    put(img, cell, x0 + 1, by0 + 1, hide)  # the head
    put(img, cell, x0 + 1, by0, patch)  # an ossicone
    for k, y in enumerate((by1 - 2, by1 - 4, by0 + 5, by0 + 3)):
        if k == 3 and ihash('last', seed) % 2:
            continue
        for x in range(x1 + 1, x1 + 4):
            put(img, cell, x, y, SWITCH_SLOT)
        put(img, cell, x1 + 4 + k % 2, y - 1, CRAYON[k % 2])  # an initial
    put(img, cell, x0, by0, TAPE)
    put(img, cell, x1, by0, TAPE)


def kid_poster(img, cell, seed, torn):
    """A kid's dinosaur poster: a green tyrannosaur roaring against a blue sky over a yellow title band, thumb-
    tacked at the corners. Torn: the lower corner ripped off at a slant, a pale torn edge of paper backing along
    the rip, the tack left in the wall."""
    bx0, bx1, by0, by1 = face_box(cell)
    sky, rex, rex_sh, band = DINO
    x0, x1, y0, y1 = 3, 12, by0 + 1, min(by0 + 9, by1 - 1)

    def cut(y):
        return x1 - (y - y0 - 3) * 2 + ihash('rip', seed, y) % 2 if torn and y >= y0 + 3 else x1 + 1

    def paint(x, y, c):
        if x < cut(y):
            put(img, cell, x, y, c)
        elif x == cut(y):
            put(img, cell, x, y, KID_PAPER[1])
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            paint(x, y, band if y <= y0 + 1 else sky)
    for x in range(x0 + 1, x1, 2):
        paint(x, y0 + ihash('title', seed, x) % 2, CRAYON[0])
    rex_rows = ('....###', '...####', '..###..', '.#####.', '######.', '#.###..', '..#.#..')
    for dy, row in enumerate(rex_rows):
        for dx, c in enumerate(row):
            if c == '#':
                paint(x0 + 2 + dx, y0 + 2 + dy, rex_sh if dy >= 5 else rex)
    paint(x0 + 7, y0 + 2, (240, 240, 230))  # the eye
    for x in (x0, x1):
        put(img, cell, x, y0, PINS[0])
    put(img, cell, x0, y1, PINS[1])
    put(img, cell, x1, y1, PINS[1] if not torn else NAIL)


def attic_hatch_cord(img, cell, seed):
    """The attic hatch in the ceiling over the landing, its painted frame showing just under the cap, the dark
    attic beyond the gap where it hangs open a crack, and the pull cord hanging down the wall to a wooden
    handle, swung a little off true."""
    bx0, bx1, by0, by1 = face_box(cell)
    lit, body, sh, dark = STAIR_OAK
    for x in range(3, 13):
        put(img, cell, x, by0, STAIR_VOID[0] if 4 <= x <= 11 else KID_PAPER[1])
        put(img, cell, x, by0 + 1, KID_PAPER[0])
        face_darken(img, cell, x, by0 + 2, 0.8)
    sway = ihash('sway', seed) % 2
    cx = 8
    for y in range(by0 + 2, by0 + 7):
        put(img, cell, cx + (sway if y >= by0 + 5 else 0), y, CORD)
    hx = cx + sway
    rect(img, cell, hx - 1, by0 + 7, hx + 1, by0 + 7, lit)
    rect(img, cell, hx - 1, by0 + 8, hx + 1, by0 + 8, body)
    put(img, cell, hx, by0 + 9, sh)
    face_darken(img, cell, hx + 2, by0 + 8, 0.82)


def glow_stars(img, cell, seed):
    """Glow-in-the-dark stars stuck up the kid's wall, faded to a pale green, and a crescent moon, one star
    peeled off — only its sticky-tack mark left."""
    bx0, bx1, by0, by1 = face_box(cell)
    hi, lo = GLOW
    spots = [(2 + ihash('sx', seed, k) % 3 + 4 * k, by0 + 1 + ihash('sy', seed, k) % 7) for k in range(3)]
    for k, (x, y) in enumerate(spots):
        if k == ihash('gone', seed) % 3:
            face_darken(img, cell, x, y, 0.88)
            continue
        put(img, cell, x, y, hi)
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            put(img, cell, x + dx, y + dy, lo)
    for x, y in ((6, by0 + 8), (11, by0 + 6), (3, by0 + 7)):
        put(img, cell, x, y, lo)
    mx, my = 12, by0 + 1
    for x, y in ((mx, my), (mx - 1, my + 1), (mx - 1, my + 2), (mx, my + 3), (mx + 1, my + 3)):
        put(img, cell, x, y, hi)


SLUDGE_PIPE = [(72, 80, 66), (108, 118, 98), (44, 50, 42)]  # grimy olive-steel sludge main: body, lit top, shadowed belly
SLUDGE = [(112, 214, 70), (196, 255, 140), (62, 128, 42), (44, 82, 34)]  # glowing sludge, its hot core, the dim edge, dried crust
TREFOIL = [(214, 178, 48), (172, 140, 38), (118, 36, 104), (30, 28, 28)]  # sign yellow, its edge, the magenta trefoil, the black header
ANNUNCIATOR = [(232, 62, 42), (242, 168, 44), (78, 210, 104), (226, 222, 210)]  # lit red, amber, green, white lamp
LAMP_DARK = [(52, 50, 48), (74, 72, 68)]  # a dead lamp window, its cracked glint


def sludge_glow(img, cell, cx, cy, r, a):
    """The sludge's green light on the wall round (cx, cy), fading out over radius r."""
    for y in range(T):
        for x in range(T):
            d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
            if d < r:
                glow_tint(img, cell, x, y, SLUDGE[0], a * (1 - d / r))


def sludge_seg(img, cell, x, ty, sight=False):
    """One column of the sludge main face-on (as `pipe_seg`); a sight-glass column shows the glowing sludge inside."""
    if sight:
        put(img, cell, x, ty - 1, SLUDGE_PIPE[2])
        put(img, cell, x, ty, SLUDGE[2])
        put(img, cell, x, ty + 1, SLUDGE[1] if x % 2 else SLUDGE[0])
        put(img, cell, x, ty + 2, SLUDGE[0])
        put(img, cell, x, ty + 3, SLUDGE_PIPE[2])
        face_darken(img, cell, x, ty + 4, 0.76)
        return
    put(img, cell, x, ty, SLUDGE_PIPE[1])
    put(img, cell, x, ty + 1, SLUDGE_PIPE[0])
    put(img, cell, x, ty + 2, SLUDGE_PIPE[2])
    face_darken(img, cell, x, ty + 3, 0.76)


def sludge_drop(img, cell, x, y0, y1, side, flange):
    """A run end's elbow down the wall at columns x..x+2 (as `pipe_drop`), a glowing seep at its flange."""
    for y in range(y0, y1):
        put(img, cell, x, y, SLUDGE_PIPE[1])
        put(img, cell, x + 1, y, SLUDGE_PIPE[0])
        put(img, cell, x + 2, y, SLUDGE_PIPE[2])
        face_darken(img, cell, x + 3, y, 0.78)
    if side:
        near, far = (x + 2, x) if side > 0 else (x, x + 2)
        put(img, cell, far, y0, SLUDGE_PIPE[1])
        put(img, cell, near, y0, SLUDGE_PIPE[1])
    if flange is not None:
        for xx in range(x - 1, x + 4):
            put(img, cell, xx, flange, SLUDGE_PIPE[2] if xx in (x - 1, x + 3) else SLUDGE_PIPE[1])
        put(img, cell, x + 1, flange + 1, SLUDGE[0])
        glow_tint(img, cell, x + 2, flange + 1, SLUDGE[2], 0.6)


def pipe_run_sludge(img, cell, seed, part):
    """The `pipe_run` family's sludge main: a grimy olive-steel pipe along the face top on strap hangers, a
    sight glass mid-cell showing the radioactive sludge glowing inside, its green light on the wall; `west` /
    `east` / `single` elbow down into the floor (a seep glowing at the flange); `valve` a middle with a red
    gate-valve hand wheel; `leaking` a middle weeping glowing sludge at a corroded joint — green drips down the
    wall to a glowing puddle stain. On a tall wall's `face_end` (`decor.continueDown`) only an end's drop."""
    bx0, bx1, by0, by1 = face_box(cell)
    if cell.name.startswith('face_end'):
        for x in {'west': (2,), 'east': (T - 5,), 'single': (2, T - 5)}[part]:
            sludge_drop(img, cell, x, by0, T, 0, T - 3)
        return
    ty = by0 + 1
    xs = {'middle': range(0, T), 'valve': range(0, T), 'leaking': range(0, T), 'west': range(4, T),
          'east': range(0, T - 4), 'single': range(4, T - 4)}[part]
    sight = range(6, 10) if part in ('middle', 'single') else ()
    if sight:
        sludge_glow(img, cell, 7.5, ty + 1, 6, 0.32)
    for x in xs:
        sludge_seg(img, cell, x, ty, sight=x in sight)
    for hx in ((3, 12) if part in ('middle', 'leaking') else (11,) if part == 'west' else (4,) if part == 'east' else ()):
        put(img, cell, hx, ty + 3, NAIL)
        put(img, cell, hx, ty + 4, NAIL)
    for x in (5, 10) if sight else ():
        put(img, cell, x, ty - 1, SLUDGE_PIPE[2])  # the sight glass's bolted collars
        put(img, cell, x, ty + 3, SLUDGE_PIPE[2])
    if part in ('west', 'single'):
        sludge_drop(img, cell, 2, ty, T, 1, T - 3)
    if part in ('east', 'single'):
        sludge_drop(img, cell, T - 5, ty, T, -1, T - 3)
    if part == 'valve':
        cx, cy = 8, ty + 1
        for x in range(cx - 1, cx + 2):
            put(img, cell, x, cy - 3, SLUDGE_PIPE[2])
        for dx in range(-3, 4):
            for dy in range(-3, 4):
                r = dx * dx + dy * dy
                if 6 <= r <= 10:
                    put(img, cell, cx + dx, cy + dy, WHEEL[1] if dy < 0 and dx <= 0 else WHEEL[2] if dy > 0 and dx >= 0 else WHEEL[0])
                    face_darken(img, cell, cx + dx + 1, cy + dy + 1, 0.8)
        for dx, dy in ((0, -1), (0, 1), (-1, 0), (1, 0), (-2, 0), (2, 0), (0, -2), (0, 2)):
            put(img, cell, cx + dx, cy + dy, WHEEL[0])
        put(img, cell, cx, cy, WHEEL[3])
    if part == 'leaking':
        for x in range(5, 11):
            for y in range(ty - 1, ty + 4):
                if ihash('rust', seed, x, y) % 3:
                    rust_run(img, cell, x, y, 1, 0.9)
        put(img, cell, 7, ty + 1, SLUDGE[0])
        put(img, cell, 8, ty + 2, SLUDGE[1])
        sludge_glow(img, cell, 7.5, T - 1, 5, 0.4)
        for dx in (7, 9):
            for y in range(ty + 3, T - 1 - (dx == 9) * (2 + ihash('drip', seed) % 3)):
                put(img, cell, dx, y, SLUDGE[0] if (y + dx) % 3 else SLUDGE[1])
                face_darken(img, cell, dx + 1, y, 0.86)
        for x in range(4, 12):
            put(img, cell, x, T - 1, SLUDGE[2] if abs(x - 8) > 2 else SLUDGE[0])
        put(img, cell, 8, T - 1, SLUDGE[1])


RAD_TREFOIL = ('###...###', '####.####', '.###.###.', '..#...#..', '....#....', '.........', '...###...', '..#####..')  # two upper blades, the hub, the lower blade


def radiation_sign(img, cell, seed, faded):
    """A CAUTION RADIATION AREA sign bolted to the wall: a black header strip (its lettering broken yellow
    dashes), the magenta trefoil on safety yellow, a bolt at each top corner. Faded: bleached pale by years
    of glow, the trefoil washed to a ghost, a lower corner torn away."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1 = 3, 13
    y0, y1 = by0, by1
    yellow, edge, trefoil, black = TREFOIL
    if faded:
        wall = tuple(int(v) for v in img[by0 + 4, 7][:3])
        yellow, edge, trefoil, black = (_mix(c, wall, 0.45) for c in (yellow, edge, trefoil, black))
    torn = {(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)
            if (x1 - x if ihash('tear', seed) % 2 else x - x0) + (y1 - y) < 3 + ihash('jag', seed, x) % 2} if faded else set()
    px = {}
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            px[(x, y)] = black if y == y0 else edge if x == x1 or y == y1 else yellow
    for x in range(x0 + 2, x1 - 1, 2):
        if ihash('letter', seed, x) % 4:
            px[(x, y0)] = edge
    for dy, row in enumerate(RAD_TREFOIL):
        for dx, ch in enumerate(row):
            if ch == '#':
                px[(x0 + 1 + dx, y0 + 1 + dy)] = trefoil
    for (x, y), c in px.items():
        if (x, y) not in torn:
            put(img, cell, x, y, c)
    for (x, y) in torn:
        if any((x + ddx, y + ddy) in px and (x + ddx, y + ddy) not in torn for ddx, ddy in ((1, 0), (-1, 0), (0, -1))):
            face_darken(img, cell, x, y, 0.8)
    put(img, cell, x0, y0, NAIL)
    put(img, cell, x1, y0, NAIL)
    for y in range(y0 + 1, y1 + 1):
        if (x1, y) not in torn:
            face_darken(img, cell, x1 + 1, y, 0.8)


def sludge_seep(img, cell, seed):
    """Radioactive sludge seeping through a seam under the cap: a dried green-black crust line along the face
    top, glowing streaks and beaded drips running down from it, a faint green light on the wall. Columns 0-1
    and 14-15 are left alone so a seeping piece still joins its neighbours."""
    bx0, bx1, by0, by1 = face_box(cell)
    sludge_glow(img, cell, 7.5, by0 + 2, 7, 0.22)
    for x in range(2, T - 2):
        put(img, cell, x, by0, SLUDGE[3] if ihash('crust', seed, x) % 3 else SLUDGE[2])
        if ihash('seep', seed, x) % 3:
            continue
        length = 3 + ihash('len', seed, x) % (by1 - by0 - 2)
        for y in range(by0 + 1, min(by0 + 1 + length, by1 + 1)):
            put(img, cell, x, y, SLUDGE[1] if y == by0 + length else SLUDGE[0] if (y + x) % 4 else SLUDGE[2])
        face_darken(img, cell, x + 1, by0 + 1, 0.85)


def control_annunciator(img, cell, seed, dead):
    """The control room's annunciator panel: a grey steel box of lamp windows in two rows, each over a tiny
    label strip — a few lit (red alarms, an amber, one green), the rest dark; a red ACK button under them.
    Dead: every window dark, two lenses cracked through, the button gone, a cut cable hanging from its foot."""
    rect(img, cell, 2, 7, 13, 14, PANEL[0])
    rect(img, cell, 2, 7, 13, 7, PANEL[1])
    rect(img, cell, 13, 8, 13, 14, PANEL[2])
    rect(img, cell, 2, 14, 12, 14, PANEL[2])
    lit = [ihash('lamp', seed, k) % 7 for k in range(8)]
    for k in range(8):
        x, y = 3 + (k % 4) * 3, 8 + (k // 4) * 3
        on = not dead and lit[k] < 4
        c = ANNUNCIATOR[[0, 0, 1, 2][lit[k]]] if on else LAMP_DARK[0]
        rect(img, cell, x, y, x + 1, y + 1, c)
        if on:
            put(img, cell, x, y, _mix(c, (255, 255, 255), 0.4))
        elif dead and k in (1 + seed % 3, 5 + seed % 3):
            put(img, cell, x + (k % 2), y, LAMP_DARK[1])
            put(img, cell, x + 1 - (k % 2), y + 1, LAMP_DARK[1])
        put(img, cell, x, y + 2, PANEL[1])
    if dead:
        put(img, cell, 7, 14, PANEL[3])
        for y in range(15, T):
            put(img, cell, 9, y, CABLE[2])
        put(img, cell, 10, 15, CABLE[3])
    else:
        put(img, cell, 7, 14, WHEEL[0])
        put(img, cell, 8, 14, WHEEL[2])
    for y in range(8, 15):
        face_darken(img, cell, 14, y, 0.78)
    for x in range(3, 15):
        face_darken(img, cell, x, 15, 0.8)


def sludge_level_gauge(img, cell, seed, cracked):
    """A sludge-tank level gauge: a vertical glass tube in a steel frame between two brass valve blocks, the
    sludge glowing green up to its level, graduation ticks down the frame, a red MAX tick near the top, the
    tank tap pipe off the bottom block. Cracked: the tube starred through, the level dropped, sludge dribbling
    from the crack to a glowing smear at the foot."""
    tx = 7
    top, bot = 7, 14
    level = top + (6 if cracked else 2 + ihash('level', seed) % 2)
    sludge_glow(img, cell, tx + 0.5, (level + bot) / 2, 5, 0.25 if cracked else 0.35)
    for y in range(top, bot + 1):
        put(img, cell, tx - 1, y, SLUDGE_PIPE[1])
        put(img, cell, tx + 2, y, SLUDGE_PIPE[2])
        for x in (tx, tx + 1):
            put(img, cell, x, y, (SLUDGE[1] if y == level else SLUDGE[0] if (x + y) % 3 else SLUDGE[2]) if y >= level else LAMP_DARK[1])
        if (y - top) % 2 == 0:
            put(img, cell, tx - 2, y, INK)
    put(img, cell, tx - 2, top + 1, WHEEL[0])
    put(img, cell, tx - 3, top + 1, WHEEL[0])
    for y in (top - 1, bot + 1):
        for x in range(tx - 1, tx + 3):
            put(img, cell, x, y, BRASS[0] if y == top - 1 else BRASS[1])
    for x in range(tx + 3, T):
        put(img, cell, x, bot + 1, SLUDGE_PIPE[0])  # the tap off the tank
        put(img, cell, x, bot, SLUDGE_PIPE[1])
    for y in range(top, bot + 1):
        face_darken(img, cell, tx + 3, y, 0.8)
    if cracked:
        for x, y in ((tx, level + 1), (tx + 1, level + 2), (tx, level + 3), (tx + 1, level)):
            put(img, cell, x, y, SLUDGE[1])
        put(img, cell, tx + 1, level - 1, LAMP_DARK[0])
        for y in range(level + 1, T):
            put(img, cell, tx + 3, y, SLUDGE[0] if y % 3 else SLUDGE[2])
        put(img, cell, tx + 4, T - 1, SLUDGE[2])


def catwalk_ladder(img, cell, seed):
    """A fixed steel ladder up the wall to the catwalk above (decor only — it leads nowhere you can go): two
    stringers and rungs, a safety-cage hoop round its head; a chain padlocked across it, a yellow NO ACCESS
    tag on the chain. On a tall wall's `face_end` (`decor.continueDown`) the stringers carry on to floor
    brackets at the foot."""
    bx0, bx1, by0, by1 = face_box(cell)
    low = cell.name.startswith('face_end')
    for y in range(by0, by1 + 1):
        for x in (4, 11):
            put(img, cell, x, y, SLUDGE_PIPE[1])
            face_darken(img, cell, x + 1, y, 0.78)
        if (y + (0 if low else 10)) % 3 == 1:
            for x in range(5, 11):
                put(img, cell, x, y, SLUDGE_PIPE[0])
                face_darken(img, cell, x, y + 1, 0.82)
    if low:
        for x in (3, 4, 5, 10, 11, 12):
            put(img, cell, x, by1, SLUDGE_PIPE[2])
        return
    for x in range(2, 14):
        put(img, cell, x, by0, SLUDGE_PIPE[2])  # the cage hoop
    for y in range(by0, by0 + 4):
        put(img, cell, 2, y, SLUDGE_PIPE[2])
        put(img, cell, 13, y, SLUDGE_PIPE[2])
    for x in range(4, 12):
        put(img, cell, x, by0 + 4 + (1 if 6 <= x <= 9 else 0), IRON[0] if x % 2 else IRON[1])  # the sagging chain
    put(img, cell, 8, by0 + 6, PADLOCK[0])
    put(img, cell, 8, by0 + 7, PADLOCK[1])
    rect(img, cell, 6, by0 + 6, 7, by0 + 7, HAZARD[0])
    put(img, cell, 6, by0 + 7, HAZARD[2])


def radiation_monitor(img, cell, seed):
    """An area radiation monitor: a beige steel box with a red alarm beacon lit on top, an analog dial whose
    needle is pinned in the red, a green-to-red bar of LEDs lit all the way, a probe cable off its foot."""
    rect(img, cell, 4, 8, 11, 14, CHROME[1])
    rect(img, cell, 4, 8, 11, 8, CHROME[0])
    rect(img, cell, 11, 9, 11, 14, CHROME[2])
    rect(img, cell, 7, 6, 8, 7, BLAST_LAMP[1])
    put(img, cell, 7, 6, BLAST_LAMP[2])
    for x in range(3, 13):
        glow_tint(img, cell, x, 6, BLAST_LAMP[1], 0.25)
    rect(img, cell, 5, 9, 10, 11, GAUGE[0])
    for x in (8, 9, 10):
        put(img, cell, x, 9, WHEEL[0])
    put(img, cell, 6, 11, GAUGE[1])
    put(img, cell, 7, 10, GAUGE[1])
    put(img, cell, 9, 9, GAUGE[2])
    for k, x in enumerate(range(5, 11)):
        put(img, cell, x, 13, ANNUNCIATOR[2] if k < 3 else ANNUNCIATOR[1] if k < 5 else ANNUNCIATOR[0])
    for y in range(14, T):
        put(img, cell, 5, y, CABLE[0])
    for y in range(9, 15):
        face_darken(img, cell, 12, y, 0.78)
    for x in range(5, 13):
        face_darken(img, cell, x, 15, 0.8)


ZD_PAPER = [(214, 206, 180), (198, 190, 162), (226, 220, 198)]  # design-sheet cream, its faint grid, the header lettering
ZD_HEAD = [(46, 50, 42), (40, 38, 36)]  # olive-black header band, the black frame
ZD_SKIN = [(126, 146, 104), (92, 110, 76), (46, 52, 42)]  # dead grey-green flesh, its shadow, the outline
ZD_BRAIN = [(204, 128, 134), (156, 84, 96), (34, 30, 32)]  # exposed brain, its folds, the black stitches
ZD_TENTACLE = [(132, 82, 124), (174, 120, 160)]  # octopus-arm purple, its lit suckers
ZD_FLESH = [(204, 156, 128), (176, 124, 100)]  # stage-one living skin, its shade
ZD_FIGURE = (
    '....DmMMmD....',
    '...DMSMMSMD...',
    '...DGGGGGGD...',
    '...DRRGGRRD...',
    '...DGGDDGGD...',
    '....DGBBGD....',
    '..DDGGGGGGDDT.',
    '.DGGBgBBgBGGTt',
    'DGgDBgBBgBDDtT',
    'DGDGGGRRGGGD.T',
    'DG.DGGbRGGD.Tt',
    'KK.DGGgGGGD.T.',
    '...DGgDDgGD..t',
    '...DDD..DDD...',
)
ZD_BRAIN_SHAPE = (
    '...MMmMM...',
    '.MmMMMMmMM.',
    'MMMmSSmMMMm',
    'MmMMMMMMmMM',
    '.MMmMMMmMM.',
    '...mMMMm...',
)
ZD_LETTERS = {'P': ('###', '#.#', '###', '#..', '#..'), 'R': ('##.', '#.#', '##.', '#.#', '#.#'),
              'O': ('###', '#.#', '#.#', '#.#', '###'), 'J': ('..#', '..#', '..#', '#.#', '###'),
              'E': ('###', '#..', '##.', '#..', '###'), 'C': ('###', '#..', '#..', '#..', '###'),
              'T': ('###', '.#.', '.#.', '.#.', '.#.'), 'B': ('##.', '#.#', '##.', '#.#', '##.'), **DIGITS}
ZD_HAND = ('#.#.#', '#.#.#', '#####', '#####', '.###.', '..#..')


def zd_colour(ch):
    return {'G': ZD_SKIN[0], 'g': ZD_SKIN[1], 'D': ZD_SKIN[2], 'K': ZD_SKIN[2], 'M': ZD_BRAIN[0], 'm': ZD_BRAIN[1],
            'S': ZD_BRAIN[2], 'R': CORDON[0], 'B': BONE[0], 'b': BLOOD[0], 'T': ZD_TENTACLE[0], 't': ZD_TENTACLE[1]}[ch]


def zd_sprite(px, rows, x0, y0, colour=None):
    for r, row in enumerate(rows):
        for c, ch in enumerate(row):
            if ch != '.':
                px[(x0 + c, y0 + r)] = colour or zd_colour(ch)


def zd_head(px, x0, y0, stage):
    """One 3x4 head of the rot-stage strip: living skin, then grey-green and sored, then the bare skull."""
    skin, eye = {0: (ZD_FLESH[0], ZD_SKIN[2]), 1: (ZD_SKIN[0], CORDON[0]), 2: (BONE[1], ZD_SKIN[2])}[stage]
    for r, row in enumerate(('sss', 'ese', 'sss', '.' + ('e' if stage == 2 else 's') + '.')):
        for c, ch in enumerate(row):
            if ch != '.':
                px[(x0 + c, y0 + r)] = eye if ch == 'e' else skin
    if stage == 1:
        px[(x0 + 2, y0 + 2)] = BLOOD[0]


def zd_tentacle(px, x, y0, y1, seed):
    for Y in range(y0, y1 + 1):
        dx = int(round(1.2 * math.sin((Y - y0) * 0.9 + seed)))
        px[(x + dx, Y)] = ZD_TENTACLE[1] if (Y + seed) % 3 == 0 else ZD_TENTACLE[0]
    px[(x + int(round(1.2 * math.sin((y1 - y0) * 0.9 + seed))) + 1, y1)] = ZD_TENTACLE[0]


def zombie_design_px(torn):
    """The whole 3x2 design sheet as {(X, Y): colour}, X 0-47 across the three cells, Y the stacked rows (the
    run 0-15, the face_end under it 16-31). None marks a torn-away patch (the unfaded wall shows)."""
    px = {}
    for Y in range(7, 30):
        for X in range(1, 47):
            if Y in (7, 29) or X in (1, 46):
                c = ZD_HEAD[1]
            elif Y <= 14:
                c = ZD_HEAD[0]
            else:
                c = ZD_PAPER[1] if (X % 6 == 0 or Y % 6 == 3) else ZD_PAPER[0]
            px[(X, Y)] = c
    for k, ch in enumerate('PROJECT'):
        zd_sprite(px, ZD_LETTERS[ch], 4 + 4 * k, 9, ZD_PAPER[2])
    for X in range(34, 45):
        for Y in range(8, 15):
            px[(X, Y)] = CORDON[0]
    zd_sprite(px, SKULL, 37, 9, ZD_PAPER[2])
    px[(3, 8)] = PINS[0]
    px[(44, 8)] = PINS[2]
    zd_sprite(px, ZD_FIGURE, 17, 15)
    # west: a callout to the stitched skull, the rot stages, a callout to the claws
    for X in range(3, 13):
        px[(X, 16)] = INK
        if X < 10:
            px[(X, 18)] = INK
    for X in range(13, 20):
        px[(X, 17)] = CORDON[0]
    for k in range(3):
        zd_head(px, 3 + 5 * k, 20, k)
    for X in (7, 12):
        px[(X, 21)] = px[(X - 1, 21)] = INK
        px[(X - 1, 20)] = px[(X - 1, 22)] = shade(INK, 1.4)
    for X in range(3, 12):
        px[(X, 25)] = INK
        if X < 9:
            px[(X, 27)] = INK
    for X in range(12, 17):
        px[(X, 26)] = CORDON[0]
    # east: the brain with its octopus arms, the callout from the figure's tentacle arm
    zd_sprite(px, ZD_BRAIN_SHAPE, 34, 16)
    for k, X in enumerate((35, 38, 41, 44)):
        zd_tentacle(px, X - (X == 44), 22, 26 - k % 2, k * 1.7)
    for X in range(31, 34):
        px[(X, 23)] = CORDON[0]
    for X in range(35, 45):
        px[(X, 28)] = INK
    for X in range(36, 41):
        px[(X, 27)] = INK
    if torn:
        for (X, Y) in list(px):
            if (X - 1) + (29 - Y) < 9 or (46 - X) + (Y - 7) < 9:
                px[(X, Y)] = None  # corners ripped away to the unfaded wall
        for Y in range(15, 29):  # slashed across the figure
            X = 16 + (Y - 15) * 15 // 13
            if px.get((X, Y)) is not None:
                px[(X, Y)] = CHARCOAL
                if px.get((X + 1, Y)) is not None:
                    px[(X + 1, Y)] = shade(ZD_PAPER[0], 1.1)
        for r, row in enumerate(ZD_HAND):  # a bloody handprint dragged down the sheet
            for c, ch in enumerate(row):
                if ch == '#':
                    px[(25 + c, 18 + r)] = BLOOD[(c + r) % 2]
        for X, n in ((26, 5), (28, 3), (8, 6), (10, 4)):
            for Y in range(24 if X > 20 else 17, (24 if X > 20 else 17) + n):
                if px.get((X, Y)) is not None:
                    px[(X, Y)] = BLOOD[1]
        for X, Y in ((33, 17), (36, 24), (40, 19), (42, 26), (31, 21), (38, 21)):
            px[(X, Y)] = BLOOD[ihash('spat', X, Y) % 2]
    return px


def zd_draw(img, cell, px, gx, hi):
    """Draw the cell's slice (columns gx..gx+15) of a stacked pixel map; None lightens (an unfaded patch)."""
    off = stacked(cell)
    for (X, Y), c in px.items():
        x, y = X - gx, Y - off
        if 0 <= x < T and 0 <= y < T:
            if c is None:
                face_darken(img, cell, x, y, 1.08)
            else:
                put(img, cell, x, y, c)
    for X in range(gx, gx + T):
        if px.get((X, hi)) is not None and px.get((X - 1, hi)) is not None:
            face_darken(img, cell, X - gx + 1, hi + 1 - off, 0.76)
    for Y in range(8, hi + 2):
        if px.get((gx + T - 2, Y)) is not None and (gx + T - 1, Y) not in px:
            face_darken(img, cell, T - 1, Y - off, 0.76)


def zombie_design(img, cell, part, seed, torn):
    """One third of the meeting room's pinned PROJECT design sheet, two cells tall (`decor.continueDown`): under an
    olive-black PROJECT header with a red skull stamp, west the callouts — a leader to the stitched skull, the
    rot-stage strip (living face, grey-green and sored, bare skull), a leader to the claws; middle the anatomical
    zombie figure, grey-green and gaunt, ribs showing, the brain stitched open on top, red eyes, one arm grown into
    an octopus tentacle; east the brain on its own with four tentacles hanging off it. THE "something is off" beat.
    Torn: two corners ripped away, slashed twice through the figure, a bloody handprint dragged down it, spatter."""
    gx = {'west': 0, 'middle': 16, 'east': 32}[part]
    zd_draw(img, cell, zombie_design_px(torn), gx, 29)


def brain_diagram(img, cell, seed, torn):
    """A cyanotype specimen sheet two cells tall (`decor.continueDown`): white linework header and ruling on blueprint
    blue, the brain stitched across its middle, its octopus arms trailing down to a red-ringed sucker, notes at the
    foot. Torn: slashed corner to corner, the lower corner ripped off, spattered with blood."""
    px = {}
    for Y in range(7, 30):
        for X in range(1, 15):
            if Y in (7, 29) or X in (1, 14):
                px[(X, Y)] = ZD_HEAD[1]
            else:
                px[(X, Y)] = BLUEPRINT[2] if Y % 5 == 0 and X % 2 else BLUEPRINT[0]
    for X in range(3, 13):
        if X % 4 != 2:
            px[(X, 9)] = BLUEPRINT[1]
    zd_sprite(px, ZD_BRAIN_SHAPE, 2, 11)
    for k, X in enumerate((3, 6, 9, 12)):
        zd_tentacle(px, X, 17, 25 - k % 2 * 2, k * 1.3)
    for X, Y in ((10, 24), (12, 24), (11, 23), (11, 25)):
        px[(X, Y)] = CORDON[0]
    for X in range(3, 12):
        px[(X, 27)] = BLUEPRINT[1] if X % 3 else BLUEPRINT[0]
    px[(7, 8)] = PINS[ihash('bpin', seed) % 3]
    if torn:
        for (X, Y) in list(px):
            if (14 - X) + (29 - Y) < 8:
                px[(X, Y)] = None
        for Y in range(8, 29):
            X = 2 + (Y - 8) * 11 // 20
            if px.get((X, Y)) is not None:
                px[(X, Y)] = CHARCOAL
        for X, Y in ((5, 13), (8, 18), (4, 21), (9, 15), (6, 24), (10, 12)):
            px[(X, Y)] = BLOOD[(X + Y) % 2]
            if Y < 24:
                px[(X, Y + 1)] = BLOOD[1]
    zd_draw(img, cell, px, 0, 29)


def rot_stages(img, cell, seed, torn):
    """A decomposition-stage chart, 1-high: under a red header, three heads left to right with arrows between —
    living skin, grey-green with sores, the bare skull — taped up. Torn: ripped off right of the first stage to the
    unfaded wall, a bloody smear across what is left."""
    px = {}
    for Y in range(7, 15):
        for X in range(1, 15):
            px[(X, Y)] = PAPER_EDGE if Y == 14 or X == 14 else ZD_PAPER[0]
    for X in range(1, 14):
        px[(X, 7)] = px[(X, 8)] = CORDON[0]
    for X in range(3, 12, 2):
        px[(X, 8)] = ZD_PAPER[2]
    for k in range(3):
        zd_head(px, 2 + 4 * k, 9, k)
    for X in (5, 9):
        px[(X, 11)] = INK
        px[(X, 10)] = px[(X, 12)] = shade(INK, 1.4)
    for X in range(2, 13):
        if X % 4:
            px[(X, 13)] = INK
    px[(1, 7)] = px[(14, 7)] = TAPE
    if torn:
        for (X, Y) in list(px):
            if X >= 6 + (Y + ihash('rip', Y)) % 2:
                px[(X, Y)] = None
        for X in range(1, 6):
            px[(X, 10 + X % 2)] = BLOOD[X % 2]
    for (X, Y), c in px.items():
        if c is None:
            face_darken(img, cell, X, Y, 1.08)
        else:
            put(img, cell, X, Y, c)
    for X in range(2, 16):
        if px.get((X - 1, 14)) is not None:
            face_darken(img, cell, X, 15, 0.8)


def whiteboard_formulas(img, cell, seed):
    """The lab's whiteboard: an aluminium frame round a blue marker hexagon molecule with its side chains, black
    formulas beside it, one term ringed in red and arrowed, the marker tray with two markers."""
    board, frame, blue, red, black, green = MARKER
    rect(img, cell, 1, 6, 14, 13, frame)
    rect(img, cell, 2, 7, 13, 12, board)
    for x, y in ((4, 7), (5, 7), (3, 8), (6, 8), (3, 9), (6, 9), (3, 10), (6, 10), (4, 11), (5, 11),
                 (2, 8), (7, 8), (7, 11), (8, 12)):
        put(img, cell, x, y, blue)
    put(img, cell, 4, 9, blue)
    for y, n in ((8, 4), (10, 3), (12, 2)):
        rect(img, cell, 9, y, 9 + n - ihash('term', seed, y) % 2, y, black)
    for x, y in ((11, 9), (12, 9), (10, 10), (13, 10), (11, 11), (12, 11)):
        put(img, cell, x, y, red)
    rect(img, cell, 1, 14, 14, 14, frame)
    rect(img, cell, 4, 14, 5, 14, blue)
    rect(img, cell, 9, 14, 10, 14, red)
    for x in range(1, 16):
        face_darken(img, cell, x, 15, 0.82)


def research_chart(img, cell, seed):
    """A taped-up research chart on graph paper: black axes, grey bars of the controls, the red infection curve
    climbing off the top of the sheet, a header line."""
    paper, grid = NOTICE
    rect(img, cell, 2, 6, 13, 14, paper)
    for y in range(7, 14):
        for x in range(3, 13):
            if x % 3 == 0 or y % 3 == 0:
                put(img, cell, x, y, shade(paper, 0.94))
    rect(img, cell, 4, 7, 9, 7, INK)
    rect(img, cell, 3, 8, 3, 13, CHARCOAL)
    rect(img, cell, 3, 13, 12, 13, CHARCOAL)
    for x, h in ((5, 2), (8, 2), (11, 3)):
        rect(img, cell, x, 13 - h, x, 12, MARKER[1])
    for x, y in ((4, 12), (5, 12), (6, 12), (7, 11), (8, 11), (9, 10), (10, 9), (11, 8), (11, 7), (12, 6)):
        put(img, cell, x, y, CORDON[0])
    put(img, cell, 2, 6, TAPE)
    put(img, cell, 13, 6, TAPE)
    rect(img, cell, 2, 14, 13, 14, grid)
    for x in range(3, 15):
        face_darken(img, cell, x, 15, 0.82)


CR_SIGN = [(226, 224, 216), (40, 60, 120), (176, 40, 34), (36, 34, 34)]  # white plate, navy header, red band, black lettering
HALON = [(150, 152, 150), (186, 188, 186), (96, 98, 100), (196, 46, 38), (230, 160, 52), (76, 168, 90)]  # enamel, lit edge, seam, red, amber, green


def computer_room_sign(img, cell, seed):
    """The raised-floor room's door sign: a white enamel plate, COMPUTER ROOM in a navy header, AUTHORIZED
    PERSONNEL lines, and the red HALON 1301 PROTECTED band at its foot."""
    plate, navy, red, black = CR_SIGN
    rect(img, cell, 2, 7, 13, 14, plate)
    rect(img, cell, 2, 7, 13, 8, navy)
    for x in range(3, 13):
        if x % 4 != 2:
            put(img, cell, x, 8, plate)
    for y, n in ((10, 9), (11, 6)):
        for x in range(4, 4 + n):
            if x % 3 != 2:
                put(img, cell, x, y, black)
    rect(img, cell, 2, 13, 13, 14, red)
    for x in range(4, 12, 2):
        put(img, cell, x, 13, plate)
    for x in range(3, 15):
        face_darken(img, cell, x, 15, 0.8)
    for y in range(8, 15):
        face_darken(img, cell, 14, y, 0.8)


def halon_panel(img, cell, seed):
    """The computer room's fire-suppression panel: a grey enamel box under a red HALON strip, its status lamps
    (green power lit, amber and red dark), the big red ABORT button in a hazard-striped collar, a key switch, and the
    red manual-release pull station beside it with its white T-handle."""
    enamel, lit, seam, red, amber, green = HALON
    rect(img, cell, 2, 6, 10, 14, enamel)
    rect(img, cell, 2, 6, 10, 6, lit)
    rect(img, cell, 10, 6, 10, 14, seam)
    rect(img, cell, 3, 7, 9, 7, red)
    for x in (4, 6, 8):
        put(img, cell, x, 7, CR_SIGN[0])
    put(img, cell, 4, 9, green)
    put(img, cell, 6, 9, shade(amber, 0.55))
    put(img, cell, 8, 9, shade(red, 0.55))
    for y in range(11, 14):
        for x in range(3, 7):
            put(img, cell, x, y, HAZARD[0] if (x + y) % 2 else HAZARD[2])
    rect(img, cell, 4, 11, 5, 12, red)
    put(img, cell, 4, 11, shade(red, 1.3))
    put(img, cell, 8, 12, CR_SIGN[3])
    put(img, cell, 8, 11, seam)
    rect(img, cell, 12, 8, 14, 13, red)
    rect(img, cell, 12, 9, 14, 9, CR_SIGN[0])
    put(img, cell, 13, 10, CR_SIGN[0])
    put(img, cell, 14, 13, shade(red, 0.7))
    for x in range(3, 12):
        face_darken(img, cell, x, 15, 0.8)
    for y in range(9, 15):
        face_darken(img, cell, 15, y, 0.82)


def wing_sign(img, cell, seed):
    """The corridor's wayfinding plate on a mass wall's face: a navy enamel sign, a big white B2 (the bunker's
    second level), a white arrow along the corridor and the RESEARCH WING line under it."""
    plate, navy = CR_SIGN[0], CR_SIGN[1]
    rect(img, cell, 2, 7, 13, 14, navy)
    rect(img, cell, 2, 7, 13, 7, shade(navy, 1.3))
    for k, ch in enumerate('B2'):
        for r, row in enumerate(ZD_LETTERS[ch]):
            for c, v in enumerate(row):
                if v == '#':
                    put(img, cell, 3 + 4 * k + c, 8 + r, plate)
    east = ihash('arrow', seed) % 2
    for x, y in ((0, 0), (1, 0), (2, 0), (1, -1), (1, 1), (0, -2), (0, 2)):
        put(img, cell, 11 + x if east else 13 - x, 10 + y, plate)
    for x in range(3, 13):
        if x % 4 != 2:
            put(img, cell, x, 13, shade(plate, 0.85))
    for x in range(3, 15):
        face_darken(img, cell, x, 15, 0.8)


# Level 3 experiment labs (slots firstgid+853..877): clinical gone wrong.
TANK_FLUID = [(56, 112, 84), (96, 166, 120), (170, 226, 190), (30, 58, 46)]  # specimen-tank fluid, its lit stripe, a bubble / glint, the shadowed edge
SPECIMEN = [(18, 30, 26), (126, 150, 132)]  # the floating figure, its lit edge
CELL_DARK = [(18, 24, 26), (30, 38, 40), (40, 70, 60)]  # the containment cell beyond the glass, its dim floor, the tank's green cast
TANK_STEEL = [(120, 126, 130), (162, 168, 172), (74, 78, 84)]  # tank cap / base, its lit edge, the shadow
VIEW_FRAME = [(92, 98, 102), (134, 140, 144), (56, 60, 64)]  # the viewing window's steel frame, its lit edge, the shadow
BIOMASS = [(104, 44, 62), (142, 74, 88), (58, 22, 36), (204, 168, 140)]  # flesh, its wet lit side, a vein / the shadow, a pustule glint
BARE_RENDER = [(98, 96, 90), (62, 60, 58), (128, 126, 120)]  # under a fallen tile: bare render, its shadowed rim, the lit lip
LAB_CARD = [(222, 220, 210), (176, 174, 166), (40, 40, 42)]  # specimen card, its edge, the typed ink
STATUS_TAB = [(70, 160, 84), (220, 186, 58), (196, 52, 42)]  # green / yellow / red status tabs
LAB_SCREEN = [(16, 30, 22), (82, 200, 110), (52, 14, 12), (236, 80, 60)]  # green screen, its readout, the alarm's red screen, its readout
DECON_LEAF = [(196, 178, 92), (160, 144, 72), (226, 210, 128), (106, 94, 50)]  # hazmat-yellow door leaf, its streak, the lit edge, the seam
KENNEL_WIRE = [(150, 154, 160), (92, 96, 102), (20, 20, 24), (210, 62, 48), (170, 160, 150)]  # wire, the frame's shadow, the dark inside, the rat's eyes, its fur


def _stacked(cell):
    """The row offset of a cell in its tall-wall stack: a face continuation sits 16 rows under its run."""
    return 16 if cell.name.startswith(('face_fill', 'face_end', 'pier_face_end')) else 0


def containment_window(img, cell, seed, state):
    """The specimen hall's containment viewing window: a heavy steel frame (lit head rail, a mullion on each cell
    edge so a run reads as one long window, a sill with a numbered plate), thick glass onto a dark containment
    cell where a specimen tank glows green — steel cap and base, a lit stripe down the fluid, a slack figure
    floating in it, bubbles rising. Two cells tall on a run (`decor.continueDown`: the lower glass and the
    sill on the face under it); one cell, its own sill, on a corridor's mass face. Cracked: the glass
    star-cracked, the tank half drained, the figure slumped. Breached: the glass blown out to shard teeth,
    the tank behind shattered and empty, spilt fluid, biomass drooling over the sill."""
    mass = cell.name.startswith('mass_')
    off = _stacked(cell)
    gy0, gy1 = (7, 13) if mass else (7, 25)
    sill = gy1 + 1

    def px(x, Y, c):
        put(img, cell, x, Y - off, c)

    for x in range(T):
        px(x, 6, VIEW_FRAME[1])
        px(x, sill, VIEW_FRAME[1])
        px(x, sill + 1, VIEW_FRAME[2])
    for Y in range(7, sill):
        px(0, Y, VIEW_FRAME[1])
        px(15, Y, VIEW_FRAME[2])
    if not mass:
        for x in range(4, 12):
            px(x, sill + 2, HAZARD[0] if x not in (4, 11) else HAZARD[1])
        for x in (6, 7, 9):
            px(x, sill + 2, HAZARD[2])
        for x in range(4, 13):
            px(x, sill + 3, shade(VIEW_FRAME[2], 1.2))

    tx0, tx1 = 4, 11
    cap = (gy0 + 1, gy0 + 1) if mass else (gy0 + 1, gy0 + 2)
    base = (gy1 - 1, gy1) if not mass else (gy1, gy1)
    fy0, fy1 = cap[1] + 1, base[0] - 1
    if state == 'cracked':
        fy0 += (fy1 - fy0 + 1) // 3
    broken = state == 'breached'
    for Y in range(gy0, gy1 + 1):
        for x in range(1, 15):
            c = CELL_DARK[1] if Y >= gy1 - 1 else CELL_DARK[0]
            if not broken:
                t = max(0.0, 1 - abs(x - 7.5) / 7.0) * 0.45
                c = _mix(c, CELL_DARK[2], t)
            px(x, Y, c)
    for x in range(tx0, tx1 + 1):
        for Y in range(cap[0], cap[1] + 1):
            if broken and ihash('capgone', seed, x) % 3 == 0:
                continue
            px(x, Y, TANK_STEEL[1] if Y == cap[0] else TANK_STEEL[0])
        for Y in range(base[0], base[1] + 1):
            px(x, Y, TANK_STEEL[0] if Y == base[0] else TANK_STEEL[2])
    if broken:
        # The tank shattered: jagged glass stumps on the base, the fluid spilt across the cell floor.
        for x in range(tx0, tx1 + 1):
            for Y in range(base[0] - 1 - ihash('stump', seed, x) % 3, base[0]):
                if x in (tx0, tx1) or ihash('stumpin', seed, x) % 3 == 0:
                    px(x, Y, shade(TANK_FLUID[2], 0.7))
        for x in range(1, 15):
            if ihash('spill', seed, x) % 3:
                px(x, gy1, TANK_FLUID[3])
    else:
        surface = fy0
        for Y in range(cap[1] + 1, fy1 + 1):
            for x in range(tx0, tx1 + 1):
                if Y < surface:
                    c = CELL_DARK[0] if x not in (tx0, tx1) else shade(TANK_FLUID[3], 1.2)
                elif x in (tx0, tx1):
                    c = TANK_FLUID[3]
                elif x == tx0 + 1:
                    c = TANK_FLUID[1]
                elif Y == surface:
                    c = shade(TANK_FLUID[1], 1.15)
                else:
                    c = TANK_FLUID[0]
                px(x, Y, c)
        # The specimen, slack in the fluid (slumped lower when the tank half drained).
        h = fy1 - (cap[1] + 1) + 1
        hy = cap[1] + 2 + (h // 3 if state == 'cracked' else 0)
        body = [(7, hy), (8, hy)]
        if h >= 6:
            body += [(7, hy + 1), (8, hy + 1)]
            for Y in range(hy + 2, min(hy + 7, fy1 + 1)):
                body += [(x, Y) for x in (6, 7, 8, 9)]
            for Y in range(hy + 3, min(hy + 6, fy1 + 1)):
                body += [(5, Y + (state == 'cracked')), (10, Y)]
            for Y in range(hy + 7, fy1 + 1):
                body += [(7, Y), (9 if Y > hy + 8 else 8, Y)]
        else:
            body += [(x, Y) for Y in range(hy + 1, fy1 + 1) for x in (6, 7, 8, 9)]
        for x, Y in body:
            if Y <= fy1:
                px(x, Y, SPECIMEN[1] if (x, Y) in ((7, hy), (6, hy + 2)) else SPECIMEN[0])
        for k in range(3 if not mass else 1):
            bx = 9 + ihash('bubx', seed, k) % 2
            by = surface + 1 + ihash('buby', seed, k) % max(1, fy1 - surface)
            if (bx, by) not in body:
                px(bx, by, TANK_FLUID[2])
    if broken:
        for Y in range(gy0, gy1 + 1):
            for x in (1, 14):
                if ihash('tooth', seed, x, Y) % 3 == 0:
                    px(x, Y, OBS_CRACK)
                    px(x + (1 if x == 1 else -1), Y, shade(OBS_CRACK, 0.75))
        for x in range(1, 15):
            if ihash('toothtop', seed, x) % 3 == 0:
                px(x, gy0, OBS_CRACK)
        # Biomass drooling over the sill.
        for x in range(2 + ihash('drool', seed) % 3, 13, 3):
            n = 1 + ihash('droollen', seed, x) % 3
            px(x, sill - 1, BIOMASS[0])
            px(x + 1, sill - 1, BIOMASS[1])
            for Y in range(sill, sill + n + 1):
                px(x, Y, BIOMASS[0] if Y < sill + n else BIOMASS[2])
    else:
        for k in range(3):
            px(2 + k, gy0 + 1 + k, shade(CELL_DARK[1], 1.9))
        px(12, gy1 - 3, shade(CELL_DARK[1], 1.6))
        if state == 'cracked':
            cx, cy = 3 + ihash('hit', seed) % 3 + (6 if ihash('hitside', seed) % 2 else 0), gy0 + 2 + ihash('hity', seed) % 3
            px(cx, cy, OBS_CRACK)
            for dx, dy, n in ((1, -1, 2), (-1, -1, 2), (-1, 1, 4), (1, 1, 3), (1, 0, 3), (-1, 0, 2), (0, 1, 5)):
                for r in range(1, n + 1):
                    x, Y = cx + dx * r, cy + dy * r
                    if 1 <= x <= 14 and gy0 <= Y <= gy1:
                        px(x, Y, shade(OBS_CRACK, 0.95 if r == 1 else 0.75))


def cracked_tile(img, cell, seed):
    """Clinical tile gone wrong: an L of three tiles fallen out of the 4px grid to the bare grey render behind
    (shadowed under the hole's top and west rim, a lit lip at its foot, a chip or two of glaze left), and a
    hairline crack splitting on across the tiles round it."""
    bx0, bx1, by0, by1 = face_box(cell)
    low = _stacked(cell) == 16
    d = (lambda y: y + 10) if low else (lambda y: y - 6)
    tx = 1 + ihash('holex', seed) % 2
    tj = d(by0) // 4 + ihash('holey', seed) % 2
    tiles = [(tx, tj), (tx + 1, tj), (tx + (ihash('foot', seed) % 2), tj + 1)]
    holes = set()
    for a, j in tiles:
        for y in range(by0, by1 + 1):
            if d(y) // 4 == j or (d(y) == 4 * j - 1 and (a, j - 1) in tiles):
                for x in range(4 * a - 1, 4 * a + 3):
                    if bx0 <= x <= bx1:
                        holes.add((x, y))
    for x, y in holes:
        c = BARE_RENDER[0] if ihash('grit', seed, x, y) % 4 else shade(BARE_RENDER[0], 0.9)
        if (x, y - 1) not in holes or (x - 1, y) not in holes:
            c = BARE_RENDER[1]
        elif (x, y + 1) not in holes:
            c = BARE_RENDER[2]
        put(img, cell, x, y, c)
    chip = sorted(holes)[ihash('chip', seed) % len(holes)]
    put(img, cell, chip[0], chip[1], shade(tuple(int(v) for v in img[chip[1], chip[0]][:3]), 1.0))
    x, y = max(holes, key=lambda p: (p[0], -p[1]))
    for step in range(9 + ihash('len', seed) % 5):
        x += 1 if ihash('cx', seed, step) % 3 else 0
        y += 1 if ihash('cy', seed, step) % 2 else 0
        if x > 13 or y > by1:
            break
        if (x, y) not in holes:
            face_darken(img, cell, x, y, CRACK[0])
            if (x, y + 1) not in holes:
                face_darken(img, cell, x, y + 1, CRACK[1] + 0.08)
    for x in range(4 * tx - 1, 4 * tx + 7):
        y = max((p[1] for p in holes if p[0] == x), default=None)
        if y is not None and ihash('dust', seed, x) % 2:
            face_darken(img, cell, x, y + 1, 0.9)


def biomass_creep(img, cell, seed, heavy):
    """Early biomass — the bridge to the tentacle-infected walls: a lumpy colony of wet purple-red flesh
    swelling out from under the cap, thin veins creeping down the tile joints from it with a nodule here and
    there, a bruised halo where it seeps into the tile; on a tall wall's face below (`decor.continueDown`)
    the veins run on down to a second swelling at the wall's foot. Heavy: the colony spread across the
    whole wall top, glistening pustules, more veins (breached labs)."""
    off = _stacked(cell)
    flesh, wet, vein, glint = BIOMASS

    def px(x, Y, c):
        put(img, cell, x, Y - off, c)

    def halo(x, Y, a=0.3):
        glow_tint(img, cell, x, Y - off, vein, a)

    def lump(cx, cy, rx, ry, key):
        for Y in range(int(cy - ry - 2), int(cy + ry + 3)):
            for x in range(int(cx - rx - 2), int(cx + rx + 3)):
                r = ((x - cx) / rx) ** 2 + ((Y - cy) / ry) ** 2
                edge = 0.7 + 0.45 * (ihash(key, x // 2, Y) % 4) / 3
                if r <= edge:
                    top = ((x - cx) / rx) ** 2 + ((Y - 1 - cy) / ry) ** 2 > edge
                    c = wet if top else vein if r > edge * 0.8 else flesh
                    if ihash(key, 'fold', x, Y) % 7 == 0:
                        c = vein
                    px(x, Y, c)
                elif r <= edge + 0.9:
                    halo(x, Y, 0.38 - 0.25 * (r - edge))

    colony = [(8, 7.5, 7, 2.4), (2, 9.5, 2.2, 1.8), (13, 9, 2, 1.6)] if heavy else [(4, 7, 3.5, 1.6), (11.5, 6.6, 1.8, 1.0)]
    for k, (cx, cy, rx, ry) in enumerate(colony):
        lump(cx, cy, rx, ry, f'colony{heavy}{k}')
    veins = (3, 6, 11, 14) if heavy else (3, 7, 11)
    for k, sx in enumerate(veins):
        x = sx
        length = (6 + ihash('hlen', k) % 6) if heavy else (5 + ihash('len', k) % 4 if k != 1 else 20)
        for s in range(length):
            Y = 9 + s
            if ihash('walk', heavy, k, s) % 5 == 0:
                x = max(1, min(14, x + (1 if ihash('dir', heavy, k, s) % 2 else -1)))
            px(x, Y, vein)
            halo(x - 1, Y)
            halo(x + 1, Y)
            if s % 6 == 3:
                px(x + 1, Y, flesh)
                px(x + 1, Y - 1, wet)
        if not heavy and Y > 26:
            lump(x, 29.5, 3.2, 1.4, f'foot{k}')
    if heavy:
        for k in range(6):
            gx, gy = 2 + ihash('pus', k) % 12, 6 + ihash('pusy', k) % 3
            px(gx, gy, glint)
            px(gx + 1, gy + 1, vein)
    else:
        px(3, 6, glint)
        px(13, 29, glint)


def specimen_label(img, cell, seed):
    """The specimen-tank labels: three typed cards clipped to a steel rail — a status tab across each (green
    viable, yellow observe, red terminate), a specimen number and two lines of notes, a strip of barcode at
    the foot — their shadows on the wall under them."""
    bx0, bx1, by0, by1 = face_box(cell)
    ry = by0 + 1
    rect(img, cell, 1, ry, 14, ry, VIEW_FRAME[1])
    for x in (1, 7, 14):
        put(img, cell, x, ry, VIEW_FRAME[2])
    for k, x0 in enumerate((1, 6, 11)):
        x1 = x0 + 3
        y0, y1 = ry + 1, ry + 7
        rect(img, cell, x0, y0, x1, y1, LAB_CARD[0])
        rect(img, cell, x0, y0, x1, y0, STATUS_TAB[ihash('tab', seed, k) % 3])
        rect(img, cell, x1, y0 + 1, x1, y1, LAB_CARD[1])
        put(img, cell, x0 + 1, y0 + 2, LAB_CARD[2])
        put(img, cell, x0 + 2, y0 + 2, LAB_CARD[2])
        for y in (y0 + 4,):
            rect(img, cell, x0, y, x1 - 1 - ihash('note', seed, k) % 2, y, shade(LAB_CARD[2], 2.4))
        for x in range(x0, x1):
            if (x + k) % 2 == 0:
                put(img, cell, x, y1 - 1, LAB_CARD[2])
        put(img, cell, x0 + 1, ry, CHROME[0])
        for x in range(x0 + 1, x1 + 2):
            face_darken(img, cell, x, y1 + 1, 0.8)


def containment_panel(img, cell, seed, alarm):
    """The containment status panel: a grey steel box under a hazard-banded CONTAINMENT strip, a small CRT
    readout (green trace lines and a level bar) beside a column of three lamps, green lit. Alarm: the red
    lamp lit, its glow washing the wall, the screen gone red with a flashing warning block (breached)."""
    if alarm:
        for y in range(6, 16):
            for x in range(1, 15):
                t = max(0.0, 1 - (((x - 10.5) ** 2 + (y - 12) ** 2) ** 0.5) / 6.0)
                if t > 0 and cell.c[y, x] == FACE and not (3 <= x <= 12 and 7 <= y <= 14):
                    img[y, x] = (*_mix(tuple(int(v) for v in img[y, x][:3]), BLAST_LAMP[1], t * 0.5), 255)
    rect(img, cell, 3, 7, 12, 14, PANEL[0])
    rect(img, cell, 3, 7, 12, 7, PANEL[1])
    rect(img, cell, 12, 8, 12, 14, PANEL[2])
    rect(img, cell, 3, 14, 11, 14, PANEL[2])
    for x in range(4, 12):
        put(img, cell, x, 8, HAZARD[2] if (x + 8) % 3 == 0 else HAZARD[0])
    screen, trace = (LAB_SCREEN[2], LAB_SCREEN[3]) if alarm else (LAB_SCREEN[0], LAB_SCREEN[1])
    rect(img, cell, 4, 9, 8, 13, screen)
    if alarm:
        rect(img, cell, 5, 10, 7, 11, trace)
        put(img, cell, 6, 12, trace)
    else:
        for y in (10, 12):
            for x in range(4, 9):
                if ihash('trace', seed, x, y) % 3:
                    put(img, cell, x, y, trace)
        rect(img, cell, 5, 13, 6, 13, shade(trace, 0.7))
    lamps = ((10, 9, GREEN_LAMP), (10, 11, AMBER_LAMP), (10, 13, BLAST_LAMP))
    for k, (x, y, lamp) in enumerate(lamps):
        lit = (k == 2) if alarm else (k == 0)
        put(img, cell, x, y, lamp[1] if lit else lamp[0])
        put(img, cell, x + 1, y, lamp[2] if lit else shade(lamp[0], 0.8))
    for y in range(8, 15):
        face_darken(img, cell, 13, y, 0.78)
    for x in range(4, 14):
        face_darken(img, cell, x, 15, 0.8)


def emergency_light(img, cell, seed):
    """An emergency beacon: a red rotating lamp in a wire cage on a steel wall bracket under the cap, armoured
    conduit up into the ceiling, lit — its red wash fanning down the wall below it."""
    for y in range(6, 16):
        for x in range(T):
            t = max(0.0, 1 - (((x - 7.5) ** 2 + ((y - 9) * 0.8) ** 2) ** 0.5) / 7.5)
            if t > 0 and cell.c[y, x] == FACE and not (5 <= x <= 10 and 6 <= y <= 12):
                img[y, x] = (*_mix(tuple(int(v) for v in img[y, x][:3]), BLAST_LAMP[1], t * 0.42), 255)
    put(img, cell, 7, 6, CABLE[0])
    put(img, cell, 8, 6, CABLE[1])
    rect(img, cell, 5, 7, 10, 7, TANK_STEEL[1])
    for y in range(8, 12):
        for x in range(5, 11):
            core = (x, y) in ((7, 9), (8, 9))
            put(img, cell, x, y, BLAST_LAMP[2] if core else BLAST_LAMP[1] if 6 <= x <= 9 else shade(BLAST_LAMP[1], 0.72))
    for x in (5, 7, 9):
        for y in range(8, 12):
            if (x, y) not in ((7, 9),):
                put(img, cell, x if x != 9 else 10, y, CAGE_STEEL[0])
    rect(img, cell, 5, 12, 10, 12, TANK_STEEL[0])
    rect(img, cell, 5, 13, 10, 13, TANK_STEEL[2])
    for x in range(6, 12):
        face_darken(img, cell, x, 14, 0.82)


def decon_door(img, cell):
    """The decontamination corridor's pressure door on the pier end beside its gap: a hazmat-yellow leaf between
    dark rubber seals, a hazard-striped header with a green cycle lamp and a round wired-glass porthole (the
    face-start cell); a blue DECON band with the shower-drop mark, the lever handle and a chevroned kick plate
    low (the face end)."""
    top = cell.name.startswith('pier_face_start')
    bx0, bx1, by0, by1 = face_box(cell)
    for y in range(by0, by1 + 1):
        put(img, cell, 1, y, SEAL)
        put(img, cell, 14, y, SEAL)
        for x in range(2, 14):
            c = DECON_LEAF[3] if x in (2, 13) else DECON_LEAF[2] if x == 3 else DECON_LEAF[1] if ihash('streak', x) % 5 == 0 else DECON_LEAF[0]
            put(img, cell, x, y, c)
    if top:
        for x in range(2, 14):
            put(img, cell, x, by0, HAZARD[0] if (x + by0) % 4 < 2 else HAZARD[2])
            put(img, cell, x, by0 + 1, HAZARD[0] if (x + by0 + 1) % 4 < 2 else HAZARD[2])
        put(img, cell, 11, by0 + 3, GREEN_LAMP[1])
        put(img, cell, 12, by0 + 3, GREEN_LAMP[2])
        cx, cy = 7.5, by0 + 6
        for y in range(by0 + 3, by0 + 10):
            for x in range(4, 12):
                r = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
                if r <= 1.7:
                    put(img, cell, x, y, GREEN_LAMP[0] if (x + y) % 3 else GLASS_DARK)
                elif r <= 2.7:
                    put(img, cell, x, y, TANK_STEEL[1] if y < cy else TANK_STEEL[2])
        put(img, cell, 7, by0 + 5, GLASS_GLINT)
    else:
        rect(img, cell, 2, by0 + 2, 13, by0 + 4, DECON_SIGN[2])
        for x in range(4, 12):
            if x % 2 == 0:
                put(img, cell, x, by0 + 3, DECON_SIGN[0])
        rect(img, cell, 10, by0 + 6, 12, by0 + 6, TANK_STEEL[1])
        put(img, cell, 10, by0 + 7, TANK_STEEL[2])
        for x in range(2, 14):
            for y in range(by1 - 3, by1 + 1):
                put(img, cell, x, y, HAZARD[0] if (x - y) % 4 < 2 else HAZARD[2])


def kennel_cages(img, cell, seed, open_):
    """The animal pens' wall bank of small wire cages, two by two in a steel frame, a card clipped to each, the
    dark inside behind the wire — in one a lab rat, pale fur and two red eyes at the bars (THE rat). Open:
    every door wrenched open and hanging, the cages empty, one door torn off, the cards gone, blood dragged
    across the frame."""
    wire, frame, dark, eyes, fur = KENNEL_WIRE
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1, y0, y1 = 1, 14, by0, by1 - 1
    rect(img, cell, x0, y0, x1, y1, frame)
    cages = [((x0 + 1, 7), (y0 + 1, y0 + 3)), ((8, x1 - 1), (y0 + 1, y0 + 3)),
             ((x0 + 1, 7), (y0 + 5, y1 - 1)), ((8, x1 - 1), (y0 + 5, y1 - 1))]
    rat = ihash('rat', seed) % 4
    for k, ((cx0, cx1), (cy0, cy1)) in enumerate(cages):
        rect(img, cell, cx0, cy0, cx1, cy1, dark)
        if not open_ and k == rat:
            rect(img, cell, cx0 + 1, cy1 - 1, cx0 + 4, cy1, fur)
            put(img, cell, cx0 + 4, cy1 - 1, eyes)
            put(img, cell, cx0 + 3, cy1 - 1, shade(fur, 0.8))
            put(img, cell, cx0, cy1, shade(fur, 0.7))
        if open_:
            if k != 1:
                for y in range(cy0, cy1 + 2):
                    put(img, cell, cx1 + (y - cy0) // 2 - 1, y, wire)
            continue
        for x in range(cx0, cx1 + 1, 2):
            for y in range(cy0, cy1 + 1):
                if not (k == rat and (x, y) == (cx0 + 4, cy1 - 1)):
                    put(img, cell, x, y, wire)
        rect(img, cell, cx0, cy0 - 1, cx0 + 1, cy0 - 1, LAB_CARD[0])
    for x in range(x0, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.76)
    if open_:
        for k in range(5):
            put(img, cell, 3 + k * 2 + ihash('drag', seed, k) % 2, y0 + 4, BLOOD[k % 2])
        put(img, cell, 6, y1, BLOOD[0])
        put(img, cell, 6, y1 + 1, BLOOD[1])


BULKHEAD = [(88, 92, 84), (132, 136, 124), (58, 62, 56), (160, 164, 150), (34, 36, 34)]  # jamb plate, its lit edge, shadow, rivet / hinge, the seal
CONDUIT = [(78, 82, 78), (122, 126, 118), (46, 48, 46)]  # steel conduit, its lit top, the strap / shadow
STRIP_LAMP = {'lit': [(255, 236, 176), (255, 252, 230), (242, 212, 132)],  # lens, its hot core, the glow
              'red': [BLAST_LAMP[1], BLAST_LAMP[2], (220, 48, 36)]}
WING_PLATE = [(84, 94, 58), (62, 70, 42), (222, 220, 204), (34, 36, 30)]  # olive plate, its edge, the white stencil, the frame
WING_BAND = {'dorms': [(54, 86, 150)], 'armory': [(168, 42, 36)], 'mess': [(62, 128, 74)], 'power': [HAZARD[0], HAZARD[2]],
             'guard': [(222, 220, 204), (168, 42, 36)], 'down': [HAZARD[0], HAZARD[2]]}
WING_PICTO = {
    'dorms': ('#.....#', '#######', '#.....#', '#######', '#.....#', '#.....#'),
    'armory': ('.......', '#######', '#######', '###.#..', '##.....', '#......'),
    'mess': ('#.#.#.#', '#.#.#.#', '###.#.#', '.#..#.#', '.#..##.', '.#..#..'),
    'power': ('...###', '..###.', '.#####', '...##.', '..##..', '.##...'),
    'guard': ('#######', '###.###', '#.....#', '##...##', '.##.##.', '..###..'),
    'down': ('..###..', '..###..', '#######', '.#####.', '..###..', '...#...'),
}


def bulkhead_frame(img, cell, seed):
    """The heavy steel bulkhead frame round a corridor door slot, on the face START cell either side of it and the
    face END under it (`decor.continueDownMass`): the black seal at the opening, a hazard-striped jamb edge, the
    riveted jamb plate, a lintel stub across the START top over the opening. West of the slot (`_east`) two big
    hinge knuckles on the jamb; east of it (`_west`) the dog-lever latch. A diamond-tread kick plate at the foot."""
    off = 16 if cell.name.startswith(('face_end', 'pier_face_end')) else 0
    hz = [HAZARD[0], HAZARD[2]]
    if cell.name.startswith('pier'):
        bulkhead_post(img, cell, off, hz)
        return
    hinge_side = 'east' in cell.name
    cols = sorted([x for x in range(T) if face_span(cell, x)], reverse=hinge_side)

    def colour(k, Y):
        if k == 0:
            return BULKHEAD[4]
        if Y <= 9 and k <= 10:  # the lintel stub
            if Y == 6:
                return BULKHEAD[1]
            if Y == 9:
                return BULKHEAD[2]
            if k in (3, 8) and Y == 7:
                return BULKHEAD[3]
            return BULKHEAD[0]
        if Y == 10 and k <= 10:
            return 'dark'
        if Y >= 26 and k <= 8:  # the kick plate
            if Y == 26:
                return BULKHEAD[1]
            if Y == 30:
                return BULKHEAD[4]
            return BULKHEAD[3] if (k + Y) % 3 == 0 else BULKHEAD[2] if (k - Y) % 3 == 0 else BULKHEAD[0]
        if k <= 3:
            return hz[(k + Y) // 2 % 2]
        if k == 4:
            return BULKHEAD[2]
        if k <= 7:
            if k == 6 and Y % 4 == 1:
                return BULKHEAD[3]
            return BULKHEAD[1] if k == 5 else BULKHEAD[0]
        if k == 8:
            return 'dark'
        return None

    for y in range(T):
        Y = y + off
        if Y < 6:
            continue
        for k, x in enumerate(cols):
            c = colour(k, Y)
            if c == 'dark':
                face_darken(img, cell, x, y, 0.7)
            elif c:
                put(img, cell, x, y, c)
    if hinge_side:
        for Y0 in (12, 23):  # the hinge knuckles
            for Y in range(Y0, Y0 + 3):
                if Y - off in range(T):
                    for k in (1, 2, 3):
                        put(img, cell, cols[k], Y - off, BULKHEAD[3] if Y == Y0 else BULKHEAD[2] if Y == Y0 + 2 else BULKHEAD[1])
    else:
        for Y, ks in ((17, (1, 2, 3, 4, 5)), (18, (4, 5)), (19, (4, 5))):  # the dog lever on its boss
            if Y - off in range(T):
                for k in ks:
                    put(img, cell, cols[k], Y - off, PRY_BAR[0] if Y == 17 and k < 4 else BULKHEAD[3] if Y == 17 else BULKHEAD[2])
        if 20 - off in range(T):
            for k in (1, 2, 3):
                face_darken(img, cell, cols[k], 20 - off, 0.75)


def bulkhead_post(img, cell, off, hz):
    """The bulkhead frame on a one-cell wall stub beside a slot (a pier's two-cell face): the whole stub one
    heavy steel post, hazard-striped down both edges, rivets down its middle, the lintel stub and kick plate."""
    cols = [x for x in range(T) if face_span(cell, x)]
    for y in range(T):
        Y = y + off
        if Y < 6:
            continue
        for i, x in enumerate(cols):
            k = min(i, len(cols) - 1 - i)
            if Y <= 9:
                c = BULKHEAD[1] if Y == 6 else BULKHEAD[2] if Y == 9 else BULKHEAD[3] if Y == 7 and k == 2 else BULKHEAD[0]
            elif Y == 10:
                face_darken(img, cell, x, y, 0.7)
                continue
            elif Y >= 26:
                c = BULKHEAD[1] if Y == 26 else BULKHEAD[4] if Y == 30 else BULKHEAD[3] if (i + Y) % 3 == 0 else BULKHEAD[2] if (i - Y) % 3 == 0 else BULKHEAD[0]
            elif k == 0:
                c = BULKHEAD[2]
            elif k <= 2:
                c = hz[(k + Y) // 2 % 2]
            elif k == 3:
                c = BULKHEAD[2]
            else:
                c = BULKHEAD[3] if k == 6 and Y % 4 == 1 else BULKHEAD[1] if k == 4 else BULKHEAD[0]
            put(img, cell, x, y, c)


def emergency_strip(img, cell, seed, state):
    """The corridor's emergency-lighting strip along the face top: a steel conduit on strap clamps at the same rows
    on both cell edges, so a run tiles edge to edge, a caged lamp hung off it in every cell. Lit: a warm white lens
    and its glow on the wall (power restored). Red: the battery emergency lamp glowing red. Dead: the lens smashed
    to a dark socket and shards, the cage bent, the conduit sagging between its clamps, a torn wire. The run's
    `_west` / `_east` ends close it in a junction box at the wall end."""
    dead = state == 'dead'
    lamp = STRIP_LAMP.get(state)
    west, east = cell.name.endswith('_west'), cell.name.endswith('_east')
    lx = 7 if not (west or east) else 9 if west else 6
    if lamp:
        for y in range(6, T):
            for x in range(T):
                t = max(0.0, 1 - (((x - lx - 0.5) ** 2 + ((y - 11) * 1.3) ** 2) ** 0.5) / 8)
                if t > 0 and cell.c[y, x] == FACE:
                    img[y, x] = (*_mix(tuple(int(v) for v in img[y, x][:3]), lamp[2], t * 0.6), 255)
    sag = (lambda x: int(round(2 * math.sin(math.pi * x / 15)))) if dead else (lambda x: 0)
    x0 = 4 if west else 0
    x1 = 11 if east else T - 1
    for x in range(x0, x1 + 1):
        s = sag(x)
        put(img, cell, x, 7 + s, CONDUIT[1])
        put(img, cell, x, 8 + s, CONDUIT[0])
        face_darken(img, cell, x, 9 + s, 0.72)
    for cx in (2, 13):  # strap clamps, the same in every cell
        if x0 <= cx <= x1:
            put(img, cell, cx, 6, CONDUIT[2])
            put(img, cell, cx, 7 + sag(cx), CONDUIT[2])
            put(img, cell, cx, 8 + sag(cx), CONDUIT[2])
    if west or east:  # the junction box at the wall end
        bx = (1, 4) if west else (11, 14)
        rect(img, cell, bx[0], 6, bx[1], 10, BLAST[0])
        rect(img, cell, bx[0], 6, bx[1], 6, BLAST[1])
        rect(img, cell, bx[0], 10, bx[1], 10, BLAST[2])
        put(img, cell, bx[0] + 1, 8, BLAST[3])
        if dead:
            put(img, cell, bx[1] - 1, 8, BLAST[4])
            put(img, cell, bx[1] - 1, 9, BLAST[4])
        for x in range(bx[0], bx[1] + 2):
            face_darken(img, cell, x, 11, 0.8)
    s = sag(lx)
    hy = 9 + s
    rect(img, cell, lx - 2, hy, lx + 3, hy, BLAST[2])  # the lamp's housing under the conduit
    for y in (hy + 1, hy + 2):
        for x in range(lx - 2, lx + 4):
            if dead:
                c = BLAST[4] if (x + y + seed) % 4 else BLAST_LAMP[3]
                if (x, y) == (lx + 1, hy + 1):
                    c = (176, 180, 176)  # a glass shard left in the rim
            else:
                c = lamp[1] if (x, y) in ((lx, hy + 1), (lx + 1, hy + 1)) else lamp[0]
            put(img, cell, x, y, c)
    for x in (lx - 1, lx + 2):  # the wire cage over the lens, one bar bent out on a dead lamp
        bent = dead and x == lx + 2
        put(img, cell, x + bent, hy + 1, CONDUIT[2])
        put(img, cell, x + 2 * bent, hy + 2, CONDUIT[2])
    rect(img, cell, lx - 2, hy + 3, lx + 3, hy + 3, CONDUIT[2])
    if dead:
        put(img, cell, lx + 2, hy + 3, BLAST[4])
        for y in range(hy + 4, hy + 7):  # the torn wire hanging off it
            put(img, cell, lx - 2 + (y - hy - 4) // 2, y, CABLE[2] if y % 2 else CABLE[0])
    else:
        for x in range(lx - 1, lx + 5):
            face_darken(img, cell, x, hy + 4, 0.85)


def wing_sign_plate(img, cell, wing):
    """A stencilled wing placard bolted to a mass wall's face beside its room's door, read by its pictogram: an
    olive-drab steel plate in a dark frame, a coloured band down its side (blue dorms, red armory, green mess,
    hazard stripes for the generator room and the stairs down, white-and-red guard post), the white stencil —
    bunk bed, rifle, fork and knife, lightning bolt, shield and star, stairs down — bolts at the corners."""
    plate, edge, white, frame = WING_PLATE
    band = WING_BAND[wing]
    x0, x1, y0, y1 = 2, 13, 7, 14
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if x in (x0, x1) or y in (y0, y1):
                c = frame
            elif x in (x0 + 1, x0 + 2):
                c = band[(y // 2) % len(band)] if len(band) > 1 else band[0]
            else:
                c = edge if y == y1 - 1 else plate
            put(img, cell, x, y, c)
    for x, y in ((x0, y0), (x1, y0), (x0, y1), (x1, y1)):
        put(img, cell, x, y, BLAST[3])
    picto = WING_PICTO[wing]
    px0 = x1 - 1 - len(picto[0]) + 1 - (1 if len(picto[0]) < 7 else 0)
    for r, row in enumerate(picto):
        for c, v in enumerate(row):
            if v == '#':
                put(img, cell, px0 + c, y0 + 1 + r, white)
    for y in range(y0 + 1, y1 + 2):
        face_darken(img, cell, x1 + 1, y, 0.78)
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.78)


def level_stencil(img, cell, seed):
    """B1 stencilled straight onto the wall in faded white paint (the bunker's first level), a stencil-bridged
    arrow along the corridor under it, the paint flaked and overspray dusting round the letters."""
    paint = (204, 204, 190)
    for k, ch in enumerate('B1'):
        for r, row in enumerate(ZD_LETTERS[ch]):
            for c, v in enumerate(row):
                if v == '#' and ihash('flake', seed, k, r, c) % 11:
                    put(img, cell, 3 + 5 * k + c, 7 + r, paint)
    east = ihash('arrow', seed) % 2
    for x in range(3, 13):
        if x != 8:
            put(img, cell, x, 13, paint)
    tip = 13 if east else 2
    put(img, cell, tip, 13, paint)
    put(img, cell, tip - (1 if east else -1), 12, paint)
    put(img, cell, tip - (1 if east else -1), 14, paint)
    for y in range(6, 16):
        for x in range(2, 14):
            if cell.c[y, x] == FACE and ihash('spray', seed, x, y) % 11 == 0 and tuple(img[y, x][:3]) != paint:
                img[y, x] = (*_mix(tuple(int(v) for v in img[y, x][:3]), paint, 0.3), 255)


def tunnel_lamp(img, cell, seed, dead):
    """A caged tunnel work lamp off a riveted wall bracket: the plate, a short stem, the reflector rim and a wire
    cage round the bulb, its warm light pooled on the rock. Dead: the bulb smashed to a dark socket and a shard,
    the cage's foot bent down at one side, the feed wire cut and hanging, no light."""
    bx0, bx1, by0, by1 = face_box(cell)
    cx, cy = 8, by0 + 6
    if not dead:
        for y in range(by0, by1 + 1):
            for x in range(T):
                r = ((x - cx) ** 2 + ((y - cy) * 1.2) ** 2) ** 0.5
                if r < 7:
                    glow_tint(img, cell, x, y, STRIP_LAMP['lit'][2], 0.5 * (1 - r / 7))
    rect(img, cell, 6, by0, 10, by0 + 1, CONDUIT[0])  # the bracket plate
    rect(img, cell, 6, by0, 10, by0, CONDUIT[1])
    put(img, cell, 6, by0 + 1, NAIL)
    put(img, cell, 10, by0 + 1, NAIL)
    put(img, cell, 8, by0 + 2, CONDUIT[2])  # the stem
    put(img, cell, 8, by0 + 3, CONDUIT[2])
    rect(img, cell, 6, by0 + 4, 10, by0 + 4, CONDUIT[1])  # the reflector rim
    lens = STRIP_LAMP['lit']
    for y in range(by0 + 5, by0 + 9):
        for x in range(7, 10):
            put(img, cell, x, y, LAMP_DARK[0] if dead else lens[1] if (x, y) == (8, by0 + 6) else lens[0])
    if dead:
        put(img, cell, 7 + ihash('shard', seed) % 3, by0 + 7, LAMP_DARK[1])
    for y in range(by0 + 5, by0 + 10):  # the cage's side bars and its middle wire
        put(img, cell, 6, y, IRON[0])
        put(img, cell, 10, y + (1 if dead and y == by0 + 9 else 0), IRON[0])
    for x in range(7, 10):
        put(img, cell, x, by0 + 7, IRON[1])
    for x in range(6, 11):
        put(img, cell, x, by0 + 9 + (1 if dead and x >= 9 else 0), IRON[0])
        face_darken(img, cell, x + 1, by0 + 10 + (1 if dead and x >= 9 else 0), 0.8)
    for y in range(by0, by0 + 10):
        face_darken(img, cell, 11, y, 0.82)
    if dead:
        for y in range(by0 + 2, by0 + 6 + ihash('wire', seed) % 3):
            put(img, cell, 12, y, CONDUIT[2])


def distance_marker(img, cell, seed):
    """A stencilled tunnel distance-marker plate bolted to the wall: safety yellow, a black header strip (its
    lettering broken dashes), a black arrow pointing on down the gallery, the distance stencilled under it in
    black dashes, a bolt in each top corner."""
    bx0, bx1, by0, by1 = face_box(cell)
    x0, x1, y0, y1 = 3, 12, by0 + 1, by0 + 8
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            put(img, cell, x, y, SIGN_BLACK if y == y0 else SIGN_YELLOW[1] if x == x1 or y == y1 else SIGN_YELLOW[0])
    for x in range(x0 + 2, x1 - 1, 2):
        if ihash('letter', seed, x) % 4:
            put(img, cell, x, y0, SIGN_YELLOW[1])
    ay = y0 + 3
    for x in range(x0 + 2, x1 - 1):
        put(img, cell, x, ay, SIGN_BLACK)
    for d in (1, 2):
        put(img, cell, x1 - 2 - d, ay - d, SIGN_BLACK)
        put(img, cell, x1 - 2 - d, ay + d, SIGN_BLACK)
    for x in range(x0 + 2, x1 - 2):
        if ihash('digit', seed, x) % 3:
            put(img, cell, x, y1 - 1, SIGN_BLACK)
    put(img, cell, x0, y0, NAIL)
    put(img, cell, x1, y0, NAIL)
    for y in range(y0 + 1, y1 + 2):
        face_darken(img, cell, x1 + 1, y, 0.8)
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.8)


TIMBER = [(122, 94, 64), (150, 120, 84), (82, 62, 42), (104, 80, 54), (48, 38, 28)]  # body, lit edge, shadow side, grain, end-grain / split
ORE = [(186, 182, 168), (150, 146, 134), (120, 86, 58), (196, 162, 78), (238, 222, 150), (96, 120, 104)]  # quartz, its shade, rusty ore, gold fleck, glint, copper green
SEEP = [(58, 56, 52), (122, 134, 132), (168, 172, 156), (44, 46, 46)]  # wet rock (shade factor colour), wet glint, mineral crust, the puddle at the foot
DANGER_SIGN = [(140, 112, 80), (112, 88, 62), (70, 54, 38), (150, 52, 40), (206, 196, 170), (40, 34, 30)]  # plank, its grain, seam, faded red band, white paint, black paint


def mine_depth(cell):
    """The wall depth offset of a mine decor piece: 16 on a face END (it continues the START cell above)."""
    return 16 if cell.name.startswith(('face_end', 'pier_face_end')) else 0


def timber_post(img, cell, cols, y, seed, key):
    """One row of a squared timber post across `cols` (west to east): lit west edge, body with grain, shadowed east."""
    for i, x in enumerate(cols):
        c = TIMBER[1] if i == 0 else TIMBER[2] if i == len(cols) - 1 else TIMBER[3] if ihash(key, seed, x, y // 3) % 4 == 0 else TIMBER[0]
        put(img, cell, x, y, c)
    face_darken(img, cell, cols[-1] + 1, y, 0.7)


def timber_support(img, cell, seed, broken):
    """A mine's post-and-lintel set against the rock: two squared posts, a lintel (cap) beam across their heads
    under the wall top with wedges driven in over it, the posts' foot blocks on the floor of a face END
    (`decor.continueDownMass` / `continueDown`). Broken: the lintel cracked through and sagging in the middle, its
    split ends hanging, the east post snapped and kicked askew, splinters and rock spilled through the gap."""
    off = mine_depth(cell)
    sag = (lambda x: max(0, 2 - abs(x - 8) // 2)) if broken else (lambda x: 0)
    for y in range(T):
        Y = y + off
        if Y < 6:
            continue
        if Y == 6 and off == 0:
            # The lintel across the post heads (sagging on a broken set: split in the middle, a dark gap
            # where it dropped away from the rock), its shadow under it.
            for x in range(1, 15):
                s = sag(x)
                for yy in range(6, 6 + s):
                    face_darken(img, cell, x, yy, 0.55)
                for r in range(4):
                    c = TIMBER[1] if r == 0 else TIMBER[2] if r == 3 else TIMBER[0]
                    if broken and x in (8, 9) and (r + x) % 2 == 0:
                        c = TIMBER[4]
                    elif not broken and r == 0 and x in (3, 7, 11):
                        c = TIMBER[4]  # a wedge driven in over the beam
                    put(img, cell, x, 6 + s + r, c)
                face_darken(img, cell, x, 10 + s, 0.68)
        if Y <= 9 and off == 0:
            continue
        for side, cols in (('w', (1, 2, 3)), ('e', (12, 13, 14))):
            if broken and side == 'e' and Y >= 18:
                lean = (Y - 18) // 5
                if Y in (18, 19):
                    for x in cols:
                        put(img, cell, x - (1 if Y == 19 and x == 12 else 0), y, TIMBER[4] if (x + Y) % 2 else TIMBER[1])
                    continue
                c = tuple(x + lean for x in cols)
                timber_post(img, cell, [x for x in c if x <= 14], y, seed, 'tpost')
                continue
            timber_post(img, cell, list(cols), y, seed, 'tpost')
        if Y >= 28:
            for x in list(range(0, 5)) + list(range(11, 16)):
                if Y == 28 and x in (0, 4, 11, 15):
                    continue
                put(img, cell, x, y, TIMBER[2] if Y == 30 else TIMBER[3])
    if broken and off:
        for x, Y in ((9, 27), (10, 28), (8, 29), (10, 30), (11, 30), (9, 30)):
            put(img, cell, x, Y - off, TIMBER[ihash('splint', seed, x) % 2 * 3 + 1] if x % 2 else ORE[1])


def timber_frame(img, cell, seed):
    """The squared timber frame round a mine's door / exit slot, on the face START either side and the face END
    under it (a network `doorTrim`, `decor.continueDownMass`): a heavy post along the opening's edge, the lintel's
    end resting on it under the wall top with a wedge, the post's foot block on the floor; a rusted bolt plate.
    A one-cell stub beside a slot (a pier's face) is framed as one post on both edges, the lintel across it."""
    off = mine_depth(cell)
    if cell.name.startswith('pier'):
        cols = [x for x in range(T) if face_span(cell, x)]
        for y in range(T):
            Y = y + off
            if Y < 6:
                continue
            if Y <= 9:
                for x in cols:
                    put(img, cell, x, y, TIMBER[1] if Y == 6 else TIMBER[2] if Y == 9 else TIMBER[0])
                continue
            timber_post(img, cell, cols[:4], y, seed, 'fpost')
            post = cols[-4:]
            for i, x in enumerate(post):
                put(img, cell, x, y, TIMBER[1] if i == 0 else TIMBER[2] if i == 3 else TIMBER[0])
            if Y == 10:
                for x in cols[4:-4]:
                    face_darken(img, cell, x, y, 0.7)
        return
    slot_east = 'east' in cell.name
    cols = sorted([x for x in range(T) if face_span(cell, x)], reverse=slot_east)
    for y in range(T):
        Y = y + off
        if Y < 6:
            continue
        for k, x in enumerate(cols):
            if Y <= 9 and k <= 9:  # the lintel's end on the post
                c = TIMBER[1] if Y == 6 else TIMBER[2] if Y == 9 else TIMBER[4] if k == 9 else TIMBER[0]
                if Y == 6 and k == 6:
                    c = TIMBER[4]
                put(img, cell, x, y, c)
            elif Y == 10 and 4 <= k <= 9:
                face_darken(img, cell, x, y, 0.68)
            elif Y >= 28 and k <= 5:
                put(img, cell, x, y, TIMBER[2] if Y == 30 or k == 5 else TIMBER[3])
            elif k <= 3:
                # Post: the opening-side edge in shadow, the face lit, grain, shadow cast on the rock beside it.
                c = TIMBER[2] if k == 0 else TIMBER[1] if k == 1 else TIMBER[3] if ihash('fgrain', seed, k, Y // 3) % 3 == 0 else TIMBER[0]
                if (k, Y % 16) in ((2, 13), (2, 14)):
                    c = IRON[0] if Y % 16 == 13 else IRON[1]  # a bolt through the post
                put(img, cell, x, y, c)
            elif k == 4:
                face_darken(img, cell, x, y, 0.72)


def ore_vein(img, cell, seed, glint):
    """A mineral seam through the rock: a pale quartz band wandering across the face (kept off the joining
    columns), rusty ore and a green copper stain along its edges, the odd fleck of gold. Glint: the seam rich
    with gold flecks, a few catching the light in bright four-point sparkles."""
    bx0, bx1, by0, by1 = face_box(cell)
    y = by0 + 2 + ihash('vy', seed) % max(1, by1 - by0 - 5)
    slope = 1 if ihash('slope', seed) % 2 else -1
    pts = []
    for x in range(2, 14):
        if ihash('step', seed, x) % 3 == 0:
            y = max(by0 + 1, min(by1 - 2, y + slope))
        if ihash('turn', seed, x) % 7 == 0:
            slope = -slope
        pts.append((x, y))
        put(img, cell, x, y, ORE[0])
        put(img, cell, x, y + 1, ORE[1] if ihash('w', seed, x) % 3 else ORE[0])
        put(img, cell, x, y - 1, ORE[2] if ihash('rust', seed, x) % 3 == 0 else ORE[5] if ihash('cu', seed, x) % 5 == 0 else tuple(int(v) for v in img[y - 1, x][:3]) if 0 <= y - 1 < T else ORE[1])
        face_darken(img, cell, x, y + 2, 0.82)
    bx, by = pts[ihash('branch', seed) % 6 + 3]
    for k in range(1, 4):  # a thin branch off it
        put(img, cell, bx + k, by + k * (1 if by < by1 - 4 else -1), ORE[1])
    for i, (x, yy) in enumerate(pts):
        if ihash('gold', seed, x) % (2 if glint else 5) == 0:
            put(img, cell, x, yy, ORE[3])
    if glint:
        for i in (2, 6, 10):
            if i < len(pts):
                x, yy = pts[(i + ihash('spark', seed) % 2) % len(pts)]
                put(img, cell, x, yy, ORE[4])
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    if 2 <= x + dx <= 13:
                        glow_tint(img, cell, x + dx, yy + dy, ORE[4], 0.6)


def water_seep(img, cell, seed):
    """Groundwater seeping from a fissure under the wall top: a pale mineral crust along the crack, dark wet
    streaks running down the rock from it with a glistening line in each, beaded drips, a dark puddle stain at
    a face's foot. Columns 0-1 and 14-15 are left alone so the piece joins plain rock."""
    bx0, bx1, by0, by1 = face_box(cell)
    for x in range(3, 13):
        put(img, cell, x, by0, SEEP[2] if ihash('crust', seed, x) % 3 else SEEP[0])
    for x in range(3, 13):
        if ihash('streak', seed, x) % 5 > 1:
            continue
        n = 4 + ihash('len', seed, x) % max(1, by1 - by0 - 3)
        for y in range(by0 + 1, min(by1 + 1, by0 + 1 + n)):
            face_darken(img, cell, x, y, 0.62)
            face_darken(img, cell, x + 1, y, 0.82)
            if (y + x + ihash('wet', seed, x)) % 7 == 0:
                put(img, cell, x, y, SEEP[1])
        put(img, cell, x, min(by1, by0 + n), SEEP[1])
    if cell.name.startswith(('face_end', 'pier_face_end')) or cell.name == 'wall_run_north':
        for x in range(3, 13):
            if ihash('pool', seed, x) % 3:
                face_darken(img, cell, x, by1, 0.6)


def mine_warning_sign(img, cell, seed):
    """A hand-painted warning board nailed to the rock: two weathered planks, a faded red band across the top with
    broken white lettering (DANGER), black dashes under it on the bare wood (KEEP OUT), a nail at each corner and
    a split down one plank."""
    bx0, bx1, by0, by1 = face_box(cell)
    plank, grain, seam, red, white, black = DANGER_SIGN
    x0, x1 = 2, 13
    y0 = by0 + 1
    y1 = min(by1 - 1, y0 + 7)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            c = seam if y == (y0 + y1) // 2 + 1 else grain if ihash('sgrain', seed, x // 3, y) % 4 == 0 else plank
            if y0 + 1 <= y <= y0 + 3 and x0 + 1 <= x <= x1 - 1:
                c = red
                if y == y0 + 2 and x % 2 == 0 and ihash('letter', seed, x) % 4:
                    c = white
            put(img, cell, x, y, c)
    for x in range(x0 + 2, x1 - 1):
        if x % 3 != 1 and ihash('ink', seed, x) % 5:
            put(img, cell, x, y1 - 1, black)
    sx = x0 + 3 + ihash('split', seed) % 6
    for y in range(y1 - 2, y1 + 1):
        put(img, cell, sx + (y % 2), y, seam)
    for x, y in ((x0, y0), (x1, y0), (x0, y1), (x1, y1)):
        put(img, cell, x, y, NAIL)
    for y in range(y0 + 1, y1 + 2):
        face_darken(img, cell, x1 + 1, y, 0.75)
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.75)


DUCT_DARK = [(16, 18, 22), (28, 31, 36), (46, 50, 56)]  # the dark down the duct, its dim rim, a far glint
DUCT_FAN = [(86, 90, 96), (138, 144, 150), (52, 56, 62), (20, 22, 26), (150, 154, 160), (96, 100, 108), (186, 190, 194), (172, 176, 180)]  # housing, lit edge, shadow, throat, blade, blade blur, hub, guard wire
DUCT_BARE = [(212, 216, 220), (62, 64, 70)]  # metal scraped bright, the groove's dark lip
DUCT_LIGHT = [(242, 226, 172), (206, 182, 126), (236, 212, 150)]  # the slit's core, its edge, the glow it throws
DUCT_GRILLE = [(150, 154, 158), (112, 116, 122), (70, 74, 80), (26, 28, 32)]  # frame lit, frame / slat, shadow, the dark behind


def _px(img, x, y):
    return tuple(int(v) for v in img[y, x][:3])


def fan_unit(img, cell, seed, dead):
    """An inline duct fan behind its guard, filling the face: a square steel housing ring with a bolt at each
    corner, the dark round throat inside, the blades a spinning blur — a pale disc swept by four faint blade
    streaks round a lit hub — the guard's wire ring and cross over it. Dead: stopped, three crisp blades (the
    fourth snapped to a stub), the guard ring bent in, rust bleeding from the hub, a cobweb across a corner."""
    housing, lit, dark, throat, blade, blur, hub, guard = DUCT_FAN
    _, _, by0, by1 = face_box(cell)
    x0, x1, y0 = 3, 12, max(by0, 6)
    y1 = min(by1 - 1, y0 + 9)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    rect(img, cell, x0, y0, x1, y1, housing)
    rect(img, cell, x0, y0, x1, y0, lit)
    rect(img, cell, x0, y0, x0, y1, lit)
    rect(img, cell, x1, y0 + 1, x1, y1, dark)
    rect(img, cell, x0 + 1, y1, x1, y1, dark)
    phase = ihash('fan', seed) % 8 / 8
    broken = ihash('snap', seed) % 4
    gap = ihash('bent', seed) % 4 * math.pi / 2
    for y in range(y0 + 1, y1):
        for x in range(x0 + 1, x1):
            r = math.hypot(x - cx, y - cy)
            if r > 4.1:
                continue
            a = math.atan2(y - cy, x - cx)
            f = (a / (2 * math.pi) * 4 + phase) % 1
            if r < 1.2:
                c = hub
            elif r > 3.5:
                c = throat
            elif dead:
                k = int((a / (2 * math.pi) * 4 + phase) % 4)
                c = shade(blade, 0.8 + 0.08 * (3.5 - r)) if f < 0.3 and (k != broken or r < 2) else throat
            else:
                c = _mix(_mix(throat, blur, 0.75 - 0.08 * r), blade, 0.45 if f < 0.16 else 0.0)
            ring = 2.4 <= r <= 3.0
            if ring and dead and abs((a - gap + math.pi) % (2 * math.pi) - math.pi) < 0.6:
                ring = False
            if ring or (not dead and 1.2 <= r <= 3.5 and (x == int(cx) or y == int(cy))):
                c = guard if ring else shade(guard, 0.82)
            put(img, cell, x, y, c)
    if dead:
        ga = gap
        put(img, cell, int(round(cx + 1.9 * math.cos(ga))), int(round(cy + 1.9 * math.sin(ga))), shade(guard, 0.85))
        for y in range(int(cy) + 1, y1 + 2):
            glow_tint(img, cell, int(cx) + 1, y, RUST, 0.55 - 0.08 * (y - cy))
        for k in range(3):
            put(img, cell, x0 + 1 + k, y0 + 3 - k, COBWEB)
        put(img, cell, x0 + 1, y0 + 1, COBWEB)
        put(img, cell, x0 + 2, y0 + 2, shade(COBWEB, 0.85))
    for bx, by in ((x0 + 1, y0 + 1), (x1 - 1, y0 + 1), (x0 + 1, y1 - 1), (x1 - 1, y1 - 1)):
        if not (dead and (bx, by) == (x0 + 1, y0 + 1)):
            put(img, cell, bx, by, lit)
    for y in range(y0 + 1, y1 + 2):
        face_darken(img, cell, x1 + 1, y, 0.78)
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.8)


def duct_seam(img, cell, seed):
    """A flanged duct joint: a raised bolted band down the whole face (lit west lip, the band, its dark east
    edge and the shadow it casts), a bolt head every 3 rows. Runs off the face top and foot, so a face END
    under it carries on (`decor.continueDownMass`)."""
    for y in range(T):
        if cell.c[y, 7] != FACE:
            continue
        put(img, cell, 6, y, shade(_px(img, 6, y), 1.24))
        put(img, cell, 7, y, shade(_px(img, 7, y), 1.08))
        put(img, cell, 8, y, shade(_px(img, 8, y), 1.02))
        put(img, cell, 9, y, shade(_px(img, 9, y), 0.62))
        face_darken(img, cell, 10, y, 0.84)
        if y % 3 == 1:
            put(img, cell, 7, y, shade(_px(img, 7, y), 1.25))
            put(img, cell, 8, y, shade(_px(img, 8, y), 0.8))


def duct_louver(img, cell, seed):
    """A side louver let into the duct: a pressed steel frame, five angled blades (each a lit upper edge over its
    shadowed underside), the dark of the next duct through the gaps, the frame's shadow on the sheet."""
    lit, frame, shadow, behind = DUCT_GRILLE
    _, _, by0, by1 = face_box(cell)
    x0, x1, y0, y1 = 3, 12, by0 + 1, by1 - 2
    rect(img, cell, x0, y0, x1, y1, frame)
    rect(img, cell, x0, y0, x1, y0, lit)
    rect(img, cell, x0, y0, x0, y1, lit)
    rect(img, cell, x1, y0 + 1, x1, y1, shadow)
    rect(img, cell, x0 + 1, y1, x1, y1, shadow)
    for y in range(y0 + 1, y1):
        for x in range(x0 + 1, x1):
            row = (y - y0 - 1) % 2
            put(img, cell, x, y, shade(lit, 0.92) if row == 0 else behind if x > x0 + 1 else shadow)
    for y in range(y0 + 1, y1 + 2):
        face_darken(img, cell, x1 + 1, y, 0.8)
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.8)


def duct_dent(img, cell, seed):
    """A crumpled panel: something heavy slammed the sheet in — a dished bowl shadowed on its upper-west side,
    lit on its lower-east, a lit ridge round its upper rim, creases radiating out of its deepest point."""
    _, _, by0, by1 = face_box(cell)
    cx = 5.5 + ihash('dent', seed) % 5
    cy = (by0 + by1) / 2 + ihash('denty', seed) % 3 - 1
    rx, ry = 4.2, 3.4
    for y in range(by0, by1 + 1):
        for x in range(2, T - 2):
            u, v = (x - cx) / rx, (y - cy) / ry
            e = u * u + v * v + (ihash('rim', seed, x, y) % 3 - 1) * 0.08
            if e > 1.1:
                continue
            if e > 0.82:
                k = 1.18 if u + v < 0 else 0.9
            else:
                k = 1 + 0.32 * (u + v) / 1.4 * (1 - e * 0.4)
            put(img, cell, x, y, shade(_px(img, x, y), k))
    for n in range(3 + ihash('creases', seed) % 2):
        a = ihash('crease', seed, n) % 360 * math.pi / 180
        for t in range(1, 6):
            x, y = int(round(cx + t * math.cos(a))), int(round(cy + t * 0.8 * math.sin(a)))
            if 2 <= x < T - 2:
                face_darken(img, cell, x, y, 0.7)
                if 2 <= x + 1 < T - 2:
                    face_lighten(img, cell, x + 1, y, 1.12)


def duct_scratches(img, cell, seed):
    """Claw marks raked down the sheet: four parallel gouges slanting down from the face top, each scraped
    to bright bare metal over its dark groove, the lengths ragged; two short fingernail scratches by them,
    and a rust-brown smear dried at the foot of the longest."""
    bare, groove = DUCT_BARE
    _, _, by0, by1 = face_box(cell)
    west = ihash('rake', seed) % 2
    sx = 6 + ihash('sx', seed) % 3
    longest = None
    for k in range(4):
        x = sx + 3 * k - 2 if west else sx + 3 * k - 4
        y = by0 + 1 + ihash('start', seed, k) % 2
        n = 5 + ihash('len', seed, k) % (by1 - by0 - 5)
        for t in range(n):
            px, py = x - (t // 3 if west else -(t // 3)), y + t
            if not (2 <= px < T - 2):
                break
            put(img, cell, px, py, bare if t < n - 1 else shade(bare, 0.82))
            face_darken(img, cell, px + (1 if west else -1), py, 0.72)
            longest = (px, py) if longest is None or py > longest[1] else longest
    for k in range(2):
        x = 3 + ihash('nail', seed, k) % 3 if west else 10 + ihash('nail', seed, k) % 3
        y = by1 - 4 + k
        for t in range(3):
            face_lighten(img, cell, x + t * (1 if west else -1), y - t // 2 if k else y + t // 2, 1.16)
    if longest:
        glow_tint(img, cell, longest[0], longest[1], (78, 34, 28), 0.55)
        glow_tint(img, cell, longest[0], longest[1] - 1, (78, 34, 28), 0.3)


def duct_access_panel(img, cell, seed, open_):
    """A screwed access hatch in the duct side: a square plate in its dark seam, a screw at each corner, a
    pressed pull tab. Open: the hatch unscrewed and hanging down off its bottom hinge — its edge foreshortened
    under the hole — the black of the duct behind, the empty screw holes round the rim."""
    _, _, by0, by1 = face_box(cell)
    x0, x1, y0, y1 = 4, 11, by0 + 1, by1 - 3
    seam = (56, 60, 66)
    under = {(x, y): _px(img, x, y) for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)}
    rect(img, cell, x0 - 1, y0 - 1, x1 + 1, y1 + 1, seam)
    corners = ((x0 + 1, y0 + 1), (x1 - 1, y0 + 1), (x0 + 1, y1 - 1), (x1 - 1, y1 - 1))
    if not open_:
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                c = shade(under[(x, y)], 1.06)
                put(img, cell, x, y, shade(c, 1.12) if x == x0 or y == y0 else shade(c, 0.86) if x == x1 or y == y1 else c)
        for x, y in corners:
            put(img, cell, x, y, DUCT_GRILLE[0])
            face_darken(img, cell, x + 1, y + 1, 0.8)
        rect(img, cell, 7, (y0 + y1) // 2, 8, (y0 + y1) // 2, seam)
        rect(img, cell, 7, (y0 + y1) // 2 + 1, 8, (y0 + y1) // 2 + 1, DUCT_GRILLE[0])
        return
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            put(img, cell, x, y, DUCT_DARK[0] if y < y1 - 1 else DUCT_DARK[1])
    rect(img, cell, x0, y1, x1, y1, DUCT_DARK[2])
    for x, y in ((x0 - 1, y0 - 1), (x1 + 1, y0 - 1)):
        put(img, cell, x, y, DUCT_DARK[1])
    flap = shade(_px(img, 2, (y0 + y1) // 2), 1.08)
    for y in range(y1 + 2, min(by1, y1 + 3) + 1):
        for x in range(x0, x1 + 1):
            put(img, cell, x, y, shade(flap, 1.1) if y == y1 + 2 else shade(flap, 0.84))
    put(img, cell, x0 + 1, y1 + 2, DUCT_GRILLE[0])
    put(img, cell, x1 - 1, y1 + 2, DUCT_GRILLE[0])
    for x in range(x0, x1 + 2):
        face_darken(img, cell, x, min(by1, y1 + 4), 0.82)


def duct_light_slot(img, cell, seed):
    """Light leaking in from a room beside: the sheet split along a ragged slit, its edges peeled (the upper lit,
    the lower in shadow), the warm lamplight inside it, a glow thrown on the metal round it and a faint beam
    slanting down the face under it, dust motes hanging in it."""
    core, edge, glow = DUCT_LIGHT
    _, _, by0, by1 = face_box(cell)
    y = by0 + 3 + ihash('slot', seed) % 2
    xs = range(3, 13)
    for x in range(T):
        for yy in range(by0, by1 + 1):
            r = math.hypot((x - 7.5) / 1.6, yy - y)
            if r < 4.5:
                glow_tint(img, cell, x, yy, glow, 0.28 * (1 - r / 4.5))
    for x in xs:
        dy = ihash('jag', seed, x) % 3 - 1 if x not in (3, 12) else 0
        put(img, cell, x, y + dy, core if 4 < x < 11 else edge)
        if 5 < x < 10 and ihash('wide', seed, x) % 2:
            put(img, cell, x, y + dy + 1, edge)
        face_lighten(img, cell, x, y + dy - 1, 1.18)
        face_darken(img, cell, x, y + dy + 2, 0.72)
    for t in range(1, by1 - y):
        for x in range(5 + t // 3, 10 + t // 3):
            glow_tint(img, cell, x, y + 2 + t, glow, 0.16 * (1 - t / (by1 - y)))
    for k in range(3):
        put(img, cell, 6 + ihash('mote', seed, k) % 5, y + 3 + ihash('motey', seed, k) % 4, shade(core, 0.9))


def wall_vent_cover(img, cell, seed):
    """A wall vent's louvered grille, closed — the way into the crawl ducts: a heavy pressed-steel frame low on
    the wall, a screw in each corner, angled louvre blades (lit upper edges over shadowed undersides) with the
    dark of the duct behind them, a centre stiffener, its shadow cast on the wall."""
    lit, frame, shadow, behind = DUCT_GRILLE
    _, _, by0, by1 = face_box(cell)
    x0, x1 = 2, 13
    y1 = by1 - 1
    y0 = max(by0 + 1, y1 - 7)
    rect(img, cell, x0, y0, x1, y1, frame)
    rect(img, cell, x0, y0, x1, y0, lit)
    rect(img, cell, x0, y0, x0, y1, lit)
    rect(img, cell, x1, y0 + 1, x1, y1, shadow)
    rect(img, cell, x0 + 1, y1, x1, y1, shadow)
    for y in range(y0 + 2, y1 - 1):
        for x in range(x0 + 2, x1 - 1):
            if x in (7, 8):
                put(img, cell, x, y, frame if x == 7 else shadow)
            else:
                put(img, cell, x, y, shade(lit, 0.9) if (y - y0) % 2 == 0 else behind)
    for x, y in ((x0 + 1, y0 + 1), (x1 - 1, y0 + 1), (x0 + 1, y1 - 1), (x1 - 1, y1 - 1)):
        put(img, cell, x, y, (196, 198, 200))
    for y in range(y0 + 1, y1 + 1):
        face_darken(img, cell, x1 + 1, y, 0.78)
    for x in range(x0 + 1, x1 + 2):
        face_darken(img, cell, x, y1 + 1, 0.8)


# Tentacle infection (`CONFIG.infection.walls` in tools/seed-map-generator; lab / bunker rooms, the boss lair at level 3).
TENTACLE = [(118, 52, 80), (164, 98, 120), (64, 24, 44), (212, 166, 160)]  # flesh, its lit crest, the shadow side, a sucker
WOUND = [(18, 8, 14), (52, 18, 32), (86, 34, 52)]  # the dark hole a tentacle broke out of, its wet lining, the torn rim
OOZE = [(146, 160, 102), (208, 220, 168), (88, 100, 62)]  # greenish mucus, its wet glint, the dark drip
PUS = [(198, 172, 118), (236, 222, 178), (138, 100, 82)]  # a pustule, its glint, its bruised base
PULSE = [(184, 64, 82), (224, 120, 128)]  # a swollen vein node, its hot core


def _curl(cx, cy, r, a0, turns, n=10):
    """A tentacle tip's curl: points spiralling in round (cx, cy) from radius `r` at angle `a0`."""
    return [(cx + r * (1 - k / (n + 2)) * math.cos(a0 + turns * 2 * math.pi * k / n),
             cy + r * (1 - k / (n + 2)) * math.sin(a0 + turns * 2 * math.pi * k / n)) for k in range(n + 1)]


def tentacle(img, cell, off, pts, w0, w1, key, dark=()):
    """A tentacle along the polyline `pts` (a tall wall's stack rows, `_stacked`), `w0` thick at the root tapering to
    `w1` at the tip: flesh lit along its upper / west side, shadowed under, pale suckers along its underside where
    it is thick enough, its shadow cast on the wall; where it is still inside its hole (`dark`) it sinks into shadow."""
    body = {}
    segs = list(zip(pts, pts[1:]))
    total = sum(math.dist(a, b) for a, b in segs) or 1
    acc = 0.0
    for (ax, ay), (bx, by) in segs:
        length = math.dist((ax, ay), (bx, by))
        n = max(1, int(length * 3))
        for s in range(n + 1):
            t = (acc + length * s / n) / total
            x, y = ax + (bx - ax) * s / n, ay + (by - ay) * s / n
            r = w0 + (w1 - w0) * t
            for yy in range(int(y - r - 1), int(y + r + 2)):
                for xx in range(int(x - r - 1), int(x + r + 2)):
                    if (xx - x) ** 2 + (yy - y) ** 2 <= r * r + 0.25:
                        body[(xx, yy)] = min(body.get((xx, yy), 1.0), t)
        acc += length
    rim = {(x + dx, y + dy) for (x, y) in body for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))} - set(body)
    for (x, y) in rim - set(dark):
        face_darken(img, cell, x, y - off, 0.6)
    for (x, y) in body:
        if (x + 1, y + 1) not in body and (x + 1, y + 1) not in rim:
            face_darken(img, cell, x + 1, y + 1 - off, 0.75)
    for (x, y), t in body.items():
        if (x, y + 1) not in body:
            c = TENTACLE[2]
        elif (x, y - 1) not in body or (x - 1, y) not in body:
            c = TENTACLE[1]
        elif (x + 1, y) not in body:
            c = TENTACLE[2]
        else:
            c = TENTACLE[0]
            if (x, y + 2) not in body and (x, y - 2) in body and ihash(key, 'sucker', x, y) % 3 == 0:
                c = TENTACLE[3]
        if (x, y) in dark:
            c = shade(c, 0.4 if dark[(x, y)] else 0.66)
        put(img, cell, x, y - off, c)


def wound(img, cell, off, cx, cy, rx, ry, key):
    """A hole torn through the wall: a jagged dark void, its wet flesh lining, a torn rim, the broken face lit along
    its lower lip and shadowed along the top, hairline cracks running off it. Returns the hole's cells (stack rows),
    True for the void, False for its lining, for the tentacles coming out of it."""
    hole = {}
    for k in range(5):
        a = 2 * math.pi * (k + ihash(key, 'ca', k) % 100 / 160) / 5
        n = int(rx + 2 + ihash(key, 'cl', k) % 3)
        for s in range(int(min(rx, ry)), n):
            x = int(round(cx + math.cos(a) * s * rx / max(rx, ry) * 1.15))
            y = int(round(cy + math.sin(a) * s * ry / max(rx, ry)))
            face_darken(img, cell, x, y - off, CRACK[0])
            face_lighten(img, cell, x, y + 1 - off, 1.12)
    for y in range(int(cy - ry - 2), int(cy + ry + 3)):
        for x in range(int(cx - rx - 2), int(cx + rx + 3)):
            r = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
            jag = 0.8 + 0.35 * (ihash(key, 'jag', x // 2, y) % 4) / 3
            if r <= jag * 0.55:
                put(img, cell, x, y - off, WOUND[0])
                hole[(x, y)] = True
            elif r <= jag * 0.8:
                put(img, cell, x, y - off, WOUND[1])
                hole[(x, y)] = False
            elif r <= jag:
                put(img, cell, x, y - off, WOUND[2])
            elif r <= jag + 0.55:
                if y > cy:
                    face_lighten(img, cell, x, y - off, 1.22)
                else:
                    face_darken(img, cell, x, y - off, 0.72)
    return hole


def tentacle_burst(img, cell, size):
    """A tentacle broken out through the wall: `small` a fist-sized hole, one arm curling out of it and down;
    `medium` a wider rupture, three arms groping out over the face; `large` a gaping rupture high on the wall, thick
    arms spilling out of it — two cells on a tall wall (`decor.continueDown`), the arms reaching on down the face
    under it to curl on the floor line. The hole tears through whatever the wall is, so it reads on any material."""
    off = _stacked(cell)
    if size == 'small':
        hole = wound(img, cell, off, 6.5, 10.5, 3.2, 2.5, 'tb-s')
        tentacle(img, cell, off, [(7.5, 10.8), (9.5, 10.2), (11.5, 10.8)] + _curl(12, 12.8, 1.8, -1.6, 0.85, 8), 1.7, 0.5, 'tb-s1', hole)
        tentacle(img, cell, off, [(5.5, 11.5), (4, 13), (3.2, 14.6)], 0.9, 0.4, 'tb-s2', hole)
    elif size == 'medium':
        hole = wound(img, cell, off, 7.5, 10.5, 4.6, 3.1, 'tb-m')
        tentacle(img, cell, off, [(9, 10.5), (11.5, 9.4), (13.2, 9.8)] + _curl(13.2, 12, 1.7, -1.4, 0.9, 8), 2.0, 0.5, 'tb-m1', hole)
        tentacle(img, cell, off, [(6.5, 11.5), (5, 13), (4.4, 14.4), (6.2, 14.8)], 1.8, 0.5, 'tb-m2', hole)
        tentacle(img, cell, off, [(6.5, 9.8), (4, 8.2), (2.2, 8.6)] + _curl(2.2, 10.2, 1.2, -1.6, -0.8, 6), 1.3, 0.5, 'tb-m3', hole)
    else:
        hole = wound(img, cell, off, 8, 11, 6.2, 3.9, 'tb-l')
        tentacle(img, cell, off, [(6.5, 12), (4.5, 15), (3.5, 19), (3.5, 25), (5, 28.5), (7.5, 29)] + _curl(8.2, 27.4, 1.4, 1.6, -0.8, 6), 2.7, 0.6, 'tb-l1', hole)
        tentacle(img, cell, off, [(9.5, 12), (11.5, 14), (12.5, 17.5)] + _curl(11.2, 20, 2.4, -0.6, 0.9, 10), 2.3, 0.5, 'tb-l2', hole)
        tentacle(img, cell, off, [(10.5, 9.8), (12.8, 8.3), (14.5, 8.8)] + _curl(14, 10.6, 1.2, -1.2, 0.7, 6), 1.5, 0.5, 'tb-l3', hole)
        tentacle(img, cell, off, [(5.5, 9.8), (3.2, 8.6), (1.5, 9.6), (1.2, 12)], 1.4, 0.5, 'tb-l4', hole)


def biomass_corner(img, cell, side):
    """Biomass climbing a wall's corner: a lumpy column of wet flesh hugging the `west` / `east` edge, thin at the
    wall top and swelling toward the floor, veins reaching out over the face from it, a bruised halo, glistening
    nodules. On a tall wall the face cell under it carries the column on down, widest at the foot."""
    off = _stacked(cell)
    flesh, wet, vein, glint = BIOMASS

    def at(x):
        return x if side == 'west' else T - 1 - x

    for Y in range(6, 31):
        w = 2 + (Y - 6) * 0.45 if Y < 16 else 6.5 + (Y - 16) * 0.12
        w += (ihash('bc-edge', Y // 2) % 3) - 1
        for x in range(0, int(w) + 3):
            if x < w - 1:
                c = wet if (x == int(w) - 2 and ihash('bc-wet', Y) % 2) else vein if ihash('bc-fold', x, Y) % 9 == 0 else flesh
                put(img, cell, at(x), Y - off, c)
            elif x < w:
                put(img, cell, at(x), Y - off, vein)
            else:
                glow_tint(img, cell, at(x), Y - off, vein, 0.32 - 0.1 * (x - w))
    for k, (Y0, length) in enumerate(((8, 5), (12, 6), (19, 6), (25, 5))):
        x = int(2 + (Y0 - 6) * 0.45 if Y0 < 16 else 6.5 + (Y0 - 16) * 0.12)
        Y = Y0
        for s in range(length):
            x += 1
            if ihash('bc-v', k, s) % 3 == 0:
                Y += 1 if ihash('bc-d', k, s) % 2 else -1
            put(img, cell, at(x), Y - off, vein)
            glow_tint(img, cell, at(x), Y + 1 - off, vein, 0.25)
        put(img, cell, at(x), Y - off, flesh)
    for Y, x in ((9, 1), (14, 3), (21, 4), (28, 5)):
        put(img, cell, at(x), Y - off, glint)


def ooze_drip(img, cell):
    """Mucus oozing from under the cap: wet beads of it clinging along the face top, translucent drips running down
    from them, swelling to a bead at their ends, a damp dark streak beside each; on a tall wall two long drips run
    on down the face under it."""
    off = _stacked(cell)
    drips = [(2, 3, 1), (4, 22, 2), (8, 6, 2), (11, 18, 1), (14, 4, 1)]
    for x in range(T):
        if ihash('oz-crust', x // 2) % 3:
            glow_tint(img, cell, x, 6 - off, OOZE[0], 0.7)
            if ihash('oz-c3', x) % 2:
                glow_tint(img, cell, x, 7 - off, OOZE[2], 0.45)
    for x, length, w in drips:
        end = 6 + length
        for Y in range(6, end + 1):
            wob = w + (1 if ihash('oz-wob', x, Y // 3) % 4 == 0 else 0)
            for dx in range(wob):
                glow_tint(img, cell, x + dx, Y - off, OOZE[1] if dx == 0 and Y % 4 == 1 else OOZE[0], 0.55)
            face_darken(img, cell, x + wob, Y - off, 0.84)
        for dx in range(-1, w + 1):
            glow_tint(img, cell, x + dx, end - off, OOZE[0], 0.7)
            glow_tint(img, cell, x + dx, end + 1 - off, OOZE[2], 0.6 if 0 <= dx < w else 0.3)
        put(img, cell, x, end - off, OOZE[1])


def pustule_wall(img, cell):
    """A cluster of swollen pustules on a patch of flesh grown over the wall: a lumpy membrane, seven blisters of
    yellowed pus with a wet glint, their bruised bases, one burst and dribbling down the wall."""
    flesh, wet, vein, glint = BIOMASS
    cx, cy = 7.5, 11
    for y in range(6, 16):
        for x in range(T):
            r = ((x - cx) / 6) ** 2 + ((y - cy) / 3.6) ** 2
            edge = 0.75 + 0.4 * (ihash('pw-edge', x // 2, y) % 4) / 3
            if r <= edge:
                put(img, cell, x, y, vein if r > edge * 0.82 else wet if ihash('pw-w', x, y) % 6 == 0 else flesh)
            elif r <= edge + 0.8:
                glow_tint(img, cell, x, y, vein, 0.3)
    for k, (px, py, pr) in enumerate(((4, 10, 1.5), (7, 9, 1.2), (10, 10.5, 1.7), (5.5, 13, 1.1), (9, 13, 1.3), (12.5, 12.5, 1), (2.5, 12, 0.8))):
        for y in range(int(py - 2), int(py + 3)):
            for x in range(int(px - 2), int(px + 3)):
                d = (x - px) ** 2 + (y - py) ** 2
                if d <= pr * pr + 0.3:
                    c = PUS[1] if (x < px and y < py and d < 0.9) else PUS[2] if y > py + pr * 0.5 else PUS[0]
                    if k == 2 and d < 0.8:
                        c = WOUND[1]
                    put(img, cell, x, y, c)
                elif d <= (pr + 0.9) ** 2:
                    put(img, cell, x, y, PUS[2])
    for y in range(12, 16):
        put(img, cell, 10, y, OOZE[0] if y < 15 else OOZE[2])


def vein_spread(img, cell):
    """Pulsing veins spread over the wall: a swollen trunk crossing the face from edge to edge (meeting its
    neighbour's, so a run of them reads as one network radiating along the wall), branches forking off it up and
    down, swollen pulse nodes glowing hot along them; on a tall wall the down branches run on to the floor."""
    off = _stacked(cell)
    flesh, wet, vein, glint = BIOMASS

    def node(x, Y):
        glow_tint(img, cell, x - 1, Y - off, PULSE[0], 0.35)
        glow_tint(img, cell, x + 1, Y - off, PULSE[0], 0.35)
        glow_tint(img, cell, x, Y - 1 - off, PULSE[0], 0.35)
        put(img, cell, x, Y - off, PULSE[1])
        put(img, cell, x, Y + 1 - off, PULSE[0])

    trunk = {x: 9 + int(round(1.4 * math.sin(2 * math.pi * x / T))) for x in range(T)}
    for x, Y in trunk.items():
        put(img, cell, x, Y - off, vein)
        put(img, cell, x, Y + 1 - off, vein)
        put(img, cell, x, Y - 1 - off, wet if x % 3 else flesh)
        glow_tint(img, cell, x, Y + 2 - off, PULSE[0], 0.18)
    for k, (x0, dy, length) in enumerate(((3, 1, 21), (7, -1, 3), (9, 1, 5), (12, 1, 17), (14, -1, 3))):
        x, Y = x0, trunk[x0] + (2 if dy > 0 else -2)
        for s in range(length):
            put(img, cell, x, Y - off, vein)
            glow_tint(img, cell, x + 1, Y - off, PULSE[0], 0.2)
            Y += dy
            if ihash('vs-walk', k, s) % 3 == 0:
                x = max(1, min(T - 2, x + (1 if ihash('vs-dir', k, s) % 2 else -1)))
            if Y < 6:
                break
        if Y - dy > 15:
            for dx in (-1, 1):
                put(img, cell, x + dx, Y - dy - off, vein)
    for x, Y in ((5, trunk[5]), (11, trunk[11]), (3, 17), (12, 24)):
        node(x, Y)

# Boss lair ("brain hub", Level 4): the boss-controlled shutter doors and the glowing veins radiating from the pool.
BOSS_STEEL = [(74, 72, 70), (110, 106, 98), (42, 40, 42), (140, 134, 122), (22, 20, 24), (88, 84, 78)]  # plate, lit edge, shadow, rivet, the seal, slat body
BOSS_RUST = [(118, 72, 50), (86, 52, 38)]  # rust bloom, its dark core
BOSS_EYE = [(222, 52, 46), (255, 196, 164), (34, 12, 18), (196, 255, 140)]  # lit red iris, its hot core, the pupil slit, a sludge-green iris
BOSS_DARK = [(10, 8, 12), (22, 18, 24), (40, 46, 40)]  # the dark under a half-closed shutter, its dim upper rim, the wet floor glint


def _boss_flesh(gx, Y, key):
    """Flesh gripping a boss door's jambs and lintel, in the door's own 48-wide stacked coordinates: a lumpy column
    up each jamb (swelling toward the floor), a mass over the lintel's middle round the eye. Returns 0 (none),
    1 (flesh), 2 (its rim)."""
    w = 3.2 + (Y - 6) * 0.12 + 1.6 * math.sin(Y * 0.55 + (0 if gx < 24 else 2.1)) + (ihash(key, 'bf', gx < 24, Y // 2) % 3) * 0.5
    d = gx - 1 if gx < 24 else 46 - gx
    if 6 <= Y <= 30 and d < w:
        return 2 if d >= w - 1 else 1
    r = ((gx - 23.5) / 7.5) ** 2 + ((Y - 7.5) / 3.4) ** 2
    jag = 0.85 + 0.3 * (ihash(key, 'bl', gx // 2) % 3) / 2
    if 6 <= Y and r <= jag:
        return 2 if r > jag * 0.72 else 1
    return 0


def boss_door(img, cell, part, seed, state):
    """One third of the boss lair's riveted shutter door, three cells wide and two tall (a network face START and
    the face END under it via `decor.continueDownMass`): a heavy corroded steel surround, the shutter of riveted
    slats running in it, a rusted toothed bottom bar, and flesh gripping it — a lumpy column up each jamb, veins
    reaching off it over the slats, a mass over the lintel round the lidded EYE that works the door (the brain's
    own). `sealed`: the shutter down on its floor seal, the eye lit red. `half`: stopped half down, the dark of the
    passage under its bar, strands of flesh hung off the teeth, the eye sludge-green. Art only — the open state is
    the `boss_door_open` jambs round a slot (a network `doorTrim`)."""
    off = stacked(cell)
    g0 = {'west': 0, 'middle': 16, 'east': 32}[part]
    half = state == 'half'
    bar = 19 if half else 29
    key = ('boss_door', state)

    def colour(gx, Y):
        if not (1 <= gx <= 46 and 6 <= Y <= 30):
            return None
        if Y == 30:
            return BOSS_STEEL[4]
        if Y == 6 or gx in (1, 46):
            return BOSS_STEEL[2]
        if Y <= 9 or gx <= 4 or gx >= 43:  # the surround
            if Y == 9 or gx in (4, 43):
                return BOSS_STEEL[2]
            if (Y == 7 and gx % 4 == 2) or (gx in (2, 45) and Y % 4 == 0):
                return BOSS_STEEL[3]
            if ihash(key, 'rust', gx // 2, Y // 2) % 7 == 0:
                return BOSS_RUST[0]
            return BOSS_STEEL[1] if Y == 7 and gx % 4 == 3 else BOSS_STEEL[0]
        # the shutter, gx 5..42, Y 10..bar
        if Y > bar:
            if Y == bar + 1:
                return BOSS_DARK[1]
            return BOSS_DARK[2] if Y == 29 and ihash(key, 'glint', gx) % 4 == 0 else BOSS_DARK[0]
        if Y >= bar - 1:  # the toothed bottom bar
            if Y == bar and gx % 3 == 1:
                return BOSS_STEEL[2]
            return BOSS_RUST[1] if ihash(key, 'barrust', gx // 3) % 3 == 0 else BOSS_STEEL[2] if Y == bar else BOSS_STEEL[1]
        s = (Y - 10) % 3
        if s == 0:
            c = BOSS_STEEL[1]
        elif s == 2:
            c = BOSS_STEEL[2]
        else:
            c = BOSS_STEEL[3] if gx in (6, 41) or gx % 8 == 2 else BOSS_STEEL[5]
        if s != 2 and ihash(key, 'srust', gx // 3, (Y - 10) // 3) % 9 == 0:
            c = BOSS_RUST[0] if s == 1 else BOSS_RUST[1]
        return c

    canvas = {}
    for Y in range(6, 31):
        for gx in range(48):
            c = colour(gx, Y)
            if c is not None:
                canvas[(gx, Y)] = c
    # Veins reaching off the jamb flesh over the slats, a swollen node on each.
    for k, (Y0, side, length) in enumerate(((12, 0, 9), (17, 1, 8), (23, 0, 7), (14, 1, 11), (26, 1, 6))):
        if Y0 > bar - 2:
            continue
        gx = 8 if side == 0 else 39
        Y = Y0
        for s in range(length):
            gx += 1 if side == 0 else -1
            if ihash(key, 'vw', k, s) % 3 == 0:
                Y = max(10, min(bar - 2, Y + (1 if ihash(key, 'vd', k, s) % 2 else -1)))
            canvas[(gx, Y)] = BIOMASS[2]
            if (gx, Y + 1) in canvas:
                canvas[(gx, Y + 1)] = _mix(canvas[(gx, Y + 1)], PULSE[0], 0.3)
        canvas[(gx, Y)] = PULSE[1]
    # The flesh grip, its shadow cast on the steel down and east of it.
    flesh = {p: f for p, f in ((p, _boss_flesh(p[0], p[1], key)) for p in list(canvas)) if f}
    for (gx, Y) in flesh:
        for n in ((gx + 1, Y + 1), (gx + 1, Y)):
            if n in canvas and n not in flesh:
                canvas[n] = shade(canvas[n], 0.62)
    for (gx, Y), f in flesh.items():
        if f == 2:
            c = BIOMASS[2]
        elif (gx, Y - 1) not in flesh or (gx - 1, Y) not in flesh:
            c = BIOMASS[1]
        else:
            c = BIOMASS[3] if ihash(key, 'glint', gx, Y) % 23 == 0 else BIOMASS[2] if ihash(key, 'fold', gx, Y) % 11 == 0 else BIOMASS[0]
        canvas[(gx, Y)] = c
    # The eye in the lintel mass: lids, the iris lit by state, a slit pupil.
    iris = SLUDGE[0] if half else BOSS_EYE[0]
    for gx in range(19, 29):
        for Y in range(6, 11):
            r = ((gx - 23.5) / 4.6) ** 2 + ((Y - 8) / 2.2) ** 2
            if r <= 1:
                if r > 0.62:
                    c = BIOMASS[2] if Y > 8 else BIOMASS[1]
                elif gx in (23, 24):
                    c = BOSS_EYE[2]
                elif r < 0.25 and Y == 7:
                    c = BOSS_EYE[1] if not half else SLUDGE[1]
                else:
                    c = iris
                canvas[(gx, Y)] = c
            elif r <= 2.2 and (gx, Y) in canvas:
                canvas[(gx, Y)] = _mix(canvas[(gx, Y)], iris, 0.3 * (2.2 - r))
    # Strands of flesh hung off the half-shut bar into the dark.
    if half:
        for gx, length in ((11, 4), (17, 7), (26, 3), (33, 6), (38, 4)):
            for Y in range(bar + 1, bar + 1 + length):
                canvas[(gx, Y)] = OOZE[0] if Y == bar + length else BIOMASS[2] if Y > bar + 2 else BIOMASS[0]
    for y in range(T):
        Y = y + off
        for x in range(T):
            c = canvas.get((g0 + x, Y))
            if c is not None:
                put(img, cell, x, y, c)


def boss_door_open(img, cell, seed):
    """The boss door wound open, as the jamb either side of a slot (a network `doorTrim`; the face END under it via
    `decor.continueDownMass`): the dark gap at the opening's edge, the shutter's guide channel, a riveted corroded
    jamb plate, the shutter's toothed bottom bar showing under the lintel where it rolled up, a diamond kick plate,
    and flesh gripping the jamb — a lumpy column swelling toward the floor, a vein down it with pulse nodes. West of
    the slot (`_east`) a small lidded eye watches the opening from the jamb flesh."""
    off = _stacked(cell)
    hinge_side = 'east' in cell.name
    cols = sorted([x for x in range(T) if face_span(cell, x)], reverse=hinge_side)
    key = ('boss_door_open', hinge_side)

    def colour(k, Y):
        if k == 0:
            return BOSS_STEEL[4]
        if Y <= 10 and k <= 11:  # the lintel and the rolled-up bar's teeth under it
            if Y == 6:
                return BOSS_STEEL[1]
            if Y == 10:
                return BOSS_STEEL[2] if k % 3 == 1 else 'dark'
            if Y == 9:
                return BOSS_RUST[1] if ihash(key, 'tr', k // 3) % 3 == 0 else BOSS_STEEL[2]
            return BOSS_STEEL[3] if Y == 7 and k % 4 == 2 else BOSS_STEEL[0]
        if Y >= 26 and k <= 8:  # the kick plate
            if Y == 26:
                return BOSS_STEEL[1]
            if Y == 30:
                return BOSS_STEEL[4]
            return BOSS_STEEL[3] if (k + Y) % 3 == 0 else BOSS_STEEL[2] if (k - Y) % 3 == 0 else BOSS_STEEL[0]
        if k in (1, 2):  # the guide channel
            return BOSS_STEEL[2] if k == 1 else BOSS_STEEL[1] if Y % 6 else BOSS_STEEL[3]
        if k <= 6:
            if k == 5 and Y % 4 == 1:
                return BOSS_STEEL[3]
            if ihash(key, 'rust', k // 2, Y // 2) % 6 == 0:
                return BOSS_RUST[0]
            return BOSS_STEEL[1] if k == 3 else BOSS_STEEL[0]
        if k == 7:
            return 'dark'
        return None

    for y in range(T):
        Y = y + off
        if Y < 6:
            continue
        for k, x in enumerate(cols):
            c = colour(k, Y)
            if c == 'dark':
                face_darken(img, cell, x, y, 0.7)
            elif c:
                put(img, cell, x, y, c)
    # The flesh grip up the jamb plate, the vein down it.
    for y in range(T):
        Y = y + off
        if Y < 8 or Y > 29:
            continue
        lo = 4 + int(1.2 * math.sin(Y * 0.6) + ihash(key, 'lo', Y // 3) % 2)
        hi = 7 + int((Y - 8) * 0.12 + 1.4 * math.sin(Y * 0.45 + 1) + ihash(key, 'hi', Y // 2) % 2)
        for k in range(lo, hi + 1):
            if k >= len(cols):
                continue
            c = BIOMASS[2] if k in (lo, hi) else BIOMASS[1] if k == lo + 1 else BIOMASS[0]
            put(img, cell, cols[k], y, c)
        if hi + 1 < len(cols):
            face_darken(img, cell, cols[hi + 1], y, 0.66)
        vk = (lo + hi) // 2
        if vk < len(cols):
            put(img, cell, cols[vk], y, PULSE[1] if Y % 7 == 3 else BIOMASS[2])
    if hinge_side and not off:
        for k, Y, c in ((5, 13, BIOMASS[1]), (6, 13, BIOMASS[1]), (7, 13, BIOMASS[1]), (4, 14, BIOMASS[2]),
                        (5, 14, BOSS_EYE[0]), (6, 14, BOSS_EYE[2]), (7, 14, BOSS_EYE[0]), (8, 14, BIOMASS[2]),
                        (5, 15, BIOMASS[2]), (6, 15, BIOMASS[2]), (7, 15, BIOMASS[2])):
            put(img, cell, cols[k], Y, c)


def vein_radiate(img, cell, awakened):
    """Heavy glowing veins radiating along a wall from the lair's sludge pool, heavier than `vein_spread`: two
    swollen trunks crossing the face edge to edge at fixed rows (so a network `strips` run reads as one network
    pulsing round the arena), each lit down its core with the pool's radioactive glow, thick branches forking off
    up to the cap and down the face (on to the floor line on the face END under it, `decor.continueDownMass`),
    glowing nodes along them haloed green on the wall. At a wall end (`_west` / `_east`) the trunks gather into a
    knot of flesh hugging the corner. `awakened`: the boss roused — the cores lit hot, the halos wide, the nodes
    swollen and bursting with light."""
    off = _stacked(cell)
    flesh, wet, vein, glint = BIOMASS
    glow, hot, dim = SLUDGE[0], SLUDGE[1], SLUDGE[2]
    halo = 0.5 if awakened else 0.28

    def px(x, Y, c):
        put(img, cell, x, Y - off, c)

    def tint(x, Y, c, a):
        glow_tint(img, cell, x, Y - off, c, a)

    for x in range(-1, T + 1):
        for Y in range(6, 31):
            near = min(abs(Y - (9.5 + 1.5 * math.sin(2 * math.pi * x / T))), abs(Y - (13.5 + math.cos(2 * math.pi * x / T))))
            if 2 < near < 4.5:
                tint(x, Y, dim, (halo * 0.5) * (4.5 - near) / 2.5)
    for k, (base, amp, fn, thick) in enumerate(((9.5, 1.5, math.sin, 3), (13.5, 1.0, math.cos, 2))):
        for x in range(T):
            Yc = int(round(base + amp * fn(2 * math.pi * x / T)))
            for dy in range(thick):
                Y = Yc + dy - thick // 2
                if dy == 0:
                    c = wet
                elif dy == thick - 1:
                    c = vein
                else:
                    c = hot if awakened and x % 4 else glow if awakened or x % 3 == 0 else flesh
                px(x, Y, c)
            px(x, Yc + thick - thick // 2, shade(vein, 0.7))
            if thick == 2:
                px(x, Yc, glow if awakened and x % 3 else wet)
    for k, (x0, dy, length) in enumerate(((2, 1, 19), (5, -1, 3), (8, 1, 6), (11, 1, 18), (13, -1, 4), (6, 1, 12))):
        x, Y = x0, (11 if dy > 0 else 8) + (4 if dy > 0 and k != 2 else 0)
        for s in range(length):
            px(x, Y, vein)
            if s < length // 2:
                px(x + 1, Y, flesh)
            tint(x - 1, Y, glow, halo * 0.5)
            Y += dy
            if ihash('vr-walk', k, s) % 3 == 0:
                x = max(1, min(T - 2, x + (1 if ihash('vr-dir', k, s) % 2 else -1)))
            if Y < 6 or Y > 29:
                break
    nodes = ((4, 10), (12, 9), (8, 14), (3, 20), (12, 26), (6, 24))
    for k, (x, Y) in enumerate(nodes):
        r = 2 if awakened else 1
        for dy in range(-r - 1, r + 2):
            for dx in range(-r - 1, r + 2):
                d = (dx * dx + dy * dy) ** 0.5
                if d <= r:
                    px(x + dx, Y + dy, hot if d < r * 0.6 else glow)
                elif d <= r + 1.5:
                    tint(x + dx, Y + dy, glow, halo)
    for side in ('west', 'east'):
        if not cell.name.endswith('_' + side) or cell.name.startswith('face_end'):
            continue
        at = (lambda x: x) if side == 'west' else (lambda x: T - 1 - x)
        for Y in range(6, 16):
            w = 3 + 1.5 * math.sin(Y * 0.8) + (2 if 8 <= Y <= 15 else 0)
            for x in range(1, int(w) + 2):
                c = vein if x >= w else wet if x == 1 else glint if ihash('vr-knot', side, x, Y) % 17 == 0 else flesh
                px(at(x), Y, c)
            tint(at(int(w) + 2), Y, glow, halo * 0.7)
        px(at(3), 11, hot)
        px(at(3), 12, glow)

SEWER_GRATE = [(70, 68, 66), (118, 114, 106), (126, 82, 54), (20, 18, 20)]  # bar, its glint, rust, the frame's shadow gap
CULVERT = [(9, 9, 11), (20, 20, 22), (40, 50, 46), (86, 106, 98)]  # pitch dark, its dim lip, the wet floor beyond, a glint
ARCH_RING = [(132, 92, 70), (104, 70, 54), (56, 42, 36)]  # arch-ring brick lit, body, joint
SEWER_WATER = [(84, 104, 98), (150, 172, 160), (52, 64, 58)]  # trickle, glint, wet dark
SEWER_SLIME = [(78, 96, 50), (110, 132, 66), (50, 62, 34)]  # slime, its sheen, the dark crust
OUTFALL = [(134, 132, 124), (106, 104, 98), (72, 70, 66)]  # concrete pipe rim lit, body, shadow
RUNG = [(112, 72, 50), (152, 102, 68), (44, 32, 26)]  # rusted iron rung, its lit top, the socket
WATER_MAIN = [(72, 74, 72), (112, 114, 108), (46, 46, 44), (32, 30, 28)]  # cast iron, lit top, shadow, strap
SEWER_LETTERS = {**DIGITS, 'S': ('###', '#..', '###', '..#', '###'), 'D': ('##.', '#.#', '#.#', '#.#', '##.'),
                 'M': ('#.#', '###', '#.#', '#.#', '#.#'), 'L': ('#..', '#..', '#..', '#..', '###')}


def grate_gate(img, cell, seed, state):
    """A barred iron grate gate over a dark culvert opening in the tunnel wall: a round-headed opening under a brick
    arch ring and its stone keystone, the pitch dark of the drain beyond (its wet floor catching a glint at the foot),
    a flat-bar frame and four bars on cross rails, rust blooming at their feet. Two cells tall on a tall wall
    (`decor.continueDown` / `continueDownMass`: the head on the run / face START, the lower bars and the bottom rail
    on the `face_end`); on a 1-high run the bars run down to the floor. `locked`: a chain wrapped through the bars, a
    brass padlock hanging off it. `pried`: the middle bars wrenched apart into a crawl gap, scraped bright where the
    crowbar bit, the lock rail snapped, a bar sheared off at its foot."""
    off = _stacked(cell)
    pried = state == 'pried'
    foot = 30 if off else 15

    def opening(Y):
        return (5, 10) if Y == 7 else (4, 11) if Y == 8 else (3, 12)

    def bend(Y):
        return 2 if 14 <= Y <= 19 else 1 if 11 <= Y <= 22 else 0

    for y in range(T):
        Y = y + off
        if Y < 6:
            continue
        if Y == 6:
            for x in range(4, 12):
                put(img, cell, x, y, SG_STONE[0] if x in (7, 8) else ARCH_RING[x % 2])
            continue
        a, b = opening(Y)
        for x in range(a, b + 1):
            put(img, cell, x, y, CULVERT[1] if Y == 7 or (Y == 8 and x in (a, b)) else CULVERT[0])
            if off and Y in (foot - 2, foot - 1) or not off and cell.name.startswith('wall_run_north') and Y == foot:
                put(img, cell, x, y, CULVERT[3] if ihash('glint', seed, x) % 5 == 0 else CULVERT[2])
        for x in (a - 1, b + 1):
            put(img, cell, x, y, ARCH_RING[2] if (Y + x) % 4 == 0 else ARCH_RING[0] if x < a else ARCH_RING[1])
        if Y >= 8:
            face_darken(img, cell, b + 2, y, 0.78)
    bars = (4, 6, 9, 11)
    for y in range(T):
        Y = y + off
        if Y < 8:
            continue
        for k, bx in enumerate(bars):
            x = bx
            if pried and k in (1, 2):
                x += -bend(Y) if k == 1 else bend(Y)
                if k == 2 and off and Y >= foot - 4:
                    continue  # sheared off at its foot
            c = SEWER_GRATE[2] if Y >= foot - 1 - ihash('rust', seed, bx) % 2 else SEWER_GRATE[1] if Y % 5 == 0 else SEWER_GRATE[0]
            if pried and k in (1, 2) and bend(Y) == 2 and Y in (14, 19):
                c = CHAIN[1]  # scraped bright where the bar bent
            put(img, cell, x, y, c)
        for fx in (3, 12):
            if Y >= 9:
                put(img, cell, fx, y, SEWER_GRATE[0])
        for ry in ((11, 15) if not off else (22, foot)):
            if Y == ry:
                for x in range(3, 13):
                    if pried and ry == 15 and x in (7, 8):
                        continue
                    put(img, cell, x, y, SEWER_GRATE[1] if x % 3 == 0 else SEWER_GRATE[0])
    if state == 'locked' and not off:
        for x in range(4, 12):
            put(img, cell, x, 12 + x % 2, CHAIN[1] if x % 2 else CHAIN[0])
        put(img, cell, 7, 13, CHAIN[1])
        put(img, cell, 8, 13, CHAIN[1])
        for y in (14, 15):
            for x in (6, 7, 8, 9):
                put(img, cell, x, y, PADLOCK[1] if y == 15 or x == 9 else PADLOCK[0])
    if pried and not off:
        put(img, cell, 6, 14, SEWER_GRATE[1])  # the snapped rail's bent ends
        put(img, cell, 9, 14, SEWER_GRATE[1])


def grate_gate_open(img, cell):
    """The grate gate swung open, as the jamb either side of a tunnel slot (a network `doorTrim`, like
    `bulkhead_frame`; the face END under it via `decor.continueDownMass`): a dark gap at the opening's edge, the
    flat-bar iron frame, a dressed stone impost block under the face top where the slot's arch springs. West of the
    slot (`_east`) the barred leaf folded back flat against the brick on two hinge knuckles, its shadow between the
    bars; east of it (`_west`) the latch keeper and a loose chain hanging off it, the padlock gone. On a one-cell
    wall stub (a pier's face) the stub is a frame post, edged both sides."""
    off = _stacked(cell)
    foot = 30 if off else 15
    cols = [x for x in range(T) if face_span(cell, x)]
    if cell.name.startswith('pier'):
        for y in range(T):
            Y = y + off
            if Y < 6:
                continue
            for i, x in enumerate(cols):
                k = min(i, len(cols) - 1 - i)
                if Y in (6, 7) and k >= 1:
                    put(img, cell, x, y, SG_STONE[0] if Y == 6 else SG_STONE[1])
                elif k == 0:
                    put(img, cell, x, y, SEWER_GRATE[3])
                elif k in (1, 2):
                    put(img, cell, x, y, SEWER_GRATE[1] if k == 1 and Y % 5 == 0 else SEWER_GRATE[0])
                elif k == 3:
                    face_darken(img, cell, x, y, 0.8)
        return
    hinge_side = 'east' in cell.name
    cols = sorted(cols, reverse=hinge_side)
    for y in range(T):
        Y = y + off
        if Y < 6:
            continue
        for k, x in enumerate(cols):
            if k == 0:
                put(img, cell, x, y, SEWER_GRATE[3])
            elif Y in (6, 7) and k <= 5:
                put(img, cell, x, y, SG_STONE[2] if k == 5 else SG_STONE[0] if Y == 6 else SG_STONE[1])
            elif Y == 8 and k <= 5:
                face_darken(img, cell, x, y, 0.72)
            elif k in (1, 2):
                put(img, cell, x, y, SEWER_GRATE[1] if k == 1 and Y % 5 == 0 else SEWER_GRATE[0])
            elif k == 3:
                face_darken(img, cell, x, y, 0.8)
            elif hinge_side and 4 <= k <= 11 and 9 <= Y <= (foot - 1 if off else 15):
                rail = Y in (9, 19) or off and Y == foot - 1
                if rail or k in (4, 6, 8, 11):
                    c = SEWER_GRATE[2] if off and Y >= foot - 2 else SEWER_GRATE[1] if rail and k % 3 == 0 else SEWER_GRATE[0]
                    put(img, cell, x, y, c)
                elif k in (5, 7, 9):
                    face_darken(img, cell, x, y, 0.82)  # the bars' shadow on the brick
    if hinge_side:
        for Y0 in (11, 25):
            for Y in (Y0, Y0 + 1):
                if Y - off in range(T):
                    for k in (2, 3, 4):
                        put(img, cell, cols[k], Y - off, CHAIN[1] if Y == Y0 else CHAIN[2])
    else:
        for Y in range(12, 15):  # the latch keeper
            if Y - off in range(T):
                for k in (3, 4, 5):
                    put(img, cell, cols[k], Y - off, CHAIN[1] if Y == 12 else SEWER_GRATE[0] if k == 5 else CHAIN[0])
        for Y in range(15, 23):  # the loose chain hanging off it
            if Y - off in range(T):
                put(img, cell, cols[4 + (Y // 2) % 2 * (1 if Y > 19 else 0)], Y - off, CHAIN[1] if Y % 2 else CHAIN[2])


def wet_trickle(img, cell, x, y, Y, seed):
    """One row of a water trickle down the brick at column x: the thin bright stream, wet dark brick either side,
    slime beading along its edges."""
    for dx, k in ((-2, 0.88), (-1, 0.78), (1, 0.78), (2, 0.88)):
        face_darken(img, cell, x + dx, y, k)
        if abs(dx) == 1 and ihash('slick', seed, Y, dx) % 4 == 0:
            put(img, cell, x + dx, y, SEWER_SLIME[0])
    put(img, cell, x, y, SEWER_WATER[1] if Y % 5 == 0 else SEWER_WATER[0])


def foot_splash(img, cell, x0, x1, seed):
    """Slime and a wet sheen spread along the foot of a tall wall where the water lands."""
    for x in range(x0, x1 + 1):
        for y in range(T):
            if cell.is_face_base(x, y):
                put(img, cell, x, y, SEWER_WATER[1] if ihash('sheen', seed, x) % 4 == 0 else SEWER_SLIME[0])
                if ihash('ooze', seed, x) % 2:
                    put(img, cell, x, y - 1, SEWER_SLIME[2])


def drip_pipe(img, cell, seed):
    """An old cast-iron drain stub poking out of the brick under the vault, a rusted flange round its dark mouth,
    dripping: a rust bloom spreading down from it, a thin trickle of water down the wall through a slick of slime,
    the brick wet either side. On a tall wall the trickle runs on down the `face_end` (`decor.continueDownMass`) to
    a splash of slime at the foot. Columns 0-1 and 14-15 are left alone so it joins its neighbours."""
    off = _stacked(cell)
    px = 7
    if not off:
        for Y in range(7, 11):
            for x in range(5, 11):
                if Y in (7, 10) and x in (5, 10):
                    continue
                if x in (7, 8) and Y in (8, 9):
                    c = CULVERT[0]
                elif Y == 7:
                    c = PIPE[1]
                elif Y == 10 or x == 10:
                    c = PIPE[2]
                else:
                    c = PIPE[0]
                put(img, cell, x, Y, c)
        put(img, cell, 6, 8, RUST)
        put(img, cell, 9, 9, RUST)
        for x in range(6, 11):
            face_darken(img, cell, x, 11, 0.72)
    for y in range(T):
        Y = y + off
        if Y < 11:
            continue
        if Y < 17:
            for x in range(px - 2, px + 3):
                glow_tint(img, cell, x, y, RUST, 0.4 * (1 - (Y - 11) / 6))
        wet_trickle(img, cell, px, y, Y, seed)
    if off:
        foot_splash(img, cell, 4, 11, seed)


def outfall_pipe(img, cell, seed):
    """A storm-drain outfall: a big concrete pipe mouth set in the brick, its rim lit along the top, the drain's
    dark throat inside, a sheet of water spilling over the lip and down the wall through a beard of slime. On a tall
    wall the fall runs on down the `face_end` (`decor.continueDown` / `continueDownMass`) to a slimed splash at the
    foot; on a 1-high run it pours off onto the floor."""
    off = _stacked(cell)
    cx, cy = 7.5, 11.5
    for y in range(T):
        Y = y + off
        for x in range(T):
            r = ((x - cx) ** 2 + (Y - cy) ** 2) ** 0.5
            if r < 3.4:
                put(img, cell, x, y, CULVERT[1] if r > 2.6 and Y < cy else CULVERT[0])
            elif r < 4.7:
                put(img, cell, x, y, OUTFALL[0] if Y < cy - 1.5 else OUTFALL[2] if Y > cy + 1.5 else OUTFALL[1])
            elif r < 5.6 and Y > cy:
                face_darken(img, cell, x, y, 0.8)
        if Y >= 14:
            for x in range(6, 10):
                put(img, cell, x, y, SEWER_WATER[1] if (x + Y) % 4 == 0 else SEWER_WATER[0] if x in (7, 8) else SEWER_WATER[2])
            if Y >= 16:
                for x in (4, 5, 10, 11):
                    if ihash('beard', seed, x, Y // 2) % 3 or Y < 19:
                        put(img, cell, x, y, SEWER_SLIME[2] if x in (4, 11) else SEWER_SLIME[0])
    if off:
        foot_splash(img, cell, 3, 12, seed)


def rusted_rungs(img, cell):
    """Rusted iron staple rungs set in the brick every five rows — a shaft's climb, its ladder long gone: each rung's
    lit top and body, its two legs sunk in dark sockets, the shadow under it, rust bleeding down the wall from the
    sockets. Two cells tall on a tall wall (`decor.continueDown` / `continueDownMass`)."""
    off = _stacked(cell)
    for Y0 in (9, 14, 19, 24, 29):
        for Y in range(Y0, Y0 + 6):
            y = Y - off
            if y not in range(T):
                continue
            if Y == Y0:
                for x in range(5, 11):
                    put(img, cell, x, y, RUNG[1])
            elif Y == Y0 + 1:
                for x in range(5, 11):
                    put(img, cell, x, y, RUNG[0])
            elif Y == Y0 + 2:
                for x in range(5, 11):
                    if x in (5, 10):
                        put(img, cell, x, y, RUNG[2])
                    else:
                        face_darken(img, cell, x, y, 0.74)
            else:
                for x in (5, 10):
                    glow_tint(img, cell, x, y, RUST, 0.5 - 0.15 * (Y - Y0 - 3))


def slime_streaks(img, cell, seed):
    """Green-brown slime oozing out of the vault's joints under the cap: a dark crust along the face top, streaks of
    slime of every length running down from it, a wet sheen on some, a bead at each tip. Columns 0-1 and 14-15 are
    left alone so a slimed piece still joins its neighbours."""
    bx0, bx1, by0, by1 = face_box(cell)
    for x in range(2, T - 2):
        if ihash('crust', seed, x) % 3:
            put(img, cell, x, by0, SEWER_SLIME[2])
        if ihash('ooze', seed, x) % 2:
            continue
        n = 4 + ihash('len', seed, x) % (by1 - by0 - 3)
        for y in range(by0, min(by0 + n, by1) + 1):
            tip = y == by0 + n
            put(img, cell, x, y, SEWER_SLIME[2] if tip else SEWER_SLIME[1] if ihash('sheen', seed, x, y) % 5 == 0 else SEWER_SLIME[0])
            if not tip:
                face_darken(img, cell, x + 1, y, 0.86)


def water_main(img, cell, leaking):
    """An old cast-iron water main along the tunnel's face top on strap brackets, a bell joint mid-cell; the same
    rows on both cell edges, so a run tiles edge to edge (a network `strips` run). A `_west` / `_east` wall end takes
    the main into the brick through a wall flange. Leaking: the joint weeping a trickle down the wall, rust under it."""
    west, east = cell.name.endswith('_west'), cell.name.endswith('_east')
    x0 = 4 if west else 0
    x1 = 11 if east else T - 1
    for x in range(x0, x1 + 1):
        put(img, cell, x, 8, WATER_MAIN[1])
        put(img, cell, x, 9, WATER_MAIN[0])
        put(img, cell, x, 10, WATER_MAIN[2])
        face_darken(img, cell, x, 11, 0.72)
    for sx in (2, 13):
        if x0 <= sx <= x1:
            for y in (7, 11):
                put(img, cell, sx, y, WATER_MAIN[3])
    for x in (7, 8):  # the bell joint
        for y in range(7, 12):
            put(img, cell, x, y, WATER_MAIN[1] if y == 7 else WATER_MAIN[2] if y == 11 else WATER_MAIN[0])
    if west or east:
        fx = (2, 3) if west else (12, 13)
        for x in fx:
            for y in range(6, 13):
                put(img, cell, x, y, WATER_MAIN[1] if x == fx[0] and west or x == fx[1] and east else WATER_MAIN[2])
    if leaking:
        for y in range(12, T):
            glow_tint(img, cell, 7, y, RUST, 0.35)
            wet_trickle(img, cell, 8, y, y, 0)


def sewer_stencil(img, cell, seed, line):
    """The sewer department's section stencil painted on the brick in faded white — SD (storm drain, the upper level)
    or ML (the main line under it) and a section number — a flow arrow under it, the paint flaked off the brick and
    overspray dusting round it."""
    paint = (198, 194, 174)
    text = ('SD' if line == 'storm' else 'ML') + str(1 + ihash('section', seed) % 4)
    for k, ch in enumerate(text):
        for r, row in enumerate(SEWER_LETTERS[ch]):
            for c, v in enumerate(row):
                if v == '#' and ihash('flake', seed, k, r, c) % 9:
                    put(img, cell, 2 + 4 * k + c, 7 + r, paint)
    east = ihash('flow', seed) % 2
    for x in range(3, 13):
        put(img, cell, x, 13, paint)
    tip = 13 if east else 2
    put(img, cell, tip, 13, paint)
    put(img, cell, tip - (1 if east else -1), 12, paint)
    put(img, cell, tip - (1 if east else -1), 14, paint)
    for y in range(6, 16):
        for x in range(2, 14):
            if cell.c[y, x] == FACE and ihash('spray', seed, x, y) % 11 == 0 and tuple(img[y, x][:3]) != paint:
                glow_tint(img, cell, x, y, paint, 0.3)


def void_breach(img, cell, seed):
    """A hole knocked through the tunnel's brick onto the dark beyond the torchlight: a ragged opening of pitch
    black, its lower rim catching the light, broken brick ends jutting round it, a shadow under it, crumbs of brick
    fallen down the wall."""
    cx, cy = 7.5, 11.0
    for y in range(T):
        for x in range(T):
            a = math.atan2(y - cy, x - cx)
            r = 3.0 + 0.9 * (ihash('rim', seed, int((a + math.pi) * 2)) % 3) / 2
            d = ((x - cx) ** 2 + ((y - cy) * 1.15) ** 2) ** 0.5
            if d < r - 0.7:
                put(img, cell, x, y, CULVERT[0])
            elif d < r:
                put(img, cell, x, y, CULVERT[1] if y < cy else ARCH_RING[1])
            elif d < r + 1.2:
                if ihash('brick-end', seed, x, y) % 3 == 0:
                    put(img, cell, x, y, ARCH_RING[0] if y <= cy else ARCH_RING[1])
                elif y > cy:
                    face_darken(img, cell, x, y, 0.78)
    for x in range(4, 12):
        if ihash('crumb', seed, x) % 3 == 0:
            put(img, cell, x, 15, ARCH_RING[1])


# St. Vesper's haunted church set.
GILT_LIT = (222, 194, 116)
CANVAS = [(46, 34, 38), (34, 24, 28), (66, 52, 50)]  # varnished dark ground, its gloom, the varnish glint
SITTER = {'h': (30, 22, 24), 'f': (170, 148, 126), 's': (122, 102, 92), 'c': (22, 16, 20), 'w': (176, 168, 150),
          'E': (255, 70, 44)}  # hair, pale face, its shadow, black coat, white collar, the glowing eyes
SITTER_ROWS = ('..hhhh..', '.hffffh.', '.hEffEh.', '..fssf..', '.ccwwcc.', 'cccwwccc')
EYE_GLOW = (255, 60, 36)
SLASH = [(16, 12, 14), (92, 76, 66)]  # the dark gash, the canvas curling back off it
MIRROR = [(96, 104, 118), (128, 138, 152), (70, 76, 88), (184, 192, 204)]  # silvering, its lit corner, the gloom, crack glint
EBONY = [(34, 26, 28), (62, 50, 48)]  # frame, its lit edge
LATH = [(118, 90, 60), (28, 22, 20)]  # lath strip, the dark gap between
BAT_C = [(62, 50, 54), (40, 32, 38), (84, 70, 72), (220, 50, 40), (176, 172, 156)]  # body, wing, head, eye, guano
FLAME_TIP = (198, 72, 30)
PITCH = [(30, 24, 20), (64, 46, 30)]  # pitch-soaked rag head, a lit fold
TORCH_WOOD = [(112, 78, 46), (80, 56, 34)]
SIGIL = [(128, 26, 24), (92, 18, 18), (190, 146, 58)]  # dried-red paint, its drip, the ochre flame
DIRON = [(40, 38, 40), (168, 162, 152)]  # wrought iron, its lit edge (reads on the darkest stone)
BLACK_WAX = [(26, 22, 28), (84, 76, 90)]  # black wax, its gloss
INV_CROSS = [(70, 46, 32), (132, 96, 64)]  # blackened wood, its lit edge


def capped(cell):
    return cell.name.startswith(('wall_run_north', 'mass_face_start'))


def portrait_haunted(img, cell, seed, slashed):
    """A Vesper ancestor in oils in a heavy gilt frame: a pale long face under dark hair, a black coat and a
    white collar on a varnished dark ground, the eyes burning red with a glow on the canvas round them. Slashed:
    the canvas cut through in long diagonal gashes, black behind them, flaps curling off them — the eyes still lit."""
    top = face_box(cell)[2] + 1
    x0, x1, y0, y1 = 3, 12, top, top + 7
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            edge = x in (x0, x1) or y in (y0, y1)
            if not edge:
                continue
            c = GILT_LIT if (y == y0 or x == x0) and (x, y) != (x1, y0) else GILT[1] if (y == y1 or x == x1) else GILT[0]
            if (x, y) in ((x0, y0), (x1, y0), (x0, y1), (x1, y1)):
                c = GILT_LIT if y == y0 else GILT[0]
            put(img, cell, x, y, c)
    for x in range(x0 + 1, x1 + 1):
        face_darken(img, cell, x, y1 + 1, 0.66)
    for y in range(y0 + 1, y1 + 2):
        face_darken(img, cell, x1 + 1, y, 0.7)
    put(img, cell, 7, y0 - 1, GILT[0])  # the crest on the frame head
    put(img, cell, 8, y0 - 1, GILT[1])
    for dy, row in enumerate(SITTER_ROWS):
        for dx, ch in enumerate(row):
            x, y = x0 + 1 + dx, y0 + 1 + dy
            c = SITTER.get(ch) or (CANVAS[2] if (dx + dy) < 2 else CANVAS[1] if dy > 3 else CANVAS[0])
            put(img, cell, x, y, c)
    for ex in (x0 + 3, x0 + 6):
        for x, y in ((ex, y0 + 2), (ex, y0 + 4)):
            if tuple(int(v) for v in img[y, x][:3]) != SITTER['E']:
                glow_tint(img, cell, x, y, EYE_GLOW, 0.2)
    if not slashed:
        return
    for sx0, sy0, n in ((x0 + 1, y0 + 1, 6), (x0 + 4, y0 + 1, 5), (x0 + 3, y0 + 4, 3)):
        for i in range(n):
            x, y = sx0 + i, sy0 + i
            if y >= y1 or x >= x1:
                break
            if (x, y) in ((x0 + 3, y0 + 3), (x0 + 6, y0 + 3)) and i % 2:
                continue  # an eye left burning through the cut
            put(img, cell, x, y, SLASH[0])
            if ihash('flap', seed, x, y) % 2 and y + 1 < y1:
                put(img, cell, x, y + 1, SLASH[1])


def mirror_cracked(img, cell, seed):
    """A tall mirror in a carved ebony frame with a gilt bead and crest, its silvering gone dim and blotched;
    struck once, a star of cracks running out from the blow, a shard fallen out to the black backing — and in
    the glass, faint, a pale face that is not the viewer's."""
    top = face_box(cell)[2] + 1
    x0, x1, y0, y1 = 4, 11, top, top + 8
    for y in range(y0, y1 + 1):
        inset = 1 if y == y0 else 0
        for x in range(x0 + inset, x1 - inset + 1):
            frame = x in (x0 + inset, x1 - inset) or y in (y0, y1)
            if frame:
                put(img, cell, x, y, EBONY[1] if (x == x0 + inset or y == y0) else EBONY[0])
            else:
                t = (x - x0) + (y - y0)
                c = MIRROR[1] if t < 4 else MIRROR[2] if t > 11 else MIRROR[0]
                if ihash('desilver', x, y) % 7 == 0:
                    c = shade(c, 0.82)
                put(img, cell, x, y, c)
    put(img, cell, 7, y0 - 1, GILT[0])
    put(img, cell, 8, y0 - 1, GILT_LIT)
    for x in (x0 + 1, x1 - 1):
        put(img, cell, x, y0 + 1, GILT[1])
    for y in range(y0, y1 + 2):
        face_darken(img, cell, x1 + 1, y, 0.7)
    for x in range(x0 + 1, x1 + 1):
        face_darken(img, cell, x, y1 + 1, 0.7)
    # The face in the glass: a pale smudge, two dark eyes.
    for x, y, a in ((7, y0 + 3, 0.35), (8, y0 + 3, 0.35), (6, y0 + 4, 0.3), (9, y0 + 4, 0.3), (7, y0 + 5, 0.32),
                    (8, y0 + 5, 0.32), (7, y0 + 6, 0.2), (8, y0 + 6, 0.2)):
        glow_tint(img, cell, x, y, (214, 220, 226), a)
    put(img, cell, 7, y0 + 4, MIRROR[2])
    put(img, cell, 8, y0 + 4, MIRROR[2])
    cx, cy = 9, y0 + 3
    for dx, dy, n in ((-1, 0, 4), (0, 1, 4), (1, 1, 2), (-1, 1, 3), (1, -1, 1), (-1, -1, 2)):
        for i in range(1, n + 1):
            x, y = cx + dx * i, cy + dy * i
            if x0 < x < x1 and y0 < y < y1:
                put(img, cell, x, y, MIRROR[3] if i % 2 else MIRROR[2])
    put(img, cell, cx, cy, MIRROR[3])
    for x, y in ((cx + 1, cy + 2), (cx, cy + 2), (cx + 1, cy + 3)):
        if x < x1 and y < y1:
            put(img, cell, x, y, NICHE_VOID[0])


def wallpaper_torn(img, cell, seed):
    """The paper ripped away in a long tear: bare plaster under it, broken through to the lath strips and the
    dark between them, a pale fibrous edge round the tear; the torn strip hanging off its foot, its pale backing
    out, down over the wainscot. On a tall wall's face under it the strip carries on down, crumpled at the foot."""
    foot = cell.name.startswith('face_end')
    if not foot:
        top = face_box(cell)[2]
        spans = ((4, 11), (3, 12), (3, 11), (4, 11), (5, 10), (6, 10))
        for dy, (w0, w1) in enumerate(spans):
            y = top + 2 + dy
            for x in range(w0, w1 + 1):
                edge = x in (w0, w1) or dy == 0 or (dy == len(spans) - 1)
                if edge and ihash('fibre', x, y) % 3:
                    put(img, cell, x, y, (184, 172, 150))
                elif edge:
                    continue
                elif dy in (2, 3) and 5 <= x <= 9:
                    put(img, cell, x, y, LATH[0] if dy == 2 else LATH[1])
                else:
                    put(img, cell, x, y, shade((150, 140, 126), 0.9 if ihash('pl', x, y) % 4 == 0 else 1.0))
        ys = range(top + 6, T)
    else:
        ys = range(0, face_box(cell)[3] - 1)
    # The hanging strip: three columns, a fold shadow, swinging a pixel as it falls.
    for y in ys:
        sx = 9 + (1 if (y + (16 if foot else 0)) % 9 > 5 else 0)
        put(img, cell, sx, y, (184, 172, 150))
        put(img, cell, sx + 1, y, (156, 144, 124))
        put(img, cell, sx + 2, y, img_face(img, cell, 6, 9, (92, 58, 112)))
        face_darken(img, cell, sx + 3, y, 0.7)
    if foot:
        by1 = face_box(cell)[3]
        for x in range(6, 14):
            if ihash('crumple', x) % 4:
                put(img, cell, x, by1 - 1, (184, 172, 150) if x % 2 else (140, 128, 110))
        for x in (5, 7, 12):
            put(img, cell, x, by1, (92, 58, 112) if x == 7 else (170, 158, 136))


def img_face(img, cell, x, y, default):
    """The face colour at (x, y), or `default` where the cell has none there."""
    if cell.c[y, x] == FACE:
        return tuple(int(v) for v in img[y, x][:3])
    return default


def bat_roost(img, cell, seed):
    """Bats roosting under the cap: four hanging head-down by their feet, wings folded about them, one with its
    wings half open, one awake with red eyes; their guano spattered and streaked down the wall under them."""
    top = face_box(cell)[2]
    bats = ((3, 3, False), (8, 4, True), (12, 3, False))
    for bx, n, wide in bats:
        put(img, cell, bx, top, BAT_C[2])
        for i in range(1, n):
            y = top + i
            put(img, cell, bx, y, BAT_C[0])
            put(img, cell, bx - 1, y, BAT_C[1])
            put(img, cell, bx + 1, y, BAT_C[1])
            if wide and i in (1, 2):
                put(img, cell, bx - 2, y + 1, BAT_C[1])
                put(img, cell, bx + 2, y + 1, BAT_C[1])
        hy = top + n
        put(img, cell, bx, hy, BAT_C[2])
        put(img, cell, bx - 1, hy + 1, BAT_C[1])  # the ears, pointing down
        put(img, cell, bx + 1, hy + 1, BAT_C[1])
        if bx == 12:
            put(img, cell, bx - 1, hy, BAT_C[3])
            put(img, cell, bx + 1, hy, BAT_C[3])
        for y in range(hy + 2, T):
            if ihash('guano', bx, y) % 3 == 0 or y >= T - 2 and ihash('pile', bx, y) % 2:
                put(img, cell, bx + (ihash('gx', bx, y) % 3) - 1, y, BAT_C[4])


def wall_chains(img, cell, seed):
    """A prisoner's chains: an iron ring on a staple high on the wall, rust bled down under it, two chains sagging
    off it to a pair of open wrist manacles. On a tall wall's face under it, the leg irons: a ring bolt low on the
    wall, a short chain to two ankle shackles left lying open at the foot."""
    foot = cell.name.startswith('face_end')
    if foot:
        ry, cuff_y = 6, face_box(cell)[3] - 2
        spread = ((7, 5), (8, 10))
    else:
        ry = face_box(cell)[2] + 1
        cuff_y = ry + 6
        spread = ((7, 4), (8, 11))
    for x, y, c in ((7, ry, DIRON[1]), (8, ry, DIRON[1]), (6, ry + 1, DIRON[1]), (9, ry + 1, DIRON[0]), (7, ry + 2, DIRON[0]),
                    (8, ry + 2, DIRON[0])):
        put(img, cell, x, y, c)
    for y in range(ry + 2, min(T, ry + 6)):
        if ihash('rust', y) % 3:
            glow_tint(img, cell, 8, y + 1, RUST, 0.45 - 0.08 * (y - ry))
    for (sx, ex) in spread:
        n = cuff_y - (ry + 2)
        for i in range(n):
            t = (i + 1) / n
            x = round(sx + (ex - sx) * t)
            y = ry + 2 + i + (1 if 0.3 < t < 0.8 and foot else 0)
            put(img, cell, x, y, DIRON[1] if i % 2 else DIRON[0])
            face_darken(img, cell, x + 1, y + 1, 0.62)
        for dx, dy, c in ((-1, 0, DIRON[1]), (0, 0, DIRON[0]), (1, 0, DIRON[1]), (-1, 1, DIRON[0]), (1, 1, DIRON[0])):
            put(img, cell, ex + dx, cuff_y + dy, c)
        face_darken(img, cell, ex + 2, cuff_y + 1, 0.72)


def torch_sconce(img, cell, seed, out):
    """An iron torch bracket: a riveted wall plate, an arm out to a basket cup, a torch in it — wooden shaft, a
    pitch-soaked rag head and a flame, its warm light on the wall round it. Out: the head charred black, cold,
    soot smudged up the wall above it."""
    o = 0 if capped(cell) else -4
    fx = 8
    if not out:
        for y in range(4 + o, 13 + o):
            for x in range(3, 14):
                r = ((x - fx + 0.5) ** 2 + ((y - 8 - o) * 1.1) ** 2) ** 0.5
                if r < 5:
                    glow_tint(img, cell, x, y, CANDLE_GLOW, 0.34 * (1 - r / 5))
        for x, y, c in ((8, 6, FLAME_TIP), (7, 7, FLAME[1]), (8, 7, FLAME[0]), (9, 7, FLAME_TIP), (7, 8, FLAME[1]),
                        (8, 8, FLAME[0]), (9, 8, FLAME[1])):
            put(img, cell, x, y + o, c)
    else:
        for y in range(6 + o, 9 + o):
            for x in range(6, 11):
                face_darken(img, cell, x, y, 0.62 if 7 <= x <= 9 else 0.8)
    for x in (7, 8, 9):
        put(img, cell, x, 9 + o, PITCH[1] if (x == 8 and not out) else PITCH[0])
    put(img, cell, 8, 10 + o, TORCH_WOOD[0])
    put(img, cell, 7, 10 + o, DIRON[1])
    put(img, cell, 9, 10 + o, DIRON[0])
    for x in (7, 8, 9):
        put(img, cell, x, 11 + o, DIRON[0] if x == 9 else DIRON[1])
    put(img, cell, 8, 12 + o, DIRON[0])
    for y in range(12 + o, 15 + o):
        put(img, cell, 7, y, DIRON[1])
        put(img, cell, 9, y, DIRON[0])
    put(img, cell, 8, 13 + o, DIRON[1])
    put(img, cell, 8, 14 + o, DIRON[0])
    for y in range(11 + o, 16 + o):
        face_darken(img, cell, 10, y, 0.74)


def wick_sigil(img, cell, seed):
    """The Wick's sigil daubed on the wall in dried-red paint: an inverted pointed arch — a bar across its top,
    its sides curving down to a point — with an ochre candle flame on its wick inside it; the paint run in drips
    off the bar and the point, and black wax dripped down over it from above."""
    top = face_box(cell)[2] + 1
    arms = {0: (3, 12), 1: (3, 12), 2: (3, 12), 3: (4, 11), 4: (4, 11), 5: (5, 10), 6: (6, 9), 7: (7, 8)}
    for dy, (l, r) in arms.items():
        y = top + dy
        if dy == 0:
            for x in range(l, r + 1):
                put(img, cell, x, y, SIGIL[0])
        else:
            put(img, cell, l, y, SIGIL[0])
            put(img, cell, r, y, SIGIL[0])
    for dy, xs in ((2, (7, 8)), (3, (6, 7, 8, 9)), (4, (7, 8))):
        for x in xs:
            put(img, cell, x, top + dy, SIGIL[2])
    put(img, cell, 7, top + 1, SIGIL[2])
    put(img, cell, 7, top + 5, SIGIL[1])
    put(img, cell, 8, top + 5, SIGIL[1])
    for x, n in ((5, 2), (10, 1), (7, 1)):
        y0 = top + 1 if x != 7 else top + 8
        for i in range(n):
            put(img, cell, x, y0 + i, SIGIL[1])
    for x, n in ((4, 3), (11, 4), (9, 2)):
        for i in range(n):
            put(img, cell, x, top - 1 + i, BLACK_WAX[0] if i < n - 1 else BLACK_WAX[1])


def inverted_cross(img, cell, seed):
    """A cross hung upside down from a nail: a blackened wooden upright the height of the face, the crossbar low
    on it, a lit edge down its west side and its shadow on the wall to the east."""
    top = face_box(cell)[2]
    put(img, cell, 7, top, DIRON[1])
    for y in range(top + 1, top + 10):
        put(img, cell, 7, y, INV_CROSS[1])
        put(img, cell, 8, y, INV_CROSS[0])
        face_darken(img, cell, 9, y + 1, 0.68)
    by = top + 6
    for x in range(4, 12):
        if x in (7, 8):
            continue
        put(img, cell, x, by, INV_CROSS[1])
        put(img, cell, x, by + 1, INV_CROSS[0])
        face_darken(img, cell, x + 1, by + 2, 0.68)
    face_darken(img, cell, 12, by + 1, 0.68)


def wax_drip_wall(img, cell, seed):
    """Black wax run down the wall from a crust along the top: runs of every length, a bead at each one's end,
    a gloss down their lit side; on a tall wall's face under it the long runs carry on down and pool at the foot."""
    foot = cell.name.startswith('face_end')
    off = 16 if foot else 0
    by1 = face_box(cell)[3]
    for x in range(1, 15):
        if ihash('waxrun', x) % 4 == 0:
            continue
        n = 2 + ihash('waxlen', x) % 8 + (14 if ihash('waxlong', x) % 3 == 0 else 0)
        for y in range(T):
            Y = y + off
            if Y < 6 or Y > 6 + n:
                continue
            c = BLACK_WAX[1] if (Y - x) % 5 == 0 else BLACK_WAX[0]
            put(img, cell, x, y, c)
            if Y == 6 + n:
                put(img, cell, x + 1, y, BLACK_WAX[0])
            face_darken(img, cell, x + 1, y + 1, 0.8)
        if foot and 6 + n >= 16 + by1 - 1:
            for dx in (-1, 0, 1):
                put(img, cell, x + dx, by1, BLACK_WAX[0])
    if not foot:
        top = face_box(cell)[2]
        for x in range(1, 15):
            put(img, cell, x, top, BLACK_WAX[0] if x % 3 else BLACK_WAX[1])


def ossuary_wall_foot(img, cell, by1):
    """`ossuary_wall` on a tall wall's face under it: a timber shelf, then the stack carried on down — courses of
    long bones and skulls — to a bone-chip heap at the foot."""
    for y in range(0, by1 + 1):
        for x in range(T):
            put(img, cell, x, y, NICHE_VOID[0])
    for x in range(T):
        put(img, cell, x, 0, (82, 66, 50))
        put(img, cell, x, 1, (52, 42, 32) if x % 8 else (38, 30, 24))
    for y, off, kind in ((3, 0, 'bones'), (5, 1, 'skulls'), (8, 4, 'bones'), (10, 3, 'skulls')):
        if kind == 'skulls':
            for sx in range(off, T, 4):
                for dx, dy, c in ((0, 0, BONE[0]), (1, 0, BONE[0]), (2, 0, BONE[1]),
                                  (0, 1, BONE[2]), (1, 1, BONE[1]), (2, 1, BONE[2]),
                                  (0, 2, BONE[1]), (1, 2, BONE[2]), (2, 2, BONE[1])):
                    put(img, cell, (sx + dx) % T, y + dy, c)
        else:
            for bx in range(off, T, 8):
                for i in range(7):
                    x = (bx + i) % T
                    if i in (0, 6):
                        put(img, cell, x, y, BONE[0])
                        put(img, cell, x, y + 1, BONE[1])
                    else:
                        put(img, cell, x, y, BONE[1] if i % 3 else BONE[0])
                        put(img, cell, x, y + 1, NICHE_VOID[1] if ihash('gap', bx, i) % 3 else BONE[2])
    for x in range(T):
        h = ihash('footheap', x) % 4
        put(img, cell, x, by1, BONE[1] if h == 0 else BONE[2] if h == 1 else NICHE_VOID[1])


OPENING_VOID = [(10, 11, 18), (20, 22, 32), (44, 48, 64)]  # the dark beyond, its reveal shadow, a faint far edge
OPENING_LIGHT = (255, 214, 140)  # lamplight from the room beyond


def _mix(a, b, t):
    return tuple(int(round(p * (1 - t) + q * t)) for p, q in zip(a, b))


def opening_px(base, kind, x, Y, total):
    """One pixel of a north-wall opening whose passage spans `total` rows (16: the 1-high wall's cell; 32: a
    tall wall's two). Seen from the south in 3/4 view: dark reveal at each side, the passage floor receding
    to the far end as a trapezoid that narrows upward, and the last 3 rows the threshold, easing into the room's floor."""
    d = abs(x - 7.5)
    thr = total - 3
    far = total // 4
    if Y >= thr:
        k = (0.62, 0.82, 1.0)[Y - thr]
        px = shade(base, k)
        if kind == 'light' and Y == thr:
            px = _mix(px, OPENING_LIGHT, 0.22 * max(0.0, 1 - d / 8))
        return px
    prog = max(0.0, (Y - far) / max(1, thr - far))  # 0 at the far end, 1 at the threshold
    hw = 1.5 + 5.5 * prog  # half-width of the receding floor
    lit = max(0.0, 1 - d / 8)
    if kind == 'dark':
        px = OPENING_VOID[0]
        if d > 6:
            px = OPENING_VOID[1]
        if Y >= far and d < hw:
            px = _mix(OPENING_VOID[0], shade(base, 0.5), 0.35 + 0.35 * prog)
        if Y < far and d < 3 and (x + Y) % 2 == 0:
            px = OPENING_VOID[2]
        return px
    if kind == 'light':
        glow = lit * (1 - 0.45 * prog)
        px = _mix(OPENING_VOID[0], OPENING_LIGHT, 0.2 + 0.6 * glow)
        if d > 6:
            px = _mix(px, OPENING_VOID[1], 0.6)
        if Y >= far and d < hw:
            px = _mix(px, shade(base, 0.9), 0.45)
        return px
    # corridor: dark walls converging on a small, distant, lit end
    px = OPENING_VOID[0]
    if d > 6:
        px = OPENING_VOID[1]
    end_hw = 2.5
    if Y <= far + 1 and d < end_hw + 0.5 and Y >= far - 4:
        px = _mix(OPENING_VOID[0], OPENING_LIGHT, 0.75 if d < end_hw - 1 else 0.4)
    elif Y > far + 1 and d < hw:
        px = _mix(OPENING_VOID[0], shade(base, 0.7), 0.45 + 0.3 * prog)
        px = _mix(px, OPENING_LIGHT, 0.18 * (1 - prog) * max(0.0, 1 - d / hw))
    elif Y > far + 1:
        wall_edge = hw + 1.0
        if d < wall_edge:
            px = OPENING_VOID[2]
    return px


def opening_south_px(base, x, Y, total):
    """One floor pixel of a south-wall opening whose passage spans `total` rows from the wall line (Y 0) to the
    map's edge: the jambs' stripes shade the gap's sides and the floor sinks into the dark."""
    t = Y / max(1, total - 1)
    side = 0.78 if x in (0, 15) else 0.9 if x in (1, 14) else 1.0
    return _mix(shade(base, side), OPENING_VOID[0], min(1.0, 0.1 + 0.85 * t ** 1.3))


def opening_south(img, cell, part):
    base_img = np.array(img, copy=True)
    total = 32 if part else 16
    for y in range(T):
        for x in range(T):
            if cell.c[y, x] == FLOOR:
                Y = y + (16 if part == 'tall_foot' else 0)
                img[y, x] = (*opening_south_px(tuple(int(v) for v in base_img[y, x][:3]), x, Y, total), 255)


def opening(img, cell, kind, part, seed):
    """A north-wall opening painted over a copy of the floor cell. `part`: '' the 1-high wall's cell,
    'tall_top' / 'tall_foot' the two cells of a tall wall, 'spill' the floor cell in front (light only)."""
    base_img = np.array(img, copy=True)
    for y in range(T):
        for x in range(T):
            if cell.c[y, x] != FLOOR:
                continue
            base = tuple(int(v) for v in base_img[y, x][:3])
            if part == 'spill':
                d = abs(x - 7.5)
                reach = 6.0 + 1.2 * y  # the pool widens as it travels south, foreshortened (never a circle)
                a = max(0.0, 1 - d / reach) * max(0.0, 1 - y / 12)
                img[y, x] = (*_mix(base, OPENING_LIGHT, 0.34 * a), 255)
                continue
            total = 16 if not part else 32
            Y = y + (16 if part == 'tall_foot' else 0)
            img[y, x] = (*opening_px(base, kind, x, Y, total), 255)


def apply(name, base, cell, seed):
    """Decor `name` baked over a copy of the painted base piece."""
    img = np.array(base, copy=True)
    if name in ('timber_support', 'timber_support_broken'):
        timber_support(img, cell, seed, name.endswith('broken'))
        return img
    if name == 'timber_frame':
        timber_frame(img, cell, seed)
        return img
    if name in ('ore_vein', 'ore_vein_glint'):
        ore_vein(img, cell, seed, name.endswith('glint'))
        return img
    if name == 'water_seep':
        water_seep(img, cell, seed)
        return img
    if name == 'mine_warning_sign':
        mine_warning_sign(img, cell, seed)
        return img
    if name.startswith('zombie_design'):
        part = 'west' if name.endswith('_west') else 'east' if name.endswith('_east') else 'middle'
        zombie_design(img, cell, part, seed, '_torn' in name)
        return img
    if name in ('brain_diagram', 'brain_diagram_torn'):
        brain_diagram(img, cell, seed, name.endswith('torn'))
        return img
    if name in ('rot_stages', 'rot_stages_torn'):
        rot_stages(img, cell, seed, name.endswith('torn'))
        return img
    if name == 'whiteboard_formulas':
        whiteboard_formulas(img, cell, seed)
        return img
    if name == 'research_chart':
        research_chart(img, cell, seed)
        return img
    if name == 'computer_room_sign':
        computer_room_sign(img, cell, seed)
        return img
    if name == 'halon_panel':
        halon_panel(img, cell, seed)
        return img
    if name == 'wing_sign':
        wing_sign(img, cell, seed)
        return img
    if name in ('wall_breach', 'wall_breach_rubble'):
        wall_breach(img, cell, seed, name.endswith('rubble'))
    elif name == 'rebar_stub':
        rebar_stub(img, cell, seed)
    elif name in ('bullet_pocks', 'bullet_pocks_heavy'):
        bullet_pocks(img, cell, seed, name.endswith('heavy'))
    elif name == 'blast_scar':
        blast_scar(img, cell, seed)
    elif name == 'soot_plume':
        soot_plume(img, cell, seed)
    elif name == 'window_blown':
        window_blown(img, cell, seed)
    elif name == 'window_sandbagged':
        window_sandbagged(img, cell, seed)
    elif name == 'pipe_snapped':
        pipe_snapped(img, cell, seed)
    elif name == 'plaster_peel':
        plaster_peel(img, cell, seed)
    elif name == 'breach_trim':
        breach_trim(img, cell, seed)
    elif name.startswith('pipe_run_sludge'):
        pipe_run_sludge(img, cell, seed, name[len('pipe_run_sludge_'):] or 'middle')
    elif name in ('radiation_sign', 'radiation_sign_faded'):
        radiation_sign(img, cell, seed, name.endswith('faded'))
    elif name == 'sludge_seep':
        sludge_seep(img, cell, seed)
    elif name in ('control_annunciator', 'control_annunciator_dead'):
        control_annunciator(img, cell, seed, name.endswith('dead'))
    elif name in ('sludge_level_gauge', 'sludge_level_gauge_cracked'):
        sludge_level_gauge(img, cell, seed, name.endswith('cracked'))
    elif name == 'catwalk_ladder':
        catwalk_ladder(img, cell, seed)
    elif name == 'radiation_monitor':
        radiation_monitor(img, cell, seed)
    elif name.startswith('pipe_run'):
        pipe_run(img, cell, seed, name[len('pipe_run_'):] or 'middle')
    elif name == 'valve_wheel':
        valve_wheel(img, cell, seed)
    elif name == 'pressure_gauges':
        pressure_gauges(img, cell, seed)
    elif name == 'high_voltage_sign':
        high_voltage_sign(img, cell)
    elif name in ('breaker_panel', 'breaker_panel_open'):
        breaker_panel(img, cell, seed, name.endswith('open'))
    elif name == 'transformer_cage':
        transformer_cage(img, cell, seed)
    elif name in ('window_clerestory', 'window_clerestory_broken'):
        window_clerestory(img, cell, seed, name.endswith('broken'))
    elif name in ('safety_first', 'safety_first_torn'):
        safety_first(img, cell, seed, name.endswith('torn'))
    elif name == 'dock_number':
        dock_number(img, cell, seed)
    elif name == 'forklift_sign':
        forklift_sign(img, cell)
    elif name in ('chalkboard_roster', 'chalkboard_roster_smudged'):
        chalkboard_roster(img, cell, seed, name.endswith('smudged'))
    elif name in ('turnout_hooks', 'turnout_hooks_empty'):
        turnout_hooks(img, cell, seed, name.endswith('empty'))
    elif name == 'maltese_cross':
        maltese_cross(img, cell)
    elif name == 'extinguisher':
        extinguisher(img, cell)
    elif name == 'louvre_vent':
        louvre_vent(img, cell, seed)
    elif name == 'end_door':
        end_door(img, cell)
    elif name == 'arch_rib':
        arch_rib(img, cell, seed)
    elif name in ('frequency_chart', 'frequency_chart_torn'):
        frequency_chart(img, cell, seed, name.endswith('torn'))
    elif name.startswith('cable_tray'):
        cable_tray(img, cell, seed, name[len('cable_tray_'):] or 'middle')
    elif name == 'transmission_log':
        transmission_log(img, cell, seed)
    elif name in ('wanted_posters', 'wanted_posters_torn'):
        wanted_posters(img, cell, seed, name.endswith('torn'))
    elif name == 'precinct_map':
        precinct_map(img, cell, seed)
    elif name == 'armory_door':
        armory_door(img, cell)
    elif name in ('duty_roster', 'duty_roster_torn'):
        duty_roster(img, cell, seed, name.endswith('torn'))
    elif name in ('propaganda_poster', 'propaganda_poster_torn'):
        propaganda_poster(img, cell, seed, name.endswith('torn'))
    elif name in ('window_well', 'window_well_boarded', 'window_well_broken'):
        window_well(img, cell, seed, 'boarded' if name.endswith('boarded') else 'broken' if name.endswith('broken') else 'clear')
    elif name.startswith('window_high'):
        window_high(img, cell, seed, name[len('window_high_'):] or 'clear')
    elif name in ('window_diner', 'window_diner_broken'):
        window_diner(img, cell, seed, name.endswith('broken'))
    elif name == 'menu_board':
        menu_board(img, cell, seed)
    elif name == 'swing_door':
        swing_door(img, cell)
    elif name == 'freezer_door':
        freezer_door(img, cell, seed)
    elif name in ('window_blinds', 'window_blinds_broken'):
        window_blinds(img, cell, seed, name.endswith('broken'))
    elif name == 'window_curtain_heavy':
        window_curtain_heavy(img, cell, seed)
    elif name == 'window_shuttered':
        window_shuttered(img, cell)
    elif name in ('window_barred', 'window_barred_broken'):
        window_barred(img, cell, seed, name.endswith('broken'))
    elif name in ('window_storefront', 'window_storefront_boarded'):
        window_storefront(img, cell, seed, name.endswith('boarded'))
    elif name.startswith('window_'):
        window(img, cell, name.split('_', 1)[1])
    elif name == 'poster':
        poster(img, cell, seed)
    elif name == 'vent':
        vent(img, cell)
    elif name == 'stain':
        stain(img, cell, seed)
    elif name == 'pipe':
        pipe(img, cell)
    elif name == 'calendar':
        calendar(img, cell)
    elif name == 'blood_symbol':
        blood_symbol(img, cell, seed)
    elif name == 'wall_map':
        wall_map(img, cell)
    elif name == 'crack':
        crack(img, cell, seed)
    elif name == 'checklist':
        checklist(img, cell, seed)
    elif name == 'tally_marks':
        tally_marks(img, cell, seed)
    elif name == 'last_words':
        last_words(img, cell, seed)
    elif name == 'bare_outline':
        bare_outline(img, cell, seed)
    elif name == 'empty_brackets':
        empty_brackets(img, cell, seed)
    elif name in ('photo_frame', 'photo_frame_crooked'):
        photo_frame(img, cell, name.endswith('crooked'))
    elif name == 'light_switch':
        light_switch(img, cell)
    elif name == 'outlet':
        outlet(img, cell)
    elif name == 'door_trim':
        door_trim(img, cell)
    elif name == 'stair_trim':
        stair_trim(img, cell)
    elif name == 'stair_rail_wall':
        stair_rail_wall(img, cell, seed)
    elif name == 'stairwell_photo_row':
        stairwell_photo_row(img, cell, seed)
    elif name.startswith('banister_rail'):
        banister_rail(img, cell, seed, name[len('banister_rail_'):] or 'middle')
    elif name == 'kid_drawings':
        kid_drawings(img, cell, seed)
    elif name == 'growth_chart':
        growth_chart(img, cell, seed)
    elif name in ('kid_poster', 'kid_poster_torn'):
        kid_poster(img, cell, seed, name.endswith('torn'))
    elif name == 'glow_stars':
        glow_stars(img, cell, seed)
    elif name == 'attic_hatch_cord':
        attic_hatch_cord(img, cell, seed)
    elif name == 'emergency_poster':
        emergency_poster(img, cell, seed)
    elif name == 'shelter_sign':
        shelter_sign(img, cell)
    elif name == 'root_tendrils':
        root_tendrils(img, cell, seed)
    elif name == 'root_tendrils_hanging':
        root_tendrils_hanging(img, cell, seed)
    elif name == 'ceiling_sag':
        ceiling_sag(img, cell, seed)
    elif name == 'antlers':
        antlers(img, cell)
    elif name == 'fireplace':
        fireplace(img, cell, seed)
    elif name in ('pegboard', 'pegboard_empty'):
        pegboard(img, cell, name.endswith('empty'))
    elif name.startswith('rollup_door_tall'):
        rollup_door_tall(img, cell, name[len('rollup_door_tall_'):] or 'middle', seed)
    elif name.startswith('rollup_door'):
        rollup_door(img, cell, name[len('rollup_door_'):] or 'middle', seed)
    elif name.startswith('hoist_chain'):
        hoist_chain(img, cell, seed, '_tall' in name, name.endswith('_hook'))
    elif name == 'rollup_track':
        rollup_track(img, cell)
    elif name == 'movie_posters':
        movie_posters(img, cell, seed)
    elif name == 'new_releases':
        new_releases(img, cell)
    elif name == 'pharmacy_cross':
        pharmacy_cross(img, cell)
    elif name == 'health_poster':
        health_poster(img, cell, seed)
    elif name == 'beer_neon':
        beer_neon(img, cell)
    elif name == 'lotto_sign':
        lotto_sign(img, cell)
    elif name == 'employees_only':
        employees_only(img, cell)
    elif name in ('art_cheap', 'art_cheap_crooked'):
        art_cheap(img, cell, seed, name.endswith('crooked'))
    elif name in ('key_rack', 'key_rack_empty'):
        key_rack(img, cell, seed, name.endswith('empty'))
    elif name == 'cigarette_ad':
        cigarette_ad(img, cell)
    elif name == 'ice_cold_sign':
        ice_cold_sign(img, cell)
    elif name in ('cross_stitch', 'cross_stitch_crooked'):
        cross_stitch(img, cell, seed, name.endswith('crooked'))
    elif name in ('shotgun_rack', 'shotgun_rack_empty'):
        shotgun_rack(img, cell, name.endswith('empty'))
    elif name == 'cellar_door':
        cellar_door(img, cell, seed)
    elif name in ('corkboard', 'corkboard_torn'):
        corkboard(img, cell, seed, name.endswith('torn'))
    elif name == 'scrawled_notes':
        scrawled_notes(img, cell, seed)
    elif name == 'scrawled_map':
        scrawled_map(img, cell, seed)
    elif name in ('wall_gap', 'wall_gap_tarp'):
        wall_gap(img, cell, seed, name.endswith('tarp'))
    elif name == 'tarp_patch':
        tarp_patch(img, cell, seed)
    elif name == 'pane_cracked':
        pane_cracked(img, cell, seed)
    elif name == 'pane_shattered':
        pane_shattered(img, cell, seed)
    elif name == 'pane_misted':
        pane_misted(img, cell, seed)
    elif name == 'vine_creep':
        vine_creep(img, cell, seed)
    elif name == 'hose_hanging':
        hose_hanging(img, cell, seed)
    elif name == 'fishing_net':
        fishing_net(img, cell, seed)
    elif name in ('fishing_rods', 'fishing_rods_empty'):
        fishing_rods(img, cell, name.endswith('empty'))
    elif name == 'lantern_hook':
        lantern_hook(img, cell)
    elif name == 'life_ring':
        life_ring(img, cell)
    elif name.startswith('stained_glass'):
        stained_glass(img, cell, name.endswith('shattered'), '_tall' in name, '_haunted' in name)
    elif name in ('candle_sconce', 'candle_sconce_out'):
        candle_sconce(img, cell, name.endswith('out'))
    elif name == 'arch_trim':
        arch_trim(img, cell)
    elif name in ('gun_rack', 'gun_rack_empty'):
        gun_rack(img, cell, name.endswith('empty'))
    elif name == 'handgun_board':
        handgun_board(img, cell, seed)
    elif name == 'deer_head':
        deer_head(img, cell)
    elif name == 'guns_ammo_sign':
        guns_ammo_sign(img, cell)
    elif name == 'cage_door':
        cage_door(img, cell)
    elif name in ('tire_rack', 'tire_rack_empty'):
        tire_rack(img, cell, seed, name.endswith('empty'))
    elif name == 'fan_belts':
        fan_belts(img, cell, seed)
    elif name == 'shop_calendar':
        shop_calendar(img, cell, seed)
    elif name == 'oil_sign':
        oil_sign(img, cell, seed)
    elif name in ('conspiracy_wall', 'conspiracy_wall_torn'):
        conspiracy_wall(img, cell, seed, name.endswith('torn'))
    elif name == 'dried_fish':
        dried_fish(img, cell, seed)
    elif name in ('crypt_niche', 'crypt_niche_robbed'):
        crypt_niche(img, cell, seed, name.endswith('robbed'))
    elif name == 'iron_gate':
        iron_gate(img, cell, seed)
    elif name == 'cobweb':
        cobweb(img, cell, seed)
    elif name in ('nutrition_poster', 'nutrition_poster_torn'):
        nutrition_poster(img, cell, seed, name.endswith('torn'))
    elif name in ('serving_window', 'serving_window_shuttered'):
        serving_window(img, cell, seed, name.endswith('shuttered'))
    elif name in ('first_aid_station', 'first_aid_station_looted'):
        first_aid_station(img, cell, seed, name.endswith('looted'))
    elif name in ('quarantine_notice', 'quarantine_notice_torn'):
        quarantine_notice(img, cell, seed, name.endswith('torn'))
    elif name == 'biohazard_sign':
        biohazard_sign(img, cell)
    elif name == 'eye_chart':
        eye_chart(img, cell, seed)
    elif name == 'anatomy_poster':
        anatomy_poster(img, cell, seed)
    elif name.startswith('curtain_rail'):
        curtain_rail(img, cell, seed, name[len('curtain_rail_'):] or 'middle')
    elif name.startswith('briefing_map'):
        part = 'west' if name.endswith('_west') else 'east' if name.endswith('_east') else 'middle'
        briefing_map(img, cell, part, seed, '_torn' in name)
    elif name.startswith('clocks_row'):
        clocks_row(img, cell, name[len('clocks_row_'):] or 'middle', seed)
    elif name == 'records_door':
        records_door(img, cell)
    elif name in ('classified_board', 'classified_board_torn'):
        classified_board(img, cell, seed, name.endswith('torn'))
    elif name in ('ammo_sign', 'ammo_sign_torn'):
        ammo_sign(img, cell, seed, name.endswith('torn'))
    elif name == 'armory_door_front':
        armory_door(img, cell, front=True)
    elif name == 'sign_out_board':
        sign_out_board(img, cell, seed)
    elif name in ('shift_board', 'shift_board_torn'):
        shift_board(img, cell, seed, name.endswith('torn'))
    elif name in ('punch_clock', 'punch_clock_empty'):
        punch_clock(img, cell, seed, name.endswith('empty'))
    elif name == 'emergency_stop':
        emergency_stop(img, cell, seed)
    elif name == 'exhaust_fan':
        exhaust_fan(img, cell, seed)
    elif name == 'ventilation_duct':
        ventilation_duct(img, cell, seed)
    elif name in ('hard_hat_hooks', 'hard_hat_hooks_empty'):
        hard_hat_hooks(img, cell, seed, name.endswith('empty'))
    elif name == 'hearing_protection_sign':
        hearing_protection_sign(img, cell)
    elif name == 'or_doors':
        or_doors(img, cell)
    elif name == 'pharmacy_shutter':
        pharmacy_shutter(img, cell, seed)
    elif name in ('reception_window', 'reception_window_broken'):
        reception_window(img, cell, seed, name.endswith('broken'))
    elif name == 'scrub_sink':
        scrub_sink(img, cell, seed)
    elif name in ('x_ray_viewer', 'x_ray_viewer_dark'):
        x_ray_viewer(img, cell, seed, name.endswith('dark'))
    elif name == 'exam_room_sign':
        exam_room_sign(img, cell, seed)
    elif name in ('waiting_room_tv', 'waiting_room_tv_smashed'):
        waiting_room_tv(img, cell, seed, name.endswith('smashed'))
    elif name == 'clinic_hours_sign':
        clinic_hours_sign(img, cell, seed)
    elif name in ('hanging_tackle', 'hanging_tackle_empty'):
        hanging_tackle(img, cell, seed, name.endswith('empty'))
    elif name in ('fork_rack', 'fork_rack_empty'):
        fork_rack(img, cell, seed, name.endswith('empty'))
    elif name == 'horseshoe_hook':
        horseshoe_hook(img, cell, seed)
    elif name == 'feed_chute':
        feed_chute(img, cell, seed)
    elif name in ('barn_window', 'barn_window_broken'):
        barn_window(img, cell, seed, name.endswith('broken'))
    elif name in ('saddle_rack', 'saddle_rack_empty'):
        saddle_rack(img, cell, seed, name.endswith('empty'))
    elif name == 'blast_door_jammed':
        blast_door_jammed(img, cell, seed)
    elif name.startswith('airlock_light_'):
        airlock_light(img, cell, seed, name[len('airlock_light_'):])
    elif name in ('intercom_panel', 'intercom_panel_smashed'):
        intercom_panel(img, cell, seed, name.endswith('smashed'))
    elif name in ('decon_procedure', 'decon_procedure_torn'):
        decon_procedure(img, cell, seed, name.endswith('torn'))
    elif name == 'bulkhead_frame':
        bulkhead_frame(img, cell, seed)
    elif name.startswith('emergency_strip'):
        emergency_strip(img, cell, seed, name[len('emergency_strip_'):] or 'lit')
    elif name.startswith('wing_sign_'):
        wing_sign_plate(img, cell, name[len('wing_sign_'):])
    elif name == 'level_stencil':
        level_stencil(img, cell, seed)
    elif name.startswith('blast_door'):
        part = 'west' if name.endswith('_west') else 'east' if name.endswith('_east') else 'middle'
        blast_door(img, cell, part, seed, 'dented' if '_dented' in name else 'lockdown' if '_lockdown' in name else 'sealed')
    elif name == 'checkpoint_window':
        checkpoint_window(img, cell, seed)
    elif name == 'warning_signs':
        warning_signs(img, cell)
    elif name in ('evacuation_notice', 'evacuation_notice_torn'):
        evacuation_notice(img, cell, seed, name.endswith('torn'))
    elif name == 'freight_elevator':
        freight_elevator(img, cell, seed)
    elif name == 'arcade_marquee':
        arcade_marquee(img, cell)
    elif name == 'arcade_posters':
        arcade_posters(img, cell, seed)
    elif name == 'high_score_board':
        high_score_board(img, cell, seed)
    elif name == 'prize_wall':
        prize_wall(img, cell, seed)
    elif name in ('change_machine', 'change_machine_smashed'):
        change_machine(img, cell, seed, name.endswith('smashed'))
    elif name == 'pawn_sign':
        pawn_sign(img, cell)
    elif name in ('guitar_wall', 'guitar_wall_empty'):
        guitar_wall(img, cell, seed, name.endswith('empty'))
    elif name == 'tool_wall':
        tool_wall(img, cell, seed)
    elif name == 'tv_shelf':
        tv_shelf(img, cell, seed)
    elif name == 'laundromat_sign':
        laundromat_sign(img, cell)
    elif name == 'laundry_rules':
        laundry_rules(img, cell, seed)
    elif name == 'dryer_vent':
        dryer_vent(img, cell, seed)
    elif name == 'office_directory':
        office_directory(img, cell, seed)
    elif name in ('whiteboard', 'whiteboard_smeared'):
        whiteboard(img, cell, seed, name.endswith('smeared'))
    elif name == 'motivational_poster':
        motivational_poster(img, cell, seed)
    elif name == 'wall_clock':
        wall_clock(img, cell, seed)
    elif name == 'water_line':
        water_line(img, cell, seed)
    elif name == 'mildew_bloom':
        mildew_bloom(img, cell, seed)
    elif name == 'fuse_box_old':
        fuse_box_old(img, cell, seed)
    elif name == 'shelf_brackets':
        shelf_brackets(img, cell, seed)
    elif name == 'laundry_shelf':
        laundry_shelf(img, cell, seed)
    elif name == 'clothesline':
        clothesline(img, cell, seed)
    elif name == 'crawlspace_dark':
        crawlspace_dark(img, cell, seed)
    elif name == 'ritual_candles':
        ritual_candles(img, cell, seed)
    elif name == 'scratch_marks':
        scratch_marks(img, cell, seed)
    elif name in ('loose_block', 'loose_block_open'):
        loose_block(img, cell, seed, name.endswith('open'))
    elif name.startswith('body_drawers'):
        body_drawers(img, cell, seed, name[len('body_drawers_'):] or 'closed')
    elif name == 'morgue_sign':
        morgue_sign(img, cell, seed)
    elif name == 'frost_creep':
        frost_creep(img, cell, seed)
    elif name == 'evidence_sign':
        evidence_sign(img, cell, seed)
    elif name in ('property_window', 'property_window_broken'):
        property_window(img, cell, seed, name.endswith('broken'))
    elif name == 'custody_log':
        custody_log(img, cell, seed)
    elif name in ('ossuary_wall', 'ossuary_wall_collapsed'):
        ossuary_wall(img, cell, seed, name.endswith('collapsed'))
    elif name in ('bare_bulb', 'bare_bulb_out'):
        bare_bulb(img, cell, seed, name.endswith('out'))
    elif name in ('hay_door', 'hay_door_open'):
        hay_door(img, cell, seed, name.endswith('open'))
    elif name in ('observation_window', 'observation_window_broken'):
        observation_window(img, cell, seed, name.endswith('broken'))
    elif name in ('belfry_louver', 'belfry_louver_broken'):
        belfry_louver(img, cell, seed, name.endswith('broken'))
    elif name == 'pit_lamp':
        pit_lamp(img, cell, seed)
    elif name == 'pit_tool_tray':
        pit_tool_tray(img, cell, seed)
    elif name == 'oil_streaks':
        oil_streaks(img, cell, seed)
    elif name == 'alarm_bell':
        alarm_bell(img, cell, seed)
    elif name.startswith('containment_window'):
        containment_window(img, cell, seed, name[len('containment_window_'):] or 'intact')
    elif name == 'cracked_tile':
        cracked_tile(img, cell, seed)
    elif name in ('biomass_creep', 'biomass_creep_heavy'):
        biomass_creep(img, cell, seed, name.endswith('heavy'))
    elif name == 'specimen_label':
        specimen_label(img, cell, seed)
    elif name in ('containment_panel', 'containment_panel_alarm'):
        containment_panel(img, cell, seed, name.endswith('alarm'))
    elif name == 'emergency_light':
        emergency_light(img, cell, seed)
    elif name == 'decon_door':
        decon_door(img, cell)
    elif name in ('kennel_cages', 'kennel_cages_open'):
        kennel_cages(img, cell, seed, name.endswith('open'))
    elif name in ('tunnel_lamp', 'tunnel_lamp_dead'):
        tunnel_lamp(img, cell, seed, name.endswith('dead'))
    elif name == 'distance_marker':
        distance_marker(img, cell, seed)
    elif name in ('fan_unit', 'fan_unit_dead'):
        fan_unit(img, cell, seed, name.endswith('dead'))
    elif name == 'duct_seam':
        duct_seam(img, cell, seed)
    elif name == 'duct_louver':
        duct_louver(img, cell, seed)
    elif name == 'duct_dent':
        duct_dent(img, cell, seed)
    elif name == 'duct_scratches':
        duct_scratches(img, cell, seed)
    elif name in ('duct_access_panel', 'duct_access_panel_open'):
        duct_access_panel(img, cell, seed, name.endswith('open'))
    elif name == 'duct_light_slot':
        duct_light_slot(img, cell, seed)
    elif name == 'wall_vent_cover':
        wall_vent_cover(img, cell, seed)
    elif name.startswith('tentacle_burst_'):
        tentacle_burst(img, cell, name[len('tentacle_burst_'):])
    elif name.startswith('biomass_corner'):
        biomass_corner(img, cell, name.rsplit('_', 1)[1] if name != 'biomass_corner' else 'east' if cell.name.endswith('east') else 'west')
    elif name == 'ooze_drip':
        ooze_drip(img, cell)
    elif name == 'pustule_wall':
        pustule_wall(img, cell)
    elif name == 'vein_spread':
        vein_spread(img, cell)
    elif name == 'boss_door_open':
        boss_door_open(img, cell, seed)
    elif name.startswith('boss_door'):
        part = 'west' if name.endswith('_west') else 'east' if name.endswith('_east') else 'middle'
        boss_door(img, cell, part, seed, 'half' if '_half' in name else 'sealed')
    elif name in ('vein_radiate', 'vein_radiate_awakened'):
        vein_radiate(img, cell, name.endswith('awakened'))
    elif name.startswith('grate_gate') and name != 'grate_gate_open':
        grate_gate(img, cell, seed, name[len('grate_gate_'):] or 'closed')
    elif name == 'grate_gate_open':
        grate_gate_open(img, cell)
    elif name == 'drip_pipe':
        drip_pipe(img, cell, seed)
    elif name == 'outfall_pipe':
        outfall_pipe(img, cell, seed)
    elif name == 'rusted_rungs':
        rusted_rungs(img, cell)
    elif name == 'slime_streaks':
        slime_streaks(img, cell, seed)
    elif name in ('water_main', 'water_main_leaking'):
        water_main(img, cell, name.endswith('leaking'))
    elif name.startswith('sewer_stencil'):
        sewer_stencil(img, cell, seed, name[len('sewer_stencil_'):])
    elif name == 'void_breach':
        void_breach(img, cell, seed)
    elif name in ('portrait_haunted', 'portrait_haunted_slashed'):
        portrait_haunted(img, cell, seed, name.endswith('slashed'))
    elif name == 'mirror_cracked':
        mirror_cracked(img, cell, seed)
    elif name == 'wallpaper_torn':
        wallpaper_torn(img, cell, seed)
    elif name == 'bat_roost':
        bat_roost(img, cell, seed)
    elif name == 'wall_chains':
        wall_chains(img, cell, seed)
    elif name in ('torch_sconce', 'torch_sconce_out'):
        torch_sconce(img, cell, seed, name.endswith('out'))
    elif name == 'wick_sigil':
        wick_sigil(img, cell, seed)
    elif name == 'inverted_cross':
        inverted_cross(img, cell, seed)
    elif name == 'wax_drip_wall':
        wax_drip_wall(img, cell, seed)
    elif name.startswith('opening_south_'):
        opening_south(img, cell, name[len('opening_south_fade_'):])
    elif name.startswith('opening_'):
        kind, _, part = name[len('opening_'):].partition('_')
        opening(img, cell, kind, part, seed)
    else:
        raise SystemExit(f'decor {name}: no painter')
    return img
