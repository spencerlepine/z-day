#!/bin/bash
# Batch scene image generation for Z-Day map backgrounds.
# Usage: bash batch-scenes.sh [start_index]
#   start_index: skip items before this index (0-based), useful for resuming

set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUTPUT_DIR="$PROJECT_ROOT/tools/image-generation/output/scenes"
SCRIPT="$PROJECT_ROOT/tools/image-generation/gemini-image.mjs"

START_INDEX="${1:-0}"
SCENE_INDEX=0

mkdir -p "$OUTPUT_DIR"

generate_scene() {
  local name="$1"
  local prompt="$2"

  if [ "$SCENE_INDEX" -lt "$START_INDEX" ]; then
    SCENE_INDEX=$((SCENE_INDEX + 1))
    return
  fi

  if [ -f "$OUTPUT_DIR/$name.png" ]; then
    echo "[$SCENE_INDEX] SKIP (exists): $name"
    SCENE_INDEX=$((SCENE_INDEX + 1))
    return
  fi

  echo "[$SCENE_INDEX] Generating: $name"
  node "$SCRIPT" "$prompt" "$name" "$OUTPUT_DIR" || echo "WARN: node exited with error for $name -- continuing"
  sleep 3
  SCENE_INDEX=$((SCENE_INDEX + 1))
}

echo "=== Z-Day Batch Scene Generation ==="
echo "Starting from index: $START_INDEX"
echo "Output: $OUTPUT_DIR"
echo ""

# ──────────────────────────────────────────────────────────────────────────────
read -r -d '' PROMPT <<'ENDOFPROMPT' || true
Scene: Swamp -- outdoor overworld
---
Pixel art top-down 2D scene for a zombie survival RPG, styled exactly like Zelda: A Link to the Past or Stardew Valley. No text, no UI, no HUD. No characters.

Camera / perspective: Strict top-down 2D overhead view. The camera looks straight down -- no vanishing points, no horizon line, no sky, no background depth. The ground fills the entire frame like a floor plan viewed from above. No 3D depth, no atmospheric perspective.

Scene: A murky bayou swamp. Shallow black water pools break up muddy earth covered in rotting vegetation. Gnarled dead cypress trees rise from the water, their exposed roots spreading across the mud. Duckweed and algae scum float on still water surfaces. A collapsed wooden walkway bridge fragments across the frame.

Ground / floor: Dark muddy earth and stagnant black-green water pools; patches of wet grass and dead reeds; algae-covered shallows rendered as flat tiled surfaces.

Objects on the ground: Gnarled cypress tree stumps and roots (top-down silhouettes), rotting wooden plank walkways partially submerged, lily pads and algae clumps floating on water, cattail reeds in clusters, scattered bones half-buried in mud, a rusted oil drum half-sunk in the water.

Walls / structures: None -- open swamp; dense reed clusters and cypress root systems form natural impassable barriers at the frame edges.

Style: 16-bit pixel art, exactly like Zelda: A Link to the Past or Stardew Valley. Strict top-down 2D overhead camera -- no horizon, no sky, no vanishing point. Clean thick outlines, flat color blocks, no gradients, no dithering. Ground tiles are flat and fill the entire frame. Objects cast short drop shadows directly below them.

Color palette: Murky greens and deep black-brown water, sickly yellow-green algae, dark grey rotting wood, muted olive mud, pale dead reeds. Heavy shadow under tree canopies.

Mood: Oppressive and diseased. The swamp is alive with rot -- the air feels heavy and still, and the dark water hides whatever lies beneath.

The image should be 320x320 pixels (20 tiles wide, 20 tiles tall at 16px per tile).
ENDOFPROMPT
generate_scene "swamp-overworld" "$PROMPT"

# ──────────────────────────────────────────────────────────────────────────────
read -r -d '' PROMPT <<'ENDOFPROMPT' || true
Scene: Forest -- outdoor overworld
---
Pixel art top-down 2D scene for a zombie survival RPG, styled exactly like Zelda: A Link to the Past or Stardew Valley. No text, no UI, no HUD. No characters.

