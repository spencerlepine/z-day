## Notes

- Crow NPC
- Rocket Launcher
- Flame thrower
- Burn effect (after stepping in molotov) - add these to the top-right of health bar, it affects health
- Tear gas (poison effect) - add these to the top-right of health bar, it affects health
- Backpack icon in slot bar UI? with "A" key icon
- Cabinet/Chest system (open and drag/drop items into inventory), instead of dropping loot items on the ground
- Icons for buttons in LoadUI
- VFX (combat, movement, dash, smashes, breaking items)

Bosses: (some bosses have weaknesses, depending on environment, kinda like Pokemon)

- Swamp based boss (slime, roots)
- Water based boss (Steam, sprays water jet)
- Zombie Scientist boss (Zapping, Electic, closes doors) - In hospital, half human
- Junk Yard box (throws metal/junk)
- Steampunk sewer boss (send rats to attack, steam/vents, sludge, green sludge water)

DASHING - if the player ROLLS quickly past a one wall gap, the zombie won't detect them - cone based view.

Power-ups:

- Strength: amplified attack
- Bullet mania: double bullets? triple-shot?
- Healing: auto-heal for short period
- Resistance: take less damage

Enemy buffs: (Resistance against these damages!! But player can figure out there weakness too)

- Poision
- Water
- Electricity
- Fire
- ...

Progression??

- Radar
- New armor for areas
- Dog
- New combat systems
- Traps / Farms

Effects (sludge bubbling up, mud volcano?)
Reference Idea: like in the movie 21 days where the little monkey is sitting in the chair and watching all of these TVs, I could have a cut scene where there’s a zombie strapped out to the chair, watching all of these TVs being trained.
Reference: 2-page DNA research paper!
Say hello to my little friend” (cut scene, achievement, or first time picking up a weapon)

sony walkman item
repair items like a radio station, like crafting.
Option to Mobile buttons in settings
Toilet Place??
Consuming in inventory shouldn’t left-shift the items, it’s hard to see the stack depleting
Legendary should be higher than epic
Stationary 50cal
Need to show gear item name in armor UI, maybe render
Show backpack size in loot item drop tooltip
Add aim assist to gas can/propane tank if we are not in combat

Remove crow bar popup every time, just add pop if crowbar isn’t in the inventory at all
Auto equipping crowbar is happening in combat
Equipping in inventory UI is hard to see, need audio feedback, player didn’t realize it was in slot bar
Inventory sorting: Rarity, Alphabetically, Quantity, Type (weapon, food, keys)

## Game theme:

Apocalypse survival game
Military base, forest, underground
Gothic
Rainy
Dark/gray theme
Upgrade gear, move through the map. Move towards center of military base, find scientist zombies, and huge oozing tentacles like stranger things growing, then we find the center pit where zombies come out.
Boss fights
Use stationary weapons like tanks and machine guns in military base to fight bosses
Find keys to unlock doors, new map areas
Build farms to collect loot and xp?
60s music? Play music on a record player??

Place gas can for bigger explosion??
Wake up in bunker/cabin in woods?

## Ideas

- Variation door keys (new sprites, digital key card looking..)
- Better walls, see this prompt: /Users/spenlep/workplace/z-day/tmp/ROUNDED-WALL-EDGES.md (needs a tilesheet though..)
- Belgian Malinois dog sprite
- Swamp zombie, doesn't move, just popups up and throw posion balls (or brains)
- Comic book style images (tutorial, cut scenes)
  - Popup when pickup up a legendary weapon?? Slides in from the right, pow bang style
- UI page for Achievements/Stats
- UI page for monster pokédex ?
- Power up antidotes items? Adds timed effects like strength boost for x seconds
- Death animation for enemies, instead of disappearing
- Smoke/Smouldering fire object (static world object with animation!) - zombies avoid them?
- White outline sprite for each image? In addition to the current sprite

## Production Checklist

- [ ] Convert all .wav files to .ogg/.mp3, typically cuts them 8–10× (already >182 MB of the build)
- [ ] Properly lazy-load everything? Mark essential assets? Sounds are fetching at runtime!

## Tile Ideas

- Grass
- Dirt
- Gravel
- Water
- Sand (?)
- Tree
- Bush
- Rock
- Dead log
- Building wall
- Building roof
- Small wall
- Stair N/S
- Stair E/W
- Door N/S
- Car
- Shipping Container
- Chest
- Lamp post
- Wall ladder
- Ladder hole

## Loot issue

