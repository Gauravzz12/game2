import "./style.css";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { GameAudio } from "./audio.js";
import { UPGRADES, ENEMY_CODEX, loadMeta, saveMeta, canBuy, buyUpgrade, upgradeLevel, unlockedTowers, unlockedAbilities, metaBonuses, recordRun } from "./meta.js";

const $ = (id) => document.getElementById(id);
const COLS = 18, ROWS = 26, CELL = 2;
const W2 = COLS * CELL, D2 = ROWS * CELL;
const cellX = (c) => (c + 0.5) * CELL - W2 / 2;
const cellZ = (r) => (r + 0.5) * CELL - D2 / 2;
const audio = new GameAudio();
let meta = loadMeta();
audio.setMuted(!!meta.settings?.muted);
audio.setVolume(meta.settings?.volume ?? 0.8);

const MAPS = [
  { id: "meadow", name: "Green Meadows", icon: "🌳", theme: "meadow", desc: "Gentle bends, first blood. Learn the wall.",
    sky: 0x9fc8e8, fog: 0xb8d4e8, ground: 0x6e9a44, ground2: 0x64903e, path: 0xa8825a, tree: 0x3f7031, trunk: 0x6b4a2f, rock: 0x8d8578, sun: 0xfff2d8,
    way: [[8,-1],[8,4],[3,4],[3,9],[14,9],[14,15],[4,15],[4,20],[9,20],[9,26]] },
  { id: "desert", name: "Scorched Desert", icon: "🏜", theme: "desert", desc: "Long straights. Ballista country.",
    sky: 0xf2d8a8, fog: 0xeed9ae, ground: 0xc2a05e, ground2: 0xb89454, path: 0x9a7a44, tree: 0x5a8a4a, trunk: 0x7a5a34, rock: 0xa8763e, sun: 0xffe8c0,
    way: [[2,-1],[2,7],[15,7],[15,13],[2,13],[2,19],[12,19],[12,26]] },
  { id: "frost", name: "Frozen Fields", icon: "❄️", theme: "frost", desc: "Switchbacks in the snow. Frost sings here.",
    sky: 0xc8dce8, fog: 0xd4e4ee, ground: 0xc4d4de, ground2: 0xb4c6d2, path: 0x8aa2b2, tree: 0x3e6e5a, trunk: 0x5a4230, rock: 0x9ab0be, sun: 0xeef6ff,
    way: [[15,-1],[15,5],[8,5],[8,10],[2,10],[2,16],[10,16],[10,21],[5,21],[5,26]] },
  { id: "swamp", name: "Thorn Swamp", icon: "🌊", theme: "swamp", desc: "The chief's home ground. Hold, or fall.",
    sky: 0x8aa888, fog: 0x9ab498, ground: 0x4e6e4a, ground2: 0x446240, path: 0x6e5a38, tree: 0x2e4e2e, trunk: 0x4a3826, rock: 0x5e6e5a, sun: 0xe8f0d0,
    way: [[5,-1],[5,6],[13,6],[13,11],[5,11],[5,17],[14,17],[14,22],[9,22],[9,26]] },
];
const TOWERS = {
  archer:   { name: "Archer", icon: "🏹", cost: 50, range: 11, dmg: 13, rate: 2.2, desc: "Fast arrows, reliable." },
  cannon:   { name: "Cannon", icon: "💣", cost: 90, range: 10, dmg: 48, rate: 0.55, splash: 3.6, desc: "Splash damage vs packs." },
  ballista: { name: "Ballista", icon: "🎯", cost: 110, range: 16, dmg: 95, rate: 0.45, pierce: 6, desc: "Piercing bolt, huge range." },
  frost:    { name: "Frost Spire", icon: "❄️", cost: 80, range: 9, dmg: 7, rate: 1.4, slow: 0.45, desc: "Slows the horde. Fire loves slowed prey." },
  lightning:{ name: "Storm Coil", icon: "⚡", cost: 130, range: 10.5, dmg: 30, rate: 1.1, chain: 5, desc: "Chain lightning." },
  firemage: { name: "Fire Mage", icon: "🔥", cost: 120, range: 9.5, dmg: 22, rate: 1.3, burn: 16, desc: "Burns; +60% vs slowed." },
  catapult: { name: "Catapult", icon: "🪨", cost: 150, range: 15, dmg: 125, rate: 0.3, splash: 5.4, desc: "Massive boulder splash." },
  goldmine: { name: "Gold Mine", icon: "⛏️", cost: 100, range: 0, dmg: 0, rate: 0, income: 14, desc: "+gold every wave." },
};
const TOWER_ORDER = Object.keys(TOWERS);
const ENEMIES = {
  goblin: { hp: 16, speed: 3.4, leak: 1, gold: 1, scale: 0.72, sound: "death_goblin" },
  grunt:  { hp: 34, speed: 2.2, leak: 1, gold: 2, scale: 1, sound: "death_orc" },
  bomber: { hp: 30, speed: 3.0, leak: 4, gold: 3, scale: 0.9, sound: "explosion" },
  shield: { hp: 125, speed: 1.8, leak: 3, gold: 5, scale: 1.12, armor: 0.55, sound: "death_orc" },
  shaman: { hp: 80, speed: 2.0, leak: 2, gold: 8, scale: 1, sound: "death_orc" },
  warg:   { hp: 65, speed: 4.6, leak: 3, gold: 6, scale: 1.05, sound: "death_goblin" },
  spider: { hp: 110, speed: 2.6, leak: 3, gold: 7, scale: 1.15, sound: "death_goblin" },
  spiderling:{ hp: 14, speed: 3.8, leak: 1, gold: 1, scale: 0.5, sound: "death_goblin" },
  wraith: { hp: 130, speed: 2.4, leak: 4, gold: 10, scale: 1.05, sound: "death_big" },
  ogre:   { hp: 480, speed: 1.35, leak: 9, gold: 18, scale: 1.7, sound: "death_big" },
  chief:  { hp: 3200, speed: 1.05, leak: 30, gold: 160, scale: 2.3, sound: "death_big" },
};
const ABILITIES = {
  meteor:    { name: "Meteor", icon: "☄️", cd: 35, desc: "Tap a spot: huge blast." },
  frostnova: { name: "Frost Nova", icon: "🧊", cd: 45, desc: "Freeze the whole horde." },
  rally:     { name: "Rally Horn", icon: "📯", cd: 50, desc: "Towers +80% speed, 8s." },
};

// ---------- three setup ----------
const canvas = $("gl"), stage = $("stage");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, 0.62, 0.1, 300);
camera.position.set(0, 40, 30);
camera.lookAt(0, 0, -3);
const sun = new THREE.DirectionalLight(0xfff2d8, 2.6);
sun.position.set(18, 34, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -26; sun.shadow.camera.right = 26;
sun.shadow.camera.top = 32; sun.shadow.camera.bottom = -32;
sun.shadow.camera.far = 90;
scene.add(sun, new THREE.HemisphereLight(0xcfe4ff, 0x5a6e42, 1.05));
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.position.y = camera.aspect < 0.55 ? 48 : 40;
  camera.position.z = camera.aspect < 0.55 ? 34 : 30;
  camera.lookAt(0, 0, -3);
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);

// ---------- geometry helpers ----------
function colored(geo, hex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
  const g = geo.clone();
  const m = new THREE.Matrix4()
    .makeRotationFromEuler(new THREE.Euler(rx, ry, rz))
    .premultiply(new THREE.Matrix4().makeTranslation(x, y, z));
  if (s !== 1) g.scale(s, s, s);
  g.applyMatrix4(m);
  const c = new THREE.Color(hex), n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return g;
}
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CONE = new THREE.ConeGeometry(0.5, 1, 7);
const SPH = new THREE.SphereGeometry(0.5, 8, 6);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 9);
function part(geo, hex, sx, sy, sz, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = geo.clone(); g.scale(sx, sy, sz);
  return colored(g, hex, x, y, z, rx, ry, rz);
}
const flatMat = new THREE.MeshLambertMaterial({ vertexColors: true });
function meshOf(parts, shadow = true) {
  const m = new THREE.Mesh(mergeGeometries(parts), flatMat);
  m.castShadow = shadow; m.receiveShadow = true;
  return m;
}