Camera / perspective: Strict top-down 2D overhead view. The camera looks straight down -- no vanishing points, no horizon line, no sky, no background depth. The ground fills the entire frame. No 3D depth, no atmospheric perspective.

Scene: A dense deciduous forest, overgrown and untended since the outbreak. Thick tree canopies cluster together, their shadows darkening the leaf-littered ground. A narrow dirt trail winds through the trees. Fallen logs and mossy boulders block parts of the path. An abandoned campsite -- overturned sleeping bag, cold fire pit -- sits in a small clearing.

Ground / floor: Dark leaf-covered forest floor, patches of moss and dry dirt, a narrow packed-earth trail, grass tufts in the clearings.

Objects on the ground: Tree trunks (top-down circular canopy silhouettes with thick outlines), fallen logs, mossy boulders, overturned camping gear, cold stone fire pit ringed with ash, scattered pinecones, dead branches.

Walls / structures: None -- dense tree trunks and brush act as natural impassable barriers. No man-made walls.

Style: 16-bit pixel art, exactly like Zelda: A Link to the Past or Stardew Valley. Strict top-down 2D overhead camera -- no horizon, no sky, no vanishing point. Clean thick outlines, flat color blocks, no gradients, no dithering. Ground tiles are flat and fill the entire frame. Objects cast short drop shadows directly below them.

Color palette: Deep forest greens and dark brown earth, olive moss, pale grey boulders, rust-orange dead leaves covering the ground. Dappled darker patches under tree canopies.

Mood: Dense and claustrophobic. Sunlight barely reaches the floor. Something could be watching from between the trees.

The image should be 320x320 pixels (20 tiles wide, 20 tiles tall at 16px per tile).
ENDOFPROMPT
generate_scene "forest-overworld" "$PROMPT"

# ──────────────────────────────────────────────────────────────────────────────
read -r -d '' PROMPT <<'ENDOFPROMPT' || true
Scene: Abandoned mid-size city -- outdoor overworld
---
Pixel art top-down 2D scene for a zombie survival RPG, styled exactly like Zelda: A Link to the Past or Stardew Valley. No text, no UI, no HUD. No characters.

Camera / perspective: Strict top-down 2D overhead view. The camera looks straight down -- no vanishing points, no horizon line, no sky, no background depth. The ground fills the entire frame. Walls are flat top-facing footprints with thin front-face slabs. No 3D depth.

Scene: A derelict downtown city intersection. Two cracked four-lane roads cross at the center, faded lane markings barely visible. A burned-out sedan is overturned at the intersection. Storefront building footprints line the north and east edges -- broken windows rendered as dark rectangular cutouts in wall outlines. Rubble piles spill from a partially collapsed facade. Dead weeds crack through asphalt.

Ground / floor: Cracked grey asphalt with faded white lane markings and crosswalk stripes; weeds and rubble dust filling the cracks.

Objects on the ground: Burned-out overturned car (top-down silhouette), crumpled newspaper boxes, overturned trash cans, debris and broken glass scattered on the road, a bent traffic light pole (top-down post), dead weeds in pavement cracks, rubble chunks from building collapse.

Walls / structures: Building footprints along the edges rendered as flat overhead rectangles with thick outlines -- broken storefront facades with dark window holes. No perspective depth, just 2D flat footprints.

Style: 16-bit pixel art, exactly like Zelda: A Link to the Past or Stardew Valley. Strict top-down 2D overhead camera -- no horizon, no sky, no vanishing point. Clean thick outlines, flat color blocks, no gradients, no dithering. Ground tiles are flat and fill the entire frame. Objects cast short drop shadows directly below them.

Color palette: Cracked grey asphalt, rust-stained metal, faded yellow road markings, dusty brown rubble, dark charcoal building footprints. Faded police blue and burnt orange on the car wreck.

Mood: Silent and forsaken. The city has been dead for months -- nothing moves, nothing will move again.