Loot Issue:
One of the problems that I have unsolved in my game right now is how we manage the supply of items. We need to find the right balance between giving the player and abundance of items and having scarcity so that the player has to strategize and not waste their resources. I’ll need to fine-tune in this game design and do play testing of course for the difficulty. But the open ending part is how we should distribute items in the world currently I have. And loop boxes that the player can open, but these are one time items and you can never open it a second time. This means that the player will have to be very careful and they’ll never really revisit an old part of the map. Once they’ve extracted all the loot and moved on, they’re probably never gonna come back. I had an idea of adding some revisiting gameplay where we might want to return into the hospital and stock up on something like bandages or stock up on ammo before going back into a boss. this will need some good design brainstorming to make sure that it’s fun and playable and it has just the right amount of strategizing.

## Brain Dump

Z-day

Progression??

3 reference screenshot for UI pages

Effects (sludge bubbling up)

Rock Music for Boss fights

Reference Idea: like in the movie 21 days where the little monkey is sitting in the chair and watching all of these TVs, I could have a cut scene where there’s a zombie strapped out to the chair, watching all of these TVs being trained.

Reference: 2-page DNA research paper!

Say hello to my little friend” (cut scene, achievement, or first time picking up a weapon)

Loot Issue:

One of the problems that I have unsolved in my game right now is how we manage the supply of items. We need to find the right balance between giving the player and abundance of items and having scarcity so that the player has to strategize and not waste their resources. I’ll need to fine-tune in this game design and do play testing of course for the difficulty. But the open ending part is how we should distribute items in the world currently I have. And loop boxes that the player can open, but these are one time items and you can never open it a second time. This means that the player will have to be very careful and they’ll never really revisit an old part of the map. Once they’ve extracted all the loot and moved on, they’re probably never gonna come back. I had an idea of adding some revisiting gameplay where we might want to return into the hospital and stock up on something like bandages or stock up on ammo before going back into a boss. this will need some good design brainstorming to make sure that it’s fun and playable and it has just the right amount of strategizing.

## Game Plot Idea

Scientist is learning how to control and train a zombie army! He has become addicted to training them and studying them, making them his pets. He invented a serum/antidote while he was ill turning into a zombie - and it worked and stopped the virus. He was going to be sick for 2-weeks as the virus spread and convertted him, but 1 week in he invented his antidote and took it, and it only had time to reach half of his body. - This scientist was a part of the underground secret government lab experiments. He worked closely on the team, but he wasn't in the room when it went viral. He knew just enough about it to create the antidote.
This was a Cold War project late 80s, and it went wrong. The secret base was like the area 51 of medical research. The experiment went wrong and the virus escaped. The military tried to fight it off, but it had spread too fast. The zombies quickly ventured out into the town. This subways into the player, introduction – with a nearby suburb, filled with veterans some hidden bunkers. With just enough time to react, few survived suffering through Long night, but with he had a bite to eat. Zoom into the player bunker. The player wakes up Mark's Day 20 on the calendar, looks over at the last can of beans, half full sitting on their desk this time to go explore where he had run out of food. The player wakes up in the little sleeping bag in the bunker. He looks around his little bunker cabin and picks up a few tools he might need (a crowbar, and body armor). He walks out into a small patch in the woods where the hatch opens from his bunker. A small zombie runs at him and he throws a few punches. He's taking damage. He needs to get more supplies he can go to his car that was parked just down the road. He walks to a metal box next to the car and clicks to open it. He finds a bandage, tuna, potato, potato gun, and a can of nuts. he consumes them. (taught three mechanics by now - hit, open, consume). then equip mechanic, make them open inventory and equip potato gun, then walks to a sign (<something> lane > 4mi to town) - sign mechanic, - THEN cutscene, walking through the woods portion, get's to suburbs, then goes to downtown, then can kinda branch off (to the sewers, to the hospitol, to the industrial section w/ warehouses, to the swamp more woods, to the military base outdoors, to the military bunkers). Fighting harder boss is getting more difficult mobs, getting better gear, getting new classes of weapons, getting more backpack storage, getting more items that give buffs, learning new combat mechanics (exploding gas cans and changing them, barb wire traps), getting dog pets that fight for you, new boss attack types (variety, more creative, better AI [closing doors and traps/shifting platforms]), exploring new sections and learning more lore (still trying to look for other people - getting clues that someone was here, symbols on wall in blood [from the scientist]),
ideas: night vision mode, underground parts with no light, can't enter that part of the game until we unlock night vis.
Eventually, we've explored everything on the map, defeated all bosess, geared up. Then we've ended up near the military base because there's more clues leading here - it makes sense and there might be the underground colony there - a fortified building is the perfect place where survivors could gather. We're gonna go explore it and raid the loot honey pots. Then we're gonna hit the jackpot and find a bunch of research papers and start uncovering the story. We're getting closer to the center of the base, but we're starting to lose hope that there's people here – it seems eerily empty of life and use useful things left behind that gatherers would've stolen by now. Maybe it's just dangerous. He should keep exploring though. He's deep in the underground experiment lab now. He's running into a new set of posters and documents, though it's designs of the zombies. This time it's not just the zombie in the lab grown organisms now - it's monster, zombies and mutants like spider zombie. In the paper saying zombies don't like potatoes, or dogs. Something seems really off here as if somebody evil has created these monster zombies after the apocalypse first. That means someone still here, but it doesn't look like a friend. Then at a certain point in the bunker, we reached the brain hub of it. That's where we find the mad scientist half zombie boss. We have a cut scene and dialogue, and then the bossy fight begins. We ask if there's anyone else alive and he says no. Everyone is truly died off. But we realize that the lab grown zombies are reversed genetically, and they will turn into humans when they die. This means that we could save the Earth and his entire army could turn back to real humans if the brain dies. That brain hub is spreading out its spurs into the world over this town in the woods where the army is being built. If these little frays die off, then the zombies are gonna die off. [NEED TO BRAINSTORM: how does he keep the brain alive? does it pump it with the green sludge - it's radio ACTIVE, we need Chem suit to enter that section, he's fueling the brains rotten like with radiouactive sludge]. Zombie and Human cannot co-exists, one needs to triumph. The boss fight comments. Zombie has killed every human (dissident) he found so far, he'll just kill <main-player> human too likes its another day in the park. Human is motivated to kill him to stay alive and also because it's his only chance to revive the human race and prevent extictntion. ZombieDoctor is very smart and has many traps, but human is also an ex special forces soldier and can dodge everything. Maybe it's an epic fight because we have mounted machine gun guns and some of his defense equipment. It's like his layer with all the random booby traps in the maze of doors and all of his research scattered everywhere. And his messy lab of growing tubes are. It's a hard boss by running through the maze and trying to keep track of where he is and get hits in. Then they fight and the player wins – and then it's a cut scene where all those zombies die off and then turn into new humans. He saves the world.

