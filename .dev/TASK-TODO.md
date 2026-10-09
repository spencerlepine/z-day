## Play-Testing bugs

-> [PROMPT READY] Music generator, import music into my game!!
  -> commit -m 'v0.4.5: create music generator tool + theme'
  -> /home/spenlep/workplace/z-day/.dev/features/INTEGRATE-NEW-MUSIC.md

## Guidelines

Do not git add or commit anything
Do not run full npm run build - it could break other AI agents, or attempt to build incomplete tool code.
Do not run full map generation script - it could break other AI agents, or attempt to build incomplete tool code.
When a task is complete, lift & shift the entire bullet point block to this doc: /home/spenlep/workplace/z-day/.dev/TASK-DONE.md
If you need human approval, use the built-in question tool: render short title summarize what to play-test or validate (like art, with file path links), and then two choices APPROVED/UNAPPROVED/<COMMENTS>

## Ideas

### Build static wreck variations for the tank [STATUS: TODO]
- **Description:** Create burnt, damaged and abandoned static variations of the tank, no turret, in both olive and tan colorways and all 4 facings, built from the existing 3D models. Wire them into map generation (the `army-vehicle` props family) and DEV_TEST_PLACEMENTS. Closes the "burnt / damaged variants TODO" noted for the static tank in TASK-DONE.
- **Effort:** L
- **Parallelizable:** yes
- **Model:** fast
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Whether wrecks replace or sit alongside the intact stills in the army-vehicle family; spawn weights.

### Build static wreck variations for the humvee [STATUS: TODO]
- **Description:** Same as the tank wrecks task, for the humvee: burnt, damaged and abandoned static variations, no turret, olive and tan, all 4 facings, wired into map generation and DEV_TEST_PLACEMENTS. The later Medical Humvee task forks from these. The old "Humvee" bullet (finalize art, hull-only/turret variants, static vs mountable spawn) was stale and is dropped.
- **Effort:** L
- **Parallelizable:** yes
- **Model:** fast
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Same as tank. Should run before the Medical Humvee task.


### Want

### Make potatoes throwable and consumable [STATUS: TODO]
- **Description:** Potatoes can be eaten from the inventory (consumable) AND thrown like a grenade when equipped in a slot bar slot. Slot bar supports both: W eats, D throws. Reuse the existing throwable code and the item's existing consume behavior; one ItemId, no new item. Thrown potato does 5 damage, no blast, and is lost after the throw. Needs a throw sound (Sound Design Agent per AGENTS.md) and a small potato projectile sprite.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** fast
- **Type:** new game mechanic
- **Needs design doc:** no
- **Open questions:** none

### Add exploding potato throwable [STATUS: TODO]
- **Description:** A new throwable weapon like the grenade, but a potato: a loot item with its own new item sprite. Reuse the thrown-potato projectile sprite from the "Make potatoes throwable and consumable" task for flight art. When it lands it explodes immediately (no fuse). One new ItemId mapped to a contract category, added to loot tables. Goes through the existing grenade/explosive code and damage choke points. Needs an explosion sound (Sound Design Agent per AGENTS.md; reuse the grenade explosion if it fits).
- **Effort:** M
- **Parallelizable:** no (depends on the thrown-potato sprite task; throwables, items, loot tables)
- **Model:** fast
- **Type:** new weapon
- **Needs design doc:** no
- **Open questions:** Blast radius/damage (default: grenade values); which containers drop it and how rare.

### Add mortar mountable weapon [STATUS: TODO]
- **Description:** New mountable weapon: a mortar that fires indirectly. The player aims at a ground point and a lobbed shell arcs there and explodes with an area blast. Infinite ammo with a cooldown, independent of the Mounted Gun HUD/ammo work. Not one of the five rejected mounted weapons. Needs its own art and sounds (Sound Design Agent per AGENTS.md).
- **Effort:** L
- **Parallelizable:** no (touches mounted-weapon code, projectiles/damage choke points, sound, art)
- **Model:** smart
- **Type:** new weapon
- **Needs design doc:** yes
- **Open questions:** Targeting UX (cursor vs reticle range), blast radius/damage, whether blast hurts the player, minimum range.

### Add off-hand slot with hold-to-block shield [STATUS: TODO]
- **Description:** Add a generic off-hand equipment slot, with a shield as the first item. The player holds a key to block, which makes combat a little easier. Other off-hand items (torch, knife, etc.) can come later. Original question was how Core Keeper handles blocking; the agent should look at that for reference in the design doc. Needs equipment, input, damage choke point, and AI contract category mapping to be considered.
- **Effort:** L
- **Parallelizable:** no (player, input, equipment/inventory, damage choke point, AI contract)
- **Model:** smart
- **Type:** new game mechanic
- **Needs design doc:** yes
- **Open questions:** Block cost (stamina?), frontal arc vs full, perfect-block/parry, shield durability, art and sounds.

### Build static medical humvee [STATUS: TODO]
- **Description:** A static olive-green "medical" humvee: red cross markings and a stretcher/box on the back, no turret, horizontal and vertical facings only. Ship intact plus burnt and damaged versions, forking from the humvee wreck variations once those exist. Wire into map generation near clinics/infirmary and into DEV_TEST_PLACEMENTS.
- **Effort:** M
- **Parallelizable:** no (depends on the humvee wreck variations task; shares the army-vehicle props family)
- **Model:** fast
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Exact placement rules (which chunks/buildings).

### Add big industrial fans with spinning animation [STATUS: TODO]
- **Description:** Add big industrial fans as static world objects with a spinning animation, animated the way water is. Multiple sizes (2x2 and larger). Place outdoors in the industrial chunks (Industrial Zone, Factory Grounds, Warehouse District) and indoors in factory, power plant and warehouse. Two collision styles: a half-tile-high solid fan with a collider, and a grated/see-through top fan the player can walk over.
- **Effort:** L
- **Parallelizable:** no (touches map-gen config and the tile/object animation system)
- **Model:** smart
- **Type:** new world object
- **Needs design doc:** no
- **Open questions:** Whether the animation reuses the water-frames mechanism or needs a new one; sizes; sounds (fan hum) via Sound Design Agent.

### Add water depth shading [STATUS: TODO]
- **Description:** Regular water (ponds, lakes, rivers) should get darker toward the middle and deeper areas, using more shades than the current one or two fill colors. Swamp water and indoor liquids are out of scope. Needs new ground tile sheets plus map-gen distance-from-shore logic; water edges and sunken-pond pieces must keep working.
- **Effort:** M
- **Parallelizable:** no (ground tiles, map generation, water edge pieces)
- **Model:** smart
- **Type:** ground tile
- **Needs design doc:** no
- **Open questions:** Number of depth steps; whether animated water frames need a variant per shade.

### Fix door arrival position for same-level transitions [STATUS: TODO]
- **Description:** Entering a south-facing door spawns the player in the north part of the room. Vertical transitions (hatches, ladders) are fine and out of scope. For same-level transitions (overworld building doors and indoor room-to-room doors) the player must arrive at the matching wall, so entering through a south door lands them in the south part of the room. Fix in map generation by aligning door positions between linked rooms so the horizontal transitions line up logically, then regenerate maps.
- **Effort:** L
- **Parallelizable:** no (map generation, door transitions, regenerates all maps)
- **Model:** smart
- **Type:** bug fix
- **Needs design doc:** no
- **Open questions:** none

### Rework night vision and headlamp to require a carried battery [STATUS: TODO]
- **Description:** Night vision goggles and the headlamp currently drain a battery and it runs out too fast early game. Change them so they only work while the player is carrying a battery in the inventory. The battery is never used up and has no drain, timer or tracked percentage (too complex for this game). All batteries behave the same.
- **Effort:** M
- **Parallelizable:** no (item use, equipment, HUD, game-store)
- **Model:** smart
- **Type:** new game mechanic
- **Needs design doc:** no
- **Open questions:** What the HUD shows when no battery is carried; how existing drain code and battery-percent state get removed.

### Add Power Pack battery item [STATUS: TODO]
- **Description:** Add a "Power Pack" loot item: a second battery item with exactly the same function as the normal battery (carrying it enables night vision and headlamp). Uncommon/rare, dropping from military, industrial and lab containers. One ItemId, mapped to a contract category. Do after the battery rework task.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** fast
- **Type:** new loot item
- **Needs design doc:** no
- **Open questions:** Kept as two tasks by assumption (split question was unanswered); confirm. Depends on the battery rework.