The image should be 320x320 pixels (20 tiles wide, 20 tiles tall at 16px per tile).
ENDOFPROMPT
generate_scene "abandoned-city-overworld" "$PROMPT"

# ──────────────────────────────────────────────────────────────────────────────
read -r -d '' PROMPT <<'ENDOFPROMPT' || true
Scene: Abandoned suburbs -- outdoor overworld
---
Pixel art top-down 2D scene for a zombie survival RPG, styled exactly like Zelda: A Link to the Past or Stardew Valley. No text, no UI, no HUD. No characters.

Camera / perspective: Strict top-down 2D overhead view. The camera looks straight down -- no vanishing points, no horizon line, no sky, no background depth. The ground fills the entire frame. Buildings are flat overhead footprints. No 3D depth.

Scene: A quiet residential street long abandoned. A two-lane road runs through the center, flanked by overgrown front lawns with dead flower beds. House footprints line both sides -- front stoops, patchy driveways with abandoned minivans and sedans. A rusted swing set sits in a yard. Broken fences separate properties. An overturned garbage bin spills debris onto the road.

Ground / floor: Cracked asphalt road with faded center line, overgrown lawns with dead brown grass and weeds, cracked concrete driveways, sidewalk slabs.

Objects on the ground: Abandoned vehicles parked in driveways (top-down silhouettes), rusted swing set, overturned garbage bins, dead potted plants on front stoops, a child bicycle on its side, rusted lawn chairs, debris scattered on the road.

Walls / structures: House footprints along the edges -- flat rectangular building outlines, front stoops rendered as slightly raised rectangles, wooden fence sections between yards (flat top-down planks).

Style: 16-bit pixel art, exactly like Zelda: A Link to the Past or Stardew Valley. Strict top-down 2D overhead camera -- no horizon, no sky, no vanishing point. Clean thick outlines, flat color blocks, no gradients, no dithering. Ground tiles are flat and fill the entire frame. Objects cast short drop shadows directly below them.

Color palette: Faded asphalt grey, dead brown grass, dusty beige concrete, muted vehicle colors (rusted red, faded white), weathered wood fence browns. Faint traces of once-colorful garden plantings now dead.

Mood: Eerily domestic. Lives were lived here -- then suddenly weren't. The silence is the loudest thing.

The image should be 320x320 pixels (20 tiles wide, 20 tiles tall at 16px per tile).
ENDOFPROMPT
generate_scene "abandoned-suburbs-overworld" "$PROMPT"

# ──────────────────────────────────────────────────────────────────────────────
read -r -d '' PROMPT <<'ENDOFPROMPT' || true
Scene: Abandoned hospital -- indoor room
---
Pixel art top-down 2D scene for a zombie survival RPG, styled exactly like Zelda: A Link to the Past or Stardew Valley. No text, no UI, no HUD. No characters.

Camera / perspective: Strict top-down 2D overhead view looking straight down at a floor plan. The ground (linoleum floor) fills the entire frame. Walls are rendered as thick outlines at the frame edges with short front-face slabs. No sky, no horizon, no depth. This is an indoor room viewed from directly above.

Scene: A hospital ward corridor and adjacent patient room. The linoleum floor is stained with dark dried blood trails. Overturned hospital gurneys are scattered in the hall. An IV drip stand is knocked over. Medical supply cabinets hang open, contents spilled. Biohazard waste bags slump on the floor. A shattered supply cart blocks a doorway.

Ground / floor: Scuffed white and grey linoleum floor tiles with dark grout lines, brown dried blood stains smeared in drag patterns, debris of medical supplies and paper.

Objects on the ground: Overturned hospital gurneys (top-down silhouettes), IV stands fallen over, open medical supply cabinets with contents scattered (bandages, syringes rendered as small sprites), biohazard bags, a wheelchair on its side, broken glass from shattered cabinets.

Walls / structures: Thick wall outlines forming the room and corridor -- doorways rendered as gaps in the walls, a nurses station counter top-down, a collapsed stretcher blocking one door.

