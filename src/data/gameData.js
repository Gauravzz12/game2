// Horde Defense — all design data & balance (see CONTRACT.md for the API).
//
// Conventions the engine can rely on:
//  - World is 1920x1080 in landscape (WORLD_L) or 1080x1920 in portrait (WORLD_P).
//    Routes are full spawn -> exit polylines inside it; orientMap(map, portrait) maps them.
//  - Colors are '#rrggbb' strings (canvas fillStyle / CSS friendly; convert for Phaser Graphics).
//  - Enemy `reward` may be fractional: coins are a float economy, display floored.
//  - wavePlan().boss is a COUNT of boss enemies to spawn that wave (0 = none),
//    and wavePlan().bossId specifies which boss enemy definition to use.
//  - wavePlan().mix excludes bosses and the portal-only golden skeleton.
//  - META_UPGRADES[].perLevel is { effectKey: valuePerLevel }; pct values are
//    percentage points (damagePct: 6 means +6% per level; abilityCdPct: 6 means
//    cooldowns 6% shorter per level).
//  - upgradeCost(weapon, 5) returns Infinity (already max level).
//  - overclockCost(weapon) returns the coin cost for a Level 5 POWER/RAPID spec.

// ---------------------------------------------------------------------------
// WORLD & ORIENTATION — adaptive landscape (1920x1080) & portrait (1080x1920).
// ---------------------------------------------------------------------------

export const WORLD_L = { w: 1920, h: 1080 };
export const WORLD_P = { w: 1080, h: 1920 };

export function orientPoint(x, y, portrait) {
  return portrait ? [Math.round(y), Math.round(x)] : [x, y];
}

function orientCoordList(list) {
  return list.map((entry) => {
    if (Array.isArray(entry) && entry.length >= 2 && typeof entry[0] === 'number' && typeof entry[1] === 'number') {
      const [ox, oy] = orientPoint(entry[0], entry[1], true);
      return entry.length > 2 ? [ox, oy, ...entry.slice(2)] : [ox, oy];
    }
    if (entry && typeof entry === 'object' && entry.x != null && entry.y != null) {
      const [ox, oy] = orientPoint(entry.x, entry.y, true);
      return { ...entry, x: ox, y: oy };
    }
    return entry;
  });
}

export function orientMap(map, portrait) {
  if (!portrait || !map) return map;
  const routes = (map.routes || []).map((route) =>
    Array.isArray(route) ? route.map(([x, y]) => orientPoint(x, y, true)) : route
  );
  const islands = (map.islands || []).map((isl) => {
    if (Array.isArray(isl)) {
      const [ix, iy] = orientPoint(isl[0], isl[1], true);
      return [ix, iy, isl[2]];
    }
    return isl;
  });
  let mechanic = map.mechanic;
  if (mechanic && typeof mechanic === 'object') {
    mechanic = { ...mechanic };
    if (mechanic.x != null && mechanic.y != null) {
      const [mx, my] = orientPoint(mechanic.x, mechanic.y, true);
      mechanic.x = mx;
      mechanic.y = my;
    }
    if (Array.isArray(mechanic.zones)) {
      mechanic.zones = orientCoordList(mechanic.zones);
    }
    if (Array.isArray(mechanic.vents)) {
      mechanic.vents = orientCoordList(mechanic.vents);
    }
    if (Array.isArray(mechanic.bridgeZone)) {
      const [bx, by] = orientPoint(mechanic.bridgeZone[0], mechanic.bridgeZone[1], true);
      mechanic.bridgeZone = mechanic.bridgeZone.length > 2
        ? [bx, by, mechanic.bridgeZone[2], ...mechanic.bridgeZone.slice(3)]
        : [bx, by];
    }
  }
  let graph = map.graph;
  if (graph && Array.isArray(graph.edges)) {
    graph = {
      ...graph,
      edges: graph.edges.map((e) => ({ ...e, pts: e.pts.map(([x, y]) => orientPoint(x, y, true)) })),
    };
  }
  const oriented = { ...map, routes, islands, mechanic, graph };
  if (Array.isArray(map.carveChannels)) {
    oriented.carveChannels = map.carveChannels.map((poly) =>
      Array.isArray(poly) ? poly.map(([x, y]) => orientPoint(x, y, true)) : poly
    );
  }
  if (Array.isArray(map.accentMesaSeeds)) {
    oriented.accentMesaSeeds = map.accentMesaSeeds.map(([x, y]) => orientPoint(x, y, true));
  }
  if (Array.isArray(map.keepPos) && map.keepPos.length >= 2) {
    oriented.keepPos = orientPoint(map.keepPos[0], map.keepPos[1], true);
  }
  if (Array.isArray(map.keepPos2) && map.keepPos2.length >= 2) {
    oriented.keepPos2 = orientPoint(map.keepPos2[0], map.keepPos2[1], true);
  }
  if (Array.isArray(map.widenZones)) {
    oriented.widenZones = map.widenZones.map((zone) => {
      if (!Array.isArray(zone) || zone.length < 2) return zone;
      const [ox, oy] = orientPoint(zone[0], zone[1], true);
      return [ox, oy, ...zone.slice(2)];
    });
  }
  if (Array.isArray(map.terraceBlobs)) {
    oriented.terraceBlobs = map.terraceBlobs.map((blob) => {
      if (!Array.isArray(blob) || blob.length < 4) return blob;
      const [ox, oy] = orientPoint(blob[0], blob[1], true);
      return [ox, oy, blob[3], blob[2], ...blob.slice(4)];
    });
  }
  return oriented;
}

// ---------------------------------------------------------------------------
// SPLINE & VARIABLE-WIDTH CHANNEL HELPERS (Mesa maps)
// ---------------------------------------------------------------------------

export const CHANNEL_BASE_W = 104;

export function channelHalfWidthAt(routeIdx, t, baseW = CHANNEL_BASE_W, widenZones = null, x = 0, y = 0, isCarve = false) {
  let factor = isCarve
    ? Math.max(
      0.88,
      Math.min(1.12, 1 + 0.07 * Math.sin(t * Math.PI * 1.4 + routeIdx * 1.7 + 0.4)),
    )
    : Math.max(
      0.88,
      Math.min(
        1.14,
        1 + 0.10 * Math.sin(t * Math.PI * 2.2 + routeIdx * 1.9 + 0.5)
          + 0.04 * Math.cos(t * Math.PI * 3.8 + routeIdx * 1.1),
      ),
    );
  if (Array.isArray(widenZones)) {
    for (let i = 0; i < widenZones.length; i++) {
      const z = widenZones[i];
      if (!Array.isArray(z) || z.length < 4) continue;
      const [zx, zy, zr, mul] = z;
      if (!zr || zr <= 0) continue;
      const d = Math.hypot(x - zx, y - zy);
      if (d < zr) {
        const w = 0.5 * (1 + Math.cos((Math.PI * d) / zr));
        factor = Math.max(factor, 1 + (mul - 1) * w);
      }
    }
  }
  return (baseW * Math.min(1.24, factor)) * 0.5;
}

export function buildSplineRoute(route, step = 14, routeIdx = 0, baseW = CHANNEL_BASE_W, widenZones = null, isCarve = false) {
  if (!Array.isArray(route) || route.length === 0) return [];
  if (route.length === 1) {
    const [x, y] = route[0];
    return [{
      x, y, tx: 1, ty: 0, nx: 0, ny: 1, t: 0,
      halfW: channelHalfWidthAt(routeIdx, 0, baseW, widenZones, x, y, isCarve),
    }];
  }
  const n = route.length;
  const gp = (i) => route[Math.max(0, Math.min(n - 1, i))];
  const dense = [];
  let cumLen = 0;
  for (let i = 0; i < n - 1; i++) {
    const p0 = gp(i - 1);
    const p1 = gp(i);
    const p2 = gp(i + 1);
    const p3 = gp(i + 2);
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const sub = Math.max(12, Math.ceil(segLen / 3));
    for (let j = i === 0 ? 0 : 1; j <= sub; j++) {
      const u = j / sub;
      const u2 = u * u;
      const u3 = u2 * u;
      const x = 0.5 * (
        2 * p1[0]
        + (-p0[0] + p2[0]) * u
        + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2
        + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3
      );
      const y = 0.5 * (
        2 * p1[1]
        + (-p0[1] + p2[1]) * u
        + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2
        + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3
      );
      if (dense.length > 0) {
        const prev = dense[dense.length - 1];
        cumLen += Math.hypot(x - prev.x, y - prev.y);
      }
      dense.push({ x, y, s: cumLen });
    }
  }
  const totalLen = cumLen;
  const safeStep = Math.max(2, step);
  const count = Math.max(2, Math.round(totalLen / safeStep) + 1);
  const pts = [];
  let di = 0;
  for (let k = 0; k < count; k++) {
    const target = totalLen * (k / (count - 1));
    while (di < dense.length - 2 && dense[di + 1].s < target) di++;
    const a = dense[di];
    const b = dense[di + 1] || a;
    const span = b.s - a.s;
    const f = span > 1e-6 ? Math.max(0, Math.min(1, (target - a.s) / span)) : 0;
    const x = a.x + (b.x - a.x) * f;
    const y = a.y + (b.y - a.y) * f;
    const t = totalLen > 0 ? target / totalLen : 0;
    pts.push({ x, y, t });
  }
  const out = new Array(pts.length);
  for (let k = 0; k < pts.length; k++) {
    const prev = pts[Math.max(0, k - 1)];
    const next = pts[Math.min(pts.length - 1, k + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy);
    const tx = len > 1e-6 ? dx / len : 1;
    const ty = len > 1e-6 ? dy / len : 0;
    const nx = -ty;
    const ny = tx;
    const { x, y, t } = pts[k];
    out[k] = {
      x, y, tx, ty, nx, ny, t,
      halfW: channelHalfWidthAt(routeIdx, t, baseW, widenZones, x, y, isCarve),
    };
  }
  return out;
}

export function distToSplineSamples(samplesList, x, y) {
  if (!Array.isArray(samplesList) || samplesList.length === 0) {
    return { dist: Infinity, signedClearance: Infinity, sample: null };
  }
  const lists = Array.isArray(samplesList[0]) ? samplesList : [samplesList];
  let bestSigned = Infinity;
  let bestDist = Infinity;
  let bestSample = null;
  for (let i = 0; i < lists.length; i++) {
    const arr = lists[i];
    if (!Array.isArray(arr)) continue;
    for (let j = 0; j < arr.length; j++) {
      const s = arr[j];
      const d = Math.hypot(x - s.x, y - s.y);
      const sc = d - s.halfW;
      if (sc < bestSigned) {
        bestSigned = sc;
        bestDist = d;
        bestSample = s;
      }
    }
  }
  return { dist: bestDist, signedClearance: bestSigned, sample: bestSample };
}

// ---------------------------------------------------------------------------
// BIOME_MESA_PALETTES — flat-shaded 6-biome palettes (no gradients, no neon).
// ---------------------------------------------------------------------------

export const BIOME_MESA_PALETTES = {
  // Flat earthy muted mesa palettes (no flat lime, no neon): layered sage/ochre/slate
  // tops, deep contrasting channels, readable horde silhouettes.
  graveyard: {
    wall: '#668246', wallAlt: '#dfd6b8', topInner: '#789454', cliff: '#4b5838', wallDark: '#354028',
    path: '#0a1924', pathEdge: '#152b3b', pathLight: '#102330', accent: '#f2ebd6', decor: '#576f3f',
    horde: '#f5f1e2',
  },
  desert: {
    wall: '#d88236', wallAlt: '#ebd082', topInner: '#e69b48', cliff: '#9e4a22', wallDark: '#753314',
    path: '#0f182c', pathEdge: '#1a2842', pathLight: '#15223a', accent: '#45b8ac', decor: '#b87f28',
    horde: '#f7f2df',
  },
  undersea: {
    wall: '#2b9484', wallAlt: '#8ad4c4', topInner: '#3ba896', cliff: '#164d47', wallDark: '#0e3733',
    path: '#081526', pathEdge: '#122840', pathLight: '#0d2034', accent: '#d8766e', decor: '#378a7c',
    horde: '#ffd9ec',
  },
  volcano: {
    wall: '#d49a28', wallAlt: '#e4b84a', topInner: '#e2ab38', cliff: '#7a5216', wallDark: '#593b0e',
    path: '#12122a', pathEdge: '#1f1e3f', pathLight: '#181834', accent: '#e8c04e', decor: '#964e24',
    horde: '#e85a9c',
  },
  tundra: {
    wall: '#b4cddc', wallAlt: '#e2edf2', topInner: '#cddfe8', cliff: '#5e7d90', wallDark: '#456072',
    path: '#112232', pathEdge: '#1c344a', pathLight: '#162b3e', accent: '#3e7a56', decor: '#9cb5c2',
    horde: '#de4d6c',
  },
  jungle: {
    wall: '#b8547e', wallAlt: '#d67ca2', topInner: '#c8648e', cliff: '#6e284c', wallDark: '#501a36',
    path: '#170d26', pathEdge: '#26183d', pathLight: '#1f1232', accent: '#d97090', decor: '#4d8238',
    horde: '#78d45a',
  },
};

// ---------------------------------------------------------------------------
// BIOME_ENV_CONFIG & MAP_ENV_OVERRIDES — data-driven mesa environment config
// (strata, surface texture, small mesa-top props, gate portals, keep apron,
//  and pooled ambient particles / flicker / shimmer / banners).
// ---------------------------------------------------------------------------

export const BIOME_ENV_CONFIG = {
  graveyard: {
    strata: { b1: 0.12, b2: -0.04, b3: -0.22, foot: -0.38, rimHighlight: '#aec282', rimAlpha: 0.56, shadowAlpha: 0.34 },
    surface: { pattern: 'grass_slabs', density: 1.25, toneA: '#58743c', toneB: '#8ca868', slab: '#96998a', alpha: 0.34 },
    props: [
      { type: 'dead_tree',   count: 5, minGap: 155, scale: 0.54, clearance: 34 },
      { type: 'gravestone',  count: 9, minGap: 105, scale: 0.52, clearance: 30 },
      { type: 'ruin_pillar', count: 4, minGap: 165, scale: 0.56, clearance: 34 },
      { type: 'lantern',     count: 5, minGap: 165, scale: 0.62, clearance: 32 },
      { type: 'banner',      count: 3, minGap: 210, scale: 0.62, clearance: 34 },
      { type: 'rock',        count: 8, minGap: 100, scale: 0.54, clearance: 28 },
      { type: 'bones',       count: 6, minGap: 120, scale: 0.56, clearance: 30 },
    ],
    gate: { style: 'crypt', stone: '#767a70', stoneHi: '#9ca094', trim: '#54584e', glow: '#d8e4b8', dust: '#a8b098' },
    keepDecor: { apron: '#7f8476', apronRim: '#54594e', fence: '#524436', brazier: '#484a48', flame: '#f0a842', banner: '#a83c2c', bannerTrim: '#e2bc5a' },
    ambient: { kind: 'fireflies_mist', color: '#e6f0a8', colorAlt: '#d4e2d8', count: 18, shimmer: '#7ea8b4', torchGlow: '#f2b856', flag: '#a83c2c', flagTrim: '#e2bc5a' },
  },
  desert: {
    strata: { b1: 0.10, b2: -0.05, b3: -0.22, foot: -0.38, rimHighlight: '#f0c878', rimAlpha: 0.56, shadowAlpha: 0.36 },
    surface: { pattern: 'sand_ripples', density: 1.2, toneA: '#c47228', toneB: '#f2c468', slab: '#c89854', alpha: 0.32 },
    props: [
      { type: 'cactus',      count: 10, minGap: 105, scale: 0.62, clearance: 30 },
      { type: 'rock',        count: 8,  minGap: 105, scale: 0.55, clearance: 28 },
      { type: 'ruin_pillar', count: 4,  minGap: 160, scale: 0.56, clearance: 34 },
      { type: 'torch',       count: 5,  minGap: 170, scale: 0.62, clearance: 32 },
      { type: 'banner',      count: 3,  minGap: 210, scale: 0.62, clearance: 34 },
      { type: 'bones',       count: 6,  minGap: 120, scale: 0.55, clearance: 30 },
    ],
    gate: { style: 'sandstone', stone: '#b0844a', stoneHi: '#d4a86a', trim: '#7a562a', glow: '#f4c86a', dust: '#d8aa64' },
    keepDecor: { apron: '#b8945c', apronRim: '#7e6036', fence: '#6e4e2a', brazier: '#5a4430', flame: '#f2a43c', banner: '#c45828', bannerTrim: '#f2d478' },
    ambient: { kind: 'sand', color: '#f4d284', colorAlt: '#e0a04c', count: 22, shimmer: '#7ea4c0', torchGlow: '#f4ae48', flag: '#c45828', flagTrim: '#f2d478' },
  },
  undersea: {
    strata: { b1: 0.12, b2: -0.04, b3: -0.22, foot: -0.38, rimHighlight: '#7ed4c4', rimAlpha: 0.52, shadowAlpha: 0.36 },
    surface: { pattern: 'coral_sand', density: 1.2, toneA: '#1f7c6e', toneB: '#62ccb6', slab: '#428a7e', alpha: 0.32 },
    props: [
      { type: 'coral',       count: 9, minGap: 110, scale: 0.56, clearance: 30 },
      { type: 'shell',       count: 6, minGap: 120, scale: 0.48, clearance: 30 },
      { type: 'ruin_pillar', count: 4, minGap: 165, scale: 0.55, clearance: 34 },
      { type: 'lantern',     count: 5, minGap: 170, scale: 0.62, clearance: 32 },
      { type: 'crystal',     count: 6, minGap: 140, scale: 0.48, clearance: 30 },
      { type: 'rock',        count: 7, minGap: 105, scale: 0.52, clearance: 28 },
    ],
    gate: { style: 'reef', stone: '#3b646a', stoneHi: '#5a8a90', trim: '#224248', glow: '#84e0d8', dust: '#74c2bc' },
    keepDecor: { apron: '#4c7678', apronRim: '#284a4e', fence: '#524030', brazier: '#3c5458', flame: '#7ee6dc', banner: '#d86c64', bannerTrim: '#f0e2be' },
    ambient: { kind: 'bubbles', color: '#a8ece6', colorAlt: '#e4faf8', count: 20, shimmer: '#72d2cc', torchGlow: '#7ae0d6', flag: '#d86c64', flagTrim: '#f0e2be' },
  },
  volcano: {
    strata: { b1: 0.10, b2: -0.04, b3: -0.24, foot: -0.40, rimHighlight: '#ffe278', rimAlpha: 0.52, shadowAlpha: 0.36 },
    surface: { pattern: 'ash_cracks', density: 1.0, toneA: '#b87616', toneB: '#4a3624', slab: '#6e5226', alpha: 0.28 },
    props: [
      { type: 'obsidian',    count: 5, minGap: 150, scale: 0.54, clearance: 36 },
      { type: 'torch',       count: 4, minGap: 185, scale: 0.64, clearance: 36 },
      { type: 'ruin_pillar', count: 3, minGap: 195, scale: 0.55, clearance: 38 },
      { type: 'rock',        count: 5, minGap: 125, scale: 0.55, clearance: 32 },
      { type: 'crystal',     count: 4, minGap: 170, scale: 0.48, clearance: 34 },
      { type: 'bones',       count: 4, minGap: 150, scale: 0.54, clearance: 34 },
      { type: 'banner',      count: 2, minGap: 245, scale: 0.62, clearance: 38 },
    ],
    gate: { style: 'basalt', stone: '#3c3234', stoneHi: '#5a4c4e', trim: '#221a1c', glow: '#f4a23c', dust: '#a87848' },
    keepDecor: { apron: '#58483c', apronRim: '#342822', fence: '#3c302c', brazier: '#2c2424', flame: '#f29a34', banner: '#b83c24', bannerTrim: '#f2cc4b' },
    ambient: { kind: 'embers', color: '#f49a38', colorAlt: '#f8d676', count: 24, shimmer: '#c27a46', torchGlow: '#f4a03c', flag: '#b83c24', flagTrim: '#f2cc4b' },
  },
  tundra: {
    strata: { b1: 0.10, b2: -0.02, b3: -0.20, foot: -0.36, rimHighlight: '#f6fcff', rimAlpha: 0.62, shadowAlpha: 0.30 },
    surface: { pattern: 'snow_drifts', density: 1.0, toneA: '#9ebccb', toneB: '#f4fafc', slab: '#8ea8b8', alpha: 0.32 },
    props: [
      { type: 'snow_pine',   count: 6, minGap: 145, scale: 0.55, clearance: 36 },
      { type: 'crystal',     count: 5, minGap: 140, scale: 0.50, clearance: 34 },
      { type: 'ruin_pillar', count: 3, minGap: 195, scale: 0.55, clearance: 38 },
      { type: 'torch',       count: 4, minGap: 195, scale: 0.62, clearance: 36 },
      { type: 'rock',        count: 5, minGap: 125, scale: 0.52, clearance: 32 },
      { type: 'banner',      count: 2, minGap: 245, scale: 0.62, clearance: 38 },
    ],
    gate: { style: 'glacier', stone: '#647e8e', stoneHi: '#96b4c6', trim: '#3e5462', glow: '#b4e8f4', dust: '#d4ebf4' },
    keepDecor: { apron: '#849ca8', apronRim: '#4f6878', fence: '#564638', brazier: '#42525c', flame: '#f0b652', banner: '#3e6f56', bannerTrim: '#e6f2f6' },
    ambient: { kind: 'snow', color: '#eef7fa', colorAlt: '#c4e0ec', count: 26, shimmer: '#9cc4d8', torchGlow: '#f2ba5a', flag: '#3e6f56', flagTrim: '#e6f2f6' },
  },
  jungle: {
    strata: { b1: 0.08, b2: -0.04, b3: -0.22, foot: -0.38, rimHighlight: '#ff9ece', rimAlpha: 0.48, shadowAlpha: 0.34 },
    surface: { pattern: 'moss_slabs', density: 1.0, toneA: '#c63b7e', toneB: '#ff8cc2', slab: '#b65484', alpha: 0.26 },
    props: [
      { type: 'palm',        count: 5, minGap: 160, scale: 0.55, clearance: 38 },
      { type: 'ruin_pillar', count: 3, minGap: 185, scale: 0.56, clearance: 38 },
      { type: 'hibiscus',    count: 5, minGap: 130, scale: 0.54, clearance: 34 },
      { type: 'torch',       count: 4, minGap: 195, scale: 0.62, clearance: 36 },
      { type: 'crystal',     count: 3, minGap: 180, scale: 0.48, clearance: 34 },
      { type: 'rock',        count: 4, minGap: 130, scale: 0.52, clearance: 32 },
      { type: 'banner',      count: 2, minGap: 245, scale: 0.62, clearance: 38 },
    ],
    gate: { style: 'temple', stone: '#685862', stoneHi: '#927c88', trim: '#42363e', glow: '#f4c868', dust: '#c898b2' },
    keepDecor: { apron: '#78626e', apronRim: '#4a3842', fence: '#5c422c', brazier: '#4c3e44', flame: '#f2b84c', banner: '#4a8e38', bannerTrim: '#f2d478' },
    ambient: { kind: 'petals', color: '#ffd4e8', colorAlt: '#a6e478', count: 22, shimmer: '#b876a8', torchGlow: '#f2ba58', flag: '#4a8e38', flagTrim: '#f2d478' },
  },
};

export const MAP_ENV_OVERRIDES = {
  'flooded-crypts': {
    surface: { pattern: 'moss_slabs', density: 1.0, toneA: '#5c8c48', toneB: '#8ec46a', slab: '#7e8a84', alpha: 0.30 },
    props: [
      { type: 'ruin_pillar', count: 4, minGap: 160, scale: 0.56, clearance: 38 },
      { type: 'gravestone',  count: 5, minGap: 125, scale: 0.50, clearance: 34 },
      { type: 'lantern',     count: 4, minGap: 185, scale: 0.62, clearance: 36 },
      { type: 'bones',       count: 5, minGap: 130, scale: 0.56, clearance: 34 },
      { type: 'dead_tree',   count: 2, minGap: 220, scale: 0.50, clearance: 38 },
      { type: 'rock',        count: 4, minGap: 130, scale: 0.54, clearance: 32 },
    ],
    gate: { style: 'crypt', stone: '#627274', stoneHi: '#869a9c', trim: '#3e4c4e', glow: '#9ad8e4', dust: '#8ca8ae' },
    keepDecor: { apron: '#6c7c7e', apronRim: '#425052', fence: '#444a4c', brazier: '#3a4648', flame: '#92dce6', banner: '#366884', bannerTrim: '#d8e6e8' },
    ambient: { kind: 'wisps_mist', color: '#b4e4ec', colorAlt: '#d4ecea', count: 20, shimmer: '#7cc4d4', torchGlow: '#92dce6', flag: '#366884', flagTrim: '#d8e6e8' },
  },
  'sunken-galleon': {
    props: [
      { type: 'hull_rib',    count: 4, minGap: 170, scale: 0.55, clearance: 38 },
      { type: 'coral',       count: 6, minGap: 130, scale: 0.55, clearance: 34 },
      { type: 'lantern',     count: 4, minGap: 185, scale: 0.62, clearance: 36 },
      { type: 'banner',      count: 3, minGap: 210, scale: 0.62, clearance: 38 },
      { type: 'shell',       count: 4, minGap: 145, scale: 0.48, clearance: 34 },
      { type: 'rock',        count: 4, minGap: 130, scale: 0.52, clearance: 32 },
    ],
    gate: { style: 'reef', stone: '#5e4c3a', stoneHi: '#846c52', trim: '#382c20', glow: '#f0bc68', dust: '#88b4b0' },
    keepDecor: { apron: '#6c5a46', apronRim: '#443628', fence: '#5c422c', brazier: '#4e3c2c', flame: '#f0b652', banner: '#b84232', bannerTrim: '#f0d898' },
    ambient: { kind: 'bubbles', color: '#b6ece8', colorAlt: '#f4d498', count: 20, shimmer: '#7ec8c6', torchGlow: '#f0bc68', flag: '#b84232', flagTrim: '#f0d898' },
  },
  'hollow-bell': {
    props: [
      { type: 'ruin_pillar', count: 4, minGap: 160, scale: 0.56, clearance: 38 },
      { type: 'gravestone',  count: 5, minGap: 125, scale: 0.50, clearance: 34 },
      { type: 'lantern',     count: 4, minGap: 185, scale: 0.62, clearance: 36 },
      { type: 'banner',      count: 3, minGap: 210, scale: 0.62, clearance: 38 },
      { type: 'dead_tree',   count: 2, minGap: 215, scale: 0.50, clearance: 38 },
      { type: 'rock',        count: 4, minGap: 130, scale: 0.52, clearance: 32 },
    ],
    gate: { style: 'crypt', stone: '#76707c', stoneHi: '#9c96a4', trim: '#4e4854', glow: '#d2b4f4', dust: '#a89cb4' },
    keepDecor: { apron: '#7c7884', apronRim: '#4e4a56', fence: '#4a424e', brazier: '#443e4a', flame: '#d8b4f4', banner: '#6c42a8', bannerTrim: '#f0d278' },
    ambient: { kind: 'wisps_mist', color: '#dac2f8', colorAlt: '#f2e4b0', count: 20, shimmer: '#9a84bc', torchGlow: '#d8b4f4', flag: '#6c42a8', flagTrim: '#f0d278' },
  },
  'sunken-king': {
    props: [
      { type: 'obsidian',    count: 6, minGap: 145, scale: 0.56, clearance: 36 },
      { type: 'ruin_pillar', count: 3, minGap: 185, scale: 0.56, clearance: 38 },
      { type: 'torch',       count: 5, minGap: 175, scale: 0.64, clearance: 36 },
      { type: 'banner',      count: 3, minGap: 205, scale: 0.62, clearance: 38 },
      { type: 'bones',       count: 4, minGap: 145, scale: 0.55, clearance: 34 },
      { type: 'crystal',     count: 4, minGap: 160, scale: 0.50, clearance: 34 },
    ],
    gate: { style: 'basalt', stone: '#32282a', stoneHi: '#524244', trim: '#1a1214', glow: '#f26a3c', dust: '#985c48' },
    keepDecor: { apron: '#4e3c36', apronRim: '#2a1e1a', fence: '#342624', brazier: '#261c1c', flame: '#f26e38', banner: '#9c2620', bannerTrim: '#f2cc4b' },
    ambient: { kind: 'embers', color: '#f26a38', colorAlt: '#f6c858', count: 26, shimmer: '#c46444', torchGlow: '#f2783c', flag: '#9c2620', flagTrim: '#f2cc4b' },
  },
  'archipelago-isles': {
    strata: { b1: 0.08, b2: -0.05, b3: -0.20, foot: -0.34, rimHighlight: '#f0e2b8', rimAlpha: 0.58, shadowAlpha: 0.28 },
    surface: { pattern: 'grass_slabs', density: 0.9, toneA: '#649654', toneB: '#92be78', slab: '#c8b684', alpha: 0.24 },
    props: [
      { type: 'palm',       count: 7, minGap: 135, scale: 0.54, clearance: 36 },
      { type: 'shell',      count: 5, minGap: 140, scale: 0.48, clearance: 32 },
      { type: 'lantern',    count: 4, minGap: 195, scale: 0.62, clearance: 36 },
      { type: 'rock',       count: 5, minGap: 130, scale: 0.52, clearance: 32 },
      { type: 'banner',     count: 2, minGap: 240, scale: 0.62, clearance: 38 },
    ],
    gate: { style: 'reef', stone: '#6e5c48', stoneHi: '#968064', trim: '#46382a', glow: '#f0d484', dust: '#a8d4d0' },
    keepDecor: { apron: '#9c8c6e', apronRim: '#625640', fence: '#5c4630', brazier: '#484038', flame: '#f2b84c', banner: '#2c6e82', bannerTrim: '#f0e2b8' },
    ambient: { kind: 'bubbles', color: '#bce8e4', colorAlt: '#eef8f6', count: 18, shimmer: '#6eb4c0', torchGlow: '#f2c464', flag: '#2c6e82', flagTrim: '#f0e2b8' },
  },
  'whispering-woods': {
    strata: { b1: 0.06, b2: -0.06, b3: -0.20, foot: -0.34, rimHighlight: '#a8c878', rimAlpha: 0.44, shadowAlpha: 0.30 },
    surface: { pattern: 'grass_slabs', density: 1.0, toneA: '#6e8c48', toneB: '#9eb86e', slab: '#7a6a52', alpha: 0.26 },
    props: [
      { type: 'stump',      count: 6, minGap: 130, scale: 0.60, clearance: 34 },
      { type: 'rock',       count: 5, minGap: 130, scale: 0.52, clearance: 32 },
      { type: 'lantern',    count: 4, minGap: 195, scale: 0.62, clearance: 36 },
      { type: 'banner',     count: 2, minGap: 240, scale: 0.62, clearance: 38 },
      { type: 'dead_tree',  count: 2, minGap: 220, scale: 0.48, clearance: 38 },
    ],
    gate: { style: 'temple', stone: '#5e5042', stoneHi: '#82705c', trim: '#382e24', glow: '#e8c46a', dust: '#988868' },
    keepDecor: { apron: '#7c6e58', apronRim: '#4c4234', fence: '#543c28', brazier: '#423830', flame: '#f0a842', banner: '#3c6e38', bannerTrim: '#e8cc70' },
    ambient: { kind: 'fireflies_mist', color: '#e4f09c', colorAlt: '#c4e0a8', count: 20, shimmer: '#789860', torchGlow: '#f2b852', flag: '#3c6e38', flagTrim: '#e8cc70' },
  },
  'old-quarter': {
    strata: { b1: 0.08, b2: -0.04, b3: -0.18, foot: -0.32, rimHighlight: '#d89a78', rimAlpha: 0.48, shadowAlpha: 0.36 },
    surface: { pattern: 'roof_tiles', density: 1.0, toneA: '#9e6244', toneB: '#c88866', slab: '#746860', alpha: 0.28 },
    props: [
      { type: 'chimney',    count: 6, minGap: 140, scale: 0.62, clearance: 34 },
      { type: 'skylight',   count: 5, minGap: 145, scale: 0.58, clearance: 34 },
      { type: 'lantern',    count: 5, minGap: 175, scale: 0.62, clearance: 36 },
      { type: 'banner',     count: 3, minGap: 220, scale: 0.62, clearance: 38 },
    ],
    gate: { style: 'crypt', stone: '#68625c', stoneHi: '#8e867e', trim: '#3e3a36', glow: '#f0be64', dust: '#9c9288' },
    keepDecor: { apron: '#746c64', apronRim: '#48423c', fence: '#4a3c32', brazier: '#3c3634', flame: '#f0a842', banner: '#9e382a', bannerTrim: '#e8c86e' },
    ambient: { kind: 'embers', color: '#f0be64', colorAlt: '#d8c8b0', count: 16, shimmer: '#8a8078', torchGlow: '#f2b856', flag: '#9e382a', flagTrim: '#e8c86e' },
  },
  'shattered-lake': {
    strata: { b1: 0.10, b2: -0.02, b3: -0.18, foot: -0.34, rimHighlight: '#f4fbff', rimAlpha: 0.64, shadowAlpha: 0.32 },
    surface: { pattern: 'snow_drifts', density: 1.0, toneA: '#b4d0e0', toneB: '#f4fafc', slab: '#8eb2c8', alpha: 0.32 },
    props: [
      { type: 'crystal',    count: 6, minGap: 135, scale: 0.52, clearance: 34 },
      { type: 'snow_pine',  count: 5, minGap: 155, scale: 0.54, clearance: 36 },
      { type: 'lantern',    count: 4, minGap: 190, scale: 0.62, clearance: 36 },
      { type: 'rock',       count: 5, minGap: 130, scale: 0.52, clearance: 32 },
      { type: 'banner',     count: 2, minGap: 245, scale: 0.62, clearance: 38 },
    ],
    gate: { style: 'glacier', stone: '#58788c', stoneHi: '#8cb2c8', trim: '#344c5c', glow: '#a8e4f6', dust: '#d0ecf6' },
    keepDecor: { apron: '#84a0b2', apronRim: '#4a6678', fence: '#4e4842', brazier: '#3c505e', flame: '#f0be58', banner: '#2e5e80', bannerTrim: '#eef6fa' },
    ambient: { kind: 'snow', color: '#eef7fa', colorAlt: '#b8dcf0', count: 24, shimmer: '#8ec2dc', torchGlow: '#f2be58', flag: '#2e5e80', flagTrim: '#eef6fa' },
  },
};

export function envConfigFor(map) {
  const m = typeof map === 'string' ? MAPS.find((x) => x.id === map) : map;
  const biome = String(m?.biome || 'graveyard').toLowerCase();
  const base = BIOME_ENV_CONFIG[biome] || BIOME_ENV_CONFIG.graveyard;
  const ov = m?.id ? MAP_ENV_OVERRIDES[m.id] : null;
  if (!ov) return base;
  return {
    strata:    { ...base.strata,    ...(ov.strata || {}) },
    surface:   { ...base.surface,   ...(ov.surface || {}) },
    props:     ov.props || base.props,
    gate:      { ...base.gate,      ...(ov.gate || {}) },
    keepDecor: { ...base.keepDecor, ...(ov.keepDecor || {}) },
    ambient:   { ...base.ambient,   ...(ov.ambient || {}) },
  };
}

// ---------------------------------------------------------------------------
// MAP_GOBLINS — per-map goblin distinction: body color family + a 1-2px
// marking baked into the patch texture, readable at river scale.
// body = main patch color, mark = accessory color, markType = shape drawn
// on the head/body (cap, hood, fin, band, stripe, leaf, dot, horns).
// ---------------------------------------------------------------------------

export const MAP_GOBLINS = {
  'boot-hill':        { body: '#f5f1e2', mark: '#5d7d44', markType: 'cap',    label: 'Bone-white goblins, moss caps' },
  'abyssal-reef':     { body: '#ffd9ec', mark: '#1b8fa8', markType: 'fin',    label: 'Pink goblins, teal fins' },
  'ember-caldera':    { body: '#ec1c9c', mark: '#2b1408', markType: 'cap',    label: 'Magenta goblins, char-black caps' },
  'flooded-crypts':   { body: '#e8f4f2', mark: '#2e6f8e', markType: 'hood',   label: 'Pale drowned goblins, blue hoods' },
  'sunken-galleon':   { body: '#ffe9c9', mark: '#c94f38', markType: 'stripe', label: 'Sail-cream goblins, red stripes' },
  'frostbite-glacier':{ body: '#e5486c', mark: '#bfe8ff', markType: 'dot',    label: 'Rose goblins, ice-blue dots' },
  'overgrown-ziggurat':{ body: '#4fe03a', mark: '#14532d', markType: 'leaf',  label: 'Green goblins, dark leaf tufts' },
  'scorched-dunes':   { body: '#f7f2df', mark: '#d97b29', markType: 'hood',   label: 'Sand-white goblins, sun hoods' },
  'hollow-bell':      { body: '#e6dcff', mark: '#6d3bbf', markType: 'band',   label: 'Violet-pale goblins, purple bands' },
  'sunken-king':      { body: '#ff5a3c', mark: '#1a0d0d', markType: 'horns',  label: 'Ember-red goblins, black horns' },
  'archipelago-isles':{ body: '#eef7f4', mark: '#1f4e6b', markType: 'cap',    label: 'Seafoam goblins, navy sailor caps' },
  'whispering-woods': { body: '#e8d8b8', mark: '#2f7a38', markType: 'hood',   label: 'Bark-tan goblins, fern hoods' },
  'old-quarter':      { body: '#f0e8d8', mark: '#b83c2c', markType: 'band',   label: 'Soot-cream goblins, brick bands' },
  'shattered-lake':   { body: '#f6c25b', mark: '#1f4a78', markType: 'stripe', label: 'Amber goblins, navy frost stripes' },
  'twin-bastion':     { body: '#eef2dc', mark: '#3d6e4a', markType: 'cap',    label: 'Chalk goblins, forest siege caps' },
  'split-caldera':    { body: '#ff6eb4', mark: '#2a120a', markType: 'horns',  label: 'Cinder-pink goblins, basalt horns' },
};

export function goblinStyleFor(map) {
  const m = typeof map === 'string' ? MAPS.find((x) => x.id === map) : map;
  return MAP_GOBLINS[m?.id] || MAP_GOBLINS['boot-hill'];
}

// ---------------------------------------------------------------------------
// MAP_BOSSES — unnamed big goblins: same horde creature, bigger in
// proportion to power + different color per map. No names, no banners.
// Both ALWAYS arrive embedded in an escort swarm.
// ability: summon (calls escort goblins to its gate), charge (speed burst),
// shield (periodic damage shield), regen (heals over time).
// tint = big distinctive patch color; leak: mini 10, boss 25 (integer).
// ---------------------------------------------------------------------------

export const MAP_BOSSES = {
  'boot-hill':         { mini: { ability: 'summon', tint: 0x8a9a5b }, boss: { ability: 'summon', tint: 0xf2b81e } },
  'abyssal-reef':      { mini: { ability: 'shield', tint: 0x1b8fa8 }, boss: { ability: 'charge', tint: 0x2e6f8e } },
  'ember-caldera':     { mini: { ability: 'charge', tint: 0xd94f1e }, boss: { ability: 'regen', tint: 0xff5a3c } },
  'flooded-crypts':    { mini: { ability: 'regen', tint: 0x5b8a72 }, boss: { ability: 'summon', tint: 0x3a7ca5 } },
  'sunken-galleon':    { mini: { ability: 'summon', tint: 0xc94f38 }, boss: { ability: 'charge', tint: 0x8e2f22 } },
  'frostbite-glacier': { mini: { ability: 'charge', tint: 0x9fd4e8 }, boss: { ability: 'shield', tint: 0xd6f0ff } },
  'overgrown-ziggurat':{ mini: { ability: 'regen', tint: 0x2e7d32 }, boss: { ability: 'shield', tint: 0x1fae6b } },
  'scorched-dunes':    { mini: { ability: 'charge', tint: 0xd97b29 }, boss: { ability: 'summon', tint: 0xe8b13c } },
  'hollow-bell':       { mini: { ability: 'shield', tint: 0x6d3bbf }, boss: { ability: 'regen', tint: 0x9a6bff } },
  'sunken-king':       { mini: { ability: 'summon', tint: 0x4a2020 }, boss: { ability: 'shield', tint: 0x1a0d0d } },
  'archipelago-isles': { mini: { ability: 'shield', tint: 0x2a7b8c }, boss: { ability: 'summon', tint: 0x164a5e } },
  'whispering-woods':  { mini: { ability: 'regen', tint: 0x4b7d36 },  boss: { ability: 'charge', tint: 0x2a521e } },
  'old-quarter':       { mini: { ability: 'shield', tint: 0x7c4836 }, boss: { ability: 'summon', tint: 0xb83c2c } },
  'shattered-lake':    { mini: { ability: 'charge', tint: 0x4e8eb5 }, boss: { ability: 'shield', tint: 0x8ed0e8 } },
  'twin-bastion':      { mini: { ability: 'summon', tint: 0x5c8c4a }, boss: { ability: 'shield', tint: 0xe6b83c } },
  'split-caldera':     { mini: { ability: 'charge', tint: 0xd94f1e }, boss: { ability: 'regen',  tint: 0xff4630 } },
};

export function bossStyleFor(map) {
  const m = typeof map === 'string' ? MAPS.find((x) => x.id === map) : map;
  return MAP_BOSSES[m?.id] || MAP_BOSSES['boot-hill'];
}

// ---------------------------------------------------------------------------
// MAPS — 10 multi-biome realms across 6 biomes, each with a unique mechanic.
// All 10 realms use organic flat-shaded mesa layouts (mesaMode: true).
// ---------------------------------------------------------------------------


// ---------------------------------------------------------------------------
// DISTINCT MAP LAYOUTS — hand-designed route graphs, one identity per map.
// Designed in PORTRAIT space (1080x1920), stored in landscape coords
// (swap x/y; orientMap transposes back for portrait). Every graph is a DAG
// directed toward the keep: gates -> forks/merges -> keep, no cycles.
// ---------------------------------------------------------------------------

// Edge tuple: [id, from, to, portraitPts, weight?]
const MAP_LAYOUTS = [
  { // 0 Boot Hill — Twin-Gate Braid: twin top gates -> upper twin splits -> 3-way graveyard island braid -> Bell flood basin -> lower 3-way crypt braid -> last-stand funnel
    identity: 'Twin-Gate Braid', channelW: 104, keep: [540, 1820],
    spawns: ['gateA', 'gateB'],
    edges: [
      ['gateA', 'gateA', 'ua', [[160, -80], [160, 145], [220, 260]]],
      ['gateB', 'gateB', 'ub', [[920, -80], [920, 145], [860, 260]]],
      ['ua-um', 'ua', 'um', [[220, 260], [370, 320], [540, 360]]],
      ['ub-um', 'ub', 'um', [[860, 260], [710, 320], [540, 360]]],
      ['ua-l1', 'ua', 'l1', [[220, 260], [125, 455], [140, 660]]],
      ['ub-r1', 'ub', 'r1', [[860, 260], [955, 455], [940, 660]]],
      ['um-l1', 'um', 'l1', [[540, 360], [340, 480], [140, 660]]],
      ['um-c1', 'um', 'c1', [[540, 360], [510, 515], [540, 650]]],
      ['um-r1', 'um', 'r1', [[540, 360], [740, 480], [940, 660]]],
      ['l1-ml', 'l1', 'ml', [[140, 660], [160, 815], [320, 895]]],
      ['c1-ml', 'c1', 'ml', [[540, 650], [435, 790], [320, 895]]],
      ['c1-mr', 'c1', 'mr', [[540, 650], [645, 790], [760, 895]]],
      ['r1-mr', 'r1', 'mr', [[940, 660], [920, 815], [760, 895]]],
      ['ml-bell', 'ml', 'bell', [[320, 895], [420, 985], [540, 1040]]],
      ['mr-bell', 'mr', 'bell', [[760, 895], [660, 985], [540, 1040]]],
      ['bell-l2', 'bell', 'l2', [[540, 1040], [310, 1110], [150, 1280]]],
      ['bell-c2', 'bell', 'c2', [[540, 1040], [570, 1165], [540, 1295]]],
      ['bell-r2', 'bell', 'r2', [[540, 1040], [770, 1110], [930, 1280]]],
      ['l2-bl', 'l2', 'bl', [[150, 1280], [190, 1455], [350, 1525]]],
      ['c2-bl', 'c2', 'bl', [[540, 1295], [450, 1425], [350, 1525]]],
      ['c2-br', 'c2', 'br', [[540, 1295], [630, 1425], [730, 1525]]],
      ['r2-br', 'r2', 'br', [[930, 1280], [890, 1455], [730, 1525]]],
      ['bl-low', 'bl', 'low', [[350, 1525], [445, 1615], [540, 1665]]],
      ['br-low', 'br', 'low', [[730, 1525], [635, 1615], [540, 1665]]],
      ['low-keep', 'low', 'keep', [[540, 1665], [540, 1750], [540, 1820]]],
    ],
    widen: [[540, 360, 145, 1.22], [540, 1040, 160, 1.24], [320, 895, 125, 1.16], [760, 895, 125, 1.16], [540, 1665, 140, 1.18]],
    carve: [[[-40, 975], [85, 1005]], [[1120, 975], [995, 1005]]],
  },
  { // 1 Abyssal Reef — Tidal Maelstrom: 2 top mouths + twin side ambush trenches -> double-braided reef archipelago wrapping central Keep -> south flood basin -> twin-guard funnel
    identity: 'Tidal Maelstrom', channelW: 106, keep: [540, 960],
    spawns: ['gateA', 'gateB', 'gateC', 'gateD'],
    edges: [
      ['gateA', 'gateA', 'nw', [[165, -80], [175, 165], [220, 340]]],
      ['gateB', 'gateB', 'n', [[540, -80], [540, 140], [540, 260]]],
      ['gateC', 'gateC', 'ne', [[1160, 330], [1005, 335], [860, 340]], 0.78],
      ['gateD', 'gateD', 'nw', [[-80, 330], [75, 335], [220, 340]], 0.68],
      ['n-nw', 'n', 'nw', [[540, 260], [380, 285], [220, 340]]],
      ['n-ne', 'n', 'ne', [[540, 260], [700, 285], [860, 340]]],
      ['nw-wout', 'nw', 'wm', [[220, 340], [115, 595], [135, 860], [190, 960]]],
      ['nw-win', 'nw', 'wm', [[220, 340], [365, 560], [345, 795], [190, 960]]],
      ['ne-eout', 'ne', 'em', [[860, 340], [965, 595], [945, 860], [890, 960]]],
      ['ne-ein', 'ne', 'em', [[860, 340], [715, 560], [735, 795], [890, 960]]],
      ['wm-swout', 'wm', 'sw', [[190, 960], [115, 1185], [160, 1385], [305, 1495]]],
      ['wm-swin', 'wm', 'sw', [[190, 960], [360, 1140], [365, 1335], [305, 1495]]],
      ['em-seout', 'em', 'se', [[890, 960], [965, 1185], [920, 1385], [775, 1495]]],
      ['em-sein', 'em', 'se', [[890, 960], [720, 1140], [715, 1335], [775, 1495]]],
      ['sw-s', 'sw', 's', [[305, 1495], [410, 1615], [540, 1660]]],
      ['se-s', 'se', 's', [[775, 1495], [670, 1615], [540, 1660]]],
      ['s-kl', 's', 'kneck', [[540, 1660], [405, 1485], [435, 1275], [540, 1165]]],
      ['s-kr', 's', 'kneck', [[540, 1660], [675, 1485], [645, 1275], [540, 1165]]],
      ['kneck-keep', 'kneck', 'keep', [[540, 1165], [540, 1055], [540, 960]]],
    ],
    widen: [[540, 260, 140, 1.18], [190, 960, 150, 1.22], [890, 960, 150, 1.22], [540, 1660, 165, 1.24]],
    carve: [[[540, 445], [540, 565]]],
  },
  { // 2 Ember Caldera — Magma Delta: caldera mouth + twin side fissures -> braided 3-way volcanic archipelago -> twin staggered geyser basins -> lower 3-way obsidian delta -> funnel
    identity: 'Magma Delta', channelW: 106, keep: [540, 1820],
    spawns: ['gateA', 'gateW', 'gateE'],
    edges: [
      ['gateA', 'gateA', 'delta', [[540, -80], [540, 125], [540, 240]]],
      ['delta-ul', 'delta', 'ul', [[540, 240], [320, 320], [160, 470]]],
      ['delta-uc', 'delta', 'uc', [[540, 240], [515, 380], [540, 505]]],
      ['delta-ur', 'delta', 'ur', [[540, 240], [760, 320], [920, 470]]],
      ['gateW', 'gateW', 'ul', [[-80, 470], [45, 470], [160, 470]], 0.72],
      ['gateE', 'gateE', 'ur', [[1160, 470], [1035, 470], [920, 470]], 0.72],
      ['ul-ml', 'ul', 'ml', [[160, 470], [135, 725], [315, 920]]],
      ['uc-ml', 'uc', 'ml', [[540, 505], [405, 705], [315, 920]]],
      ['uc-mr', 'uc', 'mr', [[540, 505], [675, 720], [765, 960]]],
      ['ur-mr', 'ur', 'mr', [[920, 470], [945, 735], [765, 960]]],
      ['ul-mid', 'ul', 'uc', [[160, 470], [350, 500], [540, 505]], 0.55],
      ['ml-choke', 'ml', 'choke', [[315, 920], [420, 1085], [540, 1185]]],
      ['mr-choke', 'mr', 'choke', [[765, 960], [660, 1100], [540, 1185]]],
      ['ml-ll', 'ml', 'll', [[315, 920], [140, 1110], [175, 1390]]],
      ['mr-lr', 'mr', 'lr', [[765, 960], [940, 1140], [905, 1390]]],
      ['choke-ll', 'choke', 'll', [[540, 1185], [345, 1275], [175, 1390]]],
      ['choke-lc', 'choke', 'lc', [[540, 1185], [540, 1320], [540, 1445]]],
      ['choke-lr', 'choke', 'lr', [[540, 1185], [735, 1275], [905, 1390]]],
      ['ll-low', 'll', 'low', [[175, 1390], [320, 1575], [540, 1665]]],
      ['lc-low', 'lc', 'low', [[540, 1445], [540, 1560], [540, 1665]]],
      ['lr-low', 'lr', 'low', [[905, 1390], [760, 1575], [540, 1665]]],
      ['low-keep', 'low', 'keep', [[540, 1665], [540, 1750], [540, 1820]]],
    ],
    widen: [[540, 240, 150, 1.22], [315, 920, 155, 1.22], [765, 960, 155, 1.22], [540, 1185, 140, 1.16], [540, 1665, 145, 1.18]],
    carve: [[[-40, 1025], [85, 1050]], [[1120, 1025], [995, 1050]]],
  },
  { // 3 Flooded Crypts — Crossroads Vault: opposing side pincers + north crypt mouth -> upper braid -> X-crossroads flood basin -> 3-way vault canals -> second vault basin -> lower 3-way crypt split -> keep funnel
    identity: 'Crossroads Vault', channelW: 106, keep: [540, 1820],
    spawns: ['gateA', 'gateB', 'gateC'],
    edges: [
      ['gateA', 'gateA', 'ul', [[-80, 190], [85, 225], [225, 315]]],
      ['gateB', 'gateB', 'ur', [[1160, 190], [995, 225], [855, 315]]],
      ['gateC', 'gateC', 'cross', [[540, -80], [540, 215], [540, 520]], 0.85],
      ['ul-cross', 'ul', 'cross', [[225, 315], [385, 420], [540, 520]]],
      ['ur-cross', 'ur', 'cross', [[855, 315], [695, 420], [540, 520]]],
      ['ul-vl', 'ul', 'vl', [[225, 315], [125, 575], [145, 845]]],
      ['ur-vr', 'ur', 'vr', [[855, 315], [955, 575], [935, 845]]],
      ['cross-vl', 'cross', 'vl', [[540, 520], [335, 650], [145, 845]]],
      ['cross-vc', 'cross', 'vc', [[540, 520], [515, 685], [540, 845]]],
      ['cross-vr', 'cross', 'vr', [[540, 520], [745, 650], [935, 845]]],
      ['vl-v2', 'vl', 'v2', [[145, 845], [225, 1060], [540, 1180]]],
      ['vc-v2', 'vc', 'v2', [[540, 845], [565, 1015], [540, 1180]]],
      ['vr-v2', 'vr', 'v2', [[935, 845], [855, 1060], [540, 1180]]],
      ['v2-dl', 'v2', 'dl', [[540, 1180], [285, 1275], [170, 1445]]],
      ['v2-dc', 'v2', 'dc', [[540, 1180], [540, 1320], [540, 1455]]],
      ['v2-dr', 'v2', 'dr', [[540, 1180], [795, 1275], [910, 1445]]],
      ['dl-low', 'dl', 'low', [[170, 1445], [315, 1605], [540, 1670]]],
      ['dc-low', 'dc', 'low', [[540, 1455], [540, 1575], [540, 1670]]],
      ['dr-low', 'dr', 'low', [[910, 1445], [765, 1605], [540, 1670]]],
      ['low-keep', 'low', 'keep', [[540, 1670], [540, 1755], [540, 1820]]],
    ],
    widen: [[540, 520, 165, 1.24], [540, 1180, 165, 1.24], [540, 1670, 140, 1.16]],
    carve: [[[-40, 1180], [90, 1205]], [[1120, 1180], [990, 1205]]],
  },
  { // 4 Sunken Galleon — Galleon Funnel: triple armada mouths -> twin upper shoals -> Bow Choke -> 4-rib braided hull archipelago -> Stern Choke -> twin rudder split -> keep funnel
    identity: 'Galleon Funnel', channelW: 104, keep: [540, 1820],
    spawns: ['gateA', 'gateB', 'gateC'],
    edges: [
      ['gateA', 'gateA', 'pa', [[145, -80], [160, 185], [220, 320]]],
      ['gateB', 'gateB', 'bow', [[540, -80], [540, 215], [540, 480]]],
      ['gateC', 'gateC', 'pc', [[935, -80], [920, 185], [860, 320]]],
      ['pa-bow', 'pa', 'bow', [[220, 320], [375, 420], [540, 480]]],
      ['pc-bow', 'pc', 'bow', [[860, 320], [705, 420], [540, 480]]],
      ['pa-hlo', 'pa', 'hlo', [[220, 320], [115, 585], [135, 895]]],
      ['pc-hro', 'pc', 'hro', [[860, 320], [965, 585], [945, 895]]],
      ['bow-hli', 'bow', 'hli', [[540, 480], [405, 650], [385, 880]]],
      ['bow-hri', 'bow', 'hri', [[540, 480], [675, 650], [695, 880]]],
      ['hlo-ml', 'hlo', 'ml', [[135, 895], [165, 1085], [295, 1175]]],
      ['hli-ml', 'hli', 'ml', [[385, 880], [375, 1045], [295, 1175]]],
      ['hli-stern', 'hli', 'stern', [[385, 880], [485, 1125], [540, 1340]]],
      ['hri-stern', 'hri', 'stern', [[695, 880], [595, 1125], [540, 1340]]],
      ['hri-mr', 'hri', 'mr', [[695, 880], [705, 1045], [785, 1175]]],
      ['hro-mr', 'hro', 'mr', [[945, 895], [915, 1085], [785, 1175]]],
      ['ml-stern', 'ml', 'stern', [[295, 1175], [405, 1280], [540, 1340]]],
      ['mr-stern', 'mr', 'stern', [[785, 1175], [675, 1280], [540, 1340]]],
      ['stern-rl', 'stern', 'low', [[540, 1340], [260, 1440], [265, 1595], [540, 1675]]],
      ['stern-rc', 'stern', 'low', [[540, 1340], [540, 1510], [540, 1675]]],
      ['stern-rr', 'stern', 'low', [[540, 1340], [820, 1440], [815, 1595], [540, 1675]]],
      ['low-keep', 'low', 'keep', [[540, 1675], [540, 1755], [540, 1820]]],
    ],
    widen: [[540, 480, 155, 1.22], [295, 1175, 130, 1.15], [785, 1175, 130, 1.15], [540, 1340, 160, 1.24]],
    carve: [[[-40, 1380], [95, 1410]], [[1120, 1380], [985, 1410]]],
  },
  { // 5 Frostbite Glacier — Glacier Switchbacks: tighter 5-tier glacial switchbacks + 3 braided ice-floe forks + east & west avalanche ambush gates -> keep funnel
    identity: 'Glacier Switchbacks', channelW: 106, keep: [540, 1820],
    spawns: ['gateA', 'gateE', 'gateW'],
    edges: [
      ['gateA', 'gateA', 's1', [[150, -80], [155, 155], [320, 215]]],
      ['s1-hi', 's1', 'r1', [[320, 215], [610, 150], [910, 240]]],
      ['s1-lo', 's1', 'r1', [[320, 215], [600, 325], [910, 240]]],
      ['r1-r2', 'r1', 'r2', [[910, 240], [935, 425], [810, 520]]],
      ['r2-f1', 'r2', 'f1', [[810, 520], [565, 545], [345, 585]]],
      ['f1-out', 'f1', 'r3', [[345, 585], [140, 680], [145, 865], [345, 930]]],
      ['f1-in', 'f1', 'r3', [[345, 585], [465, 725], [465, 875], [345, 930]]],
      ['r3-r4', 'r3', 'r4', [[345, 930], [635, 945], [910, 965]]],
      ['gateE', 'gateE', 'r4', [[1160, 955], [1035, 960], [910, 965]], 0.72],
      ['r4-r5', 'r4', 'r5', [[910, 965], [930, 1140], [805, 1235]]],
      ['r5-hi', 'r5', 'r6', [[805, 1235], [520, 1215], [220, 1340]]],
      ['r5-lo', 'r5', 'r6', [[805, 1235], [545, 1395], [220, 1340]]],
      ['gateW', 'gateW', 'r6', [[-80, 1335], [70, 1338], [220, 1340]], 0.62],
      ['r6-kl', 'r6', 'low', [[220, 1340], [250, 1555], [540, 1675]]],
      ['r6-kr', 'r6', 'low', [[220, 1340], [545, 1535], [540, 1675]]],
      ['low-keep', 'low', 'keep', [[540, 1675], [540, 1755], [540, 1820]]],
    ],
    widen: [[910, 240, 145, 1.20], [345, 930, 150, 1.20], [910, 965, 155, 1.22], [220, 1340, 150, 1.20]],
    carve: [[[540, 415], [540, 465]], [[540, 1075], [540, 1125]]],
  },
  { // 6 Overgrown Ziggurat — Temple Spiral: tighter multi-ring jungle spiral + braided temple islands + NW & SE jungle ambush gates -> inner sanctum ring -> central Ziggurat Keep
    identity: 'Temple Spiral', channelW: 106, keep: [540, 960],
    spawns: ['gateA', 'gateNW', 'gateSE'],
    edges: [
      ['gateA', 'gateA', 'o1', [[540, -80], [390, 115], [215, 220]]],
      ['o1-w1', 'o1', 'w1', [[215, 220], [135, 345], [140, 465]]],
      ['gateNW', 'gateNW', 'w1', [[-80, 465], [30, 465], [140, 465]], 0.65],
      ['w1-o2out', 'w1', 'o2', [[140, 465], [105, 765], [145, 1080]]],
      ['w1-o2in', 'w1', 'o2', [[140, 465], [235, 770], [145, 1080]], 0.65],
      ['o2-o3', 'o2', 'o3', [[145, 1080], [175, 1410], [345, 1645]]],
      ['o3-o4out', 'o3', 'o4', [[345, 1645], [615, 1745], [880, 1615]]],
      ['o3-o4in', 'o3', 'o4', [[345, 1645], [615, 1565], [880, 1615]], 0.65],
      ['gateSE', 'gateSE', 'o4', [[1160, 1575], [1020, 1595], [880, 1615]], 0.68],
      ['o4-o5', 'o4', 'o5', [[880, 1615], [955, 1280], [945, 920]]],
      ['o5-o6', 'o5', 'o6', [[945, 920], [935, 555], [815, 330]]],
      ['o6-n1', 'o6', 'n1', [[815, 330], [645, 315], [465, 395]]],
      ['n1-i1', 'n1', 'i1', [[465, 395], [355, 585], [340, 815]]],
      ['i1-i2', 'i1', 'i2', [[340, 815], [340, 1110], [455, 1345]]],
      ['i2-i3', 'i2', 'i3', [[455, 1345], [635, 1385], [755, 1235]]],
      ['i3-i4', 'i3', 'i4', [[755, 1235], [770, 990], [740, 745]]],
      ['i4-keep', 'i4', 'keep', [[740, 745], [645, 855], [540, 960]]],
      ['i3-keep', 'i3', 'keep', [[755, 1235], [650, 1100], [540, 960]], 0.50],
    ],
    widen: [[145, 1080, 145, 1.18], [880, 1615, 160, 1.22], [945, 920, 145, 1.18], [455, 1345, 145, 1.18], [755, 1235, 140, 1.18]],
    carve: [[[540, 185], [540, 250]]],
  },
  { // 7 Scorched Dunes — Serpent Canyon: sweeping S-canyon with 3 braided sandstone mesa-island forks + east & west desert ambush gates -> final canyon split -> keep funnel
    identity: 'Serpent Canyon', channelW: 106, keep: [540, 1820],
    spawns: ['gateA', 'gateE', 'gateW'],
    edges: [
      ['gateA', 'gateA', 'f0', [[180, -80], [205, 145], [340, 225]]],
      ['f0-hi', 'f0', 's1', [[340, 225], [615, 175], [885, 305]]],
      ['f0-lo', 'f0', 's1', [[340, 225], [585, 345], [885, 305]]],
      ['s1-s2', 's1', 's2', [[885, 305], [875, 495], [555, 575], [205, 655]]],
      ['s2-f1', 's2', 'f1', [[205, 655], [240, 825], [400, 900]]],
      ['f1-hi', 'f1', 's3', [[400, 900], [655, 845], [885, 995]]],
      ['f1-lo', 'f1', 's3', [[400, 900], [630, 1055], [885, 995]]],
      ['gateE', 'gateE', 's3', [[1160, 945], [1025, 975], [885, 995]], 0.72],
      ['s3-s4', 's3', 's4', [[885, 995], [765, 1205], [480, 1265], [215, 1345]]],
      ['gateW', 'gateW', 's4', [[-80, 1315], [65, 1332], [215, 1345]], 0.68],
      ['s4-fl', 's4', 'low', [[215, 1345], [245, 1555], [540, 1675]]],
      ['s4-fr', 's4', 'low', [[215, 1345], [585, 1485], [540, 1675]]],
      ['s3-cut', 's3', 'low', [[885, 995], [925, 1340], [785, 1575], [540, 1675]], 0.45],
      ['low-keep', 'low', 'keep', [[540, 1675], [540, 1755], [540, 1820]]],
    ],
    widen: [[885, 305, 145, 1.20], [205, 655, 150, 1.20], [885, 995, 165, 1.24], [215, 1345, 150, 1.20]],
    carve: [[[-40, 985], [90, 1010]], [[1120, 560], [990, 585]]],
  },
  { // 8 Hollow Bell — Bell Amphitheater: twin top gates -> braided outer cloisters -> South Nave flood basin -> twin inner terrace arcs -> Bell Belfry basin -> twin nave drop -> Keep
    identity: 'Bell Amphitheater', channelW: 102, keep: [540, 1450],
    spawns: ['gateA', 'gateB'],
    edges: [
      ['gateA', 'gateA', 'ol1', [[155, -80], [150, 210], [160, 440]]],
      ['gateB', 'gateB', 'or1', [[925, -80], [930, 210], [920, 440]]],
      ['ol1-out', 'ol1', 'ol2', [[160, 440], [115, 765], [155, 1095]]],
      ['ol1-in', 'ol1', 'ol2', [[160, 440], [310, 745], [155, 1095]], 0.65],
      ['or1-out', 'or1', 'or2', [[920, 440], [965, 765], [925, 1095]]],
      ['or1-in', 'or1', 'or2', [[920, 440], [770, 745], [925, 1095]], 0.65],
      ['ol2-bot', 'ol2', 'bottom', [[155, 1095], [185, 1495], [345, 1695], [540, 1735]]],
      ['or2-bot', 'or2', 'bottom', [[925, 1095], [895, 1495], [735, 1695], [540, 1735]]],
      ['bot-il', 'bottom', 'il', [[540, 1735], [365, 1525], [325, 1185]]],
      ['bot-ir', 'bottom', 'ir', [[540, 1735], [715, 1525], [755, 1185]]],
      ['il-top', 'il', 'top', [[325, 1185], [350, 825], [540, 625]]],
      ['ir-top', 'ir', 'top', [[755, 1185], [730, 825], [540, 625]]],
      ['top-nl', 'top', 'keep', [[540, 625], [460, 1010], [540, 1450]]],
      ['top-nr', 'top', 'keep', [[540, 625], [620, 1010], [540, 1450]]],
    ],
    widen: [[155, 1095, 140, 1.18], [925, 1095, 140, 1.18], [540, 1735, 170, 1.24], [540, 625, 165, 1.24]],
    carve: [[[540, 220], [540, 355]]],
  },
  { // 9 Obsidian Throne — Twin Figure-8: 4 gates (twin upper horns + twin side rifts) -> braided upper rings -> central obsidian crossroads -> 3-way lower wings -> lower throne basin -> twin guard split -> Throne Keep
    identity: 'Twin Figure-8', channelW: 106, keep: [540, 1820],
    spawns: ['gateA', 'gateB', 'gateW', 'gateE'],
    edges: [
      ['gateA', 'gateA', 'ul', [[175, -80], [165, 175], [220, 345]]],
      ['gateB', 'gateB', 'ur', [[905, -80], [915, 175], [860, 345]]],
      ['ul-uc', 'ul', 'uc', [[220, 345], [385, 345], [540, 360]], 0.70],
      ['ur-uc', 'ur', 'uc', [[860, 345], [695, 345], [540, 360]], 0.70],
      ['uc-cross', 'uc', 'cross', [[540, 360], [540, 560], [540, 740]]],
      ['ul-cross', 'ul', 'cross', [[220, 345], [280, 565], [540, 740]]],
      ['ur-cross', 'ur', 'cross', [[860, 345], [800, 565], [540, 740]]],
      ['gateW', 'gateW', 'cross', [[-80, 680], [225, 705], [540, 740]], 0.55],
      ['gateE', 'gateE', 'cross', [[1160, 680], [855, 705], [540, 740]], 0.55],
      ['cross-ll', 'cross', 'll', [[540, 740], [315, 920], [160, 1145]]],
      ['cross-lc', 'cross', 'lc', [[540, 740], [515, 945], [540, 1150]]],
      ['cross-lr', 'cross', 'lr', [[540, 740], [765, 920], [920, 1145]]],
      ['ll-bl', 'll', 'low', [[160, 1145], [190, 1410], [360, 1545], [540, 1595]]],
      ['lc-bl', 'lc', 'low', [[540, 1150], [415, 1385], [540, 1595]]],
      ['lc-br', 'lc', 'low', [[540, 1150], [665, 1385], [540, 1595]]],
      ['lr-br', 'lr', 'low', [[920, 1145], [890, 1410], [720, 1545], [540, 1595]]],
      ['low-keep', 'low', 'keep', [[540, 1595], [540, 1720], [540, 1820]]],
    ],
    widen: [[540, 360, 140, 1.18], [540, 740, 180, 1.24], [160, 1145, 140, 1.16], [920, 1145, 140, 1.16], [540, 1595, 155, 1.22]],
    carve: [[[540, 125], [540, 215]]],
  },
  { // 10 Archipelago Crossing — Island Straits: 2 northern sea inlets + west strait weave around 3 lush sandy islands to the Harbor Keep
    identity: 'Island Straits', channelW: 112, keep: [540, 1820],
    spawns: ['gateA', 'gateB', 'gateW'],
    edges: [
      ['gateA', 'gateA', 'n1', [[200, -80], [210, 180], [250, 370]]],
      ['gateB', 'gateB', 'n2', [[880, -80], [870, 180], [830, 370]]],
      ['n1-mid', 'n1', 'mid', [[250, 370], [410, 460], [540, 560]]],
      ['n2-mid', 'n2', 'mid', [[830, 370], [670, 460], [540, 560]]],
      ['n1-wl', 'n1', 'wl', [[250, 370], [130, 620], [180, 920]], 0.72],
      ['n2-el', 'n2', 'el', [[830, 370], [950, 620], [900, 920]], 0.72],
      ['mid-wl', 'mid', 'wl', [[540, 560], [380, 740], [180, 920]], 0.65],
      ['mid-el', 'mid', 'el', [[540, 560], [700, 740], [900, 920]], 0.65],
      ['gateW', 'gateW', 'wl', [[-80, 920], [55, 920], [180, 920]], 0.65],
      ['wl-harbor', 'wl', 'harbor', [[180, 920], [240, 1260], [410, 1480], [540, 1590]]],
      ['el-harbor', 'el', 'harbor', [[900, 920], [840, 1260], [670, 1480], [540, 1590]]],
      ['wl-c', 'wl', 'harbor', [[180, 920], [490, 1140], [540, 1590]], 0.50],
      ['harbor-keep', 'harbor', 'keep', [[540, 1590], [540, 1715], [540, 1820]]],
    ],
    widen: [[540, 560, 150, 1.22], [180, 920, 155, 1.20], [900, 920, 155, 1.20], [540, 1590, 165, 1.24]],
    carve: [[[540, 140], [540, 260]]],
  },
  { // 11 Whispering Timberland — Forest Clearings: winding dirt trails through dense tree walls around sunlit glade clearings
    identity: 'Forest Clearings', channelW: 104, keep: [540, 1820],
    spawns: ['gateA', 'gateE', 'gateW'],
    edges: [
      ['gateA', 'gateA', 'gl1', [[260, -80], [250, 180], [320, 390]]],
      ['gl1-e', 'gl1', 'gl2', [[320, 390], [560, 340], [810, 490]]],
      ['gl1-w', 'gl1', 'gl3', [[320, 390], [210, 660], [290, 920]]],
      ['gateE', 'gateE', 'gl2', [[1160, 470], [990, 480], [810, 490]], 0.72],
      ['gl2-mid', 'gl2', 'mid', [[810, 490], [720, 700], [540, 820]]],
      ['gl3-mid', 'gl3', 'mid', [[290, 920], [410, 870], [540, 820]], 0.65],
      ['mid-e', 'mid', 'gl4', [[540, 820], [760, 1020], [830, 1280]]],
      ['gl3-w', 'gl3', 'gl5', [[290, 920], [220, 1140], [260, 1340]]],
      ['gateW', 'gateW', 'gl5', [[-80, 1280], [95, 1310], [260, 1340]], 0.68],
      ['gl4-low', 'gl4', 'low', [[830, 1280], [740, 1510], [540, 1625]]],
      ['gl5-low', 'gl5', 'low', [[260, 1340], [360, 1525], [540, 1625]]],
      ['low-keep', 'low', 'keep', [[540, 1625], [540, 1730], [540, 1820]]],
    ],
    widen: [[320, 390, 135, 1.18], [810, 490, 145, 1.18], [540, 820, 155, 1.22], [540, 1625, 150, 1.20]],
    carve: [[[820, 170], [920, 210]]],
  },
  { // 12 Old Quarter Rooftops — Cobble Avenues: orthogonal urban streets & plaza crossroads framing raised terracotta rooftops
    identity: 'Cobble Avenues', channelW: 100, keep: [540, 1820],
    spawns: ['gateA', 'gateW', 'gateE'],
    edges: [
      ['gateA', 'gateA', 'n1', [[540, -80], [540, 160], [540, 320]]],
      ['n1-w', 'n1', 'nw', [[540, 320], [320, 320], [210, 360], [210, 560]]],
      ['n1-e', 'n1', 'ne', [[540, 320], [760, 320], [870, 360], [870, 560]]],
      ['gateW', 'gateW', 'nw', [[-80, 560], [70, 560], [210, 560]], 0.70],
      ['nw-plaza', 'nw', 'plaza', [[210, 560], [210, 880], [340, 920], [540, 920]]],
      ['ne-plaza', 'ne', 'plaza', [[870, 560], [870, 880], [740, 920], [540, 920]]],
      ['n1-plaza', 'n1', 'plaza', [[540, 320], [540, 620], [540, 920]], 0.65],
      ['gateE', 'gateE', 'se', [[1160, 1140], [1000, 1140], [870, 1140]], 0.68],
      ['plaza-sw', 'plaza', 'sw', [[540, 920], [260, 960], [210, 1140], [210, 1420]]],
      ['plaza-se', 'plaza', 'se', [[540, 920], [820, 960], [870, 1140]]],
      ['se-bot', 'se', 'bot', [[870, 1140], [870, 1440], [740, 1560], [540, 1595]]],
      ['sw-bot', 'sw', 'bot', [[210, 1420], [340, 1560], [540, 1595]]],
      ['plaza-bot', 'plaza', 'bot', [[540, 920], [540, 1280], [540, 1595]], 0.55],
      ['bot-keep', 'bot', 'keep', [[540, 1595], [540, 1715], [540, 1820]]],
    ],
    widen: [[540, 320, 130, 1.16], [540, 920, 175, 1.26], [540, 1595, 145, 1.18]],
    carve: [[[210, 140], [210, 210]], [[870, 140], [870, 210]]],
  },
  { // 13 Shattered Ice Lake — Frozen Rift Floes: jagged dark-ice fracture channels splitting around snow-capped ice floes
    identity: 'Frozen Rift Floes', channelW: 108, keep: [540, 1820],
    spawns: ['gateA', 'gateE', 'gateW'],
    edges: [
      ['gateA', 'gateA', 'r1', [[220, -80], [235, 160], [350, 330]]],
      ['r1-e', 'r1', 'r2', [[350, 330], [640, 260], [880, 410]]],
      ['r1-w', 'r1', 'r3', [[350, 330], [180, 580], [220, 880]]],
      ['gateE', 'gateE', 'r2', [[1160, 390], [1020, 400], [880, 410]], 0.72],
      ['r2-c', 'r2', 'c1', [[880, 410], [720, 650], [540, 760]]],
      ['r2-outer', 'r2', 'r4', [[880, 410], [930, 790], [850, 1140]], 0.62],
      ['gateW', 'gateW', 'r3', [[-80, 880], [70, 880], [220, 880]], 0.68],
      ['r3-c', 'r3', 'c1', [[220, 880], [380, 820], [540, 760]], 0.65],
      ['r3-sw', 'r3', 'r5', [[220, 880], [175, 1210], [310, 1470]]],
      ['c1-r4', 'c1', 'r4', [[540, 760], [690, 960], [850, 1140]], 0.65],
      ['c1-r5', 'c1', 'r5', [[540, 760], [420, 1130], [310, 1470]], 0.65],
      ['r4-low', 'r4', 'low', [[850, 1140], [780, 1460], [540, 1615]]],
      ['r5-low', 'r5', 'low', [[310, 1470], [425, 1560], [540, 1615]]],
      ['low-keep', 'low', 'keep', [[540, 1615], [540, 1725], [540, 1820]]],
    ],
    widen: [[350, 330, 140, 1.18], [880, 410, 145, 1.18], [540, 760, 165, 1.24], [540, 1615, 155, 1.22]],
    carve: [[[790, 140], [860, 180]]],
  },
  { // 14 Twin Bastion — Dual-Keep Split: twin north gates converge on a central plaza, then split clearly toward West Keep (keep) and East Keep (keepB) with mid-crossover pressure
    identity: 'Dual-Keep Split', channelW: 104, keep: [240, 1790], keepB: [840, 1790],
    spawns: ['gateA', 'gateB'],
    edges: [
      ['gateA', 'gateA', 'ul', [[180, -80], [180, 160], [270, 320]]],
      ['gateB', 'gateB', 'ur', [[900, -80], [900, 160], [810, 320]]],
      ['ul-mid', 'ul', 'mid', [[270, 320], [405, 440], [540, 540]]],
      ['ur-mid', 'ur', 'mid', [[810, 320], [675, 440], [540, 540]]],
      ['ul-wl', 'ul', 'wl', [[270, 320], [135, 560], [170, 860]]],
      ['ur-er', 'ur', 'er', [[810, 320], [945, 560], [910, 860]]],
      ['mid-wl', 'mid', 'wl', [[540, 540], [355, 690], [170, 860]]],
      ['mid-er', 'mid', 'er', [[540, 540], [725, 690], [910, 860]]],
      ['mid-c2', 'mid', 'c2', [[540, 540], [540, 820], [540, 1080]], 0.9],
      ['wl-wlow', 'wl', 'wlow', [[170, 860], [140, 1180], [235, 1460]]],
      ['er-elow', 'er', 'elow', [[910, 860], [940, 1180], [845, 1460]]],
      ['c2-wlow', 'c2', 'wlow', [[540, 1080], [390, 1270], [235, 1460]]],
      ['c2-elow', 'c2', 'elow', [[540, 1080], [690, 1270], [845, 1460]]],
      ['wlow-keep', 'wlow', 'keep', [[235, 1460], [238, 1630], [240, 1790]]],
      ['elow-keepB', 'elow', 'keepB', [[845, 1460], [842, 1630], [840, 1790]]],
    ],
    widen: [[540, 540, 155, 1.22], [540, 1080, 150, 1.20], [235, 1460, 130, 1.15], [845, 1460, 130, 1.15]],
    carve: [[[540, 1640], [540, 1760]]],
  },
  { // 15 Split Caldera — Twin Lava Forks: central caldera mouth + twin side vents split around an obsidian core toward West Keep (keep) and East Keep (keepB)
    identity: 'Twin Lava Forks', channelW: 106, keep: [240, 1790], keepB: [840, 1790],
    spawns: ['gateA', 'gateW', 'gateE'],
    edges: [
      ['gateA', 'gateA', 'top', [[540, -80], [540, 150], [540, 320]]],
      ['gateW', 'gateW', 'wl', [[-80, 580], [70, 580], [185, 620]], 0.72],
      ['gateE', 'gateE', 'er', [[1160, 580], [1010, 580], [895, 620]], 0.72],
      ['top-wl', 'top', 'wl', [[540, 320], [340, 440], [185, 620]]],
      ['top-er', 'top', 'er', [[540, 320], [740, 440], [895, 620]]],
      ['wl-w2', 'wl', 'w2', [[185, 620], [140, 920], [280, 1140]]],
      ['er-e2', 'er', 'e2', [[895, 620], [940, 920], [800, 1140]]],
      ['wl-core', 'wl', 'core', [[185, 620], [360, 770], [540, 880]], 0.7],
      ['er-core', 'er', 'core', [[895, 620], [720, 770], [540, 880]], 0.7],
      ['core-w2', 'core', 'w2', [[540, 880], [410, 1020], [280, 1140]]],
      ['core-e2', 'core', 'e2', [[540, 880], [670, 1020], [800, 1140]]],
      ['w2-wlow', 'w2', 'wlow', [[280, 1140], [180, 1360], [240, 1540]]],
      ['e2-elow', 'e2', 'elow', [[800, 1140], [900, 1360], [840, 1540]]],
      ['wlow-keep', 'wlow', 'keep', [[240, 1540], [240, 1670], [240, 1790]]],
      ['elow-keepB', 'elow', 'keepB', [[840, 1540], [840, 1670], [840, 1790]]],
    ],
    widen: [[540, 320, 145, 1.20], [540, 880, 165, 1.24], [280, 1140, 135, 1.16], [800, 1140, 135, 1.16]],
    carve: [[[540, 1560], [540, 1740]]],
  },
];

function layoutMap(idx, mechanic) {
  const L = MAP_LAYOUTS[idx] || MAP_LAYOUTS[0];
  const tf = ([x, y]) => [Math.round(y), Math.round(x)]; // portrait -> landscape storage
  const edges = L.edges.map(([id, from, to, pts, w]) => ({ id, from, to, w: w || 1, pts: pts.map(tf) }));
  const out = {
    layoutName: L.identity,
    channelW: L.channelW,
    graph: { spawns: [...L.spawns], edges },
    routes: [],
    carveChannels: (L.carve || []).map((poly) => poly.map(tf)),
    accentMesaSeeds: [],
    terraceBlobs: [],
    keepPos: tf(L.keep),
    ...(L.keepB ? { keepPos2: tf(L.keepB), dualKeep: true } : {}),
    widenZones: (L.widen || []).map(([x, y, r, mul]) => [...tf([x, y]), r, mul]),
    islands: [],
    mechanic: mechanic || null,
  };
  if (out.mechanic) {
    out.mechanic = { ...out.mechanic };
    if (Array.isArray(out.mechanic.zonePts)) {
      out.mechanic.zones = out.mechanic.zonePts.map(([x, y]) => [...tf([x, y]), out.mechanic.zoneRadius || 180]);
      delete out.mechanic.zonePts;
      delete out.mechanic.zoneRadius;
    }
    if (out.mechanic.point) {
      const [nx, ny] = tf(out.mechanic.point);
      out.mechanic = { ...out.mechanic, x: nx, y: ny };
      delete out.mechanic.point;
    }
    if (out.mechanic.bridgePt) {
      out.mechanic.bridgeZone = [...tf(out.mechanic.bridgePt), 145];
      delete out.mechanic.bridgePt;
    }
  }
  return out;
}

export const MAPS = [
  {
    id: 'boot-hill',
    name: 'Boot Hill Hollow',
    biome: 'graveyard',
    difficulty: 'HARD',
    mesaMode: true,
    skullBonus: 1.0,
    desc: 'Twin gates merge into a flood basin, split wide around twin graveyard islands, then compress into a last-stand funnel.',
    waves: 10,
    startCoins: 200,
    health: 100,
    unlockAfter: null,
    unlockRule: null,
    bossId: 'grave_king',
    palette: BIOME_MESA_PALETTES.graveyard,
    // Route GRAPH: 2 spawn gates -> forks f1/f2 (split around mesa islands)
    // -> merge basin M -> fork f3 -> keep. Enemies choose branches by
    // flowing through forks; weights shift per raid.
    ...layoutMap(0, {
      type: 'bell', name: 'Grave Bell', interval: 35, radius: 430, stunDur: 1.1,
      point: [540, 1040],
      desc: 'Every 35s the grave bell tolls at the island merge, briefly stunning goblins there.',
    }),
  },
  {
    id: 'abyssal-reef',
    name: 'Abyssal Reef Trench',
    biome: 'undersea',
    difficulty: 'HARD',
    mesaMode: true,
    skullBonus: 1.05,
    desc: 'Two top mouths and an east ambush trench wrap a braided maelstrom around the central Keep before surging up the south funnel.',
    waves: 10,
    startCoins: 215,
    health: 100,
    unlockAfter: null,
    unlockRule: null,
    bossId: 'leviathan',
    palette: BIOME_MESA_PALETTES.undersea,
    ...layoutMap(1, {
      type: 'undertow',
      name: 'Tidal Undertow',
      interval: 22,
      zonePts: [[190, 960], [890, 960]], zoneRadius: 185,
      damage: 36,
      push: 155,
      desc: 'Ocean currents surge every 22s, damaging & pushing sea hordes back.'
    }),
  },
  {
    id: 'ember-caldera',
    name: 'Ember Caldera',
    biome: 'volcano',
    difficulty: 'HARD',
    mesaMode: true,
    skullBonus: 1.1,
    desc: 'Caldera mouth and a west fissure feed a 3-way magma delta into twin staggered geyser basins and a final obsidian fork.',
    waves: 10,
    startCoins: 220,
    health: 100,
    unlockAfter: null,
    unlockRule: { bestRaid: 4, skullsSpent: 80 },
    bossId: 'molten_titan',
    palette: BIOME_MESA_PALETTES.volcano,
    ...layoutMap(2, {
      type: 'geyser',
      name: 'Magma Geysers',
      interval: 20,
      zonePts: [[315, 920], [765, 960]], zoneRadius: 185,
      damage: 45,
      dot: 14,
      dotDur: 3,
      desc: 'Caldera vents erupt every 20s, scorching enemies caught over the fissures.'
    }),
  },
  {
    id: 'flooded-crypts',
    name: 'The Flooded Crypts',
    biome: 'graveyard',
    difficulty: 'BRUTAL',
    mesaMode: true,
    skullBonus: 1.2,
    desc: 'Opposing side pincer gates crash into an X-crossroads flood basin, split wide around the central vault, and funnel to the Keep.',
    waves: 10,
    startCoins: 225,
    health: 100,
    unlockAfter: null,
    unlockRule: { bestRaid: 6, skullsSpent: 120 },
    bossId: 'grave_king',
    palette: BIOME_MESA_PALETTES.graveyard,
    ...layoutMap(3, {
      type: 'floodgate',
      name: 'Floodgate Surge',
      desc: 'Every 25 seconds the crypt gates burst, damaging goblins in the flood zones and washing them back.',
      interval: 25,
      zonePts: [[540, 520], [540, 1180]], zoneRadius: 185,
      damage: 38,
      push: 140
    }),
  },
  {
    id: 'sunken-galleon',
    name: 'Sunken Galleon Shoals',
    biome: 'undersea',
    difficulty: 'BRUTAL',
    mesaMode: true,
    skullBonus: 1.3,
    desc: 'Three wide armada mouths compress into the Bow Choke, split around the massive Hull Island, and slam through the Stern Choke.',
    waves: 10,
    startCoins: 215,
    health: 100,
    unlockAfter: null,
    unlockRule: { bestRaid: 8, skullsSpent: 220 },
    bossId: 'leviathan',
    palette: BIOME_MESA_PALETTES.undersea,
    ...layoutMap(4, {
      type: 'undertow', name: 'Choke Undertow', interval: 24,
      zonePts: [[540, 480], [540, 1340]], zoneRadius: 175,
      damage: 30, push: 170,
      desc: 'Currents flush both chokes every 24s, shoving the river back.',
    }),
  },
  {
    id: 'frostbite-glacier',
    name: 'Frostbite Glacier',
    biome: 'tundra',
    difficulty: 'BRUTAL',
    mesaMode: true,
    skullBonus: 1.4,
    desc: 'Long glacial switchbacks split around an ice bluff while an east avalanche gate dumps fresh surges onto the mid-shelf.',
    waves: 10,
    startCoins: 235,
    health: 100,
    unlockAfter: null,
    unlockRule: { bestRaid: 10, skullsSpent: 350 },
    bossId: 'frost_lord',
    palette: BIOME_MESA_PALETTES.tundra,
    ...layoutMap(5, {
      type: 'blizzard',
      name: 'Blizzard Gust',
      interval: 24,
      dur: 5,
      slow: 0.45,
      damage: 18,
      desc: 'Freezing squalls sweep the glacier every 24s, chilling & damaging all foes.'
    }),
  },
  {
    id: 'overgrown-ziggurat',
    name: 'Overgrown Ziggurat',
    biome: 'jungle',
    difficulty: 'SAVAGE',
    mesaMode: true,
    skullBonus: 1.55,
    desc: 'An inward temple spiral joined by a southeast jungle ambush gate — every ring tightens around the central Keep.',
    waves: 10,
    startCoins: 240,
    health: 100,
    unlockAfter: null,
    unlockRule: { bestRaid: 12, skullsSpent: 520 },
    bossId: 'grave_king',
    palette: BIOME_MESA_PALETTES.jungle,
    ...layoutMap(6, {
      type: 'quicksand', name: 'Briar Mire', zonePts: [[340, 1110], [880, 1615]], zoneRadius: 175,
      slowPct: 40, dps: 10,
      desc: 'Briar mire on the inner spiral and SE terrace drags goblins to a crawl and wears them down.',
    }),
  },
  {
    id: 'scorched-dunes',
    name: 'Scorched Sun Dunes',
    biome: 'desert',
    difficulty: 'SAVAGE',
    mesaMode: true,
    skullBonus: 1.65,
    desc: 'A sweeping serpent S-canyon with a Sun Mesa split and flanking east/west dune gates funneling into the Keep.',
    waves: 10,
    startCoins: 245,
    health: 100,
    unlockAfter: null,
    unlockRule: { bestRaid: 14, skullsSpent: 750 },
    bossId: 'dune_pharaoh',
    palette: BIOME_MESA_PALETTES.desert,
    ...layoutMap(7, {
      type: 'quicksand',
      name: 'Quicksand Basins',
      zonePts: [[205, 655], [885, 995]], zoneRadius: 185,
      slowPct: 45,
      dps: 12,
      desc: 'Shifting sand basins drag enemies to a crawl and wear them down.'
    }),
  },
  {
    id: 'hollow-bell',
    name: 'Chapel of the Hollow Bell',
    biome: 'graveyard',
    difficulty: 'RELENTLESS',
    mesaMode: true,
    skullBonus: 1.8,
    desc: 'Wide amphitheater cloisters flood the south nave, sweep back up the inner terraces, then plunge straight down the belfry funnel.',
    waves: 10,
    startCoins: 255,
    health: 100,
    unlockAfter: null,
    unlockRule: { bestRaid: 16, skullsSpent: 1050 },
    bossId: 'grave_king',
    palette: BIOME_MESA_PALETTES.graveyard,
    ...layoutMap(8, {
      type: 'bell',
      name: 'The Hollow Bell',
      desc: 'The chapel bell tolls every 30 seconds, stunning every goblin within earshot.',
      interval: 30,
      radius: 520,
      stunDur: 2.5,
      point: [540, 625]
    }),
  },
  {
    id: 'sunken-king',
    name: 'The Obsidian Throne',
    biome: 'volcano',
    difficulty: 'NIGHTMARE',
    mesaMode: true,
    skullBonus: 2,
    desc: 'Four gates — twin upper horns and twin side rifts — slam into the central crossroads before racing down the lower figure-8 to the Throne.',
    waves: 10,
    startCoins: 265,
    health: 100,
    unlockAfter: null,
    unlockRule: { bestRaid: 20, skullsSpent: 1500 },
    bossId: 'molten_titan',
    palette: BIOME_MESA_PALETTES.volcano,
    ...layoutMap(9, {
      type: 'portal',
      name: 'Grave Portals',
      desc: 'Portals spit golden goblins worth a fortune. The center bridge periodically collapses.',
      interval: 18,
      zonePts: [[540, 740], [540, 1595]], zoneRadius: 185,
      bonusReward: 40,
      bridgePt: [540, 740],
      bridgeCollapseInterval: 40,
      bridgeDownDur: 12
    }),
  },
  // 4 NEW NON-MESA TERRAIN MAPS (islands, forest, city, icelake)
  {
    id: 'archipelago-isles',
    name: 'Archipelago Crossing',
    biome: 'undersea',
    terrainType: 'islands',
    difficulty: 'HARD',
    mesaMode: true,
    skullBonus: 1.1,
    desc: 'Sandy emerald islands rise from deep harbor channels bridged by timber planks. Place defenses on the islands and shell the flooded straits.',
    waves: 10,
    startCoins: 215,
    health: 100,
    unlockAfter: null,
    unlockRule: null,
    bossId: 'leviathan',
    palette: {
      wall: '#d8c594', wallAlt: '#e8d8b0', topInner: '#74a862', cliff: '#8f7d58', wallDark: '#5a5038',
      path: '#0c2c3c', pathEdge: '#071c28', pathLight: '#14445a', accent: '#e8d8b0', decor: '#4d8242',
      horde: '#eef7f4',
    },
    ...layoutMap(10, {
      type: 'undertow',
      name: 'Harbor Tide',
      interval: 22,
      zonePts: [[180, 920], [900, 920]], zoneRadius: 180,
      damage: 34,
      push: 155,
      desc: 'Tidal surges rush through the outer straits every 22s, shoving goblins back.',
    }),
  },
  {
    id: 'whispering-woods',
    name: 'Whispering Timberland',
    biome: 'jungle',
    terrainType: 'forest',
    difficulty: 'HARD',
    mesaMode: true,
    skullBonus: 1.15,
    desc: 'Dense pine-and-oak tree walls frame open grassy forest clearings around a winding dark-earth trail.',
    waves: 10,
    startCoins: 220,
    health: 100,
    unlockAfter: null,
    unlockRule: null,
    bossId: 'grave_king',
    palette: {
      wall: '#4f6e36', wallAlt: '#a6be74', topInner: '#86a65a', cliff: '#2a4424', wallDark: '#1c3018',
      path: '#241912', pathEdge: '#17100b', pathLight: '#33241a', accent: '#c9a86a', decor: '#3a5a2c',
      horde: '#e8d8b8',
    },
    ...layoutMap(11, {
      type: 'quicksand',
      name: 'Briar Roots',
      zonePts: [[540, 820], [260, 1340]], zoneRadius: 175,
      slowPct: 42,
      dps: 11,
      desc: 'Tangled forest roots snare goblins in the trail crossroads and wear them down.',
    }),
  },
  {
    id: 'old-quarter',
    name: 'Old Quarter Rooftops',
    biome: 'graveyard',
    terrainType: 'city',
    difficulty: 'BRUTAL',
    mesaMode: true,
    skullBonus: 1.35,
    desc: 'Hold the raised terracotta rooftops above dark cobblestone avenues as the horde floods the city plaza.',
    waves: 10,
    startCoins: 230,
    health: 100,
    unlockAfter: null,
    unlockRule: { bestRaid: 4, skullsSpent: 80 },
    bossId: 'grave_king',
    palette: {
      wall: '#8c5238', wallAlt: '#d49a76', topInner: '#b87654', cliff: '#594e46', wallDark: '#3d3530',
      path: '#191c24', pathEdge: '#101218', pathLight: '#262a36', accent: '#e4c47a', decor: '#786c64',
      horde: '#f0e8d8',
    },
    ...layoutMap(12, {
      type: 'bell',
      name: 'Belfry Bell',
      interval: 28,
      radius: 470,
      stunDur: 1.8,
      point: [540, 920],
      desc: 'Every 28s the town belfry rings over the central plaza, stunning goblins in the streets.',
    }),
  },
  {
    id: 'shattered-lake',
    name: 'Shattered Ice Lake',
    biome: 'tundra',
    terrainType: 'icelake',
    difficulty: 'BRUTAL',
    mesaMode: true,
    skullBonus: 1.45,
    desc: 'Snow-capped ice floes drift between fractured frozen lake channels. Anchor turrets on the floes before the horde crosses the ice.',
    waves: 10,
    startCoins: 235,
    health: 100,
    unlockAfter: null,
    unlockRule: { bestRaid: 6, skullsSpent: 120 },
    bossId: 'frost_lord',
    palette: {
      wall: '#a6c8dc', wallAlt: '#eef6fa', topInner: '#dceaf2', cliff: '#587d96', wallDark: '#3a586e',
      path: '#0d1d2e', pathEdge: '#08121e', pathLight: '#17304a', accent: '#8ed0e8', decor: '#88aec4',
      horde: '#f6c25b',
    },
    ...layoutMap(13, {
      type: 'blizzard',
      name: 'Lake Squall',
      interval: 22,
      dur: 4.5,
      slow: 0.45,
      damage: 20,
      desc: 'Biting wind squalls sweep across the frozen lake every 22s, chilling and damaging the horde.',
    }),
  },
  // 2 LATE-GAME DUAL-KEEP MAPS (Defend BOTH West & East Keeps — lose if either falls!)
  {
    id: 'twin-bastion',
    name: 'Twin Bastion',
    biome: 'graveyard',
    difficulty: 'BRUTAL',
    mesaMode: true,
    dualKeep: true,
    skullBonus: 1.5,
    desc: '2 KEEPS: The horde splits at the central plaza toward BOTH West & East Keeps. Defend both — if either falls, the run ends.',
    waves: 10,
    startCoins: 245,
    health: 100,
    unlockAfter: null,
    unlockRule: { bestRaid: 5, skullsSpent: 100 },
    bossId: 'grave_king',
    palette: BIOME_MESA_PALETTES.graveyard,
    ...layoutMap(14, {
      type: 'bell',
      name: 'Twin Belfry',
      interval: 28,
      radius: 440,
      stunDur: 1.7,
      point: [540, 1080],
      desc: 'Rings at the center split every 28s, stunning goblins before they divide toward both Keeps.',
    }),
  },
  {
    id: 'split-caldera',
    name: 'Split Caldera',
    biome: 'volcano',
    difficulty: 'SAVAGE',
    mesaMode: true,
    dualKeep: true,
    skullBonus: 1.75,
    desc: '2 KEEPS: Magma rivers fork around an obsidian core straight into West & East Keeps. Balance defenses on both flanks.',
    waves: 10,
    startCoins: 260,
    health: 100,
    unlockAfter: null,
    unlockRule: { bestRaid: 7, skullsSpent: 200 },
    bossId: 'molten_titan',
    palette: BIOME_MESA_PALETTES.volcano,
    ...layoutMap(15, {
      type: 'geyser',
      name: 'Twin Geysers',
      interval: 20,
      zonePts: [[280, 1140], [800, 1140]],
      zoneRadius: 165,
      damage: 42,
      burnDps: 14,
      burnDur: 3.5,
      desc: 'Dual magma geysers erupt on both flanks every 20s, scorching goblins bound for either Keep.',
    }),
  },
];

// ---------------------------------------------------------------------------
// REALM UNLOCK HELPERS — meta milestone progression (Raid reached OR Fangs spent)
// ---------------------------------------------------------------------------

function maxBestRaid(save) {
  const best = save?.bestWave;
  if (!best || typeof best !== 'object') return 0;
  let max = 0;
  for (const val of Object.values(best)) {
    const n = Number(val) || 0;
    if (n > max) max = n;
  }
  return Math.max(0, Math.floor(max));
}

export function isRealmUnlocked(map, save = {}) {
  if (!map || !map.unlockRule) return true;
  if (Array.isArray(save?.unlockedMaps) && save.unlockedMaps.includes(map.id)) return true;
  if ((Number(save?.bestWave?.[map.id]) || 0) > 0) return true;
  const maxBest = maxBestRaid(save);
  const spent = Math.max(0, Number(save?.stats?.skullsSpent) || 0);
  if (map.unlockRule.bestRaid && maxBest >= map.unlockRule.bestRaid) return true;
  if (map.unlockRule.skullsSpent && spent >= map.unlockRule.skullsSpent) return true;
  return false;
}

export function realmUnlockStatus(map, save = {}) {
  const rule = map?.unlockRule || null;
  const bestRaid = maxBestRaid(save);
  const reqRaid = rule?.bestRaid || 0;
  const skullsSpent = Math.max(0, Math.floor(Number(save?.stats?.skullsSpent) || 0));
  const reqFangs = rule?.skullsSpent || 0;
  const unlocked = isRealmUnlocked(map, save);
  let label = '';
  if (reqRaid > 0 && reqFangs > 0) {
    label = `Reach Raid ${reqRaid} or spend ${reqFangs} Fangs`;
  } else if (reqRaid > 0) {
    label = `Reach Raid ${reqRaid}`;
  } else if (reqFangs > 0) {
    label = `Spend ${reqFangs} Fangs`;
  }
  return { unlocked, bestRaid, reqRaid, skullsSpent, reqFangs, label };
}

// ---------------------------------------------------------------------------
// WEAPONS — 23 turrets across 6 biomes, each with a run wave gate (unlockWave).
// aimMode: 'fixed' | 'sweep' | 'track' | 'aura' | 'spin'
// unlockWave: cleared raids required in the current run (0 = Raid 1 start).
// biomeNative: true waives meta/map lock inside maps matching `biome` (wave gate still applies).
// ---------------------------------------------------------------------------

export const WEAPONS = [
  // Raid 1 Starter (unlockWave: 0) — Ballista ONLY at fresh start
  {
    id: 'ballista', name: 'Ballista', shortName: 'Ballista', kind: 'stream', aimMode: 'fixed',
    biome: 'graveyard', biomeNative: false, cost: 50, maxPlaced: 4, unlockWave: 0,
    range: 340, damage: 6, rate: 7, arc: 62, sweep: 0, projSpeed: 980,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: null, color: '#2f7fe0',
    desc: 'Fast single-target bolts. Unlock Pierce cards to punch through the horde.',
  },
  // Clear Raid 1 (unlockWave: 1)
  {
    id: 'cannon', name: 'Siege Cannon', shortName: 'Cannon', kind: 'shell', aimMode: 'fixed',
    biome: 'graveyard', biomeNative: false, cost: 90, maxPlaced: 3, unlockWave: 1,
    range: 370, damage: 27, rate: 0.55, arc: 62, sweep: 0, projSpeed: 660,
    aoe: 90, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: null, color: '#e06a2a',
    desc: 'Heavy fixed-lane shells that burst in a packed road. Big hits shrug off armor.',
  },

  // Clear Raid 2 (unlockWave: 2)
  {
    id: 'frost', name: 'Frost Spire', shortName: 'Frost', kind: 'frost', aimMode: 'aura',
    biome: 'tundra', biomeNative: false, cost: 110, maxPlaced: 3, unlockWave: 2,
    range: 255, damage: 3, rate: 1.6, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 255, slow: 0.45, slowDur: 2.2, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: null, color: '#3fc1e8',
    desc: 'Stationary frost spire pulsing 360° chills. Put it before your kill zone, not inside it.',
  },
  {
    id: 'gatling', name: 'Rotary Repeater', shortName: 'Repeater', kind: 'gatling', aimMode: 'sweep',
    biome: null, biomeNative: false, cost: 135, maxPlaced: 3, unlockWave: 2,
    range: 315, damage: 4.2, rate: 7.5, arc: 72, sweep: 58, projSpeed: 1120,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 1,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: null, color: '#8b4fc9',
    desc: 'Brass multi-barrel repeater that sweeps wide arcs with a relentless hail of bolts.',
  },
  {
    id: 'harpoon', name: 'Abyssal Harpoon', shortName: 'Harpoon', kind: 'harpoon', aimMode: 'fixed',
    biome: 'undersea', biomeNative: true, cost: 145, maxPlaced: 3, unlockWave: 4,
    range: 390, damage: 26, rate: 1.15, arc: 54, sweep: 0, projSpeed: 1020,
    aoe: 0, slow: 0.32, slowDur: 1.8, dot: 0, dotDur: 0, chain: 0, pierce: 5,
    pellets: 0, knockback: 70, stunDur: 0,
    unlock: null, color: '#1fb6a6',
    desc: 'Barbed fixed-lane spear that pierces five foes, slows, and drags them backward.',
  },

  // Biome-native & unlockable (18) — each assigned a wave gate (unlockWave 2..7)
  {
    id: 'hydro_jet', name: 'Tidal Sweeper', shortName: 'Hydro Jet', kind: 'hydro', aimMode: 'sweep',
    biome: 'undersea', biomeNative: true, cost: 150, maxPlaced: 3, unlockWave: 3,
    range: 295, damage: 6.5, rate: 4.2, arc: 68, sweep: 46, projSpeed: 0,
    aoe: 0, slow: 0.35, slowDur: 1.6, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 115, stunDur: 0,
    unlock: { meta: 'unlock_hydro' }, color: '#2a9fd8',
    desc: 'Pressurized water cannon sweeping an arc to chill and shove hordes back down the trench.',
  },
  {
    id: 'torpedo', name: 'Depth Torpedo', shortName: 'Torpedo', kind: 'torpedo', aimMode: 'track',
    biome: 'undersea', biomeNative: true, cost: 230, maxPlaced: 3, unlockWave: 6,
    range: 410, damage: 38, rate: 0.65, arc: 360, sweep: 0, projSpeed: 580,
    aoe: 95, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_torpedo' }, color: '#3455c9',
    desc: 'Tracking swivel launcher firing homing depth torpedoes with heavy blast radius.',
  },
  {
    id: 'coral_spire', name: 'Reef Shockspire', shortName: 'Shockspire', kind: 'coral', aimMode: 'aura',
    biome: 'undersea', biomeNative: false, cost: 165, maxPlaced: 3, unlockWave: 4,
    range: 275, damage: 16, rate: 1.1, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 275, slow: 0, slowDur: 0, dot: 8, dotDur: 2.5, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'sunken-galleon' }, color: '#ef6fae',
    desc: 'Bio-electric sea coral pulsing stinging 360° shockwaves with lingering venom.',
  },
  {
    id: 'flamer', name: 'Pyre Thrower', shortName: 'Pyre', kind: 'cone', aimMode: 'sweep',
    biome: 'volcano', biomeNative: true, cost: 140, maxPlaced: 3, unlockWave: 3,
    range: 275, damage: 4.5, rate: 5, arc: 56, sweep: 44, projSpeed: 0,
    aoe: 0, slow: 0, slowDur: 0, dot: 8, dotDur: 3, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: null, color: '#e03a2a',
    desc: 'A sweeping cone of fire that sets the horde burning. Burn damage ignores armor.',
  },
  {
    id: 'magma', name: 'Magma Lobber', shortName: 'Magma', kind: 'magma', aimMode: 'fixed',
    biome: 'volcano', biomeNative: true, cost: 250, maxPlaced: 3, unlockWave: 6,
    range: 400, damage: 34, rate: 0.42, arc: 30, sweep: 0, projSpeed: 480,
    aoe: 105, slow: 0, slowDur: 0, dot: 13, dotDur: 4, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_magma' }, color: '#f07b1e',
    desc: 'Fixed-lane obsidian mortar lobbing molten stone that leaves burning lava pools.',
  },
  {
    id: 'mortar', name: 'Stone Mortar', shortName: 'Mortar', kind: 'mortar', aimMode: 'fixed',
    biome: 'graveyard', biomeNative: false, cost: 180, maxPlaced: 3, unlockWave: 4,
    range: 430, damage: 44, rate: 0.36, arc: 30, sweep: 0, projSpeed: 470,
    aoe: 116, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'flooded-crypts' }, color: '#7a5fd0',
    desc: 'Lobs massive fixed-arc shells over ridges. Devastating on hairpins and kill-boxes.',
  },
  {
    id: 'tesla', name: 'Tesla Spire', shortName: 'Tesla', kind: 'zap', aimMode: 'aura',
    biome: null, biomeNative: false, cost: 160, maxPlaced: 3, unlockWave: 3,
    range: 305, damage: 9.5, rate: 2.2, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 0, slow: 0.15, slowDur: 0.6, dot: 0, dotDur: 0, chain: 5, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_tesla' }, color: '#9b59e0',
    desc: 'Stationary spire chaining lightning through five foes in every direction.',
  },
  {
    id: 'rail', name: 'Widow Rail', shortName: 'Rail', kind: 'sniper', aimMode: 'fixed',
    biome: 'graveyard', biomeNative: false, cost: 210, maxPlaced: 2, unlockWave: 5,
    range: 450, damage: 78, rate: 0.42, arc: 18, sweep: 0, projSpeed: 1800,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 8,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_rail' }, color: '#e8b81e',
    desc: 'A piercing rail spike down one fixed corridor. Deletes brutes, shields, and bosses.',
  },
  {
    id: 'flak', name: 'Iron Flak', shortName: 'Flak', kind: 'flak', aimMode: 'track',
    biome: null, biomeNative: false, cost: 160, maxPlaced: 3, unlockWave: 4,
    range: 355, damage: 14, rate: 2.1, arc: 360, sweep: 0, projSpeed: 1120,
    aoe: 58, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_flak' }, color: '#5aa84f',
    desc: 'Twin-barrel tracking mount firing airburst flak. Shreds runners and phasing wisps.',
  },
  {
    id: 'blowdart', name: 'Venom Spitter', shortName: 'Venom', kind: 'venom', aimMode: 'fixed',
    biome: 'jungle', biomeNative: true, cost: 120, maxPlaced: 4, unlockWave: 5,
    range: 325, damage: 3.5, rate: 4.6, arc: 24, sweep: 0, projSpeed: 860,
    aoe: 0, slow: 0, slowDur: 0, dot: 9, dotDur: 4.5, chain: 0, pierce: 1,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_blowdart' }, color: '#57c93f',
    desc: 'Rapid fixed-lane totem darts laced with virulent jungle poison that ignores armor.',
  },
  {
    id: 'acid', name: 'Bile Lobber', shortName: 'Bile', kind: 'acid', aimMode: 'fixed',
    biome: 'jungle', biomeNative: false, cost: 155, maxPlaced: 3, unlockWave: 5,
    range: 330, damage: 6.5, rate: 0.82, arc: 28, sweep: 0, projSpeed: 580,
    aoe: 90, slow: 0.2, slowDur: 1.6, dot: 12, dotDur: 4, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'overgrown-ziggurat' }, color: '#a8c93a',
    desc: 'Fixed-arc acid puddles that slow packs and melt armor long after impact.',
  },
  {
    id: 'cryo_lance', name: 'Glacier Lance', shortName: 'Cryo', kind: 'cryo', aimMode: 'fixed',
    biome: 'tundra', biomeNative: true, cost: 180, maxPlaced: 3, unlockWave: 5,
    range: 390, damage: 36, rate: 0.78, arc: 20, sweep: 0, projSpeed: 1100,
    aoe: 0, slow: 0.65, slowDur: 2.6, dot: 0, dotDur: 0, chain: 0, pierce: 4,
    pellets: 0, knockback: 0, stunDur: 0.85,
    unlock: { meta: 'unlock_cryo' }, color: '#7fd8f2',
    desc: 'Piercing ice lance down one fixed lane. Heavy chill plus a brief freeze on the lead target.',
  },
  {
    id: 'scatter', name: 'Dune Scattergun', shortName: 'Scatter', kind: 'scatter', aimMode: 'fixed',
    biome: 'desert', biomeNative: true, cost: 125, maxPlaced: 3, unlockWave: 2,
    range: 265, damage: 9.5, rate: 1.15, arc: 46, sweep: 0, projSpeed: 920,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 5, knockback: 110, stunDur: 0,
    unlock: { meta: 'unlock_scatter' }, color: '#e0a83a',
    desc: 'Wide bronze blunderbuss firing five knockback slugs down a fixed canyon cone.',
  },
  {
    id: 'beam', name: 'Sunbeam Reliquary', shortName: 'Sunbeam', kind: 'beam', aimMode: 'fixed',
    biome: 'desert', biomeNative: true, cost: 270, maxPlaced: 2, unlockWave: 6,
    range: 420, damage: 17, rate: 4, arc: 18, sweep: 0, projSpeed: 0,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 12,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'scorched-dunes' }, color: '#f2d13c',
    desc: 'Sustained fixed-corridor sunlight beam. Spears entire lines and burns ghosts solid.',
  },
  {
    id: 'shredder', name: 'Saw Shredder', shortName: 'Shredder', kind: 'shredder', aimMode: 'spin',
    biome: 'graveyard', biomeNative: false, cost: 130, maxPlaced: 3, unlockWave: 3,
    range: 245, damage: 7.5, rate: 5, arc: 360, sweep: 220, projSpeed: 0,
    aoe: 245, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'flooded-crypts' }, color: '#c94f8a',
    desc: 'Spinning radial saw ring that chews everything walking past a tight road bend.',
  },
  {
    id: 'quake', name: 'Seismic Slammer', shortName: 'Quake', kind: 'quake', aimMode: 'aura',
    biome: 'volcano', biomeNative: false, cost: 320, maxPlaced: 2, unlockWave: 7,
    range: 270, damage: 46, rate: 0.48, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 270, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 165, stunDur: 0.9,
    unlock: { meta: 'unlock_quake' }, color: '#b06a3a',
    desc: 'Stationary hydraulic slammer unleashing armor-ignoring shockwaves, stun, and knockback.',
  },
  {
    id: 'nova', name: 'Soul Nova', shortName: 'Nova', kind: 'nova', aimMode: 'aura',
    biome: null, biomeNative: false, cost: 300, maxPlaced: 2, unlockWave: 7,
    range: 290, damage: 30, rate: 0.5, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 290, slow: 0.3, slowDur: 1.2, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_nova' }, color: '#8b5fe0',
    desc: 'Periodic 360° shockwave. One nova on a loop covers multiple branches at once.',
  },
  {
    id: 'holy', name: 'Chapel Bell', shortName: 'Bell', kind: 'holy', aimMode: 'aura',
    biome: 'graveyard', biomeNative: false, cost: 280, maxPlaced: 2, unlockWave: 7,
    range: 320, damage: 15, rate: 0.72, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 320, slow: 0.9, slowDur: 0.75, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'hollow-bell' }, color: '#e8c95a',
    desc: 'Stationary bell that stuns all nearby foes and cracks both ghost and shield alike.',
  },

  // Specialised Shop/Bundle Sidegrade Weapons (3) — balanced sidegrades, distinct look & pattern
  {
    id: 'crystal_ballista', name: 'Crystal Ballista', shortName: 'Crystal', kind: 'stream', aimMode: 'fixed',
    biome: 'tundra', biomeNative: false, cost: 65, maxPlaced: 3, unlockWave: 0,
    range: 350, damage: 7.2, rate: 3.1, arc: 56, sweep: 0, projSpeed: 1080,
    aoe: 0, slow: 0.25, slowDur: 1.5, dot: 0, dotDur: 0, chain: 0, pierce: 3,
    pellets: 0, knockback: 0, stunDur: 0, shopOnly: true,
    unlock: { shop: true }, color: '#5ec8e5',
    desc: 'Frost-tipped crystal bolts that pierce three foes and chill the river. Balanced sidegrade.',
  },
  {
    id: 'golden_cannon', name: 'Golden Cannon', shortName: 'Gold Can', kind: 'shell', aimMode: 'fixed',
    biome: 'desert', biomeNative: false, cost: 110, maxPlaced: 2, unlockWave: 1,
    range: 375, damage: 25, rate: 0.54, arc: 62, sweep: 0, projSpeed: 680,
    aoe: 106, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0, goldBonus: 0.15, shopOnly: true,
    unlock: { shop: true }, color: '#e8c448',
    desc: 'Gilded siege cannon with wider blast radius and +15% coin bounty on hits.',
  },
  {
    id: 'obsidian_tesla', name: 'Obsidian Coil', shortName: 'Obsidian', kind: 'zap', aimMode: 'aura',
    biome: 'volcano', biomeNative: false, cost: 165, maxPlaced: 2, unlockWave: 2,
    range: 310, damage: 8.6, rate: 2.05, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 0, slow: 0, slowDur: 0, dot: 5.5, dotDur: 2.6, chain: 6, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0, shopOnly: true,
    unlock: { shop: true }, color: '#d47452',
    desc: 'Volcanic lightning spire chaining 6 arcs that ignite burning embers.',
  },
];

// ---------------------------------------------------------------------------
// WAVE-GATE & PERMANENT UNLOCK HELPERS
// Permanent Meta/Map/Shop unlocks remain prerequisites; wave gates (unlockWave)
// unlock weapons as raids are cleared during a run.
// ---------------------------------------------------------------------------

export function weaponMetaUnlocked(weapon, save = {}, map = null) {
  const w = resolveWeapon(weapon);
  if (!w) return { unlocked: false, reason: 'Meta unlock' };
  if (!w.unlock) return { unlocked: true, reason: null };
  if (w.unlock.shop) {
    const owned = Array.isArray(save?.ownedShopWeapons) && save.ownedShopWeapons.includes(w.id);
    return { unlocked: owned, reason: owned ? null : 'Shop Bundle' };
  }
  const m = map ? resolveMap(map) : null;
  if (w.biomeNative && w.biome && m && w.biome === m.biome) {
    return { unlocked: true, reason: null };
  }
  if (w.unlock.meta) {
    const lvl = Number(save?.metaLevels?.[w.unlock.meta]) || 0;
    return { unlocked: lvl > 0, reason: lvl > 0 ? null : 'Meta unlock' };
  }
  if (w.unlock.map) {
    const reqMap = MAPS.find((x) => x.id === w.unlock.map);
    const ok = !reqMap || isRealmUnlocked(reqMap, save) || (m && m.id === w.unlock.map);
    return { unlocked: ok, reason: ok ? null : 'Map unlock' };
  }
  return { unlocked: true, reason: null };
}

export function weaponGateStatus(weapon, { clearedRaids = 0, save = {}, map = null, ownedWeapons = null } = {}) {
  const w = resolveWeapon(weapon);
  const meta = weaponMetaUnlocked(w, save, map);
  const waveRequired = Math.max(0, Math.floor(Number(w?.unlockWave) || 0));
  const cleared = Math.max(0, Math.floor(Number(clearedRaids) || 0));
  const waveUnlocked = cleared >= waveRequired;
  const owned = ownedWeapons
    ? (ownedWeapons instanceof Set ? ownedWeapons.has(w.id) : ownedWeapons.includes(w.id))
    : false;
  const autoUnlock = !w.unlock || !!w.unlock.shop;
  const accessible = meta.unlocked && waveUnlocked;
  let lockLabel = '';
  let lockReasons = [];
  if (!meta.unlocked && !waveUnlocked) {
    const metaTag = meta.reason === 'Shop Bundle' ? 'Shop' : (meta.reason === 'Map unlock' ? 'Map' : 'Meta');
    lockLabel = `${metaTag} · Raid ${waveRequired}`;
    lockReasons = [meta.reason, `Clear Raid ${waveRequired}`];
  } else if (!meta.unlocked) {
    lockLabel = meta.reason || 'Meta unlock';
    lockReasons = [lockLabel];
  } else if (!waveUnlocked) {
    lockLabel = `Clear Raid ${waveRequired}`;
    lockReasons = [lockLabel];
  } else if (ownedWeapons && !owned) {
    lockLabel = 'In Draft';
    lockReasons = ['Draft to equip'];
  }
  return {
    metaUnlocked: meta.unlocked,
    metaReason: meta.reason,
    waveRequired,
    waveUnlocked,
    owned,
    autoUnlock,
    accessible,
    lockLabel,
    lockReasons,
  };
}

export function weaponsUnlockingAtWave(clearedRaid, save = {}, map = null) {
  const r = Math.max(0, Math.floor(Number(clearedRaid) || 0));
  if (r <= 0) return [];
  return WEAPONS.filter((w) => (w.unlockWave || 0) === r && weaponMetaUnlocked(w, save, map).unlocked);
}

export function nextWaveUnlockHint(clearedRaids = 0, save = {}, map = null) {
  const cleared = Math.max(0, Math.floor(Number(clearedRaids) || 0));
  let bestWave = Infinity;
  for (const w of WEAPONS) {
    const req = w.unlockWave || 0;
    if (req <= cleared) continue;
    if (!weaponMetaUnlocked(w, save, map).unlocked) continue;
    if (req < bestWave) bestWave = req;
  }
  if (!Number.isFinite(bestWave)) return null;
  const list = WEAPONS.filter((w) => (w.unlockWave || 0) === bestWave && weaponMetaUnlocked(w, save, map).unlocked);
  const names = list.map((w) => w.shortName || w.name).slice(0, 3).join(' + ');
  return {
    wave: bestWave,
    weapons: list,
    text: `Clear Raid ${bestWave} to unlock ${names}`,
  };
}

// Weapon roles — every turret has one clear job, shown on cards/panels.
export const WEAPON_ROLES = {
  ballista: ['SINGLE', 'Hits 1 foe fast. Stack Pierce cards to punch lines.'],
  cannon: ['BLAST', 'Big AoE explosion. Best where the river packs at forks/chokes.'],
  frost: ['SLOW', 'Chills a whole zone. Put before your kill zone so guns get more shots.'],
  gatling: ['SHRED', 'Rapid single-target fire. Melts the front of the river.'],
  harpoon: ['ANCHOR', 'Pierces, slows and drags brutes back. Anti-brute insurance.'],
  hydro_jet: ['PUSH', 'Sweeps, chills and shoves the river backwards.'],
  torpedo: ['BLAST', 'Homing heavy blast. Reliable AoE anywhere in range.'],
  coral_spire: ['SHOCK', '360° shock pulses + venom. Covers merges from an island.'],
  flamer: ['BURN', 'Fire cone + burning DoT. Ignores armor.'],
  magma: ['BLAST+BURN', 'Lobbed blast leaving a burning pool on the floor.'],
  mortar: ['BLAST', 'Huge lobbed shells. Slow, devastating on packed bends.'],
  tesla: ['CHAIN', 'Lightning jumps foe to foe. Best in dense river.'],
  rail: ['PIERCE', 'One corridor, massive pierce. Deletes brutes/bosses in line.'],
  flak: ['BLAST', 'Tracking airburst. Bonus vs runners and sneakers.'],
  blowdart: ['VENOM', 'Fast poison darts, DoT ignores armor.'],
  acid: ['MELT', 'Acid puddle: slow + armor-melting DoT.'],
  cryo_lance: ['FREEZE', 'Piercing lance, deep chill + brief freeze.'],
  scatter: ['PUSH', 'Five knockback slugs in a cone. Point-blank river stopper.'],
  beam: ['PIERCE', 'Sustained beam down one corridor.'],
  shredder: ['SHRED', 'Spinning saw ring around a tight bend.'],
  quake: ['STUN', 'Shockwave: stun + knockback in every direction.'],
  nova: ['BLAST', '360° shockwave covering multiple branches.'],
  holy: ['STUN', 'Bell stuns everything nearby. Buys your line time.'],
  crystal_ballista: ['CHILL+PIERCE', 'Crystal bolts pierce 3 goblins and chill the river.'],
  golden_cannon: ['BLAST+GOLD', 'Wide gilded blast with +15% coin bounty on hits.'],
  obsidian_tesla: ['CHAIN+BURN', '6-chain volcanic arcs that ignite burning embers.'],
};
export function weaponRole(w) {
  const r = WEAPON_ROLES[w?.id] || ['DAMAGE', w?.desc || ''];
  return { tag: r[0], explain: r[1] };
}
export function weaponStatLine(w) {
  if (!w) return '';
  const num = (v) => String(Math.round(Number(v) * 10) / 10);
  const bits = [`DMG ${num(w.damage)}`, `RNG ${num(w.range)}`, `${num(w.rate)}/s`];
  if (w.aoe) bits.push(`BLAST ${num(w.aoe)}`);
  if (w.pierce) bits.push(`PIERCE ${w.pierce}`);
  if (w.chain) bits.push(`CHAIN ${w.chain}`);
  if (w.slow) bits.push(`SLOW ${Math.round(w.slow * 100)}%`);
  if (w.dot) bits.push(`DoT ${num(w.dot)}/s`);
  return bits.join(' · ');
}

// Enemy guide — plain-words bestiary for threat preview / how-to-play.
export const ENEMY_GUIDE = [
  { behavior: 'normal', name: 'Goblin', color: '#f5f1e2', desc: 'The river itself. Weak alone, lethal in thousands.' },
  { behavior: 'runner', name: 'Runner', color: '#7ee06a', desc: 'Fast. Slips past slow cannons — frost/repeater food.' },
  { behavior: 'armored', name: 'Armored', color: '#c8ccd4', desc: 'Flat armor eats small hits. Use BLAST, BURN or VENOM.' },
  { behavior: 'bomber', name: 'Bomber', color: '#ff9a3c', desc: 'Explodes on death, hurting its own river. Triple leak damage.' },
  { behavior: 'brute', name: 'Brute', color: '#d63a4a', desc: 'Big dark-red tank. Needs focused fire, harpoon or rail.' },
  { behavior: 'flying', name: 'Winged (Flying)', color: '#78d4ff', desc: 'Flies over ground traps & quake (IMMUNE). Resists splash; weak to Ballista, Tesla & Rail anti-air.' },
  { behavior: 'burrower', name: 'Burrower', color: '#c48f5a', desc: 'Dives underground periodically (heavy resist). Quake & Frost unburrow it for bonus damage.' },
  { behavior: 'shield', name: 'Shield', color: '#9fb6c9', desc: 'Blocks frontal pierce bolts. Weak to BLAST (Cannon/Mortar) and CHAIN (Tesla).' },
  { behavior: 'necro', name: 'Shaman', color: '#c99aff', desc: 'Raises fallen goblins. Kill it first.' },
  { behavior: 'healer', name: 'Healer', color: '#6ee08a', desc: 'Pulses green heal rings on the swarm. Priority target!' },
  { behavior: 'ghost', name: 'Ghost / Sneak', color: '#bfe8ff', desc: 'Resists physical bolts & shells. Weak to magic, Tesla, Flamer & Frost.' },
  { behavior: 'splitter', name: 'Carrier / Splitter', color: '#ff7a3c', desc: 'Armored shell that shatters into fast imps/runners on death.' },
  { behavior: 'boss', name: 'Mini-boss / Boss', color: '#f2b81e', desc: 'Big unnamed goblin inside an escort swarm. Mini-boss from raid 3 (leak 10), boss every 5 raids (leak 25).' },
  { behavior: 'golden', name: 'Golden', color: '#f5c542', desc: 'Bonus runner worth a fortune. Harmless if it leaks.' },
];

// Single-source-of-truth special enemy resistance / weakness / immunity matrix.
// Never hard-walls: reduced damage except flying vs ground-only quake/traps
// (Ballista anti-air is always unlocked from Raid 1).
const ANTI_AIR_SOURCES = new Set(['stream', 'zap', 'sniper', 'gatling', 'flak', 'beam', 'venom', 'harpoon']);
const GROUND_ONLY_SOURCES = new Set(['quake', 'pit', 'whirlpool', 'briar']);
const GROUND_SPLASH_SOURCES = new Set(['shell', 'mortar', 'magma', 'torpedo', 'aoe']);
const SHIELD_BLOCK_SOURCES = new Set(['stream', 'sniper', 'gatling', 'harpoon']);
const SHIELD_WEAK_SOURCES = new Set(['aoe', 'shell', 'mortar', 'magma', 'zap', 'cone', 'quake', 'nova']);
const GHOST_RESIST_SOURCES = new Set(['stream', 'shell', 'sniper', 'gatling', 'scatter', 'harpoon', 'shredder']);
const GHOST_WEAK_SOURCES = new Set(['zap', 'beam', 'cone', 'holy', 'nova', 'frost', 'cryo', 'dot', 'acid']);
const UNBURROW_SOURCES = new Set(['quake', 'frost', 'cryo']);

export function specialDamageMultiplier(behavior, source, opts = {}) {
  const b = String(behavior || 'normal');
  const s = String(source || '');
  if (b === 'flying') {
    if (GROUND_ONLY_SOURCES.has(s)) return { mul: 0, tag: 'IMMUNE' };
    if (ANTI_AIR_SOURCES.has(s)) return { mul: 1.45, tag: 'ANTI-AIR' };
    if (GROUND_SPLASH_SOURCES.has(s)) return { mul: 0.55, tag: 'AIR RESIST' };
    return { mul: 1, tag: null };
  }
  if (b === 'burrower') {
    if (UNBURROW_SOURCES.has(s)) return { mul: opts.burrowed ? 1.75 : 1.35, tag: opts.burrowed ? 'UNBURROW!' : 'SEISMIC', unburrow: true };
    if (opts.burrowed) return { mul: 0.25, tag: 'BURROWED' };
    return { mul: 1, tag: null };
  }
  if (b === 'shield') {
    if (SHIELD_BLOCK_SOURCES.has(s)) return { mul: 0.45, tag: 'BLOCKED' };
    if (SHIELD_WEAK_SOURCES.has(s)) return { mul: 1.35, tag: 'BREAK' };
    return { mul: 1, tag: null };
  }
  if (b === 'ghost') {
    if (GHOST_RESIST_SOURCES.has(s)) return { mul: 0.45, tag: 'PHASE' };
    if (GHOST_WEAK_SOURCES.has(s)) return { mul: 1.4, tag: 'BANISH' };
    return { mul: 1, tag: null };
  }
  return { mul: 1, tag: null };
}

export function weaponCounterHint(weapon) {
  const k = typeof weapon === 'string' ? weapon : weapon?.kind;
  if (!k) return '';
  if (k === 'stream' || k === 'sniper' || k === 'gatling' || k === 'flak') return 'Anti-Air';
  if (k === 'zap') return 'Anti-Air · vs Ghost/Shield';
  if (k === 'quake') return 'Unburrow · No Air';
  if (k === 'frost' || k === 'cryo') return 'Unburrow · vs Ghost';
  if (k === 'shell' || k === 'mortar' || k === 'magma') return 'vs Shield · Armor';
  if (k === 'cone' || k === 'beam' || k === 'holy' || k === 'nova') return 'vs Ghost';
  return '';
}

/** Threat preview for the next raid: count, modifier, objective, incoming types. */
export function threatPreview(map, raid) {
  const m = resolveMap(map);
  const plan = wavePlan(m, raid);
  const types = plan.mix
    .filter((x) => x.weight > 0.015)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 6)
    .map((x) => {
      const def = ENEMIES.find((e) => e.id === x.enemy);
      const guide = ENEMY_GUIDE.find((g) => g.behavior === def?.behavior) || ENEMY_GUIDE[0];
      return { id: x.enemy, name: def?.name || x.enemy, behavior: def?.behavior, share: x.weight, color: guide.color, desc: guide.desc };
    });
  const modifier = plan.modifier || null;
  const objective = pickRaidObjective(m, raid, plan);
  const eventText = modifier
    ? `${modifier.name.toUpperCase()} — ${modifier.desc}`
    : (plan.event === 'elite-surge' ? 'ELITE SURGE — heavy branch + bonus elite Fangs'
      : plan.event === 'golden-rush' ? 'GOLDEN SURGE — golden goblins drop huge coins'
      : null);
  const eliteNames = ELITE_MODS.filter((em) => raid >= em.minWave).map((em) => em.name);
  const beh = new Set(types.map(t => t.behavior));
  const counters = [];
  if (beh.has('flying')) counters.push('flying → BALLISTA·TESLA·RAIL');
  if (beh.has('burrower')) counters.push('burrower → QUAKE·FROST');
  if (beh.has('healer')) counters.push('healer → focus early');
  if (beh.has('shield') || beh.has('armored')) counters.push('shield/armor → BLAST·CHAIN');
  if (beh.has('ghost')) counters.push('ghost → TESLA·FLAME·FROST');
  if (beh.has('brute') || beh.has('boss')) counters.push('tanks → RAIL·FOCUS');
  if (!counters.length && types.length && types[0].share > 0.45) counters.push('swarm → BLAST·cone kill zones');
  return {
    counterHint: counters.slice(0, 3).join(' · '),
    raid, total: plan.total, event: plan.event, eventText, types,
    modifier, objective, dualKeep: !!m?.dualKeep,
    armorBonus: plan.armorBonus, eliteChance: plan.eliteChance, eliteNames, boss: plan.boss,
    goblin: goblinStyleFor(m),
    miniBoss: plan.miniBoss ? { count: plan.miniBoss } : null,
    bossInfo: plan.boss ? { count: plan.boss } : null,
  };
}

// ---------------------------------------------------------------------------
// ENEMIES — 27 enemies across 6 biomes.
// Tuned so weapons feel punchy (normal Goblin 18 HP: Lv1 Ballista 3-shots,
// Lv1 Cannon 1-shots) while the 5.2K+ river stays dense and relentless.
// ---------------------------------------------------------------------------

export const ENEMIES = [
  // Core Graveyard / Shared (11)
  {
    id: 'skeleton', name: 'Goblin', hp: 18, speed: 68, reward: 0.45,
    damage: 1, scale: 1, fromWave: 1, behavior: 'normal', armor: 0,
    desc: 'The horde itself. Weak alone, lethal in thousands pouring through the channels.',
  },
  {
    id: 'runner', name: 'Goblin Runner', hp: 12, speed: 124, reward: 0.5,
    damage: 1, scale: 0.92, fromWave: 2, behavior: 'runner', armor: 0,
    desc: 'Runs the road before your sweep comes back around. Frost and tesla food.',
  },
  {
    id: 'armored', name: 'Armored Goblin', hp: 45, speed: 58, reward: 0.9,
    damage: 2, scale: 1.05, fromWave: 3, behavior: 'armored', armor: 3,
    desc: 'Flat armor eats small fast hits. Answer with cannons, fire, or acid.',
  },
  {
    id: 'bomber', name: 'Bomber Goblin', hp: 22, speed: 92, reward: 0.75,
    damage: 3, scale: 1, fromWave: 4, behavior: 'bomber', armor: 0,
    desc: 'Explodes when killed, damaging goblins around it — and costing triple if it leaks.',
  },
  {
    id: 'brute', name: 'Goblin Brute', hp: 170, speed: 54, reward: 3.6,
    damage: 5, scale: 1.45, fromWave: 4, behavior: 'brute', armor: 2,
    desc: 'A walking wall of muscle. Rail spikes and focused fire, or it walks through.',
  },
  {
    id: 'shield', name: 'Shield Goblin', hp: 78, speed: 60, reward: 1.3,
    damage: 2, scale: 1.1, fromWave: 5, behavior: 'shield', armor: 4,
    desc: 'Its shield blocks hits from the front. Crossfire, novas, and bells ignore it.',
  },
  {
    id: 'necro', name: 'Goblin Shaman', hp: 110, speed: 58, reward: 4,
    damage: 2, scale: 1.08, fromWave: 6, behavior: 'necro', armor: 0,
    desc: 'Raises fallen goblins as it walks. Kill it first or fight the same wave twice.',
  },
  {
    id: 'ghost', name: 'Sneak Goblin', hp: 36, speed: 104, reward: 1.45,
    damage: 2, scale: 0.95, fromWave: 7, behavior: 'ghost', armor: 0,
    desc: 'Phases in and out — bolts and shells often pass through. Zap, beam, frost, and holy hold it.',
  },
  {
    id: 'direwolf', name: 'Goblin Rider', hp: 30, speed: 116, reward: 0.95,
    damage: 2, scale: 1.02, fromWave: 6, behavior: 'runner', armor: 1,
    desc: 'Fast, tough, and it does not stop for anything short of a wall of fire.',
  },
  {
    id: 'golden_skeleton', name: 'Golden Goblin', hp: 40, speed: 112, reward: 120,
    damage: 0, scale: 1.05, fromWave: 99, behavior: 'runner', armor: 0,
    desc: 'Bonus runner worth a fortune in coins. Catch it fast; it never harms the gate.',
  },
  {
    id: 'grave_king', name: 'Big Goblin', hp: 3200, speed: 52, reward: 120,
    damage: 25, scale: 2.3, fromWave: 5, behavior: 'boss', armor: 3,
    desc: 'He does not hurry. He does not need to. Everything you own, pointed at him, now.',
  },
  // Special Late-Stage Enemies (Raid 4+ gradual introduction with clear counters)
  {
    id: 'sky_imp', name: 'Winged Goblin', hp: 26, speed: 86, reward: 1.2,
    damage: 2, scale: 1.05, fromWave: 4, behavior: 'flying', armor: 0,
    desc: 'Hovers over the channel — immune to Quake & traps, resists splash, weak to Ballista, Tesla & Rail.',
  },
  {
    id: 'burrower', name: 'Burrower Goblin', hp: 62, speed: 62, reward: 1.6,
    damage: 2, scale: 1.08, fromWave: 5, behavior: 'burrower', armor: 1,
    desc: 'Periodically dives underground for heavy resist. Quake & Frost force it to surface for bonus damage.',
  },
  {
    id: 'armored_carrier', name: 'Armored Carrier', hp: 165, speed: 46, reward: 2.8,
    damage: 4, scale: 1.35, fromWave: 6, behavior: 'splitter', armor: 5,
    splitInto: 'runner', splitCount: 3,
    desc: 'Plated troop-carrier that splits into three fast Runners when cracked open.',
  },

  // Undersea (5)
  {
    id: 'drowned', name: 'Drowned Goblin', hp: 21, speed: 64, reward: 0.5,
    damage: 1, scale: 1, fromWave: 1, behavior: 'normal', armor: 0,
    desc: 'Seaweed-draped mariners marching out of the trench vents in relentless ranks.',
  },
  {
    id: 'reef_skitter', name: 'Reef Goblin', hp: 15, speed: 122, reward: 0.55,
    damage: 1, scale: 0.94, fromWave: 2, behavior: 'runner', armor: 0,
    desc: 'Scuttling armored reef crab that darts past slow cannons.',
  },
  {
    id: 'coral_crab', name: 'Coral Goblin', hp: 54, speed: 54, reward: 1.05,
    damage: 2, scale: 1.12, fromWave: 3, behavior: 'armored', armor: 4,
    desc: 'Barnacle-crusted hulk shrugging off light bolts. Harpoons and torpedoes crack it.',
  },
  {
    id: 'jelly_wisp', name: 'Jelly Goblin', hp: 39, speed: 96, reward: 1.5,
    damage: 2, scale: 0.98, fromWave: 5, behavior: 'ghost', armor: 0,
    desc: 'Translucent trench drifter that phases past physical rounds.',
  },
  {
    id: 'leviathan', name: 'Big Goblin', hp: 3500, speed: 50, reward: 135,
    damage: 25, scale: 2.35, fromWave: 5, behavior: 'boss', armor: 4,
    desc: 'Crowned deep-sea sovereign dragging a wall of tentacles toward the sea fort.',
  },

  // Volcano (4)
  {
    id: 'ash_imp', name: 'Ash Goblin', hp: 14, speed: 126, reward: 0.5,
    damage: 1, scale: 0.88, fromWave: 2, behavior: 'runner', armor: 0,
    desc: 'Sprint-born ember fiends that pour out of fissures and shattered golems.',
  },
  {
    id: 'magma_golem', name: 'Magma Goblin', hp: 130, speed: 48, reward: 2,
    damage: 4, scale: 1.25, fromWave: 3, behavior: 'splitter', armor: 2,
    splitInto: 'ash_imp', splitCount: 3,
    desc: 'Cracked basalt colossus that shatters into three Ash Imps when destroyed.',
  },
  {
    id: 'obsidian_guard', name: 'Obsidian Goblin', hp: 90, speed: 54, reward: 1.5,
    damage: 3, scale: 1.14, fromWave: 4, behavior: 'shield', armor: 5,
    desc: 'Carries a jagged volcanic tower shield. Flank it or burn around its guard.',
  },
  {
    id: 'molten_titan', name: 'Goblin Titan', hp: 3700, speed: 48, reward: 145,
    damage: 28, scale: 2.4, fromWave: 5, behavior: 'boss', armor: 5,
    desc: 'Walking caldera crowned in obsidian. Melt his escort before the main blow lands.',
  },

  // Tundra (3)
  {
    id: 'frost_walker', name: 'Frost Goblin', hp: 50, speed: 58, reward: 0.95,
    damage: 2, scale: 1.06, fromWave: 3, behavior: 'armored', armor: 3, slowResist: 0.55,
    desc: 'Icicle-clad Nordic warrior shrugging off half of every slow effect.',
  },
  {
    id: 'yeti_brute', name: 'Yeti Goblin', hp: 260, speed: 50, reward: 4,
    damage: 5, scale: 1.5, fromWave: 4, behavior: 'brute', armor: 2, slowResist: 0.45,
    desc: 'Hulking snow beast that resists chill and shrugs past light defenses.',
  },
  {
    id: 'frost_lord', name: 'Goblin Frost Lord', hp: 3450, speed: 51, reward: 135,
    damage: 25, scale: 2.3, fromWave: 5, behavior: 'boss', armor: 4, slowResist: 0.5,
    desc: 'Ruler of the frozen pass. Half-immune to cold; bring raw armor-breaking fire.',
  },

  // Jungle (2)
  {
    id: 'goblin_raider', name: 'Goblin Raider', hp: 16, speed: 118, reward: 0.5,
    damage: 1, scale: 0.92, fromWave: 2, behavior: 'runner', armor: 0,
    desc: 'Swift masked raider sprinting between mossy ruins in chattering mobs.',
  },
  {
    id: 'swamp_shaman', name: 'Swamp Shaman', hp: 96, speed: 58, reward: 3,
    damage: 2, scale: 1.05, fromWave: 4, behavior: 'healer', armor: 0,
    desc: 'Periodically heals nearby allies with pulsing emerald rites. Focus it early.',
  },

  // Desert (2)
  {
    id: 'scarab_swarm', name: 'Scarab Goblin', hp: 15, speed: 120, reward: 0.45,
    damage: 1, scale: 0.86, fromWave: 2, behavior: 'runner', armor: 0,
    desc: 'Bronze dune beetles flooding sandstone canyons in tight waves.',
  },
  {
    id: 'dune_pharaoh', name: 'Goblin Pharaoh', hp: 3600, speed: 52, reward: 140,
    damage: 25, scale: 2.3, fromWave: 5, behavior: 'boss', armor: 4,
    desc: 'Sun-crowned sovereign of the red sands. Holds strong armor and marches unhurried.',
  },
];

// ---------------------------------------------------------------------------
// ABILITIES — active panic buttons during a wave. Timing beats panic.
// ---------------------------------------------------------------------------

export const ABILITIES = [
  {
    id: 'missile', name: 'Grave Missile', kind: 'missile', cooldown: 35,
    radius: 155, damage: 230, fixedCooldown: true,
    desc: 'One heavy missile where you tap. Fixed 35s cooldown (unlock Missile Reload for kill-charged cooldown).',
  },
  {
    id: 'soul_nova', name: 'Soul Nova', kind: 'nova', cooldown: 50,
    radius: 270, damage: 150,
    desc: 'A shockwave of restless souls that also slows everything it touches.',
  },
  {
    id: 'deep_freeze', name: 'Deep Freeze', kind: 'freeze', cooldown: 45,
    radius: 310, damage: 25,
    desc: 'Freezes a whole stretch of road solid for 3.5 seconds. Buy your line time.',
  },
  {
    id: 'meteor', name: 'Falling Star', kind: 'meteor', cooldown: 70,
    radius: 210, damage: 150,
    desc: 'Calls a meteor onto the densest part of the horde. Aim where they will be.',
  },
];

// ---------------------------------------------------------------------------
// META_UPGRADES — 34 permanent upgrades bought with Fangs earned win or lose.
// Preserves all 14 legacy IDs + 11 weapon unlocks + 12 effect/roguelike upgrades.
// ---------------------------------------------------------------------------

export const META_UPGRADES = [
  // Weapon unlocks (11) — early weapons affordable after 1-2 runs!
  {
    id: 'unlock_blowdart', name: 'Venom Spitter', max: 1, baseCost: 30, growth: 1,
    desc: 'Permanently unlock Venom Spitter in every run.', perLevel: { 'unlockWeapon:blowdart': 1 },
  },
  {
    id: 'unlock_scatter', name: 'Dune Scattergun', max: 1, baseCost: 40, growth: 1,
    desc: 'Permanently unlock Dune Scattergun in every run.', perLevel: { 'unlockWeapon:scatter': 1 },
  },
  {
    id: 'unlock_tesla', name: 'Tesla Spire', max: 1, baseCost: 45, growth: 1,
    desc: 'Permanently unlock Tesla Spire (chain lightning).', perLevel: { 'unlockWeapon:tesla': 1 },
  },
  {
    id: 'unlock_hydro', name: 'Tidal Sweeper', max: 1, baseCost: 55, growth: 1,
    desc: 'Permanently unlock Tidal Sweeper on every map.', perLevel: { 'unlockWeapon:hydro_jet': 1 },
  },
  {
    id: 'unlock_flak', name: 'Iron Flak', max: 1, baseCost: 65, growth: 1,
    desc: 'Permanently unlock Iron Flak airburst cannon.', perLevel: { 'unlockWeapon:flak': 1 },
  },
  {
    id: 'unlock_rail', name: 'Widow Rail', max: 1, baseCost: 80, growth: 1,
    desc: 'Permanently unlock Widow Rail (brute killer).', perLevel: { 'unlockWeapon:rail': 1 },
  },
  {
    id: 'unlock_torpedo', name: 'Depth Torpedo', max: 1, baseCost: 85, growth: 1,
    desc: 'Permanently unlock Depth Torpedo on every map.', perLevel: { 'unlockWeapon:torpedo': 1 },
  },
  {
    id: 'unlock_cryo', name: 'Glacier Lance', max: 1, baseCost: 90, growth: 1,
    desc: 'Permanently unlock Glacier Lance on every map.', perLevel: { 'unlockWeapon:cryo_lance': 1 },
  },
  {
    id: 'unlock_magma', name: 'Magma Lobber', max: 1, baseCost: 100, growth: 1,
    desc: 'Permanently unlock Magma Lobber on every map.', perLevel: { 'unlockWeapon:magma': 1 },
  },
  {
    id: 'unlock_quake', name: 'Seismic Slammer', max: 1, baseCost: 115, growth: 1,
    desc: 'Permanently unlock Seismic Slammer shockwave turret.', perLevel: { 'unlockWeapon:quake': 1 },
  },
  {
    id: 'unlock_nova', name: 'Soul Nova', max: 1, baseCost: 130, growth: 1,
    desc: 'Permanently unlock Soul Nova 360° pulse turret.', perLevel: { 'unlockWeapon:nova': 1 },
  },

  // Core garrison & power (cheap early tiers so 1-2 runs = real growth)
  {
    id: 'war_garrisons', name: 'War Garrisons', max: 5, baseCost: 35, growth: 1.65,
    desc: '+1 starting weapon spot on every run.', perLevel: { startSpots: 1 },
  },
  {
    id: 'sharpened_bone', name: 'Sharpened Bone', max: 8, baseCost: 30, growth: 1.5,
    desc: 'All weapons deal +8% base damage.', perLevel: { damagePct: 8 },
  },
  {
    id: 'gate_reinforcement', name: 'Keep Fortification', max: 5, baseCost: 30, growth: 1.55,
    desc: '+15 Keep max HP on every map (100 base).', perLevel: { health: 15 },
  },
  {
    id: 'fortune_favor', name: 'Fortune & Luck', max: 6, baseCost: 35, growth: 1.55,
    desc: '+5% Luck: higher rarity boons and +10% bonus Fangs on Perfect Clears.', perLevel: { luckPct: 5 },
  },
  {
    id: 'quick_hands', name: 'Quick Hands', max: 8, baseCost: 35, growth: 1.5,
    desc: 'All weapons fire +6% faster.', perLevel: { ratePct: 6 },
  },
  {
    id: 'starting_arsenal', name: 'Starting Arsenal', max: 2, baseCost: 65, growth: 1.85,
    desc: 'Start runs with +1 level on starting weapons per rank.', perLevel: { startWeapons: 1 },
  },
  {
    id: 'soul_harvester', name: 'Soul Harvester', max: 6, baseCost: 35, growth: 1.5,
    desc: 'Earn +15% more Fangs from every run, win or lose.', perLevel: { metaPct: 15 },
  },
  {
    id: 'tall_towers', name: 'Tall Towers', max: 5, baseCost: 45, growth: 1.55,
    desc: 'All weapons gain +4% range.', perLevel: { rangePct: 4 },
  },
  {
    id: 'draft_rerolls', name: 'Draft Rerolls', max: 3, baseCost: 55, growth: 1.75,
    desc: '+1 free draft reroll per run.', perLevel: { draftRerolls: 1 },
  },
  {
    id: 'war_chest', name: 'War Chest', max: 5, baseCost: 35, growth: 1.55,
    desc: '+50 starting coins for weapon upgrades & Keep defense.', perLevel: { startCoins: 50 },
  },
  {
    id: 'grave_robber', name: 'Grave Robber', max: 6, baseCost: 40, growth: 1.55,
    desc: 'Kills pay +10% more coins for upgrades & Keep upkeep.', perLevel: { coinPct: 10 },
  },
  {
    id: 'eager_spirits', name: 'Eager Spirits', max: 5, baseCost: 45, growth: 1.55,
    desc: 'Abilities recharge 7% faster.', perLevel: { abilityCdPct: 7 },
  },
  {
    id: 'missile_reload', name: 'Missile Reload', max: 1, baseCost: 110, growth: 1,
    desc: 'Kills reduce Grave Missile cooldown and build Kill Charge.', perLevel: { missileKillReload: 1 },
  },
  {
    id: 'scrap_dealer', name: 'Boss Hunter', max: 4, baseCost: 40, growth: 1.55,
    desc: '+12% bonus Fangs from bosses and elites.', perLevel: { metaPct: 12 },
  },
  {
    id: 'coin_hoard', name: 'Coin Hoard', max: 5, baseCost: 50, growth: 1.6,
    desc: 'Earn +3% interest on unspent coins after each raid.', perLevel: { interestPct: 3 },
  },

  // Expansion mastery upgrades (10)
  {
    id: 'biome_mastery', name: 'Map Mastery', max: 5, baseCost: 45, growth: 1.55,
    desc: 'Biome-matched weapons deal +12% extra damage per level.', perLevel: { biomeBonusPct: 12 },
  },
  {
    id: 'trap_engineering', name: 'Deep Excavation', max: 5, baseCost: 40, growth: 1.55,
    desc: 'Pit, whirlpool, and briar traps hold +8 more foes.', perLevel: { trapCapBonus: 8 },
  },
  {
    id: 'critical_strikes', name: 'Vital Strikes', max: 6, baseCost: 45, growth: 1.55,
    desc: '+6% chance for weapon hits to deal double damage.', perLevel: { critChancePct: 6 },
  },
  {
    id: 'armor_breaker', name: 'Armor Breaker', max: 5, baseCost: 45, growth: 1.55,
    desc: 'All hits ignore +1 enemy armor per level.', perLevel: { armorPen: 1 },
  },
  {
    id: 'blast_radius', name: 'Blast Radius', max: 5, baseCost: 45, growth: 1.55,
    desc: 'Splash and aura radii expand +7% per level.', perLevel: { aoePct: 7 },
  },
  {
    id: 'elemental_potency', name: 'Element Potency', max: 5, baseCost: 40, growth: 1.5,
    desc: 'Elemental effects, DoT, and dual-element combos deal +15% damage.', perLevel: { dotPct: 15, elementPotencyPct: 15 },
  },
  {
    id: 'missile_mastery', name: 'Warhead Forge', max: 5, baseCost: 42, growth: 1.55,
    desc: 'Grave Missile deals +18% damage and recharges 6% faster.', perLevel: { missileDmgPct: 18, missileCdPct: 6 },
  },
  {
    id: 'second_wind', name: 'Revive Pact', max: 4, baseCost: 50, growth: 1.6,
    desc: 'Keep Breach gem revive costs -2 Gems per rank (min 4 Gems).', perLevel: { reviveDiscount: 2 },
  },
  {
    id: 'last_stand_fury', name: 'Overdrive Fury', max: 5, baseCost: 45, growth: 1.55,
    desc: 'Last-Stand Overdrive gains +15% combat power and +1.5s duration.', perLevel: { overdrivePct: 15, overdriveSec: 1.5 },
  },
  {
    id: 'ability_power', name: 'Relic Wrath', max: 5, baseCost: 45, growth: 1.55,
    desc: 'Active abilities deal +15% more damage.', perLevel: { abilityDmgPct: 15 },
  },
  {
    id: 'fortified_walls', name: 'Mended Gates', max: 5, baseCost: 40, growth: 1.55,
    desc: 'Restore +8 Keep HP after clearing each raid.', perLevel: { waveHeal: 8 },
  },
  {
    id: 'field_forging', name: 'Field Forging', max: 5, baseCost: 40, growth: 1.55,
    desc: 'Weapon upgrades, Keep repair & fortify cost 10% less per level.', perLevel: { upgradeDiscountPct: 10 },
  },
  {
    id: 'carnage_bounty', name: 'Carnage Bounty', max: 5, baseCost: 40, growth: 1.55,
    desc: 'Kill streak bounties pay +15% more coins.', perLevel: { streakBonusPct: 15 },
  },
];

export function metaCurrentNext(upgrade, level = 0) {
  if (!upgrade || !upgrade.perLevel) return { current: '', next: '', label: '' };
  const lv = Math.max(0, Math.floor(Number(level) || 0));
  const max = Math.max(1, Number(upgrade.max) || 1);
  const nextLv = Math.min(max, lv + 1);
  const fmtVal = (k, val) => {
    const r = Math.round(val * 10) / 10;
    if (k.startsWith('unlockWeapon:')) return val > 0 ? 'Unlocked' : 'Locked';
    if (k === 'damagePct') return `+${r}% DMG`;
    if (k === 'ratePct') return `+${r}% Rate`;
    if (k === 'rangePct') return `+${r}% Range`;
    if (k === 'health') return `+${r} Keep HP`;
    if (k === 'luckPct') return `+${r}% Luck`;
    if (k === 'startWeapons') return `+${r} Start Lv`;
    if (k === 'startSpots') return `+${r} Spot${r === 1 ? '' : 's'}`;
    if (k === 'draftRerolls') return `+${r} Reroll${r === 1 ? '' : 's'}`;
    if (k === 'metaPct') return `+${r}% Fangs`;
    if (k === 'reviveDiscount') return `-${r} Gem${r === 1 ? '' : 's'}`;
    if (k === 'overdrivePct') return `+${r}% Fury`;
    if (k === 'overdriveSec') return `+${r}s`;
    if (k === 'missileDmgPct') return `+${r}% Missile`;
    if (k === 'missileCdPct') return `-${r}% CD`;
    if (k === 'elementPotencyPct') return `+${r}% Elem`;
    if (k === 'dotPct') return `+${r}% DoT`;
    if (k === 'abilityCdPct') return `-${r}% CD`;
    if (k === 'abilityDmgPct') return `+${r}% Skill DMG`;
    if (k === 'startCoins') return `+${r}c`;
    if (k === 'coinPct') return `+${r}% Coins`;
    if (k === 'interestPct') return `+${r}% Int`;
    if (k === 'biomeBonusPct') return `+${r}% Biome`;
    if (k === 'trapCapBonus') return `+${r} Trap Cap`;
    if (k === 'critChancePct') return `+${r}% Crit`;
    if (k === 'armorPen') return `+${r} Pen`;
    if (k === 'aoePct') return `+${r}% AoE`;
    if (k === 'waveHeal') return `+${r} HP/Raid`;
    if (k === 'upgradeDiscountPct') return `-${r}% Cost`;
    if (k === 'streakBonusPct') return `+${r}% Streak`;
    if (k === 'missileKillReload') return val > 0 ? 'Active' : 'Off';
    return `${r}`;
  };
  const keys = Object.keys(upgrade.perLevel).filter((k) => !(k === 'dotPct' && 'elementPotencyPct' in upgrade.perLevel));
  const curParts = keys.map((k) => fmtVal(k, (upgrade.perLevel[k] || 0) * lv));
  const nxtParts = keys.map((k) => fmtVal(k, (upgrade.perLevel[k] || 0) * nextLv));
  const current = curParts.join(' · ');
  const next = nxtParts.join(' · ');
  const label = lv >= max ? `MAX: ${current}` : `${current} → ${next}`;
  return { current, next, label, maxed: lv >= max };
}

/**
 * Pick the clearest next meta unlock for UI progress banners (Meta Shop + Run Summary).
 * Prioritizes early weapon unlocks, +starting spot, +damage, and +keep HP.
 */
export function nextMetaUnlock(save = {}, metaUpgrades = META_UPGRADES) {
  const fangs = Math.max(0, Math.floor(Number(save?.meta) || 0));
  const levels = save?.metaLevels || {};
  const candidates = [];
  for (const u of metaUpgrades || []) {
    const lvl = Math.max(0, Math.floor(Number(levels[u.id]) || 0));
    const max = Math.max(1, Number(u.max) || 1);
    if (lvl >= max) continue;
    const cost = Math.round((Number(u.baseCost) || 0) * Math.pow(Number(u.growth) || 1, lvl));
    const isPriority = u.id.startsWith('unlock_') || u.id === 'war_garrisons' || u.id === 'sharpened_bone' || u.id === 'gate_reinforcement' || u.id === 'starting_arsenal';
    candidates.push({ upgrade: u, level: lvl, max, cost, isPriority });
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => {
    const scoreA = a.cost * (a.isPriority ? 0.92 : 1.0);
    const scoreB = b.cost * (b.isPriority ? 0.92 : 1.0);
    return scoreA - scoreB;
  });
  const pick = candidates[0];
  return {
    upgrade: pick.upgrade,
    level: pick.level,
    max: pick.max,
    cost: pick.cost,
    current: fangs,
    remaining: Math.max(0, pick.cost - fangs),
    affordable: fangs >= pick.cost,
    pct: Math.min(100, Math.round((fangs / Math.max(1, pick.cost)) * 100)),
  };
}

// ---------------------------------------------------------------------------
// Wave plans — biome-specific hordes with brutal incremental progression
// ---------------------------------------------------------------------------

const BIOME_MIX = {
  graveyard: {
    skeleton: 0.44, runner: 0.14, armored: 0.08, bomber: 0.045, brute: 0.012,
    shield: 0.055, necro: 0.028, ghost: 0.055, direwolf: 0.045,
    sky_imp: 0.055, burrower: 0.04, swamp_shaman: 0.03, armored_carrier: 0.025,
  },
  undersea: {
    drowned: 0.36, reef_skitter: 0.16, coral_crab: 0.13, jelly_wisp: 0.09,
    skeleton: 0.05, brute: 0.035, bomber: 0.035,
    sky_imp: 0.055, burrower: 0.04, swamp_shaman: 0.03, armored_carrier: 0.025,
  },
  volcano: {
    skeleton: 0.20, ash_imp: 0.24, magma_golem: 0.13, obsidian_guard: 0.12,
    bomber: 0.07, brute: 0.05, armored: 0.04,
    sky_imp: 0.06, burrower: 0.045, swamp_shaman: 0.025, armored_carrier: 0.02,
  },
  tundra: {
    frost_walker: 0.30, skeleton: 0.19, direwolf: 0.14, yeti_brute: 0.10,
    runner: 0.07, ghost: 0.055,
    sky_imp: 0.055, burrower: 0.045, swamp_shaman: 0.025, armored_carrier: 0.02,
  },
  jungle: {
    goblin_raider: 0.32, skeleton: 0.17, swamp_shaman: 0.10, runner: 0.09,
    armored: 0.07, bomber: 0.05, brute: 0.05,
    sky_imp: 0.06, burrower: 0.05, armored_carrier: 0.03,
  },
  desert: {
    scarab_swarm: 0.29, skeleton: 0.20, armored: 0.10, shield: 0.09,
    runner: 0.07, ghost: 0.05, brute: 0.05,
    sky_imp: 0.055, burrower: 0.055, swamp_shaman: 0.02, armored_carrier: 0.02,
  },
};

const DIFF_TIER = {
  HARD: 0,
  BRUTAL: 1,
  SAVAGE: 2,
  RELENTLESS: 3,
  NIGHTMARE: 4,
};

function resolveMap(map) {
  if (!map) return MAPS[0];
  if (typeof map === 'string') return MAPS.find((m) => m.id === map) || MAPS[0];
  return map;
}

// ---------------------------------------------------------------------------
// RAID MODIFIERS, MINI-OBJECTIVES, MERCY BONUS, AND MAP WEATHER (B1 & B3)
// ---------------------------------------------------------------------------

export const RAID_MODIFIERS = [
  { id: 'golden_river',   name: 'Golden River',   short: 'GOLD RIVER', desc: 'Golden goblins surge (+25% coins)',           coinMul: 1.25, event: 'golden-rush' },
  { id: 'tailwind',       name: 'Tailwind',       short: 'TAILWIND',   desc: '+14% enemy speed · +30% coins',               speedMul: 1.14, coinMul: 1.30 },
  { id: 'armored_column', name: 'Armored Column', short: 'ARMORED',    desc: '+1 enemy armor · +20% coins',                 armorAdd: 1, coinMul: 1.20, bias: 'armored' },
  { id: 'elite_surge',    name: 'Elite Surge',    short: 'ELITE SURGE',desc: '+45% elites · bonus Fangs on elite kills',    eliteMul: 1.45, event: 'elite-surge' },
  { id: 'foggy_veil',     name: 'Foggy Veil',     short: 'FOG (RNG-)', desc: '-12% turret range · +20% Fangs',              rangeMul: 0.88, fangMul: 1.20 },
  { id: 'runner_rush',    name: 'Runner Rush',    short: 'RUNNER RUSH',desc: 'More runners (+10% speed) · +18% coins',      speedMul: 1.10, coinMul: 1.18, bias: 'runner' },
];

export function raidModifierFor(map, raid) {
  const r = Math.max(1, Math.floor(raid) || 1);
  if (r <= 1) return null; // Raid 1 stays clean for learning
  const m = resolveMap(map);
  let seed = 0;
  const idStr = String(m?.id || 'boot-hill');
  for (let i = 0; i < idStr.length; i++) seed = (seed * 31 + idStr.charCodeAt(i)) >>> 0;
  // Keep Raid 2 modifiers friendly (no speed-boost or range-nerf on R2)
  const pool = r === 2 ? RAID_MODIFIERS.filter((x) => x.id === 'golden_river' || x.id === 'armored_column') : RAID_MODIFIERS;
  const idx = (seed + r * 5) % pool.length;
  return pool[idx] || null;
}

export function pickRaidObjective(map, raid, plan = null) {
  const r = Math.max(1, Math.floor(raid) || 1);
  const p = plan || wavePlan(map, r);
  if (r === 1) {
    return { id: 'no_leak', kind: 'no_leak', target: 1, label: '0 Leaks', desc: 'Clear Raid 1 with 0 leaks', coins: 20, fangs: 8, gems: 0 };
  }
  if ((p.boss || 0) > 0) {
    return { id: 'kill_boss', kind: 'kill_boss', target: p.boss, label: `Slay ${p.boss} Boss`, desc: 'Defeat the big goblin', coins: 45, fangs: 15, gems: 1 };
  }
  const hasFlying = (p.mix || []).some((x) => {
    const def = ENEMIES.find((e) => e.id === x.enemy);
    return def?.behavior === 'flying' && x.weight >= 0.03;
  });
  if (hasFlying && r % 3 === 1) {
    const target = Math.min(25, 8 + r * 2);
    return { id: 'kill_flying', kind: 'kill_flying', target, label: `Slay ${target} Flying`, desc: `Down ${target} winged goblins`, coins: 32, fangs: 12, gems: 0 };
  }
  if (r >= 3 && (p.eliteChance || 0) >= 0.04 && r % 3 === 0) {
    const target = Math.min(24, 4 + r * 2);
    return { id: 'kill_elites', kind: 'kill_elites', target, label: `Slay ${target} Elites`, desc: `Eliminate ${target} elite goblins`, coins: 35, fangs: 14, gems: 0 };
  }
  if (r % 2 === 0) {
    const target = Math.min(250, 60 + r * 20);
    return { id: 'streak', kind: 'streak', target, label: `${target}× Streak`, desc: `Hit a ${target}× killstreak`, coins: 25 + r * 3, fangs: 10, gems: 0 };
  }
  return { id: 'survive_hp', kind: 'survive_hp', target: 80, label: 'Keep ≥80% HP', desc: 'Finish raid with ≥80% Keep HP', coins: 28 + r * 3, fangs: 12, gems: 0 };
}

export const MERCY_TIERS = [
  { minDeaths: 2, level: 1, coins: 40,  hp: 15, enemyHpMul: 0.92, label: 'Mercy +1' },
  { minDeaths: 3, level: 2, coins: 75,  hp: 25, enemyHpMul: 0.86, label: 'Mercy +2' },
  { minDeaths: 4, level: 3, coins: 110, hp: 35, enemyHpMul: 0.80, label: 'Mercy +3' },
];

export function mercyBonusFor(deaths = 0) {
  const d = Math.max(0, Math.floor(Number(deaths) || 0));
  let best = null;
  for (const t of MERCY_TIERS) {
    if (d >= t.minDeaths) best = t;
  }
  return best;
}

export const BIOME_WEATHER = {
  graveyard: { id: 'rain',       name: 'Downpour Rain', short: 'RAIN (SLOW)',  dur: 7.0, enemySpeedMul: 0.82, rateMul: 1.0,  burnDps: 0, color: '#8ac4dc' },
  undersea:  { id: 'rain',       name: 'Squall Rain',   short: 'RAIN (SLOW)',  dur: 7.0, enemySpeedMul: 0.82, rateMul: 1.0,  burnDps: 0, color: '#78d4cc' },
  jungle:    { id: 'rain',       name: 'Monsoon Rain',  short: 'RAIN (SLOW)',  dur: 7.0, enemySpeedMul: 0.82, rateMul: 1.0,  burnDps: 0, color: '#88d48c' },
  volcano:   { id: 'ember_wind', name: 'Ember Wind',    short: 'EMBER WIND',   dur: 7.0, enemySpeedMul: 1.0,  rateMul: 1.12, burnDps: 6, color: '#f49a3c' },
  desert:    { id: 'ember_wind', name: 'Scorch Wind',   short: 'SCORCH WIND',  dur: 7.0, enemySpeedMul: 1.0,  rateMul: 1.12, burnDps: 5, color: '#f2be5c' },
  tundra:    { id: 'frost_gale', name: 'Frost Gale',    short: 'FROST GALE',   dur: 7.0, enemySpeedMul: 0.78, rateMul: 1.0,  burnDps: 0, color: '#a8e4f6' },
};

export function weatherForMap(map) {
  const m = resolveMap(map);
  const b = String(m?.biome || 'graveyard').toLowerCase();
  return BIOME_WEATHER[b] || BIOME_WEATHER.graveyard;
}

/**
 * Plan one raid (scales indefinitely — no campaign wave cap).
 * Smoothed Raids 2–5 curve (so human players feel thrill & growth instead of
 * an instant Raid 2 wall), steeper R6+ scaling so meta progression matters.
 */
export function wavePlan(map, raid) {
  const m = resolveMap(map);
  const tier = DIFF_TIER[m.difficulty] ?? 0;
  const r = Math.max(1, Math.floor(raid) || 1);
  const modifier = raidModifierFor(m, r);

  let total;
  let spawnWindow;
  let hpMul;
  let rewardMul;
  let speedMul;
  let armorBonus;
  let eliteChance;

  if (r === 1) {
    total = Math.round(680 * (1 + tier * 0.05));
    spawnWindow = 18;
    hpMul = 0.14 * (1 + tier * 0.10);
    rewardMul = 0.13;
    speedMul = 0.88 + tier * 0.025;
    armorBonus = 0;
    eliteChance = 0;
  } else if (r === 2) {
    // Gentler R2: survivable-ish even without upgrades, clean clear with upgrades/pierce/cannon.
    total = Math.round(1050 * (1 + tier * 0.04));
    spawnWindow = 22;
    hpMul = 0.175 * (1 + tier * 0.12);
    rewardMul = 0.072;
    speedMul = 0.94 + tier * 0.025;
    armorBonus = 0;
    eliteChance = 0.015;
  } else if (r === 3) {
    total = Math.round(2300 * (1 + tier * 0.04));
    spawnWindow = 26;
    hpMul = 0.66 * (1 + tier * 0.16);
    rewardMul = 0.034;
    speedMul = 1.13 + tier * 0.025;
    armorBonus = 0;
    eliteChance = 0.04;
  } else if (r === 4) {
    total = Math.round(3700 * (1 + tier * 0.04));
    spawnWindow = 27;
    hpMul = 1.22 * (1 + tier * 0.18);
    rewardMul = 0.023;
    speedMul = 1.24 + tier * 0.025;
    armorBonus = 1;
    eliteChance = 0.075;
  } else if (r === 5) {
    total = Math.round(5200 * (1 + tier * 0.04));
    spawnWindow = 28;
    hpMul = 2.15 * (1 + tier * 0.20);
    rewardMul = 0.017;
    speedMul = 1.34 + tier * 0.025;
    armorBonus = 1;
    eliteChance = 0.11;
  } else {
    // Steeper R6+ so fresh runs peak around R6-8 and meta upgrades push much deeper
    total = Math.min(130000, Math.round(6900 * Math.pow(1.22, r - 6) * (1 + tier * 0.04)));
    spawnWindow = 28 + Math.min(10, (r - 5) * 1.1);
    hpMul = (4.6 * Math.pow(2.05, Math.min(4, r - 6)) * Math.pow(1.66, Math.max(0, r - 10))) * (1 + tier * 0.22);
    rewardMul = 0.014 * Math.pow(0.985, r - 6);
    speedMul = Math.min(2.25, 1.45 + (r - 6) * 0.06 + tier * 0.025);
    armorBonus = Math.floor((r - 2) / 2) + Math.floor(tier / 2);
    eliteChance = Math.min(0.38, 0.14 + (r - 6) * 0.035 + tier * 0.018);
  }

  // Apply active raid modifier adjustments
  if (modifier) {
    if (modifier.speedMul) speedMul = Math.min(2.35, speedMul * modifier.speedMul);
    if (modifier.armorAdd) armorBonus += modifier.armorAdd;
    if (modifier.eliteMul) eliteChance = Math.min(0.45, eliteChance * modifier.eliteMul);
    if (modifier.coinMul) rewardMul *= modifier.coinMul;
  }
  const interval = spawnWindow / total;

  const boss = r % 5 === 0 ? Math.min(4, Math.floor(r / 5)) : 0;
  const bossHpMul = hpMul * (1 + Math.max(0, Math.floor(r / 5) - 1) * 0.45) * 1.12;
  const bossId = m.bossId || 'grave_king';
  // Mini-boss: first at raid 3, then every non-boss raid, recurring stronger.
  const miniBoss = (r >= 3 && !boss) ? Math.min(3, 1 + Math.floor((r - 3) / 4)) : 0;
  const miniHpMul = bossHpMul * 0.28;

  const mixTable = BIOME_MIX[m.biome] || BIOME_MIX.graveyard;
  const mix = [];
  if (r === 1) {
    // Raid 1 is ALWAYS basic normal goblins only so players learn placement cleanly
    const basicId = m.biome === 'undersea' ? 'drowned' : 'skeleton';
    mix.push({ enemy: basicId, weight: 1 });
  } else {
    const effectiveWave = r + (r >= 3 ? tier : 0);
    let weightSum = 0;
    for (const e of ENEMIES) {
      const share = mixTable[e.id];
      if (!share || effectiveWave < e.fromWave) continue;
      const ramp = Math.min(1, (effectiveWave - e.fromWave + 1.5) / 3.0);
      let weight = share * ramp;
      // Keep R2 runner share gentle so runners don't overwhelm new players
      if (r === 2 && e.behavior === 'runner') weight = Math.min(weight, 0.08);
      if (modifier?.bias === 'runner' && e.behavior === 'runner') weight *= 1.65;
      if (modifier?.bias === 'armored' && (e.behavior === 'armored' || e.behavior === 'shield')) weight *= 1.6;
      mix.push({ enemy: e.id, weight });
      weightSum += weight;
    }
    if (weightSum > 0) {
      for (const entry of mix) entry.weight /= weightSum;
    } else {
      mix.push({ enemy: 'skeleton', weight: 1 });
    }
  }

  const event = boss ? 'boss' : (modifier?.event || (r >= 3 && r % 4 === 3 ? 'elite-surge' : (r % 3 === 2 ? 'golden-rush' : null)));
  return { total, interval, mix, hpMul, bossHpMul, rewardMul, speedMul, armorBonus, eliteChance, boss, bossId, miniBoss, miniHpMul, event, modifier };
}

// ---------------------------------------------------------------------------
// RAID_PHASES — waves-within-raid pacing (lull -> surge -> elite spike -> final)
// Keeps total enemy count & HP curve intact while creating clear tension peaks.
// ---------------------------------------------------------------------------

export const RAID_PHASES = [
  { id: 'opening', start: 0.00, end: 0.22, rateMul: 1.85, eliteMul: 0.90, bias: null,     label: '',             tone: 'calm' },
  { id: 'lull1',   start: 0.22, end: 0.30, rateMul: 0.78, eliteMul: 0.60, bias: null,     label: 'LULL',         tone: 'lull' },
  { id: 'surge1',  start: 0.30, end: 0.56, rateMul: 1.55, eliteMul: 1.15, bias: 'swarm',  label: 'SURGE!',       tone: 'surge' },
  { id: 'lull2',   start: 0.56, end: 0.63, rateMul: 0.75, eliteMul: 0.70, bias: null,     label: 'LULL',         tone: 'lull' },
  { id: 'elite',   start: 0.63, end: 0.84, rateMul: 1.38, eliteMul: 2.10, bias: 'heavy',  label: 'ELITE SPIKE!', tone: 'elite' },
  { id: 'final',   start: 0.84, end: 1.01, rateMul: 1.72, eliteMul: 1.50, bias: 'swarm',  label: 'FINAL SURGE!', tone: 'final' },
];

export function raidPhaseAt(frac) {
  const f = Math.max(0, Math.min(1, Number(frac) || 0));
  for (let i = 0; i < RAID_PHASES.length; i++) {
    const p = RAID_PHASES[i];
    if (f >= p.start && f < p.end) return p;
  }
  return RAID_PHASES[RAID_PHASES.length - 1];
}

// ---------------------------------------------------------------------------
// UNIFIED WEAPON UPGRADING — Lv 1..25 per weapon type per run.
// Bought with coins between raids (x1 / x10 / MAX) OR gained as FREE levels
// (+1 / +3 FREE) from the after-raid draft — ONE shared level system.
//
// MASTERY MILESTONES (Lv 5 / 10 / 15 / 20 / 25):
// Legacy Lv3/Lv6 Evolutions are cleanly remapped onto Mastery I (Lv5) and
// Mastery II (Lv10), followed by Overdrive (Lv15), Apex (Lv20), and
// Grandmaster (Lv25) so every 5 levels unlocks a tangible family bonus.
// ---------------------------------------------------------------------------

export const MAX_WEAPON_LEVEL = 25;
export const WEAPON_MASTERY_LEVELS = [5, 10, 15, 20, 25];

// ---------------------------------------------------------------------------
// DRAG-AND-MERGE TIERS (Build phase only, max 3 merges per weapon: I / II / III)
// Simple rule: same weapon type + weapon type level >= 5 + target tier < 3.
// ---------------------------------------------------------------------------

export const MAX_MERGE_TIER = 3;
export const MERGE_MIN_LEVEL = 5;
export const MERGE_BASE_COSTS = [0, 150, 350, 750];

/**
 * Placement cost for a weapon, escalating +20% per same-type already placed (rounded).
 * Ballista (base 50): 50 -> 60 -> 72 (sum 182 for 3).
 */
export function placementCost(weapon, placedSameType = 0) {
  const w = resolveWeapon(weapon);
  const base = Math.max(10, Math.round(Number(w?.cost) || 50));
  const n = Math.max(0, Math.floor(Number(placedSameType) || 0));
  return Math.round(base * Math.pow(1.20, n));
}

/**
 * Merge cost scaling by target merge tier (I / II / III) and weapon base cost.
 * Cannon (90): 150 / 350 / 750; Ballista (50): 135 / 310 / 665.
 */
export function mergeCost(weapon, nextTier = 1) {
  const w = resolveWeapon(weapon);
  const t = Math.max(1, Math.min(MAX_MERGE_TIER, Math.floor(Number(nextTier) || 1)));
  const base = MERGE_BASE_COSTS[t] || 150;
  const wCost = Math.max(30, Number(w?.cost) || 50);
  const scale = 0.75 + (wCost / 200) * 0.55;
  return Math.max(25, Math.round((base * scale) / 5) * 5);
}

/**
 * Sell / remove refund: 70% of placement cost paid (or base cost for legacy/restored).
 */
export function sellRefund(weapon, paidCost = null, sellPct = 0.70) {
  const w = resolveWeapon(weapon);
  const base = (Number.isFinite(Number(paidCost)) && Number(paidCost) > 0)
    ? Number(paidCost)
    : Math.max(10, Math.round(Number(w?.cost) || 50));
  const pct = Math.max(0.1, Math.min(1, Number(sellPct) || 0.70));
  return Math.max(1, Math.round(base * pct));
}

export const MERGE_TIERS = [
  { tier: 0, roman: '',    label: 'Base',      dmgMul: 1.00, rateMul: 1.00, rangeMul: 1.00, aoeMul: 1.00, scaleMul: 1.00, badgeColor: null,      ringColor: null },
  { tier: 1, roman: 'I',   label: 'Merge I',   dmgMul: 1.75, rateMul: 1.04, rangeMul: 1.05, aoeMul: 1.08, scaleMul: 1.14, badgeColor: '#c99742', ringColor: 0xd9a84e },
  { tier: 2, roman: 'II',  label: 'Merge II',  dmgMul: 2.90, rateMul: 1.08, rangeMul: 1.10, aoeMul: 1.16, scaleMul: 1.27, badgeColor: '#6ab8d8', ringColor: 0x72c8e8 },
  { tier: 3, roman: 'III', label: 'Merge III', dmgMul: 4.60, rateMul: 1.12, rangeMul: 1.15, aoeMul: 1.25, scaleMul: 1.40, badgeColor: '#f2c84b', ringColor: 0xf4cf58 },
];

export const MERGE_PATTERNS = {
  cannon:      ['1 Heavy Shell',    '3-Shell Salvo',    'Cluster Rain',      'Mega Shell'],
  ballista:    ['1 Bolt',           '3-Bolt Fan',       '5-Bolt Fan',        'Rail Lance'],
  tesla:       ['Chain Arc',        'Chain+ (+2)',      'Forked Lightning',  'Storm Nova'],
  frost:       ['Frost Pulse',      'Wide Deep Chill',  'Glacial Wave',      'Blizzard Freeze'],
  flamer:      ['Flame Cone',       'Long Scorch Cone', 'Twin Split Jets',   'Triple Inferno Jets'],
  gatling:     ['Single Stream',    'Twin Streams',     'Triple Streams',    'Quad Bullet Storm'],
  mortar:      ['Single Shell',     'Twin Shells',      'Cluster Mortar',    'Siege Cluster Rain'],
  harpoon:     ['Barbed Spear',     'Twin Chain Spear', 'Multi-Chain Fan',   'Kraken Anchor Net'],
  hydro_jet:   ['Water Sweep',      'Wide Riptide',     'Twin Surge Jets',   'Tsunami Sweep'],
  torpedo:     ['Single Torpedo',   'Twin Torpedoes',   'Cluster Torpedoes', 'Depth Barrage'],
  coral_spire: ['Shock Pulse',      'Wide Venom Pulse', 'Double Shock Ring', 'Reef Tempest'],
  magma:       ['Lava Shell',       'Twin Lava Shells', 'Caldera Cluster',   'Eruption Barrage'],
  rail:        ['Rail Spike',       'Heavy Rail Beam',  'Twin Rail Lance',   'Obliterator Lance'],
  flak:        ['Airburst',         'Twin Airburst',    'Triple Shrapnel',   'Skyshatter Volley'],
  blowdart:    ['Venom Dart',       'Twin Darts',       'Triple Plague Fan', 'Blight Volley'],
  acid:        ['Acid Glob',        'Wide Mire Glob',   'Twin Acid Globs',   'Meltdown Volley'],
  cryo_lance:  ['Ice Lance',        'Twin Ice Lances',  'Triple Freeze Fan', 'Absolute Lance'],
  scatter:     ['5-Slug Blast',     '7-Slug Blast',     '9-Slug Wall',       '12-Slug Cannonade'],
  beam:        ['Sunbeam',          'Wide Solar Ray',   'Twin Solar Beams',  'Supernova Beam'],
  shredder:    ['Saw Ring',         'Wide Twin Saws',   'Razor Storm Ring',  'Whirlwind Blades'],
  quake:       ['Ground Slam',      'Heavy Shockwave',  'Twin Tremor Slam',  'Cataclysm Quake'],
  nova:        ['Soul Pulse',       'Wide Nova Wave',   'Double Astral Ring','Supernova Pulse'],
  holy:        ['Chapel Toll',      'Wide Smite Ring',  'Twin Bell Toll',    'Judgment Sanctum'],
  crystal_ballista: ['Crystal Bolt', '3-Crystal Fan',    '5-Crystal Pierce',  'Glacier Rail'],
  golden_cannon:    ['Gilded Shell', '3-Gold Salvo',     'Gilded Cluster',    'Royal Mega Shell'],
  obsidian_tesla:   ['Ember Arc',    'Ember Chain+ (+2)','Forked Wildfire',   'Volcanic Storm'],
};

export function mergeTierInfo(tier = 0) {
  const t = Math.max(0, Math.min(MAX_MERGE_TIER, Math.floor(Number(tier) || 0)));
  return MERGE_TIERS[t] || MERGE_TIERS[0];
}

export function mergePatternFor(weapon, tier = 0) {
  const w = resolveWeapon(weapon);
  const t = Math.max(0, Math.min(MAX_MERGE_TIER, Math.floor(Number(tier) || 0)));
  const arr = MERGE_PATTERNS[w?.id];
  if (arr && arr[t]) return arr[t];
  return ['Base Pattern', 'Merged I Pattern', 'Merged II Pattern', 'Merged III Pattern'][t];
}

/**
 * Validate dragging/merging `source` turret into `target` turret.
 * Returns { ok: boolean, reason: string|null, nextTier: number }.
 */
export function canMergeTurrets(source, target, weaponLevels = {}) {
  if (!source || !target || source === target) {
    return { ok: false, reason: null, nextTier: 0 };
  }
  const sid = source.weapon?.id || source.weaponId;
  const tid = target.weapon?.id || target.weaponId;
  if (!sid || sid !== tid) {
    return { ok: false, reason: 'Need same weapon', nextTier: 0 };
  }
  const lv = Math.max(1, Math.floor(Number(weaponLevels?.[sid]) || source.level || 1));
  if (lv < MERGE_MIN_LEVEL) {
    return { ok: false, reason: `Need Lv${MERGE_MIN_LEVEL}`, nextTier: 0 };
  }
  const sTier = Math.max(0, Math.floor(Number(source.mergeTier) || 0));
  const tTier = Math.max(0, Math.floor(Number(target.mergeTier) || 0));
  if (tTier >= MAX_MERGE_TIER || sTier >= MAX_MERGE_TIER) {
    return { ok: false, reason: `Max merges (${MAX_MERGE_TIER})`, nextTier: tTier };
  }
  const nextTier = Math.min(MAX_MERGE_TIER, tTier + sTier + 1);
  return { ok: true, reason: null, nextTier };
}

// ---------------------------------------------------------------------------
// MID-LEVEL UNIQUE ATTACKS (Unlocks at Lv 13 for every weapon type)
// Periodic cooldown proc during battle with telegraph + tiny turret arc pip.
// ---------------------------------------------------------------------------

export const UNIQUE_ATTACK_LEVEL = 13;

export const WEAPON_UNIQUE_ATTACKS = {
  cannon:      { id: 'carpet_barrage',  name: 'Carpet Barrage',   cooldown: 18, color: '#f09a44', shortDesc: 'Carpet Barrage every 18s',   desc: 'Rains 5 explosive shells down the lane.' },
  ballista:    { id: 'piercing_volley', name: 'Piercing Volley',  cooldown: 14, color: '#7cc4ff', shortDesc: 'Piercing Volley every 14s',  desc: 'Fires a 9-bolt fan with massive pierce.' },
  frost:       { id: 'frost_nova',      name: 'Frost Nova Freeze',cooldown: 16, color: '#9ee8ff', shortDesc: 'Frost Nova Freeze every 16s',desc: 'Freezes all foes in wide range for 2.2s.' },
  tesla:       { id: 'overcharge_chain',name: 'Overcharge Chain', cooldown: 15, color: '#c4a4ff', shortDesc: 'Overcharge Chain every 15s', desc: 'Leaps lightning across 14 foes with stun.' },
  flamer:      { id: 'firestorm_patch', name: 'Firestorm Patch',  cooldown: 16, color: '#ff7d3c', shortDesc: 'Firestorm Patch every 16s',  desc: 'Ignites 3 roaring firestorm pools downrange.' },
  gatling:     { id: 'bullet_hose',     name: 'Bullet Hose',      cooldown: 14, color: '#f5d472', shortDesc: 'Bullet Hose every 14s',      desc: 'Unleashes a rapid 18-bolt shredder burst.' },
  mortar:      { id: 'meteor_cluster',  name: 'Meteor Cluster',   cooldown: 20, color: '#e68c4c', shortDesc: 'Meteor Cluster every 20s',   desc: 'Drops a giant shell splitting into 8 clusters.' },
  harpoon:     { id: 'drag_net',        name: 'Drag-Net',         cooldown: 16, color: '#6ce0d0', shortDesc: 'Drag-Net every 16s',         desc: 'Casts a 5-spear net dragging & stunning packs.' },
  hydro_jet:   { id: 'tidal_wall',      name: 'Tidal Wall',       cooldown: 15, color: '#6cc8f0', shortDesc: 'Tidal Wall every 15s',       desc: 'Sweeps a pressurized wave shoving the river back.' },
  torpedo:     { id: 'salvo_spread',    name: 'Torpedo Salvo',    cooldown: 18, color: '#6aa4e8', shortDesc: 'Torpedo Salvo every 18s',    desc: 'Launches 4 homing torpedoes into clusters.' },
  coral_spire: { id: 'reef_maelstrom',  name: 'Reef Maelstrom',   cooldown: 16, color: '#78e6d4', shortDesc: 'Reef Maelstrom every 16s',   desc: 'Pulses a triple venomous electric wave.' },
  magma:       { id: 'volcanic_fissure',name: 'Volcanic Fissure', cooldown: 18, color: '#f27834', shortDesc: 'Volcanic Fissure every 18s', desc: 'Erupts 4 burning lava pools down the lane.' },
  rail:        { id: 'hyper_lance',     name: 'Hyper Lance',      cooldown: 17, color: '#ffe588', shortDesc: 'Hyper Lance every 17s',      desc: 'Fires a scorching 3× DMG corridor beam.' },
  flak:        { id: 'sky_barrage',     name: 'Sky Barrage',      cooldown: 15, color: '#9cd688', shortDesc: 'Sky Barrage every 15s',      desc: 'Fires 6 rapid airburst flak explosions.' },
  blowdart:    { id: 'venom_cloud',     name: 'Venom Cloud',      cooldown: 14, color: '#8ee668', shortDesc: 'Venom Cloud every 14s',      desc: 'Blankets the lane in a wide toxic dart cloud.' },
  acid:        { id: 'caustic_deluge',  name: 'Caustic Deluge',   cooldown: 16, color: '#b4e058', shortDesc: 'Caustic Deluge every 16s',   desc: 'Drops 3 overlapping corrosive acid puddles.' },
  cryo_lance:  { id: 'glacier_shatter', name: 'Glacier Shatter',  cooldown: 16, color: '#9cecff', shortDesc: 'Glacier Shatter every 16s',  desc: 'Fires 3 freezing lances that stun & pierce.' },
  scatter:     { id: 'thunder_wall',    name: 'Thunder Wall',     cooldown: 14, color: '#f0b858', shortDesc: 'Thunder Wall every 14s',     desc: 'Blasts a 14-slug knockback wall downrange.' },
  beam:        { id: 'solar_flare',     name: 'Solar Flare',      cooldown: 17, color: '#ffe668', shortDesc: 'Solar Flare every 17s',      desc: 'Sweeps a wide scorching sunbeam flare.' },
  shredder:    { id: 'whirlwind_blades',name: 'Whirlwind Blades', cooldown: 15, color: '#e88cb4', shortDesc: 'Whirlwind Blades every 15s', desc: 'Flings 8 radial saw blades slicing nearby packs.' },
  quake:       { id: 'tectonic_rupture',name: 'Tectonic Rupture', cooldown: 18, color: '#d89b60', shortDesc: 'Tectonic Rupture every 18s', desc: 'Triggers a double seismic shockwave & stun.' },
  nova:        { id: 'astral_collapse', name: 'Astral Collapse',  cooldown: 18, color: '#b894f2', shortDesc: 'Astral Collapse every 18s',  desc: 'Unleashes dual 360° slowing blast waves.' },
  holy:        { id: 'sanctum_toll',    name: 'Sanctum Toll',     cooldown: 18, color: '#f5dc78', shortDesc: 'Sanctum Toll every 18s',     desc: 'Tolls a wide golden shockwave stunning foes.' },
  crystal_ballista: { id: 'prism_volley', name: 'Prism Volley',   cooldown: 14, color: '#7ee6ff', shortDesc: 'Prism Volley every 14s',     desc: 'Fires a 9-crystal frost fan that slows & pierces.' },
  golden_cannon:    { id: 'gilded_barrage', name: 'Gilded Barrage', cooldown: 18, color: '#f5d25c', shortDesc: 'Gilded Barrage every 18s', desc: 'Rains 5 golden shells with bonus coin drops.' },
  obsidian_tesla:   { id: 'magma_storm', name: 'Magma Storm',     cooldown: 15, color: '#f0864c', shortDesc: 'Magma Storm every 15s',      desc: 'Chains scorching lightning through 14 foes.' },
};

export function weaponUniqueAttack(weapon) {
  const w = resolveWeapon(weapon);
  return WEAPON_UNIQUE_ATTACKS[w?.id] || {
    id: 'overdrive_burst', name: 'Overdrive Burst', cooldown: 16, color: '#f2c84b',
    shortDesc: 'Overdrive Burst every 16s', desc: 'Unleashes an amplified weapon volley.',
  };
}

// ---------------------------------------------------------------------------
// SPECIAL MECHANICS: ELEMENTAL COMBOS & KILL-CHARGED ABILITIES
// 1. SHATTER: Frozen/Chilled enemies take +50% BLAST damage!
// 2. TOXIC BLAST: Burning + Venom/Acid triggers a toxic AoE explosion!
// 3. KILL CHARGE: Kills charge active abilities faster (100% = Overcharge -4s CDs).
// ---------------------------------------------------------------------------

export const ELEMENTAL_COMBOS = {
  shatter: {
    id: 'shatter',
    name: 'SHATTER',
    dmgMul: 1.5,
    color: '#9eeeff',
    shortDesc: 'Frozen/Chilled + Blast = +50% SHATTER DMG',
  },
  toxic: {
    id: 'toxic',
    name: 'TOXIC BLAST',
    radius: 86,
    baseDamage: 26,
    perWave: 9,
    cooldownPerEnemy: 1.4,
    color: '#b6f268',
    shortDesc: 'Burning + Venom/Acid = TOXIC BLAST AoE',
  },
};

export const ABILITY_KILL_CHARGE = {
  cdShavePerKill: 0.035,
  maxShavePerSec: 0.75,
  chargePerKill: 0.005, // 200 kills = 100% Overcharge
  overchargeShaveSec: 4.0,
};

const CHILL_WEAPON_IDS = new Set(['frost', 'cryo_lance', 'hydro_jet', 'crystal_ballista']);
const SHATTER_BLAST_IDS = new Set(['cannon', 'mortar', 'torpedo', 'flak', 'quake', 'nova', 'golden_cannon']);
const BURN_WEAPON_IDS = new Set(['flamer', 'magma', 'obsidian_tesla']);
const VENOM_WEAPON_IDS = new Set(['blowdart', 'acid', 'coral_spire']);

export function weaponComboTag(weapon) {
  const w = resolveWeapon(weapon);
  if (!w) return null;
  if (CHILL_WEAPON_IDS.has(w.id)) return 'Combo: Frozen + Blast = +50% SHATTER';
  if (SHATTER_BLAST_IDS.has(w.id)) return 'Combo: +50% SHATTER vs Frozen/Chilled';
  if (BURN_WEAPON_IDS.has(w.id)) return 'Combo: Burn + Venom/Acid = TOXIC BLAST';
  if (VENOM_WEAPON_IDS.has(w.id)) return 'Combo: Venom/Acid + Burn = TOXIC BLAST';
  return null;
}

const BLAST_KINDS = new Set(['shell', 'mortar', 'magma', 'torpedo', 'flak', 'acid']);
const CONTROL_KINDS = new Set(['frost', 'hydro', 'quake', 'holy', 'nova', 'coral', 'shredder']);
const PROJ_KINDS = new Set(['stream', 'sniper', 'gatling', 'harpoon', 'venom', 'cryo', 'scatter', 'beam']);

function resolveWeapon(weapon) {
  if (weapon && typeof weapon === 'object') return weapon;
  return WEAPONS.find((w) => w.id === weapon) || WEAPONS[0];
}

export function weaponFamily(weapon) {
  const w = resolveWeapon(weapon);
  if (w.kind === 'zap') return 'chain';
  if (w.kind === 'cone') return 'burn';
  if (BLAST_KINDS.has(w.kind)) return 'blast';
  if (CONTROL_KINDS.has(w.kind)) return 'control';
  return 'projectile';
}

export function weaponMasteryMilestones(weapon) {
  const w = resolveWeapon(weapon);
  const fam = weaponFamily(w);
  const evo1 = WEAPON_EVOLUTIONS[w.id] || { name: 'Mastery I', desc: '+12% DMG & core upgrade.' };
  const evo2 = WEAPON_EVOLUTIONS_T2[w.id] || { name: 'Mastery II', desc: '+14% DMG & heavy empowerment.' };
  const m3 = fam === 'blast'
    ? { name: 'Overdrive Blast', desc: '+22% Blast Radius & +15% DMG' }
    : fam === 'chain'
      ? { name: 'High Voltage', desc: '+2 Chain Jumps & +15% DMG' }
      : fam === 'control'
        ? { name: 'Wide Pulse', desc: '+16% Range & stronger slow/stun' }
        : fam === 'burn'
          ? { name: 'Wildfire Cone', desc: '+30% Burn DoT & wider cone' }
          : (w.kind === 'scatter'
            ? { name: 'Lead Storm', desc: '+2 Pellets & +15% Fire Rate' }
            : { name: 'Piercing Volley', desc: '+2 Pierce & +15% Fire Rate' });
  const m4 = fam === 'blast'
    ? { name: 'Apex Ordnance', desc: '+22% DMG & +18% Blast Radius' }
    : fam === 'chain'
      ? { name: 'Apex Arc', desc: '+22% DMG & +2 Chain Jumps' }
      : fam === 'control'
        ? { name: 'Apex Ward', desc: '+22% DMG & +0.3s chill/stun' }
        : fam === 'burn'
          ? { name: 'Apex Inferno', desc: '+22% DMG & +30% Burn DoT' }
          : { name: 'Apex Barrage', desc: '+22% DMG & +1 extra shot/pellet' };
  const m5 = { name: 'Grandmaster', desc: '+30% DMG & +15% Fire Rate' };
  return [
    { level: 5,  tier: 1, name: evo1.name, desc: evo1.desc.replace(/^Lv\d+:\s*/i, '') },
    { level: 10, tier: 2, name: evo2.name, desc: evo2.desc.replace(/^Lv\d+:\s*/i, '') },
    { level: 15, tier: 3, name: m3.name,   desc: m3.desc },
    { level: 20, tier: 4, name: m4.name,   desc: m4.desc },
    { level: 25, tier: 5, name: m5.name,   desc: m5.desc },
  ];
}

export function nextWeaponMastery(weapon, currentLevel) {
  const lv = Math.max(1, Math.floor(Number(currentLevel) || 1));
  return weaponMasteryMilestones(weapon).find((m) => m.level > lv) || null;
}

export function activeWeaponMasteries(weapon, currentLevel) {
  const lv = Math.max(1, Math.floor(Number(currentLevel) || 1));
  return weaponMasteryMilestones(weapon).filter((m) => m.level <= lv);
}

/**
 * Coin cost to upgrade a weapon from `currentLevel` -> `currentLevel + 1`.
 * TD-style steeper curve: base ~40-80 by weapon, x1.45/level up to Lv 25.
 */
export function weaponUpgradeCost(weapon, currentLevel = 1, discountPct = 0) {
  const lvl = Math.max(1, Math.floor(Number(currentLevel) || 1));
  if (lvl >= MAX_WEAPON_LEVEL) return Infinity;
  const w = resolveWeapon(weapon);
  const base = Math.round(35 + (Number(w?.cost) || 50) * 0.16);
  const raw = base * Math.pow(1.45, lvl - 1);
  const disc = Math.max(0, Math.min(0.5, Number(discountPct) || 0));
  return Math.max(10, Math.round(raw * (1 - disc)));
}

/**
 * Plan bulk purchase (`mode`: 1, 10, or 'max') for a weapon at `currentLevel`.
 */
export function weaponBulkUpgradePlan(weapon, currentLevel, coins, mode = 1, discountPct = 0) {
  const lv = Math.max(1, Math.min(MAX_WEAPON_LEVEL, Math.floor(Number(currentLevel) || 1)));
  const avail = Math.max(0, Math.floor(Number(coins) || 0));
  const rem = MAX_WEAPON_LEVEL - lv;
  if (rem <= 0) {
    return { levels: 0, totalCost: Infinity, affordable: false, targetLevel: lv, maxed: true };
  }
  if (mode === 'max') {
    let totalCost = 0;
    let bought = 0;
    for (let i = 0; i < rem; i++) {
      const c = weaponUpgradeCost(weapon, lv + i, discountPct);
      if (totalCost + c > avail) break;
      totalCost += c;
      bought++;
    }
    if (bought === 0) {
      const nextOne = weaponUpgradeCost(weapon, lv, discountPct);
      return { levels: 0, totalCost: nextOne, affordable: false, targetLevel: lv, maxed: false };
    }
    return { levels: bought, totalCost, affordable: true, targetLevel: lv + bought, maxed: false };
  }
  const want = Math.min(rem, Math.max(1, Math.floor(Number(mode) || 1)));
  let totalCost = 0;
  for (let i = 0; i < want; i++) {
    totalCost += weaponUpgradeCost(weapon, lv + i, discountPct);
  }
  return {
    levels: want,
    totalCost,
    affordable: avail >= totalCost,
    targetLevel: lv + want,
    maxed: false,
  };
}

/**
 * Stats for a weapon type at Lv 1..25 (applies to every placed & future copy).
 * Clean numbers: Lv 1 equals the weapon's base stats directly.
 */
export function turretStats(weapon, level, mergeTier = 0) {
  const base = resolveWeapon(weapon);
  const lvl = Math.min(MAX_WEAPON_LEVEL, Math.max(1, Math.floor(level) || 1));
  const mTier = Math.max(0, Math.min(MAX_MERGE_TIER, Math.floor(Number(mergeTier) || 0)));
  const mt = MERGE_TIERS[mTier] || MERGE_TIERS[0];
  const n = lvl - 1;
  const fam = weaponFamily(base);
  const m1 = lvl >= 5 ? 1.10 : 1.0;
  const m2 = lvl >= 10 ? 1.12 : 1.0;
  const m3 = lvl >= 15 ? (fam === 'blast' || fam === 'chain' ? 1.14 : 1.06) : 1.0;
  const m4 = lvl >= 20 ? 1.18 : 1.0;
  const m5 = lvl >= 25 ? 1.24 : 1.0;
  const dmgMul = Math.pow(1.102, n) * m1 * m2 * m3 * m4 * m5 * mt.dmgMul;
  const rateMul = Math.pow(1.024, n)
    * (lvl >= 15 && PROJ_KINDS.has(base.kind) ? 1.15 : 1.0)
    * (lvl >= 25 ? 1.15 : 1.0)
    * mt.rateMul;
  const rangeMul = Math.pow(1.012, n)
    * (lvl >= 15 && CONTROL_KINDS.has(base.kind) ? 1.16 : 1.0)
    * mt.rangeMul;
  const aoeMul = Math.pow(1.016, n)
    * (lvl >= 10 ? 1.10 : 1.0)
    * (lvl >= 15 && BLAST_KINDS.has(base.kind) ? 1.22 : 1.0)
    * (lvl >= 20 && BLAST_KINDS.has(base.kind) ? 1.18 : 1.0)
    * mt.aoeMul;
  const dotBoost = (lvl >= 15 && fam === 'burn' ? 1.30 : 1.0) * (lvl >= 20 && fam === 'burn' ? 1.30 : 1.0);

  const stats = {
    ...base,
    level: lvl,
    mergeTier: mTier,
    masteryTier: Math.floor(lvl / 5),
    spec: null,
    damage: base.damage * dmgMul,
    range: base.range * rangeMul,
    rate: base.rate * rateMul,
    aoe: base.aoe ? base.aoe * aoeMul : 0,
    slow: base.slow ? Math.min(0.88, base.slow + 0.01 * n + mTier * 0.05 + (lvl >= 15 && fam === 'control' ? 0.06 : 0)) : 0,
    slowDur: base.slowDur ? base.slowDur * Math.pow(1.025, n) * (1 + mTier * 0.14) + (lvl >= 20 && fam === 'control' ? 0.3 : 0) : 0,
    dot: base.dot ? base.dot * dmgMul * dotBoost : 0,
    chain: base.chain ? base.chain + Math.floor(n / 5) + mTier * 2 + (lvl >= 15 ? 2 : 0) + (lvl >= 20 ? 2 : 0) : 0,
    pierce: base.pierce ? base.pierce + Math.floor(n / 5) + mTier + (lvl >= 15 && PROJ_KINDS.has(base.kind) ? 2 : 0) : 0,
    pellets: base.pellets ? base.pellets + (lvl >= 15 ? 2 : 0) + (lvl >= 20 ? 1 : 0) : 0,
    stunDur: base.stunDur ? base.stunDur + (lvl >= 20 && fam === 'control' ? 0.3 : 0) : 0,
    sweep: (base.sweep || 0) * Math.pow(1.02, n),
  };
  return stats;
}

/** Legacy export wired to the Lv1..25 weapon upgrade curve. */
export function upgradeCost(weapon, level, discountPct = 0) {
  return weaponUpgradeCost(weapon, level, discountPct);
}
export function overclockCost() { return Infinity; }

// ---------------------------------------------------------------------------
// ECONOMY — centralized payout tuning (coins fund weapon upgrades + Keep).
// Fangs earned even on early losses so 1-2 runs buys the first meta unlock.
// ---------------------------------------------------------------------------

export const ECONOMY = {
  waveClearBase: 42,
  waveClearPerWave: 18,
  baseInterest: 0.04,
  baseSellPct: 0.70,
  bossBonus: 95,
  bossFangsBonus: 18,
  miniBossFangsBonus: 6,
  eliteSurgeFangsPerKill: 0.25,
  // Killstreak coin tiers (silent HUD chip + bonus coins, no center banner)
  streakBonuses: { 50: 3, 150: 6, 350: 10, 750: 16, 1500: 24 },
  streakRepeatStart: 1500,
  streakRepeatEvery: 1000,
  streakRepeatBonus: 16,
  waveFangsBase: 14,
  waveFangsPerWave: 5,
  victoryFangs: 80,
  lossFangsBase: 16,
  lossFangsPerWave: 6,
  lossFangsPerKill: 0.0025,
  supplyBase: 55,
  supplyPerWave: 15,
  supplyMaxPerRun: 2,
  reviveHpPct: 0.5,
  perkWaves: [2, 4, 6, 8],
};

export function streakTierFor(streak) {
  const s = Math.max(0, Math.floor(Number(streak) || 0));
  if (s >= 1500) return 5;
  if (s >= 750) return 4;
  if (s >= 350) return 3;
  if (s >= 150) return 2;
  if (s >= 50) return 1;
  return 0;
}

// ---------------------------------------------------------------------------
// ELITE_MODS — 5 named champion modifiers with distinct visual tells
// ---------------------------------------------------------------------------

export const ELITE_MODS = [
  {
    id: 'swift', name: 'Swift', minWave: 2, weight: 0.24,
    hpMul: 2.0, speedMul: 1.42, armorAdd: 0, scaleMul: 1.12,
    rewardMul: 2.6, ringColor: '#e8a838', tint: 0xf5d484,
    tell: 'amber chevron', desc: 'Sprints ahead of the pack.',
  },
  {
    id: 'armored', name: 'Armored', minWave: 2, weight: 0.24,
    hpMul: 3.1, speedMul: 0.90, armorAdd: 4, scaleMul: 1.24,
    rewardMul: 3.2, ringColor: '#b8c4d0', tint: 0xd0dce6,
    tell: 'steel ring', desc: 'Heavy plating shrugs off light bolts.',
  },
  {
    id: 'regen', name: 'Regenerating', minWave: 3, weight: 0.18,
    hpMul: 2.6, speedMul: 1.0, armorAdd: 1, scaleMul: 1.20,
    rewardMul: 3.4, ringColor: '#5cc96e', tint: 0xa4ebae,
    tell: 'emerald ring', desc: 'Rapidly mends wounds unless focused.',
  },
  {
    id: 'splitting', name: 'Splitting', minWave: 3, weight: 0.18,
    hpMul: 2.4, speedMul: 1.02, armorAdd: 1, scaleMul: 1.22,
    rewardMul: 3.5, ringColor: '#e86f38', tint: 0xf7b086,
    tell: 'ember double-ring', desc: 'Bursts into 3 goblins on death.',
  },
  {
    id: 'shielded', name: 'Shielded', minWave: 4, weight: 0.16,
    hpMul: 2.7, speedMul: 0.96, armorAdd: 2, scaleMul: 1.26,
    rewardMul: 4.0, ringColor: '#7ecae8', tint: 0xbce6f7,
    tell: 'ice-blue ward', desc: 'Periodically raises a damage-cutting ward.',
  },
];

// ---------------------------------------------------------------------------
// RUN_CONFIG — core roguelike run parameters
// ---------------------------------------------------------------------------

export const RUN_CONFIG = {
  startWeapons: ['ballista'],
  startAbilities: ['missile'],
  startSpots: 3,
  maxSpotsCap: 24,
  startRerolls: 1,
  skipCoinsBase: 25,
  skipCoinsPerRaid: 9,
  maxAliveEnemies: 5000,
};

// ---------------------------------------------------------------------------
// RELICS — 14 build-defining roguelike relics (RUN_PERKS kept as alias)
// ---------------------------------------------------------------------------

export const RELICS = [
  { id: 'chain_spark', name: 'Arc Coil', icon: 'lightning', tag: 'OFFENSE', desc: 'Every 4th weapon hit arcs lightning to 1 nearby foe for 55% damage.', fx: { chainSpark: 1 } },
  { id: 'volatile_burn', name: 'Pyre Ash', icon: 'flame', tag: 'OFFENSE', desc: 'Burning foes explode on death for 35% HP fire AoE.', fx: { volatileBurn: 1 } },
  { id: 'necro_banner', name: 'Goblin Banner', icon: 'banner', tag: 'TACTICS', desc: 'Every 6th kill raises an allied goblin marching back to burst.', fx: { necroBanner: 1 } },
  { id: 'cliff_ricochet', name: 'Cliff Ricochet', icon: 'ricochet', tag: 'OFFENSE', desc: 'Projectiles ricochet off mesa walls once for +20% damage.', fx: { cliffRicochet: 1 } },
  { id: 'blood_ledger', name: 'Blood Ledger', icon: 'ledger', tag: 'ECONOMY', desc: '+45% coins from kills & clears, but leaks deal +1 Keep damage.', fx: { coinPct: 0.45, bloodLedger: 1 } },
  { id: 'frost_shatter', name: 'Rime Shatter', icon: 'frost', tag: 'OFFENSE', desc: 'Slowed or stunned enemies take +35% damage from all hits.', fx: { frostShatter: 1 } },
  { id: 'executioner', name: "Headsman's Mark", icon: 'skull', tag: 'OFFENSE', desc: 'Elites and bosses below 50% HP take +45% damage.', fx: { executioner: 1 } },
  { id: 'gold_interest', name: 'Iron Vault', icon: 'coin', tag: 'ECONOMY', desc: 'Earn +8% extra interest on unspent Keep coins after every raid.', fx: { interestPct: 0.08 } },
  { id: 'lucky_dice', name: 'Goblin Dice', icon: 'dice', tag: 'TACTICS', desc: '+1 draft reroll per run and +10% crit chance.', fx: { draftRerolls: 1, critChancePct: 0.10 } },
  { id: 'vampiric_keep', name: 'Siphon Gate', icon: 'heart', tag: 'DEFENSE', desc: 'Every 120 kills restores +1 Keep HP (up to max).', fx: { vampiricKeep: 1 } },
  { id: 'overcharge_bolts', name: 'Overcharge Bolts', icon: 'bolt', tag: 'OFFENSE', desc: 'All weapons deal +22% damage and ignore +1 enemy armor.', fx: { damagePct: 0.22, armorPen: 1 } },
  { id: 'rapid_gears', name: 'Rapid Gears', icon: 'gear', tag: 'OFFENSE', desc: 'All weapons fire +18% faster.', fx: { ratePct: 0.18 } },
  { id: 'long_optics', name: 'Brass Optics', icon: 'optics', tag: 'TACTICS', desc: 'All weapons gain +15% range and +12% blast radius.', fx: { rangePct: 0.15, aoePct: 0.12 } },
  { id: 'ability_surge', name: 'Relic Surge', icon: 'surge', tag: 'TACTICS', desc: 'Abilities recharge 22% faster and deal +25% damage.', fx: { abilityCdPct: 0.22, abilityDmgPct: 0.25 } },
  { id: 'missile_reload', name: 'Missile Reload', icon: 'surge', tag: 'TACTICS', desc: 'Kills shave -0.05s off Missile cooldown and charge it +25% faster.', fx: { missileKillReload: 1 } },
];

export const RUN_PERKS = RELICS;

// ---------------------------------------------------------------------------
// CURSED_CARDS — High-risk, high-reward roguelike pacts with explicit downsides
// ---------------------------------------------------------------------------

export const CURSED_CARDS = [
  {
    id: 'curse_blood_cannon', name: 'Blood Ordnance', icon: 'skull',
    upside: '+60% Blast & Cannon DMG', downside: 'Keep -15 Max HP',
    desc: 'Blast weapons (Cannon, Mortar, Magma, Torpedo) deal +60% damage, but Keep loses 15 Max HP.',
    fx: { blastDmgPct: 0.60, maxHpDelta: -15 },
  },
  {
    id: 'curse_greeds_toll', name: "Greed's Toll", icon: 'coin',
    upside: '2× Coins Earned', downside: 'Elites +50% HP',
    desc: 'Double all coins earned for Keep upkeep, but every Elite spawns with +50% HP.',
    fx: { coinPct: 1.0, eliteHpPct: 0.50 },
  },
  {
    id: 'curse_glass_arsenal', name: 'Glass Arsenal', icon: 'bolt',
    upside: '+35% All DMG · +15% Rate', downside: 'Leaks deal +1 Keep DMG',
    desc: 'All weapons deal +35% damage and fire +15% faster, but every leaked enemy deals +1 extra Keep damage.',
    fx: { damagePct: 0.35, ratePct: 0.15, extraLeakDmg: 1 },
  },
  {
    id: 'curse_overclocked_core', name: 'Overclocked Core', icon: 'gear',
    upside: '+2 Weapon Spots Now', downside: 'Enemies +15% Speed',
    desc: 'Immediately gain +2 weapon spots this run, but all enemies march +15% faster.',
    fx: { startSpots: 2, enemySpeedPct: 0.15 },
  },
  {
    id: 'curse_reapers_bargain', name: "Reaper's Bargain", icon: 'flame',
    upside: '+50% Fangs · +25% Crit', downside: 'Keep -20 Max HP',
    desc: 'Earn +50% bonus Fangs this run and gain +25% crit chance, but Keep loses 20 Max HP.',
    fx: { metaPct: 0.50, critChancePct: 0.25, maxHpDelta: -20 },
  },
  {
    id: 'curse_frenzy_pact', name: 'Frenzy Pact', icon: 'lightning',
    upside: '+40% Weapon Fire Rate', downside: 'Abilities +35% Cooldown',
    desc: 'All weapons fire +40% faster, but active abilities take 35% longer to recharge.',
    fx: { ratePct: 0.40, abilityCdPct: -0.35 },
  },
];

// Weapon Evolutions remapped cleanly to Mastery Milestones:
// Lv 5 (Mastery I — Evolution I) and Lv 10 (Mastery II — Empowerment II).
export const WEAPON_EVOLUTIONS = {
  ballista:    { name: 'Triple Bolt',    desc: 'Lv5: fires 3 piercing bolts in a fan.' },
  cannon:      { name: 'Cluster Bombs',  desc: 'Lv5: shells burst into 4 mini-blasts.' },
  frost:       { name: 'Deep Freeze',    desc: 'Lv5: deeper slow & shattering frost damage.' },
  gatling:     { name: 'Twin Stream',    desc: 'Lv5: twin barrels fire double bolts.' },
  harpoon:     { name: 'Chain Harpoon',  desc: 'Lv5: +3 pierce & heavier river drag.' },
  hydro_jet:   { name: 'Riptide Surge',  desc: 'Lv5: wider jet & stronger shove.' },
  torpedo:     { name: 'Twin Salvo',     desc: 'Lv5: wider blast & +25% splash.' },
  coral_spire: { name: 'Venom Reef',     desc: 'Lv5: stronger coral venom & wider pulse.' },
  flamer:      { name: 'Inferno Cone',   desc: 'Lv5: wider cone & longer burning ground.' },
  magma:       { name: 'Caldera Pool',   desc: 'Lv5: bigger lava pools & 3 mini-embers.' },
  mortar:      { name: 'Cluster Mortar', desc: 'Lv5: shells burst into 4 mini-blasts.' },
  tesla:       { name: 'Storm Crown',    desc: 'Lv5: +2 chain jumps arcing through packs.' },
  rail:        { name: 'Gauss Piercer',  desc: 'Lv5: +4 pierce & +25% boss/brute punch.' },
  flak:        { name: 'Shrapnel Burst', desc: 'Lv5: +25% airburst radius.' },
  blowdart:    { name: 'Plague Darts',   desc: 'Lv5: twin darts & stronger poison DoT.' },
  acid:        { name: 'Caustic Mire',   desc: 'Lv5: wider puddles & deeper slow.' },
  cryo_lance:  { name: 'Glacier Spike',  desc: 'Lv5: +2 pierce & longer freeze stun.' },
  scatter:     { name: 'Buckshot Wall',  desc: 'Lv5: +2 extra pellets per blast.' },
  beam:        { name: 'Solar Lance',    desc: 'Lv5: wider beam corridor.' },
  shredder:    { name: 'Razor Storm',    desc: 'Lv5: wider saw ring & +20% shred.' },
  quake:       { name: 'Faultline Slam', desc: 'Lv5: longer stun & heavier knockback.' },
  nova:        { name: 'Astral Pulse',   desc: 'Lv5: wider shockwave & deeper slow.' },
  holy:        { name: 'Cathedral Toll', desc: 'Lv5: longer stun across nearby lanes.' },
  crystal_ballista: { name: 'Frost Prism', desc: 'Lv5: fires 3 chilling crystal bolts in a fan.' },
  golden_cannon:    { name: 'Royal Cluster', desc: 'Lv5: shells burst into 4 gilded mini-blasts.' },
  obsidian_tesla:   { name: 'Cinder Crown', desc: 'Lv5: +2 burning chain jumps across packs.' },
};

export const WEAPON_EVOLUTIONS_T2 = {
  ballista:    { name: 'Volley Storm',    desc: 'Lv10: 5-bolt fan + heavy pierce.' },
  cannon:      { name: 'Mega Cluster',    desc: 'Lv10: 6 cluster bombs & +10% blast.' },
  frost:       { name: 'Permafrost',      desc: 'Lv10: pulses briefly freeze the front.' },
  gatling:     { name: 'Quad Rotary',     desc: 'Lv10: triple-stream barrage.' },
  harpoon:     { name: 'Abyssal Anchor',  desc: 'Lv10: stun on impact + massive drag.' },
  hydro_jet:   { name: 'Tsunami Sweep',   desc: 'Lv10: massive knockback & deep chill.' },
  torpedo:     { name: 'Depth Barrage',   desc: 'Lv10: cluster blast on impact.' },
  coral_spire: { name: 'Abyssal Tempest', desc: 'Lv10: double venom & shock radius.' },
  flamer:      { name: 'Hellfire Torrent',desc: 'Lv10: massive inferno & scorching pools.' },
  magma:       { name: 'Eruption Core',   desc: 'Lv10: 6 magma clusters & roaring lava.' },
  mortar:      { name: 'Siege Barrage',   desc: 'Lv10: 6 cluster blasts per shell.' },
  tesla:       { name: 'Tempest Arc',     desc: 'Lv10: +3 extra chains & shock stun.' },
  rail:        { name: 'Obliterator',     desc: 'Lv10: massive corridor cleave.' },
  flak:        { name: 'Skyshatter',      desc: 'Lv10: huge airburst shockwave.' },
  blowdart:    { name: 'Blight Swarm',    desc: 'Lv10: 3-dart spread & lethal toxin.' },
  acid:        { name: 'Meltdown Pool',   desc: 'Lv10: huge corrosive puddle.' },
  cryo_lance:  { name: 'Absolute Zero',   desc: 'Lv10: pierces & freezes deep.' },
  scatter:     { name: 'Canyon Sweeper',  desc: 'Lv10: 9-pellet wall of lead.' },
  beam:        { name: 'Supernova Ray',   desc: 'Lv10: scorching wide sunbeam.' },
  shredder:    { name: 'Whirlwind Saw',   desc: 'Lv10: huge relentless saw aura.' },
  quake:       { name: 'Cataclysm',       desc: 'Lv10: huge stun & shockwave radius.' },
  nova:        { name: 'Supernova',       desc: 'Lv10: huge 360° blast wave.' },
  holy:        { name: 'Judgment Bell',   desc: 'Lv10: massive stun & smite aura.' },
  crystal_ballista: { name: 'Glacier Fan', desc: 'Lv10: 5-bolt frost crystal fan + heavy pierce.' },
  golden_cannon:    { name: 'Treasure Siege', desc: 'Lv10: 6 gilded clusters & +10% blast.' },
  obsidian_tesla:   { name: 'Caldera Arc', desc: 'Lv10: +3 extra chains & intense burn.' },
};

// ---------------------------------------------------------------------------
// BETWEEN_WAVE_EVENTS — occasional risk/reward 1-of-2 choices (every ~3 raids).
// Always plain cards, completely skippable.
// ---------------------------------------------------------------------------

export const BETWEEN_WAVE_EVENT_INTERVAL = 3;

export function pickBetweenWaveEvent(raid, ctx = {}) {
  const r = Math.max(1, Math.floor(Number(raid) || 1));
  const rng = typeof ctx.rand === 'function' ? ctx.rand : Math.random;
  const ownedWeapons = Array.isArray(ctx.ownedWeapons) && ctx.ownedWeapons.length
    ? ctx.ownedWeapons
    : RUN_CONFIG.startWeapons;
  const weaponLevels = ctx.weaponLevels || {};
  const ownedRelics = new Set(ctx.ownedRelics || []);
  const lastEventId = ctx.lastEventId || null;

  // Pick a target unlocked weapon under Lv25 for level-grant events
  const upgradable = ownedWeapons.filter((wid) => (weaponLevels[wid] || 1) < MAX_WEAPON_LEVEL);
  const topWeaponId = upgradable.sort((a, b) => (weaponLevels[b] || 1) - (weaponLevels[a] || 1))[0] || ownedWeapons[0];
  const topWeapon = resolveWeapon(topWeaponId);
  const coinLoot = Math.round(140 + r * 48);
  const smallCoins = Math.round(85 + r * 28);
  const unownedRelics = RELICS.filter((rel) => !ownedRelics.has(rel.id));
  const randRelic = unownedRelics.length
    ? unownedRelics[Math.floor(rng() * unownedRelics.length)]
    : null;

  const events = [
    {
      id: 'war_chest',
      title: 'Goblin War Chest',
      subtitle: 'A sealed supply cart sits between the mesas.',
      options: [
        {
          id: 'plunder',
          tag: 'RISK',
          title: `Plunder +${coinLoot}c`,
          upside: `+${coinLoot} coins right now`,
          downside: 'Next raid: +20% Elite chance',
          payload: { coins: coinLoot, nextRaidMod: { eliteAdd: 0.20, label: '+20% Elites' } },
        },
        {
          id: 'fortify',
          tag: 'SAFE',
          title: 'Reinforce Gate',
          upside: '+10 Max Keep HP & heal +20 HP',
          downside: 'No downside',
          payload: { maxHp: 10, heal: 20 },
        },
      ],
    },
    {
      id: 'blood_forge',
      title: 'Blood Forge',
      subtitle: `An ancient anvil hums near your ${topWeapon.shortName || topWeapon.name}.`,
      options: [
        {
          id: 'temper',
          tag: 'RISK',
          title: `${topWeapon.shortName || topWeapon.name} +2 FREE Lvs`,
          upside: `FREE +2 levels for ${topWeapon.name}`,
          downside: 'Keep loses 10 HP (min 1 HP)',
          payload: { weaponId: topWeapon.id, freeLevels: 2, hpDelta: -10 },
        },
        {
          id: 'polish',
          tag: 'SAFE',
          title: `${topWeapon.shortName || topWeapon.name} +1 FREE Lv`,
          upside: `FREE +1 level for ${topWeapon.name}`,
          downside: 'No downside',
          payload: { weaponId: topWeapon.id, freeLevels: 1 },
        },
      ],
    },
    {
      id: 'apothecary',
      title: 'Wandering Apothecary',
      subtitle: 'A hooded peddler offers one trade before the horn sounds.',
      options: [
        {
          id: 'brew',
          tag: 'HEAL',
          title: 'Mending Draught',
          upside: 'Restore +35 Keep HP',
          downside: 'No downside',
          payload: { heal: 35 },
        },
        randRelic
          ? {
            id: 'relic',
            tag: 'RELIC',
            title: `Take ${randRelic.name}`,
            upside: randRelic.desc,
            downside: 'Keep loses 8 HP (min 1 HP)',
            payload: { relicId: randRelic.id, hpDelta: -8 },
          }
          : {
            id: 'gold_tonic',
            tag: 'COINS',
            title: `Sell Tonic +${smallCoins}c`,
            upside: `+${smallCoins} coins for weapon upgrades`,
            downside: 'No downside',
            payload: { coins: smallCoins },
          },
      ],
    },
    {
      id: 'horn_toll',
      title: 'Toll of the Horn',
      subtitle: 'Provoke the next horde for bounty, or scout their flank.',
      options: [
        {
          id: 'challenge',
          tag: 'RISK',
          title: `Bounty +${coinLoot}c · +15 Fangs`,
          upside: `+${coinLoot} coins & +15 Fangs now`,
          downside: 'Next raid: enemies +18% HP',
          payload: { coins: coinLoot, fangs: 15, nextRaidMod: { hpMul: 1.18, label: '+18% Enemy HP' } },
        },
        {
          id: 'scout',
          tag: 'SAFE',
          title: 'Scout the Channel',
          upside: 'Next raid: enemies 12% slower',
          downside: 'No downside',
          payload: { nextRaidMod: { speedMul: 0.88, label: '-12% Enemy Speed' } },
        },
      ],
    },
  ];

  const pool = events.filter((ev) => ev.id !== lastEventId);
  return pool[Math.floor(rng() * pool.length)] || events[0];
}

// Relic combo synergies: owning both activates the bonus (shown in draft).
export const RELIC_SYNERGIES = [
  { pair: ['frost_shatter', 'volatile_burn'], name: 'Shatterfire', desc: 'Shatterfire: +15% damage, slowed foes burn harder.', fx: { damagePct: 0.15, dotPct: 0.3 } },
  { pair: ['chain_spark', 'ability_surge'], name: 'Storm Engine', desc: 'Storm Engine: abilities +20% damage, recharge faster.', fx: { abilityDmgPct: 0.2, abilityCdPct: 0.12 } },
  { pair: ['overcharge_bolts', 'rapid_gears'], name: 'War Machine', desc: 'War Machine: +12% damage and +10% fire rate.', fx: { damagePct: 0.12, ratePct: 0.10 } },
  { pair: ['necro_banner', 'vampiric_keep'], name: 'Undying Court', desc: 'Undying Court: +10 Keep HP, kills feed the gate.', fx: { health: 10 } },
  { pair: ['blood_ledger', 'gold_interest'], name: 'Golden Ledger', desc: 'Golden Ledger: +20% coins from everything.', fx: { coinPct: 0.20 } },
  { pair: ['executioner', 'lucky_dice'], name: 'Loaded Execution', desc: 'Loaded Execution: +10% crit chance.', fx: { critChancePct: 0.10 } },
];

/**
 * Lightweight build archetype lean shown in the draft header (e.g. "BLAST · SLOW").
 */
export function computeBuildLean(runWeapons = [], weaponLevels = {}, turretCounts = {}, runRelics = []) {
  const scores = {};
  const add = (tag, pts) => {
    if (!tag || pts <= 0) return;
    scores[tag] = (scores[tag] || 0) + pts;
  };
  for (const wid of runWeapons || []) {
    const w = WEAPONS.find((item) => item.id === wid);
    if (!w) continue;
    const tag = weaponRole(w).tag.split('+')[0];
    const placed = turretCounts?.[wid] || 0;
    const lv = weaponLevels?.[wid] || 1;
    add(tag, placed * 2 + (lv - 1) * 1.5 + 0.5);
  }
  for (const r of runRelics || []) {
    const id = typeof r === 'string' ? r : r?.id;
    if (id === 'frost_shatter') add('SLOW', 2.5);
    else if (id === 'volatile_burn') add('BURN', 2.5);
    else if (id === 'chain_spark') add('CHAIN', 2.5);
    else if (id === 'cliff_ricochet' || id === 'overcharge_bolts') add('PIERCE', 2.0);
    else if (id === 'long_optics') add('BLAST', 2.0);
    else if (id === 'rapid_gears') add('SHRED', 2.0);
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  if (!ranked.length || ranked[0][1] < 2) return 'BALANCED';
  const top = [ranked[0][0]];
  if (ranked.length > 1 && ranked[1][1] >= ranked[0][1] * 0.55) top.push(ranked[1][0]);
  return top.join(' · ');
}

/**
 * Plain stat diff string for a draft weapon-upgrade card showing exact real numbers.
 */
export function formatWeaponUpgradeDiff(weapon, curLv, nextLv, fx = null, mod = null) {
  const w = resolveWeapon(weapon);
  const s0 = turretStats(w, curLv);
  const s1 = turretStats(w, nextLv);
  const dmgMul = (1 + (fx?.damagePct || 0)) * (mod?.dmgMul || 1);
  const rateMul = (1 + (fx?.ratePct || 0)) * (mod?.rateMul || 1);
  const rngMul = 1 + (fx?.rangePct || 0);
  const aoeMul = (1 + (fx?.aoePct || 0)) * (mod?.splash || 1);

  const fmt1 = (v) => {
    const r = Math.round(v * 10) / 10;
    return r >= 100 ? String(Math.round(r)) : String(r);
  };
  const fmt2 = (v) => String(Math.round(v * 100) / 100);

  const d0 = s0.damage * dmgMul;
  const d1 = s1.damage * dmgMul;
  const dPct = Math.round(((d1 - d0) / Math.max(0.01, d0)) * 100);
  const r0 = s0.rate * rateMul;
  const r1 = s1.rate * rateMul;
  const rg0 = Math.round(s0.range * rngMul);
  const rg1 = Math.round(s1.range * rngMul);

  const bits = [
    `DMG ${fmt1(d0)} → ${fmt1(d1)} (+${dPct}%)`,
    `Rate ${fmt2(r0)} → ${fmt2(r1)}/s`,
    `RNG ${rg0} → ${rg1}`,
  ];
  if (s1.aoe > 0) bits.push(`Blast ${Math.round(s0.aoe * aoeMul)} → ${Math.round(s1.aoe * aoeMul)}`);
  else if (s1.pierce > s0.pierce) bits.push(`Pierce ${s0.pierce} → ${s1.pierce}`);
  else if (s1.chain > s0.chain) bits.push(`Chain ${s0.chain} → ${s1.chain}`);
  else if (s1.slow > s0.slow) bits.push(`Slow ${Math.round(s0.slow * 100)}% → ${Math.round(s1.slow * 100)}%`);

  let evoNote = null;
  const crossed = weaponMasteryMilestones(w).filter((m) => m.level > curLv && m.level <= nextLv);
  const uniq = weaponUniqueAttack(w);
  if (curLv < UNIQUE_ATTACK_LEVEL && nextLv >= UNIQUE_ATTACK_LEVEL) {
    evoNote = `★ UNLOCKS Lv${UNIQUE_ATTACK_LEVEL} UNIQUE: ${uniq.shortDesc}`;
  } else if (crossed.length > 0) {
    const m = crossed[crossed.length - 1];
    evoNote = `★ UNLOCKS Lv${m.level} MASTERY: ${m.name} — ${m.desc}`;
  } else {
    const combo = weaponComboTag(w);
    const nxt = nextWeaponMastery(w, nextLv);
    if (combo) evoNote = combo;
    else if (nxt) evoNote = `Next Lv${nxt.level}: ${nxt.name}`;
  }

  return { statLine: bits.join(' · '), evoNote };
}

// ---------------------------------------------------------------------------
// DRAFT GENERATOR — 3 distinct roguelike reward cards after every raid clear
// Unified weapon upgrade system: ONE level per weapon type (Lv 1..10).
// ---------------------------------------------------------------------------

const DRAFT_COLORS = {
  new_weapon: '#57a85d',
  add_spot: '#c89b3c',
  weapon_upgrade: '#4f94b8',
  weapon_merge: '#c9883b',
  deploy_weapon: '#6d9b4e',
  element: '#c45d3b',
  duo_boon: '#9c6b98',
  pom: '#b84f4a',
  relic: '#b8764a',
  ability: '#7d6bb3',
  economy: '#c9a24b',
  keep_boon: '#4f8f5c',
  overdrive_boon: '#b8683a',
  cursed: '#a8344c',
};

// ---------------------------------------------------------------------------
// HADES-RUN DATA: 6 Elements, 10 Dual-Element Combos, Duo Boons, Keepsakes,
// Heat/Bounty 0-5, 5 Patrons, Poms, Reward Doors
// ---------------------------------------------------------------------------

export const ELEMENT_INFUSIONS = [
  {
    id: 'ember',
    name: 'Ember',
    tag: 'FIRE',
    patronId: 'sera',
    color: '#c45d3b',
    hex: 0xc45d3b,
    icon: 'flame',
    desc: 'Infused weapons scorch foes with burn DoT over 2.5s.',
    burnPct: 0.18,
    burnDur: 2.5,
  },
  {
    id: 'rime',
    name: 'Rime',
    tag: 'FROST',
    patronId: 'orin',
    color: '#4d8299',
    hex: 0x4d8299,
    icon: 'frost',
    desc: 'Infused weapons chill foes, slowing movement by 22% for 2.2s.',
    slow: 0.22,
    slowDur: 2.2,
  },
  {
    id: 'storm',
    name: 'Storm',
    tag: 'VOLT',
    patronId: 'orin',
    color: '#c49a38',
    hex: 0xc49a38,
    icon: 'lightning',
    desc: 'Every 4th hit arcs chain lightning to a nearby foe.',
    chainChance: 0.25,
    chainDmgPct: 0.50,
  },
  {
    id: 'blight',
    name: 'Blight',
    tag: 'VENOM',
    patronId: 'mirek',
    color: '#6b8e3d',
    hex: 0x6b8e3d,
    icon: 'acid',
    desc: 'Infused weapons shred enemy armor (-1) and apply venom DoT.',
    armorShred: 1,
    dotPct: 0.16,
    dotDur: 3.0,
  },
  {
    id: 'holy',
    name: 'Holy',
    tag: 'DAWN',
    patronId: 'bram',
    color: '#d1b464',
    hex: 0xd1b464,
    icon: 'holy',
    desc: 'Radiant hits smite foes (+20% vs elites & bosses) and mark targets.',
    smitePct: 0.20,
    markDur: 3.0,
  },
  {
    id: 'void',
    name: 'Void',
    tag: 'UMBRA',
    patronId: 'mirek',
    color: '#7a5b8c',
    hex: 0x7a5b8c,
    icon: 'void',
    desc: 'Infused hits mark foes with Void (+14% damage taken) and execute low-HP foes.',
    vulnPct: 0.14,
    vulnDur: 3.0,
  },
];

export const DUAL_ELEMENT_COMBOS = [
  {
    id: 'steam_burst',
    elements: ['ember', 'rime'],
    name: 'Steam Burst',
    color: '#b89f86',
    hex: 0xb89f86,
    radius: 94,
    baseDamage: 28,
    perWave: 9,
    cooldownPerEnemy: 1.5,
    shortDesc: 'Ember + Rime: Scalding AoE steam blast on chilled/burning foes.',
  },
  {
    id: 'plague_storm',
    elements: ['storm', 'blight'],
    name: 'Plague Storm',
    color: '#93a84a',
    hex: 0x93a84a,
    radius: 175,
    baseDamage: 22,
    perWave: 7,
    chains: 3,
    cooldownPerEnemy: 1.6,
    shortDesc: 'Storm + Blight: Chain lightning arcs and spreads venom DoT to 3 foes.',
  },
  {
    id: 'plasma_arc',
    elements: ['ember', 'storm'],
    name: 'Plasma Arc',
    color: '#d4823b',
    hex: 0xd4823b,
    radius: 155,
    baseDamage: 34,
    perWave: 11,
    chains: 2,
    cooldownPerEnemy: 1.5,
    shortDesc: 'Ember + Storm: Superheated plasma arc sears and shocks nearby foes.',
  },
  {
    id: 'shatter_storm',
    elements: ['rime', 'storm'],
    name: 'Shatter Storm',
    color: '#75a3b8',
    hex: 0x75a3b8,
    radius: 100,
    baseDamage: 30,
    perWave: 9,
    stunDur: 0.45,
    cooldownPerEnemy: 1.8,
    shortDesc: 'Rime + Storm: Icy lightning burst deals AoE damage and briefly stuns.',
  },
  {
    id: 'eclipse',
    elements: ['holy', 'void'],
    name: 'Eclipse',
    color: '#9e8478',
    hex: 0x9e8478,
    radius: 115,
    baseDamage: 38,
    perWave: 12,
    vulnPct: 0.25,
    cooldownPerEnemy: 1.9,
    shortDesc: 'Holy + Void: Radiant-umbral implosion pulls foes slightly and amplifies damage taken.',
  },
  {
    id: 'toxic_rime',
    elements: ['blight', 'rime'],
    name: 'Toxic Rime',
    color: '#5a8f7a',
    hex: 0x5a8f7a,
    radius: 88,
    baseDamage: 22,
    perWave: 7,
    extraSlow: 0.16,
    cooldownPerEnemy: 1.7,
    shortDesc: 'Blight + Rime: Frostbitten venom cloud deepens slow and spreads corrosive DoT.',
  },
  {
    id: 'sunfire',
    elements: ['ember', 'holy'],
    name: 'Sunfire',
    color: '#d99848',
    hex: 0xd99848,
    radius: 105,
    baseDamage: 32,
    perWave: 10,
    eliteMul: 1.35,
    cooldownPerEnemy: 1.6,
    shortDesc: 'Ember + Holy: Purifying solar ring deals bonus burn damage to elites and bosses.',
  },
  {
    id: 'void_tempest',
    elements: ['void', 'storm'],
    name: 'Void Tempest',
    color: '#8f79a8',
    hex: 0x8f79a8,
    radius: 170,
    baseDamage: 30,
    perWave: 10,
    chains: 3,
    cooldownPerEnemy: 1.7,
    shortDesc: 'Void + Storm: Dark lightning vortex arcs across 3 foes and shreds shields.',
  },
  {
    id: 'blightfire',
    elements: ['ember', 'blight'],
    name: 'Blightfire',
    color: '#9c9e44',
    hex: 0x9c9e44,
    radius: 92,
    baseDamage: 28,
    perWave: 9,
    cooldownPerEnemy: 1.5,
    shortDesc: 'Ember + Blight: Volatile wildfire detonation erupts in an AoE blast.',
  },
  {
    id: 'frozen_sanctum',
    elements: ['rime', 'holy'],
    name: 'Frozen Sanctum',
    color: '#8fb0a9',
    hex: 0x8fb0a9,
    radius: 96,
    baseDamage: 26,
    perWave: 8,
    cooldownPerEnemy: 1.7,
    shortDesc: 'Rime + Holy: Sanctified frost ring chills nearby foes with radiant damage.',
  },
];

export function elementById(id) {
  return ELEMENT_INFUSIONS.find((e) => e.id === id) || null;
}

export function activeElementCombos(runElements = {}, weaponElements = {}) {
  const present = new Set();
  for (const [el, rank] of Object.entries(runElements || {})) {
    if ((Number(rank) || 0) > 0) present.add(el);
  }
  for (const map of Object.values(weaponElements || {})) {
    if (!map || typeof map !== 'object') continue;
    for (const [el, rank] of Object.entries(map)) {
      if ((Number(rank) || 0) > 0) present.add(el);
    }
  }
  return DUAL_ELEMENT_COMBOS.filter((c) => present.has(c.elements[0]) && present.has(c.elements[1]));
}

export const DUO_BOONS = [
  {
    id: 'duo_scalding_gale',
    name: 'Scalding Gale',
    elements: ['ember', 'rime'],
    patrons: ['Sera', 'Orin'],
    comboId: 'steam_burst',
    color: '#b89f86',
    rarity: 'epic',
    subtitle: 'DUO · Sera × Orin · +50% Steam Burst',
    desc: 'Steam Burst deals +50% damage, expands +25% radius, and weapons gain +12% DMG.',
    fx: { damagePct: 0.12 },
    comboDmgPct: 0.50,
    comboRadiusPct: 0.25,
  },
  {
    id: 'duo_stormblight',
    name: 'Stormblight Conduit',
    elements: ['storm', 'blight'],
    patrons: ['Orin', 'Mirek'],
    comboId: 'plague_storm',
    color: '#93a84a',
    rarity: 'epic',
    subtitle: 'DUO · Orin × Mirek · +50% Plague Storm',
    desc: 'Plague Storm chains to +2 extra foes, deals +50% damage, and grants +10% Fire Rate.',
    fx: { ratePct: 0.10 },
    comboDmgPct: 0.50,
    extraChains: 2,
  },
  {
    id: 'duo_voltaic_inferno',
    name: 'Voltaic Inferno',
    elements: ['ember', 'storm'],
    patrons: ['Sera', 'Orin'],
    comboId: 'plasma_arc',
    color: '#d4823b',
    rarity: 'legendary',
    subtitle: 'DUO · Sera × Orin · +55% Plasma Arc',
    desc: 'Plasma Arc deals +55% damage, arcs +1 extra target, and boosts weapon DMG +14%.',
    fx: { damagePct: 0.14 },
    comboDmgPct: 0.55,
    extraChains: 1,
  },
  {
    id: 'duo_glacial_tempest',
    name: 'Glacial Tempest',
    elements: ['rime', 'storm'],
    patrons: ['Orin', 'Bram'],
    comboId: 'shatter_storm',
    color: '#75a3b8',
    rarity: 'epic',
    subtitle: 'DUO · Orin · +50% Shatter Storm',
    desc: 'Shatter Storm deals +50% damage, stuns longer, and increases weapon Range +10%.',
    fx: { rangePct: 0.10 },
    comboDmgPct: 0.50,
    comboRadiusPct: 0.20,
  },
  {
    id: 'duo_umbral_singularity',
    name: 'Umbral Singularity',
    elements: ['holy', 'void'],
    patrons: ['Bram', 'Mirek'],
    comboId: 'eclipse',
    color: '#9e8478',
    rarity: 'legendary',
    subtitle: 'DUO · Bram × Mirek · +60% Eclipse',
    desc: 'Eclipse deals +60% damage, expands +25% radius, and boosts all weapon DMG +15%.',
    fx: { damagePct: 0.15 },
    comboDmgPct: 0.60,
    comboRadiusPct: 0.25,
  },
  {
    id: 'duo_permafrost_plague',
    name: 'Permafrost Plague',
    elements: ['blight', 'rime'],
    patrons: ['Mirek', 'Orin'],
    comboId: 'toxic_rime',
    color: '#5a8f7a',
    rarity: 'epic',
    subtitle: 'DUO · Mirek × Orin · +50% Toxic Rime',
    desc: 'Toxic Rime deals +50% damage, spreads further, and adds +12% DoT potency.',
    fx: { dotPct: 0.12 },
    comboDmgPct: 0.50,
    comboRadiusPct: 0.22,
  },
  {
    id: 'duo_solar_cataclysm',
    name: 'Solar Cataclysm',
    elements: ['ember', 'holy'],
    patrons: ['Sera', 'Bram'],
    comboId: 'sunfire',
    color: '#d99848',
    rarity: 'legendary',
    subtitle: 'DUO · Sera × Bram · +55% Sunfire',
    desc: 'Sunfire deals +55% damage, burns wider, and restores +10 Keep HP immediately.',
    fx: { damagePct: 0.12 },
    heal: 10,
    comboDmgPct: 0.55,
    comboRadiusPct: 0.25,
  },
  {
    id: 'duo_abyssal_arc',
    name: 'Abyssal Arc',
    elements: ['void', 'storm'],
    patrons: ['Mirek', 'Orin'],
    comboId: 'void_tempest',
    color: '#8f79a8',
    rarity: 'epic',
    subtitle: 'DUO · Mirek × Orin · +50% Void Tempest',
    desc: 'Void Tempest deals +50% damage, arcs +1 extra foe, and boosts Fire Rate +12%.',
    fx: { ratePct: 0.12 },
    comboDmgPct: 0.50,
    extraChains: 1,
  },
];

export function eligibleDuoBoons(ownedElements = {}, weaponElements = {}, ownedDuos = []) {
  const ownedSet = new Set(ownedDuos || []);
  const present = new Set();
  for (const [el, rank] of Object.entries(ownedElements || {})) {
    if ((Number(rank) || 0) > 0) present.add(el);
  }
  for (const map of Object.values(weaponElements || {})) {
    if (!map || typeof map !== 'object') continue;
    for (const [el, rank] of Object.entries(map)) {
      if ((Number(rank) || 0) > 0) present.add(el);
    }
  }
  return DUO_BOONS.filter((d) => !ownedSet.has(d.id) && present.has(d.elements[0]) && present.has(d.elements[1]));
}

export const KEEPSAKES = [
  {
    id: 'lucky_die',
    name: 'Bone Die',
    tag: 'REROLL',
    shortLabel: '+2 Rerolls',
    affects: { icon: 'run', label: 'Run' },
    diff: 'Rerolls 1 → 3',
    subtitle: 'Start with +2 extra free reward rerolls this run.',
    desc: 'Start the run with +2 extra free rerolls on reward drafts.',
    color: '#c9a24b',
    iconKey: 'dice',
    payload: { rerolls: 2 },
  },
  {
    id: 'warden_charm',
    name: "Warden's Seal",
    tag: 'MEND',
    shortLabel: 'Perfect Heal',
    affects: { icon: 'keep', label: 'Keep' },
    diff: '0-leak clear → +15 HP',
    subtitle: 'Every perfect raid (0 leaks) restores +15 Keep HP.',
    desc: 'Every raid cleared with 0 leaks restores +15 Keep HP (both Keeps on twin maps).',
    color: '#4f8f5c',
    iconKey: 'heart',
    payload: { perfectHeal: 15 },
  },
  {
    id: 'warhead_sigil',
    name: 'Warhead Sigil',
    tag: 'MISSILE',
    shortLabel: 'Charged Missile',
    affects: { icon: 'missile', label: 'Missile' },
    diff: 'Damage +25% · Ready R1',
    subtitle: 'Grave Missile starts ready on Raid 1 and deals +25% damage.',
    desc: 'Grave Missile starts fully charged on Raid 1 and deals +25% damage all run.',
    color: '#c45d3b',
    iconKey: 'missile',
    payload: { missileCharged: true, missileDmgPct: 0.25 },
  },
  {
    id: 'gilded_lens',
    name: 'Gilded Lens',
    tag: 'LUCK',
    shortLabel: '1st Epic+',
    affects: { icon: 'run', label: 'Run' },
    diff: '1st Reward Epic+ · +10% Luck',
    subtitle: 'First reward is guaranteed Epic+ and +10% rarity luck all run.',
    desc: 'Your first reward draft guarantees Epic+ rarity, plus +10% rarity luck all run.',
    color: '#8f79a8',
    iconKey: 'surge',
    payload: { firstEpic: true, luckPct: 0.10 },
  },
];

export const HEAT_LEVELS = [
  {
    level: 0, name: 'Heat 0', label: 'Standard',
    hpMul: 1.0, speedMul: 1.0, extraElites: 0, leakDmgMul: 1.0,
    fangsPct: 0, luckPct: 0,
    summary: 'Base difficulty · Standard Fangs',
  },
  {
    level: 1, name: 'Heat 1', label: 'Ember Bounty',
    hpMul: 1.12, speedMul: 1.0, extraElites: 0, leakDmgMul: 1.0,
    fangsPct: 15, luckPct: 4,
    summary: '+12% Enemy HP · +15% Fangs · +4% Luck',
  },
  {
    level: 2, name: 'Heat 2', label: 'Iron Bounty',
    hpMul: 1.24, speedMul: 1.08, extraElites: 0, leakDmgMul: 1.0,
    fangsPct: 30, luckPct: 8,
    summary: '+24% HP · +8% Speed · +30% Fangs · +8% Luck',
  },
  {
    level: 3, name: 'Heat 3', label: 'Dread Bounty',
    hpMul: 1.36, speedMul: 1.12, extraElites: 1, leakDmgMul: 1.0,
    fangsPct: 50, luckPct: 12,
    summary: '+36% HP · +12% Spd · +1 Elite · +50% Fangs · +12% Luck',
  },
  {
    level: 4, name: 'Heat 4', label: 'Ruin Bounty',
    hpMul: 1.50, speedMul: 1.16, extraElites: 1, leakDmgMul: 1.25,
    fangsPct: 75, luckPct: 16,
    summary: '+50% HP · +16% Spd · +1 Elite · +25% Leak DMG · +75% Fangs',
  },
  {
    level: 5, name: 'Heat 5', label: 'Doom Bounty',
    hpMul: 1.65, speedMul: 1.20, extraElites: 2, leakDmgMul: 1.50,
    fangsPct: 100, luckPct: 20,
    summary: '+65% HP · +20% Spd · +2 Elites · +50% Leak DMG · +100% Fangs',
  },
];

export function heatConfig(level = 0) {
  const idx = Math.max(0, Math.min(HEAT_LEVELS.length - 1, Math.floor(Number(level) || 0)));
  return HEAT_LEVELS[idx];
}

export const PATRONS = [
  {
    id: 'vael',
    name: 'Vael, Ironwright',
    shortName: 'Vael',
    domain: 'ARSENAL',
    doorType: 'weapon',
    elements: [],
    color: '#b8764a',
    iconKey: 'ballista',
    desc: 'Master of mesa siegeworks — new weapons, levels, and merge tiers.',
  },
  {
    id: 'sera',
    name: 'Sera, Ashweaver',
    shortName: 'Sera',
    domain: 'EMBER & FURY',
    doorType: 'boon',
    elements: ['ember'],
    color: '#c45d3b',
    iconKey: 'flame',
    desc: 'Keeper of cinders — Ember infusions, Sunfire, Plasma, and Overdrive.',
  },
  {
    id: 'orin',
    name: 'Orin, Frostbinder',
    shortName: 'Orin',
    domain: 'RIME & STORM',
    doorType: 'boon',
    elements: ['rime', 'storm'],
    color: '#4d8299',
    iconKey: 'frost',
    desc: 'Warden of squalls — Rime chill, Storm lightning, and Shatter.',
  },
  {
    id: 'mirek',
    name: 'Mirek, Blightkeeper',
    shortName: 'Mirek',
    domain: 'BLIGHT & VOID',
    doorType: 'boon',
    elements: ['blight', 'void'],
    color: '#6b8e3d',
    iconKey: 'acid',
    desc: 'Alchemist of rot and shadow — Blight venom, Void marks, and Eclipse.',
  },
  {
    id: 'bram',
    name: 'Bram, Stonewarden',
    shortName: 'Bram',
    domain: 'HOLY & KEEP',
    doorType: 'boon',
    elements: ['holy'],
    color: '#4f8f5c',
    iconKey: 'heart',
    desc: 'Guardian of the Keep — Holy smite, Keep fortify, Poms, and Skills.',
  },
];

export function patronById(id) {
  return PATRONS.find((p) => p.id === id) || PATRONS[0];
}

export const RUN_START_PATRONS = [
  {
    id: 'patron_vael',
    patronId: 'vael',
    category: 'new_weapon',
    tag: 'ARSENAL PATRON',
    title: 'Vael, Ironwright',
    affects: { icon: 'weapons', label: 'All weapons' },
    diff: 'Ballistas 3 → 4 · Damage +15%',
    subtitle: 'Adds +1 Ballista on the mesa and boosts all weapon damage by +15%.',
    desc: 'An extra Ballista is deployed on the mesa (4 total) and all weapons deal +15% damage.',
    rarity: 'rare',
    iconKey: 'ballista',
    color: '#b8764a',
    payload: {
      patronId: 'vael',
      extraWeaponId: 'ballista',
      fx: { damagePct: 0.15 },
    },
  },
  {
    id: 'patron_sera',
    patronId: 'sera',
    category: 'element',
    tag: 'EMBER PATRON',
    title: 'Sera, Ashweaver',
    affects: { icon: 'weapons', label: 'All weapons' },
    diff: 'Fire Rate +14% · Burn 18%/2.5s',
    subtitle: 'All weapons fire +14% faster and burn enemies for 18% damage over 2.5s.',
    desc: 'Infuses all weapons with Ember burn DoT and increases weapon fire rate by +14%.',
    rarity: 'rare',
    iconKey: 'flame',
    color: '#c45d3b',
    payload: {
      patronId: 'sera',
      elementId: 'ember',
      fx: { ratePct: 0.14 },
    },
  },
  {
    id: 'patron_orin',
    patronId: 'orin',
    category: 'element',
    tag: 'RIME PATRON',
    title: 'Orin, Frostbinder',
    affects: { icon: 'weapons', label: 'All weapons' },
    diff: 'Range +12% · Slow 22% (2.2s)',
    subtitle: 'All weapons gain +12% range and slow enemies by 22% for 2.2s.',
    desc: 'Infuses all weapons with Rime chill (slow) and extends weapon range by +12%.',
    rarity: 'rare',
    iconKey: 'frost',
    color: '#4d8299',
    payload: {
      patronId: 'orin',
      elementId: 'rime',
      fx: { rangePct: 0.12 },
    },
  },
  {
    id: 'patron_mirek',
    patronId: 'mirek',
    category: 'element',
    tag: 'BLIGHT PATRON',
    title: 'Mirek, Blightkeeper',
    affects: { icon: 'weapons', label: 'All weapons' },
    diff: 'Armor -1 · Venom +15% DMG',
    subtitle: 'All weapons shred -1 armor and apply +15% stronger venom damage.',
    desc: 'Infuses all weapons with Blight venom & armor shred, plus +15% element potency.',
    rarity: 'rare',
    iconKey: 'acid',
    color: '#6b8e3d',
    payload: {
      patronId: 'mirek',
      elementId: 'blight',
      fx: { elementPotencyPct: 0.15, dotPct: 0.15 },
    },
  },
  {
    id: 'patron_bram',
    patronId: 'bram',
    category: 'keep_boon',
    tag: 'HOLY & KEEP PATRON',
    title: 'Bram, Stonewarden',
    affects: { icon: 'keep', label: 'Keep' },
    diff: 'Keep HP +35 · +20% vs Elites',
    subtitle: 'Adds +35 Keep HP, +1 reroll, and +20% Holy damage vs elites & bosses.',
    desc: 'Infuses weapons with Holy smite, fortifies Keep (+35 Max HP), and grants +1 reroll.',
    rarity: 'rare',
    iconKey: 'heart',
    color: '#4f8f5c',
    payload: {
      patronId: 'bram',
      elementId: 'holy',
      maxHp: 35,
      rerolls: 1,
      fx: { abilityCdPct: 0.15 },
    },
  },
];

export const REWARD_DOORS = [
  {
    id: 'weapon',
    patronId: 'vael',
    title: 'ARSENAL',
    patron: 'Vael, Ironwright',
    tag: 'WEAPONS',
    subtitle: 'New Weapons · Level-Ups · Merge Tiers',
    desc: 'Deploy a new weapon automatically on the mesa, level up existing weapons, or raise a merge tier.',
    color: '#b8764a',
    iconKey: 'ballista',
  },
  {
    id: 'boon',
    patronId: 'sera',
    title: 'BOONS & ELEMENTS',
    patron: 'Sera, Ashweaver',
    tag: 'BOONS',
    subtitle: 'Elements · Duo Boons · Poms · Keep',
    desc: 'Infuse weapons with elements, unlock Duo Boons, upgrade with Poms, or empower skills & Keep.',
    color: '#5b8299',
    iconKey: 'flame',
  },
];

export function boonPatronForRaid(raid = 1) {
  const boonPatrons = PATRONS.filter((p) => p.doorType === 'boon');
  const idx = Math.max(0, (Math.floor(Number(raid) || 1) - 1)) % boonPatrons.length;
  return boonPatrons[idx] || PATRONS[1];
}

export function rewardDoorsForRaid(raid = 1, overrideBoonPatronId = null) {
  const boonPatron = overrideBoonPatronId
    ? patronById(overrideBoonPatronId)
    : boonPatronForRaid(raid);
  return [
    { ...REWARD_DOORS[0] },
    {
      ...REWARD_DOORS[1],
      patronId: boonPatron.id,
      patron: boonPatron.name,
      title: `${boonPatron.shortName.toUpperCase()} BOONS`,
      tag: boonPatron.domain,
      color: boonPatron.color,
      iconKey: boonPatron.iconKey,
      subtitle: `${boonPatron.domain} · Poms · Duo Boons`,
    },
  ];
}

export function nextRewardPreview(raid = 1, overrideBoonPatronId = null) {
  const r = Math.max(1, Math.floor(Number(raid) || 1));
  const doors = rewardDoorsForRaid(r, overrideBoonPatronId);
  return {
    raid: r,
    doors: doors.map((d) => ({
      id: d.id,
      patronId: d.patronId,
      patron: d.patron,
      title: d.title,
      tag: d.tag,
      color: d.color,
      iconKey: d.iconKey,
    })),
    label: `Vael / ${doors[1].patron.split(',')[0]}`,
    perfectHint: '0 leaks = 2 rewards',
  };
}

const EPIC_RELICS = new Set([
  'necro_banner', 'cliff_ricochet', 'chain_spark', 'volatile_burn', 'executioner', 'blood_ledger',
]);

function pickWeightedEntry(entries, rng) {
  if (!entries.length) return null;
  let total = 0;
  for (let i = 0; i < entries.length; i++) total += Math.max(0.01, entries[i].weight || 1);
  let roll = rng() * total;
  for (let i = 0; i < entries.length; i++) {
    roll -= Math.max(0.01, entries[i].weight || 1);
    if (roll <= 0) return entries[i];
  }
  return entries[entries.length - 1];
}

function buildSpotCard(amount, rarity) {
  return {
    card: {
      id: `add_spot_${amount}`,
      category: 'add_spot',
      tag: 'SPOT',
      title: `+${amount} Weapon Spot${amount > 1 ? 's' : ''}`,
      subtitle: amount > 1 ? 'Major Expansion' : 'Expansion',
      desc: `Place up to ${amount} more weapon${amount > 1 ? 's' : ''} free on any mesa top this run.`,
      rarity,
      iconKey: 'spot',
      color: DRAFT_COLORS.add_spot,
      payload: { amount },
    },
    weight: amount > 1 ? 1.2 : 1.7,
    immediate: true,
  };
}

// ---------------------------------------------------------------------------
// DRAFT RARITY TIERS & WEIGHTED ROLLS (common / rare / epic / legendary)
// ---------------------------------------------------------------------------

export const DRAFT_RARITY_ODDS = {
  early: { common: 0.56, rare: 0.30, epic: 0.11, legendary: 0.03 }, // Raid 1-2
  mid:   { common: 0.46, rare: 0.33, epic: 0.16, legendary: 0.05 }, // Raid 3-5
  late:  { common: 0.36, rare: 0.35, epic: 0.21, legendary: 0.08 }, // Raid 6+
};

export const DRAFT_RARITY_SCALE = {
  common: 1.0,
  rare: 1.25,
  epic: 1.55,
  legendary: 2.0,
};

export function draftRarityOddsFor(raid) {
  const r = Math.max(1, Math.floor(raid) || 1);
  if (r <= 2) return DRAFT_RARITY_ODDS.early;
  if (r <= 5) return DRAFT_RARITY_ODDS.mid;
  return DRAFT_RARITY_ODDS.late;
}

const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary'];

export function rollDraftRarity(raid, rng = Math.random, luckPct = 0, minRarity = null) {
  const base = draftRarityOddsFor(raid);
  const luck = Math.max(0, Math.min(0.85, Number(luckPct) || 0));
  // Luck shifts probability mass from common upward into rare, epic, and legendary
  const leg = Math.min(0.32, base.legendary + luck * 0.16);
  const epic = Math.min(0.42, base.epic + luck * 0.28);
  const rare = Math.min(0.55, base.rare + luck * 0.20);
  const roll = rng();
  let res = 'common';
  if (roll < leg) res = 'legendary';
  else if (roll < leg + epic) res = 'epic';
  else if (roll < leg + epic + rare) res = 'rare';
  if (minRarity && RARITY_ORDER.includes(minRarity)) {
    const minIdx = RARITY_ORDER.indexOf(minRarity);
    const resIdx = RARITY_ORDER.indexOf(res);
    if (resIdx < minIdx) res = minRarity;
  }
  return res;
}

function applyRarityToCard(card, rarity, raid, remainingSpots = 4, ctx = {}) {
  if (card.category === 'cursed') {
    return { ...card, payload: { ...(card.payload || {}) }, rarity: 'cursed' };
  }
  const out = { ...card, payload: { ...(card.payload || {}) }, rarity };
  const mult = DRAFT_RARITY_SCALE[rarity] || 1;
  const p = out.payload;
  const bonusCoins = rarity === 'legendary' ? (80 + raid * 18) : rarity === 'epic' ? (40 + raid * 10) : 0;

  if (out.category === 'add_spot') {
    const amt = (rarity === 'legendary' || rarity === 'epic') && remainingSpots >= 2 ? 2 : 1;
    p.amount = amt;
    if (rarity === 'legendary') p.coins = bonusCoins;
    out.title = `+${amt} Weapon Spot${amt > 1 ? 's' : ''}`;
    out.subtitle = rarity === 'legendary'
      ? `Legendary Expansion · +${bonusCoins}c`
      : amt > 1 ? 'Major Expansion' : 'Expansion';
    out.desc = `Place up to ${amt} more weapon${amt > 1 ? 's' : ''} free on any mesa top${p.coins ? ` and gain +${p.coins}c for Keep upkeep` : ''}.`;
  } else if (out.category === 'new_weapon') {
    const startLv = rarity === 'legendary' ? 3 : rarity === 'epic' ? 2 : 1;
    p.startLevel = startLv;
    if (startLv > 1) {
      out.subtitle = `${weaponRole(resolveWeapon(p.weaponId)).tag} · Starts Lv ${startLv}/${MAX_WEAPON_LEVEL}`;
    }
    if (bonusCoins > 0) {
      p.coins = bonusCoins;
      out.subtitle = `${out.subtitle} · +${bonusCoins}c`;
    }
  } else if (out.category === 'weapon_upgrade' && p.weaponId) {
    const w = resolveWeapon(p.weaponId);
    const curLv = Math.max(1, Math.min(MAX_WEAPON_LEVEL - 1, Number(p.curLevel) || 1));
    // Draft weapon cards grant FREE +1 or +3 levels feeding the same Lv1..25 system
    const lvInc = (rarity === 'epic' || rarity === 'legendary')
      ? Math.min(3, MAX_WEAPON_LEVEL - curLv)
      : 1;
    const nextLv = Math.min(MAX_WEAPON_LEVEL, curLv + lvInc);
    p.levelGain = nextLv - curLv;
    p.nextLevel = nextLv;
    p.isFree = true;
    if (rarity === 'rare' || rarity === 'legendary') {
      p.addCap = 1;
    }
    if (rarity === 'legendary') {
      p.coins = bonusCoins;
    }
    const diff = formatWeaponUpgradeDiff(w, curLv, nextLv, ctx.fx, ctx.weaponMods?.[w.id]);
    const extras = [];
    if (p.addCap) extras.push(`+${p.addCap} Cap`);
    if (p.coins) extras.push(`+${p.coins}c`);
    out.tag = `FREE +${p.levelGain} LV${p.levelGain > 1 ? 'S' : ''}`;
    out.title = w.name;
    out.subtitle = `FREE Lv ${curLv} → Lv ${nextLv}/${MAX_WEAPON_LEVEL}${extras.length ? ` · ${extras.join(' · ')}` : ''}`;
    out.desc = `${diff.statLine}. Applies to every ${w.shortName || w.name} all run.`;
    out.synergy = diff.evoNote;
  } else if (out.category === 'relic') {
    if (bonusCoins > 0) {
      p.coins = bonusCoins;
      out.subtitle = `${out.subtitle} · +${bonusCoins}c`;
    }
  } else if (out.category === 'ability') {
    if (p.unlock) {
      if (bonusCoins > 0) {
        p.coins = bonusCoins;
        out.subtitle = `New Ability · +${bonusCoins}c`;
      }
    } else {
      const cd = Math.min(0.45, Math.round((p.cdPct || 0.20) * mult * 100) / 100);
      const dmg = Math.round((p.dmgPct || 0.25) * mult * 100) / 100;
      p.cdPct = cd;
      p.dmgPct = dmg;
      out.subtitle = `-${Math.round(cd * 100)}% CD · +${Math.round(dmg * 100)}% DMG`;
      out.desc = `Upgrade ability: ${Math.round(cd * 100)}% faster recharge and +${Math.round(dmg * 100)}% damage.`;
    }
  } else if (out.category === 'economy') {
    if (p.coins) {
      p.coins = Math.round(p.coins * mult);
      out.subtitle = p.chargeAbilities ? `+${p.coins}c · Reset CDs` : `+${p.coins} Coins`;
      out.desc = p.chargeAbilities
        ? `Gain ${p.coins} coins for weapon upgrades & Keep defense, and recharge all abilities now.`
        : `Claim ${p.coins} coins for weapon upgrades and Keep repair/fortify between raids.`;
    } else if (p.maxHp) {
      p.maxHp = Math.round(p.maxHp * mult);
      p.heal = Math.round((p.heal || 25) * mult);
      out.subtitle = `+${p.maxHp} Max HP · Heal ${p.heal}`;
      out.desc = `Fortify the Keep: +${p.maxHp} max HP and repair ${p.heal} HP immediately.`;
    }
  }

  return out;
}

export function generateDraftChoices(ctx = {}) {
  const rng = typeof ctx.rand === 'function' ? ctx.rand : Math.random;
  const raid = Math.max(1, Math.floor(ctx.raid) || 1);
  const mapObj = resolveMap(ctx.map);
  const mapBiome = mapObj?.biome || 'graveyard';
  const maxSpotsCap = ctx.maxSpotsCap || RUN_CONFIG.maxSpotsCap;
  const maxSpots = ctx.maxSpots ?? RUN_CONFIG.startSpots;
  const remainingSpots = Math.max(0, maxSpotsCap - maxSpots);
  const ownedWeapons = new Set(ctx.ownedWeapons || RUN_CONFIG.startWeapons);
  const ownedAbilities = new Set(ctx.ownedAbilities || RUN_CONFIG.startAbilities);
  const ownedRelics = new Set(ctx.ownedRelics || []);
  const ownedCurses = new Set(ctx.ownedCurses || []);
  const prevIds = new Set(ctx.prevCardIds || []);
  const turretCounts = ctx.turretCounts || {};
  const weaponLevels = ctx.weaponLevels || {};
  const clearedRaids = Math.max(0, Math.floor(Number(ctx.clearedRaids ?? raid) || 0));
  const unlockedWeaponIds = ctx.unlockedWeaponIds ? new Set(ctx.unlockedWeaponIds) : null;

  const pool = [];
  const weaponEntries = [];
  const upgradeEntries = [];
  const cursedEntries = [];
  let spotOneEntry = null;
  const spotEntries = [];

  // 1. New unowned weapons — respects BOTH permanent meta/map unlock AND wave gate!
  for (const w of WEAPONS) {
    if (ownedWeapons.has(w.id)) continue;
    if ((w.unlockWave || 0) > clearedRaids) continue;
    if (unlockedWeaponIds && !unlockedWeaponIds.has(w.id)) continue;
    const weight = w.biome === mapBiome ? 2.8 : (w.biome === null ? 1.6 : 1.0);
    const entry = {
      card: {
        id: `new_weapon_${w.id}`,
        category: 'new_weapon',
        tag: 'NEW WEAPON',
        title: w.name,
        subtitle: `${weaponRole(w).tag} · Starts Lv 1/${MAX_WEAPON_LEVEL}`,
        desc: `${weaponRole(w).explain} ${weaponStatLine(w)}`,
        synergy: weaponComboTag(w) || (WEAPON_EVOLUTIONS[w.id] ? `Lv5 Mastery: ${WEAPON_EVOLUTIONS[w.id].name}` : null),
        rarity: w.cost >= 95 ? 'rare' : 'common',
        iconKey: w.id,
        color: DRAFT_COLORS.new_weapon,
        payload: { weaponId: w.id, startLevel: 1 },
      },
      weight,
      immediate: false,
    };
    weaponEntries.push(entry);
    pool.push(entry);
  }

  // 2. Unified FREE weapon level-up cards (ONE per unlocked/owned weapon type, Lv 1..25)
  for (const wid of ownedWeapons) {
    const w = WEAPONS.find((item) => item.id === wid);
    if (!w) continue;
    if ((w.unlockWave || 0) > clearedRaids) continue;
    const curLv = Math.max(1, Math.min(MAX_WEAPON_LEVEL, Math.floor(weaponLevels[wid]) || 1));
    if (curLv >= MAX_WEAPON_LEVEL) continue;
    const placed = turretCounts[wid] || 0;
    const nextLv = Math.min(MAX_WEAPON_LEVEL, curLv + 1);
    const diff = formatWeaponUpgradeDiff(w, curLv, nextLv, ctx.fx, ctx.weaponMods?.[wid]);
    const entry = {
      card: {
        id: `upg_wpn_${wid}`,
        category: 'weapon_upgrade',
        tag: 'FREE +1 LV',
        title: w.name,
        subtitle: `FREE Lv ${curLv} → Lv ${nextLv}/${MAX_WEAPON_LEVEL}`,
        desc: `${diff.statLine}. Applies to every ${w.shortName || w.name} all run.`,
        synergy: diff.evoNote,
        rarity: 'common',
        iconKey: wid,
        color: DRAFT_COLORS.weapon_upgrade,
        payload: { weaponId: wid, curLevel: curLv, nextLevel: nextLv, levelGain: 1, isFree: true },
      },
      weight: placed > 0 ? 3.2 : 1.6,
      immediate: true,
    };
    upgradeEntries.push(entry);
    pool.push(entry);
  }

  // 3. Shared spot expansion (never offered at or above maxSpotsCap)
  if (remainingSpots > 0) {
    spotOneEntry = buildSpotCard(1, 'common');
    spotEntries.push(spotOneEntry);
    pool.push(spotOneEntry);
    if (raid >= 4 && remainingSpots >= 2) {
      const spotTwoEntry = buildSpotCard(2, 'rare');
      spotEntries.push(spotTwoEntry);
      pool.push(spotTwoEntry);
    }
  }

  // 4. Relics (never offer already owned relics)
  for (const r of RELICS) {
    if (ownedRelics.has(r.id)) continue;
    pool.push({
      card: {
        id: `relic_${r.id}`,
        category: 'relic',
        tag: 'RELIC',
        title: r.name,
        subtitle: r.tag,
        desc: r.desc,
        synergy: (() => {
          const syn = RELIC_SYNERGIES.find(x => x.pair.includes(r.id) && x.pair.some(id => id !== r.id && ownedRelics.has(id)));
          return syn ? `★ SYNERGY — ${syn.desc}` : null;
        })(),
        rarity: EPIC_RELICS.has(r.id) ? 'epic' : 'rare',
        iconKey: r.icon,
        color: DRAFT_COLORS.relic,
        payload: { relicId: r.id },
      },
      weight: 1.55,
      immediate: true,
    });
  }

  // 5. Abilities (unlock new or upgrade existing)
  for (const a of ABILITIES) {
    if (!ownedAbilities.has(a.id)) {
      pool.push({
        card: {
          id: `abil_unlock_${a.id}`,
          category: 'ability',
          tag: 'ABILITY',
          title: a.name,
          subtitle: 'New Ability',
          desc: a.desc,
          rarity: 'rare',
          iconKey: a.kind,
          color: DRAFT_COLORS.ability,
          payload: { abilityId: a.id, unlock: true },
        },
        weight: raid >= 2 ? 1.5 : 0.8,
        immediate: true,
      });
    } else {
      pool.push({
        card: {
          id: `abil_upg_${a.id}`,
          category: 'ability',
          tag: 'ABILITY',
          title: `${a.name} +`,
          subtitle: '-20% CD · +25% DMG',
          desc: `Upgrade ${a.name}: 20% faster recharge and +25% damage.`,
          rarity: 'common',
          iconKey: a.kind,
          color: DRAFT_COLORS.ability,
          payload: { abilityId: a.id, cdPct: 0.20, dmgPct: 0.25 },
        },
        weight: 0.85,
        immediate: true,
      });
    }
  }

  // 6. Economy / Keep cards (max 1 per draft; coins fund weapon upgrades & Keep)
  const coinAmt = 95 + raid * 25;
  pool.push({
    card: {
      id: 'econ_coins',
      category: 'economy',
      tag: 'COINS',
      title: 'War Treasury',
      subtitle: `+${coinAmt} Coins`,
      desc: `Claim ${coinAmt} coins for weapon upgrades and Keep defense between raids.`,
      rarity: 'common',
      iconKey: 'coin',
      color: DRAFT_COLORS.economy,
      payload: { coins: coinAmt },
    },
    weight: 0.9,
    immediate: true,
  });

  pool.push({
    card: {
      id: 'econ_keep',
      category: 'economy',
      tag: 'KEEP',
      title: 'Masonry Crew',
      subtitle: '+15 Max HP · Heal 30',
      desc: 'Fortify the Keep: +15 max HP and repair 30 HP immediately.',
      rarity: 'common',
      iconKey: 'heart',
      color: DRAFT_COLORS.economy,
      payload: { heal: 30, maxHp: 15 },
    },
    weight: 1.0,
    immediate: true,
  });

  const surgeCoins = 70 + raid * 18;
  pool.push({
    card: {
      id: 'econ_surge',
      category: 'economy',
      tag: 'COINS',
      title: 'Arcane Cache',
      subtitle: `+${surgeCoins}c · Reset CDs`,
      desc: `Gain ${surgeCoins} coins and recharge all active abilities now.`,
      rarity: 'rare',
      iconKey: 'surge',
      color: DRAFT_COLORS.economy,
      payload: { coins: surgeCoins, chargeAbilities: true },
    },
    weight: 0.75,
    immediate: true,
  });

  // 7. Cursed pacts (occasional from Raid 2+, max 1 per draft, clear upside + downside)
  for (const cu of CURSED_CARDS) {
    if (ownedCurses.has(cu.id)) continue;
    cursedEntries.push({
      card: {
        id: `cursed_${cu.id}`,
        category: 'cursed',
        tag: 'CURSED',
        title: cu.name,
        subtitle: `${cu.upside} · ⚠ ${cu.downside}`,
        desc: cu.desc,
        synergy: `CURSED PACT — Upside: ${cu.upside} | Downside: ${cu.downside}`,
        rarity: 'cursed',
        iconKey: cu.icon,
        color: DRAFT_COLORS.cursed,
        payload: { curseId: cu.id },
      },
      weight: 1.0,
      immediate: true,
    });
  }

  const picked = [];
  const usedIds = new Set();
  const catCounts = {};
  const addEntry = (entry) => {
    if (!entry || usedIds.has(entry.card.id)) return false;
    picked.push(entry);
    usedIds.add(entry.card.id);
    const cat = entry.card.category;
    catCounts[cat] = (catCounts[cat] || 0) + 1;
    return true;
  };

  // Guarantee reliable weapon progression in every draft:
  // - Raid 1: guarantees 1 weapon upgrade AND 1 new weapon (if available)
  // - Raid 2+: guarantees at least 1 weapon_upgrade (or new_weapon if all owned maxed)
  if (raid === 1) {
    if (upgradeEntries.length > 0) {
      const fresh = upgradeEntries.filter((e) => !prevIds.has(e.card.id));
      addEntry(pickWeightedEntry(fresh.length ? fresh : upgradeEntries, rng));
    }
    if (weaponEntries.length > 0) {
      const fresh = weaponEntries.filter((e) => !prevIds.has(e.card.id));
      addEntry(pickWeightedEntry(fresh.length ? fresh : weaponEntries, rng));
    }
  } else {
    const primaryPool = upgradeEntries.length > 0 ? upgradeEntries : weaponEntries;
    if (primaryPool.length > 0) {
      const fresh = primaryPool.filter((e) => !prevIds.has(e.card.id));
      addEntry(pickWeightedEntry(fresh.length ? fresh : primaryPool, rng));
    }
    // Occasional CURSED card (~32% chance from Raid 2+)
    if (cursedEntries.length > 0 && rng() < 0.32) {
      const freshCurses = cursedEntries.filter((e) => !prevIds.has(e.card.id));
      addEntry(pickWeightedEntry(freshCurses.length ? freshCurses : cursedEntries, rng));
    }
  }

  const candidatesFor = (list, allowPrev, allowDupCat, limitRepeatCats = true) =>
    list.filter((e) => {
      const { id, category } = e.card;
      if (usedIds.has(id)) return false;
      if (category === 'economy' && (catCounts.economy || 0) >= 1) return false;
      if (category === 'add_spot' && (catCounts.add_spot || 0) >= 1) return false;
      if (category === 'cursed' && (catCounts.cursed || 0) >= 1) return false;
      if (!allowPrev && prevIds.has(id)) return false;
      if (!allowDupCat && (catCounts[category] || 0) >= 1) return false;
      if (limitRepeatCats && category === 'new_weapon' && (catCounts.new_weapon || 0) >= 1) return false;
      return true;
    });

  // Fill remaining slots up to 3 respecting uniqueness, reroll avoidance & category variety
  const tiers = [
    [false, false, true],
    [false, true, true],
    [false, true, false],
    [true, false, true],
    [true, true, true],
    [true, true, false],
  ];
  while (picked.length < 3) {
    let added = false;
    for (const [allowPrev, allowDupCat, limitRepeat] of tiers) {
      const avail = candidatesFor(pool, allowPrev, allowDupCat, limitRepeat);
      if (avail.length > 0) {
        addEntry(pickWeightedEntry(avail, rng));
        added = true;
        break;
      }
    }
    if (!added) break;
  }

  // Shuffle presentation order using rng
  for (let i = picked.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = picked[i];
    picked[i] = picked[j];
    picked[j] = tmp;
  }

  return picked.map((e) => {
    if (e.card.category === 'cursed') {
      return applyRarityToCard(e.card, 'cursed', raid, remainingSpots, ctx);
    }
    const rolled = rollDraftRarity(raid, rng);
    const baseRank = { common: 0, rare: 1, epic: 2, legendary: 3 }[e.card.rarity] || 0;
    const rollRank = { common: 0, rare: 1, epic: 2, legendary: 3 }[rolled] || 0;
    const finalRarity = e.card.category === 'relic' && baseRank >= 2 && rollRank === 0
      ? 'rare'
      : rolled;
    return applyRarityToCard(e.card, finalRarity, raid, remainingSpots, ctx);
  });
}

// ---------------------------------------------------------------------------
// HADES-STYLE TYPED REWARD GENERATOR ('weapon' vs 'boon')
// ---------------------------------------------------------------------------

function applyRarityToTypedCard(card, rarity, raid, ctx = {}) {
  const out = { ...card, payload: { ...(card.payload || {}) }, rarity: card.category === 'cursed' ? 'cursed' : rarity };
  const mult = DRAFT_RARITY_SCALE[rarity] || 1;
  const p = out.payload;
  const curHp = Math.round(Number(ctx.health ?? 100));
  const curMaxHp = Math.round(Number(ctx.maxHealth ?? 100));
  const curPierce = Math.max(0, Math.floor(Number(ctx.runPierceBonus) || 0));
  const curRerolls = Math.max(0, Math.floor(Number(ctx.rerollsLeft) || 0));
  const fmtNum = (v) => {
    const r = Math.round(v * 10) / 10;
    return r >= 100 ? String(Math.round(r)) : String(r);
  };

  if (out.category === 'cursed') {
    const cu = CURSED_CARDS.find((c) => c.id === p.curseId);
    out.affects = { icon: 'weapons', label: 'All weapons' };
    out.plainLine = cu ? `${cu.upside}, but ${cu.downside.toLowerCase()}.` : out.desc;
    out.diff = cu ? `${cu.upside} · ⚠ ${cu.downside}` : out.subtitle;
    return out;
  }

  if (out.category === 'new_weapon' && p.weaponId) {
    const w = resolveWeapon(p.weaponId);
    const raidBase = Math.max(1, Math.floor(raid * 0.9) + 1);
    const rarityAdd = rarity === 'legendary' ? 4 : rarity === 'epic' ? 3 : rarity === 'rare' ? 2 : 1;
    const startLv = Math.min(MAX_WEAPON_LEVEL, raidBase + rarityAdd);
    const st = turretStats(w, startLv);
    p.startLevel = startLv;
    p.autoPlace = true;
    out.tag = 'NEW WEAPON';
    out.affects = { icon: 'new', label: 'New weapon' };
    out.subtitle = `${weaponRole(w).tag} · Auto-placed Lv ${startLv}/${MAX_WEAPON_LEVEL}`;
    out.plainLine = `Places a Lv ${startLv} ${w.name} (${fmtNum(st.damage)} DMG, ${fmtNum(st.rate)}/s) on the mesa.`;
    out.diff = `Lv ${startLv} · DMG ${fmtNum(st.damage)} · ${st.aoe > 0 ? `Blast ${Math.round(st.aoe)}` : `Rate ${fmtNum(st.rate)}/s`}`;
    out.desc = out.plainLine;
  } else if (out.category === 'weapon_upgrade' && p.weaponId) {
    const w = resolveWeapon(p.weaponId);
    const curLv = Math.max(1, Math.min(MAX_WEAPON_LEVEL - 1, Number(p.curLevel) || 1));
    const lvInc = rarity === 'legendary' ? 7 : rarity === 'epic' ? 5 : rarity === 'rare' ? 4 : 3;
    const nextLv = Math.min(MAX_WEAPON_LEVEL, curLv + lvInc);
    p.levelGain = nextLv - curLv;
    p.nextLevel = nextLv;
    const s0 = turretStats(w, curLv);
    const s1 = turretStats(w, nextLv);
    const dmgMul = (1 + (ctx.fx?.damagePct || 0)) * (ctx.weaponMods?.[w.id]?.dmgMul || 1);
    const rateMul = (1 + (ctx.fx?.ratePct || 0)) * (ctx.weaponMods?.[w.id]?.rateMul || 1);
    const d0 = fmtNum(s0.damage * dmgMul);
    const d1 = fmtNum(s1.damage * dmgMul);
    const r0 = fmtNum(s0.rate * rateMul);
    const r1 = fmtNum(s1.rate * rateMul);
    const diff = formatWeaponUpgradeDiff(w, curLv, nextLv, ctx.fx, ctx.weaponMods?.[w.id]);
    const wShort = w.shortName || w.name;
    out.tag = `+${p.levelGain} LV`;
    out.title = `${w.name} +${p.levelGain} Lv`;
    out.affects = { icon: w.id, label: wShort };
    out.subtitle = `Lv ${curLv} → Lv ${nextLv}/${MAX_WEAPON_LEVEL}`;
    out.plainLine = `Every ${wShort} gains +${p.levelGain} levels (Lv ${curLv} → ${nextLv}).`;
    out.diff = `Damage ${d0} → ${d1} · Rate ${r0} → ${r1}/s`;
    out.desc = `${diff.statLine}. Powers up every ${wShort} on the field.`;
    out.synergy = diff.evoNote;
  } else if (out.category === 'weapon_merge' && p.weaponId) {
    const w = resolveWeapon(p.weaponId);
    const curTier = Math.max(0, Math.min(MAX_MERGE_TIER - 1, Number(p.curTier) || 0));
    const nextTier = Math.min(MAX_MERGE_TIER, curTier + 1);
    const tInfo = mergeTierInfo(nextTier);
    const pat = mergePatternFor(w, nextTier);
    const prevPat = mergePatternFor(w, curTier);
    p.nextTier = nextTier;
    p.bonusLevels = rarity === 'legendary' ? 3 : rarity === 'epic' ? 2 : rarity === 'rare' ? 1 : 0;
    const wShort = w.shortName || w.name;
    out.tag = `TIER ${tInfo.roman}`;
    out.title = `Forge ${wShort} ${tInfo.roman}`;
    out.affects = { icon: w.id, label: wShort };
    out.subtitle = `${pat}${p.bonusLevels ? ` · +${p.bonusLevels} Lv` : ''}`;
    out.plainLine = `Upgrades 1 ${wShort} to Tier ${tInfo.roman} (${pat})${p.bonusLevels ? ` and +${p.bonusLevels} Lv` : ''}.`;
    out.diff = `${prevPat} → ${pat} (+${Math.round((tInfo.dmgMul - 1) * 100)}% DMG)`;
    out.desc = out.plainLine;
  } else if (out.category === 'pierce_boon') {
    const addPierce = (rarity === 'epic' || rarity === 'legendary') ? 2 : 1;
    const dmgPct = rarity === 'legendary' ? 0.15 : rarity === 'rare' ? 0.08 : 0;
    p.addPierce = addPierce;
    p.dmgPct = dmgPct;
    const nextPierce = curPierce + addPierce;
    const hitsBefore = 1 + curPierce;
    const hitsAfter = 1 + nextPierce;
    out.tag = `PIERCE +${addPierce}`;
    out.title = `Piercing Bolts +${addPierce}`;
    out.affects = { icon: 'ballista', label: 'Ballista' };
    out.subtitle = dmgPct > 0
      ? `Ballista +${addPierce} pierce — bolts hit ${hitsAfter} enemies (+${Math.round(dmgPct * 100)}% DMG)`
      : `Ballista +${addPierce} pierce — bolts pass through ${hitsAfter} enemies`;
    out.plainLine = out.subtitle;
    out.diff = `Hits ${hitsBefore} → ${hitsAfter} enemies${dmgPct > 0 ? ` · +${Math.round(dmgPct * 100)}% DMG` : ''}`;
    out.desc = out.plainLine;
  } else if (out.category === 'deploy_weapon' && p.weaponId) {
    const w = resolveWeapon(p.weaponId);
    const extraLv = rarity === 'legendary' ? 3 : rarity === 'epic' ? 2 : rarity === 'rare' ? 1 : 0;
    const curCnt = Math.max(0, Number(ctx.turretCounts?.[w.id]) || 0);
    const wShort = w.shortName || w.name;
    p.autoPlace = true;
    p.addSpot = 1;
    if (extraLv > 0) p.bonusLevels = extraLv;
    out.tag = 'DEPLOY';
    out.title = `+1 ${wShort} Placed`;
    out.affects = { icon: w.id, label: wShort };
    out.subtitle = `+1 Spot · Auto-placed${extraLv > 0 ? ` · +${extraLv} Lv` : ''}`;
    out.plainLine = `Adds +1 spot and places another ${wShort} on the mesa${extraLv > 0 ? ` (+${extraLv} Lv to all ${wShort}s)` : ''}.`;
    out.diff = `${wShort}s ${curCnt} → ${curCnt + 1}${extraLv > 0 ? ` · +${extraLv} Lv` : ''}`;
    out.desc = out.plainLine;
  } else if (out.category === 'element' && p.elementId) {
    const el = ELEMENT_INFUSIONS.find((x) => x.id === p.elementId) || ELEMENT_INFUSIONS[0];
    const curRank = Math.max(0, Number(p.curRank) || 0);
    const addRank = rarity === 'legendary' ? 2 : 1;
    p.addRank = addRank;
    const bonusPct = Math.round(14 * mult);
    p.dmgBonusPct = bonusPct / 100;
    const scopeWord = p.targetWeaponName ? `${p.targetWeaponName}s` : 'All weapons';
    out.tag = el.tag;
    out.title = curRank > 0 ? `${el.name} Surge +${addRank}` : `${el.name} Infusion`;
    out.affects = p.targetWeaponId
      ? { icon: p.targetWeaponId, label: p.targetWeaponName || 'Weapon' }
      : { icon: 'weapons', label: 'All weapons' };
    const elEffect = {
      ember: `burn enemies for ${Math.round((el.burnPct || 0.18) * 100)}% dmg over ${el.burnDur || 2.5}s`,
      rime: `slow enemies by ${Math.round((el.slow || 0.22) * 100)}% for ${el.slowDur || 2.2}s`,
      storm: `arc lightning every 4th hit for ${Math.round((el.chainDmgPct || 0.5) * 100)}% dmg`,
      blight: `shred -${el.armorShred || 1} armor and deal ${Math.round((el.dotPct || 0.16) * 100)}% venom dmg`,
      holy: `deal +${Math.round((el.smitePct || 0.2) * 100)}% damage to elites & bosses`,
      void: `mark foes to take +${Math.round((el.vulnPct || 0.14) * 100)}% damage for ${el.vulnDur || 3}s`,
    }[el.id] || el.desc;
    out.plainLine = `${scopeWord} ${elEffect} and gain +${bonusPct}% damage.`;
    out.diff = `${el.name} Rank ${curRank} → ${curRank + addRank} · +${bonusPct}% DMG`;
    out.subtitle = out.plainLine;
    out.desc = out.plainLine;
  } else if (out.category === 'duo_boon') {
    const duoRarity = rarity === 'legendary' ? 'legendary' : (out.rarity === 'legendary' ? 'legendary' : 'epic');
    const d = DUO_BOONS.find((x) => x.id === p.duoId);
    out.rarity = duoRarity;
    out.tag = 'DUO BOON';
    out.affects = { icon: 'weapons', label: 'All weapons' };
    out.plainLine = d ? d.desc : out.desc;
    out.diff = d ? `+${Math.round((d.comboDmgPct || 0.5) * 100)}% Combo DMG${d.fx?.damagePct ? ` · +${Math.round(d.fx.damagePct * 100)}% DMG` : d.fx?.ratePct ? ` · +${Math.round(d.fx.ratePct * 100)}% Rate` : ''}` : out.subtitle;
  } else if (out.category === 'pom') {
    const addLv = rarity === 'legendary' ? 2 : 1;
    p.addRank = addLv;
    out.affects = { icon: 'weapons', label: 'All weapons' };
    if (p.pomTarget === 'element' && p.elementId) {
      const el = ELEMENT_INFUSIONS.find((x) => x.id === p.elementId) || ELEMENT_INFUSIONS[0];
      const curRank = Math.max(1, Number(p.curRank) || 1);
      const elemPct = Math.round(12 * addLv);
      out.tag = `POM +${addLv}`;
      out.title = `Pom: ${el.name} +${addLv}`;
      out.plainLine = `Upgrades ${el.name} by +${addLv} rank and boosts element damage by +${elemPct}%.`;
      out.diff = `${el.name} Rank ${curRank} → ${curRank + addLv} · +${elemPct}% Elem DMG`;
      out.subtitle = out.plainLine;
      out.desc = out.plainLine;
    } else if (p.pomTarget === 'boon') {
      const dmg = Math.round(10 * addLv);
      const rate = Math.round(8 * addLv);
      p.dmgPct = dmg / 100;
      p.ratePct = rate / 100;
      out.tag = `POM +${addLv}`;
      out.title = `Patron Boost +${addLv}`;
      out.plainLine = `All weapons gain +${dmg}% damage and +${rate}% fire rate for this run.`;
      out.diff = `Damage +${dmg}% · Fire Rate +${rate}%`;
      out.subtitle = out.plainLine;
      out.desc = out.plainLine;
    }
  } else if (out.category === 'ability') {
    const ab = ABILITIES.find((a) => a.id === p.abilityId);
    const abName = ab?.name || 'Missile';
    out.affects = { icon: 'missile', label: p.abilityId === 'missile' ? 'Missile' : abName };
    if (p.unlock) {
      if (rarity === 'epic' || rarity === 'legendary') {
        p.cdPct = rarity === 'legendary' ? 0.25 : 0.15;
      }
      out.plainLine = `Unlocks ${abName} (${ab?.cd || 18}s cooldown): ${ab?.desc || 'Active battle skill.'}`;
      out.diff = p.cdPct ? `New skill · -${Math.round(p.cdPct * 100)}% CD` : `New skill · ${ab?.cd || 18}s CD`;
      out.subtitle = out.plainLine;
    } else {
      const cd = Math.min(0.45, Math.round((p.cdPct || 0.18) * mult * 100) / 100);
      const dmg = Math.round((p.dmgPct || 0.25) * mult * 100) / 100;
      p.cdPct = cd;
      p.dmgPct = dmg;
      out.plainLine = `${abName} recharges ${Math.round(cd * 100)}% faster and deals +${Math.round(dmg * 100)}% damage.`;
      out.diff = `Cooldown -${Math.round(cd * 100)}% · Damage +${Math.round(dmg * 100)}%`;
      out.subtitle = out.plainLine;
      out.desc = out.plainLine;
    }
  } else if (out.category === 'keep_boon') {
    p.maxHp = Math.round((p.maxHp || 20) * mult);
    p.heal = Math.round((p.heal || 35) * mult);
    const nextMax = curMaxHp + p.maxHp;
    const nextHp = Math.min(nextMax, curHp + p.maxHp + p.heal);
    out.affects = { icon: 'keep', label: 'Keep' };
    out.plainLine = `Raises Keep max HP by +${p.maxHp} and heals +${p.heal} HP right now.`;
    out.diff = `Keep HP ${curHp}/${curMaxHp} → ${nextHp}/${nextMax}`;
    out.subtitle = out.plainLine;
    out.desc = out.plainLine;
  } else if (out.category === 'overdrive_boon') {
    const rate = Math.round(18 * mult);
    const dmg = Math.round(16 * mult);
    p.ratePct = rate / 100;
    p.dmgPct = dmg / 100;
    out.affects = { icon: 'weapons', label: 'All weapons' };
    out.plainLine = `All weapons fire +${rate}% faster and deal +${dmg}% more damage all run.`;
    out.diff = `Rate +${rate}% · Damage +${dmg}%`;
    out.subtitle = out.plainLine;
    out.desc = out.plainLine;
  } else if (out.category === 'economy') {
    const fangs = Math.round((12 + raid * 5) * mult);
    const rerolls = rarity === 'legendary' ? 3 : rarity === 'epic' ? 2 : 1;
    p.fangs = fangs;
    p.rerolls = rerolls;
    out.title = 'Trophy Cache';
    out.affects = { icon: 'run', label: 'Run' };
    out.plainLine = `Gain +${fangs} permanent Fangs (for Meta upgrades) and +${rerolls} reward reroll${rerolls > 1 ? 's' : ''}.`;
    out.diff = `Fangs +${fangs} · Rerolls ${curRerolls} → ${curRerolls + rerolls}`;
    out.subtitle = out.plainLine;
    out.desc = out.plainLine;
  } else if (out.category === 'relic') {
    const rel = RELICS.find((r) => r.id === p.relicId);
    const relId = p.relicId || '';
    if (relId === 'vampiric_keep') out.affects = { icon: 'keep', label: 'Keep' };
    else if (relId === 'ability_surge' || relId === 'missile_reload') out.affects = { icon: 'missile', label: 'Missile' };
    else if (relId === 'lucky_dice') out.affects = { icon: 'run', label: 'Run' };
    else out.affects = { icon: 'weapons', label: 'All weapons' };
    if (rarity === 'epic' || rarity === 'legendary') {
      p.fangs = rarity === 'legendary' ? 18 : 10;
    }
    const baseDesc = rel?.desc || out.desc || '';
    out.plainLine = p.fangs ? `${baseDesc} (+${p.fangs} Fangs)` : baseDesc;
    out.diff = p.fangs ? `Passive · +${p.fangs} Fangs` : 'Passive all run';
    out.subtitle = out.plainLine;
    out.desc = out.plainLine;
  }

  return out;
}

export function generateTypedDraftChoices(rewardType = 'weapon', ctx = {}) {
  const rng = typeof ctx.rand === 'function' ? ctx.rand : Math.random;
  const type = rewardType === 'boon' ? 'boon' : 'weapon';
  const raid = Math.max(1, Math.floor(ctx.raid) || 1);
  const mapObj = resolveMap(ctx.map);
  const mapBiome = mapObj?.biome || 'graveyard';
  const maxSpotsCap = ctx.maxSpotsCap || RUN_CONFIG.maxSpotsCap;
  const maxSpots = ctx.maxSpots ?? RUN_CONFIG.startSpots;
  const remainingSpots = Math.max(0, maxSpotsCap - maxSpots);
  const ownedWeapons = new Set(ctx.ownedWeapons || RUN_CONFIG.startWeapons);
  const ownedAbilities = new Set(ctx.ownedAbilities || RUN_CONFIG.startAbilities);
  const ownedRelics = new Set(ctx.ownedRelics || []);
  const ownedCurses = new Set(ctx.ownedCurses || []);
  const ownedElements = ctx.ownedElements || {};
  const weaponElements = ctx.weaponElements || {};
  const ownedDuos = Array.isArray(ctx.ownedDuos) ? ctx.ownedDuos : [];
  const doorPatron = patronById(ctx.doorPatronId || (type === 'weapon' ? 'vael' : boonPatronForRaid(raid).id));
  const luckPct = Math.max(0, Number(ctx.luckPct) || 0);
  const minRarity = ctx.minRarity || null;
  const forceDuo = !!ctx.forceDuo;
  const prevIds = new Set(ctx.prevCardIds || []);
  const turretCounts = ctx.turretCounts || {};
  const weaponLevels = ctx.weaponLevels || {};
  const turrets = Array.isArray(ctx.turrets) ? ctx.turrets : [];
  const clearedRaids = Math.max(0, Math.floor(Number(ctx.clearedRaids ?? raid) || 0));
  const unlockedWeaponIds = ctx.unlockedWeaponIds ? new Set(ctx.unlockedWeaponIds) : null;

  const pool = [];

  if (type === 'weapon') {
    // 1. New weapons (auto-placed on good spot!)
    for (const w of WEAPONS) {
      if (ownedWeapons.has(w.id)) continue;
      if ((w.unlockWave || 0) > clearedRaids) continue;
      if (unlockedWeaponIds && !unlockedWeaponIds.has(w.id)) continue;
      const weight = w.biome === mapBiome ? 3.0 : (w.biome === null ? 2.0 : 1.2);
      pool.push({
        card: {
          id: `new_weapon_${w.id}`,
          category: 'new_weapon',
          tag: 'NEW WEAPON',
          title: w.name,
          subtitle: `${weaponRole(w).tag} · Auto-placed`,
          desc: `Auto-places a ${w.name} on the mesa. ${weaponRole(w).explain}`,
          synergy: weaponComboTag(w) || (WEAPON_EVOLUTIONS[w.id] ? `Lv5 Mastery: ${WEAPON_EVOLUTIONS[w.id].name}` : null),
          rarity: w.cost >= 95 ? 'rare' : 'common',
          iconKey: w.id,
          color: DRAFT_COLORS.new_weapon,
          payload: { weaponId: w.id, startLevel: 1, autoPlace: true },
        },
        weight,
      });
    }

    // 2. Level-up existing weapons
    for (const wid of ownedWeapons) {
      const w = WEAPONS.find((item) => item.id === wid);
      if (!w) continue;
      const curLv = Math.max(1, Math.min(MAX_WEAPON_LEVEL, Math.floor(weaponLevels[wid]) || 1));
      if (curLv >= MAX_WEAPON_LEVEL) continue;
      const placed = turretCounts[wid] || 0;
      pool.push({
        card: {
          id: `upg_wpn_${wid}`,
          category: 'weapon_upgrade',
          tag: '+2 LV',
          title: `${w.name} Mastery`,
          subtitle: `Lv ${curLv} → Lv ${Math.min(MAX_WEAPON_LEVEL, curLv + 2)}/${MAX_WEAPON_LEVEL}`,
          desc: `Powers up every ${w.shortName || w.name} on the field.`,
          rarity: 'common',
          iconKey: wid,
          color: DRAFT_COLORS.weapon_upgrade,
          payload: { weaponId: wid, curLevel: curLv, levelGain: 2 },
        },
        weight: placed > 0 ? 3.2 : 1.4,
      });
    }

    // 3. Merge tier-up for an existing placed weapon (no coins, no copy lost!)
    const mergeSeen = new Set();
    for (const t of turrets) {
      const wid = t.weaponId || t.weapon?.id;
      const tier = Math.max(0, Math.floor(Number(t.mergeTier) || 0));
      if (!wid || tier >= MAX_MERGE_TIER || mergeSeen.has(wid)) continue;
      const w = WEAPONS.find((item) => item.id === wid);
      if (!w) continue;
      mergeSeen.add(wid);
      pool.push({
        card: {
          id: `merge_wpn_${wid}`,
          category: 'weapon_merge',
          tag: `TIER ${mergeTierInfo(tier + 1).roman}`,
          title: `Forge ${w.shortName || w.name} ${mergeTierInfo(tier + 1).roman}`,
          subtitle: mergePatternFor(w, tier + 1),
          desc: `Elevates a placed ${w.name} to Merge Tier ${mergeTierInfo(tier + 1).roman}.`,
          rarity: tier >= 1 ? 'epic' : 'rare',
          iconKey: wid,
          color: DRAFT_COLORS.weapon_merge,
          payload: { weaponId: wid, curTier: tier, nextTier: tier + 1 },
        },
        weight: raid >= 2 ? 2.1 : 1.3,
      });
    }

    // 4b. Piercing Bolts (+1/+2 stackable pierce upgrade for Ballista & bolt weapons)
    pool.push({
      card: {
        id: 'pierce_bolts',
        category: 'pierce_boon',
        tag: 'PIERCE +1',
        title: 'Piercing Bolts +1',
        subtitle: 'Bolts pierce +1 extra foe',
        desc: 'Stackable: bolts pass through extra foes with a golden trail.',
        rarity: 'rare',
        iconKey: 'ballista',
        color: '#c9a648',
        payload: { addPierce: 1 },
      },
      weight: 2.8,
    });

    // 4. Deploy another copy (+Spot + auto-place) of an owned weapon
    if (remainingSpots > 0) {
      for (const wid of ownedWeapons) {
        const w = WEAPONS.find((item) => item.id === wid);
        if (!w) continue;
        const cnt = turretCounts[wid] || 0;
        if (cnt >= (w.maxPlaced || 4) + 2) continue;
        pool.push({
          card: {
            id: `deploy_wpn_${wid}`,
            category: 'deploy_weapon',
            tag: 'DEPLOY',
            title: `+1 ${w.shortName || w.name} Placed`,
            subtitle: '+1 Spot · Auto-placed',
            desc: `Adds a spot and auto-places another ${w.name} on the mesa.`,
            rarity: 'common',
            iconKey: wid,
            color: DRAFT_COLORS.deploy_weapon,
            payload: { weaponId: wid, autoPlace: true, addSpot: 1 },
          },
          weight: cnt < 3 ? 2.4 : 1.2,
        });
      }
    }
  } else {
    // BOON / ELEMENT POOL (Patron-themed + Duo Boons + Poms)
    // 0. Duo Boons (when 2+ eligible elements are owned)
    const duos = eligibleDuoBoons(ownedElements, weaponElements, ownedDuos);
    for (const d of duos) {
      pool.push({
        card: {
          id: `duo_${d.id}`,
          category: 'duo_boon',
          tag: 'DUO BOON',
          patronName: d.patrons.join(' × '),
          title: d.name,
          subtitle: d.subtitle,
          desc: d.desc,
          synergy: `DUO COMBO: ${d.elements.map((e) => elementById(e)?.name || e).join(' + ')}`,
          rarity: d.rarity || 'epic',
          iconKey: elementById(d.elements[0])?.icon || 'surge',
          color: d.color,
          payload: { duoId: d.id },
        },
        weight: forceDuo ? 99 : 2.3,
      });
    }

    // 1. Element Infusions (6 elements; patron's elements weighted higher; all weapons or chosen weapon type)
    const patronElSet = new Set(doorPatron?.elements || []);
    const ownedWeaponList = [...ownedWeapons].map((id) => WEAPONS.find((w) => w.id === id)).filter(Boolean);
    for (const el of ELEMENT_INFUSIONS) {
      const curRank = Math.max(0, Number(ownedElements[el.id]) || 0);
      const isPatronEl = patronElSet.has(el.id);
      const useSingleWeapon = ownedWeaponList.length > 0 && curRank === 0 && rng() < 0.35;
      const chosenW = useSingleWeapon ? ownedWeaponList[Math.floor(rng() * ownedWeaponList.length)] : null;
      const targetWId = chosenW ? chosenW.id : null;
      const targetWName = chosenW ? (chosenW.shortName || chosenW.name) : null;
      const wRank = targetWId ? Math.max(0, Number(weaponElements[targetWId]?.[el.id]) || 0) : curRank;
      // Show combo hint if player owns another element that combines with this one
      const comboMatch = DUAL_ELEMENT_COMBOS.find((c) => {
        if (!c.elements.includes(el.id)) return false;
        const other = c.elements[0] === el.id ? c.elements[1] : c.elements[0];
        return (Number(ownedElements[other]) || 0) > 0 || Object.values(weaponElements).some((m) => (Number(m?.[other]) || 0) > 0);
      });
      const elPatron = patronById(el.patronId);
      pool.push({
        card: {
          id: targetWId ? `elem_${el.id}_${targetWId}` : `elem_${el.id}`,
          category: 'element',
          tag: el.tag,
          patronName: elPatron.shortName,
          title: wRank > 0 ? `${el.name} Surge` : `${el.name} Infusion`,
          subtitle: wRank > 0 ? `Rank ${wRank} → ${wRank + 1}` : (targetWName ? `All ${targetWName}s` : 'All Weapons'),
          desc: el.desc,
          synergy: comboMatch ? `COMBO READY: ${comboMatch.name} (${comboMatch.elements.map((e) => elementById(e)?.name || e).join(' + ')})` : null,
          rarity: wRank > 0 ? 'rare' : 'common',
          iconKey: el.icon,
          color: el.color,
          payload: {
            elementId: el.id,
            curRank: wRank,
            addRank: 1,
            ...(targetWId ? { targetWeaponId: targetWId, targetWeaponName: targetWName } : {}),
          },
        },
        weight: (isPatronEl ? 3.2 : 1.7) * (wRank === 0 ? 1.25 : 0.9),
      });
    }

    // 1b. Pom of Power (upgrades an existing element or patron boon)
    const activeElIds = Object.entries(ownedElements).filter(([, r]) => (Number(r) || 0) > 0).map(([id]) => id);
    if (activeElIds.length > 0) {
      const pickElId = activeElIds[Math.floor(rng() * activeElIds.length)];
      const el = elementById(pickElId) || ELEMENT_INFUSIONS[0];
      const curRank = Math.max(1, Number(ownedElements[pickElId]) || 1);
      pool.push({
        card: {
          id: `pom_elem_${pickElId}`,
          category: 'pom',
          tag: 'POM +1',
          patronName: doorPatron.shortName,
          title: `Pom of Power: ${el.name}`,
          subtitle: `${el.name} Rank ${curRank} → ${curRank + 1}`,
          desc: `Upgrades your ${el.name} infusion by +1 rank.`,
          rarity: 'rare',
          iconKey: el.icon,
          color: DRAFT_COLORS.pom,
          payload: { pomTarget: 'element', elementId: pickElId, curRank, addRank: 1 },
        },
        weight: 2.0,
      });
    } else if (raid >= 1) {
      pool.push({
        card: {
          id: 'pom_patron_boon',
          category: 'pom',
          tag: 'POM +1',
          patronName: doorPatron.shortName,
          title: 'Pom of Power: Patron Boon',
          subtitle: 'Patron Boon +1 · +10% DMG · +8% Rate',
          desc: 'Empowers your Patron blessing with +10% weapon damage and +8% fire rate.',
          rarity: 'rare',
          iconKey: 'surge',
          color: DRAFT_COLORS.pom,
          payload: { pomTarget: 'boon', addRank: 1, dmgPct: 0.10, ratePct: 0.08 },
        },
        weight: 1.5,
      });
    }

    // 2. Abilities (unlock or upgrade)
    for (const a of ABILITIES) {
      if (!ownedAbilities.has(a.id)) {
        pool.push({
          card: {
            id: `abil_unlock_${a.id}`,
            category: 'ability',
            tag: 'ABILITY',
            title: a.name,
            subtitle: 'New Active Skill',
            desc: a.desc,
            rarity: 'rare',
            iconKey: a.kind,
            color: DRAFT_COLORS.ability,
            payload: { abilityId: a.id, unlock: true },
          },
          weight: raid >= 2 ? 1.8 : 1.0,
        });
      } else {
        pool.push({
          card: {
            id: `abil_upg_${a.id}`,
            category: 'ability',
            tag: 'ABILITY',
            title: `${a.name} +`,
            subtitle: '-18% CD · +25% DMG',
            desc: `Upgrade ${a.name}: faster cooldown and higher blast damage.`,
            rarity: 'common',
            iconKey: a.kind,
            color: DRAFT_COLORS.ability,
            payload: { abilityId: a.id, cdPct: 0.18, dmgPct: 0.25 },
          },
          weight: 1.5,
        });
      }
    }

    // 3. Keep Heal / Fortify
    pool.push({
      card: {
        id: 'boon_keep_fortify',
        category: 'keep_boon',
        tag: 'KEEP',
        title: 'Stonewarden Mend',
        subtitle: '+20 Max HP · Heal 35',
        desc: 'Fortifies Keep walls and repairs damage immediately.',
        rarity: 'common',
        iconKey: 'heart',
        color: DRAFT_COLORS.keep_boon,
        payload: { maxHp: 20, heal: 35 },
      },
      weight: 1.7,
    });

    // 4b. Piercing Bolts (+1/+2 stackable pierce upgrade in boon pool too)
    pool.push({
      card: {
        id: 'pierce_bolts_boon',
        category: 'pierce_boon',
        tag: 'PIERCE +1',
        patronName: doorPatron.shortName,
        title: 'Piercing Bolts +1',
        subtitle: 'Bolts pierce +1 extra foe',
        desc: 'Stackable: bolts pass through extra foes with a golden trail.',
        rarity: 'rare',
        iconKey: 'ballista',
        color: '#c9a648',
        payload: { addPierce: 1 },
      },
      weight: 2.2,
    });

    // 4. Overdrive Surge
    pool.push({
      card: {
        id: 'boon_overdrive',
        category: 'overdrive_boon',
        tag: 'OVERDRIVE',
        title: 'Battle Overdrive',
        subtitle: '+12% Rate · +10% DMG',
        desc: 'Permanent combat surge for all weapons.',
        rarity: 'rare',
        iconKey: 'surge',
        color: DRAFT_COLORS.overdrive_boon,
        payload: { ratePct: 0.12, dmgPct: 0.10 },
      },
      weight: 1.8,
    });

    // 5. Fangs & Reroll (Economy/Meta)
    pool.push({
      card: {
        id: 'boon_fangs_reroll',
        category: 'economy',
        tag: 'FANGS',
        title: 'Trophy Cache',
        subtitle: '+18 Fangs · +1 Reroll',
        desc: 'Claim permanent Fangs for Meta upgrades and +1 reward reroll.',
        rarity: 'common',
        iconKey: 'dice',
        color: DRAFT_COLORS.economy,
        payload: { fangs: 18, rerolls: 1 },
      },
      weight: 1.35,
    });

    // 6. Combat/Tactics Relics (skip pure coin-shop relics)
    const SKIP_RELICS = new Set(['gold_interest', 'blood_ledger']);
    for (const r of RELICS) {
      if (ownedRelics.has(r.id) || SKIP_RELICS.has(r.id)) continue;
      pool.push({
        card: {
          id: `relic_${r.id}`,
          category: 'relic',
          tag: 'BOON',
          title: r.name,
          subtitle: r.tag,
          desc: r.desc,
          synergy: (() => {
            const syn = RELIC_SYNERGIES.find(x => x.pair.includes(r.id) && x.pair.some(id => id !== r.id && ownedRelics.has(id)));
            return syn ? `★ SYNERGY — ${syn.desc}` : null;
          })(),
          rarity: EPIC_RELICS.has(r.id) ? 'epic' : 'rare',
          iconKey: r.icon,
          color: DRAFT_COLORS.relic,
          payload: { relicId: r.id },
        },
        weight: 1.75,
      });
    }

    // 7. Occasional Cursed pact from Raid 2+
    if (raid >= 2) {
      for (const cu of CURSED_CARDS) {
        if (ownedCurses.has(cu.id) || cu.id === 'curse_greeds_toll') continue;
        pool.push({
          card: {
            id: `cursed_${cu.id}`,
            category: 'cursed',
            tag: 'CURSED',
            title: cu.name,
            subtitle: `${cu.upside} · ⚠ ${cu.downside}`,
            desc: cu.desc,
            synergy: `CURSED PACT — Upside: ${cu.upside} | Downside: ${cu.downside}`,
            rarity: 'cursed',
            iconKey: cu.icon,
            color: DRAFT_COLORS.cursed,
            payload: { curseId: cu.id },
          },
          weight: 0.75,
        });
      }
    }
  }

  const picked = [];
  const usedIds = new Set();
  const catCounts = {};
  const addEntry = (entry) => {
    if (!entry || usedIds.has(entry.card.id)) return false;
    picked.push(entry);
    usedIds.add(entry.card.id);
    const cat = entry.card.category;
    catCounts[cat] = (catCounts[cat] || 0) + 1;
    return true;
  };

  // Guarantee variety: on weapon room, prioritize at least 1 new_weapon if available on Raid 1
  if (type === 'weapon' && raid === 1) {
    const newWpns = pool.filter((e) => e.card.category === 'new_weapon' && !prevIds.has(e.card.id));
    if (newWpns.length) addEntry(pickWeightedEntry(newWpns, rng));
  }
  if (type === 'boon') {
    if (forceDuo) {
      const duoEntries = pool.filter((e) => e.card.category === 'duo_boon');
      if (duoEntries.length) addEntry(pickWeightedEntry(duoEntries, rng));
    }
    // Encourage at least 1 element card in boon room so players see elements early
    const elems = pool.filter((e) => e.card.category === 'element' && !prevIds.has(e.card.id));
    if (elems.length && rng() < 0.80) addEntry(pickWeightedEntry(elems, rng));
  }

  const tiers = [
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ];
  while (picked.length < 3) {
    let added = false;
    for (const [allowPrev, allowDupCat] of tiers) {
      const avail = pool.filter((e) => {
        if (usedIds.has(e.card.id)) return false;
        if (!allowPrev && prevIds.has(e.card.id)) return false;
        if (e.card.category === 'cursed' && (catCounts.cursed || 0) >= 1) return false;
        if (!allowDupCat && (catCounts[e.card.category] || 0) >= 1) return false;
        return true;
      });
      if (avail.length) {
        addEntry(pickWeightedEntry(avail, rng));
        added = true;
        break;
      }
    }
    if (!added) break;
  }

  // Shuffle presentation order
  for (let i = picked.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [picked[i], picked[j]] = [picked[j], picked[i]];
  }

  return picked.map((e) => {
    const cardWithPatron = e.card.patronName
      ? e.card
      : { ...e.card, patronName: doorPatron?.shortName || (type === 'weapon' ? 'Vael' : 'Bram') };
    if (cardWithPatron.category === 'cursed') {
      return applyRarityToTypedCard(cardWithPatron, 'cursed', raid, ctx);
    }
    if (cardWithPatron.category === 'duo_boon') {
      const rolledDuo = rollDraftRarity(raid, rng, luckPct, cardWithPatron.rarity === 'legendary' ? 'legendary' : 'epic');
      return applyRarityToTypedCard(cardWithPatron, rolledDuo, raid, ctx);
    }
    const rolled = rollDraftRarity(raid, rng, luckPct, minRarity);
    const baseRank = { common: 0, rare: 1, epic: 2, legendary: 3 }[cardWithPatron.rarity] || 0;
    const rollRank = { common: 0, rare: 1, epic: 2, legendary: 3 }[rolled] || 0;
    const finalRarity = (cardWithPatron.category === 'relic' || cardWithPatron.category === 'weapon_merge') && baseRank >= 2 && rollRank === 0
      ? 'rare'
      : rolled;
    return applyRarityToTypedCard(cardWithPatron, finalRarity, raid, ctx);
  });
}

// ---------------------------------------------------------------------------
// SHOP & GEMS (Simulated Demo Store — NO real payments, NO external checkout)
//
// GEM ECONOMY & PRICING TABLE (rebalanced: 3–5x rarer earn, meaningful sinks):
//  EARN SOURCES:
//   - Full Boss kill:         +2 Gems  (Mini-boss: 0 Gems, coins+Fangs only)
//   - Daily First Clear:      +3 Gems  (once per UTC day)
//   - Horde Escape:           +2 Gems on win (0–1 on loss if score >= 350)
//   - Boss Rush:              +4 Gems on win (0–2 on loss)
//   - Endless Night:          0–3 Gems by score (1 per 750 pts, max 3)
//   - Daily Challenge:        +5 Gems on win (0–2 on loss)
//   - Achievements (34):      mostly Fangs + Coins; milestone tiers give 2–8 Gems (91 total)
//  GEM SINKS & PRICES:
//   - Draft Extra Reroll:     5 Gems   (when free rerolls are 0)
//   - Keep Breach Revive:     12 Gems  (instant no-ad Last Stand)
//   - Coin Packs:             40 / 95 / 200 Gems  (+250 / +700 / +1,800 run coins)
//   - Cosmetics (skins):      120 – 260 Gems      (Keep & Turret flat tint/banner)
//   - Specialised Weapons:    250 / 350 / 450 Gems (All-3 Relic Pack: 850 Gems)
//   - Demo Money Gem Packs:   +100 / +300 / +800 Gems (SIMULATED $0.00 real charge)
// ---------------------------------------------------------------------------

export const GEM_SINKS = {
  draftRerollCost: 5,
  reviveCost: 12,
};

export const SHOP_COIN_PACKS = [
  { id: 'coins_small',  name: 'Coin Pouch',     coins: 250,  gemCost: 40,  desc: '+250 run coins (applied now or at next run start).' },
  { id: 'coins_medium', name: 'War Chest',      coins: 700,  gemCost: 95,  desc: '+700 run coins for rapid weapon upgrades.' },
  { id: 'coins_large',  name: 'Royal Treasury', coins: 1800, gemCost: 200, desc: '+1,800 run coins to supercharge your arsenal.' },
];

export const SHOP_GEM_PACKS = [
  { id: 'gems_handful', name: 'Handful of Gems', gems: 100, priceLabel: '$0.99 DEMO', tag: 'STARTER',    desc: 'Simulated demo pack. Grants +100 Gems immediately.' },
  { id: 'gems_pouch',   name: 'Pouch of Gems',   gems: 300, priceLabel: '$2.99 DEMO', tag: 'POPULAR',    desc: 'Simulated demo pack. Grants +300 Gems immediately.' },
  { id: 'gems_chest',   name: 'Vault of Gems',   gems: 800, priceLabel: '$6.99 DEMO', tag: 'BEST VALUE', desc: 'Simulated demo pack. Grants +800 Gems immediately.' },
];

export const SHOP_WEAPON_BUNDLES = [
  {
    id: 'bundle_crystal_ballista',
    name: 'Crystal Ballista',
    weaponIds: ['crystal_ballista'],
    gemCost: 250,
    bundlePriceLabel: '$2.99 DEMO',
    bundleBonusGems: 60,
    tag: 'SIDEGRADE',
    desc: 'Frost-tipped crystal bolts (Pierce 3 + 25% Slow). Usable from Raid 1.',
  },
  {
    id: 'bundle_golden_cannon',
    name: 'Golden Cannon',
    weaponIds: ['golden_cannon'],
    gemCost: 350,
    bundlePriceLabel: '$3.99 DEMO',
    bundleBonusGems: 90,
    tag: 'SIDEGRADE',
    desc: 'Wider blast cannon (AOE 106) with +15% coin bounty. Unlocks after Raid 1.',
  },
  {
    id: 'bundle_obsidian_tesla',
    name: 'Obsidian Coil',
    weaponIds: ['obsidian_tesla'],
    gemCost: 450,
    bundlePriceLabel: '$4.99 DEMO',
    bundleBonusGems: 120,
    tag: 'SIDEGRADE',
    desc: 'Volcanic lightning spire (Chain 6 + Burn DoT). Unlocks after Raid 2.',
  },
  {
    id: 'bundle_arsenal_all',
    name: 'Relic Arsenal Pack',
    weaponIds: ['crystal_ballista', 'golden_cannon', 'obsidian_tesla'],
    gemCost: 850,
    bundlePriceLabel: '$9.99 DEMO',
    bundleBonusGems: 250,
    tag: 'ALL 3 + GEMS',
    desc: 'Unlocks all 3 specialised sidegrade weapons (+250 bonus Gems on demo bundle).',
  },
];

export const SHOP_COSMETICS = [
  {
    id: 'keep_ironclad',
    slot: 'keep',
    name: 'Ironclad Keep',
    gemCost: 120,
    tint: 0x9eb4c4,
    swatch: '#7e9bb0',
    banner: '#3a6b8c',
    desc: 'Cold slate-steel tint & navy banner trim for your Keep.',
  },
  {
    id: 'keep_crimson',
    slot: 'keep',
    name: 'Crimson Bastion',
    gemCost: 180,
    tint: 0xe6988a,
    swatch: '#c45a4c',
    banner: '#a83226',
    desc: 'War-banner crimson stone tint for your Keep.',
  },
  {
    id: 'keep_gilded',
    slot: 'keep',
    name: 'Gilded Keep',
    gemCost: 220,
    tint: 0xf4d884,
    swatch: '#d9ae44',
    banner: '#c48f22',
    desc: 'Royal gilded stonework tint & gold banner for your Keep.',
  },
  {
    id: 'turret_bronze',
    slot: 'turret',
    name: 'Forge Bronze',
    gemCost: 140,
    tint: 0xe8c494,
    swatch: '#c89b62',
    desc: 'Warm hammered-bronze finish across all placed turrets.',
  },
  {
    id: 'turret_jade',
    slot: 'turret',
    name: 'Jade Watch',
    gemCost: 190,
    tint: 0xa4deb8,
    swatch: '#5fa87c',
    desc: 'Muted jade patina finish across all placed turrets.',
  },
  {
    id: 'turret_obsidian',
    slot: 'turret',
    name: 'Obsidian Steel',
    gemCost: 260,
    tint: 0xbcb0dc,
    swatch: '#7a6ca4',
    desc: 'Tempered dark-slate finish across all placed turrets.',
  },
];

// ---------------------------------------------------------------------------
// ACHIEVEMENTS — 34 tiered persistent milestones (mostly Fangs & Coins, few Gems)
// ---------------------------------------------------------------------------

export const ACHIEVEMENTS = [
  // Kills tiers (4)
  { id: 'first_blood',      name: 'First Blood',      desc: 'Slay 100 goblins across all runs.',               target: 100,   metric: 'kills',          gems: 0, fangs: 15,  coins: 40 },
  { id: 'horde_slayer',     name: 'Horde Slayer',     desc: 'Slay 2,500 goblins across all runs.',             target: 2500,  metric: 'kills',          gems: 2, fangs: 40,  coins: 80 },
  { id: 'river_reaper',     name: 'River Reaper',     desc: 'Slay 15,000 goblins across all runs.',            target: 15000, metric: 'kills',          gems: 4, fangs: 80,  coins: 150 },
  { id: 'goblin_calamity',  name: 'Goblin Calamity',  desc: 'Slay 50,000 goblins across all runs.',            target: 50000, metric: 'kills',          gems: 8, fangs: 150, coins: 250 },

  // Raids reached & cleared (4)
  { id: 'raid_1_clear',     name: 'First Stand',      desc: 'Clear Raid 1 on any map.',                        target: 1,     metric: 'maxRaid',        gems: 2, fangs: 15,  coins: 40 },
  { id: 'raid_5_clear',     name: 'Hold the Line',    desc: 'Reach Raid 5 on any map.',                        target: 5,     metric: 'maxRaid',        gems: 3, fangs: 45,  coins: 100 },
  { id: 'raid_10_clear',    name: 'Mesa Veteran',     desc: 'Reach Raid 10 on any map.',                       target: 10,    metric: 'maxRaid',        gems: 6, fangs: 100, coins: 200 },
  { id: 'raids_total_50',   name: 'Seasoned Warden',  desc: 'Clear 50 total raids across all runs.',           target: 50,    metric: 'totalRaids',     gems: 5, fangs: 90,  coins: 180 },

  // Merges (3)
  { id: 'first_merge',      name: 'Forge Fusion',     desc: 'Merge two turrets into a higher tier.',           target: 1,     metric: 'merges',         gems: 0, fangs: 20,  coins: 50 },
  { id: 'forge_master',     name: 'Forge Master',     desc: 'Complete 10 turret merges.',                      target: 10,    metric: 'merges',         gems: 3, fangs: 50,  coins: 100 },
  { id: 'tier3_architect',  name: 'Master Architect', desc: 'Complete 25 turret merges.',                      target: 25,    metric: 'merges',         gems: 5, fangs: 90,  coins: 180 },

  // Upgrades bought (3)
  { id: 'apprentice_smith', name: 'Apprentice Smith', desc: 'Buy 10 weapon upgrades with coins.',              target: 10,    metric: 'upgrades',       gems: 0, fangs: 20,  coins: 50 },
  { id: 'master_smith',     name: 'Master Smith',     desc: 'Buy 25 weapon upgrades with coins.',              target: 25,    metric: 'upgrades',       gems: 2, fangs: 40,  coins: 90 },
  { id: 'grand_blacksmith', name: 'Grand Blacksmith', desc: 'Buy 100 weapon upgrades with coins.',             target: 100,   metric: 'upgrades',       gems: 5, fangs: 100, coins: 200 },

  // Bosses (2)
  { id: 'boss_bane',        name: 'Boss Bane',        desc: 'Defeat 3 bosses or mini-bosses.',                 target: 3,     metric: 'bossesKilled',   gems: 3, fangs: 45,  coins: 100 },
  { id: 'giant_slayer',     name: 'Giant Slayer',     desc: 'Defeat 15 bosses or mini-bosses.',                target: 15,    metric: 'bossesKilled',   gems: 6, fangs: 110, coins: 220 },

  // Maps played & cleared (3)
  { id: 'realm_walker',     name: 'Realm Walker',     desc: 'Play on 3 different maps.',                       target: 3,     metric: 'mapsPlayed',     gems: 2, fangs: 30,  coins: 60 },
  { id: 'world_explorer',   name: 'World Explorer',   desc: 'Play on 8 different maps.',                       target: 8,     metric: 'mapsPlayed',     gems: 4, fangs: 70,  coins: 140 },
  { id: 'map_conqueror',    name: 'Map Conqueror',    desc: 'Reach Raid 5+ on 3 different maps.',              target: 3,     metric: 'mapsCleared',    gems: 5, fangs: 80,  coins: 160 },

  // Fun Modes (5)
  { id: 'escape_artist',    name: 'Escape Artist',    desc: 'Reach the Keep in Horde Escape.',                 target: 1,     metric: 'escapeWins',     gems: 3, fangs: 30,  coins: 75 },
  { id: 'escape_runner',    name: 'Dodge Master',     desc: 'Score 500+ in a Horde Escape run.',               target: 500,   metric: 'escapeBest',     gems: 2, fangs: 35,  coins: 80 },
  { id: 'boss_rush_victor', name: 'Rush Conqueror',   desc: 'Clear all 5 rounds in Boss Rush.',                target: 1,     metric: 'bossRushWins',   gems: 4, fangs: 60,  coins: 120 },
  { id: 'endless_survivor', name: 'Night Watcher',    desc: 'Reach Raid 5 in Endless Night.',                  target: 5,     metric: 'endlessBestWave',gems: 4, fangs: 60,  coins: 120 },
  { id: 'daily_champion',   name: 'Daily Champion',   desc: 'Clear a Daily Challenge run.',                    target: 1,     metric: 'dailyWins',      gems: 3, fangs: 50,  coins: 100 },

  // Special-Enemy Counters (3)
  { id: 'sky_warden',       name: 'Sky Warden',       desc: 'Slay 50 Winged/Flying goblins.',                  target: 50,    metric: 'flyingKills',    gems: 2, fangs: 35,  coins: 80 },
  { id: 'earth_shaker',     name: 'Earth Shaker',     desc: 'Slay 50 Burrower goblins.',                       target: 50,    metric: 'burrowerKills',  gems: 2, fangs: 35,  coins: 80 },
  { id: 'spirit_breaker',   name: 'Spirit Breaker',   desc: 'Slay 50 Ghost/Sneak goblins.',                    target: 50,    metric: 'ghostKills',     gems: 2, fangs: 35,  coins: 80 },

  // Streaks (2)
  { id: 'streak_100',       name: 'Unbroken Tide',    desc: 'Reach a 100× killstreak in a raid.',              target: 100,   metric: 'bestStreak',     gems: 0, fangs: 25,  coins: 60 },
  { id: 'streak_500',       name: 'Relentless Storm', desc: 'Reach a 500× killstreak in a raid.',              target: 500,   metric: 'bestStreak',     gems: 4, fangs: 75,  coins: 150 },

  // Tactical Feats (2)
  { id: 'flawless_wall',    name: 'Flawless Wall',    desc: 'Clear a raid with zero Keep leaks.',              target: 1,     metric: 'noLeakRaids',    gems: 2, fangs: 30,  coins: 75 },
  { id: 'close_call',       name: 'Edge of Ruin',     desc: 'Clear a raid with 15 or less Keep HP remaining.', target: 1,     metric: 'closeCallWins',  gems: 3, fangs: 45,  coins: 100 },

  // Economy & Draft Rarity (3)
  { id: 'gold_baron',       name: 'Gold Baron',       desc: 'Earn 5,000 total run coins across all runs.',     target: 5000,  metric: 'coinsEarned',    gems: 0, fangs: 30,  coins: 80 },
  { id: 'treasury_lord',    name: 'Treasury Lord',    desc: 'Earn 25,000 total run coins across all runs.',    target: 25000, metric: 'coinsEarned',    gems: 4, fangs: 80,  coins: 180 },
  { id: 'epic_drafter',     name: 'Relic Seeker',     desc: 'Pick 5 Epic or Legendary draft cards.',           target: 5,     metric: 'rareDraftPicks', gems: 3, fangs: 50,  coins: 100 },
];

export function achievementValue(ach, save = {}) {
  const stats = save?.stats || {};
  const aStats = save?.achStats || {};
  const fm = save?.funModes || {};
  switch (ach?.metric) {
    case 'kills': return Math.max(0, Math.floor(Number(stats.kills) || 0));
    case 'maxRaid': {
      const fromBest = maxBestRaid(save);
      const fromAch = Math.max(0, Math.floor(Number(aStats.maxRaid) || 0));
      return Math.max(fromBest, fromAch);
    }
    case 'totalRaids': return Math.max(0, Math.floor(Number(stats.waves) || 0));
    case 'merges': return Math.max(0, Math.floor(Number(aStats.merges) || 0));
    case 'upgrades': return Math.max(0, Math.floor(Number(aStats.upgrades) || 0));
    case 'bossesKilled': return Math.max(0, Math.floor(Number(aStats.bossesKilled) || 0));
    case 'mapsPlayed': return Array.isArray(aStats.mapsPlayed) ? aStats.mapsPlayed.length : 0;
    case 'mapsCleared': {
      const bw = save?.bestWave && typeof save.bestWave === 'object' ? save.bestWave : {};
      return Object.values(bw).filter((v) => (Number(v) || 0) >= 5).length;
    }
    case 'escapeWins': return Math.max(0, Math.floor(Number(aStats.escapeWins) || Number(fm.escape?.wins) || 0));
    case 'escapeBest': return Math.max(0, Math.floor(Number(aStats.escapeBestScore) || Number(fm.escape?.bestScore) || 0));
    case 'bossRushWins': return Math.max(0, Math.floor(Number(fm.boss_rush?.wins) || 0));
    case 'endlessBestWave': return Math.max(0, Math.floor(Number(fm.endless_night?.bestWave) || 0));
    case 'dailyWins': return Math.max(0, Math.floor(Number(fm.daily_challenge?.wins) || 0));
    case 'flyingKills': return Math.max(0, Math.floor(Number(aStats.flyingKills) || 0));
    case 'burrowerKills': return Math.max(0, Math.floor(Number(aStats.burrowerKills) || 0));
    case 'ghostKills': return Math.max(0, Math.floor(Number(aStats.ghostKills) || 0));
    case 'bestStreak': return Math.max(0, Math.floor(Number(aStats.bestStreak) || 0));
    case 'noLeakRaids': return Math.max(0, Math.floor(Number(aStats.noLeakRaids) || 0));
    case 'closeCallWins': return Math.max(0, Math.floor(Number(aStats.closeCallWins) || 0));
    case 'coinsEarned': return Math.max(0, Math.floor(Number(aStats.coinsEarned) || 0));
    case 'rareDraftPicks': return Math.max(0, Math.floor(Number(aStats.rareDraftPicks) || 0));
    default: return 0;
  }
}

export function achievementStatus(ach, save = {}) {
  const current = achievementValue(ach, save);
  const target = Math.max(1, Number(ach?.target) || 1);
  const rec = save?.achievements?.[ach.id] || null;
  const completed = current >= target || !!rec?.unlockedAt;
  const claimed = !!rec?.claimed;
  const pct = Math.min(100, Math.round((Math.min(current, target) / target) * 100));
  return { current, target, completed, claimed, claimable: completed && !claimed, pct };
}

// ---------------------------------------------------------------------------
// FUN MODES — Horde Escape, Boss Rush, Endless Night, Daily Challenge
// ---------------------------------------------------------------------------

export const FUN_MODES = [
  {
    id: 'escape',
    name: 'Horde Escape',
    tag: 'ARCADE',
    accent: '#59a66b',
    rewardText: 'Up to 2 Gems + Fangs',
    desc: 'Take control of one goblin inside the horde river. Dodge turret barrages and sprint to the Keep.',
  },
  {
    id: 'boss_rush',
    name: 'Boss Rush',
    tag: 'TIMED · 5 ROUNDS',
    accent: '#c95c32',
    rewardText: 'Up to 4 Gems + 100c',
    desc: 'Unnamed big goblins march back-to-back inside escort swarms. Full starter arsenal — beat the clock for high score.',
  },
  {
    id: 'endless_night',
    name: 'Endless Night',
    tag: 'SURVIVAL · NO DRAFT',
    accent: '#7d68b8',
    rewardText: 'Up to 3 Gems + Fangs',
    desc: 'Pure escalating raids with no drafts and a pre-unlocked kit. Hold the Keep as long as you can.',
  },
  {
    id: 'daily_challenge',
    name: 'Daily Challenge',
    tag: 'DAILY SEED · 5 RAIDS',
    accent: '#d4a642',
    rewardText: '5 Gems + 120c daily',
    desc: 'Every day rolls a shared map and two special modifiers. Clear 5 raids for today’s bounty.',
  },
  {
    id: 'twin_siege',
    name: 'Twin Siege',
    tag: '2 KEEPS · 5 RAIDS',
    accent: '#4d92b8',
    rewardText: 'Up to 4 Gems + 100c',
    desc: 'Defend BOTH West & East Keeps simultaneously with a starter arsenal. Lose if either Keep falls!',
  },
];

export const DAILY_MODIFIERS = [
  { id: 'swift_horde',   name: 'Swift Tide',    desc: 'Enemies move +22% faster.',              enemySpeedMul: 1.22 },
  { id: 'iron_hides',    name: 'Iron Hides',    desc: 'Enemies gain +2 armor; +25% coins.',     armorAdd: 2, coinMul: 1.25 },
  { id: 'turbo_turrets', name: 'Overclocked',   desc: 'Turrets fire +25% faster; foes +20% HP.', rateMul: 1.25, enemyHpMul: 1.20 },
  { id: 'golden_flood',  name: 'Golden Flood',  desc: '+35% coin income; +15% horde size.',     coinMul: 1.35, countMul: 1.15 },
  { id: 'air_raid',      name: 'Sky Swarm',     desc: 'Winged Goblins join from Raid 2+.',      earlyFlying: true },
  { id: 'tight_spots',   name: 'Tight Fort',    desc: '-1 max turret spot; +25% turret DMG.',   spotDelta: -1, dmgMul: 1.25 },
];

export function getDailyChallenge(dateStr = null) {
  const d = dateStr || new Date().toISOString().slice(0, 10);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < d.length; i++) {
    h ^= d.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const map = MAPS[h % MAPS.length] || MAPS[0];
  const m1 = DAILY_MODIFIERS[(h >>> 4) % DAILY_MODIFIERS.length];
  let idx2 = (h >>> 9) % DAILY_MODIFIERS.length;
  if (DAILY_MODIFIERS[idx2].id === m1.id) idx2 = (idx2 + 1) % DAILY_MODIFIERS.length;
  const m2 = DAILY_MODIFIERS[idx2];
  return {
    dateStr: d,
    seed: h,
    mapId: map.id,
    mapName: map.name,
    modifiers: [m1, m2],
  };
}
