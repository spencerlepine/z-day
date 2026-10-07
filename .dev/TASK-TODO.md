## Play-Testing bugs

- Split up "wall" decal art into a new tool? Decouple it, stop manually drawing it on ALL wall pieces at build time. We can add simple in-game logic for static layering - wall (Bg), decal (fg)
- Need to create north-facing door openings - it doesn't show a literal door, but it's light or a hallway enough gap that it's obivous we can walk through. Like the haunted house entrance for example, a south facing door, leading to a south facing door.. hmm..
- Tank bullets need to be able to go through trees
- Bullets need to be able to go through ALL ledge hit boxes
- Bullet needs to spawn outside of barrel radius for tank turrent, it can't spawn (or appear) next to player, only start showing the trail and projectile once it's ~2.5 tiles away from player
- Screenshake when tank fires
- Increase minimum radius for the cursor when mounted in tank, maybe set _minimum radius in metadata for mountables? currently, player can move the cursor way too close to the edge of the tank..
- There's a "W" tooltip for humvee, but not tank?!
  -> I don't think the tooltip got centered like i asked before..
- Tan tanks are spawning the turrets backwards (is this just an issue with the DEV_TEST_PLACEMENTS setting?)
- Tan humvees are spawning the turrets backwards  (is this just an issue with the DEV_TEST_PLACEMENTS setting?)
- Humvees are spawning on top of other world objects (is this just an issue with the DEV_TEST_PLACEMENTS setting?)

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
- **Description:** While on a mounted gun, show in the bottom-left corner of the UI a little ammo bullet icon (showing the bullet type) with the ammo count, or an infinity symbol for infinite mounts, plus a temperature thermometer for overheat. Reads existing mounted weapon state. Follows the Bunker UI theme rules in AGENTS.md.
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

### Add swamp zombie AI and water spawning [STATUS: TODO]
- **Description:** Wire the swamp zombie as a stationary popup enemy: it rises from swamp water when the player is near, throws poison balls, and sinks back down. Enemy attacks are `EnemyTypeDef.abilities` (new `AbilityKind` plus one `case` in `EnemySystem.executeAbility`). Spawns in swamp water through map generation and DEV_TEST_PLACEMENTS. Needs sounds via the Sound Design Agent. Depends on the sprites and poison ball tasks.
- **Effort:** L
- **Parallelizable:** no (EnemySystem, AbilityKind, map-gen water spawns)
- **Model:** smart
- **Type:** new enemy
- **Needs design doc:** no
- **Open questions:** Pop-up trigger range, health, loot. Poison ball art is ready for use: `AbilityKind.POISON_BALL` with `POISON_BALL_SOUNDS`, glob sprite `poison-ball` and `poison-ball-drip` / `poison-ball-splash` VFX are already wired, so the poison ball task is done.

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