Style: 16-bit pixel art, exactly like Zelda: A Link to the Past or Stardew Valley. Strict top-down 2D overhead camera -- no horizon, no sky, no vanishing point. Clean thick outlines, flat color blocks, no gradients, no dithering. Ground tiles are flat and fill the entire frame. Objects cast short drop shadows directly below them.

Color palette: Sterile white and grey linoleum, dark maroon dried blood, pale green wall paint, stainless steel grey of medical equipment. Emergency red accent on biohazard signage.

Mood: Clinical horror. The antiseptic order of a place meant for healing now soaked in violence -- overrun and evacuated in a panic.

The image should be 320x320 pixels (20 tiles wide, 20 tiles tall at 16px per tile).
ENDOFPROMPT
generate_scene "abandoned-hospital-indoor" "$PROMPT"

# ──────────────────────────────────────────────────────────────────────────────
read -r -d '' PROMPT <<'ENDOFPROMPT' || true
Scene: Abandoned aircraft hangar -- indoor, tall walls
---
Pixel art top-down 2D scene for a zombie survival RPG, styled exactly like Zelda: A Link to the Past or Stardew Valley. No text, no UI, no HUD. No characters.

Camera / perspective: Strict top-down 2D overhead view looking straight down. The concrete floor fills the entire frame. Walls are tall corrugated metal -- rendered as thick dark outlines with taller-than-usual front-face slabs to convey massive ceiling height. The hangar doors on one side are partially open. No sky, no depth, no horizon.

Scene: A massive aircraft hangar interior, gutted and abandoned. The enormous floor is mostly empty concrete with faded painted guide markings and numbered bay lines. A single derelict military cargo plane (C-130 style) occupies the left half, rendered as a flat top-down fuselage shape. Maintenance equipment is scattered -- a hydraulic lift platform, fuel carts, tool chests. A chain-link fence sections off a storage area at the rear.

Ground / floor: Vast plain concrete floor with faded yellow bay marking lines, oil stains, tyre tracks, painted numbers and arrows barely visible.

Objects on the ground: Top-down silhouette of a large military cargo aircraft (flat fuselage and wing profile), hydraulic lift platforms, fuel carts, open tool chests with scattered tools, a forklift, oil drum clusters, chains piled on the floor.

Walls / structures: Thick corrugated metal wall outlines -- extra tall front-face slabs on the north and south walls to suggest height. Large sliding hangar door panels on the west wall, one panel slid partly open. Chain-link fence partition in the rear corner.

Style: 16-bit pixel art, exactly like Zelda: A Link to the Past or Stardew Valley. Strict top-down 2D overhead camera -- no horizon, no sky, no vanishing point. Clean thick outlines, flat color blocks, no gradients, no dithering. Ground tiles are flat and fill the entire frame. Objects cast short drop shadows directly below them.

Color palette: Cold grey concrete, olive drab aircraft paint, dark corrugated metal walls, rust-orange machinery, faded yellow floor markings. Stark and industrial.

Mood: Vast and hollow. The hangar feels like the skeleton of a war machine -- stripped, silent, and too large for the silence inside it.

The image should be 320x320 pixels (20 tiles wide, 20 tiles tall at 16px per tile).
ENDOFPROMPT
generate_scene "aircraft-hangar-indoor" "$PROMPT"

# ──────────────────────────────────────────────────────────────────────────────
read -r -d '' PROMPT <<'ENDOFPROMPT' || true
Scene: Abandoned military base -- barracks and parking lot -- outdoor overworld
---
Pixel art top-down 2D scene for a zombie survival RPG, styled exactly like Zelda: A Link to the Past or Stardew Valley. No text, no UI, no HUD. No characters.

Camera / perspective: Strict top-down 2D overhead view. The ground fills the entire frame. Building footprints are flat overhead rectangles with thick wall outlines. No 3D depth, no horizon, no sky.

Scene: The exterior grounds of an abandoned military base. A cracked asphalt parade ground and parking lot fills the center, dotted with abandoned military vehicles -- Humvees, a truck. Long rectangular barracks building footprints line the north edge. A chain-link perimeter fence with razor wire runs along the south edge, a guard post at the corner. Sandbag emplacements near the gate. An overturned flag pole on the ground.

