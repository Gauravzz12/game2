// Authored corridor maps — Orc Problem style: carved routes, chokepoints,
// trench pads on the walls. Grid 24x36, cell 20px, playfield 480x720.
export const COLS = 24, ROWS = 36, CELL = 20, GY = 40, W = 480, H = 800;

export const MAPS = [
  {
    id: "meadows", name: "1 · Green Meadows", land: "#7a9a3e", landAlt: "#74923a", dirt: "#8a5f33", dirtAlt: "#835a30", wall: "#4c3a20",
    total: 2600, hpMul: 1, speedMul: 1,
    routes: [{ w: 5, pts: [[4, -1], [4, 8], [18, 8], [18, 16], [5, 16], [5, 25], [16, 25], [16, 36]] }],
    pads: [[[8, 5], [15, 5]], [[8, 11], [15, 11]], [[9, 13], [14, 13]], [[9, 19], [14, 19]], [[8, 22], [13, 22]], [[9, 28], [13, 28]], [[19, 21], [19, 28]], [[2, 19], [2, 24]]],
    blurb: "One winding road. Learn the sweep.",
  },
  {
    id: "desert", name: "2 · Scorched Desert", land: "#c8a862", landAlt: "#c09e58", dirt: "#a87f42", dirtAlt: "#a0763c", wall: "#6e5226",
    total: 4200, hpMul: 1.35, speedMul: 1.08,
    routes: [
      { w: 4.5, pts: [[5, -1], [5, 12], [11, 19], [11, 36]] },
      { w: 4.5, pts: [[19, -1], [19, 12], [13, 19], [13, 36]] },
    ],
    pads: [[[9, 4], [15, 4]], [[9, 9], [15, 9]], [[2, 15], [7, 15]], [[17, 15], [22, 15]], [[7, 23], [7, 30]], [[17, 23], [17, 30]], [[9, 32], [15, 32]]],
    blurb: "Two gates, one throat. Hold the merge.",
  },
  {
    id: "frozen", name: "3 · Frozen Fields", land: "#a8bfc9", landAlt: "#9fb6c2", dirt: "#7e97a6", dirtAlt: "#7590a0", wall: "#4a6070",
    total: 5800, hpMul: 1.8, speedMul: 1.18,
    routes: [{ w: 3.6, pts: [[19, -1], [19, 6], [4, 6], [4, 13], [19, 13], [19, 20], [4, 20], [4, 27], [14, 27], [14, 36]] }],
    pads: [[[8, 3], [15, 3]], [[8, 9.5], [15, 9.5]], [[8, 16.5], [15, 16.5]], [[8, 23.5], [15, 23.5]], [[17, 30], [21, 30]], [[3, 31], [8, 31]]],
    blurb: "Narrow ice lanes. Flames love it here.",
  },
  {
    id: "swamp", name: "4 · Swamp Crossing", land: "#4e6e4a", landAlt: "#486644", dirt: "#6e5a38", dirtAlt: "#665233", wall: "#3a2f1c",
    total: 7600, hpMul: 2.4, speedMul: 1.28,
    routes: [
      { w: 6, pts: [[12, -1], [12, 9]] },
      { w: 3.2, pts: [[12, 9], [5, 15], [5, 22]] },
      { w: 3.2, pts: [[12, 9], [19, 15], [19, 22]] },
      { w: 6, pts: [[5, 22], [12, 27], [12, 36]] },
      { w: 6, pts: [[19, 22], [12, 27]] },
    ],
    pads: [[[4, 5], [8, 5]], [[16, 5], [20, 5]], [[10, 13], [14, 13]], [[10, 18], [14, 18]], [[2, 25], [6, 25]], [[18, 25], [22, 25]], [[8, 31], [10, 31]], [[14, 31], [16, 31]]],
    blurb: "The river splits. Bridges are kill boxes.",
  },
];

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const L2 = dx * dx + dy * dy || 1;
  let t = ((px - ax) * dx + (py - ay) * dy) / L2;
  t = Math.max(0, Math.min(1, t));
  const ex = ax + dx * t - px, ey = ay + dy * t - py;
  return Math.hypot(ex, ey);
}

export function rasterize(map) {
  const corridor = new Uint8Array(COLS * ROWS);
  for (const route of map.routes) {
    for (let i = 0; i < route.pts.length - 1; i++) {
      const [ax, ay] = route.pts[i], [bx, by] = route.pts[i + 1];
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        if (segDist(c + 0.5, r + 0.5, ax, ay, bx, by) < route.w / 2) corridor[r * COLS + c] = 1;
      }
    }
  }
  // flow field BFS from base (bottom corridor cells)
  const dist = new Int32Array(COLS * ROWS).fill(-1);
  const q = [];
  for (let c = 0; c < COLS; c++) {
    const k = (ROWS - 1) * COLS + c;
    if (corridor[k]) { dist[k] = 0; q.push(k); }
  }
  while (q.length) {
    const k = q.shift(), c = k % COLS, r = (k / COLS) | 0;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
      const nk = nr * COLS + nc;
      if (!corridor[nk] || dist[nk] >= 0) continue;
      dist[nk] = dist[k] + 1; q.push(nk);
    }
  }
  // trench slots along pads, skipping corridor cells
  const slots = [];
  for (const [[ax, ay], [bx, by]] of map.pads) {
    const len = Math.hypot(bx - ax, by - ay);
    const n = Math.max(1, Math.round(len / 1.35));
    for (let i = 0; i <= n; i++) {
      const gx = ax + (bx - ax) * i / n, gy = ay + (by - ay) * i / n;
      const c = Math.floor(gx), r = Math.floor(gy);
      if (c < 0 || r < 0 || c >= COLS || r >= ROWS) continue;
      if (corridor[r * COLS + c]) continue;
      const x = gx * CELL, y = GY + gy * CELL;
      if (slots.some((s) => Math.hypot(s.x - x, s.y - y) < 24)) continue;
      slots.push({ x, y, turret: null });
    }
  }
  const spawns = map.routes.filter((rt) => rt.pts[0][1] < 0).map((rt) => ({ x: rt.pts[0][0] * CELL, y: GY - 8 }));
  return { corridor, dist, slots, spawns };
}
