# interior-wall-generator

Redraws the grayscale `indoor-rooms` interior tileset (`source/`) in real materials — drywall,
wood panelling, cinder block, bunker concrete, timber-shored earth (cellars, mines) — into
`content/art-v2/world/indoor/interior-walls/indoor-rooms-<material>.png` + `indoor-rooms-<material>.json`
(sheet name `indoor-rooms-<material>`), and can replace the canonical `16x16-indoor-rooms.*` sheet
in-place (`--ship-base`) so every existing room map draws the material with no gid changes.
The map generator assembles rooms from these pieces (`tools/v2-map-generator/lib/interiors.mjs`,
gid tables in `lib/tiles.mjs`).

```bash
cd .claude/tools/art/world/structures/interior-walls
python3 generate-interior-walls.py                           # every material, to output/ only
python3 generate-interior-walls.py drywall concrete          # just these
python3 generate-interior-walls.py --shadows-enabled false   # no baked shadows (default: true)
python3 generate-interior-walls.py --ship                    # material sheets into content/art-v2/world/indoor/interior-walls too
python3 generate-interior-walls.py --ship-base drywall       # ALSO overwrite 16x16-indoor-rooms.*
```

## Quick look (`--preview-only`)

Iterate with this, not a full build: it renders only what one or two small previews need and writes them to `output/preview-only/` (git-ignored). It never writes `content/art-v2`, sheets, JSON, keys, locks or registries. Run the full command once the preview looks right.

```bash
python3 generate-interior-walls.py --preview-only drywall
python3 generate-wall-shapes.py --preview-only mine-rock --shapes rocky-low-poly
```

Needs numpy and pillow (`pip install -r requirements.txt`; the venv at
`.claude/tools/art/characters/body-sheets/.venv` already has both). A run takes a few seconds. Look at, per
material, `output/mockups/<material>-sheet-4x.png` (every named piece, labelled, solid pieces framed
red) and `<material>-rooms-3x.png` (five floorplans — a small box, a partitioned suite, a two-pier
corridor hall, a long hallway, and a 2-high mass-wall demo — assembled the way interiors.mjs
assembles them), and `output/mockups/compare-3x.png` (every material beside the grayscale template).

## How it works

- **The template is the source of truth, strictly.** `template.py` reads
  `source/16x16-indoor-rooms.png` by its SEVEN exact colours — outline `#3A3A50`, two cap whites,
  three face sages, two floor greys — so the template's own shading variants (the alt side runs, the
  grout) survive every re-skin, and `source/16x16-indoor-rooms.json` for pieces, names,
  descriptions and colliders. Nothing about a piece's shape is in code. The 32px authoring sheet
  (`source/32x32-walls-palette.*`) is the editing master: change it, re-halve, rerun.
- **The template's outline is a dev artifact and is never painted as a line.** Its 1px `#3A3A50` outline is how
  the grayscale master shows its seams while it is drawn. `paint.outline_colour` keeps reading the class (the
  under-cap shade, base shadow, `rough` rim and scree still key off where OUTLINE sits) but colours it from the
  material itself: the cap's lip over the face (a step of the cap), the cap running straight through a corner post,
  a subtle step of the nearest wall colour against floor or void, a contact shadow at a face's foot. Only a solid
  `void_fill` stays dark. `paint.check` fails the build if a hard outline colour is left beside a wall.
- **Indoor walls are flush, full-tile art.** Unlike the outdoor walls there is no damage pass that
  removes pixels: a material only recolours classes and draws texture INSIDE them (seams, courses,
  baseboard, grime), and the build fails if a painted piece's silhouette differs from the template's
  by a pixel. Corners and seams therefore join exactly the way the template's do.
- **Textures are 16-periodic** (`materials.py`, `paint.py`), functions of a pixel's cell coordinates
  and — on a face — of its depth below the wall top. `template.face_depth` keeps a 4px-period
  texture (block courses) continuous up a 2-high wall's stacked cells (cap cell, `face_fill`,
  `face_end`).
- **Shadows are a flag.** `--shadows-enabled true|false` (default true) gates every baked shading
  touch — the under-cap face shade, the wall-base contact shadow, the cap's south lip — so the whole
  set can be regenerated flat later without touching art code.
- **Decor is baked variants, not openings** (`decor.py`; the decals themselves are extracted, graded and shipped
  as an overlay sheet by `.claude/tools/art/world/decals`, and these baked rows are base piece + graded decal).