Ground / floor: Cracked asphalt parade ground with faded parking space markings and unit insignia painted on the tarmac, cracked concrete near building entrances, patchy dead grass strips between buildings.

Objects on the ground: Abandoned Humvees and a military truck (top-down silhouettes), sandbag emplacement clusters, overturned flag pole, scattered gear and equipment packs on the ground, fuel drum stack, a downed communications antenna.

Walls / structures: Long rectangular barracks building footprints at the top of frame -- flat overhead with door gap cutouts. Chain-link perimeter fence with razor wire along the bottom edge, guard post box at the corner. Vehicle barriers and jersey barrier segments.

Style: 16-bit pixel art, exactly like Zelda: A Link to the Past or Stardew Valley. Strict top-down 2D overhead camera -- no horizon, no sky, no vanishing point. Clean thick outlines, flat color blocks, no gradients, no dithering. Ground tiles are flat and fill the entire frame. Objects cast short drop shadows directly below them.

Color palette: Drab olive and tan military vehicles, charcoal asphalt, faded white line markings, chain-link grey, sandbag khaki, rust on abandoned equipment. Muted and institutional.

Mood: Evacuated in a hurry and never returned to. The discipline of a military installation now unraveling into decay.

The image should be 320x320 pixels (20 tiles wide, 20 tiles tall at 16px per tile).
ENDOFPROMPT
generate_scene "military-base-overworld" "$PROMPT"

# ──────────────────────────────────────────────────────────────────────────────
read -r -d '' PROMPT <<'ENDOFPROMPT' || true
Scene: Abandoned warehouse -- outdoor overworld
---
Pixel art top-down 2D scene for a zombie survival RPG, styled exactly like Zelda: A Link to the Past or Stardew Valley. No text, no UI, no HUD. No characters.

Camera / perspective: Strict top-down 2D overhead view. The ground fills the entire frame. Building footprints are flat overhead rectangles. No 3D depth, no horizon, no sky.

Scene: The exterior of an industrial warehouse district -- loading docks and rear lot visible. Large warehouse building footprints dominate the top two-thirds of the frame. A cracked concrete loading dock pad runs along the building face with raised dock bays. The lower third is the rear yard -- broken pallets stacked against the wall, shipping containers, a rusted dumpster. Chain-link fence along the bottom edge. A large roll-up door on the warehouse face is bent and partially open.

Ground / floor: Cracked industrial concrete loading pad with faded dock bay markings, broken asphalt in the yard, weeds pushing through cracks, oil stains near the dock bays.

Objects on the ground: Shipping containers (top-down flat silhouettes), broken wooden pallet stacks, rusted dumpsters, forklift abandoned in the yard, scattered cardboard and plastic wrap debris, an abandoned semi-truck cab in the corner.

Walls / structures: Massive warehouse building footprints along the top -- corrugated metal wall outlines with loading dock bay indentations, one roll-up door bent open as a gap. Chain-link fence along the yard perimeter.

Style: 16-bit pixel art, exactly like Zelda: A Link to the Past or Stardew Valley. Strict top-down 2D overhead camera -- no horizon, no sky, no vanishing point. Clean thick outlines, flat color blocks, no gradients, no dithering. Ground tiles are flat and fill the entire frame. Objects cast short drop shadows directly below them.

Color palette: Dirty grey concrete, rust-orange corrugated metal, faded yellow dock markings, dark brown rotting pallets, grey shipping containers with rust streaks. Bleak industrial tones throughout.

Mood: Industrial and desolate. The loading docks that once hummed with trucks are silent -- the last shipment was never collected.

The image should be 320x320 pixels (20 tiles wide, 20 tiles tall at 16px per tile).
ENDOFPROMPT
generate_scene "abandoned-warehouse-overworld" "$PROMPT"