// ---------- enemy models (merged, vertex-colored) ----------
function enemyGeo(type) {
  const skin = 0x5a8a3c, dark = 0x3e6428, cloth = 0x6b4a2f;
  switch (type) {
    case "goblin": case "spiderling": return mergeGeometries([
      part(SPH, 0x8ab84e, .62,.62,.62, 0,.95,0), part(CONE,0x8ab84e,.3,.7,.12, -.42,1.05,0, 0,0,1.1), part(CONE,0x8ab84e,.3,.7,.12, .42,1.05,0, 0,0,-1.1),
      part(BOX, cloth, .55,.7,.4, 0,.42,0), part(BOX,0xd8c8a8,.1,.5,.1, .42,.55,.15, .7,0,0)]);
    case "grunt": return mergeGeometries([
      part(SPH, skin, .78,.78,.78, 0,1.18,0), part(BOX,0x7a4a2a,.85,.9,.55, 0,.55,0),
      part(SPH,0x8a8a92,.55,.4,.55, -.52,1.0,0), part(SPH,0x8a8a92,.55,.4,.55, .52,1.0,0),
      part(BOX,0xb8b8c0,.09,.95,.2, .62,.75,.2, .5,0,-.4), part(CONE,0xf2ecd8,.12,.3,.12, -.2,1.02,.34, 0,0,.2), part(CONE,0xf2ecd8,.12,.3,.12, .2,1.02,.34, 0,0,-.2)]);
    case "bomber": return mergeGeometries([
      part(SPH, 0x9ab84e, .66,.66,.66, 0,1.0,0), part(CYL,0x7a4a2a,.85,1.0,.85, 0,.62,-.42),
      part(CYL,0x3a2a18,.9,.16,.9, 0,.95,-.42), part(CYL,0x3a2a18,.9,.16,.9, 0,.3,-.42),
      part(SPH,0xf28a2e,.2,.2,.2, .12,1.28,-.42), part(BOX,cloth,.5,.55,.38, 0,.35,.12)]);
    case "shield": return mergeGeometries([
      part(SPH, dark, .8,.8,.8, 0,1.22,0), part(BOX,0x5a4630,.9,1.0,.6, 0,.58,-.1),
      part(CYL,0x8a6238,1.7,1.7,.22, 0,.85,.52, Math.PI/2,0,0), part(SPH,0xb8b8c0,.5,.5,.3, 0,.85,.68),
      part(CONE,0xb8b8c0,.5,.7,.5, 0,1.72,0)]);
    case "shaman": return mergeGeometries([
      part(SPH, 0x6a9a44, .72,.72,.72, 0,1.2,0), part(CONE,0x7a2e3a,.95,1.5,.95, 0,.55,0),
      part(CYL,0x6b4a2f,.09,1.9,.09, .55,1.0,.1), part(SPH,0xf2ecd8,.42,.48,.42, .55,2.05,.1),
      part(CONE,0xc8402e,.16,.6,.16, -.3,1.68,0, 0,0,.5), part(CONE,0xc8402e,.16,.6,.16, .3,1.68,0, 0,0,-.5)]);
    case "warg": return mergeGeometries([
      part(BOX,0x6e6258,.75,.7,1.7, 0,.72,0), part(SPH,0x7d7062,.66,.6,.8, 0,.92,.95),
      part(CONE,0x5e5248,.22,.5,.22, -.26,1.3,.8), part(CONE,0x5e5248,.22,.5,.22, .26,1.3,.8),
      part(BOX,0x5e5248,.16,.16,.9, 0,.85,-1.05, .5,0,0),
      part(SPH,skin,.55,.55,.55, 0,1.52,-.05), part(BOX,0x7a4a2a,.6,.6,.45, 0,1.12,-.05),
      part(BOX,0x4a4038,.18,.75,.18, -.3,.35,.62), part(BOX,0x4a4038,.18,.75,.18, .3,.35,.62),
      part(BOX,0x4a4038,.18,.75,.18, -.3,.35,-.62), part(BOX,0x4a4038,.18,.75,.18, .3,.35,-.62)]);
    case "spider": return mergeGeometries([
      part(SPH,0x3a2e42,1.15,.85,1.4, 0,.72,-.15), part(SPH,0x4a3a54,.75,.65,.75, 0,.78,.72),
      part(SPH,0xc8402e,.16,.16,.16, -.2,.9,1.05), part(SPH,0xc8402e,.16,.16,.16, .2,.9,1.05),
      ...[-1,1].flatMap(s => [0,1,2,3].map(i => part(BOX,0x2e2436,.13,.13,1.15, s*.85,.55,.55-i*.42, 0, s*(0.65-i*0.28), s*0.5)))]);
    case "wraith": return mergeGeometries([
      part(CONE,0x9ab8c8,1.05,2.1,1.05, 0,.95,0), part(SPH,0xd8e8f0,.62,.7,.62, 0,1.95,0),
      part(SPH,0x2e4a5a,.15,.2,.15, -.17,2.0,.27), part(SPH,0x2e4a5a,.15,.2,.15, .17,2.0,.27),
      part(BOX,0x9ab8c8,.16,.9,.16, -.55,1.25,.15, .6,0,.5), part(BOX,0x9ab8c8,.16,.9,.16, .55,1.25,.15, .6,0,-.5)]);
    case "ogre": return mergeGeometries([
      part(SPH,0x4e7a34,1.0,1.0,1.0, 0,1.55,0), part(BOX,0x5e7a3a,1.35,1.35,.9, 0,.78,0),
      part(BOX,0x6b4a2f,1.4,.5,.95, 0,.28,0), part(CYL,0x7a5a34,.34,1.9,.34, .95,1.1,.25, .4,0,-.7),
      part(SPH,0x4e7a34,.55,.85,.55, -.85,.95,0), part(CONE,0xf2ecd8,.16,.45,.16, -.3,1.32,.46), part(CONE,0xf2ecd8,.16,.45,.16, .3,1.32,.46)]);
    case "chief": return mergeGeometries([
      part(SPH,0x3e6428,1.05,1.05,1.05, 0,1.6,0), part(BOX,0x4a4a54,1.45,1.45,.95, 0,.82,0),
      part(SPH,0x8a8a92,.8,.55,.8, -.85,1.42,0), part(SPH,0x8a8a92,.8,.55,.8, .85,1.42,0),
      part(CONE,0xd8d8e0,.3,1.0,.3, -.55,2.05,0, 0,0,.7), part(CONE,0xd8d8e0,.3,1.0,.3, .55,2.05,0, 0,0,-.7),
      part(BOX,0x6b4a2f,.16,2.0,.16, 1.05,1.2,.2, .3,0,-.5), part(BOX,0xb8b8c0,.14,.85,.7, 1.45,2.0,.35, .3,0,-.5),
      part(BOX,0xc8402e,1.0,1.5,.12, 0,.95,-.55)]);
  }
  return mergeGeometries([part(SPH, skin, .8,.8,.8, 0,1,0)]);
}
// ---------- tower models ----------
function towerMesh(kind, lvl = 1) {
  const stone = 0x8d94a0, stoneD = 0x6e7682, wood = 0x8a6238, woodD = 0x6b4a2f, roof = 0xa84a34;
  const base = [part(CYL, stone, 2.5, 1.1, 2.5, 0, .55, 0), part(CYL, stoneD, 2.0, 1.5, 2.0, 0, 1.7, 0)];
  if (lvl >= 2) base.push(part(CYL, 0xb98a3e, 2.6, .28, 2.6, 0, 1.12, 0));
  if (lvl >= 3) base.push(part(CONE, roof, 2.9, 1.5, 2.9, 0, 4.15, 0));
  let top = [];
  if (kind === "archer") top = [part(BOX, wood, 1.9,.35,1.9, 0,2.6,0), part(SPH,0xe8b88a,.55,.55,.55, 0,3.25,0),
    part(CONE,0x4c6e2a,.62,.7,.62, 0,3.62,0), part(BOX,0x4c6e2a,.62,.75,.45, 0,2.85,0),
    part(BOX,woodD,.09,1.15,.09, .42,3.1,.3, 0,0,-.35)];
  else if (kind === "cannon") top = [part(BOX, stoneD, 2.0,.5,2.0, 0,2.65,0),
    part(CYL,0x2c313a,.72,1.9,.72, 0,3.15,.45, Math.PI/2-.18,0,0), part(SPH,0x1e222a,.5,.5,.5, -.62,2.95,-.55), part(SPH,0x1e222a,.5,.5,.5, -.62,2.95,0)];
  else if (kind === "ballista") top = [part(BOX, wood, 2.1,.4,2.1, 0,2.6,0), part(BOX,woodD,.35,.5,2.3, 0,3.05,.2),
    part(BOX,woodD,2.4,.22,.3, 0,3.15,.95, 0,.35,0), part(BOX,woodD,2.4,.22,.3, 0,3.15,.95, 0,-.35,0),
    part(CONE,0xd8d8e0,.22,.8,.22, 0,3.1,1.35, Math.PI/2,0,0)];
  else if (kind === "frost") top = [part(CONE,0xaedcf2,.95,2.3,.95, 0,3.7,0), part(CONE,0xd8f0fa,.55,1.4,.55, .62,3.15,.3, 0,0,-.4),
    part(CONE,0x8ac4e2,.5,1.2,.5, -.62,3.05,-.2, 0,0,.45)];
  else if (kind === "lightning") top = [part(CYL,woodD,.5,1.7,.5, 0,3.2,0), part(SPH,0xf2c14e,.95,.95,.95, 0,4.35,0),
    part(CYL,0xb87333,1.25,.22,1.25, 0,3.55,0), part(CYL,0xb87333,1.05,.22,1.05, 0,3.9,0)];
  else if (kind === "firemage") top = [part(BOX,wood,1.9,.35,1.9, 0,2.6,0), part(SPH,0xe8b88a,.55,.55,.55, 0,3.3,0),
    part(CONE,0xa83c26,.7,1.1,.7, 0,3.95,0), part(CONE,0x7a2e3a,.85,1.3,.85, 0,2.75,0),
    part(SPH,0xf28a2e,.5,.62,.5, .55,3.55,.35)];
  else if (kind === "catapult") top = [part(BOX,wood,2.2,.45,2.6, 0,2.55,0),
    part(BOX,woodD,.3,1.5,.3, -.8,3.2,-.5, .5,0,0), part(BOX,woodD,.3,1.5,.3, .8,3.2,-.5, .5,0,0),
    part(BOX,woodD,.32,2.3,.32, 0,3.7,-.1, -.85,0,0), part(SPH,0x7d7668,.95,.95,.95, 0,4.35,-.95)];
  else if (kind === "goldmine") top = [part(BOX,woodD,2.1,1.5,.4, 0,3.1,-.7), part(BOX,woodD,.35,1.8,.35, -.85,3.0,.5), part(BOX,woodD,.35,1.8,.35, .85,3.0,.5),
    part(BOX,roof,2.4,.3,2.0, 0,4.0,-.1, .25,0,0), part(SPH,0xf2c14e,.65,.5,.65, .4,2.75,.55), part(SPH,0xffd23e,.5,.42,.5, -.35,2.72,.65)];
  const g = new THREE.Group();
  g.add(meshOf([...base, ...top]));
  return g;
}

