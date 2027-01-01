const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("./logic.js");

function sortedWalls(grid) {
  return Array.from(grid.walls).sort((a, b) => a - b);
}

function assertValidPath(grid, result) {
  assert.equal(result.found, true);
  assert.equal(result.path[0], grid.start);
  assert.equal(result.path[result.path.length - 1], grid.goal);
  const seen = new Set();
  for (let i = 0; i < result.path.length; i++) {
    const cell = result.path[i];
    assert.ok(!seen.has(cell), "path must not repeat cells");
    seen.add(cell);
    assert.ok(!grid.walls.has(cell), "path must not cross walls");
    if (i > 0) {
      const a = L.coordsOf(grid.cols, result.path[i - 1]);
      const b = L.coordsOf(grid.cols, cell);
      assert.equal(Math.abs(a.x - b.x) + Math.abs(a.y - b.y), 1, "path steps must be adjacent");
    }
  }
}

test("createGrid places markers and validates dimensions", () => {
  const grid = L.createGrid(25, 15);
  assert.equal(grid.walls.size, 0);
  assert.equal(grid.start, L.indexOf(25, 0, 7));
  assert.equal(grid.goal, L.indexOf(25, 24, 7));
  assert.equal(grid.start, 7 * 25);

  const small = L.createGrid(4, 4);
  assert.equal(small.start, L.indexOf(4, 0, 1));
  assert.equal(small.goal, L.indexOf(4, 3, 1));

  for (const dims of [[1, 5], [5, 1], [0, 0], [3.5, 4], ["4", 4]]) {
    assert.throws(() => L.createGrid(dims[0], dims[1]), /at least 2x2/);
  }
});

test("index and coordinate helpers round-trip", () => {
  for (const [x, y] of [[0, 0], [4, 2], [24, 14]]) {
    const index = L.indexOf(25, x, y);
    assert.deepEqual(L.coordsOf(25, index), { x: x, y: y });
  }
});

test("neighborsOf returns open orthogonal neighbors in a stable order", () => {
  const grid = L.createGrid(3, 3);
  assert.deepEqual(L.neighborsOf(grid, L.indexOf(3, 1, 1)), [
    L.indexOf(3, 1, 0),
    L.indexOf(3, 2, 1),
    L.indexOf(3, 1, 2),
    L.indexOf(3, 0, 1)
  ]);
  assert.deepEqual(L.neighborsOf(grid, 0), [L.indexOf(3, 1, 0), L.indexOf(3, 0, 1)]);
  const walled = L.setWall(grid, L.indexOf(3, 1, 0), true);
  assert.equal(L.neighborsOf(walled, L.indexOf(3, 1, 1)).length, 3);
});

test("wall and marker helpers are pure and guard bounds", () => {
  const grid = L.createGrid(5, 5);
  const withWall = L.setWall(grid, 7, true);
  assert.equal(grid.walls.size, 0);
  assert.equal(withWall.walls.has(7), true);
  assert.equal(L.setWall(withWall, 7, false).walls.has(7), false);
  assert.equal(L.toggleWall(withWall, 7).walls.has(7), false);
  assert.equal(L.clearWalls(withWall).walls.size, 0);

  assert.equal(L.setWall(grid, grid.start, true).walls.size, 0, "start cannot be walled");
  assert.equal(L.setWall(grid, grid.goal, true).walls.size, 0, "goal cannot be walled");

  const moved = L.moveMarker(withWall, "start", 7);
  assert.equal(moved.start, 7);
  assert.equal(moved.walls.has(7), false, "moving a marker clears a wall under it");
  assert.equal(grid.start, 10, "original grid unchanged");

  assert.equal(L.moveMarker(grid, "start", grid.goal).start, grid.start);
  assert.throws(() => L.setWall(grid, -1, true), /bounds/);
  assert.throws(() => L.setWall(grid, 25, true), /bounds/);
  assert.throws(() => L.moveMarker(grid, "finish", 3), /start or goal/);
  assert.throws(() => L.moveMarker(grid, "goal", 99), /bounds/);
});

test("BFS finds the shortest path on an open grid", () => {
  const grid = L.createGrid(5, 5); // start (0,2)=10, goal (4,2)=14
  const result = L.search(grid, "bfs");
  assertValidPath(grid, result);
  assert.deepEqual(result.path, [10, 11, 12, 13, 14]);
  assert.equal(result.cost, 4);
  assert.equal(result.visited[0], 10);
  assert.ok(result.visited.includes(14));
});

test("all algorithms agree on the shortest distance around a wall", () => {
  let grid = L.createGrid(5, 4); // start (0,1)=5, goal (4,1)=9
  grid = L.setWall(grid, L.indexOf(5, 2, 0), true);
  grid = L.setWall(grid, L.indexOf(5, 2, 1), true);
  grid = L.setWall(grid, L.indexOf(5, 2, 2), true);

  const bfs = L.search(grid, "bfs");
  assertValidPath(grid, bfs);
  assert.equal(bfs.cost, 8);

  const dfs = L.search(grid, "dfs");
  assertValidPath(grid, dfs);
  assert.equal(dfs.cost, dfs.path.length - 1);

  const dijkstra = L.search(grid, "dijkstra");
  assertValidPath(grid, dijkstra);
  assert.equal(dijkstra.cost, 8);

  const astar = L.search(grid, "astar");
  assertValidPath(grid, astar);
  assert.equal(astar.cost, 8);
  assert.ok(astar.visited.length <= bfs.visited.length, "A* expands no more nodes than BFS here");
  assert.ok(astar.visited.length < grid.cols * grid.rows);
  assert.ok(bfs.visited.length <= grid.cols * grid.rows);
});

