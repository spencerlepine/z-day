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
from template import FACE, T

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


def stained_glass(img, cell, shattered, tall):
    """A lancet window of stained glass in a dressed-stone surround, pointed at the head: an amber head
    under the apex, then jewel-tone lights (ruby, sapphire, emerald, amber, violet) in lead cames, a
    centre came down the middle, each pane lit at its upper corner, a stone sill and its shadow under
    it. Two cells tall (`stained_glass_tall*`): the head and upper lights on the run run off its foot,
    the face under it carries them on to the sill. Shattered: most panes smashed out onto the dark
    beyond, shards left in the cames, a came torn loose."""
    tall_foot = cell.name.startswith('face_end')
    off = 16 if tall_foot else 0  # rows in the stacked wall's coordinates, so a tall window's cells meet
    if cell.name.startswith('wall_run_north'):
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
                put(img, cell, x, y, SG_STONE[0] if x < 8 else SG_STONE[1])
            face_darken(img, cell, x1 + 1, y, 0.72)
            continue
        put(img, cell, x0, y, SG_STONE[0])
        put(img, cell, x1, y, SG_STONE[1])
        face_darken(img, cell, x1 + 1, y, 0.72)
        d = Y - ya
        for x in range(glass[0], glass[1] + 1):
            band = (d - 3) // 4 if d >= 3 else -1
            side = int(x > 7)
            came = (d >= 3 and (d - 3) % 4 == 3 and Y < yb) or (d >= 2 and x == 7)
            if band < 0:
                c = SG_JEWEL[3]
            else:
                c = SG_JEWEL[(band * 2 + side + 1) % len(SG_JEWEL)]
            pane_top = d == 3 or (d > 3 and (d - 4) % 4 == 3) or d == 1
            pane_left = x in (glass[0], 8)
            if pane_top and pane_left:
                c = shade(c, 1.35)
            elif x in (6, glass[1]) and not came:
                c = shade(c, 0.82)
            if came:
                c = SG_LEAD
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
            put(img, cell, x, sill, SG_STONE[0] if x < 12 else SG_STONE[1])
        for x in range(2, 13):
            face_darken(img, cell, x, sill + 1, 0.7)


def candle_sconce(img, cell, out):
    """An iron two-arm candle sconce: a backplate with its finial, an arm curving out each side to a
    drip pan and cup, a white candle in each, flames lit with a warm glow on the wall round them. Out:
    burnt down to stubs, black wicks, wax run over the pans, soot climbing the wall above."""
    t = 6 if cell.name.startswith('wall_run_north') else 3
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


def apply(name, base, cell, seed):
    """Decor `name` baked over a copy of the painted base piece."""
    img = np.array(base, copy=True)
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
        stained_glass(img, cell, name.endswith('shattered'), '_tall' in name)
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
    else:
        raise SystemExit(f'decor {name}: no painter')
    return img