### Add weapon knock-back on enemies [STATUS: TODO]
- **Description:** Some weapons knock enemies back when they hit. Data-driven per weapon (a weapon stat, not a code switch), starting with heavy weapons: shotgun, heavy melee, explosives. Enemies only for now; knocking the player back is not included. Goes through the existing enemy damage choke point. Kept separate from the stun task.
- **Effort:** M
- **Parallelizable:** no (damage choke points, weapon stats, enemy AI)
- **Model:** smart
- **Type:** new game mechanic
- **Needs design doc:** no
- **Open questions:** Knock-back distance per weapon; bosses and heavy enemies immune?; wall collision handling.

### Add stun on hit for some attacks and weapons [STATUS: TODO]
- **Description:** Some attacks and weapons stun their target: the player or an enemy can't move for about 0.2s, so getting hit feels like it crippled you for a moment. Applies to both player and enemies, set per attack/weapon as data. Not a debuff (that would render a status icon): it is internal game logic like knock-back, with no animation, just freezing the target in its current position (or mid-roll) and flashing it white for a few frames as the indicator. Dt-driven timers only.
- **Effort:** M
- **Parallelizable:** no (damage choke points, player movement, enemy AI)
- **Model:** smart
- **Type:** new game mechanic
- **Needs design doc:** no
- **Open questions:** Which attacks/weapons stun; whether dodge-rolling can break/avoid stun; bosses immune.

### Add player movement coast on release [STATUS: TODO]
- **Description:** Movement feels rigid. After the player releases a direction, keep them moving with a short ease-out of about 0.1s before stopping. Player only, behind a tuning constant beside the player stats. Must not emit new data to the frozen AI contract.
- **Effort:** S
- **Parallelizable:** no (player movement, physics, input)
- **Model:** smart
- **Type:** new game mechanic
- **Needs design doc:** no
- **Open questions:** Exact duration; behavior against walls and during dodge-roll or mounting.

### Add mountable sentry turret weapon [STATUS: TODO]
- **Description:** New mountable weapon with a big 3D-modelled sentry/turret: a stationary base that doesn't rotate when the weapon aims, and the player operates it. Aiming is a 360 turntable with the base art staying static (an earlier idea of a fixed one-way cone was set aside). Must not be a re-skin of the rejected mounted weapons (flamethrower, tesla-arc, water-cannon, gatling, buzzsaw). Needs sounds (Sound Design Agent per AGENTS.md).
- **Effort:** L
- **Parallelizable:** no (mounted weapon code, map gen placement, sounds)
- **Model:** smart
- **Type:** new weapon
- **Needs design doc:** yes
- **Open questions:** What it fires and how it differs from the existing mounted guns; ammo/overheat (see Mounted Gun HUD); where it spawns.

### Build LAN multiplayer Phase 2 (network layer) [STATUS: TODO]
- **Description:** Finish the multiplayer feature by implementing Phase 2 exactly as specified in `.dev/features/MULTIPLAYER-PHASE-2.md` (dumb relay server plus a `src/net/` sync layer, host-client, 2–4 players on a LAN). The design decisions are locked in the design doc; don't re-litigate them. Phase 1 (store split) is done; nothing in Phase 2 is built yet. The spec is the prompt: the agent should read it, stop at its checkpoints, and respect its containment rule (narrow seams in existing files).
- **Effort:** L
- **Parallelizable:** no (core game loop, player singleton, store, damage choke points)
- **Model:** smart
- **Type:** new game mechanic
- **Needs design doc:** no (design doc and spec both exist)
- **Open questions:** You named `.dev/features/MULTIPLAYER-DESIGN-DOC.md` as the design doc, but the features dir only has `MULTIPLAYER-IDEA.md` (which the spec calls the decision record). Confirm the filename or rename.

### Add enemy lock-on [STATUS: TODO]
- **Description:** A lock-on key makes the player keep facing the nearest or selected enemy during a battle (Zelda Z-targeting style), toggled or held. Player on foot with all weapons; mounted guns keep manual aim. Needs a new input Action (never raw keys), plus controller and mobile layouts.
- **Effort:** M
- **Parallelizable:** no (input, player facing, combat, HUD)
- **Model:** smart
- **Type:** new game mechanic
- **Needs design doc:** yes
- **Open questions:** Toggle vs hold; target switching; visual indicator on the target; behavior when the target dies or leaves range.

### Add ground spike traps [STATUS: TODO]
- **Description:** Floor holes that shoot spikes out when something walks over them, after a tiny telegraphed delay. They hurt both the player and enemies, then retract and re-arm. Needs art, damage through the existing choke points, and sounds (Sound Design Agent). Place via map generation (ruins, military, indoor rooms) and also add to DEV_TEST_PLACEMENTS.
- **Effort:** L
- **Parallelizable:** no (new interactable, damage choke points, map generation)
- **Model:** smart
- **Type:** new world object
- **Needs design doc:** no
- **Open questions:** Damage amount and re-arm time; which rooms/chunks get them; overlaps the "traps" item in the missing-gameplay-mechanics bullet.

### Add sidewalks to Fort Ridgeway [STATUS: TODO]
- **Description:** Concrete sidewalks already ship (Material.SIDEWALK, town and desert chunks), so no new tile is needed. Add them to the military base, Fort Ridgeway, which TASK-DONE lists as a TODO. Reuse the existing tile through map-gen config and regenerate maps.
- **Effort:** S
- **Parallelizable:** no (map-gen config, regenerates maps)
- **Model:** fast
- **Type:** ground tile
- **Needs design doc:** no
- **Open questions:** Where in the base the sidewalks run.

### Add mounted gun HUD (ammo and heat) [STATUS: TODO]
- **Description:** While on a mounted gun, show in the bottom-left corner of the UI a little ammo bullet icon (showing the bullet type) with the ammo count, or an infinity symbol for infinite mounts, above the item name text. We already render the temperature thermometer for overheating inline - we don't need to duplicate that. Reads existing mounted weapon state. Follows the Bunker UI theme rules in AGENTS.md.
- **Effort:** S
- **Parallelizable:** yes
- **Model:** fast
- **Type:** UI feature (new category)
- **Needs design doc:** no
- **Open questions:** Works fully only once the ammo system task lands; until then it shows infinity.

### Add mountable ammo system [STATUS: TODO]
- **Description:** Mounted weapons can either be infinite or consume ammo; both still overheat. Consumable mounts draw ammo from the player's inventory and burn rounds fast, so even a stack of 99 depletes and the player has to run back and forth to restock. This is built-in difficulty balancing so they can't shoot forever. Per-mount inventories are out of scope (separate Big Feature item about static-object inventories).
- **Effort:** M
- **Parallelizable:** no (mounted weapon system, inventory, balance)
- **Model:** smart
- **Type:** new game mechanic
- **Needs design doc:** no
- **Open questions:** Which mounts are infinite vs consumable; ammo types per mount; depletion rates; AI contract mapping for any new ammo items.

### Add softer-cornered building model variations [STATUS: TODO]
- **Description:** Buildings always have hard-edged box corners. More CHAMFER/BEVEL on vertical edge corners, and top horizontal edge corners. Add more variation to the building models the generator outputs: footprint variety (chamfered/rounded corners, L/T shapes, stepped or angled walls) combined with softened corner rendering (bevel/rounded edges). Keep the existing hard-edge models and add the new ones alongside (sheets are append-only). Pilot on a few types (warehouses, shops, concrete blocks), then expand. Footprint changes affect lot placement, doors and sheets, and building art ships without waiting for mockup approval.
- **Effort:** L
- **Parallelizable:** no (outdoor-building-generator tool, building sheets, map-gen footprints)
- **Model:** smart
- **Type:** outdoor building change
- **Needs design doc:** yes
- **Open questions:** Which tool features are needed (non-rectangular footprints vs rounded corner shaders); which families after the pilot.