// ---------- world ----------
let worldGroup = null, pathCells = new Set(), decorCells = new Set(), pathPts = [], pathLen = 0, pathSegs = [];
function buildWorld(map) {
  if (worldGroup) { scene.remove(worldGroup); }
  worldGroup = new THREE.Group();
  scene.background = new THREE.Color(map.sky);
  scene.fog = new THREE.Fog(map.fog, 70, 150);
  sun.color.set(map.sun);
  // path rasterize
  pathCells = new Set(); pathPts = map.way.map(([c, r]) => new THREE.Vector2(cellX(c), cellZ(r)));
  for (let i = 0; i < map.way.length - 1; i++) {
    let [c1, r1] = map.way[i]; const [c2, r2] = map.way[i + 1];
    const steps = Math.max(Math.abs(c2 - c1), Math.abs(r2 - r1)) * 2;
    for (let s = 0; s <= steps; s++) {
      const c = Math.round(c1 + (c2 - c1) * s / steps), r = Math.round(r1 + (r2 - r1) * s / steps);
      if (c >= 0 && c < COLS && r >= 0 && r < ROWS) { pathCells.add(r * COLS + c); pathCells.add(r * COLS + Math.min(COLS - 1, c + 0)); }
    }
  }
  pathSegs = []; pathLen = 0;
  for (let i = 0; i < pathPts.length - 1; i++) {
    const len = pathPts[i].distanceTo(pathPts[i + 1]);
    pathSegs.push({ a: pathPts[i], b: pathPts[i + 1], len, start: pathLen });
    pathLen += len;
  }
  // ground tiles (instanced, checker + path)
  const tileGeo = new THREE.BoxGeometry(CELL, 0.5, CELL);
  const tiles = new THREE.InstancedMesh(tileGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), COLS * ROWS);
  const m4 = new THREE.Matrix4(), col = new THREE.Color();
  let ti = 0;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const isPath = pathCells.has(r * COLS + c);
    m4.makeTranslation(cellX(c), isPath ? -0.18 : -0.25, cellZ(r));
    tiles.setMatrixAt(ti, m4);
    col.set(isPath ? map.path : ((c + r) % 2 ? map.ground : map.ground2));
    if (!isPath) col.offsetHSL(0, 0, (Math.sin(c * 12.9 + r * 7.7) * 0.5) * 0.02);
    tiles.setColorAt(ti, col); ti++;
  }
  tiles.receiveShadow = true;
  worldGroup.add(tiles);
  // border hills + decor
  let seed = map.id.length * 977 + 131;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  decorCells = new Set();
  const treeParts = [], rockParts = [];
  for (let i = 0; i < 90; i++) {
    const c = Math.floor(rnd() * COLS), r = Math.floor(rnd() * ROWS), k = r * COLS + c;
    if (pathCells.has(k) || decorCells.has(k)) continue;
    // keep decor off central build area density: allow but mark unbuildable
    if (rnd() < 0.45) continue;
    decorCells.add(k);
    const x = cellX(c) + (rnd() - .5), z = cellZ(r) + (rnd() - .5), s = 0.8 + rnd() * 0.7;
    if (rnd() < 0.72) {
      treeParts.push(part(CYL, map.trunk, .45*s, 1.4*s, .45*s, x, .7*s, z));
      treeParts.push(part(CONE, map.tree, 2.0*s, 3.2*s, 2.0*s, x, 2.6*s, z));
      treeParts.push(part(CONE, map.tree, 1.45*s, 2.4*s, 1.45*s, x, 3.9*s, z));
      if (map.id === "frost") treeParts.push(part(CONE, 0xf4f8fa, .8*s, 1.1*s, .8*s, x, 4.9*s, z));
    } else {
      rockParts.push(part(SPH, map.rock, 1.5*s, 1.0*s, 1.3*s, x, .35*s, z, 0, rnd() * 3, 0));
    }
  }
  if (treeParts.length) worldGroup.add(meshOf(treeParts));
  if (rockParts.length) worldGroup.add(meshOf(rockParts));
  // surrounding hills
  const hillParts = [];
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * Math.PI * 2, rad = 40 + rnd() * 14;
    hillParts.push(part(CONE, map.ground2, 16 + rnd() * 12, 7 + rnd() * 8, 16 + rnd() * 12, Math.cos(a) * rad, 1.5, Math.sin(a) * rad * 1.25));
  }
  worldGroup.add(meshOf(hillParts, false));
  // spawn portal + castle gate
  const sp = pathPts[0], gp = pathPts[pathPts.length - 1];
  const portal = meshOf([
    part(BOX, 0x4a3a54, .8, 6, .8, sp.x - 3, 3, sp.y + 2), part(BOX, 0x4a3a54, .8, 6, .8, sp.x + 3, 3, sp.y + 2),
    part(BOX, 0x5e4a6e, 7.4, 1, 1, sp.x, 6.2, sp.y + 2), part(SPH, 0xc8402e, .7,.7,.7, sp.x, 7.1, sp.y + 2)]);
  worldGroup.add(portal);
  const castle = meshOf([
    part(BOX, 0x8d94a0, 11, 5.5, 2.4, gp.x, 2.75, gp.y - 1), part(BOX, 0x6e7682, 12, 1, 3, gp.x, 5.8, gp.y - 1),
    part(CYL, 0x8d94a0, 3, 8.5, 3, gp.x - 6.2, 4.25, gp.y - 1), part(CYL, 0x8d94a0, 3, 8.5, 3, gp.x + 6.2, 4.25, gp.y - 1),
    part(CONE, 0xa84a34, 3.9, 3.4, 3.9, gp.x - 6.2, 10.2, gp.y - 1), part(CONE, 0xa84a34, 3.9, 3.4, 3.9, gp.x + 6.2, 10.2, gp.y - 1),
    part(BOX, 0x2c2118, 3.6, 4.4, .6, gp.x, 2.2, gp.y - 2.3),
    part(BOX, 0xc8402e, .18, 2.6, .18, gp.x, 8.2, gp.y - 1), part(BOX, 0x6e9440, 2.2, 1.1, .1, gp.x + 1.2, 8.9, gp.y - 1)]);
  worldGroup.add(castle);
  scene.add(worldGroup);
}
function posAt(dist, lane = 0) {
  const d = Math.max(0, Math.min(pathLen - 0.01, dist));
  let seg = pathSegs[pathSegs.length - 1];
  for (const s of pathSegs) if (d >= s.start && d <= s.start + s.len) { seg = s; break; }
  const t = seg.len ? (d - seg.start) / seg.len : 0;
  const x = seg.a.x + (seg.b.x - seg.a.x) * t, z = seg.a.y + (seg.b.y - seg.a.y) * t;
  const dx = (seg.b.x - seg.a.x) / (seg.len || 1), dz = (seg.b.y - seg.a.y) / (seg.len || 1);
  return { x: x - dz * lane, z: z + dx * lane, angle: Math.atan2(dx, dz) };
}