# ──────────────────────────────────────────────────────────────────────────────
read -r -d '' PROMPT <<'ENDOFPROMPT' || true
Scene: Railroad tracks -- outdoor overworld
---
Pixel art top-down 2D scene for a zombie survival RPG, styled exactly like Zelda: A Link to the Past or Stardew Valley. No text, no UI, no HUD. No characters.

Camera / perspective: Strict top-down 2D overhead view. The ground fills the entire frame. No 3D depth, no horizon, no sky.

Scene: Railroad tracks cutting through scrubland. Two parallel steel rail lines run from top to bottom of the frame, set on dark gravel ballast beds with weathered wooden railway sleepers (ties) visible between the rails. A derailed boxcar sits at an angle beside the tracks in the center of the frame -- its top-down rectangular shape tilted off-axis. Overgrown weeds and dead scrub brush crowd the track edges. A rusted signal gantry leans near the trackside.

Ground / floor: Gravel ballast bed under the rails, dry scrubland dirt and dead grass on either side, cracked earth at the margins.

Objects on the ground: Derailed freight boxcar (top-down rectangular silhouette, slightly rotated off the track axis), rusted signal gantry post, scattered rail spikes and debris near the derailment, dead scrub brush clusters, weeds growing between the sleepers, a rusted oil can.

Walls / structures: None -- open scrubland. The track embankment edges and dense thorn brush form natural impassable margins at the frame edges.

Style: 16-bit pixel art, exactly like Zelda: A Link to the Past or Stardew Valley. Strict top-down 2D overhead camera -- no horizon, no sky, no vanishing point. Clean thick outlines, flat color blocks, no gradients, no dithering. Ground tiles are flat and fill the entire frame. Objects cast short drop shadows directly below them.

Color palette: Dark grey gravel ballast, rust-orange steel rails and boxcar, weathered brown wooden sleepers, dusty pale scrubland dirt, dry yellow-brown dead grass.

Mood: Stranded mid-journey. The last train that ran here never reached its destination -- and never will.

The image should be 320x320 pixels (20 tiles wide, 20 tiles tall at 16px per tile).
ENDOFPROMPT
generate_scene "railroad-tracks-overworld" "$PROMPT"

# ──────────────────────────────────────────────────────────────────────────────
read -r -d '' PROMPT <<'ENDOFPROMPT' || true
Scene: Underground military bunker -- hallways -- indoor
---
Pixel art top-down 2D scene for a zombie survival RPG, styled exactly like Zelda: A Link to the Past or Stardew Valley. No text, no UI, no HUD. No characters.

Camera / perspective: Strict top-down 2D overhead view looking straight down at a floor plan. The floor fills the entire frame. Thick concrete walls rendered as wide outlines. No sky, no depth, no horizon. This is a deep underground facility.

Scene: A bunker corridor junction. A wide T-shaped hallway carved from concrete, harshly lit by failing strip lights rendered as faint light-colored rectangles on the floor. Emergency blast doors are partially closed at one corridor end -- heavy vault-style door rendered as a thick flat rectangle blocking part of the hall. Military equipment crates are stacked against the walls. Cables run along the floor. A collapsed shelf spills binders and equipment onto the corridor floor.

Ground / floor: Cold bare concrete floor with subtle cracking, dark rubber cable bundles running along the base of the walls, small puddles of water seeping from above, stains and boot scuff marks.

Objects on the ground: Military equipment crates and footlockers stacked against walls, collapsed shelving unit with binders and gear scattered on the floor, cable bundles on the ground, a toppled metal folding chair, scattered papers and maps.

Walls / structures: Thick poured concrete wall outlines forming the T-shaped corridor -- very wide walls suggesting bunker-grade construction. Heavy blast door (flat thick rectangle) blocking one corridor end, partially ajar. Inset alcoves for equipment storage.

Style: 16-bit pixel art, exactly like Zelda: A Link to the Past or Stardew Valley. Strict top-down 2D overhead camera -- no horizon, no sky, no vanishing point. Clean thick outlines, flat color blocks, no gradients, no dithering. Ground tiles are flat and fill the entire frame. Objects cast short drop shadows directly below them.