### Make open garage bays enterable doors [STATUS: TODO]
- **Description:** It's odd to have a small door next to a big open bay in a building. For buildings that have both an open garage bay and an existing front door, make the bay a second enterable door into the same interior, arriving near the bay. Not every garage needs to be a door, so existing front entrances simply gain a second door. This changes the "exactly one overworld door per building" invariant in AGENTS.md; update it and the map verifier together. Coordinate with the door arrival fix.
- **Effort:** M
- **Parallelizable:** no (map generation, door/transition rules, building sheets)
- **Model:** smart
- **Type:** outdoor building change
- **Needs design doc:** no
- **Open questions:** Which building families qualify (auto shops, motor pools, open detached garages); how verify-maps treats two doors; run after the door arrival fix.

### Add radiation damage and chem-suit item [STATUS: TODO]
- **Description:** Radiation hazard zones (power plant, sludge pipeline galleries, lab levels, boss lair) hurt the player over time, and a chem-suit item protects against it. Today the radiation art (sludge, trefoil signs, chem-suit stands and cabinets) is static only. Goes through the existing damage choke point and the buff/debuff data model, with a contract category for the new item.
- **Effort:** L
- **Parallelizable:** no (damage choke points, buffs, new item, map data)
- **Model:** smart
- **Type:** new game mechanic
- **Needs design doc:** yes
- **Open questions:** Damage rate; whether the suit has durability; which areas are hazard zones.

### Add locked doors, keys and crowbars for grate gates [STATUS: TODO]
- **Description:** Per-door key gating inside interiors (armories, back rooms, blast doors) as a core progression loop, merged with the sewer grate gates, which exist as art with locked and pried states but nothing opens them. Add key and crowbar items that open or pry doors and gates. New items map to existing contract categories. Needs a design doc covering key vs crowbar rules and which doors lock.
- **Effort:** L
- **Parallelizable:** no (interactables, inventory, map generation, AI contract items)
- **Model:** smart
- **Type:** new game mechanic
- **Needs design doc:** yes
- **Open questions:** Which doors and gates lock; key placement; blast doors.

### Make cave-ins clearable blockers [STATUS: TODO]
- **Description:** Cave-in blockers (3x2 / 2x3 in sewers and mines) are art only. Make them real blockers that explosives or a heavy tool can clear, and otherwise permanent, so they gate areas.
- **Effort:** M
- **Parallelizable:** no (new interactable, collision, damage, map data)
- **Model:** smart
- **Type:** new world object
- **Needs design doc:** no
- **Open questions:** Which tool/explosive clears them; whether they respawn.

### Make boss close and open the boss lair doors [STATUS: TODO]
- **Description:** The boss lair's closing boss doors exist as static states (sealed, half-down, open) with no AI. Have the boss AI close and open them during the fight.
- **Effort:** M
- **Parallelizable:** no (boss AI, interactables, boss lair)
- **Model:** smart
- **Type:** new game mechanic
- **Needs design doc:** no
- **Open questions:** When in the fight they close; whether the player can be trapped.

### Brainstorm traps (tripwire, bear trap, shotgun trap) [STATUS: TODO]
- **Description:** Booby traps (tripwires, bear trap, shotgun trap) exist as static boss-lair art with no damage. Brainstorm how they should work as a general trap system and which are playable. Overlaps the ground spike traps task. Moving platforms and usable turrets from the original bullet were not taken as tasks.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** brainstorm/misc
- **Needs design doc:** yes
- **Open questions:** Effort/model filled by me; share a trap framework with ground spikes?

### Add indoor tunnel links between overworld areas [STATUS: TODO]
- **Description:** Some overworld areas should be reachable only through indoor rooms, like tunnels between areas. Add indoor tunnel rooms that link two overworld chunks (enter in one, exit in another) with the direct overworld path blocked. World progression isn't defined yet, so just enable it between two current rooms; the goal is to lay the map-generation foundation so the feature can be used when progression is built out. Needs a design doc first.
- **Effort:** L
- **Parallelizable:** no (map generation, world tree, transitions)
- **Model:** smart
- **Type:** new game mechanic
- **Needs design doc:** yes
- **Open questions:** Which two rooms to connect; map id scheme for cross-chunk links; interaction with the door arrival fix.

### Brainstorm puzzles and an interactables state system [STATUS: TODO]
- **Description:** Brainstorm only, nothing defined yet. Puzzles would give small rewards and lead to secret areas. A supporting idea is a persisted per-interactable state system (levers, switches, plates) that other interactables react to, generalizing today's INTACT/DAMAGED states. The game should store nothing until an interactable is touched; it starts in its default state and the save stays sparse, per AGENTS.md. Produce a 1-page design doc, no implementation.
- **Effort:** M
- **Parallelizable:** no (interactables, game-store, map data)
- **Model:** smart
- **Type:** brainstorm/misc
- **Needs design doc:** yes
- **Open questions:** Puzzle types; rewards; whether the state system is split into its own implementation task after the doc.

### Add tall military concrete barrier wall [STATUS: TODO]
- **Description:** Add a new outdoor wall material, about 1.2 tiles high with a beveled footing, built as military concrete barriers with broken variations and exposed rebar. Generated through tools/outdoor-wall-generator as a new `walls-<material>` sheet (append-only gids). Used as compound walls and perimeters in the military base and checkpoint chunks (Fort Ridgeway, The Dead Zone, Outskirts East, Factory Grounds). Reference mockups sit in `.dev/features/` (`1.5-tall-concreate-walls-AND-damage.png`, `1.5-tall-fence-concrete-base.png`, `1.5-tall-fence-with-barb.png`).
- **Effort:** L
- **Parallelizable:** no (wall generator, map-gen wall pairing, collision height)
- **Model:** smart
- **Type:** new world object
- **Needs design doc:** no
- **Open questions:** Exact height (1.2 vs the 1.5 in the mockup filenames); how collision/sorting handles a non-integer height.

### Add graffiti decals (restart from scratch) [STATUS: TODO]
- **Description:** Add about 5 graffiti variations in different styles and sizes, placed throughout the game on south-facing walls only: outdoor building walls, compound/perimeter walls, and indoor room walls. This deliberately reverses the earlier removal of the graffiti/tagged layer: the first attempt turned out really bad, so this restarts from scratch. Applying decals to walls is the easy part; the art needs a few prototypes and iterations. Prototype ~5 designs as mockups for me to pick before applying them.
- **Effort:** M
- **Parallelizable:** no (building sheets / wall generator, map-gen placement)
- **Model:** smart
- **Type:** outdoor building change
- **Needs design doc:** no
- **Open questions:** Whether to reuse any of the removed tagged-layer code; the memory note "no graffiti" must be updated.

### Add fence damage states (cut and grenade-damaged sprites) [STATUS: TODO]
- **Description:** Add sprites for fences in two new states: cut (when the player cuts it with the existing D key, which stays) and partially damaged (when a grenade impacts them). Merged from two bullets, "cut sprites" and "partial damage variations on grenade impact". Fence art is generated, so edit the generator rather than the PNGs.
- **Effort:** M
- **Parallelizable:** no (interactables, input, damage choke point, fence sheets)
- **Model:** smart
- **Type:** new world object
- **Needs design doc:** no
- **Open questions:** Number of damage stages; which fence types (chain-link, wooden, iron) get them.

### Add blast crater ground tiles [STATUS: TODO]
- **Description:** Add blast craters as walkable visual ground tiles (decals), generated with tools/ground-tile-generator and placed through map-gen config in the war-torn and military chunks: The Dead Zone, Outskirts East, Factory Grounds and Fort Ridgeway. Do before the trenches task.
- **Effort:** M
- **Parallelizable:** no (ground tile sheet, map-gen config)
- **Model:** fast
- **Type:** ground tile
- **Needs design doc:** no
- **Open questions:** Crater sizes; density.

### Add trench ground tiles [STATUS: TODO]
- **Description:** Add trenches as sunken, walkable corridors with a lip, built like the water-ledge pieces (edge pieces keyed by a mask, gids pinned in a lock file). Place them through map-gen layout in The Dead Zone, Outskirts East, Factory Grounds and Fort Ridgeway.
- **Effort:** L
- **Parallelizable:** no (ledge-style pieces, edge masks, map layout)
- **Model:** smart
- **Type:** ground tile
- **Needs design doc:** no
- **Open questions:** Trench shapes (straight, corners, junctions, ends); sandbag/wood revetment dressing; how actors and pathfinding treat the sunken tiles.