// ---------- game state ----------
let screen = "menu";
let mapIdx = 0, wave = 0, gold = 0, gateHp = 50, gateMax = 50, kills = 0, leaked = 0;
let phase = "build"; // build | battle | done
let enemies = [], towers = [], shots = [], beams = [];
let spawnQueue = [], spawnTimer = 0, waveTotal = 0, waveKilled = 0;
let selectedTool = "archer", selectedTower = null, abilityAim = null;
let speedMul = 1, paused = false, time = 0, rallyUntil = 0, shake = 0;
let abilityCd = {};
const bonuses = () => metaBonuses(meta);
const DEMO = new URLSearchParams(location.search).has("demo");

// enemy instancing
const enemyMeshes = {};
for (const type of Object.keys(ENEMIES)) {
  const mat = type === "wraith"
    ? new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.75 })
    : flatMat;
  const im = new THREE.InstancedMesh(enemyGeo(type), mat, 900);
  im.castShadow = true; im.count = 0; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  im.frustumCulled = false;
  scene.add(im);
  enemyMeshes[type] = im;
}
// projectiles + particles
const shotMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 7, 6),
  new THREE.MeshBasicMaterial({ color: 0xffe9b8 }), 600);
shotMesh.count = 0; shotMesh.frustumCulled = false; shotMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
scene.add(shotMesh);
const PMAX = 1500;
const pGeo = new THREE.BufferGeometry();
const pPos = new Float32Array(PMAX * 3), pCol = new Float32Array(PMAX * 3);
pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
pGeo.setAttribute("color", new THREE.BufferAttribute(pCol, 3));
const points = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.42, vertexColors: true, transparent: true, opacity: 0.95 }));
points.frustumCulled = false;
scene.add(points);
let particles = [];
function burst(x, y, z, hex, n = 10, spd = 4) {
  const c = new THREE.Color(hex);
  for (let i = 0; i < n && particles.length < PMAX; i++) {
    particles.push({ x, y, z, vx: (Math.random()-.5)*spd, vy: Math.random()*spd*.9+1, vz: (Math.random()-.5)*spd,
      life: .45 + Math.random()*.4, r: c.r, g: c.g, b: c.b });
  }
}
// ghost + range ring
const ghost = new THREE.Group(); ghost.visible = false; scene.add(ghost);
const ghostRing = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 48),
  new THREE.MeshBasicMaterial({ color: 0x7ee06e, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
ghostRing.rotation.x = -Math.PI / 2; ghostRing.position.y = 0.12; ghostRing.visible = false;
scene.add(ghostRing);
const ghostCell = new THREE.Mesh(new THREE.BoxGeometry(CELL, 0.18, CELL),
  new THREE.MeshBasicMaterial({ color: 0x7ee06e, transparent: true, opacity: 0.45 }));
ghostCell.visible = false; scene.add(ghostCell);

// ---------- waves ----------
function waveComp(mapI, w) {
  const pool = [["goblin", 34], ["grunt", 40]];
  if (w >= 2 || mapI >= 1) pool.push(["bomber", 9]);
  if (w >= 3 || mapI >= 1) pool.push(["shield", 10]);
  if (w >= 4 || mapI >= 2) pool.push(["shaman", 5], ["warg", 10]);
  if (w >= 5 || mapI >= 2) pool.push(["spider", 8]);
  if (w >= 6 || mapI >= 3) pool.push(["wraith", 7]);
  if (w >= 7) pool.push(["ogre", 4]);
  const count = Math.round((70 + w * 42) * (1 + mapI * 0.35));
  const total = pool.reduce((a, p) => a + p[1], 0);
  const q = [];
  for (let i = 0; i < count; i++) {
    let roll = Math.random() * total, type = "grunt";
    for (const [t, wt] of pool) { roll -= wt; if (roll <= 0) { type = t; break; } }
    q.push(type);
  }
  if (w === 10) { q.push("chief"); for (let i = 0; i < 40; i++) q.push("grunt"); }
  return q;
}
function hpScale() { return (1 + (wave - 1) * 0.22 + Math.pow(wave, 1.5) * 0.014) * (1 + mapIdx * 0.55); }
function startWave() {
  if (phase !== "build") return;
  wave++;
  spawnQueue = waveComp(mapIdx, wave);
  waveTotal = spawnQueue.length; waveKilled = 0;
  spawnTimer = 0; phase = "battle";
  banner(wave === 10 ? "⚔ THE CHIEF COMES ⚔" : "WAVE " + wave);
  audio.play("horn");
  // new enemy intros
  const seen = new Set(meta.seenEnemies || []);
  for (const t of new Set(spawnQueue)) {
    if (!seen.has(t) && ENEMY_CODEX.some(e => e.id === t)) { showIntro(t); break; }
  }
  updateHud();
}
function spawnEnemy(type, atDist = 0) {
  const d = ENEMIES[type];
  enemies.push({ type, dist: atDist, lane: (Math.random() - .5) * 1.7, hp: d.hp * hpScale(), maxHp: d.hp * hpScale(),
    speed: d.speed * 1.45 * (0.88 + Math.random() * .28), wob: Math.random() * 9, slowUntil: 0, slowF: 1,
    burnUntil: 0, burnDps: 0, frozenUntil: 0, x: 0, z: 0, angle: 0, dead: false, flash: 0 });
}
function damage(e, dmg, kind = "") {
  if (e.dead) return;
  if (e.type === "wraith" && Math.sin(time * 1.7 + e.wob) > 0.45 && kind !== "frost") return; // phased
  if (ENEMIES[e.type].armor && kind !== "lightning") dmg *= 1 - ENEMIES[e.type].armor;
  if (kind === "fire" && time < e.slowUntil) dmg *= 1.6;
  e.hp -= dmg; e.flash = 0.09;
  if (e.hp <= 0) kill(e);
}
function kill(e) {
  e.dead = true; kills++; waveKilled++;
  const g = Math.max(1, Math.round(ENEMIES[e.type].gold * bonuses().killGoldMul));
  gold += g;
  burst(e.x, 1.1, e.z, e.type === "wraith" ? 0x9ad8f2 : 0x7ab84e, e.type === "chief" || e.type === "ogre" ? 42 : 9, 5);
  audio.play(ENEMIES[e.type].sound);
  if (e.type === "bomber") {
    burst(e.x, 1.2, e.z, 0xf28a2e, 26, 7); shake = Math.max(shake, .35);
    for (const o of enemies) if (!o.dead && o !== e && Math.hypot(o.x - e.x, o.z - e.z) < 4.2) damage(o, 55, "boom");
  }
  if (e.type === "spider") for (let i = 0; i < 3; i++) { spawnEnemy("spiderling", Math.max(0, e.dist - i * .6)); }
  if (e.type === "chief") { banner("CHIEF DOWN!"); shake = 1; }
}
function endWave() {
  const income = towers.filter(t => t.kind === "goldmine").reduce((a, t) => a + TOWERS.goldmine.income * t.lvl, 0);
  const bonus = 35 + wave * 9 + income + Math.floor(gold * (bonuses().interestRate || 0));
  gold += bonus;
  gateHp = Math.min(gateMax, gateHp + (bonuses().repairPerWave || 0));
  if (wave >= 10) return endRun(true);
  phase = "build";
  banner("WAVE CLEAR  +🪙" + bonus);
  audio.play("coin");
  updateHud();
}
function endRun(won) {
  phase = "done";
  const stars = won ? (gateHp >= gateMax * .8 ? 3 : gateHp >= gateMax * .45 ? 2 : 1) : 0;
  const embers = Math.round((kills * 0.09 + wave * 6 + (won ? 60 + mapIdx * 50 : 0)) * bonuses().emberMul);
  recordRun(meta, { mapId: MAPS[mapIdx].id, wave, kills, won, stars, embersEarned: embers });
  meta = loadMeta();
  $("resKicker").textContent = MAPS[mapIdx].name.toUpperCase();
  $("resTitle").textContent = won ? "🏰 THE WALL HOLDS" : "💀 THE GATE HAS FALLEN";
  $("resStars").textContent = won ? "★".repeat(stars) + "☆".repeat(3 - stars) : "";
  $("resBody").innerHTML = `Wave ${wave}/10 · 💀 ${kills} kills · ${leaked} leaked<br>🔥 <b>+${embers} embers</b> (bank: ${meta.embers})` +
    (won ? "" : "<br>Losing still pays. Spend embers, come back stronger.");
  $("resNext").style.display = won && mapIdx < MAPS.length - 1 ? "" : "none";
  showScreen("resultScreen");
  audio.play(won ? "victory" : "defeat");
  audio.startMusic("menu");
}

// ---------- combat update ----------
function update(dt) {
  time += dt;
  shake = Math.max(0, shake - dt * 2.2);
  if (phase === "battle") {
    if (spawnQueue.length) {
      spawnTimer -= dt;
      const interval = Math.max(0.05, 0.17 - wave * 0.011 - mapIdx * 0.012);
      while (spawnTimer <= 0 && spawnQueue.length) { spawnEnemy(spawnQueue.shift()); spawnTimer += interval; }
    } else if (!enemies.length) endWave();
  }
  const shamans = enemies.filter(e => e.type === "shaman" && !e.dead);
  for (const e of enemies) {
    e.flash = Math.max(0, e.flash - dt);
    if (time < e.burnUntil) damage(e, e.burnDps * dt, "fire");
    if (e.dead) continue;
    if (shamans.some(s => s !== e && Math.hypot(s.x - e.x, s.z - e.z) < 6)) e.hp = Math.min(e.maxHp, e.hp + dt * 14 * hpScale() * .4);
    let sp = e.speed;
    if (time < e.frozenUntil) sp = 0;
    else if (time < e.slowUntil) sp *= 1 - e.slowF;
    if (e.type === "chief" && e.hp < e.maxHp * .35) sp *= 1.5;
    e.dist += sp * dt;
    e.wob += dt * (4 + sp * 2.2);
    const lane = e.lane + (e.type === "goblin" ? Math.sin(e.wob * 1.4) * .8 : 0);
    const p = posAt(e.dist, lane);
    e.x = p.x; e.z = p.z; e.angle = p.angle;
    if (e.dist >= pathLen - 1.5) {
      e.dead = true; e.leaked = true; leaked++; waveKilled++;
      gateHp -= ENEMIES[e.type].leak * 4;
      shake = Math.max(shake, .5); audio.play("leak");
      burst(e.x, 2.4, e.z, 0xc8402e, 16, 5);
      updateHud();
      if (gateHp <= 0) { gateHp = 0; endRun(false); return; }
    }
  }
  enemies = enemies.filter(e => !e.dead);
  // towers
  const b = bonuses(), rally = time < rallyUntil ? 1.8 : 1;
  for (const t of towers) {
    if (t.kind === "goldmine") continue;
    const def = TOWERS[t.kind];
    const range = def.range * b.rangeMul * (1 + (t.lvl - 1) * .08);
    const dmg = def.dmg * b.dmgMul * Math.pow(1.75, t.lvl - 1);
    t.cd -= dt * rally;
    let target = null, best = -1;
    for (const e of enemies) {
      const d = Math.hypot(e.x - t.x, e.z - t.z);
      if (d < range && e.dist > best) { best = e.dist; target = e; }
    }
    if (target) t.angle = Math.atan2(target.x - t.x, target.z - t.z);
    t.group.rotation.y = t.angle;
    if (!target || t.cd > 0) continue;
    t.cd = 1 / (def.rate * b.rateMul);
    fire(t, target, dmg, def);
  }
  enemies = enemies.filter(e => !e.dead);
  // shots
  for (const s of [...shots]) {
    if (s.arc) { // catapult/cannon shell to point
      s.t += dt / s.dur;
      s.x = s.x0 + (s.tx - s.x0) * s.t; s.z = s.z0 + (s.tz - s.z0) * s.t;
      s.y = 3.4 + Math.sin(Math.min(1, s.t) * Math.PI) * s.h - s.t * 2.4;
      if (s.t >= 1) {
        shots.splice(shots.indexOf(s), 1);
        burst(s.tx, .8, s.tz, 0xf28a2e, 20, 6); shake = Math.max(shake, .3); audio.play("explosion");
        for (const e of enemies) if (Math.hypot(e.x - s.tx, e.z - s.tz) < s.splash) damage(e, s.dmg, "boom");
      }
      continue;
    }
    if (!s.target || s.target.dead) { shots.splice(shots.indexOf(s), 1); continue; }
    const tx = s.target.x, tz = s.target.z, ty = 1.1 * ENEMIES[s.target.type].scale;
    const dx = tx - s.x, dy = ty - s.y, dz = tz - s.z, d = Math.hypot(dx, dy, dz) || 1;
    const step = s.speed * dt;
    if (d < Math.max(0.7, step)) {
      shots.splice(shots.indexOf(s), 1);
      hitShot(s, s.target);
    } else { s.x += dx / d * step; s.y += dy / d * step; s.z += dz / d * step; }
  }
  enemies = enemies.filter(e => !e.dead);
  for (const bm of [...beams]) { bm.t -= dt; if (bm.t <= 0) { scene.remove(bm.line); beams.splice(beams.indexOf(bm), 1); } }
  // particles
  for (const p of particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy -= 9 * dt; if (p.y < .15) p.y = .15; }
  particles = particles.filter(p => p.life > 0);
  if (phase === "battle") updateWaveBar();
}
function fire(t, target, dmg, def) {
  const y = 3.3;
  if (t.kind === "lightning") {
    audio.play("lightning");
    let from = { x: t.x, y: 4.4, z: t.z }, cur = target; const hitSet = new Set();
    for (let i = 0; i < def.chain + t.lvl - 1 && cur; i++) {
      addBeam(from, { x: cur.x, y: 1.2, z: cur.z }, 0xffe98a);
      damage(cur, dmg * Math.pow(.78, i), "lightning");
      hitSet.add(cur); from = { x: cur.x, y: 1.2, z: cur.z };
      let next = null, nd = 6.5;
      for (const e of enemies) { if (hitSet.has(e) || e.dead) continue; const d = Math.hypot(e.x - from.x, e.z - from.z); if (d < nd) { nd = d; next = e; } }
      cur = next;
    }
    return;
  }
  if (t.kind === "cannon" || t.kind === "catapult") {
    audio.play(t.kind === "cannon" ? "cannon" : "catapult");
    shots.push({ arc: true, x: t.x, y, z: t.z, x0: t.x, z0: t.z, tx: target.x, tz: target.z, t: 0,
      dur: t.kind === "catapult" ? 1.05 : .68, h: t.kind === "catapult" ? 9 : 4.5, dmg, splash: def.splash + t.lvl * .5, color: 0x2c313a, size: t.kind === "catapult" ? 2.2 : 1.5 });
    return;
  }
  audio.play(t.kind === "archer" || t.kind === "ballista" ? "archer" : t.kind === "frost" ? "frost" : "fire");
  shots.push({ x: t.x, y, z: t.z, target, speed: t.kind === "ballista" ? 46 : 34, dmg, kind: t.kind,
    pierce: def.pierce || 0, slow: def.slow || 0, burn: def.burn || 0, lvl: t.lvl,
    color: t.kind === "frost" ? 0xaedcf2 : t.kind === "firemage" ? 0xf28a2e : 0xffe9b8, size: t.kind === "ballista" ? 1.7 : 1 });
}
function hitShot(s, e) {
  if (s.kind === "frost") { e.slowUntil = time + 1.6; e.slowF = Math.max(e.slowF, s.slow); burst(e.x, 1.2, e.z, 0xaedcf2, 6, 3); }
  if (s.kind === "firemage") { e.burnUntil = time + 2.6; e.burnDps = s.burn * (1 + (s.lvl - 1) * .6); burst(e.x, 1.2, e.z, 0xf28a2e, 8, 3.5); }
  damage(e, s.dmg, s.kind === "firemage" ? "fire" : s.kind);
  audio.play("hit");
  if (s.pierce > 0) { // bolt continues through the line
    let left = s.pierce;
    const dirx = Math.sin(Math.atan2(e.x - s.x, e.z - s.z)), dirz = Math.cos(Math.atan2(e.x - s.x, e.z - s.z));
    for (const o of enemies) {
      if (left <= 0) break;
      if (o === e || o.dead) continue;
      const rx = o.x - e.x, rz = o.z - e.z, along = rx * dirx + rz * dirz;
      if (along > 0 && along < 9 && Math.abs(rx * dirz - rz * dirx) < 1.3) { damage(o, s.dmg * .8, "bolt"); left--; }
    }
  }
}
function addBeam(a, b, hex) {
  const pts = [];
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t + (i && i < 5 ? (Math.random() - .5) * 1.1 : 0),
      a.y + (b.y - a.y) * t + (i && i < 5 ? (Math.random() - .5) * .7 : 0),
      a.z + (b.z - a.z) * t + (i && i < 5 ? (Math.random() - .5) * 1.1 : 0)));
  }
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color: hex, transparent: true, opacity: .95 }));
  scene.add(line);
  beams.push({ line, t: .16 });
}

