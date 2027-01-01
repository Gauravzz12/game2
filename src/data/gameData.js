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

export const CHANNEL_BASE_W = 122;

export function channelHalfWidthAt(routeIdx, t, baseW = CHANNEL_BASE_W, widenZones = null, x = 0, y = 0, isCarve = false) {
  let factor = isCarve
    ? Math.max(
      0.90,
      Math.min(1.15, 1 + 0.08 * Math.sin(t * Math.PI * 1.4 + routeIdx * 1.7 + 0.4)),
    )
    : Math.max(
      0.88,
      Math.min(
        1.18,
        1 + 0.12 * Math.sin(t * Math.PI * 2.2 + routeIdx * 1.9 + 0.5)
          + 0.05 * Math.cos(t * Math.PI * 3.8 + routeIdx * 1.1),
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
  // Clean amoeba mesas + tiny color-patch horde (user refs): one flat top tone,
  // darker rim band, navy channel, horde color contrasts the mesas.
  graveyard: {
    wall: '#7fbc52', wallAlt: '#e9e2c4', topInner: '#8ecb57', cliff: '#4e7030', wallDark: '#3c5a24',
    path: '#0a1e2e', pathEdge: '#06141f', pathLight: '#0a1e2e', accent: '#f2ebd6', decor: '#5d7d44',
    horde: '#f5f1e2',
  },
  desert: {
    wall: '#e88a35', wallAlt: '#f9d976', topInner: '#f7ad3d', cliff: '#b44a1e', wallDark: '#8a3512',
    path: '#101a33', pathEdge: '#0b1020', pathLight: '#101a33', accent: '#45b8ac', decor: '#c98e24',
    horde: '#f7f2df',
  },
  undersea: {
    wall: '#2aa893', wallAlt: '#8fe3d2', topInner: '#3fc4ac', cliff: '#14524a', wallDark: '#0e3d37',
    path: '#0a1a2e', pathEdge: '#050e1a', pathLight: '#0a1a2e', accent: '#e87872', decor: '#3a9c8b',
    horde: '#ffd9ec',
  },
  volcano: {
    wall: '#f0b41c', wallAlt: '#f5c542', topInner: '#ffc92e', cliff: '#8a5f10', wallDark: '#6b480a',
    path: '#141433', pathEdge: '#0b0b20', pathLight: '#141433', accent: '#f2cc4b', decor: '#a65324',
    horde: '#ec1c9c',
  },
  tundra: {
    wall: '#c4dcea', wallAlt: '#eef6f8', topInner: '#e2f0f6', cliff: '#6d8fa3', wallDark: '#527386',
    path: '#16283a', pathEdge: '#0c1824', pathLight: '#16283a', accent: '#3e7a56', decor: '#b5ccd6',
    horde: '#e5486c',
  },
  jungle: {
    wall: '#ef4f9d', wallAlt: '#f27bb4', topInner: '#ff67ae', cliff: '#8e2560', wallDark: '#6e1a49',
    path: '#1c0f2e', pathEdge: '#12081f', pathLight: '#1c0f2e', accent: '#e8668b', decor: '#4d8c32',
    horde: '#4fe03a',
  },
};

// ---------------------------------------------------------------------------
// BIOME_ENV_CONFIG & MAP_ENV_OVERRIDES — data-driven mesa environment config
// (strata, surface texture, small mesa-top props, gate portals, keep apron,
//  and pooled ambient particles / flicker / shimmer / banners).
// ---------------------------------------------------------------------------

export const BIOME_ENV_CONFIG = {
  graveyard: {
    strata: { b1: 0.10, b2: -0.02, b3: -0.22, foot: -0.38, rimHighlight: '#bce484', rimAlpha: 0.50, shadowAlpha: 0.30 },
    surface: { pattern: 'grass_slabs', density: 1.0, toneA: '#6fa646', toneB: '#a4d972', slab: '#9ea294', alpha: 0.28 },
    props: [
      { type: 'dead_tree',   count: 4, minGap: 220, scale: 0.60, clearance: 52 },
      { type: 'gravestone',  count: 7, minGap: 140, scale: 0.58, clearance: 44 },
      { type: 'ruin_pillar', count: 3, minGap: 230, scale: 0.64, clearance: 50 },
      { type: 'lantern',     count: 4, minGap: 230, scale: 0.72, clearance: 48 },
      { type: 'banner',      count: 2, minGap: 300, scale: 0.72, clearance: 52 },
      { type: 'rock',        count: 6, minGap: 145, scale: 0.62, clearance: 40 },
      { type: 'bones',       count: 4, minGap: 170, scale: 0.65, clearance: 42 },
    ],
    gate: { style: 'crypt', stone: '#767a70', stoneHi: '#9ca094', trim: '#54584e', glow: '#d8e4b8', dust: '#a8b098' },
    keepDecor: { apron: '#7f8476', apronRim: '#54594e', fence: '#524436', brazier: '#484a48', flame: '#f0a842', banner: '#a83c2c', bannerTrim: '#e2bc5a' },
    ambient: { kind: 'fireflies_mist', color: '#e6f0a8', colorAlt: '#d4e2d8', count: 18, shimmer: '#7ea8b4', torchGlow: '#f2b856', flag: '#a83c2c', flagTrim: '#e2bc5a' },
  },
  desert: {
    strata: { b1: 0.08, b2: -0.04, b3: -0.22, foot: -0.38, rimHighlight: '#ffd478', rimAlpha: 0.54, shadowAlpha: 0.34 },
    surface: { pattern: 'sand_ripples', density: 1.0, toneA: '#d47c28', toneB: '#ffd068', slab: '#d6a45c', alpha: 0.28 },
    props: [
      { type: 'cactus',      count: 10, minGap: 135, scale: 0.72, clearance: 44 },
      { type: 'rock',        count: 7,  minGap: 145, scale: 0.64, clearance: 40 },
      { type: 'ruin_pillar', count: 4,  minGap: 210, scale: 0.66, clearance: 50 },
      { type: 'torch',       count: 4,  minGap: 240, scale: 0.72, clearance: 48 },
      { type: 'banner',      count: 2,  minGap: 300, scale: 0.72, clearance: 52 },
      { type: 'bones',       count: 5,  minGap: 165, scale: 0.64, clearance: 42 },
    ],
    gate: { style: 'sandstone', stone: '#b0844a', stoneHi: '#d4a86a', trim: '#7a562a', glow: '#f4c86a', dust: '#d8aa64' },
    keepDecor: { apron: '#b8945c', apronRim: '#7e6036', fence: '#6e4e2a', brazier: '#5a4430', flame: '#f2a43c', banner: '#c45828', bannerTrim: '#f2d478' },
    ambient: { kind: 'sand', color: '#f4d284', colorAlt: '#e0a04c', count: 22, shimmer: '#7ea4c0', torchGlow: '#f4ae48', flag: '#c45828', flagTrim: '#f2d478' },
  },
  undersea: {
    strata: { b1: 0.12, b2: -0.02, b3: -0.22, foot: -0.38, rimHighlight: '#8be6d4', rimAlpha: 0.48, shadowAlpha: 0.34 },
    surface: { pattern: 'coral_sand', density: 1.0, toneA: '#1f8a78', toneB: '#6ce0c8', slab: '#48988c', alpha: 0.28 },
    props: [
      { type: 'coral',       count: 8, minGap: 150, scale: 0.66, clearance: 44 },
      { type: 'shell',       count: 5, minGap: 165, scale: 0.56, clearance: 42 },
      { type: 'ruin_pillar', count: 3, minGap: 230, scale: 0.64, clearance: 50 },
      { type: 'lantern',     count: 4, minGap: 230, scale: 0.72, clearance: 48 },
      { type: 'crystal',     count: 4, minGap: 190, scale: 0.56, clearance: 44 },
      { type: 'rock',        count: 6, minGap: 145, scale: 0.60, clearance: 40 },
    ],
    gate: { style: 'reef', stone: '#3b646a', stoneHi: '#5a8a90', trim: '#224248', glow: '#84e0d8', dust: '#74c2bc' },
    keepDecor: { apron: '#4c7678', apronRim: '#284a4e', fence: '#524030', brazier: '#3c5458', flame: '#7ee6dc', banner: '#d86c64', bannerTrim: '#f0e2be' },
    ambient: { kind: 'bubbles', color: '#a8ece6', colorAlt: '#e4faf8', count: 20, shimmer: '#72d2cc', torchGlow: '#7ae0d6', flag: '#d86c64', flagTrim: '#f0e2be' },
  },
  volcano: {
    strata: { b1: 0.10, b2: -0.04, b3: -0.24, foot: -0.40, rimHighlight: '#ffe278', rimAlpha: 0.52, shadowAlpha: 0.36 },
    surface: { pattern: 'ash_cracks', density: 1.0, toneA: '#b87616', toneB: '#4a3624', slab: '#6e5226', alpha: 0.28 },
    props: [
      { type: 'obsidian',    count: 6, minGap: 175, scale: 0.62, clearance: 46 },
      { type: 'torch',       count: 5, minGap: 210, scale: 0.74, clearance: 48 },
      { type: 'ruin_pillar', count: 3, minGap: 230, scale: 0.64, clearance: 50 },
      { type: 'rock',        count: 6, minGap: 145, scale: 0.64, clearance: 40 },
      { type: 'crystal',     count: 4, minGap: 195, scale: 0.56, clearance: 44 },
      { type: 'bones',       count: 4, minGap: 175, scale: 0.62, clearance: 42 },
      { type: 'banner',      count: 2, minGap: 290, scale: 0.72, clearance: 52 },
    ],
    gate: { style: 'basalt', stone: '#3c3234', stoneHi: '#5a4c4e', trim: '#221a1c', glow: '#f4a23c', dust: '#a87848' },
    keepDecor: { apron: '#58483c', apronRim: '#342822', fence: '#3c302c', brazier: '#2c2424', flame: '#f29a34', banner: '#b83c24', bannerTrim: '#f2cc4b' },
    ambient: { kind: 'embers', color: '#f49a38', colorAlt: '#f8d676', count: 24, shimmer: '#c27a46', torchGlow: '#f4a03c', flag: '#b83c24', flagTrim: '#f2cc4b' },
  },
  tundra: {
    strata: { b1: 0.10, b2: -0.02, b3: -0.20, foot: -0.36, rimHighlight: '#f6fcff', rimAlpha: 0.62, shadowAlpha: 0.30 },
    surface: { pattern: 'snow_drifts', density: 1.0, toneA: '#9ebccb', toneB: '#f4fafc', slab: '#8ea8b8', alpha: 0.32 },
    props: [
      { type: 'snow_pine',   count: 7, minGap: 165, scale: 0.64, clearance: 46 },
      { type: 'crystal',     count: 6, minGap: 160, scale: 0.58, clearance: 42 },
      { type: 'ruin_pillar', count: 3, minGap: 230, scale: 0.64, clearance: 50 },
      { type: 'torch',       count: 4, minGap: 230, scale: 0.72, clearance: 48 },
      { type: 'rock',        count: 6, minGap: 145, scale: 0.60, clearance: 40 },
      { type: 'banner',      count: 2, minGap: 290, scale: 0.72, clearance: 52 },
    ],
    gate: { style: 'glacier', stone: '#647e8e', stoneHi: '#96b4c6', trim: '#3e5462', glow: '#b4e8f4', dust: '#d4ebf4' },
    keepDecor: { apron: '#849ca8', apronRim: '#4f6878', fence: '#564638', brazier: '#42525c', flame: '#f0b652', banner: '#3e6f56', bannerTrim: '#e6f2f6' },
    ambient: { kind: 'snow', color: '#eef7fa', colorAlt: '#c4e0ec', count: 26, shimmer: '#9cc4d8', torchGlow: '#f2ba5a', flag: '#3e6f56', flagTrim: '#e6f2f6' },
  },
  jungle: {
    strata: { b1: 0.08, b2: -0.04, b3: -0.22, foot: -0.38, rimHighlight: '#ff9ece', rimAlpha: 0.48, shadowAlpha: 0.34 },
    surface: { pattern: 'moss_slabs', density: 1.0, toneA: '#c63b7e', toneB: '#ff8cc2', slab: '#b65484', alpha: 0.26 },
    props: [
      { type: 'palm',        count: 6, minGap: 185, scale: 0.64, clearance: 48 },
      { type: 'ruin_pillar', count: 4, minGap: 210, scale: 0.66, clearance: 50 },
      { type: 'hibiscus',    count: 6, minGap: 150, scale: 0.62, clearance: 42 },
      { type: 'torch',       count: 4, minGap: 230, scale: 0.72, clearance: 48 },
      { type: 'crystal',     count: 3, minGap: 210, scale: 0.54, clearance: 44 },
      { type: 'rock',        count: 5, minGap: 150, scale: 0.60, clearance: 40 },
      { type: 'banner',      count: 2, minGap: 290, scale: 0.72, clearance: 52 },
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
      { type: 'ruin_pillar', count: 5, minGap: 185, scale: 0.66, clearance: 48 },
      { type: 'gravestone',  count: 6, minGap: 145, scale: 0.58, clearance: 44 },
      { type: 'lantern',     count: 5, minGap: 210, scale: 0.72, clearance: 48 },
      { type: 'bones',       count: 6, minGap: 150, scale: 0.66, clearance: 42 },
      { type: 'dead_tree',   count: 2, minGap: 260, scale: 0.56, clearance: 52 },
      { type: 'rock',        count: 5, minGap: 150, scale: 0.62, clearance: 40 },
    ],
    gate: { style: 'crypt', stone: '#627274', stoneHi: '#869a9c', trim: '#3e4c4e', glow: '#9ad8e4', dust: '#8ca8ae' },
    keepDecor: { apron: '#6c7c7e', apronRim: '#425052', fence: '#444a4c', brazier: '#3a4648', flame: '#92dce6', banner: '#366884', bannerTrim: '#d8e6e8' },
    ambient: { kind: 'wisps_mist', color: '#b4e4ec', colorAlt: '#d4ecea', count: 20, shimmer: '#7cc4d4', torchGlow: '#92dce6', flag: '#366884', flagTrim: '#d8e6e8' },
  },
  'sunken-galleon': {
    props: [
      { type: 'hull_rib',    count: 5, minGap: 195, scale: 0.64, clearance: 48 },
      { type: 'coral',       count: 7, minGap: 150, scale: 0.64, clearance: 44 },
      { type: 'lantern',     count: 5, minGap: 215, scale: 0.74, clearance: 48 },
      { type: 'banner',      count: 3, minGap: 240, scale: 0.72, clearance: 52 },
      { type: 'shell',       count: 4, minGap: 170, scale: 0.56, clearance: 42 },
      { type: 'rock',        count: 5, minGap: 150, scale: 0.60, clearance: 40 },
    ],
    gate: { style: 'reef', stone: '#5e4c3a', stoneHi: '#846c52', trim: '#382c20', glow: '#f0bc68', dust: '#88b4b0' },
    keepDecor: { apron: '#6c5a46', apronRim: '#443628', fence: '#5c422c', brazier: '#4e3c2c', flame: '#f0b652', banner: '#b84232', bannerTrim: '#f0d898' },
    ambient: { kind: 'bubbles', color: '#b6ece8', colorAlt: '#f4d498', count: 20, shimmer: '#7ec8c6', torchGlow: '#f0bc68', flag: '#b84232', flagTrim: '#f0d898' },
  },
  'hollow-bell': {
    props: [
      { type: 'ruin_pillar', count: 5, minGap: 185, scale: 0.66, clearance: 48 },
      { type: 'gravestone',  count: 6, minGap: 145, scale: 0.60, clearance: 44 },
      { type: 'lantern',     count: 5, minGap: 210, scale: 0.72, clearance: 48 },
      { type: 'banner',      count: 3, minGap: 245, scale: 0.72, clearance: 52 },
      { type: 'dead_tree',   count: 3, minGap: 240, scale: 0.58, clearance: 52 },
      { type: 'rock',        count: 5, minGap: 150, scale: 0.60, clearance: 40 },
    ],
    gate: { style: 'crypt', stone: '#76707c', stoneHi: '#9c96a4', trim: '#4e4854', glow: '#d2b4f4', dust: '#a89cb4' },
    keepDecor: { apron: '#7c7884', apronRim: '#4e4a56', fence: '#4a424e', brazier: '#443e4a', flame: '#d8b4f4', banner: '#6c42a8', bannerTrim: '#f0d278' },
    ambient: { kind: 'wisps_mist', color: '#dac2f8', colorAlt: '#f2e4b0', count: 20, shimmer: '#9a84bc', torchGlow: '#d8b4f4', flag: '#6c42a8', flagTrim: '#f0d278' },
  },
  'sunken-king': {
    props: [
      { type: 'obsidian',    count: 8, minGap: 160, scale: 0.66, clearance: 46 },
      { type: 'ruin_pillar', count: 4, minGap: 210, scale: 0.66, clearance: 50 },
      { type: 'torch',       count: 6, minGap: 195, scale: 0.76, clearance: 48 },
      { type: 'banner',      count: 4, minGap: 230, scale: 0.74, clearance: 52 },
      { type: 'bones',       count: 5, minGap: 165, scale: 0.66, clearance: 42 },
      { type: 'crystal',     count: 5, minGap: 180, scale: 0.58, clearance: 44 },
    ],
    gate: { style: 'basalt', stone: '#32282a', stoneHi: '#524244', trim: '#1a1214', glow: '#f26a3c', dust: '#985c48' },
    keepDecor: { apron: '#4e3c36', apronRim: '#2a1e1a', fence: '#342624', brazier: '#261c1c', flame: '#f26e38', banner: '#9c2620', bannerTrim: '#f2cc4b' },
    ambient: { kind: 'embers', color: '#f26a38', colorAlt: '#f6c858', count: 26, shimmer: '#c46444', torchGlow: '#f2783c', flag: '#9c2620', flagTrim: '#f2cc4b' },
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
};

export function goblinStyleFor(map) {
  const m = typeof map === 'string' ? MAPS.find((x) => x.id === map) : map;
  return MAP_GOBLINS[m?.id] || MAP_GOBLINS['boot-hill'];
}

// ---------------------------------------------------------------------------
// MAP_BOSSES — named mini-boss (raid 3+, recurring stronger) and boss
// (every 5 raids) per map. Both ALWAYS arrive embedded in an escort swarm.
// ability: summon (calls escort goblins to its gate), charge (speed burst),
// shield (periodic damage shield), regen (heals over time).
// tint = big distinctive patch color; leak: mini 10, boss 25 (integer).
// ---------------------------------------------------------------------------

export const MAP_BOSSES = {
  'boot-hill':         { mini: { name: 'Old Gravedigger', ability: 'summon', tint: 0x8a9a5b }, boss: { name: 'The Goblin King', ability: 'summon', tint: 0xf2b81e } },
  'abyssal-reef':      { mini: { name: 'Reef Warden', ability: 'shield', tint: 0x1b8fa8 }, boss: { name: 'The Leviathan', ability: 'charge', tint: 0x2e6f8e } },
  'ember-caldera':     { mini: { name: 'Cinder Brute', ability: 'charge', tint: 0xd94f1e }, boss: { name: 'Molten Titan', ability: 'regen', tint: 0xff5a3c } },
  'flooded-crypts':    { mini: { name: 'Drowned Cantor', ability: 'regen', tint: 0x5b8a72 }, boss: { name: 'The Sunken King', ability: 'summon', tint: 0x3a7ca5 } },
  'sunken-galleon':    { mini: { name: 'Bosun Rotbeard', ability: 'summon', tint: 0xc94f38 }, boss: { name: 'Admiral Dreadtide', ability: 'charge', tint: 0x8e2f22 } },
  'frostbite-glacier': { mini: { name: 'Rimefang', ability: 'charge', tint: 0x9fd4e8 }, boss: { name: 'The Frost Lord', ability: 'shield', tint: 0xd6f0ff } },
  'overgrown-ziggurat':{ mini: { name: 'Vine Priest', ability: 'regen', tint: 0x2e7d32 }, boss: { name: 'The Jade Idol', ability: 'shield', tint: 0x1fae6b } },
  'scorched-dunes':    { mini: { name: 'Dune Raider Chief', ability: 'charge', tint: 0xd97b29 }, boss: { name: 'The Dune Pharaoh', ability: 'summon', tint: 0xe8b13c } },
  'hollow-bell':       { mini: { name: 'Bell Ringer', ability: 'shield', tint: 0x6d3bbf }, boss: { name: 'The Hollow Saint', ability: 'regen', tint: 0x9a6bff } },
  'sunken-king':       { mini: { name: 'Obsidian Herald', ability: 'summon', tint: 0x4a2020 }, boss: { name: 'The Obsidian King', ability: 'shield', tint: 0x1a0d0d } },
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
  { // 0 Boot Hill — Twin-Gate Braid: twin top gates -> upper flood basin -> dramatic mid island split -> Bell basin -> lower crypt split -> last-stand funnel
    identity: 'Twin-Gate Braid', channelW: 122, keep: [540, 1810],
    spawns: ['gateA', 'gateB'],
    edges: [
      ['gateA', 'gateA', 'merge', [[165, -80], [165, 190], [320, 290], [540, 325]]],
      ['gateB', 'gateB', 'merge', [[915, -80], [915, 190], [760, 290], [540, 325]]],
      ['merge-fork', 'merge', 'fork', [[540, 325], [495, 455], [540, 580]]],
      ['fork-left', 'fork', 'mid', [[540, 580], [270, 650], [155, 810], [210, 995], [380, 1065], [540, 1080]]],
      ['fork-right', 'fork', 'mid', [[540, 580], [810, 650], [925, 810], [870, 995], [700, 1065], [540, 1080]]],
      ['mid-fork2', 'mid', 'fork2', [[540, 1080], [585, 1185], [540, 1285]]],
      ['fork2-left', 'fork2', 'low', [[540, 1285], [275, 1345], [220, 1485], [360, 1605], [540, 1635]]],
      ['fork2-right', 'fork2', 'low', [[540, 1285], [805, 1345], [860, 1485], [720, 1605], [540, 1635]]],
      ['low-keep', 'low', 'keep', [[540, 1635], [540, 1730], [540, 1810]]],
    ],
    widen: [[540, 325, 165, 1.22], [540, 1080, 175, 1.22], [540, 1635, 155, 1.18]],
    carve: [[[-40, 480], [115, 515]], [[1120, 1180], [965, 1215]]],
  },
  { // 1 Abyssal Reef — Tidal Maelstrom: 2 top gates + east ambush gate -> braided reef ring around central Keep -> south flood basin -> straight last-stand funnel up
    identity: 'Tidal Maelstrom', channelW: 126, keep: [540, 960],
    spawns: ['gateA', 'gateB', 'gateC'],
    edges: [
      ['gateA', 'gateA', 'nw', [[155, -80], [170, 210], [260, 410]]],
      ['gateB', 'gateB', 'n', [[540, -80], [540, 175], [540, 300]]],
      ['n-nw', 'n', 'nw', [[540, 300], [390, 330], [260, 410]]],
      ['n-ne', 'n', 'ne', [[540, 300], [690, 330], [820, 410]]],
      ['gateC', 'gateC', 'ne', [[1160, 390], [985, 395], [820, 410]], 0.85],
      ['nw-w', 'nw', 'w', [[260, 410], [165, 650], [185, 920]]],
      ['ne-e', 'ne', 'e', [[820, 410], [915, 650], [895, 920]]],
      ['w-sw', 'w', 'sw', [[185, 920], [190, 1200], [310, 1420]]],
      ['e-se', 'e', 'se', [[895, 920], [890, 1200], [770, 1420]]],
      ['sw-s', 'sw', 's', [[310, 1420], [415, 1555], [540, 1605]]],
      ['se-s', 'se', 's', [[770, 1420], [665, 1555], [540, 1605]]],
      ['s-keep', 's', 'keep', [[540, 1605], [540, 1360], [540, 1130], [540, 960]]],
    ],
    widen: [[540, 300, 150, 1.18], [185, 920, 165, 1.20], [895, 920, 165, 1.20], [540, 1605, 185, 1.24]],
    carve: [[[-40, 1460], [115, 1490]], [[1120, 1460], [965, 1490]]],
  },
  { // 2 Ember Caldera — Magma Delta: top caldera mouth + west fissure ambush -> 3-way braided delta -> twin staggered magma basins -> obsidian last-stand island -> funnel
    identity: 'Magma Delta', channelW: 128, keep: [540, 1810],
    spawns: ['gateA', 'gateW'],
    edges: [
      ['gateA', 'gateA', 'delta', [[540, -80], [540, 145], [540, 275]]],
      ['delta-left', 'delta', 'left', [[540, 275], [305, 390], [165, 620]]],
      ['delta-mid', 'delta', 'mid', [[540, 275], [520, 480], [540, 665]]],
      ['delta-right', 'delta', 'right', [[540, 275], [775, 390], [915, 620]]],
      ['gateW', 'gateW', 'left', [[-80, 620], [50, 620], [165, 620]], 0.72],
      ['left-wl', 'left', 'wl', [[165, 620], [210, 825], [350, 955]]],
      ['mid-wl', 'mid', 'wl', [[540, 665], [450, 830], [350, 955]]],
      ['mid-er', 'mid', 'er', [[540, 665], [645, 845], [740, 1005]]],
      ['right-er', 'right', 'er', [[915, 620], [870, 840], [740, 1005]]],
      ['wl-choke', 'wl', 'choke', [[350, 955], [430, 1110], [540, 1220]]],
      ['er-choke', 'er', 'choke', [[740, 1005], [660, 1135], [540, 1220]]],
      ['choke-left', 'choke', 'low', [[540, 1220], [265, 1320], [225, 1485], [385, 1615], [540, 1645]]],
      ['choke-right', 'choke', 'low', [[540, 1220], [815, 1320], [855, 1485], [695, 1615], [540, 1645]]],
      ['low-keep', 'low', 'keep', [[540, 1645], [540, 1740], [540, 1810]]],
    ],
    widen: [[540, 275, 175, 1.22], [350, 955, 165, 1.20], [740, 1005, 165, 1.20], [540, 1220, 155, 1.16]],
    carve: [[[-40, 1140], [115, 1170]], [[1120, 1140], [965, 1170]]],
  },
  { // 3 Flooded Crypts — Crossroads Vault: opposing side pincer gates -> X-crossroads flood basin -> wide outer crypt canals -> second vault basin -> lower fork -> keep funnel
    identity: 'Crossroads Vault', channelW: 126, keep: [540, 1810],
    spawns: ['gateA', 'gateB'],
    edges: [
      ['gateA', 'gateA', 'cross', [[-80, 200], [140, 275], [355, 415], [540, 560]]],
      ['gateB', 'gateB', 'cross', [[1160, 200], [940, 275], [725, 415], [540, 560]]],
      ['cross-left', 'cross', 'left', [[540, 560], [315, 685], [165, 895]]],
      ['cross-right', 'cross', 'right', [[540, 560], [765, 685], [915, 895]]],
      ['left-merge', 'left', 'merge', [[165, 895], [210, 1075], [375, 1155], [540, 1175]]],
      ['right-merge', 'right', 'merge', [[915, 895], [870, 1075], [705, 1155], [540, 1175]]],
      ['merge-fork', 'merge', 'fork', [[540, 1175], [540, 1320]]],
      ['fork-left', 'fork', 'low', [[540, 1320], [270, 1390], [240, 1525], [385, 1630], [540, 1655]]],
      ['fork-right', 'fork', 'low', [[540, 1320], [810, 1390], [840, 1525], [695, 1630], [540, 1655]]],
      ['low-keep', 'low', 'keep', [[540, 1655], [540, 1745], [540, 1810]]],
    ],
    widen: [[540, 560, 185, 1.24], [540, 1175, 175, 1.22], [540, 1655, 145, 1.15]],
    carve: [[[540, 120], [540, 260]], [[-40, 1180], [105, 1205]], [[1120, 1180], [975, 1205]]],
  },
  { // 4 Sunken Galleon — Galleon Funnel: triple wide mouths -> Bow Choke -> wide Hull Island split + mid keel braid -> Stern Choke -> rudder split -> keep funnel
    identity: 'Galleon Funnel', channelW: 122, keep: [540, 1810],
    spawns: ['gateA', 'gateB', 'gateC'],
    edges: [
      ['gateA', 'gateA', 'funnel', [[155, -80], [195, 250], [375, 460], [540, 540]]],
      ['gateB', 'gateB', 'funnel', [[540, -80], [540, 240], [540, 540]]],
      ['gateC', 'gateC', 'funnel', [[925, -80], [885, 250], [705, 460], [540, 540]]],
      ['funnel-fork', 'funnel', 'fork', [[540, 540], [540, 710]]],
      ['fork-left', 'fork', 'merge', [[540, 710], [260, 810], [175, 1020], [260, 1220], [415, 1300], [540, 1320]]],
      ['fork-right', 'fork', 'merge', [[540, 710], [820, 810], [905, 1020], [820, 1220], [665, 1300], [540, 1320]]],
      ['merge-fork2', 'merge', 'fork2', [[540, 1320], [540, 1430]]],
      ['fork2-left', 'fork2', 'low', [[540, 1430], [310, 1495], [305, 1605], [540, 1660]]],
      ['fork2-right', 'fork2', 'low', [[540, 1430], [770, 1495], [775, 1605], [540, 1660]]],
      ['low-keep', 'low', 'keep', [[540, 1660], [540, 1750], [540, 1810]]],
    ],
    widen: [[195, 250, 170, 1.22], [885, 250, 170, 1.22], [540, 540, 160, 1.18], [540, 1320, 170, 1.20]],
    carve: [[[-40, 1370], [115, 1405]], [[1120, 1370], [965, 1405]]],
  },
  { // 5 Frostbite Glacier — Glacier Switchbacks: sweeping high-clearance switchbacks + twin ice island forks + east avalanche ambush gate -> keep funnel (100% floor-only)
    identity: 'Glacier Switchbacks', channelW: 126, keep: [540, 1810],
    spawns: ['gateA', 'gateC'],
    edges: [
      ['gateA', 'gateA', 'r1', [[155, -80], [160, 175], [485, 255], [905, 315]]],
      ['r1-down', 'r1', 'r2', [[905, 315], [925, 465], [815, 570]]],
      ['r2-left', 'r2', 'fork', [[815, 570], [555, 625], [335, 685]]],
      ['fork-outer', 'fork', 'r3', [[335, 685], [155, 765], [155, 935], [335, 1005]]],
      ['fork-inner', 'fork', 'r3', [[335, 685], [465, 800], [465, 940], [335, 1005]]],
      ['r3-right', 'r3', 'r4', [[335, 1005], [615, 1055], [905, 1085]]],
      ['gateC', 'gateC', 'r4', [[1160, 1050], [1030, 1070], [905, 1085]], 0.78],
      ['r4-down', 'r4', 'r5', [[905, 1085], [925, 1245], [790, 1345]]],
      ['r5-upper', 'r5', 'low', [[790, 1345], [520, 1375], [240, 1465]]],
      ['r5-lower', 'r5', 'low', [[790, 1345], [565, 1525], [240, 1465]]],
      ['low-keep', 'low', 'keep', [[240, 1465], [355, 1670], [540, 1810]]],
    ],
    widen: [[905, 315, 160, 1.20], [335, 1005, 165, 1.20], [905, 1085, 175, 1.22], [520, 1375, 140, 1.14], [240, 1465, 165, 1.20]],
    carve: [[[540, 445], [540, 520]], [[540, 1200], [540, 1265]]],
  },
  { // 6 Overgrown Ziggurat — Temple Spiral: sweeping outer temple ring + SE jungle ambush gate -> inner sanctum spiral -> central Ziggurat Keep (100% floor-only)
    identity: 'Temple Spiral', channelW: 126, keep: [540, 980],
    spawns: ['gateA', 'gateSE'],
    edges: [
      ['gateA', 'gateA', 'o1', [[540, -80], [395, 135], [190, 295]]],
      ['o1-o2', 'o1', 'o2', [[190, 295], [140, 625], [145, 960]]],
      ['o2-o3', 'o2', 'o3', [[145, 960], [185, 1340], [335, 1590]]],
      ['o3-o4', 'o3', 'o4', [[335, 1590], [625, 1665], [885, 1575]]],
      ['gateSE', 'gateSE', 'o4', [[1160, 1525], [1020, 1555], [885, 1575]], 0.65],
      ['o4-o5', 'o4', 'o5', [[885, 1575], [945, 1245], [935, 895]]],
      ['o5-o6', 'o5', 'o6', [[935, 895], [910, 565], [790, 415]]],
      ['o6-i1', 'o6', 'i1', [[790, 415], [610, 480], [425, 565]]],
      ['i1-i2', 'i1', 'i2', [[425, 565], [345, 800], [345, 1065]]],
      ['i2-i3', 'i2', 'i3', [[345, 1065], [440, 1295], [665, 1340]]],
      ['i3-i4', 'i3', 'i4', [[665, 1340], [765, 1185], [765, 980]]],
      ['i4-keep', 'i4', 'keep', [[765, 980], [655, 980], [540, 980]]],
    ],
    widen: [[145, 960, 155, 1.18], [885, 1575, 175, 1.22], [935, 895, 155, 1.18], [665, 1340, 155, 1.18], [655, 980, 140, 1.14]],
    carve: [[[540, 265], [540, 345]]],
  },
  { // 7 Scorched Dunes — Serpent Canyon: sweeping S-canyon + mid Sun Mesa split + east & west desert ambush gates -> canyon choke -> keep funnel
    identity: 'Serpent Canyon', channelW: 126, keep: [540, 1810],
    spawns: ['gateA', 'gateE', 'gateW'],
    edges: [
      ['gateA', 'gateA', 's1', [[195, -80], [235, 185], [565, 285], [845, 365]]],
      ['s1-s2', 's1', 's2', [[845, 365], [835, 550], [505, 635], [225, 695]]],
      ['s2-fork', 's2', 'fork', [[225, 695], [290, 845], [445, 915]]],
      ['fork-upper', 'fork', 's3', [[445, 915], [685, 875], [875, 1005]]],
      ['fork-lower', 'fork', 's3', [[445, 915], [625, 1055], [875, 1005]]],
      ['gateE', 'gateE', 's3', [[1160, 920], [1015, 965], [875, 1005]], 0.70],
      ['s3-s4', 's3', 's4', [[875, 1005], [765, 1210], [465, 1300], [235, 1385]]],
      ['gateW', 'gateW', 's4', [[-80, 1335], [80, 1365], [235, 1385]], 0.65],
      ['s4-choke', 's4', 'choke', [[235, 1385], [375, 1525], [540, 1615]]],
      ['choke-keep', 'choke', 'keep', [[540, 1615], [540, 1725], [540, 1810]]],
    ],
    widen: [[845, 365, 165, 1.20], [225, 695, 165, 1.20], [875, 1005, 180, 1.22], [235, 1385, 170, 1.20]],
    carve: [[[-40, 1045], [110, 1075]], [[1120, 565], [970, 595]]],
  },
  { // 8 Hollow Bell — Bell Amphitheater: wide outer cloister arcs -> South Nave flood basin -> twin inner terrace arcs -> Bell Belfry basin -> central nave last-stand funnel
    identity: 'Bell Amphitheater', channelW: 120, keep: [540, 1520],
    spawns: ['gateA', 'gateB'],
    edges: [
      ['gateA', 'gateA', 'ol', [[165, -80], [155, 315], [160, 725]]],
      ['gateB', 'gateB', 'or', [[915, -80], [925, 315], [920, 725]]],
      ['ol-obl', 'ol', 'obl', [[160, 725], [175, 1140], [295, 1500]]],
      ['or-obr', 'or', 'obr', [[920, 725], [905, 1140], [785, 1500]]],
      ['obl-bottom', 'obl', 'bottom', [[295, 1500], [415, 1630], [540, 1660]]],
      ['obr-bottom', 'obr', 'bottom', [[785, 1500], [665, 1630], [540, 1660]]],
      ['bottom-il', 'bottom', 'il', [[540, 1660], [415, 1455], [345, 1145]]],
      ['bottom-ir', 'bottom', 'ir', [[540, 1660], [665, 1455], [735, 1145]]],
      ['il-top', 'il', 'top', [[345, 1145], [360, 865], [540, 705]]],
      ['ir-top', 'ir', 'top', [[735, 1145], [720, 865], [540, 705]]],
      ['top-keep', 'top', 'keep', [[540, 705], [540, 1020], [540, 1315], [540, 1520]]],
    ],
    widen: [[160, 725, 150, 1.16], [920, 725, 150, 1.16], [540, 1660, 180, 1.24], [540, 705, 175, 1.22]],
    carve: [[[540, 320], [540, 460]]],
  },
  { // 9 Obsidian Throne — Twin Figure-8: twin top gates + twin mid-flank side rifts -> massive central obsidian crossroads -> braided lower wings -> throne last-stand funnel
    identity: 'Twin Figure-8', channelW: 126, keep: [540, 1810],
    spawns: ['gateA', 'gateB', 'gateW', 'gateE'],
    edges: [
      ['gateA', 'gateA', 'ul', [[185, -80], [175, 225], [245, 445]]],
      ['gateB', 'gateB', 'ur', [[895, -80], [905, 225], [835, 445]]],
      ['ul-cross', 'ul', 'cross', [[245, 445], [375, 610], [540, 760]]],
      ['ur-cross', 'ur', 'cross', [[835, 445], [705, 610], [540, 760]]],
      ['gateW', 'gateW', 'cross', [[-80, 680], [225, 715], [540, 760]], 0.55],
      ['gateE', 'gateE', 'cross', [[1160, 680], [855, 715], [540, 760]], 0.55],
      ['cross-ll', 'cross', 'll', [[540, 760], [345, 955], [190, 1185]]],
      ['cross-lr', 'cross', 'lr', [[540, 760], [735, 955], [890, 1185]]],
      ['ll-low', 'll', 'low', [[190, 1185], [235, 1455], [405, 1605], [540, 1645]]],
      ['lr-low', 'lr', 'low', [[890, 1185], [845, 1455], [675, 1605], [540, 1645]]],
      ['low-keep', 'low', 'keep', [[540, 1645], [540, 1740], [540, 1810]]],
    ],
    widen: [[540, 760, 200, 1.24], [190, 1185, 150, 1.15], [890, 1185, 150, 1.15], [540, 1645, 165, 1.20]],
    carve: [[[540, 150], [540, 310]], [[540, 1140], [540, 1280]]],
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
    startCoins: 150,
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
      point: [540, 1080],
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
    startCoins: 155,
    health: 100,
    unlockAfter: null,
    unlockRule: null,
    bossId: 'leviathan',
    palette: BIOME_MESA_PALETTES.undersea,
    ...layoutMap(1, {
      type: 'undertow',
      name: 'Tidal Undertow',
      interval: 22,
      zonePts: [[185, 920], [895, 920]], zoneRadius: 185,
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
    startCoins: 160,
    health: 100,
    unlockAfter: null,
    unlockRule: { bestRaid: 4, skullsSpent: 80 },
    bossId: 'molten_titan',
    palette: BIOME_MESA_PALETTES.volcano,
    ...layoutMap(2, {
      type: 'geyser',
      name: 'Magma Geysers',
      interval: 20,
      zonePts: [[350, 955], [740, 1005]], zoneRadius: 185,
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
    startCoins: 170,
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
      zonePts: [[540, 560], [540, 1175]], zoneRadius: 185,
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
    startCoins: 175,
    health: 100,
    unlockAfter: null,
    unlockRule: { bestRaid: 8, skullsSpent: 220 },
    bossId: 'leviathan',
    palette: BIOME_MESA_PALETTES.undersea,
    ...layoutMap(4, {
      type: 'undertow', name: 'Choke Undertow', interval: 24,
      zonePts: [[540, 540], [540, 1320]], zoneRadius: 175,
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
    startCoins: 180,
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
    startCoins: 190,
    health: 100,
    unlockAfter: null,
    unlockRule: { bestRaid: 12, skullsSpent: 520 },
    bossId: 'grave_king',
    palette: BIOME_MESA_PALETTES.jungle,
    ...layoutMap(6, {
      type: 'quicksand', name: 'Briar Mire', zonePts: [[345, 1065], [885, 1575]], zoneRadius: 175,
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
    startCoins: 195,
    health: 100,
    unlockAfter: null,
    unlockRule: { bestRaid: 14, skullsSpent: 750 },
    bossId: 'dune_pharaoh',
    palette: BIOME_MESA_PALETTES.desert,
    ...layoutMap(7, {
      type: 'quicksand',
      name: 'Quicksand Basins',
      zonePts: [[225, 695], [875, 1005]], zoneRadius: 185,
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
    startCoins: 205,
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
      point: [540, 705]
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
    startCoins: 220,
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
      zonePts: [[540, 760], [540, 1645]], zoneRadius: 185,
      bonusReward: 40,
      bridgePt: [540, 760],
      bridgeCollapseInterval: 40,
      bridgeDownDur: 12
    }),
  }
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
// WEAPONS — 23 turrets across 6 biomes.
// aimMode: 'fixed' | 'sweep' | 'track' | 'aura' | 'spin'
// biomeNative: true grants free play inside maps matching `biome`.
// ---------------------------------------------------------------------------

export const WEAPONS = [
  // Starters (5)
  {
    id: 'ballista', name: 'Ballista', shortName: 'Ballista', kind: 'stream', aimMode: 'fixed',
    biome: 'graveyard', biomeNative: false, cost: 25, maxPlaced: 4,
    range: 340, damage: 6, rate: 4, arc: 62, sweep: 0, projSpeed: 980,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 2,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: null, color: '#2f7fe0',
    desc: 'Cheap, fast fixed-lane bolts that punch through two goblins. The backbone of every line.',
  },
  {
    id: 'cannon', name: 'Siege Cannon', shortName: 'Cannon', kind: 'shell', aimMode: 'fixed',
    biome: 'graveyard', biomeNative: false, cost: 60, maxPlaced: 3,
    range: 370, damage: 32, rate: 0.55, arc: 62, sweep: 0, projSpeed: 660,
    aoe: 92, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: null, color: '#e06a2a',
    desc: 'Heavy fixed-lane shells that burst in a packed road. Big hits shrug off armor.',
  },
  {
    id: 'frost', name: 'Frost Spire', shortName: 'Frost', kind: 'frost', aimMode: 'aura',
    biome: 'tundra', biomeNative: false, cost: 55, maxPlaced: 3,
    range: 255, damage: 3, rate: 1.6, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 255, slow: 0.45, slowDur: 2.2, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: null, color: '#3fc1e8',
    desc: 'Stationary frost spire pulsing 360° chills. Put it before your kill zone, not inside it.',
  },
  {
    id: 'gatling', name: 'Rotary Repeater', shortName: 'Repeater', kind: 'gatling', aimMode: 'sweep',
    biome: null, biomeNative: false, cost: 75, maxPlaced: 3,
    range: 315, damage: 4.2, rate: 7.5, arc: 72, sweep: 58, projSpeed: 1120,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 1,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: null, color: '#8b4fc9',
    desc: 'Brass multi-barrel repeater that sweeps wide arcs with a relentless hail of bolts.',
  },
  {
    id: 'harpoon', name: 'Abyssal Harpoon', shortName: 'Harpoon', kind: 'harpoon', aimMode: 'fixed',
    biome: 'undersea', biomeNative: true, cost: 65, maxPlaced: 3,
    range: 390, damage: 26, rate: 1.15, arc: 54, sweep: 0, projSpeed: 1020,
    aoe: 0, slow: 0.32, slowDur: 1.8, dot: 0, dotDur: 0, chain: 0, pierce: 5,
    pellets: 0, knockback: 70, stunDur: 0,
    unlock: null, color: '#1fb6a6',
    desc: 'Barbed fixed-lane spear that pierces five foes, slows, and drags them backward.',
  },

  // Biome-native & unlockable (18)
  {
    id: 'hydro_jet', name: 'Tidal Sweeper', shortName: 'Hydro Jet', kind: 'hydro', aimMode: 'sweep',
    biome: 'undersea', biomeNative: true, cost: 80, maxPlaced: 3,
    range: 295, damage: 6.5, rate: 4.2, arc: 68, sweep: 46, projSpeed: 0,
    aoe: 0, slow: 0.35, slowDur: 1.6, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 115, stunDur: 0,
    unlock: { meta: 'unlock_hydro' }, color: '#2a9fd8',
    desc: 'Pressurized water cannon sweeping an arc to chill and shove hordes back down the trench.',
  },
  {
    id: 'torpedo', name: 'Depth Torpedo', shortName: 'Torpedo', kind: 'torpedo', aimMode: 'track',
    biome: 'undersea', biomeNative: true, cost: 95, maxPlaced: 3,
    range: 410, damage: 38, rate: 0.65, arc: 360, sweep: 0, projSpeed: 580,
    aoe: 95, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_torpedo' }, color: '#3455c9',
    desc: 'Tracking swivel launcher firing homing depth torpedoes with heavy blast radius.',
  },
  {
    id: 'coral_spire', name: 'Reef Shockspire', shortName: 'Shockspire', kind: 'coral', aimMode: 'aura',
    biome: 'undersea', biomeNative: false, cost: 85, maxPlaced: 3,
    range: 275, damage: 16, rate: 1.1, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 275, slow: 0, slowDur: 0, dot: 8, dotDur: 2.5, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'sunken-galleon' }, color: '#ef6fae',
    desc: 'Bio-electric sea coral pulsing stinging 360° shockwaves with lingering venom.',
  },
  {
    id: 'flamer', name: 'Pyre Thrower', shortName: 'Pyre', kind: 'cone', aimMode: 'sweep',
    biome: 'volcano', biomeNative: true, cost: 70, maxPlaced: 3,
    range: 275, damage: 4.5, rate: 5, arc: 56, sweep: 44, projSpeed: 0,
    aoe: 0, slow: 0, slowDur: 0, dot: 8, dotDur: 3, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'boot-hill' }, color: '#e03a2a',
    desc: 'A sweeping cone of fire that sets the horde burning. Burn damage ignores armor.',
  },
  {
    id: 'magma', name: 'Magma Lobber', shortName: 'Magma', kind: 'magma', aimMode: 'fixed',
    biome: 'volcano', biomeNative: true, cost: 105, maxPlaced: 3,
    range: 400, damage: 34, rate: 0.42, arc: 30, sweep: 0, projSpeed: 480,
    aoe: 105, slow: 0, slowDur: 0, dot: 13, dotDur: 4, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_magma' }, color: '#f07b1e',
    desc: 'Fixed-lane obsidian mortar lobbing molten stone that leaves burning lava pools.',
  },
  {
    id: 'mortar', name: 'Stone Mortar', shortName: 'Mortar', kind: 'mortar', aimMode: 'fixed',
    biome: 'graveyard', biomeNative: false, cost: 95, maxPlaced: 3,
    range: 430, damage: 44, rate: 0.36, arc: 30, sweep: 0, projSpeed: 470,
    aoe: 116, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'flooded-crypts' }, color: '#7a5fd0',
    desc: 'Lobs massive fixed-arc shells over ridges. Devastating on hairpins and kill-boxes.',
  },
  {
    id: 'tesla', name: 'Tesla Spire', shortName: 'Tesla', kind: 'zap', aimMode: 'aura',
    biome: null, biomeNative: false, cost: 85, maxPlaced: 3,
    range: 305, damage: 9.5, rate: 2.2, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 0, slow: 0.15, slowDur: 0.6, dot: 0, dotDur: 0, chain: 5, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_tesla' }, color: '#9b59e0',
    desc: 'Stationary spire chaining lightning through five foes in every direction.',
  },
  {
    id: 'rail', name: 'Widow Rail', shortName: 'Rail', kind: 'sniper', aimMode: 'fixed',
    biome: 'graveyard', biomeNative: false, cost: 90, maxPlaced: 2,
    range: 450, damage: 78, rate: 0.42, arc: 18, sweep: 0, projSpeed: 1800,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 8,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_rail' }, color: '#e8b81e',
    desc: 'A piercing rail spike down one fixed corridor. Deletes brutes, shields, and bosses.',
  },
  {
    id: 'flak', name: 'Iron Flak', shortName: 'Flak', kind: 'flak', aimMode: 'track',
    biome: null, biomeNative: false, cost: 85, maxPlaced: 3,
    range: 355, damage: 14, rate: 2.1, arc: 360, sweep: 0, projSpeed: 1120,
    aoe: 58, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_flak' }, color: '#5aa84f',
    desc: 'Twin-barrel tracking mount firing airburst flak. Shreds runners and phasing wisps.',
  },
  {
    id: 'blowdart', name: 'Venom Spitter', shortName: 'Venom', kind: 'venom', aimMode: 'fixed',
    biome: 'jungle', biomeNative: true, cost: 50, maxPlaced: 4,
    range: 325, damage: 3.5, rate: 4.6, arc: 24, sweep: 0, projSpeed: 860,
    aoe: 0, slow: 0, slowDur: 0, dot: 9, dotDur: 4.5, chain: 0, pierce: 1,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_blowdart' }, color: '#57c93f',
    desc: 'Rapid fixed-lane totem darts laced with virulent jungle poison that ignores armor.',
  },
  {
    id: 'acid', name: 'Bile Lobber', shortName: 'Bile', kind: 'acid', aimMode: 'fixed',
    biome: 'jungle', biomeNative: false, cost: 75, maxPlaced: 3,
    range: 330, damage: 6.5, rate: 0.82, arc: 28, sweep: 0, projSpeed: 580,
    aoe: 90, slow: 0.2, slowDur: 1.6, dot: 12, dotDur: 4, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'overgrown-ziggurat' }, color: '#a8c93a',
    desc: 'Fixed-arc acid puddles that slow packs and melt armor long after impact.',
  },
  {
    id: 'cryo_lance', name: 'Glacier Lance', shortName: 'Cryo', kind: 'cryo', aimMode: 'fixed',
    biome: 'tundra', biomeNative: true, cost: 95, maxPlaced: 3,
    range: 390, damage: 36, rate: 0.78, arc: 20, sweep: 0, projSpeed: 1100,
    aoe: 0, slow: 0.65, slowDur: 2.6, dot: 0, dotDur: 0, chain: 0, pierce: 4,
    pellets: 0, knockback: 0, stunDur: 0.85,
    unlock: { meta: 'unlock_cryo' }, color: '#7fd8f2',
    desc: 'Piercing ice lance down one fixed lane. Heavy chill plus a brief freeze on the lead target.',
  },
  {
    id: 'scatter', name: 'Dune Scattergun', shortName: 'Scatter', kind: 'scatter', aimMode: 'fixed',
    biome: 'desert', biomeNative: true, cost: 70, maxPlaced: 3,
    range: 265, damage: 9.5, rate: 1.15, arc: 46, sweep: 0, projSpeed: 920,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 5, knockback: 110, stunDur: 0,
    unlock: { meta: 'unlock_scatter' }, color: '#e0a83a',
    desc: 'Wide bronze blunderbuss firing five knockback slugs down a fixed canyon cone.',
  },
  {
    id: 'beam', name: 'Sunbeam Reliquary', shortName: 'Sunbeam', kind: 'beam', aimMode: 'fixed',
    biome: 'desert', biomeNative: true, cost: 120, maxPlaced: 2,
    range: 420, damage: 17, rate: 4, arc: 18, sweep: 0, projSpeed: 0,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 12,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'scorched-dunes' }, color: '#f2d13c',
    desc: 'Sustained fixed-corridor sunlight beam. Spears entire lines and burns ghosts solid.',
  },
  {
    id: 'shredder', name: 'Saw Shredder', shortName: 'Shredder', kind: 'shredder', aimMode: 'spin',
    biome: 'graveyard', biomeNative: false, cost: 65, maxPlaced: 3,
    range: 245, damage: 7.5, rate: 5, arc: 360, sweep: 220, projSpeed: 0,
    aoe: 245, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'flooded-crypts' }, color: '#c94f8a',
    desc: 'Spinning radial saw ring that chews everything walking past a tight road bend.',
  },
  {
    id: 'quake', name: 'Seismic Slammer', shortName: 'Quake', kind: 'quake', aimMode: 'aura',
    biome: 'volcano', biomeNative: false, cost: 110, maxPlaced: 2,
    range: 270, damage: 46, rate: 0.48, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 270, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 165, stunDur: 0.9,
    unlock: { meta: 'unlock_quake' }, color: '#b06a3a',
    desc: 'Stationary hydraulic slammer unleashing armor-ignoring shockwaves, stun, and knockback.',
  },
  {
    id: 'nova', name: 'Soul Nova', shortName: 'Nova', kind: 'nova', aimMode: 'aura',
    biome: null, biomeNative: false, cost: 110, maxPlaced: 2,
    range: 290, damage: 30, rate: 0.5, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 290, slow: 0.3, slowDur: 1.2, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_nova' }, color: '#8b5fe0',
    desc: 'Periodic 360° shockwave. One nova on a loop covers multiple branches at once.',
  },
  {
    id: 'holy', name: 'Chapel Bell', shortName: 'Bell', kind: 'holy', aimMode: 'aura',
    biome: 'graveyard', biomeNative: false, cost: 100, maxPlaced: 2,
    range: 320, damage: 15, rate: 0.72, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 320, slow: 0.9, slowDur: 0.75, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'hollow-bell' }, color: '#e8c95a',
    desc: 'Stationary bell that stuns all nearby foes and cracks both ghost and shield alike.',
  },
];

// Weapon roles — every turret has one clear job, shown on cards/panels.
export const WEAPON_ROLES = {
  ballista: ['PIERCE', 'Bolts punch through a line. Best down a straight channel.'],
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
  { behavior: 'shield', name: 'Shield', color: '#9fb6c9', desc: 'Blocks frontal bolts. Crossfire, blast and stun ignore it.' },
  { behavior: 'necro', name: 'Shaman', color: '#c99aff', desc: 'Raises fallen goblins. Kill it first.' },
  { behavior: 'healer', name: 'Healer', color: '#8fe08a', desc: 'Heals the river around it. Focus it early.' },
  { behavior: 'ghost', name: 'Sneak', color: '#bfe8ff', desc: 'Phases through bolts. Chain, beam, frost and stun hold it.' },
  { behavior: 'splitter', name: 'Splitter', color: '#ff7a3c', desc: 'Shatters into fast imps when killed.' },
  { behavior: 'boss', name: 'Mini-boss / Boss', color: '#f2b81e', desc: 'Named per map, always inside the swarm. Mini-boss from raid 3 (leak 10), boss every 5 raids (leak 25). Summon, charge, shield or regen — everything on it, now.' },
  { behavior: 'golden', name: 'Golden', color: '#f5c542', desc: 'Bonus runner worth a fortune. Harmless if it leaks.' },
];

/** Threat preview for the next raid: count, event, incoming types. */
export function threatPreview(map, raid) {
  const plan = wavePlan(map, raid);
  const types = plan.mix
    .filter((m) => m.weight > 0.02)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 5)
    .map((m) => {
      const def = ENEMIES.find((e) => e.id === m.enemy);
      const guide = ENEMY_GUIDE.find((g) => g.behavior === def?.behavior) || ENEMY_GUIDE[0];
      return { id: m.enemy, name: def?.name || m.enemy, behavior: def?.behavior, share: m.weight, color: guide.color, desc: guide.desc };
    });
  const eventText = plan.event === 'boss' ? 'BOSS RAID'
    : plan.event === 'elite-surge' ? 'ELITE SURGE — one branch gets heavy'
    : plan.event === 'golden-rush' ? 'GOLDEN RUSH — catch the gold goblins'
    : null;
  const bosses = bossStyleFor(map);
  const beh = new Set(types.map(t => t.behavior));
  const counters = [];
  if (beh.has('armored') || beh.has('shield')) counters.push('armor/shield → BLAST·BURN·VENOM');
  if (beh.has('runner') || beh.has('ghost')) counters.push('fast/sneak → SLOW·CHAIN·SHRED');
  if (beh.has('brute') || beh.has('boss')) counters.push('tanks → PIERCE·ANCHOR focus');
  if (types.length && types[0].share > 0.45) counters.push('swarm → BLAST·cone kill zones');
  return {
    counterHint: counters.slice(0, 2).join(' · '),
    raid, total: plan.total, event: plan.event, eventText, types,
    armorBonus: plan.armorBonus, eliteChance: plan.eliteChance, boss: plan.boss,
    goblin: goblinStyleFor(map),
    miniBoss: plan.miniBoss ? { count: plan.miniBoss, name: bosses.mini.name, ability: bosses.mini.ability } : null,
    bossInfo: plan.boss ? { count: plan.boss, name: bosses.boss.name, ability: bosses.boss.ability } : null,
  };
}

// ---------------------------------------------------------------------------
// ENEMIES — 27 enemies across 6 biomes.
// ---------------------------------------------------------------------------

export const ENEMIES = [
  // Core Graveyard / Shared (11)
  {
    id: 'skeleton', name: 'Goblin', hp: 12, speed: 68, reward: 0.45,
    damage: 1, scale: 1, fromWave: 1, behavior: 'normal', armor: 0,
    desc: 'The horde itself. One is nothing. Three hundred is a weather event.',
  },
  {
    id: 'runner', name: 'Goblin Runner', hp: 9, speed: 128, reward: 0.5,
    damage: 1, scale: 0.92, fromWave: 2, behavior: 'runner', armor: 0,
    desc: 'Runs the road before your sweep comes back around. Frost and tesla food.',
  },
  {
    id: 'armored', name: 'Armored Goblin', hp: 34, speed: 58, reward: 0.9,
    damage: 2, scale: 1.05, fromWave: 3, behavior: 'armored', armor: 3,
    desc: 'Flat armor eats small fast hits. Answer with cannons, fire, or acid.',
  },
  {
    id: 'bomber', name: 'Bomber Goblin', hp: 16, speed: 92, reward: 0.75,
    damage: 3, scale: 1, fromWave: 4, behavior: 'bomber', armor: 0,
    desc: 'Explodes when killed, damaging goblins around it — and costing triple if it leaks.',
  },
  {
    id: 'brute', name: 'Goblin Brute', hp: 130, speed: 55, reward: 3.6,
    damage: 5, scale: 1.45, fromWave: 4, behavior: 'brute', armor: 1,
    desc: 'A walking wall of bone. Rail spikes and focused fire, or it walks through.',
  },
  {
    id: 'shield', name: 'Shield Goblin', hp: 58, speed: 62, reward: 1.3,
    damage: 2, scale: 1.1, fromWave: 5, behavior: 'shield', armor: 4,
    desc: 'Its shield blocks hits from the front. Crossfire, novas, and bells ignore it.',
  },
  {
    id: 'necro', name: 'Goblin Shaman', hp: 85, speed: 60, reward: 4,
    damage: 2, scale: 1.08, fromWave: 6, behavior: 'necro', armor: 0,
    desc: 'Raises fallen goblins as it walks. Kill it first or fight the same wave twice.',
  },
  {
    id: 'ghost', name: 'Sneak Goblin', hp: 27, speed: 105, reward: 1.45,
    damage: 2, scale: 0.95, fromWave: 7, behavior: 'ghost', armor: 0,
    desc: 'Phases in and out — bolts and shells often pass through. Zap, beam, frost, and holy hold it.',
  },
  {
    id: 'direwolf', name: 'Goblin Rider', hp: 22, speed: 118, reward: 0.95,
    damage: 2, scale: 1.02, fromWave: 6, behavior: 'runner', armor: 1,
    desc: 'Fast, tough, and it does not stop for anything short of a wall of fire.',
  },
  {
    id: 'golden_skeleton', name: 'Golden Goblin', hp: 34, speed: 115, reward: 75,
    damage: 0, scale: 1, fromWave: 99, behavior: 'runner', armor: 0,
    desc: 'Portal-spawned bonus runner. Catch it for a fortune; it never harms the gate.',
  },
  {
    id: 'grave_king', name: 'Goblin King', hp: 2600, speed: 55, reward: 95,
    damage: 25, scale: 2.3, fromWave: 5, behavior: 'boss', armor: 2,
    desc: 'He does not hurry. He does not need to. Everything you own, pointed at him, now.',
  },

  // Undersea (5)
  {
    id: 'drowned', name: 'Drowned Goblin', hp: 15, speed: 64, reward: 0.5,
    damage: 1, scale: 1, fromWave: 1, behavior: 'normal', armor: 0,
    desc: 'Seaweed-draped mariners marching out of the trench vents in relentless ranks.',
  },
  {
    id: 'reef_skitter', name: 'Reef Goblin', hp: 11, speed: 126, reward: 0.55,
    damage: 1, scale: 0.94, fromWave: 1, behavior: 'runner', armor: 0,
    desc: 'Scuttling armored reef crab that darts past slow cannons.',
  },
  {
    id: 'coral_crab', name: 'Coral Goblin', hp: 40, speed: 54, reward: 1.05,
    damage: 2, scale: 1.12, fromWave: 3, behavior: 'armored', armor: 4,
    desc: 'Barnacle-crusted hulk shrugging off light bolts. Harpoons and torpedoes crack it.',
  },
  {
    id: 'jelly_wisp', name: 'Jelly Goblin', hp: 29, speed: 98, reward: 1.5,
    damage: 2, scale: 0.98, fromWave: 5, behavior: 'ghost', armor: 0,
    desc: 'Translucent trench drifter that phases past physical rounds.',
  },
  {
    id: 'leviathan', name: 'Goblin Leviathan', hp: 2900, speed: 52, reward: 110,
    damage: 25, scale: 2.35, fromWave: 5, behavior: 'boss', armor: 3,
    desc: 'Crowned deep-sea sovereign dragging a wall of tentacles toward the sea fort.',
  },

  // Volcano (4)
  {
    id: 'ash_imp', name: 'Ash Goblin', hp: 10, speed: 132, reward: 0.5,
    damage: 1, scale: 0.88, fromWave: 1, behavior: 'runner', armor: 0,
    desc: 'Sprint-born ember fiends that pour out of fissures and shattered golems.',
  },
  {
    id: 'magma_golem', name: 'Magma Goblin', hp: 95, speed: 50, reward: 2,
    damage: 4, scale: 1.25, fromWave: 1, behavior: 'splitter', armor: 2,
    splitInto: 'ash_imp', splitCount: 3,
    desc: 'Cracked basalt colossus that shatters into three Ash Imps when destroyed.',
  },
  {
    id: 'obsidian_guard', name: 'Obsidian Goblin', hp: 68, speed: 56, reward: 1.5,
    damage: 3, scale: 1.14, fromWave: 4, behavior: 'shield', armor: 5,
    desc: 'Carries a jagged volcanic tower shield. Flank it or burn around its guard.',
  },
  {
    id: 'molten_titan', name: 'Goblin Titan', hp: 3100, speed: 50, reward: 115,
    damage: 28, scale: 2.4, fromWave: 5, behavior: 'boss', armor: 4,
    desc: 'Walking caldera crowned in obsidian. Melt his escort before the main blow lands.',
  },

  // Tundra (3)
  {
    id: 'frost_walker', name: 'Frost Goblin', hp: 38, speed: 60, reward: 0.95,
    damage: 2, scale: 1.06, fromWave: 1, behavior: 'armored', armor: 3, slowResist: 0.55,
    desc: 'Icicle-clad Nordic warrior shrugging off half of every slow effect.',
  },
  {
    id: 'yeti_brute', name: 'Yeti Goblin', hp: 210, speed: 52, reward: 4,
    damage: 5, scale: 1.5, fromWave: 4, behavior: 'brute', armor: 2, slowResist: 0.45,
    desc: 'Hulking snow beast that resists chill and shrugs past light defenses.',
  },
  {
    id: 'frost_lord', name: 'Goblin Frost Lord', hp: 2850, speed: 53, reward: 110,
    damage: 25, scale: 2.3, fromWave: 5, behavior: 'boss', armor: 3, slowResist: 0.5,
    desc: 'Ruler of the frozen pass. Half-immune to cold; bring raw armor-breaking fire.',
  },

  // Jungle (2)
  {
    id: 'goblin_raider', name: 'Goblin Raider', hp: 12, speed: 120, reward: 0.5,
    damage: 1, scale: 0.92, fromWave: 1, behavior: 'runner', armor: 0,
    desc: 'Swift masked raider sprinting between mossy ruins in chattering mobs.',
  },
  {
    id: 'swamp_shaman', name: 'Swamp Shaman', hp: 72, speed: 60, reward: 3,
    damage: 2, scale: 1.05, fromWave: 4, behavior: 'healer', armor: 0,
    desc: 'Periodically heals nearby allies with pulsing emerald rites. Focus it early.',
  },

  // Desert (2)
  {
    id: 'scarab_swarm', name: 'Scarab Goblin', hp: 11, speed: 122, reward: 0.45,
    damage: 1, scale: 0.86, fromWave: 1, behavior: 'runner', armor: 0,
    desc: 'Bronze dune beetles flooding sandstone canyons in tight waves.',
  },
  {
    id: 'dune_pharaoh', name: 'Goblin Pharaoh', hp: 2950, speed: 54, reward: 110,
    damage: 25, scale: 2.3, fromWave: 5, behavior: 'boss', armor: 3,
    desc: 'Sun-crowned sovereign of the red sands. Holds strong armor and marches unhurried.',
  },
];

// ---------------------------------------------------------------------------
// ABILITIES — active panic buttons during a wave. Timing beats panic.
// ---------------------------------------------------------------------------

export const ABILITIES = [
  {
    id: 'missile', name: 'Grave Missile', kind: 'missile', cooldown: 35,
    radius: 155, damage: 230,
    desc: 'One heavy missile where you tap. The reliable lane-saver.',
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
  // Weapon unlocks (11)
  {
    id: 'unlock_tesla', name: 'Tesla Spire', max: 1, baseCost: 60, growth: 1,
    desc: 'Unlock the Tesla Spire turret forever.', perLevel: { 'unlockWeapon:tesla': 1 },
  },
  {
    id: 'unlock_rail', name: 'Widow Rail', max: 1, baseCost: 90, growth: 1,
    desc: 'Unlock the Widow Rail turret forever.', perLevel: { 'unlockWeapon:rail': 1 },
  },
  {
    id: 'unlock_nova', name: 'Soul Nova', max: 1, baseCost: 140, growth: 1,
    desc: 'Unlock the Soul Nova turret forever.', perLevel: { 'unlockWeapon:nova': 1 },
  },
  {
    id: 'unlock_hydro', name: 'Tidal Sweeper', max: 1, baseCost: 65, growth: 1,
    desc: 'Unlock the Tidal Sweeper on every map forever.', perLevel: { 'unlockWeapon:hydro_jet': 1 },
  },
  {
    id: 'unlock_torpedo', name: 'Depth Torpedo', max: 1, baseCost: 95, growth: 1,
    desc: 'Unlock the Depth Torpedo on every map forever.', perLevel: { 'unlockWeapon:torpedo': 1 },
  },
  {
    id: 'unlock_magma', name: 'Magma Lobber', max: 1, baseCost: 110, growth: 1,
    desc: 'Unlock the Magma Lobber on every map forever.', perLevel: { 'unlockWeapon:magma': 1 },
  },
  {
    id: 'unlock_flak', name: 'Iron Flak', max: 1, baseCost: 75, growth: 1,
    desc: 'Unlock the Iron Flak tracking cannon forever.', perLevel: { 'unlockWeapon:flak': 1 },
  },
  {
    id: 'unlock_blowdart', name: 'Venom Spitter', max: 1, baseCost: 45, growth: 1,
    desc: 'Unlock the Venom Spitter on every map forever.', perLevel: { 'unlockWeapon:blowdart': 1 },
  },
  {
    id: 'unlock_cryo', name: 'Glacier Lance', max: 1, baseCost: 95, growth: 1,
    desc: 'Unlock the Glacier Lance on every map forever.', perLevel: { 'unlockWeapon:cryo_lance': 1 },
  },
  {
    id: 'unlock_scatter', name: 'Dune Scattergun', max: 1, baseCost: 60, growth: 1,
    desc: 'Unlock the Dune Scattergun on every map forever.', perLevel: { 'unlockWeapon:scatter': 1 },
  },
  {
    id: 'unlock_quake', name: 'Seismic Slammer', max: 1, baseCost: 125, growth: 1,
    desc: 'Unlock the Seismic Slammer turret forever.', perLevel: { 'unlockWeapon:quake': 1 },
  },

  // Economy & garrison (11 legacy)
  {
    id: 'war_chest', name: 'War Chest', max: 5, baseCost: 40, growth: 1.6,
    desc: '+25 starting coins on every map.', perLevel: { startCoins: 60 },
  },
  {
    id: 'gate_reinforcement', name: 'Gate Reinforcement', max: 5, baseCost: 40, growth: 1.6,
    desc: '+10 Keep health on every map (100 base).', perLevel: { health: 10 },
  },
  {
    id: 'sharpened_bone', name: 'Sharpened Bone', max: 8, baseCost: 50, growth: 1.55,
    desc: 'All turrets deal +6% damage.', perLevel: { damagePct: 6 },
  },
  {
    id: 'quick_hands', name: 'Quick Hands', max: 8, baseCost: 50, growth: 1.55,
    desc: 'All turrets fire +4% faster.', perLevel: { ratePct: 4 },
  },
  {
    id: 'tall_towers', name: 'Tall Towers', max: 5, baseCost: 55, growth: 1.6,
    desc: 'All turrets gain +3% range.', perLevel: { rangePct: 3 },
  },
  {
    id: 'grave_robber', name: 'Grave Robber', max: 6, baseCost: 45, growth: 1.6,
    desc: 'Kills pay +8% more coins.', perLevel: { coinPct: 8 },
  },
  {
    id: 'eager_spirits', name: 'Eager Spirits', max: 5, baseCost: 50, growth: 1.6,
    desc: 'Abilities recharge 6% faster.', perLevel: { abilityCdPct: 6 },
  },
  {
    id: 'scrap_dealer', name: 'Scrap Dealer', max: 4, baseCost: 35, growth: 1.5,
    desc: 'Selling a turret refunds +5% more of its cost.', perLevel: { sellPct: 5 },
  },
  {
    id: 'coin_hoard', name: 'Coin Hoard', max: 5, baseCost: 60, growth: 1.65,
    desc: 'Earn 2% interest on unspent coins after each wave.', perLevel: { interestPct: 2 },
  },
  {
    id: 'war_garrisons', name: 'War Garrisons', max: 5, baseCost: 55, growth: 1.75,
    desc: '+1 starting weapon spot on every run.', perLevel: { startSpots: 1 },
  },
  {
    id: 'starting_arsenal', name: 'Starting Arsenal', max: 2, baseCost: 110, growth: 2.0,
    desc: 'Start runs with +1 extra weapon type.', perLevel: { startWeapons: 1 },
  },
  {
    id: 'draft_rerolls', name: 'Draft Rerolls', max: 3, baseCost: 70, growth: 1.8,
    desc: '+1 free draft reroll per run.', perLevel: { draftRerolls: 1 },
  },
  {
    id: 'soul_harvester', name: 'Soul Harvester', max: 6, baseCost: 45, growth: 1.55,
    desc: 'Earn +15% more Fangs from every run, win or lose.', perLevel: { metaPct: 15 },
  },

  // Expansion mastery upgrades (10)
  {
    id: 'biome_mastery', name: 'Map Mastery', max: 5, baseCost: 50, growth: 1.6,
    desc: 'Biome-matched turrets deal +10% extra damage per level.', perLevel: { biomeBonusPct: 10 },
  },
  {
    id: 'trap_engineering', name: 'Deep Excavation', max: 5, baseCost: 40, growth: 1.55,
    desc: 'Pit, whirlpool, and briar traps hold +8 more foes.', perLevel: { trapCapBonus: 8 },
  },
  {
    id: 'critical_strikes', name: 'Vital Strikes', max: 6, baseCost: 55, growth: 1.6,
    desc: '+5% chance for turret hits to deal double damage.', perLevel: { critChancePct: 5 },
  },
  {
    id: 'armor_breaker', name: 'Armor Breaker', max: 5, baseCost: 55, growth: 1.6,
    desc: 'All hits ignore 1 point of enemy armor per level.', perLevel: { armorPen: 1 },
  },
  {
    id: 'blast_radius', name: 'Blast Radius', max: 5, baseCost: 50, growth: 1.6,
    desc: 'Splash and aura radii expand +6% per level.', perLevel: { aoePct: 6 },
  },
  {
    id: 'elemental_potency', name: 'Lingering Scourge', max: 5, baseCost: 45, growth: 1.55,
    desc: 'Burn, venom, acid, and reef DoT deal +12% damage.', perLevel: { dotPct: 12 },
  },
  {
    id: 'ability_power', name: 'Relic Wrath', max: 5, baseCost: 50, growth: 1.6,
    desc: 'Active abilities deal +12% more damage.', perLevel: { abilityDmgPct: 12 },
  },
  {
    id: 'fortified_walls', name: 'Mended Gates', max: 5, baseCost: 45, growth: 1.55,
    desc: 'Restore +6 Keep health after clearing each raid.', perLevel: { waveHeal: 6 },
  },
  {
    id: 'field_forging', name: 'Field Forging', max: 5, baseCost: 55, growth: 1.65,
    desc: 'Turret upgrades and overclocks cost 5% less.', perLevel: { upgradeDiscountPct: 5 },
  },
  {
    id: 'carnage_bounty', name: 'Carnage Bounty', max: 5, baseCost: 45, growth: 1.6,
    desc: 'Kill streak bounties pay +15% more coins.', perLevel: { streakBonusPct: 15 },
  },
];

// ---------------------------------------------------------------------------
// Wave plans — biome-specific hordes with brutal incremental progression
// ---------------------------------------------------------------------------

const BIOME_MIX = {
  graveyard: {
    skeleton: 0.52, runner: 0.16, armored: 0.09, bomber: 0.05, brute: 0.012,
    shield: 0.06, necro: 0.03, ghost: 0.06, direwolf: 0.055,
  },
  undersea: {
    drowned: 0.42, reef_skitter: 0.19, coral_crab: 0.15, jelly_wisp: 0.10,
    skeleton: 0.06, brute: 0.04, bomber: 0.04,
  },
  volcano: {
    skeleton: 0.24, ash_imp: 0.28, magma_golem: 0.15, obsidian_guard: 0.14,
    bomber: 0.08, brute: 0.06, armored: 0.05,
  },
  tundra: {
    frost_walker: 0.36, skeleton: 0.22, direwolf: 0.16, yeti_brute: 0.12,
    runner: 0.08, ghost: 0.06,
  },
  jungle: {
    goblin_raider: 0.38, skeleton: 0.20, swamp_shaman: 0.12, runner: 0.10,
    armored: 0.08, bomber: 0.06, brute: 0.06,
  },
  desert: {
    scarab_swarm: 0.34, skeleton: 0.24, armored: 0.12, shield: 0.10,
    runner: 0.08, ghost: 0.06, brute: 0.06,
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

/**
 * Plan one raid (scales indefinitely — no campaign wave cap).
 */
export function wavePlan(map, raid) {
  const m = resolveMap(map);
  const tier = DIFF_TIER[m.difficulty] ?? 0;
  const r = Math.max(1, Math.floor(raid) || 1);

  // Jam-packed river hordes: ~3.5x bodies vs the old trickle, each far weaker
  // and worth far less, so total raid HP pool and coin income stay in the
  // same band while the channel visually fills shoulder-to-shoulder.
  // Incremental-roguelike curve (user: tough, each raid considerably
  // harder): raid 1 is clearable-but-bloody with 5 weak weapons, then
  // count/HP/speed/elites all climb steeply; growth comes from the
  // after-raid draft + automatic +1 spot, not base weapon power.
  const total = Math.min(90000, Math.round(1750 * Math.pow(1.145, r - 1) * (1 + tier * 0.12)));
  // Spawn window ~24s so RAID_PHASES (lull/surge/elite/final, keyed to
  // spawned fraction) actually pace the raid instead of flashing past in
  // the first seconds; river still builds to a solid mass via travel time.
  const interval = 24 / total;
  const hpMul = (0.52 + (r - 1) * 0.07 + Math.max(0, r - 6) ** 2 * 0.085) * (1 + tier * 0.3);
  const rewardMul = 0.055 * Math.pow(0.94, r - 1);
  const speedMul = Math.min(2.35, 1.62 + (r - 1) * 0.035 + tier * 0.03);
  const armorBonus = Math.floor(Math.max(0, r - 1) / 3) + Math.floor(tier / 2);
  const eliteChance = r < 2 ? 0.015 : Math.min(0.30, 0.04 + (r - 2) * 0.022 + tier * 0.02);

  const boss = r % 5 === 0 ? Math.min(4, Math.floor(r / 5)) : 0;
  const bossHpMul = (0.68 + (r - 1) * 0.30 + Math.max(0, r - 4) ** 2 * 0.14) * (1 + tier * 0.3) * (1 + Math.max(0, Math.floor(r / 5) - 1) * 0.45);
  const bossId = m.bossId || 'grave_king';
  // Mini-boss: first at raid 3, then every non-boss raid, recurring
  // stronger (count + HP grow). Always embedded in an escort swarm.
  const miniBoss = (r >= 3 && !boss) ? Math.min(3, 1 + Math.floor((r - 3) / 4)) : 0;
  const miniHpMul = bossHpMul * 0.26;

  const mixTable = BIOME_MIX[m.biome] || BIOME_MIX.graveyard;
  const effectiveWave = r + tier * 2;
  const mix = [];
  let weightSum = 0;
  for (const e of ENEMIES) {
    const share = mixTable[e.id];
    if (!share || effectiveWave < e.fromWave) continue;
    const ramp = Math.min(1, (effectiveWave - e.fromWave + 2) / 3.5);
    const weight = share * ramp;
    mix.push({ enemy: e.id, weight });
    weightSum += weight;
  }
  if (weightSum > 0) {
    for (const entry of mix) entry.weight /= weightSum;
  } else {
    mix.push({ enemy: 'skeleton', weight: 1 });
  }

  const event = boss ? 'boss' : (r % 4 === 3 ? 'elite-surge' : (r % 3 === 2 ? 'golden-rush' : null));
  return { total, interval, mix, hpMul, bossHpMul, rewardMul, speedMul, armorBonus, eliteChance, boss, bossId, miniBoss, miniHpMul, event };
}

// ---------------------------------------------------------------------------
// RAID_PHASES — waves-within-raid pacing (lull -> surge -> elite spike -> final)
// Keeps total enemy count & HP curve intact while creating clear tension peaks.
// ---------------------------------------------------------------------------

export const RAID_PHASES = [
  { id: 'opening', start: 0.00, end: 0.22, rateMul: 1.00, eliteMul: 0.90, bias: null,     label: '',             tone: 'calm' },
  { id: 'lull1',   start: 0.22, end: 0.30, rateMul: 0.45, eliteMul: 0.60, bias: null,     label: 'LULL',         tone: 'lull' },
  { id: 'surge1',  start: 0.30, end: 0.56, rateMul: 1.55, eliteMul: 1.15, bias: 'swarm',  label: 'SURGE!',       tone: 'surge' },
  { id: 'lull2',   start: 0.56, end: 0.63, rateMul: 0.42, eliteMul: 0.70, bias: null,     label: 'LULL',         tone: 'lull' },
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
// Turret upgrading (levels 1..5) & Tier-6 Overclock ('power' | 'rapid')
// ---------------------------------------------------------------------------

function resolveWeapon(weapon) {
  if (weapon && typeof weapon === 'object') return weapon;
  return WEAPONS.find((w) => w.id === weapon) || WEAPONS[0];
}

/**
 * Stats for a turret at a level with optional Lv 5 overclock specialization.
 * Accepts a weapon object or id.
 */
export function turretStats(weapon, level, spec = null) {
  const base = resolveWeapon(weapon);
  const lvl = Math.min(5, Math.max(1, Math.floor(level) || 1));
  const n = lvl - 1;
  const stats = {
    ...base,
    level: lvl,
    spec: spec || null,
    // Base weapons start weak (0.85x); levels/draft carry the growth.
    damage: base.damage * 0.85 * Math.pow(1.52, n),
    range: base.range * Math.pow(1.06, n),
    rate: base.rate * Math.pow(1.12, n),
    aoe: base.aoe ? base.aoe * Math.pow(1.1, n) : 0,
    slow: base.slow ? Math.min(0.85, base.slow + 0.04 * n) : 0,
    slowDur: base.slowDur ? base.slowDur * Math.pow(1.15, n) : 0,
    dot: base.dot ? base.dot * 0.85 * Math.pow(1.52, n) : 0,
    chain: base.chain ? base.chain + Math.floor(n / 2) + (lvl === 5 ? 1 : 0) : 0,
    pierce: base.pierce ? base.pierce + (lvl >= 3 ? 1 : 0) + (lvl >= 5 ? 2 : 0) : 0,
    sweep: (base.sweep || 0) * Math.pow(1.08, n),
  };
  if (spec === 'power') {
    stats.damage *= 1.45;
    if (stats.aoe > 0) stats.aoe *= 1.2;
    if (stats.pierce > 0) stats.pierce += 2;
    if (stats.chain > 0) stats.chain += 2;
    if (stats.dot > 0) stats.dot *= 1.35;
  } else if (spec === 'rapid') {
    stats.rate *= 1.42;
    stats.range *= 1.18;
  }
  return stats;
}

/** Cost to upgrade from `level` to `level + 1`. Infinity at max level (5). */
export function upgradeCost(weapon, level) {
  const base = resolveWeapon(weapon);
  const lvl = Math.floor(level) || 1;
  if (lvl >= 5) return Infinity;
  return Math.round(base.cost * 0.9 * Math.pow(1.55, lvl - 1));
}

/** Cost to apply a Level 5 Overclock specialization ('power' | 'rapid'). */
export function overclockCost(weapon) {
  return Math.round(resolveWeapon(weapon).cost * 4.2);
}

// ---------------------------------------------------------------------------
// ECONOMY — centralized payout & refund tuning (single source of truth).
// ---------------------------------------------------------------------------

export const ECONOMY = {
  waveClearBase: 70,
  waveClearPerWave: 26,
  baseInterest: 0.06,
  baseSellPct: 0.75,
  bossBonus: 180,
  streakBonuses: { 250: 5, 500: 8, 1000: 12, 2000: 18, 3500: 25 },
  streakRepeatStart: 3500,
  streakRepeatEvery: 1500,
  streakRepeatBonus: 18,
  waveFangsBase: 8,
  waveFangsPerWave: 3,
  victoryFangs: 75,
  lossFangsBase: 14,
  lossFangsPerWave: 6,
  lossFangsPerKill: 0.12,
  supplyBase: 110,
  supplyPerWave: 35,
  supplyMaxPerRun: 2,
  reviveHpPct: 0.5,
  perkWaves: [2, 4, 6, 8],
};

// ---------------------------------------------------------------------------
// ELITE_MODS — escalating champion modifiers spawned from Wave 3+
// ---------------------------------------------------------------------------

export const ELITE_MODS = [
  {
    id: 'juggernaut', name: 'Ironclad', minWave: 2, weight: 0.45,
    hpMul: 3.2, speedMul: 0.92, armorAdd: 2, scaleMul: 1.2,
    rewardMul: 3.2, ringColor: '#c8a14a', tint: 0xd9c28a,
  },
  {
    id: 'frenzy', name: 'Frenzied', minWave: 2, weight: 0.35,
    hpMul: 2.2, speedMul: 1.34, armorAdd: 0, scaleMul: 1.06,
    rewardMul: 2.6, ringColor: '#c95b42', tint: 0xf09d82,
  },
  {
    id: 'warlord', name: 'Warlord', minWave: 4, weight: 0.20,
    hpMul: 4.2, speedMul: 1.04, armorAdd: 3, scaleMul: 1.3,
    rewardMul: 5.0, ringColor: '#e8c456', tint: 0xf7e396,
  },
];

// ---------------------------------------------------------------------------
// RUN_CONFIG — core roguelike run parameters
// ---------------------------------------------------------------------------

export const RUN_CONFIG = {
  startWeapons: ['ballista', 'cannon'],
  startAbilities: ['missile'],
  startSpots: 5,
  maxSpotsCap: 24,
  startRerolls: 1,
  skipCoinsBase: 40,
  skipCoinsPerRaid: 15,
  maxAliveEnemies: 3400,
};

// ---------------------------------------------------------------------------
// RELICS — 14 build-defining roguelike relics (RUN_PERKS kept as alias)
// ---------------------------------------------------------------------------

export const RELICS = [
  { id: 'chain_spark', name: 'Arc Coil', icon: 'lightning', tag: 'OFFENSE', desc: 'Every 4th turret hit arcs lightning to 1 nearby foe for 55% damage.', fx: { chainSpark: 1 } },
  { id: 'volatile_burn', name: 'Pyre Ash', icon: 'flame', tag: 'OFFENSE', desc: 'Burning foes explode on death for AoE fire damage.', fx: { volatileBurn: 1 } },
  { id: 'necro_banner', name: 'Goblin Banner', icon: 'banner', tag: 'TACTICS', desc: 'Every 6th kill raises an allied goblin marching back to burst.', fx: { necroBanner: 1 } },
  { id: 'cliff_ricochet', name: 'Cliff Ricochet', icon: 'ricochet', tag: 'OFFENSE', desc: 'Projectiles ricochet off mesa walls once for +20% damage.', fx: { cliffRicochet: 1 } },
  { id: 'blood_ledger', name: 'Blood Ledger', icon: 'ledger', tag: 'ECONOMY', desc: '+45% coins from kills & clears, but leaks deal +1 Keep damage.', fx: { coinPct: 0.45, bloodLedger: 1 } },
  { id: 'frost_shatter', name: 'Rime Shatter', icon: 'frost', tag: 'OFFENSE', desc: 'Slowed or stunned enemies take +35% damage from all hits.', fx: { frostShatter: 1 } },
  { id: 'executioner', name: "Headsman's Mark", icon: 'skull', tag: 'OFFENSE', desc: 'Elites and bosses below 50% HP take +45% damage.', fx: { executioner: 1 } },
  { id: 'gold_interest', name: 'Iron Vault', icon: 'coin', tag: 'ECONOMY', desc: 'Earn +8% extra interest on unspent coins after every raid.', fx: { interestPct: 0.08 } },
  { id: 'lucky_dice', name: 'Goblin Dice', icon: 'dice', tag: 'TACTICS', desc: '+1 draft reroll per run and +10% crit chance.', fx: { draftRerolls: 1, critChancePct: 0.10 } },
  { id: 'vampiric_keep', name: 'Siphon Gate', icon: 'heart', tag: 'DEFENSE', desc: 'Every 120 kills restores +1 Keep HP (up to max).', fx: { vampiricKeep: 1 } },
  { id: 'overcharge_bolts', name: 'Overcharge Bolts', icon: 'bolt', tag: 'OFFENSE', desc: 'All turrets deal +22% damage and ignore +1 enemy armor.', fx: { damagePct: 0.22, armorPen: 1 } },
  { id: 'rapid_gears', name: 'Rapid Gears', icon: 'gear', tag: 'OFFENSE', desc: 'All turrets fire +18% faster.', fx: { ratePct: 0.18 } },
  { id: 'long_optics', name: 'Brass Optics', icon: 'optics', tag: 'TACTICS', desc: 'All turrets gain +15% range and +12% blast radius.', fx: { rangePct: 0.15, aoePct: 0.12 } },
  { id: 'ability_surge', name: 'Relic Surge', icon: 'surge', tag: 'TACTICS', desc: 'Abilities recharge 22% faster and deal +25% damage.', fx: { abilityCdPct: 0.22, abilityDmgPct: 0.25 } },
];

export const RUN_PERKS = RELICS;

// Weapon evolutions unlock at turret Lv3 (starter weapons + close kin).
export const WEAPON_EVOLUTIONS = {
  ballista: { name: 'Triple Bolt', desc: 'Lv3: fires 3 piercing bolts in a fan.' },
  cannon: { name: 'Cluster Bombs', desc: 'Lv3: shells burst into 4 mini-blasts.' },
  frost: { name: 'Deep Freeze', desc: 'Lv3: deeper slow, frost shatters for bonus damage.' },
  gatling: { name: 'Twin Stream', desc: 'Lv3: twin barrels, double tracers.' },
  harpoon: { name: 'Chain Harpoon', desc: 'Lv3: pierces +3, drags the river back harder.' },
  tesla: { name: 'Storm Crown', desc: 'Lv3: +2 chain jumps, arcs fork visibly.' },
  flamer: { name: 'Inferno Cone', desc: 'Lv3: wider cone, burning ground lasts longer.' },
  mortar: { name: 'Cluster Mortar', desc: 'Lv3: shells burst into 4 mini-blasts.' },
};
// Relic combo synergies: owning both activates the bonus (shown in draft).
export const RELIC_SYNERGIES = [
  { pair: ['frost_shatter', 'volatile_burn'], name: 'Shatterfire', desc: 'Shatterfire: +15% damage, slowed foes burn harder.', fx: { damagePct: 0.15, dotPct: 0.3 } },
  { pair: ['chain_spark', 'ability_surge'], name: 'Storm Engine', desc: 'Storm Engine: abilities +20% damage, recharge faster.', fx: { abilityDmgPct: 0.2, abilityCdPct: 0.12 } },
  { pair: ['overcharge_bolts', 'rapid_gears'], name: 'War Machine', desc: 'War Machine: +12% damage and +10% fire rate.', fx: { damagePct: 0.12, ratePct: 0.10 } },
  { pair: ['necro_banner', 'vampiric_keep'], name: 'Undying Court', desc: 'Undying Court: +10 Keep HP, kills feed the gate.', fx: { health: 10 } },
  { pair: ['blood_ledger', 'gold_interest'], name: 'Golden Ledger', desc: 'Golden Ledger: +20% coins from everything.', fx: { coinPct: 0.20 } },
  { pair: ['executioner', 'lucky_dice'], name: 'Loaded Execution', desc: 'Loaded Execution: +10% crit chance.', fx: { critChancePct: 0.10 } },
];


// ---------------------------------------------------------------------------
// DRAFT GENERATOR — 3 distinct roguelike reward cards after every raid clear
// ---------------------------------------------------------------------------

const DRAFT_COLORS = {
  new_weapon: '#57a85d',
  add_spot: '#e8b84b',
  weapon_upgrade: '#4f94b8',
  relic: '#b8764a',
  ability: '#7d6bb3',
  economy: '#c9a24b',
};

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
    weight: amount > 1 ? 1.4 : 2.1,
    immediate: true,
  };
}

// ---------------------------------------------------------------------------
// DRAFT RARITY TIERS & WEIGHTED ROLLS (common / rare / epic / legendary)
// ---------------------------------------------------------------------------

export const DRAFT_RARITY_ODDS = {
  early: { common: 0.58, rare: 0.30, epic: 0.10, legendary: 0.02 }, // Raid 1-2
  mid:   { common: 0.48, rare: 0.32, epic: 0.15, legendary: 0.05 }, // Raid 3-5
  late:  { common: 0.38, rare: 0.34, epic: 0.20, legendary: 0.08 }, // Raid 6+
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

export function rollDraftRarity(raid, rng = Math.random) {
  const odds = draftRarityOddsFor(raid);
  const roll = rng();
  if (roll < odds.legendary) return 'legendary';
  if (roll < odds.legendary + odds.epic) return 'epic';
  if (roll < odds.legendary + odds.epic + odds.rare) return 'rare';
  return 'common';
}

function applyRarityToCard(card, rarity, raid, remainingSpots = 4) {
  const out = { ...card, payload: { ...(card.payload || {}) }, rarity };
  const mult = DRAFT_RARITY_SCALE[rarity] || 1;
  const p = out.payload;
  const bonusCoins = rarity === 'legendary' ? (95 + raid * 22) : rarity === 'epic' ? (45 + raid * 10) : 0;

  if (out.category === 'add_spot') {
    const amt = (rarity === 'legendary' || rarity === 'epic') && remainingSpots >= 2 ? 2 : 1;
    p.amount = amt;
    if (rarity === 'legendary') p.coins = bonusCoins;
    out.title = `+${amt} Weapon Spot${amt > 1 ? 's' : ''}`;
    out.subtitle = rarity === 'legendary'
      ? `Legendary Expansion · +${bonusCoins}c`
      : amt > 1 ? 'Major Expansion' : 'Expansion';
    out.desc = `Place up to ${amt} more weapon${amt > 1 ? 's' : ''} free on any mesa top${p.coins ? ` and gain +${p.coins}c` : ''}.`;
  } else if (out.category === 'new_weapon') {
    if (bonusCoins > 0) {
      p.coins = bonusCoins;
      out.subtitle = `${out.subtitle} · +${bonusCoins}c`;
    }
    if (rarity === 'legendary') {
      p.mod = { dmgMul: 1.25, rateMul: 1.12 };
      out.desc = `${out.desc} Legendary blueprint: +25% DMG & +12% Rate.`;
    } else if (rarity === 'epic') {
      p.mod = { dmgMul: 1.14 };
      out.desc = `${out.desc} Epic blueprint: +14% DMG.`;
    }
  } else if (out.category === 'weapon_upgrade') {
    if (p.levelUpAll) {
      const inc = rarity === 'legendary' ? 2 : 1;
      p.levelUpAll = inc;
      if (rarity === 'epic' || rarity === 'legendary') {
        p.mod = { dmgMul: rarity === 'legendary' ? 1.18 : 1.12 };
      }
      out.subtitle = `+${inc} Lv All${p.mod ? ` · +${Math.round((p.mod.dmgMul - 1) * 100)}% DMG` : ''}`;
      out.desc = `Upgrade every placed ${out.title.replace(' Promotion', '')} by +${inc} level${inc > 1 ? 's' : ''} for free${p.mod ? ` and +${Math.round((p.mod.dmgMul - 1) * 100)}% damage` : ''}.`;
    } else if (p.addCap) {
      const capAdd = rarity === 'legendary' ? 2 : 1;
      const ratePct = Math.round(12 * mult);
      p.addCap = capAdd;
      p.mod = { rateMul: 1 + ratePct / 100 };
      out.subtitle = `+${capAdd} Cap · +${ratePct}% Rate`;
      out.desc = `Raise cap by +${capAdd} and boost fire rate +${ratePct}%.`;
    } else if (p.mod) {
      const m = { ...p.mod };
      const parts = [];
      if (m.dmgMul) {
        const pct = Math.round((m.dmgMul - 1) * 100 * mult);
        m.dmgMul = 1 + pct / 100;
        parts.push(`+${pct}% DMG`);
      }
      if (m.rateMul) {
        const pct = Math.round((m.rateMul - 1) * 100 * mult);
        m.rateMul = 1 + pct / 100;
        parts.push(`+${pct}% Rate`);
      }
      if (m.splash) {
        const pct = Math.round((m.splash - 1) * 100 * mult);
        m.splash = 1 + pct / 100;
        parts.push(`+${pct}% Blast`);
      }
      if (m.chain) {
        m.chain = rarity === 'legendary' ? m.chain + 1 : m.chain;
        parts.push(`+${m.chain} Chain`);
      }
      if (m.slow) {
        m.slow = Math.min(0.25, Math.round(m.slow * mult * 100) / 100);
        parts.push(`+${Math.round(m.slow * 100)}% Slow`);
      }
      p.mod = m;
      out.subtitle = parts.join(' · ');
      out.desc = `Enhanced retrofit: ${parts.join(', ')} for this weapon type.`;
    }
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
        ? `Gain ${p.coins} coins and recharge all active abilities now.`
        : `Claim ${p.coins} coins immediately for upgrades.`;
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
  const prevIds = new Set(ctx.prevCardIds || []);
  const turretCounts = ctx.turretCounts || {};

  const pool = [];
  const weaponEntries = [];
  let spotOneEntry = null;
  const spotEntries = [];

  // 1. New unowned weapons (biome-matching weighted higher)
  for (const w of WEAPONS) {
    if (ownedWeapons.has(w.id)) continue;
    const weight = w.biome === mapBiome ? 3.0 : (w.biome === null ? 1.6 : 1.0);
    const entry = {
      card: {
        id: `new_weapon_${w.id}`,
        category: 'new_weapon',
        tag: 'WEAPON',
        title: w.name,
        subtitle: `${weaponRole(w).tag} · FREE placement`,
        desc: `${weaponRole(w).explain} ${weaponStatLine(w)}${WEAPON_EVOLUTIONS[w.id] ? ' ' + WEAPON_EVOLUTIONS[w.id].desc : ''}`,
        synergy: w.aoe ? 'Synergy: SLOW before it packs the river tighter.' : w.pierce ? 'Synergy: aim down the longest straight.' : w.slow ? 'Synergy: place before BLAST/SHRED kill zones.' : w.chain ? 'Synergy: dense forks and merges.' : 'Synergy: cover a fork your other guns miss.',
        rarity: w.cost >= 95 ? 'rare' : 'common',
        iconKey: w.id,
        color: DRAFT_COLORS.new_weapon,
        payload: { weaponId: w.id },
      },
      weight,
      immediate: false,
    };
    weaponEntries.push(entry);
    pool.push(entry);
  }

  // 2. Shared spot expansion (never offered at or above maxSpotsCap)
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

  // 3. Weapon upgrades for owned weapons (cap+rate / free level-up all / type mod)
  for (const wid of ownedWeapons) {
    const w = WEAPONS.find((item) => item.id === wid);
    if (!w) continue;
    const placed = turretCounts[wid] || 0;

    pool.push({
      card: {
        id: `upg_cap_${wid}`,
        category: 'weapon_upgrade',
        tag: 'UPGRADE',
        title: `${w.shortName} Garrison`,
        subtitle: '+1 Cap · +12% Rate',
        desc: `Raise ${w.name} cap by +1 and boost fire rate +12%.`,
        rarity: 'common',
        iconKey: wid,
        color: DRAFT_COLORS.weapon_upgrade,
        payload: { weaponId: wid, addCap: 1, mod: { rateMul: 1.12 } },
      },
      weight: 1.25,
      immediate: true,
    });

    if (placed > 0) {
      pool.push({
        card: {
          id: `upg_lvl_${wid}`,
          category: 'weapon_upgrade',
          tag: 'UPGRADE',
          title: `${w.shortName} Promotion`,
          subtitle: `${placed} Placed +1 Lv`,
          desc: `Upgrade every placed ${w.name} by +1 level for free (max Lv 5).`,
          rarity: 'rare',
          iconKey: wid,
          color: DRAFT_COLORS.weapon_upgrade,
          payload: { weaponId: wid, levelUpAll: 1 },
        },
        weight: 1.85,
        immediate: true,
      });
    }

    let mod;
    let subtitle;
    let desc;
    if (w.aoe > 0) {
      mod = { dmgMul: 1.28, splash: 1.22 };
      subtitle = '+28% DMG · +22% Blast';
      desc = `Enhance ${w.name} with +28% damage and +22% blast radius.`;
    } else if (w.chain > 0) {
      mod = { dmgMul: 1.24, chain: 1 };
      subtitle = '+24% DMG · +1 Chain';
      desc = `Enhance ${w.name} with +24% damage and +1 chain jump.`;
    } else if (w.slow > 0) {
      mod = { rateMul: 1.22, slow: 0.10 };
      subtitle = '+22% Rate · +10% Slow';
      desc = `Enhance ${w.name} with +22% fire rate and +10% deeper slow.`;
    } else {
      mod = { dmgMul: 1.34, rateMul: 1.10 };
      subtitle = '+34% DMG · +10% Rate';
      desc = `Enhance ${w.name} with +34% damage and +10% fire rate.`;
    }
    pool.push({
      card: {
        id: `upg_mod_${wid}`,
        category: 'weapon_upgrade',
        tag: 'UPGRADE',
        title: `${w.shortName} Retrofit`,
        subtitle,
        desc,
        rarity: 'rare',
        iconKey: wid,
        color: DRAFT_COLORS.weapon_upgrade,
        payload: { weaponId: wid, mod },
      },
      weight: placed > 0 ? 1.55 : 0.95,
      immediate: true,
    });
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
        synergy: (() => { const syn = RELIC_SYNERGIES.find(x => x.pair.includes(r.id) && x.pair.some(id => id !== r.id && ownedRelics.has(id))); return syn ? `★ SYNERGY — ${syn.desc}` : null; })(),
        rarity: EPIC_RELICS.has(r.id) ? 'epic' : 'rare',
        iconKey: r.icon,
        color: DRAFT_COLORS.relic,
        payload: { relicId: r.id },
      },
      weight: 1.6,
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
        weight: raid >= 2 ? 1.7 : 0.9,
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
        weight: 0.95,
        immediate: true,
      });
    }
  }

  // 6. Economy cards (max 1 per draft)
  const coinAmt = 110 + raid * 25;
  pool.push({
    card: {
      id: 'econ_coins',
      category: 'economy',
      tag: 'ECONOMY',
      title: 'War Chest',
      subtitle: `+${coinAmt} Coins`,
      desc: `Claim ${coinAmt} coins immediately for builds and upgrades.`,
      rarity: 'common',
      iconKey: 'coin',
      color: DRAFT_COLORS.economy,
      payload: { coins: coinAmt },
    },
    weight: 1.15,
    immediate: true,
  });

  pool.push({
    card: {
      id: 'econ_keep',
      category: 'economy',
      tag: 'ECONOMY',
      title: 'Masonry Crew',
      subtitle: '+10 Max HP · Heal 25',
      desc: 'Fortify the Keep: +10 max HP and repair 25 HP immediately.',
      rarity: 'common',
      iconKey: 'heart',
      color: DRAFT_COLORS.economy,
      payload: { heal: 25, maxHp: 10 },
    },
    weight: 0.95,
    immediate: true,
  });

  const surgeCoins = 75 + raid * 15;
  pool.push({
    card: {
      id: 'econ_surge',
      category: 'economy',
      tag: 'ECONOMY',
      title: 'Arcane Cache',
      subtitle: `+${surgeCoins}c · Reset CDs`,
      desc: `Gain ${surgeCoins} coins and recharge all active abilities now.`,
      rarity: 'rare',
      iconKey: 'surge',
      color: DRAFT_COLORS.economy,
      payload: { coins: surgeCoins, chargeAbilities: true },
    },
    weight: 0.85,
    immediate: true,
  });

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

  const candidatesFor = (list, allowPrev, allowDupCat, limitRepeatCats = true) =>
    list.filter((e) => {
      const { id, category } = e.card;
      if (usedIds.has(id)) return false;
      if (category === 'economy' && (catCounts.economy || 0) >= 1) return false;
      if (category === 'add_spot' && (catCounts.add_spot || 0) >= 1) return false;
      if (!allowPrev && prevIds.has(id)) return false;
      if (!allowDupCat && (catCounts[category] || 0) >= 1) return false;
      if (limitRepeatCats && category === 'new_weapon' && (catCounts.new_weapon || 0) >= 1) return false;
      return true;
    });

  // Raid 1 clear guarantees BOTH a new_weapon AND +1 Weapon Spot
  if (raid === 1) {
    if (weaponEntries.length > 0) {
      const freshWeapons = weaponEntries.filter((e) => !prevIds.has(e.card.id));
      const choice = pickWeightedEntry(freshWeapons.length ? freshWeapons : weaponEntries, rng);
      addEntry(choice);
    }
    if (spotOneEntry) addEntry(spotOneEntry);
  } else if (!ctx.seenSpotCard && raid <= 3 && spotEntries.length > 0) {
    const freshSpots = spotEntries.filter((e) => !prevIds.has(e.card.id));
    const choice = pickWeightedEntry(freshSpots.length ? freshSpots : spotEntries, rng);
    addEntry(choice);
  }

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

  // Ensure at least 1 card is immediately usable right now
  if (picked.length > 0 && !picked.some((e) => e.immediate)) {
    const immPool = pool.filter(
      (e) => e.immediate && !usedIds.has(e.card.id)
        && (e.card.category !== 'economy' || (catCounts.economy || 0) < 1)
        && (e.card.category !== 'add_spot' || (catCounts.add_spot || 0) < 1)
    );
    const immFresh = immPool.filter((e) => !prevIds.has(e.card.id));
    const replacement = pickWeightedEntry(immFresh.length ? immFresh : immPool, rng);
    if (replacement) picked[picked.length - 1] = replacement;
  }

  // Shuffle presentation order using rng
  for (let i = picked.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = picked[i];
    picked[i] = picked[j];
    picked[j] = tmp;
  }

  return picked.map((e) => {
    const rolled = rollDraftRarity(raid, rng);
    const baseRank = { common: 0, rare: 1, epic: 2, legendary: 3 }[e.card.rarity] || 0;
    const rollRank = { common: 0, rare: 1, epic: 2, legendary: 3 }[rolled] || 0;
    // Epic relics stay at least rare, and rolled rarity can promote up to legendary
    const finalRarity = e.card.category === 'relic' && baseRank >= 2 && rollRank === 0
      ? 'rare'
      : rolled;
    return applyRarityToCard(e.card, finalRarity, raid, remainingSpots);
  });
}