### Brainstorm Journal page (achievements, stats, tasks, rewards, days alive) [STATUS: TODO]
- **Description:** Parked idea in case I come back to it: a Journal page showing achievements, stats, tasks, rewards and days alive. Not planned for now (the old Journal is being removed). Brainstorm only.
- **Effort:** L
- **Parallelizable:** no (game-store stats tracking, new screen)
- **Model:** smart
- **Type:** brainstorm/misc
- **Needs design doc:** yes
- **Open questions:** Everything; low priority.

### Add sleeper zombie [STATUS: TODO]
- **Description:** A zombie that spawns asleep and wakes when it hears the player's footsteps nearby. Built as a data-driven enemy trait (opt-in by data, not a code switch) with a sleeping pose, and a wake radius scaled by player noise (sprinting louder than sneaking). Needs lying-down idle frame(s) and a wake-up animation from the character sprite generator, plus sounds via the Sound Design Agent.
- **Effort:** L
- **Parallelizable:** no (EnemySystem, AI state machine, spawning)
- **Model:** smart
- **Type:** new enemy
- **Needs design doc:** yes
- **Open questions:** Whether a player noise signal already exists or must be added (affects the AI contract rule); wake radii; spawn placement.

### Brainstorm player held items and armor sprites [STATUS: TODO]
- **Description:** Brainstorm only. Ideas: (1) remove the arms from the default player model, keep an `arms_boilerplate`, and give each item its own standalone arms model (character-sprite-generator work); (2) in-game held weapon/item sprites with idle and shoot/use animations plus small VFX like muzzle flash; (3) in-game armor sprites rendered over the player sprite. Idea 3 contradicts AGENTS.md ("the player has one sprite set; armor changes stats, never pixels"), so the doc must resolve that rule first. Likely splits into two tasks later: the generator arms rework, then in-game held item sprites.
- **Effort:** L
- **Parallelizable:** no (player rendering, combat, sprite generator)
- **Model:** smart
- **Type:** brainstorm/misc
- **Needs design doc:** yes
- **Open questions:** Whether to change the one-sprite-set rule; sprite counts for 8 directions; AI contract impact.

### Add rounder indoor walls (sewer) [STATUS: TODO]
- **Description:** Indoor walls are hard-cornered. Make them rounder, starting with the sewer, through the indoor wall/room generation. Needs a design doc covering how rounded corners fit the wall sheets and the interior generator.
- **Effort:** L
- **Parallelizable:** no (interior wall generator, interior map generation)
- **Model:** smart
- **Type:** indoor room change
- **Needs design doc:** yes
- **Open questions:** none

### Add larger scrolling indoor floor maps [STATUS: TODO]
- **Description:** More advanced indoor rooms: larger floor maps that overflow the viewport (mostly underground or large buildings, not ground-level), so the camera scrolls inside interiors. Needs a design doc.
- **Effort:** L
- **Parallelizable:** no (camera, interior map generation, minimap)
- **Model:** smart
- **Type:** indoor room change
- **Needs design doc:** yes
- **Open questions:** Your split selection listed three parts but the classification answer said all four; I kept this one as a task, confirm.

### Add bumpy cave walls to the indoor room generator [STATUS: TODO]
- **Description:** The indoor room generator should produce bumpy, irregular walls for caves (like cliff rocky walls) instead of straight lines. Needs a design doc.
- **Effort:** L
- **Parallelizable:** no (interior generator, wall sheets)
- **Model:** smart
- **Type:** indoor room change
- **Needs design doc:** yes
- **Open questions:** none

### Add half-height indoor ledges and holes [STATUS: TODO]
- **Description:** Indented half-height holes for interiors that add depth: basically an indoor cliff/ledge feature, with a waist-high metal fence along the ledge over a big drop (industrial factory, silo). Needs a design doc.
- **Effort:** L
- **Parallelizable:** no (interior generator, collision, rendering depth)
- **Model:** smart
- **Type:** indoor room change
- **Needs design doc:** yes
- **Open questions:** Fence as part of this task or a follow-up.

### Brainstorm trains biome [STATUS: TODO-HUMAN-REVIEW-PREVIEWS]
- **Description:** A new area/biome centered on a train yard or derailed train, with train cars as world objects or buildings. Includes a train station: outdoor only, with wrecked and normal trains, all stationary (merged from GAME-IDEA.md). It is mostly plain outdoor content, not a special area (no special mechanics or interiors). Builds on the existing railroad ground tile and the rail line across Outskirts East. Needs a design doc before implementation.
- **Effort:** L
- **Parallelizable:** no (map generation, new area, world tree)
- **Model:** smart
- **Type:** brainstorm/misc
- **Needs design doc:** yes
- **Open questions:** Where it sits in the world; enterable cars; loot and enemies.
- **Art result:** Design doc `.dev/features/TRAIN-STATION-DESIGN.md`. Sheets (shipped to `src/assets/sprites/tiles/objects/static/`, not yet placed): `train-cars` gids 3000001-3001080 (block to 3003000; 15 car types/wrecks x E-W 10x4 + N-S 3x8), `train-props` 3005001-3005131 (block to 3006000; 41 props), `buildings-train-station` 3010001-3013710 (block to 3020000; 112 variants, facades, empty doors atlas). Previews: `tools/object-tile-generator/output/sheets/train-cars.png`, `tools/object-tile-generator/output/sheets/train-props.png`, `tools/object-tile-generator/output/<model>/preview.png`, `tools/outdoor-building-generator/output/mockups/train-station/conditions-3x.png` + `facings-3x.png`, `tools/outdoor-building-generator/output/sheets/buildings-train-station-maptest-3x.png`. Follow-ups: wire into `tools/seed-map-generator` (`npm test` passes as is: object sheets are auto-discovered), platform ground material, sounds (horn/rail creak ambience, crossing bell, tank drip), crossing-lamp blink animation, brick depot's boarded bay window reads close to intact.

### Add tear gas grenade [STATUS: TODO]
- **Description:** A throwable that releases a lingering gas cloud applying a poison debuff (`DebuffDef`) to everything inside it, enemies and the player alike. Builds the shared area-cloud system that the smoke grenade reuses. Needs art and sounds (Sound Design Agent), and an AI contract category for the item.
- **Effort:** L
- **Parallelizable:** no (throwables, area effect system, debuffs)
- **Model:** smart
- **Type:** new weapon
- **Needs design doc:** no
- **Open questions:** Cloud size and duration; poison damage; whether it shares the poison debuff with the swamp zombie's poison ball.

### Add smoke grenade [STATUS: TODO]
- **Description:** A throwable that releases a smoke cloud. Enemies inside or looking through the cloud can't see or track the player: sight lines are blocked and aggro is dropped. Reuses the cloud system from the tear gas task, plus an AI sight hook. Needs art and sounds (Sound Design Agent).
- **Effort:** M
- **Parallelizable:** no (enemy AI sight; depends on the tear gas cloud system)
- **Model:** smart
- **Type:** new weapon
- **Needs design doc:** no
- **Open questions:** Do after tear gas; how enemies re-acquire the player once out of smoke.

### Add hold-to-charge throw distance [STATUS: TODO]
- **Description:** Holding the shoot key charges the throw distance up to a max and releasing throws; a short press throws close. Applies to all throwables (grenades etc.), with a small charge indicator. Input goes through `Input.ts` Actions only, with controller and mobile mapping. It must stay backwards compatible with the AI player tool (`tools/ai-player`) and the frozen AI contract: a plain press-click must keep producing a short throw. Don't refactor the AI tool to support long-press; if it learns long-press out of the box, fine.
- **Effort:** M
- **Parallelizable:** no (throwables, input, HUD indicator)
- **Model:** smart
- **Type:** new game mechanic
- **Needs design doc:** no
- **Open questions:** Max charge time and distance; indicator style.

### Brainstorm repair and minor crafting system [STATUS: TODO]
- **Description:** Big feature brainstorm: repair items (radar, radio) and world machines with materials, like minor crafting. Repairing generators, doors and machines unlocks new parts of the map. The existing broken generator interactable (INTACT to DAMAGED states, repair mechanic still TODO) is the first use case. Static-object inventories are out: mounted guns pull ammo from the player's inventory only, so they don't need one. The MATERIAL contract category was dropped, so any material items must map to existing categories. Design doc only.
- **Effort:** L
- **Parallelizable:** no (interactables, inventory, game-store, map progression)
- **Model:** smart
- **Type:** brainstorm/misc
- **Needs design doc:** yes
- **Open questions:** Recipes and materials; which machines gate which areas; ties into the Locked doors + keys and puzzles items.