// ---------- render sync ----------
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
function render() {
  const byType = {};
  for (const e of enemies) (byType[e.type] ||= []).push(e);
  for (const [type, im] of Object.entries(enemyMeshes)) {
    const list = byType[type] || [];
    im.count = Math.min(list.length, 900);
    const sc = ENEMIES[type].scale * 0.82;
    for (let i = 0; i < im.count; i++) {
      const e = list[i];
      const hop = Math.abs(Math.sin(e.wob)) * .16;
      const phased = type === "wraith" && Math.sin(time * 1.7 + e.wob) > 0.45;
      _e.set(Math.sin(e.wob) * .09, e.angle, Math.cos(e.wob) * .07);
      _q.setFromEuler(_e);
      const squash = 1 + Math.sin(e.wob * 2) * .05 + e.flash * 1.4;
      _v.set(e.x, hop + (type === "wraith" ? .45 + Math.sin(time * 3 + e.wob) * .2 : 0), e.z);
      _s.set(sc * squash, sc / squash, sc * squash);
      if (phased) _s.multiplyScalar(.92);
      _m4.compose(_v, _q, _s);
      im.setMatrixAt(i, _m4);
    }
    im.instanceMatrix.needsUpdate = true;
  }
  shotMesh.count = Math.min(shots.length, 600);
  for (let i = 0; i < shotMesh.count; i++) {
    const s = shots[i];
    _q.identity(); _v.set(s.x, s.y, s.z); _s.setScalar(s.size || 1);
    _m4.compose(_v, _q, _s);
    shotMesh.setMatrixAt(i, _m4);
    shotMesh.setColorAt(i, new THREE.Color(s.color || 0xffe9b8));
  }
  shotMesh.instanceMatrix.needsUpdate = true;
  if (shotMesh.instanceColor) shotMesh.instanceColor.needsUpdate = true;
  for (let i = 0; i < PMAX; i++) {
    const p = particles[i];
    if (p) { pPos.set([p.x, p.y, p.z], i * 3); pCol.set([p.r, p.g, p.b], i * 3); }
    else pPos.set([0, -50, 0], i * 3);
  }
  pGeo.attributes.position.needsUpdate = true;
  pGeo.attributes.color.needsUpdate = true;
  if (shake > 0) {
    camera.position.x = (Math.random() - .5) * shake * 1.4;
    camera.position.y = (camera.aspect < .55 ? 48 : 40) + (Math.random() - .5) * shake;
  } else camera.position.x = 0;
  camera.lookAt(0, 0, -3);
  renderer.render(scene, camera);
}