### Add shipping port area [STATUS: TODO-HUMAN-REVIEW-PREVIEWS]
- **Description:** A city port map area along the water (ocean border): lots of shipping containers, fences, waterfront, warehouses. Container art and forklifts already exist, but the area still needs new warehouse buildings and big garages built out, plus indoor rooms with conveyor belts etc. We're expanding the whole map size as new areas are added; don't worry about placement or progression yet, just spawn it somewhere. Append new rooms to the end of the rooms list so chunk indices (bosses, cutscenes, bunkers) stay stable. Building art ships without mockup approval. Needs a 1-page design doc first: buildings, props, enemies, boss, interiors.
- **Effort:** L
- **Parallelizable:** no (map generation, world tree, new buildings)
- **Model:** smart
- **Type:** new map area (new category)
- **Needs design doc:** yes
- **Open questions:** Contents decided in the doc.
- **Art result:** design doc `.dev/features/SHIPPING-PORT-DESIGN.md`. Sheets (all shipped to `src/assets/sprites/tiles/objects/static/`, art only, not placed): `buildings-port-warehouses` 3100001-3104944 (transit shed 10x4, bonded brick 7x5 h3, cold storage 6x5, sawtooth container freight station 8x4 S/N only; + `-doors` atlas), `buildings-port-garages` 3110001-3114032 (truck shed 8x5 h3, open straddle-carrier shed 7x4, harbor master 4x3, customs shed 5x3; + `-doors` atlas), `port-props` 3150001-3150080 (north-south belt conveyors + crates/jammed, turntable corners/tees, roller conveyors + broken, north-south racks stocked/sparse/empty, export crates/stack, sack/drum pallets, cable reel, hand truck + tipped, dock leveler, safety bollard, forklift charger + broken, dispatch desk, baggage lockers, customs table, each + ransacked), `port-yard-props` 3151001-3151144 (container stacks 2-3 high, open-door / reefer / rusted / crushed containers, gantry crane portal + collapsed, bollards, bitt, cleat, hawser coil, anchor chain, anchor, buoys, life-ring post, quay flood-light masts). Previews: `tools/outdoor-building-generator/output/mockups/port/overview-3x.png`, `.../mockups/port/conditions-3x.png`, `.../output/sheets/buildings-port-{warehouses,garages}-{preview-2x,maptest-3x}.png`, `tools/object-tile-generator/output/sheets/port-props.png`, `tools/object-tile-generator/output/sheets/port-yard-props.png`. Reused, not redrawn: single containers, pallets, drums (`industrial-props`), forklift / pallet jack / east-west racks (`warehouse-props`), east-west belt conveyors (`factory-props`), chain-link fence, boom gates, rope coil, piers; walls `corrugated` etc. (no new material). Also: opt-in `remat` instance option added to `objgen/model.py` (README documented). `npm test` passes (641). Follow-ups: sounds (cranes, container doors, gulls/foghorn, water, conveyor hum); map-generator wiring (rooms, `rooms[].art`, `CONFIG.props`, `furnitureSets`); weak spots: chain heaps and green buoy low-contrast, turntable corners look alike at 1x, transit-shed ridge vent heavy.

### Add hospital area and hospital building [STATUS: TODO]
- **Description:** An area built around a real hospital building (today the clinic stands in for it; a clinic interior exists). Home of the zombie scientist boss. We're expanding the whole map size as new areas are added; don't worry about placement or progression yet, just spawn it somewhere. Append new rooms to the end of the rooms list so chunk indices (bosses, cutscenes, bunkers) stay stable. Building art ships without mockup approval. Needs a 1-page design doc first: buildings, props, enemies, boss, interiors.
- **Effort:** L
- **Parallelizable:** no (map generation, world tree, new buildings)
- **Model:** smart
- **Type:** new map area (new category)
- **Needs design doc:** yes
- **Open questions:** Contents decided in the doc.

