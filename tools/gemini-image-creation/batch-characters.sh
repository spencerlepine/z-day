#!/usr/bin/env bash
# Generates concept art for every zombie in WORLD.md, one image at a time.
set -u

RUNS_PER_CHARACTER=3
cd "$(dirname "$0")" || exit 1

# "Name|Description"
CHARACTERS=(
  "Walker Zombie|A shambling, slack-jawed corpse in tattered street clothes, dragging its feet with arms hanging low."
  "Crawler Zombie|A legless torso zombie propped up on its torn arms, short ragged entrails hanging from its waist."
  "Sprinter Zombie|A gaunt, wiry zombie caught mid-lunge with a wide snarling mouth, all tendon and hunger."
  "Bomber Zombie|A bloated zombie with grenades strapped across its chest and one clutched in a rotting fist, ready to throw."
  "Stuck Zombie|A zombie with one leg caught in a snapped bear trap clamped on its ankle, leaning forward and swiping blindly with one arm."
  "Sleeper Zombie|A zombie sitting hunched and slumped forward, head drooped, eyes closed in a deep motionless slumber, waiting to be disturbed."
  "Baby Zombie|A tiny toddler-sized zombie in a soiled onesie with pale skin and big hollow eyes, toddling forward unsteadily."
  "Tank Zombie|A hulking, grossly obese zombie one and a half times normal size, straining against stretched, filthy clothing, slow but immensely strong."
  "Swamp Lurker Zombie|A mud-caked zombie draped in dripping moss and tangled reeds, with algae-green skin and glowing eyes."
  "Headless Skeleton Zombie|A mostly skeletal zombie with bare ribs and no head, clinging scraps of flesh and rags over the bones."
  "Lab Scientist Zombie|A zombie in a blood-stained white lab coat with a cracked ID badge, shattered glasses, and chemical burns on its skin."
  "Construction Worker Zombie|A zombie in a dented yellow hard hat and torn hi-vis vest, tool belt still on, gripping a bent wrench."
  "Miner Zombie|A soot-streaked zombie with a cracked helmet and dead headlamp, bundles of dynamite sticks in its belt and one in hand."
  "Frozen Rags Zombie|A frost-covered blue-skinned zombie wrapped in layers of ragged winter clothing, with ice crusted on its beard and brow."
  "Sunburnt Desert Zombie|A leathery, sun-scorched zombie in sand-bleached rags and a tattered head wrap, skin cracked and peeling."
  "Graveyard Pale Zombie|A ghostly gray-skinned zombie in a dirt-stained funeral suit with clouded eyes and soil caked under its fingernails."
  "Prisoner Zombie|A zombie in a faded striped prison uniform with a broken shackle on one wrist and a numbered tag on its chest."
  "Soldier Zombie|A zombie in torn camouflage fatigues and a dented combat helmet, dog tags swinging, an empty holster at its hip."
  "Woods Antler Boss|A towering zombie fused with a giant stag skull and antlers, gnarled roots and branches growing from its back and limbs, the corrupted guardian of the deep forest."
  "Junkyard Titan Zombie boss|A colossal zombie built up with scrap metal, car doors, and rusted chains welded into its body, hefting a crushed car door to hurl."
  "Mountain Rock Boss|A massive zombie with boulders and jagged stone plating embedded in its skin, clutching a huge rock overhead."
  "Sewer Steam Boss|A bloated zombie with rusted pipes and valves grafted into its body, venting puffs of steam, dripping with green sludge."
  "Poison Bog Boss|A swollen, sickly-green zombie covered in pustules and toxic bubbles, cradling a large glowing poison bomb."
  "Fire Desert Boss|A charred zombie wreathed in flames with cracked, glowing lava-like skin, scorched rags smoldering as embers fall off."
  "Psycho Lanky Boss|A freakishly tall, skeletal zombie with wild Einstein-style white hair, a manic green-tinted grin, and long spidery fingers, like a demented goblin."
  "Brute Boss|An enormous slab of pure muscle zombie with tiny head, bulging veins, and fists like wrecking balls, built for charging headfirst into walls."
  "Cave Spider Boss|A zombie wrapped in thick webbing with extra spidery limbs sprouting from its back and small cocooned victims dangling from its body."
  "Hive Minion Spawner Boss|A grotesque zombie queen whose body bursts with smaller zombies crawling out of cavities and wounds, a living spawning nest."
  "Botanical Plant Boss|A zombie overtaken by mutant plants, venus flytrap jaws for a head, thorny vines and bulbous pods sprouting from its body."
  "Final Lab Boss|A half-human, half-machine zombie with exposed brain and crackling electric arcs from wires and electrodes fused into its body, in a shredded lab coat."
)

PROMPT_PREFIX="A single small 2D pixel art game sprite, centered on a flat solid neon green (#00FF00) background for easy extraction. The image must feature exactly ONE character and nothing else:"
PROMPT_SUFFIX="Art & Visual Style Guidelines: * Sprite Size: The character is a small in-game sprite drawn on a 48x48 pixel grid (between 32x32 and 64x64), then upscaled with nearest-neighbor so every art pixel is a large, chunky, clearly visible square block. Keep detail low and readable at that tiny size: simple shapes, bold silhouette, no fine texture, no tiny wrinkles or folds. * Framing: Full body visible, small in the frame, occupying roughly the middle third of the canvas with wide empty green margins on all sides. * Outline: A crisp 1-pixel solid dark outline around the entire character silhouette. * Perspective: 3/4 front-facing top-down view, as used for characters in classic top-down action RPGs. * Theme: Gritty, retro 1990s survival horror and urban decay. * Color Palette: A limited palette of about 12-16 colors (muted earth tones, rust, olive drab, faded fabrics, worn blacks). Flat cel-shading with 2-3 tones per material, no gradients, no anti-aliasing, no dithering noise. * Isolation: Show ONLY the character and items it is holding or wearing. Absolutely NO ground, floor, tiles, terrain, drop shadow, cast shadow, blood pools, puddles, smears, trails, debris, furniture, props, scenery, particles, or background elements of any kind. The green background must be completely flat and empty. * Exclusions: Generate exactly ONE character in ONE static pose. Do NOT generate collages, sprite sheets, animation frames, multiple variations, movement grids, text, or labels."

for entry in "${CHARACTERS[@]}"; do
  name="${entry%%|*}"
  description="${entry#*|}"
  prompt="$PROMPT_PREFIX '$name' - $description $PROMPT_SUFFIX"

  for run in $(seq 1 "$RUNS_PER_CHARACTER"); do
    echo "[$name] run $run/$RUNS_PER_CHARACTER"
    node gemini-image.mjs "$prompt" "$RANDOM" || echo "FAILED: $name run $run" >&2
  done
done