### Brainstorm mob farms [STATUS: TODO]
- **Description:** Brainstorm only. "Farms" means mob farms, not crops: the player sets up bait that lures zombies in and builds an efficient way to kill many of them for XP and loot. Loot and combat already exist; this needs more buildable items and lures, and tweaks to spawning (some areas might spawn a ton if you walk near them). A farm could be built at a distance and triggered by firing a lure like a flare. High-level concept; implementation unknown. Design doc only.
- **Effort:** L
- **Parallelizable:** no (build mode, game-store, enemy spawning)
- **Model:** smart
- **Type:** brainstorm/misc
- **Needs design doc:** yes
- **Open questions:** Lure items (flare etc.); spawn-system changes; buildable kill devices; relationship to turrets and traps.

### Make build mode place and pick-up easier [STATUS: TODO]
- **Description:** Make it much easier to place and pick up placeables. Primer from me (not final, details to be added when picked up): the player enters build mode when holding a placeable in the highlighted slot bar and can place right away; switching out means scrolling left/right to another slot. Today build mode is only launchable from the slot bar, with no inventory support. The open question is how to enter build mode with nothing held, to pick something up; one idea is to show the "W" hover tooltip (when not in combat) next to a placed item to enter build mode. W behaviours slot into the priority chain in `SlotBarHUD.ts` (loot, tame, build, consume).
- **Effort:** M
- **Parallelizable:** no (placing system, slot bar, input)
- **Model:** smart
- **Type:** new game mechanic
- **Needs design doc:** no
- **Open questions:** Pick-up flow when holding nothing; inventory-launched build mode; I'll supply more detail.

### Brainstorm Q/E rotation for placeables [STATUS: TODO]
- **Description:** Rotate placeable items in build mode with the Q/E keys, through Input Actions (never raw keys). Check for conflicts with existing Q/E bindings and the controller/mobile layouts.
- **Effort:** M
- **Parallelizable:** no (placing system, input, per-object art)
- **Model:** smart
- **Type:** brainstorm/misc
- **Needs design doc:** yes
- **Open questions:** A first Q/E-rotates-a-sleeping-bag attempt was reverted after play-test: rotation needs proper art with a real rotated sprite per object, otherwise it looks bad. Decide which placeables get rotation art, whether Q/E (slot-scroll Actions) or dedicated Actions drive it, and the art pipeline.

### Add ambient fog overlay [STATUS: TODO]
- **Description:** A simple drifting fog overlay in swamp and forest chunks, outdoor areas only, generated at runtime (no shipped PNGs) with reduced contrast at distance. Visual only: no effect on enemy sight or player vision, and no complex lighting. Lives in the `render/` systems leaf.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** new game mechanic
- **Needs design doc:** no
- **Open questions:** Density and drift speed; whether it varies by time of day.

### Design boss roster and build boss sprites [STATUS: TODO]
- **Description:** Build more boss sprites in the existing art style (with outline), 8-directional movement. The agent first proposes the boss roster in a design doc, then the sprites follow. Bosses are enemy types with a `boss` block. Only the Brute exists today, pinned to the start chunk as a dev test. Starting roster from GAME-IDEA.md (some bosses have environment weaknesses, Pokemon-style): swamp boss (slime, roots), water boss (steam, water jet), zombie scientist boss (zapping, electric, closes doors; in the hospital, half human), junkyard boss (throws metal/junk), steampunk sewer boss (sends rats, steam/vents, green sludge), plant boss (botanical garden lab). Also a weak tutorial boss forced to spawn outside the start cabin to teach fighting; weak bosses don't render the boss title but keep their spawn area and other settings.
- **Effort:** L
- **Parallelizable:** yes (sprite generator, new enemy defs)
- **Model:** smart
- **Type:** new enemy
- **Needs design doc:** yes
- **Open questions:** Roster size and themes.

### Add boss attack animation sets [STATUS: TODO]
- **Description:** Better boss attack animations: bosses can hold weapons, and each boss gets an array of attack animations of different types (slam, dodge, lunge, sledgehammer slam). Data-driven through `EnemyTypeDef.abilities` (new `AbilityKind` plus one `case` in `EnemySystem.executeAbility`). Follows the boss roster and sprites task.
- **Effort:** L
- **Parallelizable:** no (EnemySystem abilities, boss definitions)
- **Model:** smart
- **Type:** new enemy
- **Needs design doc:** no
- **Open questions:** Which attack kinds ship first.

### Add guard shack interior with gate-key pickup [STATUS: TODO]
- **Description:** Guard shacks are facades, too small to enter. Add a small enterable guard shack interior that holds a gate-key pickup. Depends on the locked doors + keys task, whose design doc defines the key rules.
- **Effort:** M
- **Parallelizable:** no (interior plans, map generation, key item; depends on the keys task)
- **Model:** smart
- **Type:** indoor room change
- **Needs design doc:** no
- **Open questions:** Which gate the key opens; run after the keys design.

### Add car wrecks with lootable trunks [STATUS: TODO]
- **Description:** New feature: civilian car wrecks (sedan, pickup, van) built from 3D models like the humvee and police cruiser, in closed and open trunk variations and all 4 facings. The trunk is a lootable container opened by smashing it like a wooden box. Placed on roads and lots through map generation and DEV_TEST_PLACEMENTS. Needs a loot container type, loot table, and sounds (Sound Design Agent), and an AI contract category where needed.
- **Effort:** L
- **Parallelizable:** no (new loot container type, sprites, map-gen props, loot tables, sfx)
- **Model:** smart
- **Type:** new world object
- **Needs design doc:** no
- **Open questions:** Loot tier; placement density; whether the car also blocks movement like the police cruiser.

### Add water tower / silo ladder-up lookout room [STATUS: TODO]
- **Description:** Water tower and silo are facade stubs. Add a small ladder-up lookout micro-room inside, using the MULTI-LEVEL vertical links. Depends on the ladder-up sprite redraw task.
- **Effort:** M
- **Parallelizable:** no (interior plan, multi-level link, map generation)
- **Model:** smart
- **Type:** indoor room change
- **Needs design doc:** no
- **Open questions:** What the lookout offers (view, loot); which buildings qualify.

### Add per-style window variants and door states for interior walls [STATUS: TODO]
- **Description:** Remaining work from the shared interior/environment wall sets in tools/interior-wall-generator: more per-style window variants and door states (open/closed/locked/blast/roll-up). Coordinate with the "Replace boilerplate gray door wall decor" task so door looks and states are done together, not twice.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** fast
- **Type:** indoor room change
- **Needs design doc:** no
- **Open questions:** Which wall styles get which window variants; classification filled from my recommendation; confirm. Sequencing with the gray door task.


### Add bridge repair to unlock map areas [STATUS: TODO]
- **Description:** Broken bridges block some map areas; the player repairs them with wood planks to unlock the area beyond, like the generator repair. Needs broken and repaired bridge art and a map-gen river crossing that stays blocked until repaired, with the repaired state stored sparsely in the save. Treat it as the first repair use case alongside the "Brainstorm repair and minor crafting system" task.
- **Effort:** L
- **Parallelizable:** no (interactables, map-gen river crossings, inventory)
- **Model:** smart
- **Type:** new game mechanic
- **Needs design doc:** no
- **Open questions:** How many planks; which crossings are gated; bridge sizes and facings.

### Add elevator doors [STATUS: TODO]
- **Description:** Elevator doors used in place of some ladders as a vertical link. There's no key, tool or key press: the doors play an opening animation when the player walks up and a closing animation when they walk away. When the player walks through, hide the player, play the closing animation, then continue into the room-transition blackout fade. South-facing only. Also a broken variant with the doors cracked open that can't move. Draw the new elevator tile and animations, possibly with tools/character-sprite-generator since it has animation logic. Needs sounds (Sound Design Agent).
- **Effort:** L
- **Parallelizable:** no (new interactable type, door transitions, map-gen links)
- **Model:** smart
- **Type:** new world object
- **Needs design doc:** no
- **Open questions:** Which buildings/levels get elevators instead of ladders; whether the broken variant blocks or is just decor.