### Add airport and military airfield area [STATUS: TODO-HUMAN-REVIEW-PREVIEWS]
- **Description:** An airport / airfield area; its military airfield section is the entrance to the military base. We're expanding the whole map size as new areas are added; don't worry about placement or progression yet, just spawn it somewhere. Append new rooms to the end of the rooms list so chunk indices (bosses, cutscenes, bunkers) stay stable. Building art ships without mockup approval. Needs a 1-page design doc first: buildings, props, enemies, boss, interiors.
- **Effort:** L
- **Parallelizable:** no (map generation, world tree, new buildings)
- **Model:** smart
- **Type:** new map area (new category)
- **Needs design doc:** yes
- **Open questions:** Contents decided in the doc.
- **Art result:** design doc `.dev/features/AIRPORT-AIRFIELD-DESIGN.md` (block 3300001-3399999). Sheets (all shipped to `src/assets/sprites/tiles/objects/static/`, art only, not placed): `buildings-airport` 3310001-3314800 (terminal 13x6: arched glass barrel-vault hall, glass vestibule door, baggage wing, glazed stepped rotunda; control tower 5x5: tapered octagonal shaft, flared 12-facet glass cab, catwalk, beacon; curbside canopy 8x2 facade; + `-doors` atlas), `buildings-airfield` 3320001-3327872 (barrel-vault maintenance hangar 10x7 with olive sliding doors (one open) and vault ribs, camouflaged arch hangar 8x8 h3 with a half-raised door, hardened aircraft shelter 9x8 with blast-door leaves, MP gatehouse 7x3 S/E/N with a half-hex glazed sentry bay and red-banded pylon; + `-doors` atlas), `airfield-aircraft` 3300001-3300800 (wrecked commuter jet in 3 end-to-end sections + engine / wing / seat debris, parked commuter jet nose-north 15x11, C-130-like transport ramp down 13x12, Huey-like helicopter + crashed, Cobra-like + burnt, Phantom-like fighter + burnt, light plane + flipped), `airfield-props` 3305001-3305240 (baggage tug, curtained baggage dolly, pushback tug, stair truck, belt loader, fuel bowser, GPU, chocks, jet bridge colliding on rotunda + leg (+ collapsed), windsock, runway / taxiway edge lights, taxiway sign, PAPI, beacon tower, ASR bar radar, fuel tanks large / small / skid, pump stand, fuel bladder, wedge barrier raised / lowered, dragon's teeth, czech hedgehog, gate warning board, bomb trailer; wrecked twins), `airfield-decals` 3307001-3307064 (tile-exact painted by `models/airfield-decals/paint-decals.py`: runway centreline / edge / threshold, numbers 18 36 09 27, taxiway lines, curves, tees, holding bars, stand stop bar and number box, skid marks, jet-blast scorch, asphalt seams / patch), `airport-props` 3306001-3306112 (check-in counter, kiosk, gate podium, foreshortened baggage carousel (+ luggage, jammed), X-ray scanner, walk-through detector (walkable), CRT flight-info pylon, luggage trolley; tower cab ATC consoles + corner, radar scope, light gun, flight-strip board, binoculars; hangar jet engine stand, tripod jack, bomb cart, drop-tank dolly, parachute table, flight-gear rack, wheel dolly; ransacked twins). Previews: `tools/outdoor-building-generator/output/mockups/airport/overview-3x.png`, `.../mockups/airport/{conditions,facings,heights,street}-3x.png`, `.../output/sheets/buildings-{airport,airfield}-{preview-2x,maptest-3x}.png`, `tools/object-tile-generator/output/sheets/{airfield-aircraft,airfield-props,airfield-decals,airport-props}.png`. Reused, not redrawn: jersey barriers / boom gates (`barriers`), sandbag runs / concertina / tents / humvees / tanks (`military`), chain-link fence, guard shacks, drums, oil stains (`decals`), clinic waiting chairs, lab-entrance stanchions / luggage, retail gondolas, comms racks, station lockers, garage tool chests; interior walls drywall-commercial / glass / corrugated / quonset-olive / bunker-concrete / military-block (no new material). Engine (opt-in, README documented, existing sheets byte-identical, checked on `buildings-quonsets`): bldgen `prism` parts (n-sided / tapered / elliptical / clipped prisms) and collider-only `kind: footprint` blocks. Follow-ups: map-generator wiring (rooms, `rooms[].art`, `CONFIG.props`, decal runs, `furnitureSets`); sounds (rotor thump, windsock wind, tower radio static, hangar door groan); beacon blink animation; N-S facings for apron vehicles. Weak spots: hardened shelter's long arch reads tall (depth projects up), curb canopy plain, gatehouse pylon lamp a blob; parked jet plain from above, light plane wing a bar, cargo plane bottom rows mostly shadow; wrecked radar a jumble, edge lights read as bollards at 1x; toppled metal detector reads upright.

### Add botanical garden area and mutant plant lab [STATUS: TODO-HUMAN-REVIEW-PREVIEWS]
- **Description:** A botanical garden map area with a lab inside full of mutant plants and a plant boss. Greenhouse art exists. We're expanding the whole map size as new areas are added; don't worry about placement or progression yet, just spawn it somewhere. Append new rooms to the end of the rooms list so chunk indices (bosses, cutscenes, bunkers) stay stable. Building art ships without mockup approval. Needs a 1-page design doc first: buildings, props, enemies, boss, interiors.
- **Effort:** L
- **Parallelizable:** no (map generation, world tree, new buildings)
- **Model:** smart
- **Type:** new map area (new category)
- **Needs design doc:** yes
- **Open questions:** Contents decided in the doc.
- **Art result:** design doc `.dev/features/BOTANICAL-GARDEN-DESIGN.md` (scope: garden area + greenhouse interiors only; **mutant plant lab and plant boss deferred**, lore hook only). Gid block 3400001-3499999. Sheets (all shipped to `src/assets/sprites/tiles/objects/static/`, art only, not placed): `buildings-botanical` 3410001-3414288 (96 variants: Victorian palm house 13x5 — octagonal glass rotunda with a dome and lantern between two curved-roof glass wings; curvilinear three-span glasshouse range 7x4; long glass greenhouse 7x3 with propped ridge top-lights and a brick boiler house; brick potting shed 4x3 with a glass lean-to; open octagonal bandstand 4x4 (facade, S only); octagonal ticket kiosk 2x2 (facade, S only); conditions intact / abandoned-1/-2 / damaged / collapsed (+ burnt for shed, bandstand, kiosk); `-doors` atlas in `interactable/`), `botanical-props` 3400001-3400160 (42: tiered fountain 3x3 + dry / broken, birdbath, cone / ball topiary (+ overgrown, dead), hedge, urn planter, dead palm tub, raised brick beds, rose arbor (posts-only collider), trellis, sundial, statue, visitor map board, signpost, plant labels, wheelbarrow, hose reel, compost heap, entrance gate arch 4x3 open / chained / forced), `greenhouse-props` 3405001-3405096 (38: staging benches E-W / N-S + overturned / collapsed, seed-tray stacks and racks, hanging-basket stand, shepherd's hook, mister standpipe and pump drum, compost bin / tumbler, soil sacks, hose reel, terracotta pot cluster, cast-iron heating pipe runs + burst, tropical bed + overgrown, lily pond + drained, coal boiler), `botanical-decals` 3406001-3406032 (20 walk-over 1x1: leaf litter, wet leaves, gravel spill, stepping stones, pot shards, dead petals, moss, clippings, mud prints, trampled weeds). Engine (opt-in, existing sheets verified byte-identical): bldgen `dome` roof (+ `lantern`, `cap_mat`), `chamfer` walls (octagons), part `uncut`; `Solid.vertices()` batched (a dome has ~100 planes; same output). Generators: `models/botanical/botanical-gen.py`, `models/greenhouse-props/greenhouse-props-gen.py`, `models/botanical-decals/botanical-decals-gen.py`, `models/botanical-props/garden-ironwork-gen.py`. Previews: `tools/outdoor-building-generator/output/mockups/botanical/{overview,conditions,facings,street}-3x.png`, `.../mockups/botanical/garden-scene-3x.png` (mock garden layout, script `tmp/botanical-scene.py`), `.../output/sheets/buildings-botanical-{preview-2x,maptest-3x}.png`, `tools/object-tile-generator/output/sheets/{botanical-props,greenhouse-props,botanical-decals}.png`. Reused, not redrawn: `buildings-greenhouses` (gable glass / poly hoop house), `farmhouse-furniture` planter rows / potting benches / seed shelf / watering cans / clay pots, `street-props` benches / lamp posts, `train-props` benches, `fences` iron fence + gate, `cabin-furniture` tool board; interiors use the existing `glass-greenhouse` wall material + decor (`pane_cracked`, `pane_shattered`, `pane_misted`, `vine_creep`, `hose_hanging`) and `gravel-floor` + `greenhouse-floor-decals`; ground `grass` / `dead-grass` / `gravel-path` / `stone-flag` (no new wall or floor material). Two object ramps added (`botanical-pond-scum`, `botanical-clipped`). `tileGids` + `assetUsage` tests pass. Follow-ups: **mutant plant lab + plant boss (deferred)**; map wiring (rooms, `rooms[].art`, `CONFIG.props`, `CONFIG.furnitureSets`); sounds (glass creak / drip, wind through panes). Weak spots: palm house E/W collapsed shows a pale inner pane in the dome hole; bandstand interior reads as a dark shaded void, posts thin at 1x; kiosk cap reads like a ribbed dome; staging benches / seed racks read as frames at 1x; heating pipes merge into one band; dead topiary / hedge, toppled birdbath / sundial / statue read weakly; mud footprints look like puddles; compost tumbler is a dark blob.

### Add mines area [STATUS: TODO-HUMAN-REVIEW-PREVIEWS]
- **Description:** A big mines area with ledges and cliffs, a bit of a maze, with enterable mineshafts. The shafts go far with nested layers like the sewer system, but here overworld doors can lead straight down to deep layers (e.g. a door straight to mineshaft layer 3), with ladders and hatches leading back up to layer 1, all doors connected. A mine adit entrance and the Old Mine interior already exist. Use the Haunted House (church, graveyard and its dungeon layers) as the reference for how detailed the area should be and how many items it should have, JUST for this map area. We're expanding the whole map size as new areas are added; don't worry about placement or progression yet, just spawn it somewhere. Append new rooms to the end of the rooms list so chunk indices (bosses, cutscenes, bunkers) stay stable. Building art ships without mockup approval. Needs a 1-page design doc first: buildings, props, enemies, boss, interiors.
- **Effort:** L
- **Parallelizable:** no (map generation, world tree, new buildings)
- **Model:** smart
- **Type:** new map area (new category)
- **Needs design doc:** yes
- **Open questions:** Contents decided in the doc.
- **Art result:** Design doc `.dev/features/MINES-DESIGN.md` (L0 overworld + L1 galleries, L2 ore workings, L3 flooded deep, L4 Motherlode boss cavern; shortcut doors to L2/L3, escapeway ladders to L1). Object sheets (tools/object-tile-generator, in `src/assets/sprites/tiles/objects/static/`): `mine-blasting-props` 3200001-3200048 (24 objects: dynamite crate stacks / full / tipped, sticks, bundle, plunger detonators, wire coil, powder kegs + stack, cap tins, magazine shelves, DANGER sign, jackleg drill, drill-steel rack, charged face, blast rubble), `mine-workings-props` 3201001-3201112 (30: ore-vein rocks, rail curves / switch / crossing / broken / turntable, windlass, hoist drum, chain hoist, cage + crashed, jaw crusher + broken, stamp mill, sluices, timber sets, post, crib jack, choked raise, hand / beam pumps, pipe valve), `mine-camp-props` 3202001-3202080 (33: foreman's desk, plan table, payroll safe, shift board, stove, lockers, basket hoist, bunks, footlocker, lamp rack, check-tag board, assay bench, sample shelf, card table, lunch pails, coffee crate, first-aid box, stretcher), `mine-deep-props` 3203001-3203080 (26: pools, seeps, sunk cart, drowned timbers / miner, staff gauge, hose, crystals, fungus, dripstone column, Motherlode geode 3x3, boss nest, crushed cage, offering circle), `mine-yard-props` 3204001-3204112 (24 outdoor: tailings, slag, waste dump, rail trestles, carts, cable reel, boiler, ore chute, wagon wreck, mule skeleton, signs, bell post, sheave wheel, timbers). Interactable atlases (no gids, `objects/interactable/`): `mine-links` (9 frames: ladder up, ladder hole, winze hatch, ore pass, cage gate, rope descent) and `mine-entrances` (10: timber / boarded / caved / concrete portals, shaft collar, cliff ladder, ground hatch). Buildings: `buildings-mines` 3210001-3213312 (131 variants, shipped: timber + steel headframes, ore bin / tipple, office, assay shed, powder magazine, hoist house, change house). Walls (shipped): `indoor-rooms-mine-wet-rock` 3230001-3231000 and `indoor-rooms-mine-crystal` 3231001-3232000 (their decor `-ext` sheets sit at 5230001-5230066 / 5231001-5231066, fixed by the tool's 2,000,000 ext offset, outside the Mines block). Reused: mine-rock / shored-earth walls, mine-stone floor + rail decals, mine-props, haunted-depths-props, mine-adit, vertical-links. Previews: `tools/object-tile-generator/output/sheets/mine-{blasting,workings,camp,deep,yard}-props.png`, `.../mine-links.png`, `.../mine-entrances.png`; `tools/outdoor-building-generator/output/mockups/mines/overview-3x.png`, `conditions-3x.png`, `output/sheets/buildings-mines-preview-2x.png` / `-maptest-3x.png`; `tools/interior-wall-generator/output/mockups/mine-wet-rock-rooms-3x.png`, `mine-crystal-rooms-3x.png`. `npm test` passes (49 files). Follow-ups: map wiring (`mines.mjs` networks, room, props / furniture / floor sets, `InteractableRegistry` defs for the link and entrance frames; the 2x2 portals need `tileWidth: 2`), extra rail curves (north-edge turns), a ground-block wet/flooded floor terrain if the pools aren't enough, sounds (mine ambience bed, drips, cage bell / hoist, distant blasting, creaking timbers, cart rumble), enemies (miner zombie, blaster, drowned miner, crystal-grown dead) and the boss (Foreman Rook, the Motherlode).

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

### Add abandoned city area and big grocery store [STATUS: TODO-HUMAN-REVIEW-PREVIEWS]
- **Description:** An abandoned city area past downtown, plus a big grocery store building (downtown has small storefronts only). We're expanding the whole map size as new areas are added; don't worry about placement or progression yet, just spawn it somewhere. Append new rooms to the end of the rooms list so chunk indices (bosses, cutscenes, bunkers) stay stable. Building art ships without mockup approval. Needs a 1-page design doc first: buildings, props, enemies, boss, interiors.
- **Effort:** L
- **Parallelizable:** no (map generation, world tree, new buildings)
- **Model:** smart
- **Type:** new map area (new category)
- **Needs design doc:** yes
- **Open questions:** Contents decided in the doc.
- **Art result:** design doc `.dev/features/ABANDONED-CITY-DESIGN.md`. Sheets (all shipped to `src/assets/sprites/tiles/objects/static/`, art only, not placed; whole gid block 3500001-3599999): `buildings-city-grocery` 3500001-3503744 (Food King supermarket 13x7: glass-fronted sales wings set back behind a 4-storey sign tower with painted name band + rooftop lit-box sign, roof monitor, low oxide-ribbed loading-dock wing with dock doors / apron / bumpers; 6 conditions x 4 facings; + `-doors` atlas), `buildings-city-blocks` 3510001-3517824 (walk-up apartments 6x4 h4, U front round a light well with a stacked fire escape, + shelled twin; corner shop 5x5 L round a mansard turret; bank 6x4 with a pedimented column portico; office tower stub 6x6, podium + set-back 5-storey ribbon-window tower blown off at the top; parking garage 7x5 with open decks, rooftop cars, front ramp and P stair tower (facade); + `-doors` atlas), `city-street-props` 3550001-3550064 (traffic lights pole / bent / down, cobra streetlight + toppled, parking meter + snapped, cart corral empty / full, cart train, concrete planter + smashed, subway entrance + chained, fallen sign letters, bollard, dead street tree in grate), `city-vehicles` 3552001-3552176 (city bus E-W 7x3 + burnt + on its side, N-S 2x6 + burnt; box truck E-W 5x3 + burnt, N-S 2x5 + burnt), `grocery-props` 3555001-3555112 (aisle gondolas stocked / sparse / looted / toppled, endcaps, checkout lanes, chest-freezer islands, wall freezer rows, produce bins, deli counter, bread racks, milk / produce crates, U-boat cart, baler, spills). Previews: `tools/outdoor-building-generator/output/mockups/abandoned-city/overview-3x.png` (street scene), `.../abandoned-city/grocery-interior-3x.png`, `.../abandoned-city/{buildings-overview,conditions,facings}-3x.png`, `tools/outdoor-building-generator/output/sheets/buildings-city-{grocery,blocks}-{preview-2x,maptest-3x}.png`, `tools/object-tile-generator/output/sheets/{city-street-props,city-vehicles,grocery-props}.png`. Reused, not redrawn: shopping carts, hydrants, news boxes, bus shelter, cones, dumpsters (`street-props`), barricades / jersey barriers (`barriers`), police cruiser / ambulance (`vehicles`), retail gondolas / drink coolers / stock racks, warehouse pallets, diner freezer shelving, rubble (`ruin-props`); walls `drywall-commercial` / `corrugated` / `glass`, floors `vinyl-checker` / `freezer-floor` / `concrete-floor` (no new material or ground). Generator: opt-in `max_height` (blocks taller than 3) and `ramp` parts (sloped box top) in `bldgen/model.py`, README documented; existing models unaffected. Zero warnings on all five sheets. Follow-ups: map-generator wiring (rooms appended, `rooms[].art`, `CONFIG.props`, `CONFIG.furnitureSets.grocery`), apartment / bank / office interiors, sounds (fluorescent buzz, freezer hum, cart rattle, bus door hiss), civilian car wrecks stay with the lootable-trunk task. Weak spots: rooftop signs and dock doors low-contrast at 1x; fire escape reads as slabs more than grating; office stub's E/W/N ruin bites show pale patches; looted gondola shelf reads as a ramp, toppled gondola plain; corral carts and fallen letters small at 1x; bus-on-side underside plain.

### Add military satellite dishes and radar domes [STATUS: TODO]
- **Description:** Military base additions: large ground satellite dishes and white radar domes as static world objects, placed through the military props families (Fort Ridgeway and the checkpoint chunks).
- **Effort:** M
- **Parallelizable:** no (props config)
- **Model:** fast
- **Type:** new world object
- **Needs design doc:** no
- **Open questions:** Sizes; intact/damaged variants.

### Add tall radio towers [STATUS: TODO-HUMAN-REVIEW-PREVIEWS]
- **Description:** Tall radio/lattice towers as static world objects placed like telephone poles, taller than the existing 1x4 radio mast.
- **Effort:** M
- **Parallelizable:** no (props config)
- **Model:** fast
- **Type:** new world object
- **Needs design doc:** no
- **Open questions:** Height; whether they pair with the broadcast tower building.
- **Art result:** heights in `.dev/features/RADIO-BROADCAST-DESIGN.md` (block 3600001-3699999 is the broadcast station's). Sheet `radio-towers` 3600001-3600240 (block to 3601000; shipped to `src/assets/sprites/tiles/objects/static/`, not placed): three-legged lattice tower 1x6 (lit red beacons / dark rusted), leaning 2x6, snapped 2x3, collapsed east-west 7x2; four-legged broadcast tower 2x8 (lit / dark); guyed mast 3x9 with three anchors (lit / dark, one guy snapped slack); microwave relay tower 2x7 (+ damaged); guy anchor, equipment cabinet (+ smashed) 1x1; coax ice bridge 3x1. All generated by `tools/object-tile-generator/models/radio-towers/radio-towers-gen.py`, reusing `radio-mast-gen`'s leg / brace radii, bands, steel and pad so they read as the 1x4 mast's family; only feet collide (every cell sorts at the foot). Previews: `tools/object-tile-generator/output/sheets/radio-towers.png`, `tools/object-tile-generator/output/<model>/preview.png`, site mock `tools/outdoor-building-generator/output/mockups/broadcast/station-overview-3x.png`. Reused: `industrial-props` 1x3 / 1x4 masts stay the small ones, fences `chain-link-fence`. New palette ramps `radio-beacon-lit` (+ `radio-console`, `radio-foam`, `radio-tube-glow`). Follow-ups: wire into `CONFIG.props` (roadside relays, the station compound), beacon blink animation, wind-in-guys sound. Weak spots: microwave dishes read small at 1x, guy wires are 3 px thick, the north guy hides behind the mast, upper banded lattice reads fairly solid.

### Add radio broadcast tower building [STATUS: TODO-HUMAN-REVIEW-PREVIEWS]
- **Description:** A big radio signal tower building used for broadcasting, as a landmark (GAME-IDEA calls it a map area). Built with tools/outdoor-building-generator; building art ships without mockup approval.
- **Effort:** L
- **Parallelizable:** no (building sheets, map-gen placement)
- **Model:** smart
- **Type:** outdoor building change
- **Needs design doc:** no
- **Open questions:** Enterable or facade; which chunk.
- **Art result:** design doc `.dev/features/RADIO-BROADCAST-DESIGN.md` (WKZD station, site layout, optional interior, enemies). Sheets (shipped to `src/assets/sprites/tiles/objects/static/`, art only, not placed): `buildings-broadcast` 3610001-3613072 (block to 3620000; 80 variants: art-deco transmitter hall 9x5 with rounded streamline wings, ziggurat portal pavilion, h5 fin tower with WKZD letters, three setbacks, spire + red/white mast + lit beacon (dead when abandoned, snapped when damaged / burnt); streamline studio wing 7x4 h2 with a half-round end and ribbon windows round the curve, pylon spire, STL dish; generator shed 3x2; helix house 2x2; intact / abandoned-1/-2 / damaged / burnt x S/E/W/N; S door enterable, `-doors` atlas in `interactable/`), `broadcast-yard-props` 3601001-3601080 (uplink dish 3x3 + damaged, log-periodic antenna 2x4 + rusted, whip antennas 1x2, wire dipole on two `include`d telephone poles 4x4, deco entrance sign with WKZD letters 3x2 + broken), `broadcast-props` 3602001-3602064 (transmitter bank 3x2 lit / dead / smashed, mixing console 3x2 + ransacked, studio desk with boom mic 2x1 + ransacked, mic stand 1x2 + knocked over, tape reel shelf 2x2 + spilled, ON AIR light box on a stand 3x2 lit / dark, floor cable runs). Previews: `tools/outdoor-building-generator/output/mockups/broadcast/overview-3x.png`, `.../station-overview-3x.png` (site mock), `.../conditions-3x.png`, `.../facings-3x.png`, `tools/outdoor-building-generator/output/sheets/buildings-broadcast-{preview-2x,maptest-3x}.png`, `tools/object-tile-generator/output/sheets/broadcast-{yard-props,props}.png`. Mockups live in `mockups/broadcast/` (not `mockups/radio/`: that folder is the existing radio-shack family). No bldgen code change: the curves use the opt-in `prism` parts, `kind: footprint` blocks and `max_height` added (uncommitted) by another agent; new materials `bc_*` in `palettes/buildings.yaml`. Reused, not redrawn: `comms-props` racks, `lab-office-props` reel-to-reel / server cabinets, `utility-props` generators / switchgear, `station-furniture` chairs, telephone poles; walls `drywall` / `military-block` (no new interior material). Follow-ups: map wiring (room, `rooms[].art`, `CONFIG.props`, `furnitureSets`, interior), ON AIR / acoustic foam wall decor in interior-wall-generator (skipped: decor slot numbering is shared and busy), sounds (static hiss, tape loop). Weak spots: E/W facings of the hall are mostly roof deck, the hall's spire makes a 9x13 sprite whose top rows block other objects, the mixing console's faders and the mic stand read small at 1x, the `prism`-based parts depend on another agent's uncommitted bldgen change landing.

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