test("DFS finds a valid path on an open grid", () => {
  const grid = L.createGrid(6, 5);
  const result = L.search(grid, "dfs");
  assertValidPath(grid, result);
  assert.equal(result.cost, result.path.length - 1);
  assert.ok(result.path.length >= 6, "path is at least the Manhattan distance");
});

test("unreachable goals report empty paths and only visit reachable cells", () => {
  let grid = L.createGrid(5, 4);
  for (let y = 0; y < 4; y++) {
    grid = L.setWall(grid, L.indexOf(5, 2, y), true);
  }
  for (const algorithm of L.ALGORITHMS) {
    const result = L.search(grid, algorithm);
    assert.equal(result.found, false, algorithm);
    assert.deepEqual(result.path, [], algorithm);
    assert.equal(result.cost, null, algorithm);
    assert.equal(result.visited.length, 8, algorithm + " visits only the 8 cells left of the wall");
    assert.ok(result.visited.every((cell) => L.coordsOf(5, cell).x < 2));
  }
});

test("start equal to goal trivially succeeds, walls on markers block", () => {
  const same = { cols: 4, rows: 4, walls: new Set(), start: 5, goal: 5 };
  for (const algorithm of L.ALGORITHMS) {
    assert.deepEqual(L.search(same, algorithm), { found: true, path: [5], visited: [5], cost: 0 });
  }
  const base = L.createGrid(3, 3);
  const blockedStart = { cols: 3, rows: 3, walls: new Set([base.start]), start: base.start, goal: base.goal };
  const blockedGoal = { cols: 3, rows: 3, walls: new Set([base.goal]), start: base.start, goal: base.goal };
  assert.deepEqual(L.search(blockedStart, "bfs"), { found: false, path: [], visited: [], cost: null });
  assert.deepEqual(L.search(blockedGoal, "astar"), { found: false, path: [], visited: [], cost: null });
});

test("weighted dijkstra and A* avoid expensive cells while BFS ignores weights", () => {
  const grid = L.createGrid(3, 3); // start (0,1)=3, goal (2,1)=5
  const weight = (index) => (index === 4 ? 10 : 1);

  const dijkstra = L.search(grid, "dijkstra", { weight: weight });
  assertValidPath(grid, dijkstra);
  assert.equal(dijkstra.cost, 4);
  assert.equal(dijkstra.path.length, 5);
  assert.ok(!dijkstra.path.includes(4));

  const astar = L.search(grid, "astar", { weight: weight });
  assertValidPath(grid, astar);
  assert.equal(astar.cost, 4);
  assert.ok(!astar.path.includes(4));

  const bfs = L.search(grid, "bfs", { weight: weight });
  assert.deepEqual(bfs.path, [3, 4, 5]);
  assert.equal(bfs.cost, 2);
});

test("invalid algorithms and weights are rejected", () => {
  const grid = L.createGrid(4, 4);
  assert.throws(() => L.search(grid, "bogus"), /Unknown algorithm/);
  assert.throws(() => L.search(grid, "BFS"), /Unknown algorithm/);
  assert.throws(() => L.search(grid, "dijkstra", { weight: () => 0 }), /Weights/);
  assert.throws(() => L.search(grid, "astar", { weight: () => NaN }), /Weights/);
});

test("generateMaze builds deterministic, perfect, solvable mazes", () => {
  const cols = 11;
  const rows = 7;
  const maze = L.generateMaze(cols, rows, 1234);
  const carved = ((cols - 1) / 2) * ((rows - 1) / 2);
  const openCells = carved * 2 - 1; // carved rooms plus the corridors linking them
  assert.equal(maze.walls.size, cols * rows - openCells);
  assert.ok(!maze.walls.has(maze.start));
  assert.ok(!maze.walls.has(maze.goal));

  const again = L.generateMaze(cols, rows, 1234);
  assert.deepEqual(sortedWalls(again), sortedWalls(maze));

  const other = L.generateMaze(cols, rows, 9876);
  assert.notDeepEqual(sortedWalls(other), sortedWalls(maze));

  const result = L.search(maze, "bfs");
  assertValidPath(maze, result);

  const openCellsList = [];
  for (let i = 0; i < cols * rows; i++) {
    if (!maze.walls.has(i)) {
      openCellsList.push(i);
    }
  }
  assert.equal(openCellsList.length, openCells);
  for (const cell of openCellsList) {
    const probe = { cols: cols, rows: rows, walls: maze.walls, start: maze.start, goal: cell };
    assert.equal(L.search(probe, "bfs").found, true, "open cell " + cell + " should be reachable");
  }
});

test("generateMaze rejects even or tiny boards", () => {
  for (const dims of [[6, 7], [7, 6], [3, 5], [5, 3], [4, 4]]) {
    assert.throws(() => L.generateMaze(dims[0], dims[1], 1), /odd dimensions/);
  }
});

test("randomWalls is seeded, respects density, and keeps markers open", () => {
  const empty = L.randomWalls(10, 8, 0, 7);
  assert.equal(empty.walls.size, 0);

  const a = L.randomWalls(10, 8, 0.35, 42);
  const b = L.randomWalls(10, 8, 0.35, 42);
  const c = L.randomWalls(10, 8, 0.35, 43);
  assert.deepEqual(sortedWalls(a), sortedWalls(b));
  assert.notDeepEqual(sortedWalls(a), sortedWalls(c));
  assert.ok(a.walls.size > 10 && a.walls.size < 78);
  assert.ok(!a.walls.has(a.start));
  assert.ok(!a.walls.has(a.goal));

  assert.equal(L.randomWalls(10, 8, 0.3, 5).start, empty.start);
  for (const bad of [1, -0.1, NaN, "0.3"]) {
    assert.throws(() => L.randomWalls(10, 8, bad, 1), /Density/);
  }
});