// ---------- placement ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function pickCell(ev) {
  const rect = canvas.getBoundingClientRect();
  ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = new THREE.Vector3();
  if (!ray.ray.intersectPlane(groundPlane, hit)) return null;
  const c = Math.floor((hit.x + W2 / 2) / CELL), r = Math.floor((hit.z + D2 / 2) / CELL);
  return { c, r, x: hit.x, z: hit.z };
}
function cellFree(c, r) {
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return false;
  const k = r * COLS + c;
  return !pathCells.has(k) && !decorCells.has(k) && !towers.some(t => t.c === c && t.r === r);
}
let hoverCell = null;
function showGhost(c, r) {
  hoverCell = { c, r };
  const ok = cellFree(c, r) && gold >= TOWERS[selectedTool].cost;
  ghost.clear();
  const gm = towerMesh(selectedTool, 1);
  gm.traverse(o => { if (o.isMesh) { o.castShadow = false; o.material = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: .75 }); } });
  ghost.add(gm);
  ghost.position.set(cellX(c), 0, cellZ(r)); ghost.scale.setScalar(.85);
  ghost.visible = true;
  ghostCell.position.set(cellX(c), .1, cellZ(r));
  ghostCell.material.color.set(ok ? 0x7ee06e : 0xe04e3e);
  ghostCell.visible = true;
  const range = TOWERS[selectedTool].range * bonuses().rangeMul;
  ghostRing.scale.setScalar(Math.max(range, .01));
  ghostRing.position.set(cellX(c), .12, cellZ(r));
  ghostRing.material.color.set(ok ? 0x7ee06e : 0xe04e3e);
  ghostRing.visible = range > 0;
}
function hideGhost() { ghost.visible = ghostCell.visible = ghostRing.visible = false; hoverCell = null; }
function placeTower(c, r) {
  const def = TOWERS[selectedTool];
  if (!cellFree(c, r)) { toast(pathCells.has(r * COLS + c) ? "Can't build on the path" : "Blocked spot"); audio.play("error"); return; }
  if (gold < def.cost) { toast("Need 🪙" + def.cost); audio.play("error"); return; }
  gold -= def.cost;
  const group = towerMesh(selectedTool, 1);
  group.position.set(cellX(c), 0, cellZ(r)); group.scale.setScalar(.85);
  scene.add(group);
  towers.push({ kind: selectedTool, c, r, x: cellX(c), z: cellZ(r), lvl: 1, cd: 0, angle: 0, group, invested: def.cost });
  burst(cellX(c), 1.4, cellZ(r), 0xd8c8a8, 12, 3.5);
  audio.play("place");
  hideGhost(); updateHud();
}
canvas.addEventListener("pointermove", (ev) => {
  if (screen !== "game" || phase === "done") return;
  const p = pickCell(ev); if (!p) return;
  if (abilityAim) return;
  showGhost(p.c, p.r);
});
canvas.addEventListener("pointerdown", (ev) => {
  audio.init();
  if (screen !== "game" || phase === "done") return;
  const p = pickCell(ev); if (!p) return;
  if (abilityAim === "meteor") { castMeteor(p.x, p.z); return; }
  const existing = towers.find(t => t.c === p.c && t.r === p.r);
  if (existing) { openPanel(existing); return; }
  closePanel();
  if (hoverCell && hoverCell.c === p.c && hoverCell.r === p.r && ghost.visible && ev.pointerType === "touch") {
    placeTower(p.c, p.r);
  } else if (ev.pointerType === "mouse") {
    placeTower(p.c, p.r);
  } else showGhost(p.c, p.r);
});

