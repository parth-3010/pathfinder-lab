# pathfinder-lab

An interactive grid visualizer for classic pathfinding algorithms. Draw walls, drag the start and goal markers, generate a perfect maze, and watch the search explore cell by cell.

**Live demo:** https://parth-3010.github.io/pathfinder-lab/

## Features

- Four algorithms implemented from scratch:
  - **BFS** — guarantees the shortest path on an unweighted grid
  - **DFS** — explores deep first (path is valid but not necessarily shortest)
  - **Dijkstra** — priority-queue search; the logic module supports optional cell weights ≥ 1
  - **A\*** — Dijkstra with a Manhattan-distance heuristic
- Live animation with adjustable speed (5–240 cells/s) and path reveal
- Paint walls by dragging; start a drag on a wall, hold Shift, or right-click to erase
- Drag the green **S** (start) and rose **G** (goal) markers anywhere on the grid
- "Generate maze" builds a seeded, perfect recursive-backtracker maze that is always solvable
- "Random walls" adds seeded random obstacles
- Live stats: cells visited, path steps, and search time in milliseconds

## Run locally

Open `index.html` directly, or:

```bash
python -m http.server 8000
# visit http://localhost:8000
```

## Tests

```bash
node --test
```

The suite checks grid/marker/wall helpers for purity and bounds, verifies shortest-path distances for all four algorithms around walls, confirms unreachable goals are reported cleanly, tests weighted Dijkstra/A* behaviour, and validates maze generation (determinism, openness, connectivity).

## Project layout

- `index.html`, `styles.css`, `app.js` — canvas rendering, pointer interactions, animation loop
- `logic.js` — pure grid helpers, binary min-heap, BFS/DFS/Dijkstra/A*, seeded maze and wall generators
- `logic.test.js` — Node test suite

## Logic API

```js
const grid = L.createGrid(25, 15);
const withWall = L.setWall(grid, index, true);        // returns a new grid
const result = L.search(grid, "astar");               // { found, path, visited, cost }
const weighted = L.search(grid, "dijkstra", { weight: (i) => (i === 4 ? 10 : 1) });
const maze = L.generateMaze(25, 15, 1234);            // seeded, perfect maze
```

`cost` counts the total weight of entered cells (plain steps when unweighted), so BFS and Dijkstra agree on uniform grids.

## License

MIT — see [LICENSE](LICENSE).
