Could you make a small fix to the mini-map generation and visualization?

Currently, that grass ground tiles are overlapping other sections of the world map, and covering tiles. They are layering on top of each other. I don't care about ground tiles here - we should just focus on the foreground layer. Is there a way to prevent the ground layer from going on top of other layers in the final render? the .png file, and the in-game logic - /Users/spenlep/workplace/z-day/src/assets/maps/world-minimap.debug.png

/Users/spenlep/workplace/z-day/tools/map-generation/gen-minimap.mjs

In the game i think we derive it from this:
world-minimap.json (a huge file, be careful)


Is there a simple way to implement this? If not, just ignore it.
