# v0.0.1

Project kickoff: first playable 2D engine skeleton.

- **Game engine** — first implementation of the 2D engine (TypeScript, tile renderer, camera, input, physics). (new)
- **Player movement** — first implementation of player control with idle and run animations from a 16x16 sprite set. (new)
- **Tile map system** — first implementation of JSON tile maps with multiple tilesets, starting with the `overworld_0_0` map. (new)
- **Project tooling** — repo scaffolding: CLAUDE.md, VS Code tasks, Playwright launch script, MCP config. (new)

## Screenshot TODOs

- [ ] **First playable: player on overworld_0_0** — the earliest engine skeleton: 16x16 player sprite standing on the tiled `overworld_0_0` map (historic baseline for the blog). *How to capture:* check out `763fbbc` (v0.0.1) in a worktree, `npm install && npm run dev`, open the page, wait for the map to render, take a full-viewport shot with the player idle at center; optionally a second frame mid-run (hold an arrow key) to show the run animation. Suggested filename: `first-playable-overworld-v0.0.1.png`