// ---------- abilities ----------
function castMeteor(x, z) {
  abilityAim = null; abilityCd.meteor = time + ABILITIES.meteor.cd * bonuses().abilityCdMul;
  audio.play("ability_meteor"); shake = 1.1;
  burst(x, 1.5, z, 0xf28a2e, 60, 10); burst(x, 2.5, z, 0xc8402e, 40, 7);
  for (const e of enemies) if (Math.hypot(e.x - x, e.z - z) < 7.5) damage(e, 420 * (1 + mapIdx * .5), "boom");
  enemies = enemies.filter(e => !e.dead);
  toast("☄️ Meteor!");
  updateHud();
}
function useAbility(id) {
  if (phase !== "battle") { toast("Abilities fire during battle"); return; }
  if (time < (abilityCd[id] || 0)) return;
  if (id === "meteor") { abilityAim = "meteor"; toast("Tap where the meteor falls ☄️"); audio.play("click"); return; }
  abilityCd[id] = time + ABILITIES[id].cd * bonuses().abilityCdMul;
  if (id === "frostnova") {
    audio.play("ability_frostnova");
    for (const e of enemies) { e.frozenUntil = time + 3.2; e.slowUntil = time + 6; e.slowF = Math.max(e.slowF, .55); burst(e.x, 1.4, e.z, 0xaedcf2, 3, 2.5); }
    banner("🧊 FROST NOVA");
  }
  if (id === "rally") { audio.play("ability_rally"); rallyUntil = time + 8; banner("📯 RALLY! Towers hastened"); }
  updateHud();
}

// ---------- UI ----------
let toastTimer = null;
function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2100);
}
function banner(msg) {
  const b = $("banner"); b.textContent = msg;
  b.classList.remove("show"); void b.offsetWidth; b.classList.add("show");
}
function showScreen(id) {
  for (const s of document.querySelectorAll(".screen")) s.classList.toggle("hidden", s.id !== id);
  const inGame = !id;
  $("hud").classList.toggle("hidden", !inGame);
  $("bottomBar").classList.toggle("hidden", !inGame);
  screen = id ? id.replace("Screen", "") : "game";
  if (id === "menuScreen") refreshMenu();
  if (id === "mapScreen") refreshMaps();
  if (id === "treeScreen") refreshTree();
  if (id === "codexScreen") refreshCodex();
}
function mapUnlocked(i) { return i === 0 || (meta.stars[MAPS[i - 1].id] || 0) > 0; }
function refreshMenu() {
  $("emberLine").textContent = `🔥 ${meta.embers} embers · 💀 ${meta.totalKills} lifetime kills · ${meta.runs} runs`;
  const next = MAPS.findIndex((m, i) => mapUnlocked(i) && !(meta.stars[m.id] > 0));
  $("menuFoot").textContent = next >= 0
    ? `Next: conquer ${MAPS[next].icon} ${MAPS[next].name}. Every run pays embers — even a loss.`
    : "All maps conquered. Chase 3 stars everywhere, or grow the Ember Tree.";
}
function refreshMaps() {
  $("mapList").innerHTML = MAPS.map((m, i) => {
    const un = mapUnlocked(i), stars = meta.stars[m.id] || 0, best = meta.bestWave[m.id] || 0;
    return `<button class="mapCard ${un ? "" : "locked"}" data-map="${i}" ${un ? "" : "disabled"}>
      <span class="mic">${un ? m.icon : "🔒"}</span>
      <span><b>${m.name}</b><small>${un ? m.desc + (best ? ` · Best wave ${best}/10` : "") : "Win the previous map to unlock"}</small></span>
      <span class="stars">${"★".repeat(stars)}${"☆".repeat(3 - stars)}</span></button>`;
  }).join("");
  for (const b of $("mapList").querySelectorAll("[data-map]"))
    b.addEventListener("click", () => { audio.init(); audio.play("click"); startRun(+b.dataset.map); });
}
function refreshTree() {
  $("treeEmbers").textContent = `🔥 ${meta.embers} embers`;
  $("treeList").innerHTML = UPGRADES.map(u => {
    const lvl = upgradeLevel(meta, u.id), chk = canBuy(meta, u.id);
    const maxed = lvl >= u.max;
    return `<div class="nodeRow ${maxed ? "owned" : ""}">
      <span class="nic">${u.icon}</span>
      <span><b>${u.name} ${u.max > 1 ? `· ${lvl}/${u.max}` : lvl ? "· owned" : ""}</b><small>${u.desc}${!chk.ok && !maxed ? `<br>${chk.reason}` : ""}</small></span>
      <button data-buy="${u.id}" ${chk.ok ? "" : "disabled"}>${maxed ? "✓" : "🔥" + u.cost}</button></div>`;
  }).join("");
  for (const b of $("treeList").querySelectorAll("[data-buy]"))
    b.addEventListener("click", () => {
      if (buyUpgrade(meta, b.dataset.buy)) { audio.play("unlock"); meta = loadMeta(); refreshTree(); }
    });
}
function refreshCodex() {
  const seen = new Set(meta.seenEnemies || []);
  $("codexList").innerHTML = ENEMY_CODEX.map(e => seen.has(e.id)
    ? `<div class="codexRow"><span class="cic">${e.icon}</span><div><b>${e.name}</b><p>${e.desc}</p><p class="tip">Tip: ${e.tip}</p></div></div>`
    : `<div class="codexRow"><span class="cic">❓</span><div><b>Undiscovered</b><p>Meet it in battle to learn its secrets.</p></div></div>`).join("");
}
let introQueue = [];
function showIntro(type) {
  const e = ENEMY_CODEX.find(x => x.id === type); if (!e) return;
  if (!meta.seenEnemies.includes(type)) { meta.seenEnemies.push(type); saveMeta(meta); }
  $("introIcon").textContent = e.icon;
  $("introName").textContent = "New enemy: " + e.name;
  $("introDesc").textContent = e.desc + " Tip: " + e.tip;
  $("introCard").classList.remove("hidden");
  audio.play("unlock");
}
$("introOk").addEventListener("click", () => { $("introCard").classList.add("hidden"); audio.play("click"); });