Color palette: Cold grey concrete, dark olive green crates and footlockers, dim yellow-white of failing strip lights, rust and brown cable bundles, scattered white papers on the floor.

Mood: Claustrophobic and sealed. Cut off from the world above -- whatever was happening down here stopped suddenly and violently.

The image should be 320x320 pixels (20 tiles wide, 20 tiles tall at 16px per tile).
ENDOFPROMPT
generate_scene "military-bunker-indoor" "$PROMPT"

# ──────────────────────────────────────────────────────────────────────────────
read -r -d '' PROMPT <<'ENDOFPROMPT' || true
Scene: Military motor pool -- outdoor overworld
---
Pixel art top-down 2D scene for a zombie survival RPG, styled exactly like Zelda: A Link to the Past or Stardew Valley. No text, no UI, no HUD. No characters.

Camera / perspective: Strict top-down 2D overhead view. The ground fills the entire frame. No 3D depth, no horizon, no sky.

Scene: A military vehicle maintenance yard -- the motor pool. Rows of military vehicles are parked in marked bays on a wide concrete apron: Humvees, a deuce-and-a-half truck, an APC. Many have their hoods open (rendered as a slightly different shade on the front of the top-down silhouette). Maintenance pits are rectangular darker patches in the concrete. Oil and fuel stains spread across the yard. A parts shed footprint sits in the corner with its door open. Scattered tools and vehicle parts litter the ground.

Ground / floor: Wide industrial concrete apron with faded painted parking bay markings and vehicle bay numbers, heavy oil and fuel stains pooled beneath vehicles, grease-blackened maintenance pits.

Objects on the ground: Military vehicles parked in rows -- Humvees, a large truck, an APC (top-down silhouettes), oil and fuel puddles, scattered wrench and tool silhouettes on the concrete, engine parts and tyre stacks, a hydraulic jack lying on its side, fuel hose coils.

Walls / structures: Maintenance shed footprint in one corner -- flat overhead rectangle with open door gap. Low concrete kerb boundaries defining the vehicle yard. Chain-link perimeter fence along one edge.

Style: 16-bit pixel art, exactly like Zelda: A Link to the Past or Stardew Valley. Strict top-down 2D overhead camera -- no horizon, no sky, no vanishing point. Clean thick outlines, flat color blocks, no gradients, no dithering. Ground tiles are flat and fill the entire frame. Objects cast short drop shadows directly below them.

Color palette: Oil-stained grey concrete, olive drab and tan military vehicles, rust-orange metal parts, dark black oil pools, faded white bay markings. Gritty and mechanical.

Mood: A garage frozen mid-repair. The mechanics never came back to finish the job -- the tools are still on the ground where they were dropped.

The image should be 320x320 pixels (20 tiles wide, 20 tiles tall at 16px per tile).
ENDOFPROMPT
generate_scene "military-motor-pool-overworld" "$PROMPT"

# ──────────────────────────────────────────────────────────────────────────────
read -r -d '' PROMPT <<'ENDOFPROMPT' || true
Scene: Military armory -- indoor
---
Pixel art top-down 2D scene for a zombie survival RPG, styled exactly like Zelda: A Link to the Past or Stardew Valley. No text, no UI, no HUD. No characters.

Camera / perspective: Strict top-down 2D overhead view looking straight down at a floor plan. The floor fills the entire frame. Thick walls. No sky, no depth, no horizon. Indoor room.

Scene: A military armory storage room, ransacked but still containing scattered weapons and gear. Long metal weapons racks line the walls -- some still holding rifles and shotguns (top-down silhouettes), others knocked over and empty. Wooden ammunition crates are stacked in the center aisle, some broken open with brass cartridge casings spilled across the floor. A heavy steel security door at one end hangs open, its lock blown off. A riot gear locker is tipped over.

Ground / floor: Bare concrete floor with painted aisle lines, brass shell casings and loose ammunition scattered, spilled packing material from broken crates, scuff marks and boot prints.

