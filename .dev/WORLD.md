## Mobs

### Passive

- Dogs
- Deer (Buck, Fawn, Doe)
- Crow
- Bat
- Rodent (Rat/Mouse)

### Hostile

Need to port these to EnemyType list

**Enemies**
- [x] Bear (Brown, White)
  - grizzly-bear
  - spirit-bear
  - Attack: swipe, bite
- [ ] Headless Zombie - headless-zombie
  - runs around aimlessly, drops very little xp, very random jitters and AI, like headless chicken, can have fake AI that runs near the player but stops too, faking them out
  - Attack: none
- [x] Walker - walker-zombie
  - default zombie, medium build, medium speed, default strength
  - Attack: swipe, bite
- [x] Hunchback - hunchback-zombie
  - slowish, but strong
  - Attack: swipe, bite
- [x] Crawler - crawler-zombie
  - Slow, has no legs, crawls on ground, pauses for breath
  - Attack: swipe, bite
- [x] Sprinter - sprinter-zombie
  -> Carries knife!?
  -> Just one bite then runs? High chance of bite
  - Attack: none
- [x] Soldier - soldier-zombie (throws grenades)
  -> Replace current art, keep existing enemy
- [ ] Kamakazee - kamakazee-zombie (s vest's itself, runs up to you and explodes like creeper)
  -> New mechanic
  -> Attack: run up to player and blow up
- [x] Lazy Harry - lazy-zombie (stationary in corner, can't move, only swipes, jump scare)
  -> Just like the crawler, but it has speed: 0
- [ ] Sleeper - sleeper-zombie (sleeps until you walk in notice range)
  ->  New mechanic
- [ ] Baby Zombie - youngin-zombie
  -> Just like the SPRINTER
- [x] Tank - tank-zombie (1.5 size fat/strong one, very slow though)
  -> Brand new enemy!!
- [x] Swamp Lurker - swamp-lurker-zombie
  -> Just need to rename SWAMP_ZOMBIE to SWAMP_LURKER_ZOMBIE
- [ ] Mud Lurker - mud-lurker-zombie
  -> Just like SWAMP_LURKER
  -> New enemy, fork the swamp lurker, but throws mud balls
- [x] Headless/Skeletonk - skele-zombie
  -> Brand new enemy!!
- [x] Lab Scientist - lab-zombie (White Lab Coat)
  -> Replace existing art
- [x] Construction Worker - construction-zombie
  -> Brand new enemy!!
- [ ] Miner - miner-zombie (throws dynamite)
  -> Brand new enemy!!, similar logic to bomber, it just throws dynamite instead
  -> Just like SOLDIER_
- [x] Rags/Blue Cold Region Zombie - tundra-zombie
  -> Brand new enemy!!
- [x] Sunburnt / Raggy Dessert Zombie - sundried-zombie
  -> Brand new enemy!!
- [x] Gray/Pale Zombie, graveyard - graveyard-zombie
  -> Brand new enemy!!
- [x] Prison Uniform Zombie - prison-zombie
  -> Brand new enemy!!

**Bosses**
- FOREST_DRUID_BOSS - Woods Antler Boss (Forest) Druid
  -> use mounted cross-bow to attack him. deep in woods
  -> shoots up roots
- JUNYARK_TITAN - Junkyard Titan, throws cars/metal/junk
- MT_ROCKY_BOSS- Mt. Rock Boss, throws rocks
- SEWER_SLUDGE_BOSS - Sewer Steam Boss, pipes, steam, water jets. (send rats to attack, steam/vents, sludge, green sludge water?)
- SWAMP_BOSS - Poision Bog Boss, large poison bombs, sludge on ground you get stuck in
- [x] Fire Zombie / Dessert
- TRICKSTER_BOSS - Phsyco Skinny/lanky zombie boss (like green goblin with einstien hair)
- BUFF_TANK_BOSS - Buff tank, pure muscle, just fights (runs into walls like the spike mushroom in core keeper), rocky armor?
- MINER_CAVE_BOSS - Mine/Cave Boss, get stuck in webs, rocks fall on you
- MUTANT_PLANT_BOSS - Boss Spawning mutant plants/venus fly trap (botanical area)
- MAD_SCIENTIST - Final Lab Boss (zapping/electric powers, closes doors, half-human)
- Idea: Boss spawning minions!?


## World Border Ideas

- Large river
- Mountain side
- Dense Forest, can't walk through it
- Desert area, too difficult and barren to venture through
- Ocean (where the port is)
- More?

## Biome: Wetlands / Water

```mermaid
graph TD
    Swamp((Swamp))
    Mangrove((Mangrove))
    Lake((Lake))

    subgraph Ocean[" Ocean "]
        direction TB
        pad1[ ]
        Island((Island w/ Tree))
        pad2[ ]
        pad1 ~~~ Island ~~~ pad2
    end

    Swamp -.- Mangrove
    Swamp -.- Lake
    Mangrove -.- Ocean
    Swamp -.- Ocean
    Mangrove -.- Lake

    classDef medium font-size:20px;
    classDef hidden fill:none,stroke:none,color:transparent;
    class Bog,Mangrove,Lake medium;
    class pad1,pad2 hidden;
    style Ocean rx:200,ry:200,font-size:28px;
```

- Bog/Swamp/Marsh
- Mangrove
- Lake
  - River connecting mountain and river?
- Ocean (world border)
  - Island in middle of ocean w/ tree

### Areas

Shipping Port / Harbor / Shipyard
Shipping Container Yard
Botanical Garden / Mutant Plant Lab
Large bridge/road (not crossable, blown in half, island is cut off!)

## Biome: Mountain / Cold

```mermaid
graph TD
    Stone((Stone))
    Snow((Rocky/Snow))
    Tundra((Tundra))
    Pass((Mountain Pass))
    Mountain((Mountain))

    Stone --- Snow
    Stone --- Tundra
    Stone --- Pass
    Tundra --- Snow
    Tundra --- Pass
    Tundra --- Mountain
    Snow --- Mountain
    Pass --- Mountain

    classDef medium font-size:20px;
    class Stone,Snow,Tundra,Pass,Mountain medium;
```

- Stone
- Deep Mountain (super steep, inaccessible to player!)
- Rocky Mountain w/ Snow
- Mountain Forest (Tundra)
- Mountain Pass (all grass, ground level, surrounded by trees/cliffs)
  -> connected to plains/back of military base?

### Areas

- Glacier/ice cave system (at the top of the mountain)
- Rock cave system (random entrances throughout the mountain)
- Military base / Bunkers entrances
  - EXTENSIVE bunker network system, huge underground facilities (tall walls, grated metal walk-ways, large drops, like half-life?)
- Military Barracks / Downtown base area
- Military Airfield (connects to civilian airport, gated of area)
- Military motorpool
- Radar Domes / Huge Sattelite Dishes
- Underground Lap entrance somewhere in bunker
  - Brain hub final spot (where the doors close during boss fight)

## Biome: Dry / Hot

```mermaid
graph TD
    Badlands((Badlands))
    Savanna((Savanna))
    Desert((Desert))
    Ashland((Ashland))
    Scrubland((Scrubland))
    Basalt((Basalt))
    Volcano((Volcano))

    Badlands --- Savanna
    Badlands --- Desert
    Savanna --- Desert
    Savanna --- Ashland
    Savanna --- Scrubland
    Desert --- Scrubland
    Ashland --- Scrubland
    Scrubland --- Basalt
    Scrubland --- Volcano
    Basalt --- Volcano

    classDef medium font-size:20px;
    class Badlands,Savanna,Desert,Ashland,Scrubland,Basalt,Volcano medium;
```

- Badlands/Mesa/Clay/Cliff-Canyon
- Savana (some trees)
- Dessert/Sand/Sandstone
- Srubland / Chaparral (some faded grass, some dead bushes)
- Basalt/Rocky
- Volcano/Lava/Obsidian
- Ashland (Grey/Dust/Stalagmite)

### Areas

- Mines/Quarry + Mineshaft network
- Western Town / Western Wastelands  (google "Wasteland biome" for many images)
  -> sandy/clay/dust/orange/gray
  -> western buildings, very old ghost town
- Oil field / Oil Refinery

## Forest

```mermaid
graph TD
    Pine((Pine Barrens))
    Taiga((Taiga))
    Meadow((Meadow))
    Plains((Plains))
    Forest((Forest))
    Autumn((Autumn))
    Dense((Dense Forest))
    Dead((Dead Forest))

    Pine --- Taiga
    Pine --- Dense
    Taiga --- Meadow
    Taiga --- Forest
    Taiga --- Dense
    Meadow --- Plains
    Meadow --- Forest
    Meadow --- Autumn
    Plains --- Autumn
    Forest --- Autumn
    Forest --- Dense
    Forest --- Dead
    Autumn --- Dead
    Dense --- Dead

    classDef medium font-size:20px;
    class Pine,Taiga,Meadow,Plains,Forest,Autumn,Dense,Dead medium;
```

- Grassland / Meadow
- Grass Plains (Very flat, less props)
- Autumn wood
- Regular Forest
- Dense Forest
- Tiaga Forest
- Pines Barrens
- Dead forest (burnt/dry/dust/gray)

### Areas

- Log Cabin / Player Mini-Bunker (world spawn!)
- Secret mini mineshaft
- Indiana Jones Temple (deep in forest somewhere, easter egg)
- Grayard + Haunted House (aka Gothic Church), in dead forest
- Radio Tower / broadcast station
- Farm / Barn / Hedge Maze
- Prison (dirt road leading too it, large fence completely surrounding, need wire cutter to get in!)
- Stones Ruin area (mysterious)
- Abandoned Nuclear Power Plant
- Train Yard / Station + Railroads (not really connected to anywhere, just a rail travelling through the map)
- Constructions Zone (new unfinished building, lot's of equipment)

## Biome: Urban

```mermaid
graph TD

```

- Generic urban ground, large patches of dirt/gravel/grass, buildings and roads working around this

### Areas

- Highway road
- Highway Graveyard (jammed cars)
- Junkyard/Scrapyard
- Asylum
- Hospital
- Gotham City Town area, leads to sewers
- Large sewer network underground (leads to city pluming steampunk area! with pipes)
- Residential / Suburbs
- Residential Downtown (Main St.), shops, grocery, restaraunt, gas st
- Airport air strip + airport terminal (connects to military base)
- Industrial Wasteland
  -> Factory / Smokestack portion
  -> Warehouses / Garages / Semi-Trucks
- Large downtown ruins area, abandon city / collapsed skyscraper (warn torn, blast zones)