So the original secret lab experiment was in petri dishes, and they gave it to a rat. They are manufacturing this virus, but it escapes. Some say that a Russian KGB spy was planted in the American lab and ordered to release the rat. It's spread quickly for the military base and they tried to fight back. It was too late and it had spread to the town and soon the entire world. It was the full strength virus in. It spread quickly through the healthy humans. Now zombie doctor was one of the few six founding members of that research team. He quickly became researching a scrappy antidote, and he saved himself. Just in time. Nobody else trusted him, and they had already converted. He managed to survive and he experimented living that world. He was immune to the zombies. They didn't look at him or interact. They acted pretty dumb. After surviving, he started studying the virus. He eventually recreated part of the virus half strength, and he was able to grow an organism baby thing that turned into his real zombie. Since it didn't come with a brain and the half strength strain, it needed some life (mana), it had to stay connected to brain. The zombie doctor had kept his entire brain. His antidote stopped it before taking over, and he had full brain capacity. He was smart enough to interact with the world, but converted enough where the zombies didn't detect him. So far he had grown a dumb organism and he also had full brain. This inspired him to research how he could grow a brain – that could plug into those dumb zombies. He realize the only way was to sacrifice half of his own brain. He was like the zombie Frankenstein. He used his brain and he grew a larger one which expanded his brain. It needed to feed off of something powerful to have enough energy. Since the zombies are evil, and it can be off of dark energy – he needed something stronger and that's when he found radioactive material and he built a simple underground system to keep it producing. This would provide enough energy to keep the brain alive, and he kept expanding it. The brain lives in a pool aquarium of the green sludge. That is how the organism keeps growing, and it also absorbs the sludge like osmosis. At this point, the doctor only had half a brain. But he got addicted and he kept on creating more of these babies zombies. They ran the machine that kept the brain radioactive sludge stocked up. He was addicted that he could build in employee zombies. It was harmless because they were dumb brains they didn't have souls. [if the zombie starve and run out of brain energy, they convert back to a human. if the zombie is murdered manuallly by the player, it dies on the spot - this explains the END GAME where he cuts off the brain, which starves them all at once. ]. Main player says you're crazy innocent humans will get killed if they get converted by accident and run out of brain energy (mana) - how do you know you can fund this machine fuel forever and you won't overpopulate? Zombie doctor replies, ha ha ha I'm so smart. I will make this machine bigger and bigger and bigger it will never fail. Menacing laugh.

It's like Yin and Yang. One must triump - part of the game theme, be the BIGGER person, be the good that triumps.

- Zombie: Evil, feeds of rotton/radioactive/nasty things, dumb, lifeless
- Human: Good, feeds of positive things/alive/fresh, smart, life

