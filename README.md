# pathfinder-lab

An interactive grid visualizer for classic pathfinding algorithms, rebuilt as a polished React app. Draw walls, drag the start and goal markers, generate a perfect maze, and watch the search explore cell by cell. All search code stays in plain JavaScript — no accounts, no network calls.

**Live demo:** https://parth-3010.github.io/pathfinder-lab/

## Features

- Four algorithms implemented from scratch in `logic.js`:
  - **BFS** — guarantees the shortest path on an unweighted grid
  - **DFS** — explores deep first (path is valid but not necessarily shortest)
  - **Dijkstra** — priority-queue search; the logic module supports optional cell weights ≥ 1
  - **A\*** — Dijkstra with a Manhattan-distance heuristic
- Live animation with adjustable speed (5–240 cells/s), pause/resume, single-cell stepping, and path reveal
- Paint walls by dragging; start a drag on a wall, hold Shift, or right-click to erase
- Drag the green **S** (start) and rose **G** (goal) markers anywhere on the grid
- Keyboard-operable grid: arrow keys move a cursor, Space/Enter toggles walls, S/G move markers
- "Generate maze" builds a seeded, perfect recursive-backtracker maze that is always solvable
- "Random walls" adds seeded random obstacles
- Live stats: cells visited, path steps, and search time in milliseconds
- Light/dark theme toggle that follows your system preference until you choose, persisted in `localStorage` (`theme`)

## Tech stack

- **React 19** + **Vite 6**
- **Tailwind CSS v4** via `@tailwindcss/vite`
- **shadcn/ui** component sources in `src/components/ui/` (new-york style, Tailwind v4 tokens, neutral zinc theme)
- **Radix UI** primitives (`react-slot`, `react-separator`)
- **lucide-react** icons
- Fonts: system stacks only (no external requests)

## Project layout

- `src/` — React UI (`App.jsx`, shadcn components, theme toggle)
- `logic.js` — pure grid helpers, binary min-heap, BFS/DFS/Dijkstra/A*, seeded maze and wall generators (shared by browser and Node)
- `logic.test.js` — Node test suite (`node --test`, 14 tests)
- `scripts/sync-public.mjs` — copies root `logic.js` into `public/` before dev/build
- `public/` — static assets (`favicon.svg`, `.nojekyll`); `public/logic.js` is generated and gitignored
- `.github/workflows/ci.yml` — CI: install, test, build

## Development

Requires Node 22+.

```sh
npm install
npm run dev      # syncs logic.js into public/ and starts Vite
npm test         # node --test (14 tests)
npm run build    # syncs logic.js and builds the production bundle to dist/
npm run preview  # preview the production build
```

`logic.js` stays at the repo root as the single source of truth for the search algorithms and is loaded in the browser as a classic script (`window.PathfinderLogic`) before the React module. `npm run sync` copies it to `public/logic.js`; `predev` and `prebuild` run it automatically.

## Logic API

```js
const grid = L.createGrid(25, 15);
const withWall = L.setWall(grid, index, true);        // returns a new grid
const result = L.search(grid, "astar");               // { found, path, visited, cost }
const weighted = L.search(grid, "dijkstra", { weight: (i) => (i === 4 ? 10 : 1) });
const maze = L.generateMaze(25, 15, 1234);            // seeded, perfect maze
```

`cost` counts the total weight of entered cells (plain steps when unweighted), so BFS and Dijkstra agree on uniform grids. The test suite checks grid/marker/wall helpers for purity and bounds, verifies shortest-path distances for all four algorithms around walls, confirms unreachable goals are reported cleanly, tests weighted Dijkstra/A* behavior, and validates maze generation (determinism, openness, connectivity).

## Deployment

GitHub Pages deploys the built `dist/` output automatically via `.github/workflows/deploy.yml` (Pages source: GitHub Actions). Vite's `base` is `/pathfinder-lab/` because this is a project site. Pushing to `main` runs tests, builds, and publishes the site.

`public/.nojekyll` and the synced `public/logic.js` are copied into `dist/` so GitHub Pages serves the app and its logic file untouched. CI (`.github/workflows/ci.yml`) runs `npm ci`, `npm test`, and `npm run build` on every push and pull request.

## License

MIT © 2027 Parth — see [LICENSE](LICENSE).
