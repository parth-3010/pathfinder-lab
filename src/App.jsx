import { useCallback, useEffect, useRef, useState } from "react";
import {
  Dices,
  Eraser,
  Github,
  Grid2x2,
  Pause,
  Play,
  Route,
  StepForward,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

const L = window.PathfinderLogic;
const COLS = 25;
const ROWS = 15;
const CELL = 24;
const W = COLS * CELL;
const H = ROWS * CELL;

const IDLE_TEXT = "Draw walls or drag the markers, then press Run search.";

const ALGORITHMS = [
  { value: "bfs", label: "BFS — breadth-first" },
  { value: "dfs", label: "DFS — depth-first" },
  { value: "dijkstra", label: "Dijkstra" },
  { value: "astar", label: "A* — A-star" },
];

const selectClassName =
  "flex h-9 w-full min-w-0 appearance-none rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30";

const STATUS_TONES = {
  idle: "text-muted-foreground",
  good: "text-good",
  bad: "text-bad",
};

function palette() {
  const style = getComputedStyle(document.documentElement);
  const get = (name) => style.getPropertyValue(name).trim();
  return {
    canvasBg: get("--canvas-bg"),
    open: get("--cell-open"),
    wall: get("--cell-wall"),
    visited: get("--cell-visited"),
    path: get("--cell-path"),
    startBg: get("--marker-start-bg"),
    startInk: get("--marker-start-ink"),
    goalBg: get("--marker-goal-bg"),
    goalInk: get("--marker-goal-ink"),
    ring: get("--ring"),
  };
}

function drawCell(ctx, x, y, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2, 4);
  } else {
    ctx.rect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2);
  }
  ctx.fill();
}

function drawMarker(ctx, index, letter, bg, ink) {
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

function draw(canvas, grid, anim, cursor) {
  const dpr = window.devicePixelRatio || 1;
  const width = Math.round(W * dpr);
  const height = Math.round(H * dpr);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const colors = palette();

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = colors.canvasBg;
  ctx.fillRect(0, 0, W, H);

  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const index = L.indexOf(COLS, x, y);
      drawCell(ctx, x, y, grid.walls.has(index) ? colors.wall : colors.open);
    }
  }

  const visited = anim ? anim.visited.slice(0, anim.shownVisited) : [];
  for (const index of visited) {
    drawCell(ctx, index % COLS, Math.floor(index / COLS), colors.visited);
  }

  const path = anim ? anim.path.slice(0, anim.shownPath) : [];
  for (const index of path) {
    drawCell(ctx, index % COLS, Math.floor(index / COLS), colors.path);
  }

  drawMarker(ctx, grid.start, "S", colors.startBg, colors.startInk);
  drawMarker(ctx, grid.goal, "G", colors.goalBg, colors.goalInk);

  if (cursor !== null) {
    ctx.strokeStyle = colors.ring;
    ctx.lineWidth = 2;
    ctx.strokeRect(
      (cursor % COLS) * CELL + 2,
      Math.floor(cursor / COLS) * CELL + 2,
      CELL - 4,
      CELL - 4
    );
  }
}

function advanceAnim(anim, visitAdvance, pathAdvance) {
  const phase = anim.phase;
  if (phase === "visited") {
    anim.carry += visitAdvance;
    const step = Math.floor(anim.carry);
    if (step > 0) {
      anim.carry -= step;
      anim.shownVisited = Math.min(anim.visited.length, anim.shownVisited + step);
    }
    if (anim.shownVisited >= anim.visited.length) {
      anim.phase = "path";
      anim.carry = 0;
    }
  } else if (phase === "path") {
    anim.carry += pathAdvance;
    const step = Math.floor(anim.carry);
    if (step > 0) {
      anim.carry -= step;
      anim.shownPath = Math.min(anim.path.length, anim.shownPath + step);
    }
    if (anim.shownPath >= anim.path.length) {
      anim.phase = "done";
    }
  }
}

