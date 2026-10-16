TODO: max item stack count!!

# Game Balance — Design Principles

How survival, combat and loot fit together in Z-Day, and the reasoning behind the current numbers.
It deliberately quotes no values and no file paths: read the live data for those, and use this to
understand what each number is *for* before changing it.

---

## The core idea: everything is priced against the player

Every balance number in the game is measured against one reference point — **the player's health
pool and hunger meter**. Weapon damage, enemy health, enemy hits, bleeding, starvation, healing
items, food and loot odds are not independent dials. Change one and the others silently shift
meaning. Before tuning anything, ask: *"what does this cost or give the player, in health or in
minutes?"*

There are five connected loops:

1. **Hunger** — a meter that drains with time, faster with exertion. Food refills it.
2. **Health** — damaged by enemies, bleeding and starvation. Medical items restore it.
3. **Combat** — weapons remove enemy health; enemies remove player health.
4. **Loot** — containers are the supply line for everything above.
5. **Inventory** — a small grid that forces the player to choose what to carry.

---

## 1. Time is the unit of survival

- Hunger drains at a fixed rate per second of play, so **food is measured in minutes, not points**.
  A food item is worth "how many minutes of play it buys back".
- Exertion (sprinting, dashing) is priced as a *multiplier* on the base drain, never a separate
  rate, so the two can't disagree. Walking is always free — travel must never be what starves you.
- Starvation is slow, visible attrition — a nag that sends you looking for a meal, not a death
  sentence.

**Principle:** pick how long a session should last on a full meter, then derive the drain rate and
every food value from that. Never tune a food item in isolation.

---

## 2. The player's health pool is pinned between the threats

Max health is chosen by squeezing it between the game's damage sources:

- **Bleeding** is the defining threat. An untreated bleed does more damage than most fights, and
  only a bandage cures it. The pool is set so a bleed **does not kill from full health** (the
  first bite can come before the first bandage is found) but **does kill a hurt player**. That
  makes bandages mandatory without making the opening minutes a coin flip.
- **The common enemy** should take many hits to kill you — enough that one zombie is never a threat
  and a crowd is.
- **The elite enemy** should take a handful of hits — enough to punish standing still, never a
  one-shot.
- **Starvation from full** should take a couple of minutes — long enough to fight your way to food.

**Principle:** if you change max health, re-check all four. If you add a damage source, place it
against the pool the same way.

---

## 3. Combat runs on damage per second, laddered by rarity

Every weapon's strength is its **damage per second** (damage per hit ÷ seconds between attacks),
not its damage per hit.

- **Rarity sets a DPS band**: Common < Rare < Epic < Legendary, each band clearly above the last.
  Damage per hit has its own strict ordering by rarity (enforced by a test), so DPS is tuned
  mainly through **fire rate**.
- **Bare fists sit below every weapon.** The first pickup must always be an upgrade, or the player
  learns weapons don't matter.
- Within a band, weapons trade on feel (reach, crits, speed, range, ammo), not raw output.
- Guns are additionally rationed by **ammo** — a high-DPS gun is balanced partly by how fast it
  eats a scarce resource.
- Throwables and explosives are priced as a spent supply, outside the DPS ladder.

**Principle:** a weapon's rarity is a promise about its DPS band. A weapon that outperforms the
tier above it breaks the loot ladder, however good it feels.

---

## 4. Enemies are tuned by *time to kill* against the expected weapon

Each map has a **difficulty tier** (safe → moderate → dangerous → hostile → nightmare → hell).
Each tier assumes the player has reached it with a certain weapon rarity.

- **Enemy health is per type, never scaled per area.** A shambler is a shambler everywhere. A tier
  gets harder by changing **which types spawn**, not by inflating numbers. That keeps the
  bestiary readable — the player learns a type once.
- Design targets, against the tier's expected weapon:
  - **Fodder** dies in about two seconds.
  - **Tanks** take a few seconds and hit harder.
  - **Elites** take several seconds and hit hard enough that a fight costs real health.
  - **Bosses** are a long, authored fight, never part of the random spawn roll.
