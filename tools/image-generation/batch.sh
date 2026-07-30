#!/bin/bash
# Batch image generation for Z-Day map objects.
# Usage: bash batch.sh [start_index]
#   start_index: skip items before this index (0-based), useful for resuming

set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUTPUT_DIR="$PROJECT_ROOT/tools/image-generation/output"
SCRIPT="$PROJECT_ROOT/tools/image-generation/gemini-image.mjs"

START_INDEX="${1:-0}"

mkdir -p "$OUTPUT_DIR"

PROMPT_TEMPLATE='Object: OBJECT_PLACEHOLDER
Pixel art, top-down RPG sprite (like SNES-era Zelda or Pokemon). Camera is tilted about the front face (grill, bumper, headlights) visible at the bottom edge. The sides of the vehicle are perfectly vertical lines in the image. The front and rear edges are perfectly horizontal lines. Absolutely no isometric rotation or diagonal skew. Orthographic, grid-aligned. 1990s military post-apocalyptic style — desert tan, rust stains, worn gear. Muted earth tones, thick solid outlines, flat color blocks, no gradients. Isolated on flat solid neon green background. 64x64 pixel art.'

# Format: name,cols,rows,description
ITEMS=(
  # Humvee (tan)
  # "humvee-tan-west,4,3,Military Humvee vehicle,  Roof-mounted machine gun and rear equipment packs visible            ,tan desert color, boxy angular shape. Side view. Facing west."
  # "humvee-tan-north,3,4,Military Humvee vehicle,  Roof-mounted machine gun and rear equipment packs visible            ,tan desert color, boxy angular shape. Facing north (upwards away from viewer)."
  # "humvee-tan-south,3,4,Military Humvee vehicle,  Roof-mounted machine gun and rear equipment packs visible            ,tan desert color, boxy angular shape. Front view. facing directly toward the viewer (south)."
  # # Humvee (green)
  # "humvee-green-west,4,3,Military Humvee vehicle, olive drab green, boxy angular shape. Side view. Facing west."
  # "humvee-green-north,3,4,Military Humvee vehicle, olive drab green, boxy angular shape. Back view. Facing north."
  # "humvee-green-south,3,4,Green Military Humvee vehicle, olive drab green, boxy angular shape. Front view. facing directly toward the viewer (south)."
  # # LMTV
  # "lmtv-west,5,3,LMTV medium tactical truck, olive drab, canvas-covered cargo bed. Side view. Facing west."
  # "lmtv-north,3,4,LMTV medium tactical truck, olive drab, canvas-covered cargo bed. Back view. Facing north."
  # "lmtv-south,3,4,Green LMTV medium tactical truck, olive drab, canvas-covered cargo bed. Front view. facing directly toward the viewer (south)."
  # # Tank (tan)
  # "tank-tan-west,5,3,M1 Abrams tank, desert tan color, long barrel cannon. Side view. Facing west."
  # "tank-tan-north,4,4,M1 Abrams tank, desert tan color, long barrel cannon. Back view. Facing north."
  # "tank-tan-south,4,4,M1 Abrams tank, desert tan color, long barrel cannon. Front view. facing directly toward the viewer (south)."
  # # Tank (green)
  # "tank-green-west,5,3,M1 Abrams tank, olive drab green, long barrel cannon. Side view. Facing west."
  # "tank-green-north,4,4,M1 Abrams tank, olive drab green, long barrel cannon. Back view. Facing north."
  # "tank-green-south,4,4,M1 Abrams tank, olive drab green, long barrel cannon. Front view. facing directly toward the viewer (south)."
  # # Tank (gray)
  # "tank-gray-west,5,3,M1 Abrams tank, urban gray color, long barrel cannon. Side view. Facing west."
  # "tank-gray-north,4,4,M1 Abrams tank, urban gray color, long barrel cannon. Back view. Facing north."
  # "tank-gray-south,4,4,M1 Abrams tank, urban gray color, long barrel cannon. Front view. facing directly toward the viewer (south)."
  # # Helicopter
  # "helicopter-west,5,3,Small military helicopter, UH-1 Huey style, olive drab. Side view. Facing west."
  # "helicopter-north,4,4,Small military helicopter, UH-1 Huey style, olive drab. Back view. Facing north."
  "helicopter-south,4,4,Grey Small military helicopter, UH-1 Huey style. Front view. facing directly toward the viewer (south). Very low resolution low detail."
  # # Helicopter (crashed)
  # "helicopter-crashed-west,5,4,Crashed military helicopter, broken rotor blades, smoke damage, wreckage. Side view. Facing west."
  # "helicopter-crashed-north,4,5,Crashed military helicopter, broken rotor blades, smoke damage, wreckage. Back view. Facing north."
  "helicopter-crashed-south,4,5,Crashed military helicopter, broken rotor blades, smoke damage, wreckage. Front view. facing directly toward the viewer (south). Very low resolution low detail."
  # # Artillery
  # "artillery-west,4,3,Military artillery cannon, barrel straight flat so it's rectangle edges. Side view. Facing west."
  # "artillery-north,3,4,Military artillery cannon, barrel straight flat so it's rectangle edges. Back view. Facing north."
  # "artillery-south,3,4,Military artillery cannon, barrel straight flat so it's rectangle edges. Front view. facing directly toward the viewer (south)."
  # # Shipping container
  # "shipping-container-west,6,3,Metal shipping container, corrugated sides, rust stains, double doors on one end. Side view. Facing west."
  # "shipping-container-north,3,3,Metal shipping container, corrugated sides, rust stains, double doors on one end. Back view. Facing north."
  "shipping-container-south,3,3,Metal shipping container, corrugated sides, rust stains, double doors on one end. Front view. facing directly toward the viewer (south)."
  # # Sandbag wall
  # "sandbag-wall-west,4,2,Military sandbag wall fortification, stacked sandbags. Side view. Facing west."
  # "sandbag-wall-north,3,2,Military sandbag wall fortification, stacked sandbags. Back view. Facing north."
  "sandbag-wall-south,3,2,Military sandbag wall fortification, stacked sandbags. Front view. facing directly toward the viewer (south)."
  # # Guard tower
  # "guard-tower-west,3,5,Wooden military guard tower with ladder and platform. Side view. Facing west."
  # "guard-tower-north,3,5,Wooden military guard tower with ladder and platform. Back view. Facing north."
  # "guard-tower-south,3,5,Wooden military guard tower with ladder and platform. Front view. facing directly toward the viewer (south)."
  # # Radar dish
  # "radar-dish-west,3,3,Military radar dish on tripod mount, rotating antenna. Side view. Facing west."
  # "radar-dish-north,3,3,Military radar dish on tripod mount, rotating antenna. Back view. Facing north."
  "radar-dish-south,3,3,Military radar dish on tripod mount, rotating antenna. Front view. facing directly toward the viewer (south)."
  # # Military tent
  # "tent-military-west,5,3,Large olive drab military tent, canvas sides, open flap entrance. Side view. Facing west."
  # "tent-military-north,4,3,Large olive drab military tent, canvas sides, open flap entrance. Back view. Facing north."
  "tent-military-south,4,3,Large olive drab military tent, canvas sides, open flap entrance. Front view. facing directly toward the viewer (south)."
  # # Generator
  # "generator-west,3,2,Portable military diesel generator, boxy metal housing, exhaust pipe. Side view. Facing west."
  # "generator-north,2,3,Portable military diesel generator, boxy metal housing, exhaust pipe. Back view. Facing north."
  # "generator-south,2,3,Portable military diesel generator, boxy metal housing, exhaust pipe. Front view. facing directly toward the viewer (south)."
  # # Ammo crate stack
  # "ammo-crate-stack-west,3,3,Stack of wooden military ammo crates, stenciled markings. Side view. Facing west."
  # "ammo-crate-stack-north,3,3,Stack of wooden military ammo crates, stenciled markings. Back view. Facing north."
  # "ammo-crate-stack-south,3,3,Stack of wooden military ammo crates, stenciled markings. Front view. facing directly toward the viewer (south)."
  # # Jersey barrier
  # "jersey-barrier-west,4,2,Concrete jersey barrier, highway divider, weathered gray. Side view. Facing west."
  # "jersey-barrier-north,2,2,Concrete jersey barrier, highway divider, weathered gray. Back view. Facing north."
  # "jersey-barrier-south,2,2,Concrete jersey barrier, highway divider, weathered gray. Front view. facing directly toward the viewer (south)."
  # # Fuel drums
  # "fuel-drums-west,3,3,Stack of military fuel drums, olive drab with hazard markings. Side view. Facing west."
  # "fuel-drums-north,3,3,Stack of military fuel drums, olive drab with hazard markings. Back view. Facing north."
  # "fuel-drums-south,3,3,Stack of military fuel drums, olive drab with hazard markings. Front view. facing directly toward the viewer (south)."
  # # Watchtower
  # "watchtower-west,3,6,Metal military watchtower with searchlight, chain-link enclosed platform. Side view. Facing west."
  # "watchtower-north,3,6,Metal military watchtower with searchlight, chain-link enclosed platform. Back view. Facing north."
  # "watchtower-south,3,6,Metal military watchtower with searchlight, chain-link enclosed platform. Front view. facing directly toward the viewer (south)."
  # # APC
  # "apc-west,5,3,Armored personnel carrier, 8-wheeled, olive drab, boxy hull. Side view. Facing west."
  # "apc-north,3,4,Armored personnel carrier, 8-wheeled, olive drab, boxy hull. Back view. Facing north."
  "apc-south,3,4,Green Armored personnel carrier, 8-wheeled, olive drab, boxy hull. Front view. facing directly toward the viewer (south)."
)

