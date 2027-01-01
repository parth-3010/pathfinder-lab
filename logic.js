(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.PathfinderLogic = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const ALGORITHMS = ["bfs", "dfs", "dijkstra", "astar"];
  const DIRECTIONS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

  function indexOf(cols, x, y) {
    return y * cols + x;
  }

  function coordsOf(cols, index) {
    return { x: index % cols, y: Math.floor(index / cols) };
  }

  function validateDims(cols, rows) {
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 2 || rows < 2) {
      throw new Error("Grid must be at least 2x2");
    }
  }

  function validateCell(grid, index) {
    if (!Number.isInteger(index) || index < 0 || index >= grid.cols * grid.rows) {
      throw new Error("Cell is out of bounds");
    }
  }

  function withWalls(grid, walls) {
    return { cols: grid.cols, rows: grid.rows, walls: walls, start: grid.start, goal: grid.goal };
  }

  function createGrid(cols, rows) {
    validateDims(cols, rows);
    const mid = Math.floor((rows - 1) / 2);
    return {
      cols: cols,
      rows: rows,
      walls: new Set(),
      start: indexOf(cols, 0, mid),
      goal: indexOf(cols, cols - 1, mid)
    };
  }

  function setWall(grid, index, isWall) {
    validateCell(grid, index);
    const next = new Set(grid.walls);
    if (isWall) {
      if (index === grid.start || index === grid.goal) {
        return withWalls(grid, next);
      }
      next.add(index);
    } else {
      next.delete(index);
    }
    return withWalls(grid, next);
  }

  function toggleWall(grid, index) {
    validateCell(grid, index);
    return setWall(grid, index, !grid.walls.has(index));
  }

  function clearWalls(grid) {
    return withWalls(grid, new Set());
  }

  function moveMarker(grid, which, index) {
    if (which !== "start" && which !== "goal") {
      throw new Error("Marker must be start or goal");
    }
    validateCell(grid, index);
    const other = which === "start" ? grid.goal : grid.start;
    if (index === other) {
      return withWalls(grid, new Set(grid.walls));
    }
    const next = withWalls(grid, new Set(grid.walls));
    next.walls.delete(index);
    next[which] = index;
    return next;
  }

  function neighborsOf(grid, index) {
    const x = index % grid.cols;
    const y = Math.floor(index / grid.cols);
    const result = [];
    for (const direction of DIRECTIONS) {
      const nx = x + direction[0];
      const ny = y + direction[1];
      if (nx < 0 || ny < 0 || nx >= grid.cols || ny >= grid.rows) {
        continue;
      }
      const neighbor = indexOf(grid.cols, nx, ny);
      if (!grid.walls.has(neighbor)) {
        result.push(neighbor);
      }
    }
    return result;
  }

  function MinHeap() {
    this.items = [];
    this.sequence = 0;
  }

  MinHeap.prototype.less = function (a, b) {
    return a.priority < b.priority || (a.priority === b.priority && a.sequence < b.sequence);
  };

  MinHeap.prototype.push = function (node, priority) {
    const item = { node: node, priority: priority, sequence: this.sequence++ };
    this.items.push(item);
    let index = this.items.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (!this.less(this.items[index], this.items[parent])) {
        break;
      }
      const swap = this.items[index];
      this.items[index] = this.items[parent];
      this.items[parent] = swap;
      index = parent;
    }
  };

  MinHeap.prototype.pop = function () {
    if (!this.items.length) {
      return null;
    }
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length) {
      this.items[0] = last;
      let index = 0;
      for (;;) {
        const left = index * 2 + 1;
        const right = left + 1;
        let smallest = index;
        if (left < this.items.length && this.less(this.items[left], this.items[smallest])) {
          smallest = left;
        }
        if (right < this.items.length && this.less(this.items[right], this.items[smallest])) {
          smallest = right;
        }
        if (smallest === index) {
          break;
        }
        const swap = this.items[index];
        this.items[index] = this.items[smallest];
        this.items[smallest] = swap;
        index = smallest;
      }
    }
    return top;
  };

  MinHeap.prototype.size = function () {
    return this.items.length;
  };

  function reconstruct(parent, start, goal) {
    const path = [];
    let current = goal;
    while (current !== -1) {
      path.push(current);
      if (current === start) {
        break;
      }
      current = parent[current];
    }
    if (path[path.length - 1] !== start) {
      return [];
    }
    path.reverse();
    return path;
  }

  function manhattan(a, b, cols) {
    const ax = a % cols;
    const ay = Math.floor(a / cols);
    const bx = b % cols;
    const by = Math.floor(b / cols);
    return Math.abs(ax - bx) + Math.abs(ay - by);
  }

  function search(grid, algorithm, options) {
    if (ALGORITHMS.indexOf(algorithm) === -1) {
      throw new Error("Unknown algorithm: " + algorithm);
    }
    const opts = options || {};
    const weightOf = typeof opts.weight === "function" ? opts.weight : function () { return 1; };
    const total = grid.cols * grid.rows;
    const start = grid.start;
    const goal = grid.goal;

    if (grid.walls.has(start) || grid.walls.has(goal)) {
      return { found: false, path: [], visited: [], cost: null };
    }
    if (start === goal) {
      return { found: true, path: [start], visited: [start], cost: 0 };
    }

    if (algorithm === "bfs" || algorithm === "dfs") {
      const parent = new Array(total).fill(-1);
      const seen = new Uint8Array(total);
      const visited = [];
      seen[start] = 1;

      if (algorithm === "bfs") {
        const queue = [start];
        let head = 0;
        while (head < queue.length) {
          const current = queue[head++];
          visited.push(current);
          if (current === goal) {
            break;
          }
          for (const neighbor of neighborsOf(grid, current)) {
            if (!seen[neighbor]) {
              seen[neighbor] = 1;
              parent[neighbor] = current;
              queue.push(neighbor);
            }
          }
        }
      } else {
        const stack = [start];
        while (stack.length) {
          const current = stack.pop();
          visited.push(current);
          if (current === goal) {
            break;
          }
          const neighbors = neighborsOf(grid, current);
          for (let i = neighbors.length - 1; i >= 0; i--) {
            const neighbor = neighbors[i];
            if (!seen[neighbor]) {
              seen[neighbor] = 1;
              parent[neighbor] = current;
              stack.push(neighbor);
            }
          }
        }
      }

      if (!seen[goal]) {
        return { found: false, path: [], visited: visited, cost: null };
      }
      const path = reconstruct(parent, start, goal);
      return { found: true, path: path, visited: visited, cost: path.length - 1 };
    }

    const dist = new Array(total).fill(Infinity);
    const parent = new Array(total).fill(-1);
    const done = new Uint8Array(total);
    const heap = new MinHeap();
    const visited = [];

    dist[start] = 0;
    heap.push(start, 0);

    while (heap.size()) {
      const item = heap.pop();
      const current = item.node;
      if (done[current]) {
        continue;
      }
      done[current] = 1;
      visited.push(current);
      if (current === goal) {
        break;
      }
      for (const neighbor of neighborsOf(grid, current)) {
        if (done[neighbor]) {
          continue;
        }
        const weight = weightOf(neighbor);
        if (typeof weight !== "number" || !Number.isFinite(weight) || weight < 1) {
          throw new Error("Weights must be finite numbers >= 1");
        }
        const candidate = dist[current] + weight;
        if (candidate < dist[neighbor]) {
          dist[neighbor] = candidate;
          parent[neighbor] = current;
          const priority = algorithm === "astar" ? candidate + manhattan(neighbor, goal, grid.cols) : candidate;
          heap.push(neighbor, priority);
        }
      }
    }

    if (!done[goal]) {
      return { found: false, path: [], visited: visited, cost: null };
    }
    return { found: true, path: reconstruct(parent, start, goal), visited: visited, cost: dist[goal] };
  }

  function mulberry32(seed) {
    let state = (Number(seed) || 0) >>> 0;
    return function () {
      state = (state + 0x6d2b79f5) | 0;
      let value = Math.imul(state ^ (state >>> 15), 1 | state);
      value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }

  function generateMaze(cols, rows, seed) {
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 5 || rows < 5 || cols % 2 === 0 || rows % 2 === 0) {
      throw new Error("Maze needs odd dimensions of at least 5x5");
    }
    const rng = mulberry32(seed);
    const open = new Uint8Array(cols * rows);
    const stack = [indexOf(cols, 1, 1)];
    open[stack[0]] = 1;
    const deltas = [[0, -2], [2, 0], [0, 2], [-2, 0]];

    while (stack.length) {
      const current = stack[stack.length - 1];
      const x = current % cols;
      const y = Math.floor(current / cols);
      const order = deltas.slice();
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const swap = order[i];
        order[i] = order[j];
        order[j] = swap;
      }
      let moved = false;
      for (const delta of order) {
        const nx = x + delta[0];
        const ny = y + delta[1];
        if (nx < 1 || ny < 1 || nx > cols - 2 || ny > rows - 2) {
          continue;
        }
        const next = indexOf(cols, nx, ny);
        if (open[next]) {
          continue;
        }
        open[next] = 1;
        open[indexOf(cols, x + delta[0] / 2, y + delta[1] / 2)] = 1;
        stack.push(next);
        moved = true;
        break;
      }
      if (!moved) {
        stack.pop();
      }
    }

    const walls = new Set();
    for (let i = 0; i < cols * rows; i++) {
      if (!open[i]) {
        walls.add(i);
      }
    }
    return {
      cols: cols,
      rows: rows,
      walls: walls,
      start: indexOf(cols, 1, 1),
      goal: indexOf(cols, cols - 2, rows - 2)
    };
  }

  function randomWalls(cols, rows, density, seed) {
    validateDims(cols, rows);
    if (typeof density !== "number" || !Number.isFinite(density) || density < 0 || density >= 1) {
      throw new Error("Density must be between 0 (inclusive) and 1 (exclusive)");
    }
    const rng = mulberry32(seed);
    const grid = createGrid(cols, rows);
    const walls = new Set();
    const total = cols * rows;
    for (let i = 0; i < total; i++) {
      if (i === grid.start || i === grid.goal) {
        continue;
      }
      if (rng() < density) {
        walls.add(i);
      }
    }
    return withWalls(grid, walls);
  }

  return {
    ALGORITHMS: ALGORITHMS,
    indexOf: indexOf,
    coordsOf: coordsOf,
    createGrid: createGrid,
    setWall: setWall,
    toggleWall: toggleWall,
    clearWalls: clearWalls,
    moveMarker: moveMarker,
    neighborsOf: neighborsOf,
    search: search,
    generateMaze: generateMaze,
    randomWalls: randomWalls
  };
});