Objects on the ground: Metal weapons racks (some upright with weapon silhouettes, some tipped over), broken wooden ammo crates with scattered casings, riot gear -- helmet and vest -- on the floor, a toppled metal locker, a combat knife dropped near the door, shredded packing foam.

Walls / structures: Thick concrete wall outlines forming the rectangular room. Heavy steel security door at one end -- wide door panel hanging open, reinforced frame visible. Weapons rack mounting points along the walls.

Style: 16-bit pixel art, exactly like Zelda: A Link to the Past or Stardew Valley. Strict top-down 2D overhead camera -- no horizon, no sky, no vanishing point. Clean thick outlines, flat color blocks, no gradients, no dithering. Ground tiles are flat and fill the entire frame. Objects cast short drop shadows directly below them.

Color palette: Grey concrete, dark olive metal racks and crates, brass yellow shell casings on the floor, matte black weapon silhouettes, dark brown broken wood crate slats.

Mood: Already looted -- but not completely. Someone came through in a desperate hurry and could not carry everything. What they left behind might still be useful.

The image should be 320x320 pixels (20 tiles wide, 20 tiles tall at 16px per tile).
ENDOFPROMPT
generate_scene "military-armory-indoor" "$PROMPT"

# ──────────────────────────────────────────────────────────────────────────────
read -r -d '' PROMPT <<'ENDOFPROMPT' || true
Scene: Experiment lab -- indoor
---
Pixel art top-down 2D scene for a zombie survival RPG, styled exactly like Zelda: A Link to the Past or Stardew Valley. No text, no UI, no HUD. No characters.

Camera / perspective: Strict top-down 2D overhead view looking straight down at a floor plan. The floor fills the entire frame. Thick walls. No sky, no depth, no horizon. Indoor room -- clinical and sterile turned horrific.

Scene: A government research laboratory, mid-experiment when everything went wrong. Laboratory benches run in rows across the room -- glass beakers and equipment scattered and broken. Large containment tanks line one wall -- cylindrical vats rendered as dark circular outlines on the floor, some cracked with fluid spilled around them. Emergency biohazard canisters are knocked over. A centrifuge machine is overturned. Dark organic stain trails drag toward the sealed security door. Electrical equipment arcs from an overturned rack.

Ground / floor: Sterile white lab floor tiles with dark grout lines, stained with spilled chemicals and dark biological fluid trails, broken glass debris and scattered lab equipment, puddles of luminescent fluid near the broken containment vats.

Objects on the ground: Laboratory benches (top-down rectangles with scattered equipment silhouettes -- beakers, centrifuge tubes, microscopes), large cylindrical containment vat footprints with cracked outlines and fluid spill halos, overturned biohazard canisters, electrical equipment rack on its side, IV stands, shattered glass vials everywhere, organic stain drag marks.

Walls / structures: Thick wall outlines forming the laboratory room. Heavy security door at one end -- reinforced, sealed, with a keypad housing beside the frame. Containment vats bolted along the east wall (large cylinders, top-down circles). Equipment rack mounting along the north wall.

Style: 16-bit pixel art, exactly like Zelda: A Link to the Past or Stardew Valley. Strict top-down 2D overhead camera -- no horizon, no sky, no vanishing point. Clean thick outlines, flat color blocks, no gradients, no dithering. Ground tiles are flat and fill the entire frame. Objects cast short drop shadows directly below them.

Color palette: Sterile white floor tiles, pale grey lab bench surfaces, dark maroon biological stain trails, sickly yellow-green luminescent fluid pooling near broken vats, clinical stainless steel equipment, emergency red biohazard markings.

Mood: Ground zero. Whatever started the outbreak -- it started here. The experiment that escaped containment left its mark on everything in this room.

The image should be 320x320 pixels (20 tiles wide, 20 tiles tall at 16px per tile).
ENDOFPROMPT
generate_scene "experiment-lab-indoor" "$PROMPT"

# ──────────────────────────────────────────────────────────────────────────────

echo ""
echo "=== Batch complete ==="