ZombieDoctor machine:

- PowerPlants: worker zombies keep the radioactive plant producing sludge
- Boss Lair: Pool of radioactive material, pumped in with pipes from power plants
- BigBrain floating in the pool, with arms reaching out of the pool like an octopus
- Arms reach and vine out into world, zombie's can run up and take bites out of it, it's pink material brain meat, they eat the brain to recharge. They can bite anywhere, the more it spreads the stronger the zombie army is
  - Zombies roam around town, gaurd supplies, run around woods. They can come back to vines and bite out and eat. That explains why there aren't zombies in the wood and they are MORE zombies the more pink meat vines you see.
- Zombies are born, and more zombies can work at the plant!
  - Full circle, we're back at the plant

The more types of zombies he can create and train, the stronger his army can become and he can rebiuld the planet bigger than anyone ever previously acheived. He's going to rebiuld the entire world bigger and better (super industrtial powerhouse). His research continues and he invents new mob types, training them to do more attacks, giving them power to connect with dead things (dead rats, the sludge air-bending, roots of dead trees!). He expands his empire a diagrams out the base expanding! He will be unstoppable. I was the first human that survived this far, nobody was able to combat him and discover his plot.

That's basically the whole plot and the world ecosystem. It gives an ultimate boss to defeat. It gives a reason for all the types of mobs and why they exist. It gives a reason for the dead-things powers they possess, why they gaurd loot. It gives a perfect exucse for the military gear base to be there since it's a government project, and give more threat from the boss because he could teach the zombies to shoot if he continues his research (they are currently too dumb to shoot).
Then the main character, a special forces solider that suvrived in his bunker, than was really good at fighting, and knows how to use the weapons. He doesn't really need back-story, he's just the hero.

## Game 2 Idea

GAME 2 Idea:

There’s one plot loop pole where the original KGB spy escaped the base right away and he finds a bunker too. This means that he’s out there wandering and he survived the second human survived. This could lead into game two where you’re hunting him down.

The other part that leads the game too, is the zombie revival. This is incomplete, but I’m trying to brainstorm chunks of it. When you defeated the first boss, you cut the brain off which starved off all the zombies in game one area. This means they all converted back to humans. The humans were able to runoff while the other ones were still reviving and survive. This basically tipped the ecosystem where now there’s more live than their own dead. Has displayed to other world countries and cities though. After the virus, all of the zombies congregated to the city. They had enough time instead of starving to make it into the city. That’s where the hoards are. Then, some zombie starve on occasion, but then they immediately die again and get eaten by the zombies because those gearless humans are trying to survive in that concrete jungle. The protagonist in our story now has revived the military town and he has a small community of people behind his back, but the world is still desolate and zombies are rampant in every major city. The wilderness is empty though. we must take our team and go fight the cities one by one. We’d have to strategically kill off all the zombie. This introduces a cool game mechanic in game too with the zombies revive each other. You can kill off the zombie and dismember it enough to stop the virus. But if you starve the zombie and they turn into a human, the other zombies will come chasing. Maybe there’s a small combat system where they keep reviving each other and you gotta be more strategic.

Game 2 could be exploring a major city, building farms, building traps, big battles, NPC friends to help. Protagonists is the leader of the new clan

GAME 2 Idea addition:
There’s one plot loop pole where the original KGB spy escaped the base right away and he finds a bunker too. This means that he’s out there wandering and he survived the second human survived. This could lead into game two where you’re hunting him down.

The other part that leads the game too, is the zombie revival. This is incomplete, but I’m trying to brainstorm chunks of it. When you defeated the first boss, you cut the brain off which starved off all the zombies in game one area. This means they all converted back to humans. The humans were able to runoff while the other ones were still reviving and survive. This basically tipped the ecosystem where now there’s more live than their own dead. Has displayed to other world countries and cities though. After the virus, all of the zombies congregated to the city. They had enough time instead of starving to make it into the city. That’s where the hoards are. Then, some zombie starve on occasion, but then they immediately die again and get eaten by the zombies because those gearless humans are trying to survive in that concrete jungle. The protagonist in our story now has revived the military town and he has a small community of people behind his back, but the world is still desolate and zombies are rampant in every major city. The wilderness is empty though. we must take our team and go fight the cities one by one. We’d have to strategically kill off all the zombie. This introduces a cool game mechanic in game too with the zombies revive each other. You can kill off the zombie and dismember it enough to stop the virus. But if you starve the zombie and they turn into a human, the other zombies will come chasing. Maybe there’s a small combat system where they keep reviving each other and you gotta be more strategic.

Game 2 could be exploring a major city, building farms, building traps, big battles, NPC friends to help. Protagonists is the leader of the new clan
