## Mobs

### Passive

- Dogs
- Deer (Buck, Fawn, Doe)
- Crow
- Bat
- Rodent (Rat/Mouse)

### Hostile

**Enemies**
- Bear (Brown, White, Cub)
- Walker
- Crawler
- Sprinter
- Bomber - throws grenades
- Stuck (stationary in corner, can't move, only swipes, jump scare)
- Sleeper (sleeps until you walk in notice range)
- Baby Zombie
- Tank - 1.5 size fat/strong one, very slow though
- Swamp Lurker
- Headless/Skeleton
- Lab Scientist (White Lab Coat)
- Construction Worker
- Miner - throws dynamite
- Rags/Blue Cold Region Zombie
- Sunburnt / Raggy Dessert Zombie
- Gray/Pale Zombie, graveyard
- Prison Uniform Zombie
- Soldier Zombie

**Bosses**
- Woods Antler Boss (Forest)
  -> use mounted cross-bow to attack him. deep in woods
  -> shoots up roots
- Junkyard Titan, throws cars/metal/junk
- Mt. Rock Boss, throws rocks
- Sewer Steam Boss, pipes, steam, water jets. (send rats to attack, steam/vents, sludge, green sludge water?)
- Poision Bog Boss, large poison bombs, sludge on ground you get stuck in
- Fire Zombie / Dessert
- Phsyco Skinny/lanky zombie boss (like green goblin with einstien hair)
- Buff tank Brute, pure muscle, just fights (runs into walls like the spike mushroom in core keeper)
- Mine/Cave Boss, get stuck in webs, rocks fall on you
- Boss spawning minions!?
- Boss Spawning mutant plants/venus fly trap (botanical area)
- Final Lab Boss (zapping/electric powers, closes doors, half-human)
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