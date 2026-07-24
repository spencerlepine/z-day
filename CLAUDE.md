# Project Core Design Document: 2D Browser RPG

## 1. Project Overview & Meta Index
This document serves as the high-level roadmap and architectural index for the 2D Top-Down Browser RPG. The codebase is fully modular, completely localized to the browser window, and explicitly avoids massive all-in-one commercial game engines.

### Documentation Policy
* **Source code is the source of truth.** Each `src/*.ts` file has a JSDoc comment at the top describing its role, design decisions, and technical specs.
* When modifying a system, keep its file-level JSDoc up to date with the change.
* No separate docs/ folder — all technical documentation lives inline in the source files.

---

## 2. Infrastructure & Technical Boundaries
* **Target Environment:** Game runs single-player entirely within modern web browsers via `game.com/index.html`.
* **CI/CD Deployment:** Managed inside a GitHub repository. Commits to the primary branch trigger automated workflows building the source code, outputting production-ready static assets directly to the web host.
* **Data Persistence:** Persistent save data tracks locally using Zustand's local device storage abstraction (`localStorage` or `IndexedDB`). No online external database required.
* **Core Technology Stack:**
* **Bundler/Dev Server:** Vite (for fast, asset-optimized builds)
* **Rendering Core:** PixiJS (Ultra-fast, unopinionated WebGL/Canvas 2D renderer)
* **Audio Handling:** Howler.js (Decoupled audio buffer management)
* **State Core:** Zustand (Deterministic, client-side react-free data store)

---

## 3. Core Gameplay Systems

### A. Rendering, Assets, & Animation
* **Perspective:** Strict 2D tile-based top-down perspective.
* **Sprite Sheets:** To optimize GPU draw calls and network overhead, individual tiles and character frames are compiled into unified image textures paired with tracking coordinate `.json` files.
* **Animations:** Character instances maintain state machine tracking for dynamic visual variations (e.g., `idle`, `running`, `attack`).
* **Audio Ecosystem:** Positional, loopable background music and low-latency triggerable sound effects (SFX) tied directly to engine events.

### B. World Map & Navigation Mechanics
* **Hardcoded Tilesets:** Grid layouts and texture assignments are explicit configurations defined programmatically by the developer.
* **Chunk-Based Asynchronous Loading:** World maps do not load en masse. The matrix splits cleanly into independent JSON files fetched over network requests (`://game.com`) only when the player approaches boundary thresholds.
* **Frustum Culling:** The engine loops through and draws only the tiles visually present inside the screen boundaries, ignoring deep off-screen nodes to maintain high framerates.
* **Interior Sub-Rooms:** Stepping onto specific warp nodes unloads the active world chunk matrix and instantly boots a isolated interior sub-room map profile.

### C. Physics & Structural Constraints
* **Collision Detection:** Handled natively using bounding box calculations (AABB). Wall properties and rigid boundary matrices are parsed during chunk instantiation.
* **Interaction Resolution:** Overlapping hitboxes halt momentum frames instantly, resetting actor vectors back to their last validated safe position.

---

## Input Controls (Controller-Style, Mobile-Ready)

Four interaction buttons:
- **X** (KeyX/Space): attack
- **C** (KeyC): consume/use
- **I** (KeyI): inventory
- **F** (KeyF/Escape): back/close (also pickup in gameplay)

Four directional keys (D-Pad):
- **Up/Down/Left/Right** (WASD + Arrow keys)

Two shoulder buttons (like Nintendo Switch):
- **LZ** (KeyQ): scroll slot left
- **RZ** (KeyE): scroll slot right

Modal input: In gameplay mode, d-pad moves the player. In inventory mode, d-pad navigates the grid and X equips instead of attacking.

---

## 4. Player Mechanics & State Specifications

### A. State Blueprint (Zustand Implementation)
The local machine state captures physical progression, inventory snapshots, and vital matrices securely.

```javascript
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export const useGameStore = create(
persist(
(set) => ({
// Player Vitals
health: 100,
maxHealth: 100,

// World Coordinates
currentMap: 'overworld_0_0',
playerPosition: { x: 128, y: 256 },

// Inventory Slots
inventory: {
weapons: [], // Array of item IDs
ammo: { standard: 30, special: 0 },
food: [] // Health replenishment keys
},

// Actions/Modifiers
modifyHealth: (amount) => set((state) => ({
health: Math.min(state.maxHealth, Math.max(0, state.health + amount))
})),

addItem: (category, item) => set((state) => ({
inventory: {
...state.inventory,
[category]: [...state.inventory[category], item]
}
})),

updatePosition: (coords) => set({ playerPosition: coords }),
}),
{
name: 'rpg-game-state',
storage: createJSONStorage(() => localStorage),
}
)
);
```

### B. Vital & Inventory Specifications
* **Health Engine:** Evaluates baseline calculations; reaching 0 triggers localized reset sequences.
* **Inventory Vault:** Explicitly itemized to securely track categorizations of structural equipment (Weapons), consumption counters (Ammo), and restorative resources (Food).

---

## 5. Local Testing (AI Agent)

The AI agent can visually test the game and capture console logs using a headless Puppeteer script.

### Starting the Dev Server
```bash
kill -9 $(lsof -t -i:"5173") 2>/dev/null; npm run dev &
```
The game runs at `http://localhost:5173`.

### Running the Test Script
```bash
npm run launch:playwright
```
Optionally pass args: `npm run launch:playwright -- http://localhost:5173 3000`
- **Arg 1:** URL (default: `http://localhost:5173`)
- **Arg 2:** Wait time in ms before capturing (default: `3000`)

### What It Produces (overwrites each run)
- `playwright/test-screenshot.png` — full-page screenshot of the game canvas
- `playwright/test-console.log` — all captured `console.log`, warnings, and errors from the browser
- Stdout summary of console output and any page errors

### Debugging Workflow
1. Add `console.log('[DEBUG] ...')` statements in source code
2. Start the dev server (Vite hot-reloads changes automatically)
3. Run `npm run launch:playwright` to open a headed browser, capture logs + screenshot
4. Play-test the game in the browser window (20s before auto-close)
5. Read `playwright/test-console.log` and view `playwright/test-screenshot.png` for results