function randomSeed() {
  if (window.crypto && typeof window.crypto.getRandomValues === "function") {
    const buffer = new Uint32Array(1);
    window.crypto.getRandomValues(buffer);
    return buffer[0];
  }
  return Math.floor(Math.random() * 0xffffffff) >>> 0;
}

function nowMs() {
  return window.performance && typeof window.performance.now === "function"
    ? window.performance.now()
    : Date.now();
}

function cellFromEvent(event) {
  const rect = event.currentTarget.getBoundingClientRect();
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

function Kbd({ children }) {
  return (
    <kbd className="inline-block rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none">
      {children}
    </kbd>
  );
}

export default function App() {
  const [grid, setGrid] = useState(() => L.createGrid(COLS, ROWS));
  const [algorithm, setAlgorithm] = useState("bfs");
  const [speed, setSpeed] = useState(60);
  const [stats, setStats] = useState({ visited: 0, cost: null, elapsed: null });
  const [status, setStatus] = useState({ text: IDLE_TEXT, tone: "idle" });
  const [playback, setPlayback] = useState("idle");
  const [cursor, setCursor] = useState(null);

  const canvasRef = useRef(null);
  const gridRef = useRef(grid);
  const animRef = useRef(null);
  const dragRef = useRef(null);
  const speedRef = useRef(speed);
  const cursorRef = useRef(cursor);

  gridRef.current = grid;
  speedRef.current = speed;
  cursorRef.current = cursor;

  const drawFromRefs = useCallback(() => {
    const canvas = canvasRef.current;
    if (canvas) {
      draw(canvas, gridRef.current, animRef.current, cursorRef.current);
    }
  }, []);

  const tick = useCallback(
    (timestamp) => {
      const anim = animRef.current;
      if (!anim) {
        return;
      }
      if (anim.lastTs === null) {
        anim.lastTs = timestamp;
      }
      const dt = Math.min(120, timestamp - anim.lastTs);
      anim.lastTs = timestamp;
      const currentSpeed = speedRef.current;
      advanceAnim(
        anim,
        (dt / 1000) * currentSpeed,
        (dt / 1000) * Math.max(30, currentSpeed * 0.9)
      );
      drawFromRefs();
      if (anim.phase !== "done") {
        anim.rafId = window.requestAnimationFrame(tick);
      } else {
        anim.rafId = null;
        setPlayback("done");
      }
    },
    [drawFromRefs]
  );

  const stopAnimation = useCallback(() => {
    const anim = animRef.current;
    if (anim && anim.rafId) {
      window.cancelAnimationFrame(anim.rafId);
    }
    if (anim) {
      anim.rafId = null;
      anim.lastTs = null;
    }
  }, []);

  const updateGrid = useCallback((next) => {
    gridRef.current = next;
    setGrid(next);
  }, []);

  const interrupt = useCallback(() => {
    stopAnimation();
    animRef.current = null;
    setStats({ visited: 0, cost: null, elapsed: null });
    setStatus({ text: IDLE_TEXT, tone: "idle" });
    setPlayback("idle");
  }, [stopAnimation]);

  useEffect(() => {
    drawFromRefs();
    const observer = new MutationObserver(() => drawFromRefs());
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, [drawFromRefs]);

  function runSearch() {
    stopAnimation();
    const started = nowMs();
    let found;
    try {
      found = L.search(gridRef.current, algorithm);
    } catch (error) {
      setStatus({ text: error.message, tone: "bad" });
      setPlayback("idle");
      return;
    }
    const elapsed = nowMs() - started;
    setStats({ visited: found.visited.length, cost: found.cost, elapsed });

    if (!found.found) {
      animRef.current = {
        visited: found.visited.slice(),
        path: [],
        shownVisited: found.visited.length,
        shownPath: 0,
        phase: "done",
        carry: 0,
        lastTs: null,
        rafId: null,
      };
      drawFromRefs();
      setStatus(
        {
          text:
            gridRef.current.walls.has(gridRef.current.start) ||
            gridRef.current.walls.has(gridRef.current.goal)
              ? "Start and goal must be open cells."
              : `No path exists. Visited ${found.visited.length} cells without reaching the goal.`,
          tone: "bad",
        }
      );
      setPlayback("done");
      return;
    }

    animRef.current = {
      visited: found.visited.slice(),
      path: found.path.slice(),
      shownVisited: 0,
      shownPath: 0,
      phase: found.visited.length <= 1 ? "path" : "visited",
      carry: 0,
      lastTs: null,
      rafId: null,
    };
    setStatus({
      text: `Found a path in ${found.cost} steps. Visited ${found.visited.length} cells in ${elapsed.toFixed(2)} ms.`,
      tone: "good",
    });
    setPlayback("playing");
    drawFromRefs();
    animRef.current.rafId = window.requestAnimationFrame(tick);
  }

  function togglePause() {
    const anim = animRef.current;
    if (!anim || anim.phase === "done") {
      return;
    }
    if (playback === "playing") {
      stopAnimation();
      setPlayback("paused");
      return;
    }
    setPlayback("playing");
    anim.rafId = window.requestAnimationFrame(tick);
  }

  function stepOnce() {
    const anim = animRef.current;
    if (!anim || anim.phase === "done") {
      return;
    }
    stopAnimation();
    advanceAnim(anim, 1, 1);
    setPlayback(anim.phase === "done" ? "done" : "paused");
    drawFromRefs();
  }

  function handlePointerDown(event) {
    if (event.button !== 0 && event.button !== 2) {
      return;
    }
    const cell = cellFromEvent(event);
    if (cell === null) {
      return;
    }
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch (error) {}
    interrupt();

    const current = gridRef.current;
    if (cell === current.start) {
      dragRef.current = { type: "start" };
      return;
    }
    if (cell === current.goal) {
      dragRef.current = { type: "goal" };
      return;
    }
    const erase = event.button === 2 || event.shiftKey || current.walls.has(cell);
    dragRef.current = { type: "wall", mode: erase ? "erase" : "add", last: cell };
    updateGrid(L.setWall(current, cell, !erase));
    drawFromRefs();
  }

  function handlePointerMove(event) {
    const drag = dragRef.current;
    if (!drag) {
      return;
    }
    const cell = cellFromEvent(event);
    if (cell === null) {
      return;
    }
    const current = gridRef.current;
    if (drag.type === "wall") {
      if (cell === drag.last || cell === current.start || cell === current.goal) {
        return;
      }
      drag.last = cell;
      updateGrid(L.setWall(current, cell, drag.mode === "add"));
      drawFromRefs();
      return;
    }
    if (cell === current[drag.type]) {
      return;
    }
    updateGrid(L.moveMarker(current, drag.type, cell));
    drawFromRefs();
  }

  function endDrag(event) {
    if (!dragRef.current) {
      return;
    }
    dragRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch (error) {}
  }

  function handleGridKeyDown(event) {
    const deltas = {
      ArrowUp: [0, -1],
      ArrowRight: [1, 0],
      ArrowDown: [0, 1],
      ArrowLeft: [-1, 0],
    };
    const delta = deltas[event.key];
    const current = gridRef.current;
    const cell = cursorRef.current === null ? current.start : cursorRef.current;

    if (delta) {
      event.preventDefault();
      const coords = L.coordsOf(COLS, cell);
      const nx = Math.max(0, Math.min(COLS - 1, coords.x + delta[0]));
      const ny = Math.max(0, Math.min(ROWS - 1, coords.y + delta[1]));
      const next = L.indexOf(COLS, nx, ny);
      if (next !== cell) {
        cursorRef.current = next;
        setCursor(next);
        drawFromRefs();
      }
      return;
    }
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      if (cell !== current.start && cell !== current.goal) {
        interrupt();
        updateGrid(L.toggleWall(current, cell));
        drawFromRefs();
      }
      return;
    }
    if (event.key.toLowerCase() === "s" || event.key.toLowerCase() === "g") {
      event.preventDefault();
      interrupt();
      updateGrid(L.moveMarker(current, event.key.toLowerCase(), cell));
      drawFromRefs();
    }
  }

  function handleGridFocus() {
    if (cursorRef.current === null) {
      cursorRef.current = gridRef.current.start;
      setCursor(cursorRef.current);
      drawFromRefs();
    }
  }

  function handleGridBlur() {
    cursorRef.current = null;
    setCursor(null);
    drawFromRefs();
  }

  const canPause = playback === "playing" || playback === "paused";
  const statItems = [
    { label: "Visited", value: String(stats.visited) },
    { label: "Path steps", value: stats.cost === null ? "—" : String(stats.cost) },
    {
      label: "Search time",
      value: stats.elapsed === null ? "—" : `${stats.elapsed.toFixed(2)} ms`,
    },
  ];

  return (
    <div id="top" className="bg-ambient flex min-h-svh flex-col">
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <a
            href="#top"
            className="flex min-w-0 items-center gap-3 rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
              <Route className="size-5" aria-hidden="true" />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="text-base font-semibold leading-tight tracking-tight">
                pathfinder-lab
              </span>
              <span className="truncate text-xs text-muted-foreground">
                Watch BFS, DFS, Dijkstra, and A* explore the grid.
              </span>
            </span>
          </a>
          <nav className="flex shrink-0 items-center gap-1" aria-label="Site">
            <Button asChild variant="ghost" size="sm" className="text-muted-foreground">
              <a
                href="https://github.com/parth-3010/pathfinder-lab"
                target="_blank"
                rel="noreferrer"
                aria-label="pathfinder-lab source on GitHub"
              >
                <Github aria-hidden="true" />
                <span className="hidden sm:inline">GitHub</span>
              </a>
            </Button>
            <ThemeToggle />
          </nav>
        </div>
      </header>

      <main className="relative flex-1">
        <div
          className="bg-grid pointer-events-none absolute inset-x-0 top-0 h-64 opacity-60 [mask-image:radial-gradient(ellipse_60%_80%_at_50%_0%,black,transparent)]"
          aria-hidden="true"
        />
        <div className="relative mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
          <div className="mb-5">
            <p className="font-mono text-[11.5px] font-bold uppercase tracking-[0.16em] text-primary">
              search algorithms, animated
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">
                pathfinder-lab
              </h1>
              <Badge variant="secondary" className="font-mono text-xs">
                {COLS} × {ROWS} grid
              </Badge>
            </div>
            <p className="mt-2 max-w-[60ch] text-base text-muted-foreground">
              Draw walls, drop a maze, and watch BFS, DFS, Dijkstra, and A* explore
              the grid in real time.
            </p>
          </div>

          <section aria-label="Controls">
            <Card className="gap-4 py-4 shadow-sm">
              <CardContent className="flex flex-col gap-4 px-4 lg:flex-row lg:items-end">
                <div className="grid w-full gap-1.5 sm:w-56">
                  <Label
                    htmlFor="algorithm-select"
                    className="text-xs font-semibold uppercase tracking-[0.04em] text-muted-foreground"
                  >
                    Algorithm
                  </Label>
                  <select
                    id="algorithm-select"
                    value={algorithm}
                    onChange={(event) => {
                      setAlgorithm(event.target.value);
                      interrupt();
                    }}
                    className={selectClassName}
                  >
                    {ALGORITHMS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid min-w-0 flex-1 gap-1.5 sm:max-w-64">
                  <Label
                    htmlFor="speed-input"
                    className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-[0.04em] text-muted-foreground"
                  >
                    Speed
                    <span className="font-mono text-primary normal-case tracking-normal">
                      {speed} cells/s
                    </span>
                  </Label>
                  <input
                    id="speed-input"
                    type="range"
                    min="5"
                    max="240"
                    step="5"
                    value={speed}
                    onChange={(event) => setSpeed(Number(event.target.value))}
                    className="h-7 w-full cursor-pointer accent-[var(--primary)]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
                  <Button type="button" onClick={runSearch}>
                    <Play aria-hidden="true" />
                    Run search
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    disabled={!canPause}
                    aria-label={playback === "playing" ? "Pause animation" : "Resume animation"}
                    onClick={togglePause}
                  >
                    {playback === "playing" ? (
                      <Pause aria-hidden="true" />
                    ) : (
                      <Play aria-hidden="true" />
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    disabled={!canPause}
                    aria-label="Step one cell"
                    onClick={stepOnce}
                  >
                    <StepForward aria-hidden="true" />
                  </Button>
                  <Separator orientation="vertical" className="mx-1 hidden h-8 sm:block" />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      interrupt();
                      updateGrid(L.generateMaze(COLS, ROWS, randomSeed()));
                      drawFromRefs();
                    }}
                  >
                    <Grid2x2 aria-hidden="true" />
                    Generate maze
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      interrupt();
                      updateGrid(L.randomWalls(COLS, ROWS, 0.28, randomSeed()));
                      drawFromRefs();
                    }}
                  >
                    <Dices aria-hidden="true" />
                    Random walls
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      interrupt();
                      updateGrid(L.clearWalls(gridRef.current));
                      drawFromRefs();
                    }}
                  >
                    <Eraser aria-hidden="true" />
                    Clear walls
                  </Button>
                </div>
              </CardContent>
            </Card>
          </section>

          <section aria-label="Grid" className="mt-4">
            <Card className="gap-3 py-3 shadow-sm">
              <CardContent className="px-3">
                <canvas
                  ref={canvasRef}
                  tabIndex={0}
                  role="application"
                  aria-label="Pathfinding grid: green S is the start, rose G is the goal, dark blocks are walls. Use arrow keys to move the keyboard cursor, Space or Enter to toggle a wall, S to move start, and G to move goal."
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  onContextMenu={(event) => event.preventDefault()}
                  onKeyDown={handleGridKeyDown}
                  onFocus={handleGridFocus}
                  onBlur={handleGridBlur}
                  className="block aspect-[25/15] w-full cursor-crosshair touch-none rounded-lg border bg-canvas-bg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60"
                />
                <div className="flex flex-wrap items-center justify-between gap-3 px-1 pt-3">
                  <p
                    role="status"
                    aria-live="polite"
                    className={cn(
                      "flex-1 basis-64 text-[13.5px]",
                      STATUS_TONES[status.tone]
                    )}
                  >
                    {status.text}
                  </p>
                  <dl className="flex flex-wrap gap-2">
                    {statItems.map((item) => (
                      <div
                        key={item.label}
                        className="flex items-baseline gap-1.5 rounded-lg border bg-secondary/70 px-2.5 py-1.5"
                      >
                        <dt className="text-[11.5px] font-semibold text-muted-foreground">
                          {item.label}
                        </dt>
                        <dd className="font-mono text-[13.5px] font-bold tabular-nums">
                          {item.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </CardContent>
            </Card>
          </section>

          <p className="mt-4 text-[13px] text-muted-foreground">
            Drag on the grid to paint walls. Start a drag on a wall, hold{" "}
            <Kbd>Shift</Kbd>, or right-click to erase. Drag the green{" "}
            <strong className="text-good">S</strong> or rose{" "}
            <strong className="text-bad">G</strong> markers to move them. Focus the
            grid to use <Kbd>↑</Kbd> <Kbd>↓</Kbd> <Kbd>←</Kbd> <Kbd>→</Kbd>,{" "}
            <Kbd>Space</Kbd>, <Kbd>S</Kbd>, and <Kbd>G</Kbd>.
          </p>
        </div>
      </main>

      <footer className="border-t bg-background/60">
        <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-between gap-2 px-4 py-6 text-center text-xs text-muted-foreground sm:flex-row sm:px-6 sm:text-left">
          <p>
            All search code is in <code className="font-mono">logic.js</code> — plain
            JavaScript, no libraries, tested with{" "}
            <code className="font-mono">node --test</code>.
          </p>
          <p className="shrink-0">© 2027 Parth · MIT</p>
        </div>
      </footer>
    </div>
  );
}