echo "=== Z-Day Batch Image Generation ==="
echo "Total items: ${#ITEMS[@]}"
echo "Starting from index: $START_INDEX"
echo "Output: $OUTPUT_DIR"
echo ""

for i in "${!ITEMS[@]}"; do
  if [ "$i" -lt "$START_INDEX" ]; then
    continue
  fi

  IFS=',' read -r name cols rows description <<< "${ITEMS[$i]}"

  # Skip if already generated
  if [ -f "$OUTPUT_DIR/$name.png" ]; then
    echo "[$i/${#ITEMS[@]}] SKIP (exists): $name"
    continue
  fi

  prompt="${PROMPT_TEMPLATE/OBJECT_PLACEHOLDER/$description}"
  # Append resolution info based on tile dimensions
  pixel_w=$((cols * 16))
  pixel_h=$((rows * 16))
  prompt="$prompt The image should be ${pixel_w}x${pixel_h} pixels (${cols} tiles wide, ${rows} tiles tall at 16px per tile)."

  echo "[$i/${#ITEMS[@]}] Generating: $name (${cols}x${rows} tiles, ${pixel_w}x${pixel_h}px)"
  node "$SCRIPT" "$prompt" "$name"

  # Brief pause between generations to avoid rate limiting
  sleep 3
done

echo ""
echo "=== Batch complete ==="