### Brainstorm XP orbs [STATUS: TODO]
- **Description:** Brainstorm only for now. Enemies drop little XP circles like loot drops that automatically move toward the player and get sucked up (Minecraft style). A huge feature: needs art, tracking XP in the player store, and AI contract handling. XP is the prerequisite that unlocks the Skills tab; no skill tree work can start before it.
- **Effort:** L
- **Parallelizable:** no (loot drops, game-store, HUD, AI contract)
- **Model:** smart
- **Type:** brainstorm/misc
- **Needs design doc:** yes
- **Open questions:** XP per enemy; level curve; persistence; what XP buys.

### Design world layout and progression [STATUS: TODO]
- **Description:** Design doc for the overall world map, done first. The world map grows as new areas/biomes are added. Non-linear, choose-your-own-adventure progression with no difficulty setting: risk is up to the player. Rough route from GAME-IDEA.md: wake up in the cabin, woods, paths, swamp, graveyard, river area, mineshaft, railroad/trains, residential, downtown (storefronts, big grocery store, sewers), abandoned city, hospital. Forks: city port, power plant, junkyard, industrial area, airport/airfield, military airfield entrance, motor pool, large military base with the lab underground. Borders: large river, mountain side, dense forest, desert (too hard to cross), ocean (by the port). New area tasks don't wait on this doc: they spawn somewhere for now.
- **Effort:** L
- **Parallelizable:** no (world layout, room order, map ids)
- **Model:** smart
- **Type:** brainstorm/misc
- **Needs design doc:** yes
- **Open questions:** Chunk grid size; how existing 12 chunks map onto the route.

### Add hospital area and hospital building [STATUS: TODO]
- **Description:** An area built around a real hospital building (today the clinic stands in for it; a clinic interior exists). Home of the zombie scientist boss. We're expanding the whole map size as new areas are added; don't worry about placement or progression yet, just spawn it somewhere. Append new rooms to the end of the rooms list so chunk indices (bosses, cutscenes, bunkers) stay stable. Building art ships without mockup approval. Needs a 1-page design doc first: buildings, props, enemies, boss, interiors.
- **Effort:** L
- **Parallelizable:** no (map generation, world tree, new buildings)
- **Model:** smart
- **Type:** new map area (new category)
- **Needs design doc:** yes
- **Open questions:** Contents decided in the doc.

### Add dedicated swamp area [STATUS: TODO]
- **Description:** A real swamp map area. Southern Fields is region SWAMP but is farmland; bog and swamp-water ground already exist. Home of the swamp zombie and swamp boss. We're expanding the whole map size as new areas are added; don't worry about placement or progression yet, just spawn it somewhere. Append new rooms to the end of the rooms list so chunk indices (bosses, cutscenes, bunkers) stay stable. Building art ships without mockup approval. Needs a 1-page design doc first: buildings, props, enemies, boss, interiors.
- **Effort:** L
- **Parallelizable:** no (map generation, world tree, new buildings)
- **Model:** smart
- **Type:** new map area (new category)
- **Needs design doc:** yes
- **Open questions:** Contents decided in the doc.