The exception is the floor-cell passages in ext slots 1066+: `opening_{dark,light,corridor}[_tall_top|_tall_foot]` (a north-wall
gap seen from the south, no door leaf; 1-high / 2-high) and `opening_south_fade[_tall_top|_tall_foot]` (the floor sinking into
the dark through a south-wall `wall_south_opening_jamb_*` U). Applied to `floor_plain_b`; not wired into the map generator yet. Fake windows (boarded / curtained / dark),
  posters, vents, grime streaks, riser pipes with a valve, hairline cracks, and the lore set — wall
  calendar, blood symbol, pinned area map, and the veteran bunkers' checklist / tally marks / last
  words / bare outline / empty brackets, and the shelter set's tornado-safety `emergency_poster` and
  yellow-and-black `shelter_sign` (storm cellar), and the root cellar's `root_tendrils` (roots broken
  through the lagging) and `root_tendrils_hanging` (a fringe of dangling roots, a cobweb), and the
  trailer's `window_blinds` / `window_blinds_broken` (a small aluminium window, venetian blinds shut or
  torn half out) and `ceiling_sag` (a water stain blooming under the cap), and the log cabin's
  `window_shuttered` (four panes between green plank shutters), `antlers` (a mounted rack) and
  `fireplace` (fieldstone chimney breast, mantel, embered firebox), and the garage / workshop's
  `pegboard` / `pegboard_empty` (tools hung in their painted outlines, or only the outlines left), a closed
  roll-up door three cells wide (`rollup_door_west` / `rollup_door` / `rollup_door_east`, run pieces) and
  `rollup_track` (the open door's steel track, on the band ends beside an entrance), and the storefront's
  `window_storefront` / `window_storefront_boarded` (a full-width plate-glass pane in an aluminium frame, a run
  of them one long shop window; plywood nailed over it), per-shop run decor (`movie_posters`, `new_releases`,
  `pharmacy_cross`, `health_poster`, `beer_neon`, `lotto_sign`) and `employees_only` (door casing plus an
  EMPLOYEES ONLY plate, on the band ends beside the stock-room doorway), and the motel's `art_cheap` /
  `art_cheap_crooked` (a seascape print in a thin gilt frame; knocked askew, torn to the backing),
  `window_curtain_heavy` (heavy lined drapes drawn shut under a valance) and `key_rack` / `key_rack_empty`
  (the office's key board, every hook with its key and fob — the key mechanic's prop — or stripped), and the gas station kiosk's `cigarette_ad` (tobacco price board) and
  `ice_cold_sign` (blue ICE COLD drinks sign), and the farmhouse's `cross_stitch` / `cross_stitch_crooked`
  (a framed stitched-heart sampler; knocked askew, glass cracked), `shotgun_rack` / `shotgun_rack_empty`
  (a two-peg wall rack with its double-barrel, or bare) and `cellar_door` (the root cellar's padlocked
  Z-braced plank door, decor only), and the ranger station's `corkboard` / `corkboard_torn` (a framed cork
  notice board — trail closure notice, fire danger card, MISSING flyer; torn down to pin holes and unfaded
  patches, the flyer hanging by one pin — reusable for police stations, offices, schools), and the diner's
  `window_diner` / `window_diner_broken` (a full-width chrome-framed window, venetian blinds drawn — a run reads
  as one long window; blinds torn out onto dark glass), `menu_board` (black letter-board menu), `swing_door`
  (the kitchen's stainless swinging door on `pier_face_start` / `pier_face_end`, the pier end beside its gap)
  and `freezer_door` (the walk-in's insulated jamb, strap hinges, frost, a thermometer; band ends, decor only), and the
  survivor shanty's clue chain `scrawled_notes` (nailed-up scrawled scraps under a sprayed red arrow) / `scrawled_map`
  (a torn map scrap, a route to a circled X, the scrawl under it struck out) and wall gaps `wall_gap` (a torn hole, the
  dark outside showing through) / `wall_gap_tarp` (half-patched with a tarp) / `tarp_patch` (a blue tarp nailed flat), and the boathouse's `fishing_net` (a net with its floats hung from two nails), `fishing_rods` / `fishing_rods_empty` (two rods on wall pegs, or the pegs bare), `lantern_hook` (an oil lantern off an iron wall hook) and `life_ring` (a red-and-white ring buoy), and the greenhouse's `pane_cracked` (a star-cracked pane), `pane_shattered` (a pane smashed out onto the dark weeds outside, shards in the frame), `pane_misted` (condensation fog with drip trails), `vine_creep` (ivy climbing the wall) and `hose_hanging` (a coiled garden hose on a bracket), and the church's `stained_glass` / `stained_glass_shattered` (a jewel-tone lancet window; smashed onto the dark beyond), `stained_glass_tall` / `stained_glass_tall_shattered` (the same two cells tall — head on `wall_run_north`, lower lights and sill on the `face_end` under it, continued by the map generator's `decor.continueDown`), `candle_sconce` / `candle_sconce_out` (an iron two-arm sconce, lit or burnt out under soot) and `arch_trim` (an arched doorway's dressed-stone jamb on band ends and a tall wall's `face_end_east/west`), and the military set's `duty_roster` / `duty_roster_torn` (an olive-drab clipboard of names and ticked shift boxes; ripped off the clip), `propaganda_poster` / `propaganda_poster_torn` (a red / navy / khaki LOOSE LIPS-style star poster; torn half away) and `window_high` / `window_high_boarded` / `window_high_broken` (a small high slit window of wired glass under the ceiling; boarded, or knocked out), and the gun shop's `gun_rack` / `gun_rack_empty` (a long-gun wall rack, two rifles left standing in its rails; stripped to the unfaded outlines), `handgun_board` (a pegboard of handgun hooks, one pistol left), `deer_head` (a mounted deer head on its plaque), `guns_ammo_sign` and `cage_door` (the back cage's locked door on the partition's band ends — latch post, hasp, padlock, KEEP LOCKED tag; decor only), and the police station's `wanted_posters` / `wanted_posters_torn` (three pinned WANTED / MISSING bulletins with mugshot silhouettes; torn down to unfaded patches, one hanging askew), `precinct_map` (a framed street map, blocks tinted into patrol sectors, pushpins) and `armory_door` (the armory's riveted steel jamb with a hazard-striped edge, an ARMORY plate, a keypad and padlocked hasp, on band ends and a tall wall's `face_end_east/west`; decor only), and the stilt shack's `conspiracy_wall` / `conspiracy_wall_torn` (a hermit's yellowed newspaper clippings, a snapshot and a circled spot tacked to the boards, red string zig-zagging pin to pin; ripped down, scraps under the pins, the string snapped) and `dried_fish` (small fish hung by their tails from a cord to dry), and the auto repair shop's `tire_rack` / `tire_rack_empty` (two tires stood in a wall-bracket cradle rail; stripped to one, rubber scuffs left), `fan_belts` (V-belts and a radiator hose off a peg rail), `shop_calendar` (a parts-supplier calendar, a classic car photo over the month grid) and `oil_sign` (a vintage motor-oil tin sign), and the mausoleum's `crypt_niche` / `crypt_niche_robbed` (a burial loculus sealed by an inscribed marble name plate under bronze rosettes; smashed open, a skull and bone in the dark slot), `iron_gate` (a sealed wrought-iron gate over a dark ossuary bay, padlocked) and `cobweb` (a translucent web in the corner under the cap, a spider on a drop strand), and the mess hall's `nutrition_poster` / `nutrition_poster_torn` (a 50s-60s BASIC 7 chow-line chart, the food-group wheel under an olive header; torn half away) and `serving_window` / `serving_window_shuttered` (a pass-through hatch onto the dark kitchen over a stainless sill-counter, a tray left on it; its roll-down shutter padlocked shut — 1-high run only, decor not an opening), and the radio shack's `frequency_chart` / `frequency_chart_torn` (a laminated call-sign / frequency grid with green-yellow-red channel tabs; ripped half away), `cable_tray` (a galvanized cable tray along the face top, tiling edge to edge) with its `cable_tray_west` / `cable_tray_east` / `cable_tray_single` ends (the bundle dropping down the wall to the desks; joined by the map generator's house `decor.runs`), `cable_tray_sagging` (a torn-down length hanging off one bracket, a cut cable) and `transmission_log` (the last transmissions log on a clipboard, art only), and the motor pool's `hoist_chain` (a chain hoist off an I-beam stub — trolley, yellow chain-fall block, load chain and hook, hand-chain loop; one cell) / `hoist_chain_tall` / `hoist_chain_tall_hook` (two cells tall, the hook one a bare chain off an eye bolt) and `rollup_door_tall_west` / `rollup_door_tall` / `rollup_door_tall_east` (the closed roll-up bay door two cells tall for 2-high walls; all five continued by `decor.continueDown`), and the fire station's `chalkboard_roster` / `chalkboard_roster_smudged` (a wood-framed slate duty board, ENGINE 1 / LADDER shift columns of chalk names over a chalk tray; wiped to a haze, a chalk X and tallies scrawled over it), `turnout_hooks` / `turnout_hooks_empty` (a shelf of helmets over hooks of tan turnout coats with reflective stripes; on a 2-high wall the bunker pants and boots stand under them on the face below, `decor.continueDown`; stripped to bare hooks and one helmet, a boot knocked over), `maltese_cross` (the red station emblem) and `extinguisher` (a red extinguisher on its wall bracket under an arrow sign), and the pump house's `pipe_run` (a blue-grey service pipe and thin conduit on strap hangers along the face top, tiling edge to edge) with its `pipe_run_west` / `pipe_run_east` / `pipe_run_single` ends (elbowing down the wall into the floor; joined by `decor.runs`) and `pipe_run_valve` / `pipe_run_leaking` middles (a red gate-valve hand wheel; a rusted joint weeping a drip trail — `decor.runs[].inner`), `valve_wheel` (a riser with a big hand wheel), `pressure_gauges` (a gauge cluster on a manifold), `high_voltage_sign` (DANGER header, lightning bolt, no lettering), `breaker_panel` / `breaker_panel_open` (a grey electrical panel; its door hanging open, breakers bared) and `transformer_cage` (a wall-mounted transformer, bushings and bus bars behind mesh) — shared with the power plant, lab, sewers, bunker generator room; 1-high only, though a run end's drop also comes as a `face_end` tile for a tall wall, `decor.continueDown` — and the factory's `shift_board` / `shift_board_torn` (a whiteboard of shift names and red quota bars; its taped schedule ripped away, a red X), `punch_clock` / `punch_clock_empty` (a time clock beside a time-card rack; stripped to one card, glass starred), `emergency_stop` (a yellow E-STOP box, red mushroom button), `exhaust_fan`, `ventilation_duct` (a galvanized duct dropping to a louvred register), `hard_hat_hooks` / `hard_hat_hooks_empty` (two hard hats and a hi-vis vest on pegs; bare, one cracked hat) and `hearing_protection_sign` (1-high, slots pinned at 563+), and the lab entrance's blast door, checkpoint window, warning signs, evacuation notice and freight elevator (bunker set, slots 603+), and the power plant's `pipe_run_sludge` family (the pipe run as a grimy sludge main with a glowing sight glass; ends, `face_end` drops, `_leaking` glowing drips, `_valve`), `radiation_sign` / `radiation_sign_faded` and `sludge_seep` (both also on mass face START pieces, for networks), `control_annunciator` (+ `_dead`), `sludge_level_gauge` (+ `_cracked`), the chained-off 2-cell `catwalk_ladder` and `radiation_monitor` (slots 878-902), and the tentacle infection's set (slots 644-668, any material; `CONFIG.infection.walls`, reused by the boss lair): `tentacle_burst_small` / `_medium` / `_large` (a torn hole in the wall, arms groping out of it; the large one 2 cells, `decor.continueDown`), `biomass_corner` (flesh climbing a network's face START end + the face END under it; `biomass_corner_west` / `_east` on the 1-high run + `face_end`), `ooze_drip`, `pustule_wall` and `vein_spread` (pulsing veins tiling edge to edge), St. Vesper's haunted church set in the EXTENSION sheet (slots 1000-1065, every level a network so each kind is on the `mass_face_start*` row, 2-cell kinds also on `face_end` via `decor.continueDown` / `continueDownMass`): `portrait_haunted` / `_slashed` (a Vesper ancestor in a gilt frame, eyes glowing red; the canvas slashed), `mirror_cracked` (ebony frame, a star crack, a pale face in the glass), `wallpaper_torn` (damask ripped to plaster and lath, the strip hanging down the wainscot; + `face_end`), `bat_roost` (bats hanging under the cap, guano), `wall_chains` (ring, chains, wrist manacles; leg irons on the `face_end`), `torch_sconce` / `_out` (an iron torch bracket, lit or charred), `wick_sigil` (the Wick's red inverted arch round an ochre candle flame, wax dripped over it), `inverted_cross`, `wax_drip_wall` (black wax runs, pooling at a tall wall's foot; + `face_end`), and face START twins of `stained_glass_tall*` / `stained_glass_tall_haunted*`, `candle_sconce*`, `cobweb`, `crypt_niche*`, `iron_gate`, `ossuary_wall*` (+ `ossuary_wall`'s `face_end`: a shelf, the stack carried on down) — and the boss lair's (slots 984-999, 538-541, 576-579; network face START + the face END under it, `decor.continueDownMass`): the riveted flesh-gripped `boss_door_west` / `boss_door` / `boss_door_east` shutter 3 cells wide and 2 tall (sealed, the eye lit red; `boss_door_half*` stuck half down), `boss_door_open` jambs round a slot (a network `doorTrim`) and the glowing `vein_radiate` (+ `_awakened`) trunks (a network `strips` run) — are drawn over a COPY of a face-bearing piece, on face
  pixels only, so the variant keeps its base piece's silhouette, collider and connecting edges and
  drops into any run the base can. 1-high walls use `wall_run_north_*`; tall walls use
  `mass_face_start_*` (streaks), `face_fill_*` (windows, posters, lore, pipes, cracks) and
  `face_end_*` (vents, pipes, cracks). A pipe runs off its face top and bottom, so stacked tall-wall
  cells continue it. They sit in rows 10+ of each material sheet, `firstgid + 100 + k`; past 100 tiles
  they continue at `firstgid + 300` (rows 30+, `DECOR_OVERFLOW`, after the weathered rows, up to 999). Slots 1000-1999 (`DECOR_EXT` to `DECOR_END`) go in the material's
  extension sheet `indoor-rooms-<material>-ext` (firstgid `EXT_OFFSET` 2000000 + the material's firstgid, slot k at
  cell k - 1000; written only once a slot there is used, and merged into the material by the map generator's
  `indoorSheet`), so no material block ever has to move. `DECOR`
  is append-only: a new kind goes at the end so no shipped gid moves. An entry `(name, applies, at)` pins its
  tiles to decor indices `at`.. (a reserved slot range, skipped by the sequential entries), so agents adding decor
  in parallel never shift each other's gids.
- **See-through walls are materials, not new pieces.** `cage` (1px bars + crossbar over a fixed dim
  "beyond" tone) and `glass` (panes, mullions, a diagonal glint) re-skin the same template pieces,
  so they corner and join exactly like every other wall. The beyond-tone is not any floor, so a
  cage reads right in whatever room it stands.
- **Gids are append-only.** New materials take 1000-gid blocks from 600001 (100001-~460000 is the
  outdoor building sheets'; interior object sheets take 700001+). Each material owns 1000 gids (`FIRSTGIDS`): drywall 60001,
  wood-panel 61001, cinderblock 62001, concrete 63001, wallpaper 64001, clinical 65001,
  sewer-brick 66001, steel 67001, stone 68001, cage 69001, glass 70001, wallpaper-floral 71001, wallpaper-trellis 72001,
  drywall-painted 73001, shored-earth 74001, wood-panel-dark 75001 (dark 70s trailer paneling), log 76001 (stacked
  round logs, chinking, sawn log ends at cap corners — cabins, sheds, ranger stations, barns), stud-plywood 77001
  (bare 2x4 studs and fire blocking over plywood sheathing — garages, auto shops, sheds, barns), drywall-commercial
  78001 (storefront mauve-taupe drywall; its face `ceiling_trim` bakes a drop-ceiling edge strip along every
  wall top, black vinyl cove base), cinderblock-painted 79001 (motel block under cheap cream-peach paint,
  soft painted-over joints, brown rubber base), diner-panel 80001 (diner mint enamel panels, chrome cap trim and
  strip band, pink pinstripe, black-and-cream checker frieze; face kind `diner`), corrugated 81001 (galvanized corrugated
  sheet metal, vertical ribs, screwed lap seams bleeding rust, concrete curb, slab floor; weathered twins rust via
  `weather_tint` — warehouses, factories, auto shops, motor pools), scrap-patchwork 82001 (the `corrugated` ribs as
  mismatched galvanized / rusted-out sheets and plywood boards, dirt banked at the foot, dirt floor — shanties, squats), glass-greenhouse 83001 (clear green-tinged panes in
  white-painted glazing bars, a pane lap, a painted kickboard with algae over it, white ridge cap, gravelled earth floor;
  face kind `greenhouse`, not in `noDecor`, weathered twins grow algae — greenhouses, conservatories), weathered-plank 84001 (sun-silvered grey-brown vertical boards, damp streaks and moss at the foot, grey dock planks; face kind `planks` — boathouses, stilt / fishing shacks, docks), military-block 88001 (THE shared military wall: painted block, light grey over an olive-drab lower band — `blocks` with a `dado` from face depth 5, a dark dividing line — black rubber base, sealed grey concrete; barracks, mess hall, armory, radio shack, command building, bunker level 1), quonset 605001 / quonset-olive 606001 (the Quonset hut's galvanized / olive-drab half-cylinder shell, face kind `quonset`: ribs darkening toward the top as it arcs overhead, arched rib seams, a bolted purlin, timber curb; decor `louvre_vent`, `end_door` (door leaf swung open beside the doorway, band ends + `face_end_east/west`), `arch_rib` (run + face_end)), barn-board 610001 (faded barn-red vertical boards flaking to grey wood, daylight through some of the gaps, a raw timber girt, straw at the foot; face kind `barnboard`, weathered twins strip toward bare wood — barns, stables; decor at pinned slots firstgid+583..597: `hanging_tackle` / `hanging_tackle_empty`, `fork_rack` / `fork_rack_empty`, `feed_chute` (all run + face_end, `decor.continueDown`), `horseshoe_hook`, `barn_window` / `barn_window_broken`, `saddle_rack` / `saddle_rack_empty`), concrete-shelled 609001 / concrete-scorched 614001 (war-torn concrete ruins: raw board-formed concrete under plaster knocked off in patches, bullet pocks, a broken-down cap of crumbled aggregate with rusted rebar ends poking up — cap `broken`; face kind `shelled`, the scorched twin soot-blackened toward the top via `soot`; decor at pinned slots firstgid+543..562: `wall_breach` / `wall_breach_rubble`, `bullet_pocks` / `bullet_pocks_heavy`, `blast_scar` (run + face_fill), `rebar_stub`, `soot_plume`, `window_blown`, `window_sandbagged`, `pipe_snapped`, `plaster_peel` (run), `breach_trim` (ragged jamb: band ends + `pier_face_start/end`)), bunker-steel 611001 / bunker-concrete 612001 (THE shared bunker wall set — lab surface entrance, every bunker level: heavy riveted olive-grey plate, weld-beaded seams, chipped paint, a riveted kick plate at a tall wall's foot, face kind `bunker_steel`; smooth reinforced concrete in formwork panels with tie holes, a hazard stripe over a grey-green painted wainscot on a tall wall's lower face, face kind `bunker_concrete`, weathered twins spalled to bare rebar via `weather_spall`; decor at pinned slots firstgid+603..622: the vault's 3-wide 2-high `blast_door_west` / `blast_door` / `blast_door_east` (+ `blast_door_dented_*` ransacked, `blast_door_lockdown` lit-lamp middle; run + `face_end`, `decor.continueDown`), `checkpoint_window`, `warning_signs`, `evacuation_notice` / `evacuation_notice_torn` (run), `freight_elevator` (run + `face_end`); the blast-door vestibule's at firstgid+763..774: `blast_door_jammed` (the jammed-open blast door's jambs, band ends + `face_end_east/west`, a `doorTrim`), `airlock_light_red` / `_green` / `_amber` / `_dead`, `intercom_panel` (+ `_smashed`), `decon_procedure` (+ `_torn`) (run); the Level 1 bunker wing's at firstgid+803..826, all on a network's face START row: `bulkhead_frame` (the corridor door slot's riveted, hazard-edged jamb — `mass_face_start_east/west` + `face_end_east/west`, `pier_face_start/end` as a full post; a network `doorTrim`, its END via `decor.continueDownMass`), the emergency-lighting strip `emergency_strip` / `_red` / `_dead` (conduit + caged lamp tiling edge to edge, junction boxes on `_west` / `_east`; a network's `strips`), `wing_sign_dorms` / `_armory` / `_mess` / `_power` / `_guard` / `_down` (pictogram placards, `mass_face_start`; a network room's / entrance's `sign`) and `level_stencil`), mine-rock 617001 (mine galleries and caves: raw grey-brown rock in irregular fractured lumps, only some borders split into fissures, faint strata, scree at the foot, a `rough` cap of knobs and crevices with a ragged crumbling rim — face kind `rock`; decor at pinned slots firstgid+903..939, on a network's face START row: `timber_support` / `_broken` (post-and-lintel set, `mass_face_start` + `face_end` + run; `decor.continueDownMass` / `continueDown`), `timber_frame` (the door / exit slot's timber jamb, a network `doorTrim` like `bulkhead_frame`, also on the 1-high run's cut ends), `ore_vein` / `_glint`, `water_seep`, `mine_warning_sign`, and mass face START twins of `root_tendrils` / `root_tendrils_hanging` / `lantern_hook`), tunnel-rock 621001 (the sludge pipeline galleries' rock-and-concrete tunnel wall: the `rock` face under a crown of sprayed shotcrete with rock-bolt plates, drill-hole traces, a `rough` cap — face kind `tunnel_rock`; decor at pinned slots firstgid+960..979: the `pipe_run_sludge` family on a network's face START row (`mass_face_start*` + `face_end_east/west` drops — a network `strips` run with `runs` ends / `inner` valve and leaking cells, `decor.continueDownMass`), `tunnel_lamp` / `tunnel_lamp_dead` (a caged work lamp) and `distance_marker` (run + `mass_face_start`)), duct-steel 623001 (the vent crawl network's galvanised sheet-metal ductwork: riveted standing seams and lap joints, a cross-break crease, a cylindrical sheen banding each sheet, dust at the foot — face kind `duct`, weathered twins stain toward oily dust; decor at pinned slots firstgid+940..957, on a network's face START row: `fan_unit` / `_dead` (inline fan behind its guard, spinning / stopped and broken), `duct_seam` (flanged joint band, + `face_end` via `decor.continueDownMass`), `duct_louver`, `duct_dent`, `duct_scratches` (claw marks), `duct_access_panel` / `_open`, `duct_light_slot` (lamplight through a split seam); and at firstgid+980..983 `wall_vent_cover` (a closed louvered wall-vent grille, run + `mass_face_start*`, for bunker-steel / bunker-concrete / clinical walls beside the `wall_vent` interactable)) sewer-brick-arch 631001 (the sewers' barrel-vaulted red-brown brick, `sewer-brick`'s twin: a rowlock arch ring darkening as the vault turns overhead, a dressed stone impost course, bowed stretcher courses, slime in the joints, a tide line and a slimed foot on a tall wall; face kind `sewer_arch`; decor shared with `sewer-brick` at pinned slots firstgid+726..736, 748..762 and 783..800: the 2-cell barred culvert `grate_gate` (+ `_locked` chained, `_pried` bars wrenched apart; `decor.continueDown` / `continueDownMass`), `grate_gate_open` (the swung-open gate as a slot's jambs, a network `doorTrim`), `drip_pipe`, `outfall_pipe`, `rusted_rungs`, `slime_streaks`, the `water_main` strip (+ `_leaking`), `sewer_stencil_storm` / `_main` and `void_breach`), bunker-infested 641001 (the tentacle infection's level-3 wall and the boss lair's cavern wall: the `bunker-steel` plate overgrown with wet flesh, veins along the seams, pustules, a flesh-crusted cap — face kind `bunker_infested`, cap `flesh`; weathered twins bruise), gothic-stone 642001 (the haunted church nave: `stone`'s dressed blocks in charcoal and black slate), and St. Vesper's haunted levels: haunted-wallpaper 643001 (the Vesper house rooms — peeling violet-and-black damask under a gilt picture rail, over a high ebony raised-panel wainscot from face depth 7; face kind `damask`), crypt-stone 644001 (level 1 crypt: old greener-grey rough-dressed ashlar, uneven head joints, pitted and chipped, moss in the joints and at the foot, saltpetre wicking out of block beds; face kind `crypt`) and ossuary-bone 645001 (level 2 catacombs: courses of skulls between rows of femur ends set in dark mortar, bone chips at the foot; face kind `ossuary`); level 3 "The Hollow" reuses mine-rock and its timber decor (50001-54xxx are the
  outdoor wall materials).
  A new material takes the next free thousand. Piece k of a material is `firstgid + k`, with k the
  template gid minus 4201 — same layout, names, and colliders as the template.
- **Weathered twins** (`weather.py`). Every named base piece again at `firstgid + 200 + k` (rows
  20-29), recoloured only — grime blotches, a water streak down a face, a chipped cap, floor dust —
  and nothing within 2px of a cell edge or on an outline, so a weathered piece meets a plain one
  exactly. The build fails if a twin moves its silhouette or touches the margin. Decor keeps 100-199 and 300-999, then 1000-1999 in the extension sheet.
- **`--ship-base` ships only the 10x10.** `trees` owns gid 4301+, so the canonical
  `16x16-indoor-rooms.*` can never grow; decor exists only in the per-material sheets. The game
  registers every `static/*.json` (`SpriteAtlas.ts` glob), so a shipped material sheet is live as
  soon as a map uses its gids. Currently shipped base: **drywall**.

## Wall shapes

Walls come in more shapes than the flat, hard-90-degree v1 art. A **shape** is a pixel-level variation of any
material's painted pieces; it is not a material (`MATERIALS` stays as it is, `ledge`/decor/door tables keep keying on
the material string). `materials.SHAPE_LISTS` is each material's list; a material left out ships `flat-90` only, which
is the flat sheet, unchanged (byte-identical to its sheet before shapes existed).

| Shape | Look | Spills onto the floor | Decals |
|---|---|---|---|
| `flat-90` | the flat sheet | no | yes |
| `rounded-top` | radius-3 rounding on every convex silhouette corner, new edge lit NW / shaded SE | no | no |
| `bevel-chamfer` | a 1px cap bevel: NW lit, SE and the cap's lip shaded | no | no |
| `rough-damaged` | chips on the silhouette as two planes of exposed broken stone, hairline cracks across the face | no | yes |
| `bumpy-varying` | rounded 8px lobes, up to 4px deep, pushed out over the floor at the foot; side walls wobble 0-2px into the room | yes | no |
| `rocky-low-poly` | faceted walls, a row of rounded stones along the foot and up the floor side of the walls, like the outdoor cliff's foot | yes | no |

Brick / stone (`sewer-brick`, `sewer-brick-arch`, `stone`, `gothic-stone`, `crypt-stone`) ship `rounded-top`,
`bevel-chamfer`, `rough-damaged`; concrete (`concrete`, `concrete-shelled`, `concrete-scorched`, `bunker-concrete`)
`rounded-top`, `rough-damaged`; rock / cave (`mine-rock`, `mine-wet-rock`, `mine-crystal`, `tunnel-rock`,
`shored-earth`, `ossuary-bone`) `rounded-top`, `rough-damaged`, `bumpy-varying`, `rocky-low-poly`. Wall decals and
baked decor exist only on `flat-90` and `rough-damaged` (`shapes.shipped.DECALS`): the other shapes' sheets have no decor
rows and the map generator never rolls decor there (`CONFIG.interiorMaterials.shapes.decals`).

```bash
python3 generate-wall-shapes.py                           # every material x shape, to output/
python3 generate-wall-shapes.py mine-rock --shapes rocky-low-poly
python3 generate-wall-shapes.py --ship                    # sheets into content/art-v2/world/indoor/interior-walls, shape-tables/ for the map generator
```

**How a shape is built** (`shapes/`). A shape is drawn across a whole floorplan, not per tile (`shapes/shipped.py`),
so a shape may change the silhouette and paint pixels the template leaves empty, in the floor cell beside a wall. Shape is
shown only with cel shading of the material's own colours (lit NW, shaded SE) and by adding or removing wall pixels,
never with outline-coloured pixels. Light and the 3/4 view match the rest of the game. The result is cut into tiles:

- the **default tile** of every wall piece sits at the flat sheet's index, so the skin maps `firstgid + (gid - base.firstgid)` unchanged. The sheet is
  `indoor-rooms-<material>--<shape>` (decor rows only on decal shapes, weathered twins at +200, decor extension at +2,000,000).
- a piece's edges depend on what it joins (a partition meeting a side wall, a pier meeting a band), so a piece also has
  **context tiles**: the 8 neighbours of a cell (`shapes/contexts.py` `context_key`, mirrored in `lib/wall-shapes.mjs`)
  pick the tile. The set of contexts comes from every interior map and the floorplans in `shapes/plans.py`; only the contexts
  that change a tile are kept (`shape-tables/<shape>.json` `ctx`). Rebuild the sheets after a map layout changes.
- the run pieces (`shapes.shipped.RUN_PIECES`) of `rough-damaged`, `bumpy-varying` and `rocky-low-poly` have **2 variants**
  that hide the 16px repeat. Features that differ between variants stay clear of the cell edges they join on.
- a **spill** is what a wall piece paints in the bare floor cell south, west or east of it, a separate tile per (piece, variant,
  side), placed on the `wall-spill` / `wall-spill-w` / `wall-spill-e` layers (above the floor, below furniture, walls and the
  player). Each is contained in its piece's own columns (or rows), so no two walls ever paint one pixel.
  Spill tiles are **not solid**: the map generator's connectivity checks and the game's tile-level collision grid read whole
  cells, so a partly-solid footing would block a whole cell. The footings are scenery the player walks over.

The context, variant and spill tiles are in `indoor-wall-extras-<material>--<shape>` (`firstgid` of the shaped sheet + 4,000,000).
The sheet blocks: `generate-wall-shapes.py` `SLOTS` (append-only, one 1000-gid block per pair from 7,000,001; the pairs are
listed there in order, the decor extension at +2,000,000 and the extras sheet at +4,000,000).

**Build-time checks.** For every material and shape, every context of a group must come out the same as its representative;
every variant must match its default on the edges it joins; and floorplans and real maps (`CHECK_PLANS`), rebuilt from tiles
alone the way the map generator lays them (`build.rebuild`), must equal the shape drawn across the whole plan, pixel for pixel.
This replaces the flat sheets' "silhouette equals the template's" check for shaped pieces, which may differ from the template on purpose.

**Doors and ledges.** `.claude/tools/art/world/structures/doors` draws `doors-indoor-<material>--<shape>-*` on each shaped sheet's `wall_run_north`;
`doorSprites(type, material, side, shape)` picks them. The interior ledge sheets are flat and keyed by material: a ledge
keeps a clear cell between itself and a wall, and spills never land on a ledge cell, so they do not meet.

## Rules

- Never edit a generated PNG or JSON; edit the template, a palette or a texture recipe and rerun.
- Never delete `source/` — it is the only copy of the grayscale master; the shipped
  `16x16-indoor-rooms.*` gets overwritten by `--ship-base`.
- Rooms are 1 or 2 walls tall at most (`wh1`/`wh2` in `.dev/features/INDOOR-ROOM-CHECKLIST.md`).

## In the map generator

`tools/v2-map-generator` paints every room in the template gids, then `skinInteriorWalls`
(`lib/interiors.mjs`) moves it onto its material as the room's last pass and lists
`indoor-rooms-<material>` as the room's tileset. The material is rolled per building from
`rooms[].interiorWalls` (e.g. `INDUSTRIAL_INTERIORS` on the industrial chunks), else
`CONFIG.interiorMaterials.byRegion[region]`, and nested back rooms inherit it. Decor:
`CONFIG.interiorMaterials.decor` (chance per plain north-run cell, weights per kind, `byMaterial`
multipliers — bunkers grow pipes, stone grows cracks and blood), with `windowless` materials never
rolling a fake window and `noDecor` (cage, glass) never rolling any. **The house wall set** — drywall,
drywall-painted, wallpaper, wallpaper-floral, wallpaper-trellis, wood-panel, clinical, plus the
`photo_frame` / `photo_frame_crooked` / `light_switch` / `outlet` / `door_trim` decor — is drawn per
zone by `CONFIG.houseInteriors` (`HOUSE_WALL_SET`, lib/houses.mjs), `door_trim` on every band end
beside a doorway. A new material here needs only
a sheet shipped with `--ship` and a weight in one of those tables.

**Mixed-material rooms.** `rollPartitionMaterials` can build a room's interior partitions — each
pier, and the side room's wall — in a second material (`CONFIG.interiorMaterials.partitions`, per
room material, e.g. concrete rooms get cage bars, clinical rooms get observation glass). One
partition material per room, each partition taking it with `partitionShare`. Only a partition's
body changes; its tees into the ring stay in the room's material, so a material seam never crosses
the ring. The room lists every sheet it drew from in `tilesets`.

**Tall walls, weathering, lore, bunkers.** A room's north wall is 2 high with
`interiors.perimeter.tallNorthWallChance` — `wall_run_north` over `face_end`, stacked as the
reference room does, with doorways cut through as a slot and piers dropping through the face. That
lower face row decorates: a pipe on the run continues down into it, else it may roll `decor.lowKinds`
(vents, cracks). Plain cells take their weathered twin with `weathered` (walls) / `weatheredFloor`.
`CONFIG.bunkers` places AUTHORED rooms (`placeBunker`): fixed size and wall height, no pier layout,
and `lore` pinning decor by hand (`resolveLorePins`): `{ decor, x }` on the north run, `{ decor, x, y }`
on an exact cell, or `{ decor, on: ['partition', 'mass', 'north'] }` — the first kind of wall that has
room, picked by seed, so a pin needs no knowledge of the layout its room rolls. Mass faces take lore
through their own decor tiles (`mass_face_start*_calendar` / `_blood_symbol` / `_wall_map` / `_poster`);
cage and glass partitions never take it. Chunk 0's bunker pins the "Day 20" calendar, and
`rooms[].interiorLore` pins into a chunk's first building interior (Residential South: the scientist's
blood mark, `SCIENTIST_MARK`). A room with lore rolls no other run decor. The bunker is entered through the `bunker_hatch` interactable
(.claude/tools/art/world/props `models/bunker-hatch/`): opened by hand, walked over, the open shaft
the way down. In a 2-high room the side room's partition is 2 high too (`layout.tallPartitions`),
its face row in the same material as its run; piers already show a two-cell face. Wide 2-high rooms
may stand free MASS walls (`interiors.masses`, `paintMasses`): a cap row, maybe a second, the face-start
row and a face end — each placed only where it leaves the floor one connected region. Authored rooms
take `exitType` (the bunker climbs out by the `bunker_ladder`) and `furniture` on the objects layer
(`{ sheet, object, x, y }`, e.g. .claude/tools/art/world/props's `bunker-props`).

**Shapes in the map generator** (`lib/wall-shapes.mjs`, `CONFIG.interiorMaterials.shapes`). A room of a cave, mine, sewer or catacomb
material rolls a shape by weight from its own stream (`seedSalt` 0x5A9E; no other roll moves, and a room that rolls `flat-90`
is byte-identical to before), kept in `spec.wallShape` separate from `spec.material`. The skin then draws the room in
`indoor-rooms-<material>--<shape>`, swaps a wall cell to its context tile and, for a plain run cell, to a variant, and
`placeWallSpill` lays the spill tiles on the three `wall-spill*` layers once ledges and furniture are down. Decor, lore pins and
decals never land on a shape without decor rows: scenery lore (`shapes.optionalLore`) is dropped there, a room with a real
clue rolls only `flat-90` / `rough-damaged`, and a house never takes a shape. Doors take the shaped frames.

## TODO (next checkpoints)

- Crowbar / body-armor PICKUPS in the bunker (the tool shelf only draws them).