- Enemy hit damage climbs with the tier so the *healing* economy (§6) is tested more as you go deeper.

**Principle:** to make an area harder, change its tier or its spawn mix — don't buff the enemies
that also appear in easy areas.

---

## 5. Spawning: tier picks *what*, caps pick *how many*

- Each tier has a weighted spawn table (which types) and pacing (how fast waves come).
- A **room-wide cap** limits how many are alive at once; a **nearby cap** keeps local pressure
  steady, so a big map never feels empty and a small one never floods.
- **Indoor rooms are lightweight and finite.** They allow fewer enemies per unit of floor space, and
  that cap is also the room's *total* spawn budget for a visit — a room can be cleared rather
  than refilling forever. Outdoor waves are endless by design.
- **Per-map overrides** exist for authored set pieces: a bigger crowd, or a few enemies drawn
  from a harder tier ("a quiet room with two elites"). They're authored in the map generator's
  config alongside the tier, and never inherited by connected rooms.
- **The streamed overworld has no rooms**, so its population follows the player instead: waves top
  up the enemies within an active radius to the cap of the tier the player stands on, each spawn
  rolls the tier and biome of the tile it lands on, and enemies left far behind linger a while
  before they go. An area border changes what the next waves roll, never what is already alive.
- Safe maps spawn nothing. Bosses are placed by hand, never rolled.
- The numbers live in `content/config/enemy-spawning.yaml`; what spawns where is
  `content/data/spawn-tables/` (a tier's mix, plus tables restricted by biome or ground).

**Principle:** progression = harder tiers further from the start. The starting area must be an
early tier, with no boss, because the player starts with nothing.

---

## 6. Healing comes in two stages

- **Early game: bandages.** Common, everywhere, and the only cure for bleeding. Their supply is
  sized to the *bleed rate*: roughly (bites taken per minute × chance a bite bleeds) bandages per
  minute of play.
- **Late game: stronger medicine.** Bigger instant heals and slow regeneration drips, gated by map
  tier so they appear only once enemies hit hard enough to need them. Instant heals mean "patch me
  up now"; drips mean "keep me going" — different decisions, not two sizes of one number.
- Food never heals and medicine never feeds. Keeping the meters separate makes each item a choice.

**Principle:** size the healing supply against the expected damage intake of that tier, not
against the player's max health.

---

## 7. Loot is the supply line; zombies are not

- **Containers supply everything.** Every item must come from at least one container type actually
  placed on a map (a table on an unplaced container doesn't count).
- **Zombies are for XP, not loot.** Ordinary enemies rarely drop anything, and only pocket
  oddities, never gear. Bosses always drop a small reward. Animals drop what's realistic (meat).
- Container tables are **thematic**: a container drops what that container would hold (pantry
  barrels → food, toolboxes → tools, military crates → arms, lockboxes → valuables).
- **Drop chance follows rarity**: common items are likely, legendary ones are expected roughly once
  a playthrough. Estimate how often an item turns up as `chance × number of times that container
  is placed in the world`.
- **Gating tools come early.** Anything that opens containers (the crowbar) must be findable in
  the containers you can open without it — otherwise the game soft-locks.
- Loot can be **tier-gated**: an entry can require a minimum map difficulty. This is how stronger
  medicine (and anything else "late") arrives later even though one container type serves every
  area.
- Progression items (keys, unlocks) may sit in random loot; a second copy takes another slot.

**Principle:** reason about loot as *expected value per region* (average yield of each container ×
how many are placed), not per container.

---

## 8. Inventory slots are the scarcity lever

The early game has very few slots, so **stack size is the slot cost of an item**:

- Size each stack to hold roughly **one slot's worth of value**, not "as much as fits".
- **Survival items stack small** — a slot of food is a meaningful chunk of time; a big medical
  item fills a slot on its own.
- **Ammo stacks by fights, not rounds** — a few magazines for that gun's fire rate.
- **Materials stack low on purpose**, so early on the player drops scrap to keep food, bandages and
  weapons. Backpacks relieve the pressure later.
- Every container roll must fit in one stack.

**Principle:** if players hoard something trivially, its stack is too big; if they never carry
it, it's too small or too weak for its slot.

### Backpack progression

The base inventory is just big enough for early play without constant triage. Backpacks are the
progression on top of it: each tier is a clear step up and is gated by `minDifficulty`, so a
late-game pack can't drop on the first safe map.

- **Early (all tiers):** a small pack from common containers, so the first upgrade comes quickly.
- **Mid (moderate+):** a mid-size pack from rarer containers.
- **Late (hostile+):** a huge pack. Extra space is mostly for collectables and materials, not
  weapons.

**Principle:** a backpack should feel like a milestone. If a big one drops before its tier, the
inventory pressure disappears too early.

---

## 9. Enforcing the floors with tests

Tuning is for humans; **playability floors** are for tests. The tests hold *relationships and
minimums*, never exact values, so rebalancing stays free:

- every item has a reachable source;
- every roll fits a stack, and every chest table fits its grid;
- every **early-tier region** (an overworld and the rooms behind it) stocks, in expectation, enough
  food, healing and bandages for a stretch of careful play — so a new player can always get
  through the first few rooms;
- **late tiers** offer the stronger medicine on average (hard areas may be hungry by design);
- every enemy fits its role's time-to-kill and hits-to-kill bands on every tier it spawns on, and
  every boss on its area's tier (`src/__tests__/enemyBalance.test.ts`);
- ordinary enemies' drop chance stays low;
- rarity tiers stay ordered.

The floors key off **difficulty tier, not map identity**, so they survive regenerating the world.
They use expected values — one unlucky seed can dip below; the floor is the design intent.

---

## 10. Region floors: the world is finite, so every area stocks its tier

Nothing refills. A container is rolled once and is gone, so the supply line is measured **per
area, in expectation**, against what a player who reaches that area needs to live off it until the
next one: minutes of food, instant healing, bandages, strong medicine, ammo, the gating tool
(a crowbar, from containers that open without one) and a weapon of the tier's rarity.

- The floors are **keyed on the area's difficulty tier** and live in the balance data, next to the
  tier → weapon-rarity ladder. They are *minimums*: what an area's own rules place stays, so areas
  vary and a rich one stays rich.
- The **map generator meets the floor when it writes the map**: after the area's rules have placed
  their containers it measures the expected stock and tops the area up, one container at a time
  from the area's own container types (plus a few staples), until every metric clears. A metric it
  cannot serve fails the build, never silently ships a starving area.
- Food, bandages and the crowbar count only containers that **open bare-handed**, because the
  first bite comes before the first crowbar. Healing, ammo and weapons may sit behind a pry.
- Harder tiers ask for more healing and more ammo, and their containers offer more: loot rows gated
  by `minDifficulty` add the stronger medicine, the better arms and the tier's ammo as the player
  goes deeper, so one container type can serve every area and still climb with it.
- Difficulty is **assigned by distance from the start along the exits, shifted by theme** (a farm
  stays gentle, a barracks hardens), so progression radiates outward without being a straight line.
  The start and its neighbours are early tiers; a hard area reached early is meant to be left and
  come back to.

**Principle:** reason about survival as *expected stock per area at its tier*. If a floor moves,
the generator restocks the world; the tests then prove the written maps still clear it.

## Tuning checklist

When changing any number, walk the chain:

1. **Max health** → does a bleed still spare a full player? Elite still takes several hits?
2. **Weapon** → still inside its rarity's DPS band? Fists still weakest?
3. **Enemy** → time to kill against its tier's expected weapon? Damage vs. that tier's healing supply?
4. **Food / healing item** → minutes or health per *slot* still sensible?
5. **Container table** → expected yield per area still clears its tier's floor (§10)? Every item still reachable? Chest tables still fit the grid on the hardest tier?
6. **Map tier / spawn override** → does the start stay early-tier and boss-free, its neighbours early? Regenerate the maps: the generator restocks each area for its new tier.
7. Run the tests — they report exactly which floor broke and by how much.