function updateHud() {
  const m = MAPS[mapIdx];
  $("hudMap").textContent = `${m.icon} ${m.name}`;
  $("hudWave").textContent = `Wave ${Math.max(1, wave)}/10`;
  $("hudGold").textContent = `🪙 ${gold}`;
  $("hudGate").textContent = `🏰 ${Math.max(0, Math.ceil(gateHp))}`;
  const sb = $("startWaveBtn");
  sb.disabled = phase !== "build";
  sb.textContent = phase === "battle" ? `🌊 Wave ${wave} — ${spawnQueue.length + enemies.length} left`
    : phase === "done" ? "—" : `▶ START WAVE ${wave + 1}${wave === 9 ? " · BOSS" : ""}`;
  // build bar
  const unlocked = new Set(unlockedTowers(meta));
  $("buildBar").innerHTML = TOWER_ORDER.map(id => {
    const d = TOWERS[id], un = unlocked.has(id);
    return `<button class="buildBtn ${selectedTool === id ? "sel" : ""} ${!un ? "locked" : gold < d.cost ? "cant" : ""}" data-tool="${id}">
      <span class="ic">${un ? d.icon : "🔒"}</span>${d.name}<br>${un ? "🪙" + d.cost : "Tree"}</button>`;
  }).join("");
  for (const b of $("buildBar").querySelectorAll("[data-tool]"))
    b.addEventListener("click", () => {
      audio.init();
      const id = b.dataset.tool;
      if (!unlocked.has(id)) { toast(`🔒 ${TOWERS[id].name} — unlock in the Ember Tree`); audio.play("error"); return; }
      selectedTool = id; closePanel(); audio.play("click");
      toast(`${TOWERS[id].icon} ${TOWERS[id].name} — ${TOWERS[id].desc} Tap a tile to build.`);
      updateHud();
    });
  const abs = unlockedAbilities(meta);
  $("abilityBar").innerHTML = abs.map(id => {
    const cd = Math.max(0, Math.ceil((abilityCd[id] || 0) - time));
    return `<button class="abilityBtn ${cd ? "cd" : ""}" data-ab="${id}">${ABILITIES[id].icon} ${ABILITIES[id].name}<small>${cd ? cd + "s" : "ready"}</small></button>`;
  }).join("");
  for (const b of $("abilityBar").querySelectorAll("[data-ab]"))
    b.addEventListener("click", () => useAbility(b.dataset.ab));
  updateWaveBar();
}
function updateWaveBar() {
  const done = waveTotal ? waveKilled / waveTotal : 0;
  $("waveFill").style.width = (phase === "battle" ? Math.min(100, done * 100) : 0) + "%";
  $("waveLabel").textContent = phase === "battle"
    ? `💀 ${kills} · ${spawnQueue.length + enemies.length} horde left`
    : phase === "build" ? `Build, then start wave ${wave + 1} · tap tiles to place ${TOWERS[selectedTool].name}` : "";
}
function openPanel(t) {
  selectedTower = t; hideGhost();
  const d = TOWERS[t.kind], b = bonuses();
  $("tpName").textContent = `${d.icon} ${d.name} ${"★".repeat(t.lvl)}`;
  $("tpStats").innerHTML = d.desc + (d.dmg ? `<br>Damage ${Math.round(d.dmg * b.dmgMul * Math.pow(1.75, t.lvl - 1))} · Range ${(d.range * b.rangeMul).toFixed(1)} · Rate ${(d.rate * b.rateMul).toFixed(2)}/s` : `<br>Income 🪙${d.income * t.lvl}/wave`);
  const upCost = t.lvl >= 3 ? null : Math.round(d.cost * .9 * t.lvl);
  $("tpUpgrade").disabled = upCost === null || gold < upCost;
  $("tpUpgrade").textContent = upCost === null ? "★ MAX" : `⬆ Upgrade 🪙${upCost}`;
  $("tpSell").textContent = `Sell 🪙${Math.floor(t.invested * .7)}`;
  $("towerPanel").classList.remove("hidden");
  audio.play("click");
  const range = d.range * b.rangeMul;
  ghostRing.scale.setScalar(Math.max(range, .01));
  ghostRing.position.set(t.x, .12, t.z);
  ghostRing.material.color.set(0xffd23e);
  ghostRing.visible = range > 0;
}
function closePanel() { selectedTower = null; $("towerPanel").classList.add("hidden"); ghostRing.visible = false; }
$("tpClose").addEventListener("click", closePanel);
$("tpUpgrade").addEventListener("click", () => {
  const t = selectedTower; if (!t || t.lvl >= 3) return;
  const cost = Math.round(TOWERS[t.kind].cost * .9 * t.lvl);
  if (gold < cost) return;
  gold -= cost; t.invested += cost; t.lvl++;
  scene.remove(t.group);
  t.group = towerMesh(t.kind, t.lvl);
  t.group.position.set(t.x, 0, t.z); t.group.scale.setScalar(.85); t.group.rotation.y = t.angle;
  scene.add(t.group);
  burst(t.x, 2.6, t.z, 0xffd23e, 22, 4.5);
  audio.play("upgrade");
  openPanel(t); updateHud();
});
$("tpSell").addEventListener("click", () => {
  const t = selectedTower; if (!t) return;
  gold += Math.floor(t.invested * .7);
  scene.remove(t.group);
  towers = towers.filter(x => x !== t);
  audio.play("sell"); closePanel(); updateHud();
});

// ---------- run flow ----------
function startRun(i) {
  mapIdx = i;
  for (const t of towers) scene.remove(t.group);
  towers = []; enemies = []; shots = []; particles = [];
  for (const bm of beams) scene.remove(bm.line);
  beams = [];
  buildWorld(MAPS[i]);
  const b = bonuses();
  gold = b.startGold; gateMax = Math.round(b.gateHp / 10); gateHp = gateMax;
  wave = 0; kills = 0; leaked = 0; phase = "build"; abilityCd = {}; abilityAim = null;
  speedMul = 1; $("speedBtn").textContent = "1×"; paused = false; $("pauseBtn").textContent = "⏸";
  closePanel(); hideGhost();
  showScreen(null);
  banner(`${MAPS[i].icon} ${MAPS[i].name}`);
  toast("Pick a tower below, tap a green tile to build. Then START WAVE.");
  audio.startMusic(MAPS[i].theme);
  updateHud();
}
$("playBtn").addEventListener("click", () => { audio.init(); audio.play("click"); audio.startMusic("menu"); showScreen("mapScreen"); });
$("treeBtn").addEventListener("click", () => { audio.init(); audio.play("click"); showScreen("treeScreen"); });
$("codexBtn").addEventListener("click", () => { audio.init(); audio.play("click"); showScreen("codexScreen"); });
for (const b of document.querySelectorAll("[data-back]"))
  b.addEventListener("click", () => { audio.play("click"); showScreen("menuScreen"); });
$("startWaveBtn").addEventListener("click", () => { audio.init(); startWave(); });
$("pauseBtn").addEventListener("click", () => { paused = !paused; $("pauseBtn").textContent = paused ? "▶" : "⏸"; audio.play("click"); });
$("speedBtn").addEventListener("click", () => { speedMul = speedMul >= 3 ? 1 : speedMul + 1; $("speedBtn").textContent = speedMul + "×"; audio.play("click"); });
$("muteBtn").addEventListener("click", () => {
  meta.settings.muted = !meta.settings.muted; saveMeta(meta);
  audio.setMuted(meta.settings.muted);
  $("muteBtn").textContent = meta.settings.muted ? "🔇" : "🔊";
});
$("quitBtn").addEventListener("click", () => { audio.play("click"); phase = "done"; audio.startMusic("menu"); showScreen("menuScreen"); });
$("resNext").addEventListener("click", () => startRun(Math.min(MAPS.length - 1, mapIdx + 1)));
$("resRetry").addEventListener("click", () => startRun(mapIdx));
$("resTree").addEventListener("click", () => showScreen("treeScreen"));
$("resMenu").addEventListener("click", () => showScreen("mapScreen"));

// ---------- loop ----------
let last = performance.now(), fpsCount = 0, fpsTime = 0, fps = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(.05, (now - last) / 1000);
  last = now;
  fpsCount++; fpsTime += dt;
  if (fpsTime >= 1) { fps = fpsCount; fpsCount = 0; fpsTime = 0; if (phase === "battle") updateHud(); }
  if (!paused && screen === "game") for (let i = 0; i < speedMul; i++) update(dt);
  render();
}
buildWorld(MAPS[0]);
resize();
showScreen("menuScreen");
$("muteBtn").textContent = meta.settings?.muted ? "🔇" : "🔊";
requestAnimationFrame(loop);
if (DEMO) {
  meta.embers = 9999;
  for (const u of UPGRADES) { meta.upgrades[u.id] = u.max; }
  startRun(0);
  gold = 4000;
  const spots = [["archer",5,6],["cannon",11,7],["frost",5,11],["lightning",12,12],["firemage",6,17],["ballista",11,18],["catapult",6,22],["goldmine",2,2]];
  for (const [kind, c, r] of spots) {
    let cc = c, rr = r, guard = 0;
    while (!cellFree(cc, rr) && guard++ < 60) { cc = (cc + 1) % COLS; if (cc === 0) rr = (rr + 1) % ROWS; }
    selectedTool = kind; placeTower(cc, rr);
  }
  selectedTool = "archer";
  wave = 6; startWave();
}
window.__game = {
  get state() { return phase; }, get screen() { return screen; }, get wave() { return wave; },
  get enemies() { return enemies.length; }, get kills() { return kills; }, get gold() { return gold; },
  get gateHp() { return gateHp; }, get fps() { return fps; }, get towers() { return towers.length; },
  startRun, startWave,
};