### Flesh out the Haunted Graveyard [STATUS: TODO]
- **Description:** The Haunted Graveyard (room 012) has its church and four-level interior, but the yard itself is bare. Build the yard's world objects and ground: graves and headstone rows, gravel paths, iron fences and gates, hedges, mausoleums, dead trees, open graves, a groundskeeper's shed, lanterns and jack-o'-lanterns, in the gothic/Halloween palette, plus graveyard ground tiles and decals (dead grass, grave dirt, fallen leaves, moss, wax and bones). Reuse existing cemetery and church art where it fits the theme. Add the yard's ambience (Sound Design Agent). No enemies or boss here: see "Add skull zombie enemy", "Add Wick acolyte enemy" and "Add the Hollow Saint boss". Lore is in `.dev/features/HAUNTED-CHURCH-DESIGN.md`; the room is the last entry in `tools/seed-map-generator/lib/config/rooms.mjs` (`AreaType.GRAVEYARD`).
- **Effort:** L
- **Parallelizable:** partly (props and ground tiles in parallel; map wiring can't)
- **Model:** smart
- **Type:** new map area content
- **Needs design doc:** no (extend HAUNTED-CHURCH-DESIGN.md with the yard layout)
- **Open questions:** Yard layout; how many mausoleums.

### Add Wick acolyte enemy [STATUS: TODO]
- **Description:** A Wick acolyte: a zombie of the haunted church's candle cult, still carrying a lit candle, in a hooded robe dripping black wax. It roams the church levels (L0-L2 of the haunted church networks, `tools/seed-map-generator/lib/config/haunted.mjs`). 8-directional sprites via the character-sprite-generator and a data-driven enemy definition. Lore is in `.dev/features/HAUNTED-CHURCH-DESIGN.md`. Needs sounds (Sound Design Agent).
- **Effort:** L
- **Parallelizable:** yes (sprite generator and a new enemy def)
- **Model:** smart
- **Type:** new enemy
- **Needs design doc:** no
- **Open questions:** Abilities (candle fire? lights the dark levels?); spawn counts per level.

### Add the Hollow Saint boss [STATUS: TODO]
- **Description:** The Hollow Saint: the Wick cult's idol, a towering figure of fused bone and black wax, the boss at the bottom of the haunted church, fought in The Hollow's octagonal shrine (L3, the `shrine` zone of the `the-hollow` network, beside its `bone-altar-horizontal`). Sprites via the character-sprite-generator, a data-driven boss definition, and its arena wiring. Lore is in `.dev/features/HAUNTED-CHURCH-DESIGN.md`. Needs sounds (Sound Design Agent).
- **Effort:** L
- **Parallelizable:** partly (sprites and sounds in parallel with the boss def)
- **Model:** smart
- **Type:** boss
- **Needs design doc:** yes (fight phases, attacks, reward)
- **Open questions:** Fight mechanics; reward; whether it drops a key or lore item.

### Add military satellite dishes and radar domes [STATUS: TODO]
- **Description:** Military base additions: large ground satellite dishes and white radar domes as static world objects, placed through the military props families (Fort Ridgeway and the checkpoint chunks).
- **Effort:** M
- **Parallelizable:** no (props config)
- **Model:** fast
- **Type:** new world object
- **Needs design doc:** no
- **Open questions:** Sizes; intact/damaged variants.

### Add Foreman Rook boss (Vesper Mine) [STATUS: TODO]
- **Description:** Foreman Rook, the Motherlode: the foreman fused with the geode heart, crystal limbs, fought in the L4 geode cavern (`mines-motherlode` arena). Phases: crystal spikes from the floor, ceiling collapse with cave-in telegraphs, calling the night shift. Reward: Rook's blasting log / key to the sealed east portal. Sprites via the character-sprite-generator, a data-driven boss def and arena wiring. Design in `.dev/features/MINES-DESIGN.md`. Needs sounds.
- **Effort:** L
- **Parallelizable:** partly (sprites and sounds in parallel with the boss def)
- **Model:** smart
- **Type:** boss
- **Needs design doc:** yes (fight phases, attacks, reward)
- **Open questions:** Reward; whether the east portal shortcut is built.

### Add Burnt Pilot boss (airport hangar) [STATUS: TODO]
- **Description:** The Burnt Pilot, fought in a hangar at Hollis County Airport. Design in `.dev/features/AIRPORT-AIRFIELD-DESIGN.md`. Sprites via the character-sprite-generator, a data-driven boss def and arena wiring in the hangar interior. Needs sounds.
- **Effort:** L
- **Parallelizable:** partly (sprites and sounds in parallel with the boss def)
- **Model:** smart
- **Type:** boss
- **Needs design doc:** yes (fight phases, attacks, reward)
- **Open questions:** Which hangar; reward; whether it drops the airfield gate key.

### Add the Manager boss (Food King grocery) [STATUS: TODO]
- **Description:** The Manager, boss of the Food King supermarket in Hollis Old City. Design in `.dev/features/ABANDONED-CITY-DESIGN.md`. Sprites via the character-sprite-generator, a data-driven boss def and arena wiring in the supermarket interior (storeroom?). Needs sounds.
- **Effort:** L
- **Parallelizable:** partly (sprites and sounds in parallel with the boss def)
- **Model:** smart
- **Type:** boss
- **Needs design doc:** yes (fight phases, attacks, reward)
- **Open questions:** Arena; reward; the unplaced story clues (ration-line roster, teller log).

### Add mutant plant lab and plant boss (botanical garden) [STATUS: TODO]
- **Description:** The deferred mutant half of the botanical garden: a lab inside full of mutant plants and a plant boss. Needs art (mutant plants, lab interior, boss sprites), enemy defs, interior wiring in the Hollis Conservatory Gardens and a boss. Design note in `.dev/features/BOTANICAL-GARDEN-DESIGN.md`. Needs sounds.
- **Effort:** L
- **Parallelizable:** partly (art, sprites in parallel; map wiring can't)
- **Model:** smart
- **Type:** new map area content + boss
- **Needs design doc:** yes
- **Open questions:** Lab entrance (palm house basement?); boss mechanics.

### Add enemies for the new map areas [STATUS: TODO]
- **Description:** Mines (miner zombie, blaster, drowned miner, crystal-grown dead), airport (airfield guards/pilot zombies), botanical garden (overgrown/gardener zombies, no mutants), abandoned city (city zombies, shoppers) and the WKZD radio station. Concept lists are in each area's design doc (`MINES-DESIGN.md`, `AIRPORT-AIRFIELD-DESIGN.md`, `ABANDONED-CITY-DESIGN.md`, `BOTANICAL-GARDEN-DESIGN.md`). Sprites via the character-sprite-generator, data-driven enemy defs, placed enemies per room.
- **Effort:** L
- **Parallelizable:** yes (per area)
- **Model:** smart
- **Type:** new enemies
- **Needs design doc:** no
- **Open questions:** Which existing zombies to reuse per area; spawn counts.

### Add sounds for the new map areas [STATUS: TODO]
- **Description:** Ambience and effects for the mines (mine ambience bed, dripping water, cage bell, hoist winding, distant blasting, creaking timbers, cart rumble), airport (jet idle hum, wind, runway lights buzz), botanical garden (fountain, birds, glass creaks), abandoned city (wind, distant sirens, store fridge hum) and the radio station (static, beacon hum, mast creak). Sound Design Agent.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** sound design
- **Needs design doc:** no
- **Open questions:** Which areas get ambience beds vs one-shots.

### Add dynamite and cave-in mechanics (mines) [STATUS: TODO]
- **Description:** Lit dynamite/blasting mechanics for the mine: dynamite crates and sticks as throwables or placeables, chain explosions between crates, the Blaster zombie's satchel explosion, charged rock faces, and clearable cave-ins. Overlaps with "Make cave-ins clearable blockers" and the potato/grenade throwables: check those first. Art exists in `mine-blasting-props`.
- **Effort:** L
- **Parallelizable:** no (projectile/explosion system, world objects)
- **Model:** smart
- **Type:** new game mechanic
- **Needs design doc:** yes
- **Open questions:** Which of the existing explosion systems to reuse; whether cave-ins are scripted.

### Fix bank art so the abandoned city bank has an interior [STATUS: TODO]
- **Description:** The bank in `buildings-city-blocks` has solid portico steps under its door in every art variant, so its door can't be reached. Fix the building model (open the steps/door cell), re-ship the sheet, then remove the `facades` sheet option for the bank and add a bank interior (counter, vault, teller log story clue) in Hollis Old City.
- **Effort:** M
- **Parallelizable:** no (building model, then map-gen)
- **Model:** smart
- **Type:** outdoor building change + interior
- **Needs design doc:** no
- **Open questions:** Vault door as a locked door/key?

### Place the airliner nose and tail sections (airport) [STATUS: TODO]
- **Description:** Only the wing of the wrecked airliner lies on the Hollis County runway: the nose and tail sections' open tops leave the player standing more than 2 tiles under objects, which the map generator refuses. Make them placeable (closed-top/lower art, a generator exemption for fuselage pieces, or mark them walk-under) and place the full wreck on the runway/apron. Also attach the jet bridge to the terminal rotunda.
- **Effort:** M
- **Parallelizable:** no (art or generator rule, then placement)
- **Model:** smart
- **Type:** world object placement
- **Needs design doc:** no
- **Open questions:** Art fix vs generator exemption.

### Add skull zombie enemy [STATUS: TODO]
- **Description:** A skull / Halloween-style zombie that fits the gothic graveyard theme. 8-directional sprites via the character-sprite-generator and a data-driven enemy definition. Needs sounds (Sound Design Agent).
- **Effort:** L
- **Parallelizable:** yes (sprite generator and a new enemy def)
- **Model:** smart
- **Type:** new enemy
- **Needs design doc:** no
- **Open questions:** Abilities; where it spawns.

### Brainstorm sewer pipe water-spewing animation [STATUS: TODO]
- **Description:** Brainstorm only. An animated pipe spewing water into the sewer: a small animation above the water tile where the water pours out of a pipe, in the sewers (and possibly sludge galleries or other liquid rooms). Needs a design doc covering how it layers over the animated liquid tiles, frame count and art, and placement.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** brainstorm/misc
- **Needs design doc:** yes
- **Open questions:** Wall-mounted or free-standing pipe; brown-green sewer sludge vs radioactive sludge variants; sound (Sound Design Agent).

### Add per-material bullet impact sounds [STATUS: TODO]
- **Description:** When a bullet disappears because it hits a colliding object, play a sound. The sound lives in the world object's own metadata (the object tracks which sound it plays when something hits it), so weapons and bullets never need to know about impact sounds. Also covers what sound plays when a bullet penetrates the object. Emit at the existing projectile-collision choke point and keep it audio-only (no gameplay effect). Per AGENTS.md, ship the sounds with the feature via the Sound Design Agent (one run per material family, .ogg with a license file).
- **Effort:** M
- **Parallelizable:** no (projectile collision, world object metadata, audio)
- **Model:** smart
- **Type:** new game mechanic
- **Needs design doc:** no
- **Open questions:** Material set (wood, metal, concrete, glass, flesh); default sound for objects without metadata; sound for penetration vs stop; rate limiting for rapid fire.

### Brainstorm Western town area/biome [STATUS: TODO]
- **Description:** Brainstorm only. A Western town area/biome: saloon, sheriff's office, dusty main street, and the like. Design doc covering the theme, which buildings and props it needs, enemy and loot flavor, where it sits on the world map, and how it fits the existing biome and map-gen pipeline.
- **Effort:** L
- **Parallelizable:** yes
- **Model:** smart
- **Type:** brainstorm/misc
- **Needs design doc:** yes
- **Open questions:** Placement on the world map; building and prop list; art reuse vs new sprites; unique enemies, loot or boss.

### Brainstorm tamed dog defensive vs attack mode [STATUS: TODO]
- **Description:** Brainstorm only. A per-tamed-dog setting the player can switch between two modes so dogs don't get themselves killed. Defensive: the dog flees enemies that are too strong. Attack: full aggression, always attacks no matter how strong the enemy is. Basically a pet feature I might do. Open idea: surface the setting in the Journal (or another UI) for each tamed dog.
- **Effort:** M
- **Parallelizable:** no (pet AI, tame state, UI)
- **Model:** smart
- **Type:** brainstorm/misc
- **Needs design doc:** yes
- **Open questions:** Where the toggle lives (Journal, W interaction on the dog, other); how "too strong" is judged; whether the mode persists in the save; default mode; flee behavior and recovery.

### Add "Ground Items" section to the inventory UI [STATUS: TODO]
- **Description:** When the player stands near loot items on the ground within pickup range, the inventory UI shows a new "Ground Items" section listing them, like a chest panel. The player can quickly pick up from the pile or drop/deposit into it, so sifting through gear and choosing what to take is much faster. Reuse the existing chest/container UI pattern and the loot pickup code. Follows the Bunker UI theme rules in AGENTS.md; input through `Input.ts` Actions only, with controller and mobile mapping.
- **Effort:** M
- **Parallelizable:** no (inventory UI, loot pickup, input)
- **Model:** smart
- **Type:** UI feature
- **Needs design doc:** no
- **Open questions:** Pickup radius for the list; list ordering and stacking of identical items; whether the section replaces or sits beside the chest panel; behavior when the inventory is full.

### Brainstorm auto-contrast player highlight [STATUS: TODO]
- **Description:** Brainstorm only. Replace the player's current white highlight with a new highlight shape that auto-contrasts against what's underneath. On dark ground or dark levels (e.g. standing on a black tile) it draws a lighter gray outline; the darker the surroundings, the lighter the outline gets, and the reverse on light ground. Needs a design doc covering how to sample the background (ground tile color under/around the player vs the final lit pixels), how to map luminance to outline color, and the new shape. Visual only: no effect on the AI contract.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** smart
- **Type:** brainstorm/misc
- **Needs design doc:** yes
- **Open questions:** What the new shape is (outline, ring, glow); whether "the white one" is the player outline or a ground ring (I assumed the player highlight, confirm); sample per-tile vs per-pixel; cost per frame; interaction with night/darkness lighting.

### Add bear hostile mobs (brown, white, cub) [STATUS: TODO]
- **Description:** Bear enemies (they are like deer/rodent/dog AI, but they actually attack. maybe they fall under enemy category and use their ai.)
  - Art has been generated: /home/spenlep/workplace/z-day/tools/character-sprite-generator/output/brown-bear
  - commit -m 'v0.4.6: bear hostile mob'
  - Adult brown bear (DONE, need to use this for variation)
  - Adult white bear (rare)
  - Cub bear
  - Drops raw meat (same as deer), and drops "bear claw" item (low chance though), a weapon with 99 attack! bear is super strong but drops a useful weapon
  - Added: one hostile mob family with three variants; the bear claw is a new ItemId mapped to a contract category, added to bear drops only. Goes through the existing enemy AI, damage choke points and drop code.
- **Effort:** L
- **Parallelizable:** yes
- **Model:** smart
- **Type:** new enemies
- **Needs design doc:** no
- **Open questions:** White bear and cub art still to generate (sprite generator); where each variant spawns and spawn weights; bear claw drop chance; whether cubs are passive or hostile.

### Add layered mine area with downward depth, cliffs and maze [STATUS: TODO]
- **Description:** Mine area needs downward depth and a lot of cliffs. Need to be like a maze too with stairs and ladders, like the pokemon mountain/mine areas. Currently, it only has UP ledges/cliffs - not good.
  - Added (your notes): Uses the existing outdoor ledge/cliff art; the update is in the `tools/seed-map-generator` map gen tool, adding layers to the outdoor world. Lower "layers" can link straight to lower-layer indoor rooms. The outdoor world is always flat, but with illusions we can make it layered. With the cliffs, that can be an entirely new layer deeper. It's like in real life how mines have rings, and they go layers deeper as they mine, and then there are ledges, like the pyramids with steps and ledges downwards.
- **Effort:** L
- **Parallelizable:** no (seed-map-generator, cliff/ledge rendering, stairs/ladders, room links)
- **Model:** smart
- **Type:** outdoor room change
- **Needs design doc:** yes
- **Open questions:** How downward cliffs render with the existing up-ledge art; how layers connect to lower indoor rooms; ladder vs stairs placement; overlaps the bumpy cave walls and half-height ledges entries.

### Add bumpy indoor walls (cliff-bottom style) [STATUS: TODO]
- **Description:** Need to make bumpy indoor walls like cliff bottom pieces (some areas are sublte bumpy, mines are larger bumps like cliffs)
  - Added: Bump size varies by room theme (subtle for most, large for mines). Overlaps "Add bumpy cave walls to the indoor room generator", which covers caves only; this entry is the general indoor wall version.
- **Effort:** L
- **Parallelizable:** no (interior generator, wall sheets)
- **Model:** smart
- **Type:** indoor room change
- **Needs design doc:** yes
- **Open questions:** Merge with the bumpy cave walls entry or keep separate; which themes get subtle vs large bumps.

### Add diagonal rounded indoor wall corners with rotation [STATUS: TODO]
- **Description:** Indoor walls need a diagonal rounded corner w/ rotation system, to be smoother that hard edges
  - Added: Overlaps "Add rounder indoor walls (sewer)", which starts with the sewer; this entry is the diagonal corner piece plus rotation system.
- **Effort:** L
- **Parallelizable:** no (interior wall generator, wall sheets)
- **Model:** smart
- **Type:** indoor room change
- **Needs design doc:** yes
- **Open questions:** Merge with the rounder indoor walls (sewer) entry or keep separate; number of rotations/orientations.

### Add half-ledges indoors for depth [STATUS: TODO]
- **Description:** Half-ledges indoors (add simple depth to indoor parts!)
  - Added: Overlaps "Add half-height indoor ledges and holes" (which includes the waist-high fence over big drops).
- **Effort:** L
- **Parallelizable:** no (interior generator, collision, rendering depth)
- **Model:** smart
- **Type:** indoor room change
- **Needs design doc:** yes
- **Open questions:** Merge with the half-height indoor ledges and holes entry or keep separate.

### Add chamfer/bevel and roughness to outdoor wall edges [STATUS: TODO]
- **Description:** Outdoor wall edges are TOO perfect, need to add chamfer/bevel to vertical edge, and also add roughness/bumps to actual wall surface (rock walls are a good example, they have more texture)
  - Added: Done in `tools/outdoor-wall-generator` as new append-only sheet variants. Related to (but not the same as) "Add softer-cornered building model variations", which covers building models.
- **Effort:** M
- **Parallelizable:** yes
- **Model:** fast
- **Type:** art/sprite pipeline
- **Needs design doc:** no
- **Open questions:** Which wall materials first (rock walls are the reference); replace existing sheets or add variants alongside.

### Loosen room connections with diagonal links and more openings [STATUS: TODO]
- **Description:** Room connections improvement: add diagonal connnections, bascially, make it a lot less strict and more openings.
- **Effort:** L
- **Parallelizable:** no (interior generator, room graph, collision)
- **Model:** smart
- **Type:** indoor room change
- **Needs design doc:** yes
- **Open questions:** Whether diagonal connections apply to doorways, corridors or both; how many extra openings per room; impact on existing generated maps.

### Brainstorm interiors on the minimap [STATUS: TODO]
- **Description:** UX Improvemnt: render interiors on minimap?
  - Indoor rooms are hard to navigate in this game, since we can't see a floorplan layout and we don't know how deep we are
  - Option 1: Render silouhette of current floorplan, or one floor above us?
  - Option 2: show indoor area on full screenmap instead of overworld, when we're underground
  - Option 3: show the level/layer number? Like "Lvl 2" on minimap bottom left corner?
  - need some way to visualize layers above it with overlay??
  - just somethign simple so i don't get not lost in the game. Or being lost IS the challenge of the game, and it's a gamble to get good loot
  - How does pokemon handle dungeons?
- **Effort:** M
- **Parallelizable:** no (minimap, full screenmap, interior state)
- **Model:** smart
- **Type:** brainstorm/misc
- **Needs design doc:** yes
- **Open questions:** Which option (or combination); whether being lost is intended; how Pokemon handles dungeons (agent should look at that for reference); related to "Add larger scrolling indoor floor maps".

### Add vinyl records and record players (jazz) [STATUS: TODO]
- **Description:** Vynils play jazz music (play jazz in the log cabin at start of the game)
  - we aquire vynils throughout the game (pre-war relics!)
  - you can find record players around the map in homes/secret areas
  - if you're holding one in slot bar and in range, and press "D", it plays the song of that vynil!
  - Make sure to stop GLOBAL music background via the system, and it plays a one-time loop of the vynil record (like minecraft jukeboxes)
  - It stays in the inventory, no need to consume it or put it IN the jukebox, that's not necessary, we can always come back and add that later
  - Added: Depends on the music generator task (still in Play-Testing, `.dev/features/INTEGRATE-NEW-MUSIC.md`) for the jazz tracks. Vinyls are new loot items; record players are new world objects.
- **Effort:** L
- **Parallelizable:** no (depends on the music generator; audio system, items, loot tables, world objects)
- **Model:** smart
- **Type:** new game mechanic
- **Needs design doc:** no
- **Open questions:** Vinyl count and track list; record player art and placement; vinyl item art; what happens to global music when the record ends.

### Split wall decal art into a separate tool [STATUS: TODO]
- **Description:** Split up "wall" decal art into a new tool? Decouple it, stop manually drawing it on ALL wall pieces at build time. We can add simple in-game logic for static layering - wall (Bg), decal (fg)
- **Effort:** L
- **Parallelizable:** no (outdoor-wall-generator, wall sheets, render layering)
- **Model:** smart
- **Type:** art/sprite pipeline
- **Needs design doc:** yes
- **Open questions:** Whether existing wall sheets are regenerated without decals (gids are append-only); how this relates to the graffiti restart task.
