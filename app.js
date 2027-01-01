(function () {
  "use strict";

  const L = window.PathfinderLogic;
  const COLS = 25;
  const ROWS = 15;
  const CELL = 24;
  const W = COLS * CELL;
  const H = ROWS * CELL;

  const COLORS = {
    open: "#0f1b30",
    wall: "#3e557b",
    visited: "rgba(56, 189, 248, 0.42)",
    path: "#fcd34d",
    startBg: "rgba(52, 211, 153, 0.25)",
    startInk: "#34d399",
    goalBg: "rgba(251, 113, 133, 0.25)",
    goalInk: "#fb7185"
  };

  const IDLE_TEXT = "Draw walls or drag the markers, then press Run search.";

  const els = {
    canvas: document.getElementById("grid-canvas"),
    algorithm: document.getElementById("algorithm-select"),
    speed: document.getElementById("speed-input"),
    speedLabel: document.getElementById("speed-label"),
    run: document.getElementById("run-btn"),
    maze: document.getElementById("maze-btn"),
    random: document.getElementById("random-btn"),
    clear: document.getElementById("clear-btn"),
    status: document.getElementById("status"),
    visitedCount: document.getElementById("visited-count"),
    pathLength: document.getElementById("path-length"),
    elapsed: document.getElementById("elapsed")
  };

  const ctx = els.canvas.getContext("2d");

  let grid = L.createGrid(COLS, ROWS);
  let result = null;
  let anim = null;
  let drag = null;

  function setupCanvas() {
    const dpr = window.devicePixelRatio || 1;
    els.canvas.width = Math.round(W * dpr);
    els.canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawCell(x, y, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2, 4);
    } else {
      ctx.rect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2);
    }
    ctx.fill();
  }

  function drawMarker(index, letter, bg, ink) {
    const x = index % COLS;
    const y = Math.floor(index / COLS);
    ctx.fillStyle = bg;
    ctx.fillRect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2);
    ctx.fillStyle = ink;
    ctx.font = "700 13px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(letter, x * CELL + CELL / 2, y * CELL + CELL / 2 + 0.5);
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#0a1222";
    ctx.fillRect(0, 0, W, H);

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const index = L.indexOf(COLS, x, y);
        drawCell(x, y, grid.walls.has(index) ? COLORS.wall : COLORS.open);
      }
    }

    const visited = anim && anim.shownVisited !== undefined
      ? anim.visited.slice(0, anim.shownVisited)
      : result ? result.visited : [];
    for (const index of visited) {
      drawCell(index % COLS, Math.floor(index / COLS), COLORS.visited);
    }

    const path = anim && anim.shownPath !== undefined
      ? anim.path.slice(0, anim.shownPath)
      : result && result.found ? result.path : [];
    for (const index of path) {
      drawCell(index % COLS, Math.floor(index / COLS), COLORS.path);
    }

    drawMarker(grid.start, "S", COLORS.startBg, COLORS.startInk);
    drawMarker(grid.goal, "G", COLORS.goalBg, COLORS.goalInk);
  }

  function setStatus(text, tone) {
    els.status.textContent = text;
    els.status.className = "status" + (tone ? " " + tone : "");
  }

  function updateStats(foundCost, visited, elapsedMs) {
    els.visitedCount.textContent = String(visited);
    els.pathLength.textContent = foundCost === null || foundCost === undefined ? "\u2014" : String(foundCost);
    els.elapsed.textContent = elapsedMs === null || elapsedMs === undefined ? "\u2014" : elapsedMs.toFixed(2) + " ms";
  }

  function stopAnimation() {
    if (anim && anim.rafId) {
      window.cancelAnimationFrame(anim.rafId);
    }
    anim = null;
  }

  function interrupt() {
    stopAnimation();
    result = null;
    updateStats(null, 0, null);
    setStatus(IDLE_TEXT, "");
  }

  function randomSeed() {
    if (window.crypto && typeof window.crypto.getRandomValues === "function") {
      const buffer = new Uint32Array(1);
      window.crypto.getRandomValues(buffer);
      return buffer[0];
    }
    return Math.floor(Math.random() * 0xffffffff) >>> 0;
  }

  function tick(timestamp) {
    if (!anim) {
      return;
    }
    if (anim.lastTs === null) {
      anim.lastTs = timestamp;
    }
    const dt = Math.min(120, timestamp - anim.lastTs);
    anim.lastTs = timestamp;
    const speed = Number(els.speed.value);

    if (anim.phase === "visited") {
      anim.carry += (dt / 1000) * speed;
      let step = Math.floor(anim.carry);
      if (step > 0) {
        anim.carry -= step;
        anim.shownVisited = Math.min(anim.visited.length, anim.shownVisited + step);
      }
      if (anim.shownVisited >= anim.visited.length) {
        anim.phase = "path";
        anim.carry = 0;
      }
    } else if (anim.phase === "path") {
      anim.carry += (dt / 1000) * Math.max(30, speed * 0.9);
      let step = Math.floor(anim.carry);
      if (step > 0) {
        anim.carry -= step;
        anim.shownPath = Math.min(anim.path.length, anim.shownPath + step);
      }
      if (anim.shownPath >= anim.path.length) {
        anim.phase = "done";
      }
    }

    draw();

    if (anim && anim.phase !== "done") {
      anim.rafId = window.requestAnimationFrame(tick);
    } else if (anim) {
      anim.rafId = null;
    }
  }

  function runSearch() {
    stopAnimation();
    let found;
    const started = window.performance && typeof window.performance.now === "function"
      ? window.performance.now()
      : Date.now();
    try {
      found = L.search(grid, els.algorithm.value);
    } catch (error) {
      setStatus(error.message, "bad");
      return;
    }
    const finished = window.performance && typeof window.performance.now === "function"
      ? window.performance.now()
      : Date.now();
    const elapsed = finished - started;

    result = found;
    updateStats(found.cost, found.visited.length, elapsed);

    if (!found.found) {
      draw();
      if (grid.walls.has(grid.start) || grid.walls.has(grid.goal)) {
        setStatus("Start and goal must be open cells.", "bad");
      } else {
        setStatus("No path exists. Visited " + found.visited.length + " cells without reaching the goal.", "bad");
      }
      return;
    }

    anim = {
      visited: found.visited.slice(),
      path: found.path.slice(),
      shownVisited: 0,
      shownPath: 0,
      phase: "visited",
      carry: 0,
      lastTs: null,
      rafId: null
    };
    if (anim.visited.length <= 1) {
      anim.phase = "path";
    }
    setStatus(
      "Found a path in " + found.cost + " steps. Visited " + found.visited.length + " cells in " + elapsed.toFixed(2) + " ms.",
      "good"
    );
    draw();
    anim.rafId = window.requestAnimationFrame(tick);
  }

  function cellFromEvent(event) {
    const rect = els.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      return null;
    }
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * COLS);
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * ROWS);
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) {
      return null;
    }
    return L.indexOf(COLS, x, y);
  }

  function applyWall(cell, isWall) {
    grid = L.setWall(grid, cell, isWall);
    draw();
  }

  els.canvas.addEventListener("pointerdown", function (event) {
    if (event.button !== 0 && event.button !== 2) {
      return;
    }
    const cell = cellFromEvent(event);
    if (cell === null) {
      return;
    }
    event.preventDefault();
    try {
      els.canvas.setPointerCapture(event.pointerId);
    } catch (error) {
      /* capture is best-effort */
    }
    interrupt();

    if (cell === grid.start) {
      drag = { type: "start" };
      return;
    }
    if (cell === grid.goal) {
      drag = { type: "goal" };
      return;
    }
    const erase = event.button === 2 || event.shiftKey || grid.walls.has(cell);
    drag = { type: "wall", mode: erase ? "erase" : "add", last: cell };
    applyWall(cell, !erase);
  });

  els.canvas.addEventListener("pointermove", function (event) {
    if (!drag) {
      return;
    }
    const cell = cellFromEvent(event);
    if (cell === null) {
      return;
    }
    if (drag.type === "wall") {
      if (cell === drag.last || cell === grid.start || cell === grid.goal) {
        return;
      }
      drag.last = cell;
      applyWall(cell, drag.mode === "add");
      return;
    }
    if (cell === grid[drag.type]) {
      return;
    }
    grid = L.moveMarker(grid, drag.type, cell);
    draw();
  });

  function endDrag(event) {
    if (!drag) {
      return;
    }
    drag = null;
    try {
      els.canvas.releasePointerCapture(event.pointerId);
    } catch (error) {
      /* already released */
    }
  }

  els.canvas.addEventListener("pointerup", endDrag);
  els.canvas.addEventListener("pointercancel", endDrag);
  els.canvas.addEventListener("contextmenu", function (event) {
    event.preventDefault();
  });

  els.run.addEventListener("click", runSearch);

  els.clear.addEventListener("click", function () {
    interrupt();
    grid = L.clearWalls(grid);
    draw();
  });

  els.maze.addEventListener("click", function () {
    interrupt();
    grid = L.generateMaze(COLS, ROWS, randomSeed());
    draw();
  });

  els.random.addEventListener("click", function () {
    interrupt();
    grid = L.randomWalls(COLS, ROWS, 0.28, randomSeed());
    draw();
  });

  els.algorithm.addEventListener("change", function () {
    interrupt();
    draw();
  });

  els.speed.addEventListener("input", function () {
    els.speedLabel.textContent = els.speed.value + " cells/s";
  });

  setupCanvas();
  updateStats(null, 0, null);
  setStatus(IDLE_TEXT, "");
  els.speedLabel.textContent = els.speed.value + " cells/s";
  draw();
})();
