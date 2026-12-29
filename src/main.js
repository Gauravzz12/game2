import "./style.css";
import { MAPS, COLS, ROWS, CELL, GY, W, H, rasterize } from "./maps.js";
import { TURRETS, TURRET_ORDER, ABILITIES, NODES, loadMeta, saveMeta, deriveStats } from "./meta.js";
import { initAudio, setMuted, isMuted, sfx } from "./audio.js";
import { createFrame, clearFrame, createFx, composite } from "./pixelfx/core/index.js";
import * as powFx from "./pixelfx/fx/explosions/cartoon-pow.js";
import * as lightningFx from "./pixelfx/fx/lightning/lightning-strike.js";

const $ = (id) => document.getElementById(id);
const stage = $("stage"), ctx = $("game").getContext("2d", { alpha: false });
const fxCtx = $("fx").getContext("2d");
ctx.imageSmoothingEnabled = false;
const DEMO = new URLSearchParams(location.search).has("demo");

const fxFrame = createFrame(W, H), fxImage = new ImageData(W, H);
let fxList = [];
function spawnFx(mod, x, y, speed = 2.8) {
  if (fxList.length > 8) return;
  fxList.push({ fx: createFx(mod, { x, y, seed: (Math.random() * 1e9) | 0 }), speed });
}

let meta = loadMeta();
let stats = deriveStats(meta);
if (DEMO) {
  meta = { v: 2, crystals: 9999, owned: NODES.map((n) => n.id), cleared: {}, best: {}, runs: 0 };
  stats = deriveStats(meta);
}

function stamp(body, head, size = 16) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d");
  g.fillStyle = "rgba(0,0,0,0.25)"; g.beginPath(); g.ellipse(size / 2, size * 0.82, size * 0.34, size * 0.14, 0, 0, 7); g.fill();
  g.fillStyle = body; g.beginPath(); g.arc(size / 2, size * 0.58, size * 0.34, 0, 7); g.fill();
  g.fillStyle = head; g.beginPath(); g.arc(size / 2, size * 0.4, size * 0.24, 0, 7); g.fill();
  g.beginPath(); g.moveTo(size * 0.28, size * 0.34); g.lineTo(size * 0.1, size * 0.2); g.lineTo(size * 0.34, size * 0.24); g.fill();
  g.beginPath(); g.moveTo(size * 0.72, size * 0.34); g.lineTo(size * 0.9, size * 0.2); g.lineTo(size * 0.66, size * 0.24); g.fill();
  return c;
}
const STAMPS = [
  stamp("#5d8a3c", "#7fae4e"), stamp("#3f7031", "#55853e"), stamp("#8a4a2a", "#7fae4e"),
  stamp("#6e5a38", "#4c8439"), stamp("#5a3a6e", "#7fae4e"), stamp("#6e6e72", "#4c8439"),
  stamp("#2f5c28", "#55853e", 26), stamp("#3a3a42", "#55853e", 32),
];
const TURRET_IMG = {};
for (const n of TURRET_ORDER) {
  const i = new Image();
  i.src = `/sprites/${{ archer: "archer", cannon: "cannon", flame: "mage", mortar: "catapult", frost: "frost", laser: "ballista", tesla: "lightning" }[n]}.png`;
  TURRET_IMG[n] = i;
}

let screen = "title";
let mapIdx = 0, map = null, field = null;
let turrets = [], projectiles = [], beams = [], shells = [], particles = [], texts = [];
let baseHp = 50, baseMax = 50, kills = 0, leaked = 0, spawned = 0, toSpawn = 0, spawnAcc = 0;
let time = 0, battleTime = 0, speedMul = 1, paused = false, shake = 0, flashRed = 0, fps = 60;
let tool = "archer", selected = null, abilityArm = null, abilityCd = {};
let runCrystals = 0, won = false, chiefSpawned = false;
const mapCanvas = document.createElement("canvas"); mapCanvas.width = W; mapCanvas.height = H;
const bloodCanvas = document.createElement("canvas"); bloodCanvas.width = W; bloodCanvas.height = H;
const bloodCtx = bloodCanvas.getContext("2d");
let bloodStamps = 0;

const CAP = 6144;
const ox = new Float32Array(CAP), oy = new Float32Array(CAP), ovx = new Float32Array(CAP), ovy = new Float32Array(CAP);
const ohp = new Float32Array(CAP), omax = new Float32Array(CAP), ospeed = new Float32Array(CAP);
const otype = new Uint8Array(CAP), ostate = new Uint8Array(CAP), ophase = new Float32Array(CAP);
const oslowUntil = new Float32Array(CAP), oburnUntil = new Float32Array(CAP), oburnDps = new Float32Array(CAP), oampUntil = new Float32Array(CAP);
const ohit = new Int32Array(CAP);
const freeStack = new Int32Array(CAP); let freeTop = CAP;
for (let i = 0; i < CAP; i++) freeStack[i] = CAP - 1 - i;
let alive = 0, projId = 1;
const OTYPES = [
  { id: "goblin", hp: 7, speed: 58, r: 5, leak: 1, size: 13 },
  { id: "grunt", hp: 16, speed: 44, r: 6, leak: 1, size: 15 },
  { id: "bomber", hp: 11, speed: 66, r: 5.5, leak: 3, size: 14 },
  { id: "shield", hp: 55, speed: 36, r: 7, leak: 2, size: 16, armor: 0.5 },
  { id: "shaman", hp: 30, speed: 40, r: 6, leak: 2, size: 15 },
  { id: "warg", hp: 24, speed: 92, r: 6.5, leak: 2, size: 16 },
  { id: "ogre", hp: 320, speed: 27, r: 10, leak: 8, size: 24 },
  { id: "chief", hp: 2600, speed: 21, r: 13, leak: 30, size: 30 },
];
function spawnOrc(typeIdx, sx, sy) {
  if (!freeTop) return;
  const i = freeStack[--freeTop], t = OTYPES[typeIdx];
  ox[i] = sx + (Math.random() - 0.5) * 56; oy[i] = sy - Math.random() * 26;
  ovx[i] = 0; ovy[i] = t.speed * 0.5;
  ohp[i] = omax[i] = t.hp * map.hpMul * (1 + spawned / map.total * 0.55);
  ospeed[i] = t.speed * map.speedMul * (0.88 + Math.random() * 0.28);
  otype[i] = typeIdx; ostate[i] = 1; ophase[i] = Math.random() * 9;
  oslowUntil[i] = oburnUntil[i] = oampUntil[i] = 0; ohit[i] = 0;
  alive++;
}
function killOrc(i, byPlayer = true) {
  if (!ostate[i]) return;
  ostate[i] = 0; freeStack[freeTop++] = i; alive--;
  if (byPlayer) {
    kills++;
    if (bloodStamps < 2600 && Math.random() < 0.5) {
      bloodStamps++;
      bloodCtx.fillStyle = `rgba(110,26,30,${0.25 + Math.random() * 0.3})`;
      bloodCtx.beginPath(); bloodCtx.ellipse(ox[i], oy[i], 5 + Math.random() * 7, 3 + Math.random() * 4, Math.random() * 3, 0, 7); bloodCtx.fill();
    }
    if (otype[i] === 2) { spawnFx(powFx, ox[i], oy[i], 3); damageCircle(ox[i], oy[i], 40, 16); }
  }
}
function damageOrc(i, dmg) {
  if (!ostate[i]) return;
  const t = OTYPES[otype[i]];
  if (t.armor) dmg *= 1 - t.armor;
  if (time < oampUntil[i]) dmg *= 1.6;
  ohp[i] -= dmg;
  if (ohp[i] <= 0) killOrc(i);
}
const GW = 24, GH = 40;
const gridHead = new Int32Array(GW * GH), gridNext = new Int32Array(CAP);
function rebuildGrid() {
  gridHead.fill(-1);
  for (let i = 0; i < CAP; i++) {
    if (!ostate[i]) continue;
    const cx = Math.max(0, Math.min(GW - 1, (ox[i] / 20) | 0));
    const cy = Math.max(0, Math.min(GH - 1, (oy[i] / 20) | 0));
    const k = cy * GW + cx;
    gridNext[i] = gridHead[k]; gridHead[k] = i;
  }
}
function eachNear(x, y, r, cap, fn) {
  const x0 = Math.max(0, ((x - r) / 20) | 0), x1 = Math.min(GW - 1, ((x + r) / 20) | 0);
  const y0 = Math.max(0, ((y - r) / 20) | 0), y1 = Math.min(GH - 1, ((y + r) / 20) | 0);
  let checked = 0;
  outer: for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    let i = gridHead[cy * GW + cx];
    while (i !== -1) {
      if (++checked > cap) break outer;
      fn(i);
      i = gridNext[i];
    }
  }
}
function damageCircle(x, y, r, dmg, knock = 0) {
  eachNear(x, y, r, 600, (i) => {
    const dx = ox[i] - x, dy = oy[i] - y, d2 = dx * dx + dy * dy;
    if (d2 < r * r) {
      if (knock) { const d = Math.sqrt(d2) || 1; ovx[i] += dx / d * knock; ovy[i] += dy / d * knock - knock * 0.35; }
      damageOrc(i, dmg);
    }
  });
}

function renderMap() {
  const g = mapCanvas.getContext("2d");
  g.fillStyle = map.land; g.fillRect(0, 0, W, H);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++)
    if ((c + r) % 2 === 0) { g.fillStyle = map.landAlt; g.fillRect(c * CELL, GY + r * CELL, CELL, CELL); }
  let seed = 1234 + mapIdx * 999;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  g.fillStyle = "rgba(0,0,0,0.10)";
  for (let i = 0; i < 700; i++) g.fillRect(rnd() * W, GY + rnd() * ROWS * CELL, 3, 2);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (!field.corridor[r * COLS + c]) continue;
    g.fillStyle = (c + r) % 2 ? map.dirt : map.dirtAlt;
    g.fillRect(c * CELL, GY + r * CELL, CELL, CELL);
  }
  g.fillStyle = "rgba(0,0,0,0.12)";
  for (let i = 0; i < 500; i++) {
    const c = (rnd() * COLS) | 0, r = (rnd() * ROWS) | 0;
    if (field.corridor[r * COLS + c]) g.fillRect(c * CELL + rnd() * 16, GY + r * CELL + rnd() * 16, 4, 3);
  }
  g.strokeStyle = map.wall; g.lineWidth = 3; g.lineCap = "round"; g.beginPath();
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (!field.corridor[r * COLS + c]) continue;
    const x = c * CELL, y = GY + r * CELL;
    const open = (cc, rr) => cc >= 0 && rr >= 0 && cc < COLS && rr < ROWS && field.corridor[rr * COLS + cc];
    if (!open(c, r - 1)) { g.moveTo(x, y); g.lineTo(x + CELL, y); }
    if (!open(c, r + 1)) { g.moveTo(x, y + CELL); g.lineTo(x + CELL, y + CELL); }
    if (!open(c - 1, r)) { g.moveTo(x, y); g.lineTo(x, y + CELL); }
    if (!open(c + 1, r)) { g.moveTo(x + CELL, y); g.lineTo(x + CELL, y + CELL); }
  }
  g.stroke();
  for (const s of field.slots) {
    g.fillStyle = "#5a4230"; g.fillRect(s.x - 11, s.y - 11, 22, 22);
    g.fillStyle = "#6e5138"; g.fillRect(s.x - 11, s.y - 11, 22, 4); g.fillRect(s.x - 11, s.y + 7, 22, 4);
    g.strokeStyle = "rgba(0,0,0,0.35)"; g.lineWidth = 1.5; g.strokeRect(s.x - 11, s.y - 11, 22, 22);
  }
  for (const sp of field.spawns) {
    g.fillStyle = "#c84040"; g.font = "bold 30px sans-serif"; g.textAlign = "center";
    g.fillText("!", sp.x, GY + 26);
    g.beginPath(); g.arc(sp.x, GY + 34, 5, 0, 7); g.fill();
  }
  for (let c = 0; c < COLS; c++) {
    if (!field.corridor[(ROWS - 1) * COLS + c]) continue;
    g.fillStyle = "#a83232"; g.fillRect(c * CELL, GY + ROWS * CELL - 12, CELL, 12);
    g.strokeStyle = "#e8e2cc"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(c * CELL, GY + ROWS * CELL); g.lineTo(c * CELL + CELL, GY + ROWS * CELL - 12); g.stroke();
  }
  g.fillStyle = "#17130d"; g.fillRect(0, 0, W, GY);
  g.fillRect(0, GY + ROWS * CELL, W, H - GY - ROWS * CELL);
}

// ---------- run flow ----------
function banner(txt) {
  const b = $("banner"); b.textContent = txt;
  b.classList.remove("show"); void b.offsetWidth; b.classList.add("show");
}
function hint(txt) { $("hint").textContent = txt || ""; $("hint").style.display = txt ? "block" : "none"; }
function copiesLeft(kind) {
  return stats.copies[kind] - turrets.filter((t) => t.kind === kind).length;
}
function loadMap(idx) {
  mapIdx = idx; map = MAPS[idx]; field = rasterize(map);
  turrets = []; projectiles = []; beams = []; shells = []; particles = []; texts = []; fxList = [];
  ostate.fill(0); freeTop = CAP;
  for (let i = 0; i < CAP; i++) freeStack[i] = CAP - 1 - i;
  alive = 0; kills = 0; leaked = 0; spawned = 0; toSpawn = map.total; spawnAcc = 0;
  baseMax = baseHp = stats.baseHp; battleTime = 0; chiefSpawned = false;
  selected = null; abilityArm = null; abilityCd = {};
  bloodCtx.clearRect(0, 0, W, H); bloodStamps = 0;
  renderMap();
  screen = "build";
  showScreen();
  banner("BUILD PHASE");
  hint("Drag pads to place · drag turret to aim");
  updateHud();
}
function startBattle() {
  if (screen !== "build") return;
  screen = "battle"; hint("");
  banner("SIR, THEY'RE COMING!");
  sfx.horn && sfx.horn();
  showScreen(); updateHud();
}
function endRun(didWin) {
  won = didWin; screen = "results";
  const clearBonus = didWin ? 120 + mapIdx * 90 : 0;
  const cleanBonus = didWin && leaked === 0 ? 150 : 0;
  runCrystals = Math.round((kills / 4.5 + clearBonus + cleanBonus) * stats.payMul);
  meta.crystals += runCrystals; meta.runs++;
  if (didWin) meta.cleared[map.id] = true;
  meta.best[map.id] = Math.max(meta.best[map.id] || 0, kills);
  saveMeta(meta);
  $("resTitle").textContent = didWin ? "THE LINE HOLDS, SIR!" : "THE GATE HAS FALLEN";
  $("resBody").innerHTML =
    `${map.name}<br>💀 ${kills.toLocaleString()} orcs down · ${leaked} leaked<br>` +
    (cleanBonus ? `✨ Clean clear bonus!<br>` : "") +
    `<b>💎 +${runCrystals} crystals</b> (bank: ${meta.crystals})<br>` +
    `<span class="dim">Losing still pays. Spend crystals, come back stronger.</span>`;
  showScreen(); updateHud();
}

// ---------- placement / aiming ----------
function nearestCorridorAngle(x, y) {
  let best = 1e9, ba = Math.PI / 2;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (!field.corridor[r * COLS + c]) continue;
    const cx = c * CELL + 10, cy = GY + r * CELL + 10;
    const d = (cx - x) ** 2 + (cy - y) ** 2;
    if (d < best) { best = d; ba = Math.atan2(cy - y, cx - x); }
  }
  return ba;
}
function placeAt(slot) {
  if (slot.turret || copiesLeft(tool) <= 0 || !stats.unlocked.has(tool)) return false;
  const def = TURRETS[tool];
  const t = {
    kind: tool, slot, x: slot.x, y: slot.y, cd: Math.random() * 0.3,
    aim: nearestCorridorAngle(slot.x, slot.y), phase: Math.random() * 9, angle: 0,
    tx: slot.x + Math.cos(nearestCorridorAngle(slot.x, slot.y)) * 130,
    ty: slot.y + Math.sin(nearestCorridorAngle(slot.x, slot.y)) * 130,
  };
  t.angle = t.aim;
  slot.turret = t; turrets.push(t);
  sfx.place && sfx.place();
  updateHud();
  return true;
}
function removeTurret(t) {
  t.slot.turret = null;
  turrets = turrets.filter((x) => x !== t);
  if (selected === t) selected = null;
  updateHud();
}
let drag = null; // {mode:'place'|'aim'|'ability', turret}
function stagePos(ev) {
  const rect = stage.getBoundingClientRect();
  return { x: (ev.clientX - rect.left) / rect.width * W, y: (ev.clientY - rect.top) / rect.height * H };
}
stage.addEventListener("pointerdown", (ev) => {
  initAudio();
  if (screen !== "build" && screen !== "battle") return;
  const p = stagePos(ev);
  if (abilityArm) { fireAbility(abilityArm, p.x, p.y); abilityArm = null; updateHud(); return; }
  const nearTurret = turrets.find((t) => Math.hypot(t.x - p.x, t.y - p.y) < 26);
  if (nearTurret && screen === "build") {
    selected = nearTurret;
    drag = { mode: "aim", turret: nearTurret };
    updateHud(); return;
  }
  if (screen === "build") {
    drag = { mode: "place" };
    const slot = field.slots.find((s) => Math.hypot(s.x - p.x, s.y - p.y) < 24);
    if (slot) placeAt(slot);
  }
});
stage.addEventListener("pointermove", (ev) => {
  if (!drag) return;
  const p = stagePos(ev);
  if (drag.mode === "place") {
    const slot = field.slots.find((s) => Math.hypot(s.x - p.x, s.y - p.y) < 24);
    if (slot) placeAt(slot);
  } else if (drag.mode === "aim") {
    const t = drag.turret, def = TURRETS[t.kind];
    if (def.zone) {
      const d = Math.hypot(p.x - t.x, p.y - t.y), max = def.range;
      const s = d > max ? max / d : 1;
      t.tx = t.x + (p.x - t.x) * s; t.ty = t.y + (p.y - t.y) * s;
      t.aim = Math.atan2(t.ty - t.y, t.tx - t.x);
    } else if (!def.omni) {
      t.aim = Math.atan2(p.y - t.y, p.x - t.x);
    }
  }
});
addEventListener("pointerup", () => { drag = null; });

// ---------- abilities ----------
function fireAbility(id, x, y) {
  if ((abilityCd[id] || 0) > time) return;
  abilityCd[id] = time + ABILITIES[id].cd;
  if (id === "artillery") {
    shells.push({ x, y: y - 260, tx: x, ty: y, t: 0, dur: 0.55, dmg: 240 * stats.dmgMul, splash: 74, knock: 120, big: true });
    sfx.boom && sfx.boom();
  } else if (id === "strafe") {
    for (let i = 0; i < 9; i++)
      shells.push({ x: x - 160 + i * 40, y: y - 200, tx: x - 160 + i * 40, ty: y, t: -i * 0.09, dur: 0.5, dmg: 130 * stats.dmgMul, splash: 46, knock: 40, fire: true });
    banner("🐉 DRAGON STRAFE");
  } else if (id === "orbital") {
    beams.push({ pts: [[x, 0], [x, H]], t: 1.6, orbital: true, x });
    banner("☀️ SUNBEAM");
  } else if (id === "nuke") {
    shells.push({ x, y: y - 320, tx: x, ty: y, t: 0, dur: 0.9, dmg: 1500 * stats.dmgMul, splash: 190, knock: 220, big: true });
    banner("☄️ METEOR INBOUND");
  }
  updateHud();
}

// ---------- battle update ----------
function pickType() {
  const p = spawned / map.total, r = Math.random();
  if (p > 0.92 && !chiefSpawned) { chiefSpawned = true; return 7; }
  if (p > 0.55 && r < 0.012) return 6;
  if (p > 0.4 && r < 0.05) return 5;
  if (p > 0.3 && r < 0.09) return 4;
  if (p > 0.2 && r < 0.17) return 3;
  if (p > 0.12 && r < 0.27) return 2;
  if (r < 0.45) return 1;
  return 0;
}
function flowDir(x, y) {
  const c = Math.max(0, Math.min(COLS - 1, (x / CELL) | 0));
  const r = Math.max(0, Math.min(ROWS - 1, ((y - GY) / CELL) | 0));
  let best = field.dist[r * COLS + c], bx = 0, by = 1;
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const nc = c + dc, nr = r + dr;
    if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
    const d = field.dist[nr * COLS + nc];
    if (d >= 0 && (best < 0 || d < best)) {
      best = d;
      bx = nc * CELL + 10 - x; by = GY + nr * CELL + 10 - y;
    }
  }
  const L = Math.hypot(bx, by) || 1;
  return [bx / L, by / L];
}
function updateOrcs(dt) {
  // spawn director: trickle -> stream -> flood
  if (toSpawn > 0) {
    const p = spawned / map.total;
    const rate = (10 + p * 95) * (DEMO ? 2.6 : 1);
    spawnAcc += rate * dt;
    while (spawnAcc >= 1 && toSpawn > 0) {
      spawnAcc -= 1; toSpawn--; spawned++;
      const sp = field.spawns[(Math.random() * field.spawns.length) | 0];
      spawnOrc(pickType(), sp.x, sp.y);
    }
  }
  rebuildGrid();
  for (let i = 0; i < CAP; i++) {
    if (!ostate[i]) continue;
    if (time < oburnUntil[i]) { ohp[i] -= oburnDps[i] * dt; if (ohp[i] <= 0) { killOrc(i); continue; } }
    let [fx, fy] = flowDir(ox[i], oy[i]);
    if (map.id === "swamp" && oy[i] > GY + 150 && oy[i] < GY + 330) {
      const tx = (ophase[i] % 2 < 1) ? 100 : 380, ty = GY + 300;
      const dx = tx - ox[i], dy = ty - oy[i], L = Math.hypot(dx, dy) || 1;
      fx = dx / L; fy = dy / L;
    }
    let sp = ospeed[i];
    if (time < oslowUntil[i]) sp *= 0.5;
    // separation (capped)
    let sx = 0, sy = 0, checked = 0;
    const cx = Math.max(0, Math.min(GW - 1, (ox[i] / 20) | 0)), cy = Math.max(0, Math.min(GH - 1, (oy[i] / 20) | 0));
    outer: for (let gy = Math.max(0, cy - 1); gy <= Math.min(GH - 1, cy + 1); gy++)
      for (let gx = Math.max(0, cx - 1); gx <= Math.min(GW - 1, cx + 1); gx++) {
        let j = gridHead[gy * GW + gx];
        while (j !== -1) {
          if (j !== i && ++checked <= 8) {
            const dx = ox[i] - ox[j], dy = oy[i] - oy[j], d2 = dx * dx + dy * dy;
            if (d2 > 0.01 && d2 < 144) { const w = (1 - d2 / 144) * 46; sx += dx / 12 * w; sy += dy / 12 * w; }
          }
          if (checked > 8) break outer;
          j = gridNext[j];
        }
      }
    const lane = Math.sin(ophase[i] * 3.1) * 20;
    const k = Math.min(1, dt * 5);
    ovx[i] += (fx * sp - fy * lane * 0.55 + sx - ovx[i]) * k;
    ovy[i] += (fy * sp + fx * lane * 0.55 + sy - ovy[i]) * k;
    ox[i] += ovx[i] * dt; oy[i] += ovy[i] * dt;
    // keep inside corridor-ish: if in wall cell, push back toward flow
    const c = Math.max(0, Math.min(COLS - 1, (ox[i] / CELL) | 0));
    const r = Math.max(0, Math.min(ROWS - 1, ((oy[i] - GY) / CELL) | 0));
    if (oy[i] > GY && !field.corridor[r * COLS + c]) {
      ox[i] += fx * 60 * dt; oy[i] += fy * 60 * dt;
    }
    if (oy[i] > GY + ROWS * CELL - 8) {
      leaked += OTYPES[otype[i]].leak;
      baseHp -= OTYPES[otype[i]].leak;
      flashRed = 0.35; shake = Math.max(shake, 4);
      killOrc(i, false);
      if (baseHp <= 0) { baseHp = 0; endRun(false); return; }
    }
  }
  if (toSpawn <= 0 && alive === 0 && screen === "battle") endRun(true);
}

function wallAt(x, y) {
  const c = (x / CELL) | 0, r = ((y - GY) / CELL) | 0;
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return true;
  return !field.corridor[r * COLS + c];
}
function updateWeapons(dt) {
  for (const t of turrets) {
    const def = TURRETS[t.kind];
    t.cd -= dt;
    if (!def.omni && !def.zone)
      t.angle = t.aim + Math.sin(time * def.sweep * 2.2 + t.phase) * def.arc / 2;
    if (t.cd > 0) continue;
    const dmg = def.dmg * stats.dmgMul;
    if (t.kind === "flame") {
      t.cd = 0.1;
      eachNear(t.x, t.y, def.range, 400, (i) => {
        const dx = ox[i] - t.x, dy = oy[i] - t.y, d = Math.hypot(dx, dy);
        if (d > def.range || d < 6) return;
        const dot = (dx * Math.cos(t.angle) + dy * Math.sin(t.angle)) / d;
        if (dot > Math.cos(def.cone)) {
          oburnUntil[i] = time + 2.2; oburnDps[i] = 9 * stats.dmgMul; oampUntil[i] = time + 1.2;
          damageOrc(i, dmg);
        }
      });
      for (let p = 0; p < 3; p++) {
        const a = t.angle + (Math.random() - 0.5) * def.cone * 1.6, sp = 190 + Math.random() * 90;
        particles.push({ x: t.x, y: t.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0.45, col: Math.random() < 0.5 ? "#e87a2a" : "#f2b13e", r: 4 + Math.random() * 4 });
      }
    } else if (t.kind === "laser") {
      t.cd = 0.1;
      // ray march with bounces off corridor walls
      let x = t.x, y = t.y, a = t.angle;
      const pts = [[x, y]];
      let remaining = def.range * 1.7;
      for (let bounce = 0; bounce <= 3 && remaining > 0; bounce++) {
        let stepped = 0, hitWall = false;
        while (stepped < remaining) {
          const nx = x + Math.cos(a) * 8, ny = y + Math.sin(a) * 8;
          if (wallAt(nx, ny) && stepped > 24) { hitWall = true; break; }
          x = nx; y = ny; stepped += 8;
          eachNear(x, y, 9, 24, (i) => {
            if (Math.hypot(ox[i] - x, oy[i] - y) < 10) damageOrc(i, dmg);
          });
        }
        pts.push([x, y]);
        remaining -= stepped;
        if (!hitWall) break;
        // reflect: try x-flip vs y-flip
        if (wallAt(x + Math.cos(a) * 10, y)) a = Math.PI - a; else a = -a;
      }
      beams.push({ pts, t: 0.09 });
    } else if (t.kind === "tesla") {
      t.cd = 1 / (def.rate * stats.rateMul);
      let from = { x: t.x, y: t.y }, hitSet = new Set(), pts = [[t.x, t.y]];
      for (let hop = 0; hop < def.chain; hop++) {
        let best = -1, bd = hop === 0 ? def.range : 78;
        eachNear(from.x, from.y, bd, 300, (i) => {
          if (hitSet.has(i)) return;
          const d = Math.hypot(ox[i] - from.x, oy[i] - from.y);
          if (d < bd) { bd = d; best = i; }
        });
        if (best < 0) break;
        hitSet.add(best);
        pts.push([ox[best], oy[best]]);
        damageOrc(best, dmg * Math.pow(0.8, hop));
        from = { x: ox[best], y: oy[best] };
      }
      if (pts.length > 1) { beams.push({ pts, t: 0.14, electric: true }); sfx.zap && sfx.zap(); }
    } else if (t.kind === "mortar") {
      t.cd = 1 / (def.rate * stats.rateMul);
      shells.push({
        x: t.x, y: t.y, tx: t.tx + (Math.random() - 0.5) * 44, ty: t.ty + (Math.random() - 0.5) * 44,
        t: 0, dur: 0.85, dmg, splash: def.splash, knock: def.knock,
      });
      sfx.shoot && sfx.shoot();
    } else {
      t.cd = 1 / (def.rate * stats.rateMul);
      projectiles.push({
        id: projId++, x: t.x, y: t.y,
        vx: Math.cos(t.angle) * def.projSpeed, vy: Math.sin(t.angle) * def.projSpeed,
        dmg, pierce: def.pierce, splash: def.splash || 0, knock: def.knock || 0,
        slow: def.slow || 0, life: def.range / def.projSpeed, kind: t.kind,
      });
      if (t.kind === "cannon") sfx.boom && sfx.boom(); else sfx.shoot && sfx.shoot();
    }
  }
  // projectiles (piercing, sweep — no lock-on)
  for (const p of [...projectiles]) {
    p.life -= dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    let dead = p.life <= 0;
    eachNear(p.x, p.y, 12, 60, (i) => {
      if (dead || ohit[i] === p.id) return;
      if (Math.hypot(ox[i] - p.x, oy[i] - p.y) < OTYPES[otype[i]].r + 4) {
        ohit[i] = p.id;
        if (p.slow) oslowUntil[i] = time + 1.6;
        if (p.splash) { damageCircle(p.x, p.y, p.splash, p.dmg, p.knock); spawnFx(powFx, p.x, p.y, 3.2); dead = true; }
        else {
          damageOrc(i, p.dmg);
          if (--p.pierce < 0) dead = true;
        }
      }
    });
    if (dead) projectiles.splice(projectiles.indexOf(p), 1);
  }
  // shells (mortar / abilities)
  for (const s of [...shells]) {
    s.t += dt / s.dur;
    if (s.t >= 1) {
      shells.splice(shells.indexOf(s), 1);
      damageCircle(s.tx, s.ty, s.splash, s.dmg, s.knock || 0);
      spawnFx(powFx, s.tx, s.ty, s.big ? 1.8 : 2.6);
      shake = Math.max(shake, s.big ? 9 : 3);
      sfx.boom && sfx.boom();
      for (let p = 0; p < (s.big ? 26 : 10); p++)
        particles.push({ x: s.tx, y: s.ty, vx: (Math.random() - 0.5) * 240, vy: (Math.random() - 0.5) * 240, t: 0.5, col: s.fire ? "#e87a2a" : "#c8b088", r: 3 + Math.random() * 4 });
    }
  }
  // orbital beam damage
  for (const b of beams) if (b.orbital) damageCircle(b.x, H / 2, 9999, 0), eachNear(b.x, H / 2, 500, 2000, (i) => {
    if (Math.abs(ox[i] - b.x) < 30) damageOrc(i, 90 * stats.dmgMul * dt);
  });
  for (const b of [...beams]) { b.t -= dt; if (b.t <= 0) beams.splice(beams.indexOf(b), 1); }
  for (const p of [...particles]) {
    p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.t <= 0) particles.splice(particles.indexOf(p), 1);
  }
  if (particles.length > 700) particles.splice(0, particles.length - 700);
}

// ---------- draw ----------
function drawArc(t) {
  const def = TURRETS[t.kind];
  ctx.save();
  if (def.zone) {
    ctx.strokeStyle = "rgba(255,220,120,0.8)"; ctx.lineWidth = 2; ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.arc(t.tx, t.ty, def.splash, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.arc(t.x, t.y, def.range, 0, 7);
    ctx.strokeStyle = "rgba(255,255,255,0.25)"; ctx.stroke();
  } else if (def.omni) {
    ctx.strokeStyle = "rgba(255,233,138,0.5)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(t.x, t.y, def.range, 0, 7); ctx.stroke();
  } else {
    ctx.fillStyle = "rgba(255,255,255,0.13)";
    ctx.beginPath(); ctx.moveTo(t.x, t.y);
    ctx.arc(t.x, t.y, def.range, t.aim - def.arc / 2, t.aim + def.arc / 2);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.55)"; ctx.lineWidth = 1.6; ctx.stroke();
  }
  ctx.restore();
}
function draw() {
  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  if (map) {
    ctx.drawImage(mapCanvas, 0, 0);
    ctx.drawImage(bloodCanvas, 0, 0);
    if (screen === "build") for (const t of turrets) drawArc(t);
    if (selected && screen === "battle") drawArc(selected);
    // shells shadows + bodies
    for (const s of shells) {
      if (s.t < 0) continue;
      const x = s.x + (s.tx - s.x) * s.t, y = s.y + (s.ty - s.y) * s.t;
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.beginPath(); ctx.ellipse(x, y, 7, 3.5, 0, 0, 7); ctx.fill();
      ctx.fillStyle = "#2c313a";
      ctx.beginPath(); ctx.arc(x, y - Math.sin(s.t * Math.PI) * 90, s.big ? 10 : 7, 0, 7); ctx.fill();
    }
    // orcs (tiny stamps — the mass is the spectacle)
    for (let i = 0; i < CAP; i++) {
      if (!ostate[i]) continue;
      const t = OTYPES[otype[i]], img = STAMPS[otype[i]];
      const hop = Math.abs(Math.sin(time * 9 + ophase[i])) * 1.6;
      const burning = time < oburnUntil[i];
      if (burning && Math.random() < 0.3)
        particles.push({ x: ox[i], y: oy[i] - 6, vx: 0, vy: -46, t: 0.35, col: "#e87a2a", r: 3 });
      ctx.drawImage(img, ox[i] - t.size / 2, oy[i] - t.size / 2 - hop, t.size, t.size);
    }
    // turrets
    for (const t of turrets) {
      const img = TURRET_IMG[t.kind], size = 34;
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.beginPath(); ctx.ellipse(t.x, t.y + 12, 15, 6, 0, 0, 7); ctx.fill();
      ctx.save(); ctx.translate(t.x, t.y);
      if (t.kind === "cannon" || t.kind === "mortar" || t.kind === "laser") ctx.rotate(t.angle + Math.PI / 2);
      if (img && img.complete && img.naturalWidth) {
        const h = size * img.naturalHeight / img.naturalWidth;
        ctx.drawImage(img, -size / 2, -h / 2, size, h);
      } else {
        ctx.fillStyle = "#6e5138"; ctx.beginPath(); ctx.arc(0, 0, 13, 0, 7); ctx.fill();
        ctx.font = "16px sans-serif"; ctx.textAlign = "center";
        ctx.fillText(TURRETS[t.kind].icon, 0, 6);
      }
      ctx.restore();
      if (selected === t) {
        ctx.strokeStyle = "#ffd23e"; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(t.x, t.y, 20, 0, 7); ctx.stroke();
      }
    }
    // projectiles
    ctx.strokeStyle = "#f2e4c8"; ctx.lineWidth = 2.2; ctx.lineCap = "round"; ctx.beginPath();
    for (const p of projectiles) {
      const L = Math.hypot(p.vx, p.vy) || 1;
      ctx.moveTo(p.x - p.vx / L * 7, p.y - p.vy / L * 7);
      ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    // beams
    for (const b of beams) {
      ctx.strokeStyle = b.electric ? "#ffe98a" : b.orbital ? "#fff2b0" : "#ffd23e";
      ctx.lineWidth = b.orbital ? 34 : 3;
      ctx.globalAlpha = b.orbital ? 0.5 : 0.9;
      ctx.beginPath();
      b.pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    for (const p of particles) {
      ctx.fillStyle = p.col;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
    }
  } else {
    ctx.fillStyle = "#7a9a3e"; ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
  if (flashRed > 0) { ctx.fillStyle = `rgba(200,40,40,${flashRed * 0.45})`; ctx.fillRect(0, 0, W, H); }
  // HUD drawn in-canvas like the real game: health bar + counts
  if (screen === "build" || screen === "battle") {
    ctx.fillStyle = "#17130d"; ctx.fillRect(0, 0, W, GY);
    ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#e8e2cc";
    ctx.fillText("GATE HEALTH", W / 2, 13);
    ctx.fillStyle = "#4a2020"; ctx.fillRect(W / 2 - 110, 17, 220, 12);
    ctx.fillStyle = "#c84040"; ctx.fillRect(W / 2 - 110, 17, 220 * Math.max(0, baseHp / baseMax), 12);
    ctx.fillStyle = "#fff"; ctx.font = "bold 11px sans-serif";
    ctx.fillText(`${Math.ceil(baseHp)} / ${baseMax}`, W / 2, 27);
    ctx.textAlign = "left"; ctx.font = "bold 13px sans-serif";
    ctx.fillText(`💎 ${meta.crystals}`, 10, 25);
    ctx.textAlign = "right";
    ctx.fillText(`🟢 ${(toSpawn + alive).toLocaleString()}  💀 ${kills.toLocaleString()}`, W - 10, 25);
  }
}

// ---------- UI ----------
function showScreen() {
  $("titleScreen").style.display = screen === "title" ? "flex" : "none";
  $("resultsScreen").style.display = screen === "results" ? "flex" : "none";
  $("treeScreen").style.display = screen === "tree" ? "flex" : "none";
  $("buildBar").style.display = screen === "build" ? "flex" : "none";
  $("abilityBar").style.display = screen === "battle" ? "flex" : "none";
  $("startBtn").style.display = screen === "build" ? "block" : "none";
  $("recallBtn").style.display = screen === "build" ? "block" : "none";
  $("selBar").style.display = screen === "build" && selected ? "flex" : "none";
  if (screen === "title") renderTitle();
  if (screen === "tree") renderTree();
}
function renderTitle() {
  $("crystalLine").textContent = `💎 ${meta.crystals} crystals · ${meta.runs} runs`;
  $("mapList").innerHTML = MAPS.map((m, i) => {
    const locked = i > 0 && !meta.cleared[MAPS[i - 1].id] && !DEMO;
    return `<button class="mapBtn" data-map="${i}" ${locked ? "disabled" : ""}>
      <b>${locked ? "🔒 " : meta.cleared[m.id] ? "✅ " : ""}${m.name}</b>
      <span>${m.blurb} · ${m.total.toLocaleString()} orcs${meta.best[m.id] ? ` · best 💀 ${meta.best[m.id].toLocaleString()}` : ""}</span>
    </button>`;
  }).join("");
  document.querySelectorAll("[data-map]").forEach((b) =>
    b.addEventListener("click", () => { initAudio(); loadMap(parseInt(b.dataset.map)); }));
}
function renderTree() {
  $("treeCrystals").textContent = `💎 ${meta.crystals}`;
  $("treeList").innerHTML = NODES.map((n) => {
    const owned = meta.owned.includes(n.id);
    const prereqOk = !n.prereq || meta.owned.includes(n.prereq);
    const afford = meta.crystals >= n.cost;
    return `<button class="node ${owned ? "owned" : ""}" data-node="${n.id}" ${owned || !prereqOk || !afford ? "disabled" : ""}>
      <b>${owned ? "✅ " : ""}${n.name}</b><span>${n.desc}</span>
      <em>${owned ? "Owned" : !prereqOk ? "🔒 locked" : `💎 ${n.cost}`}</em>
    </button>`;
  }).join("");
  document.querySelectorAll("[data-node]").forEach((b) =>
    b.addEventListener("click", () => {
      const n = NODES.find((x) => x.id === b.dataset.node);
      if (!n || meta.crystals < n.cost || meta.owned.includes(n.id)) return;
      meta.crystals -= n.cost; meta.owned.push(n.id);
      stats = deriveStats(meta); saveMeta(meta);
      sfx.levelup && sfx.levelup();
      renderTree();
    }));
}
function updateHud() {
  // build bar
  $("buildBar").innerHTML = TURRET_ORDER.filter((k) => stats.unlocked.has(k)).map((k) => {
    const d = TURRETS[k], left = copiesLeft(k);
    return `<button data-tool="${k}" class="${tool === k ? "selected" : ""} ${left <= 0 ? "cant" : ""}">
      <span class="ic">${d.icon}</span>${d.name}<small>${left}/${stats.copies[k]}</small></button>`;
  }).join("");
  document.querySelectorAll("[data-tool]").forEach((b) =>
    b.addEventListener("click", (ev) => { ev.stopPropagation(); tool = b.dataset.tool; selected = null; showScreen(); updateHud(); }));
  // ability bar
  $("abilityBar").innerHTML = Object.keys(ABILITIES).filter((k) => stats.abilities.has(k)).map((k) => {
    const cd = Math.max(0, (abilityCd[k] || 0) - time);
    return `<button data-ability="${k}" class="${abilityArm === k ? "selected" : ""} ${cd > 0 ? "cant" : ""}">
      <span class="ic">${ABILITIES[k].icon}</span>${ABILITIES[k].name}<small>${cd > 0 ? Math.ceil(cd) + "s" : "ready"}</small></button>`;
  }).join("");
  document.querySelectorAll("[data-ability]").forEach((b) =>
    b.addEventListener("click", (ev) => {
      ev.stopPropagation();
      abilityArm = abilityArm === b.dataset.ability ? null : b.dataset.ability;
      if (abilityArm) hint(ABILITIES[abilityArm].desc + " — tap the field");
      updateHud();
    }));
  $("startBtn").textContent = `▶ START BATTLE (${turrets.length} turrets)`;
  if (selected) $("selInfo").textContent = `${TURRETS[selected.kind].icon} ${TURRETS[selected.kind].name} — drag to aim sweep`;
  showScreen();
}
$("startBtn").addEventListener("click", () => { initAudio(); startBattle(); });
$("recallBtn").addEventListener("click", () => {
  for (const t of [...turrets]) removeTurret(t);
  selected = null; updateHud();
});
$("deleteBtn").addEventListener("click", () => { if (selected) removeTurret(selected); updateHud(); });
$("treeBtn").addEventListener("click", () => { screen = "tree"; showScreen(); });
$("treeBack").addEventListener("click", () => { screen = map && screen === "tree" && baseHp > 0 && toSpawn < map.total ? "results" : "title"; if (screen === "title") map = null; showScreen(); });
$("retryBtn").addEventListener("click", () => loadMap(mapIdx));
$("resTreeBtn").addEventListener("click", () => { screen = "tree"; showScreen(); });
$("resTitleBtn").addEventListener("click", () => { screen = "title"; map = null; showScreen(); });
$("nextBtn").addEventListener("click", () => loadMap(Math.min(MAPS.length - 1, mapIdx + 1)));
$("speedBtn").addEventListener("click", (ev) => {
  ev.stopPropagation();
  speedMul = speedMul >= 3 ? 1 : speedMul + 1;
  $("speedBtn").textContent = speedMul + "×";
});
$("pauseBtn").addEventListener("click", (ev) => { ev.stopPropagation(); paused = !paused; $("pauseBtn").textContent = paused ? "▶️" : "⏸️"; });
$("muteBtn").addEventListener("click", (ev) => { ev.stopPropagation(); setMuted(!isMuted()); $("muteBtn").textContent = isMuted() ? "🔇" : "🔊"; });

// ---------- loop ----------
let last = performance.now(), fpsAcc = 0, fpsN = 0, hudTimer = 0;
function loop(now) {
  const rawDt = Math.min(0.05, (now - last) / 1000);
  last = now;
  fpsAcc += rawDt; fpsN++;
  if (fpsAcc >= 0.5) { fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
  if (!paused) {
    for (let s = 0; s < speedMul; s++) {
      time += rawDt;
      shake = Math.max(0, shake - rawDt * 26);
      flashRed = Math.max(0, flashRed - rawDt);
      if (screen === "battle") {
        battleTime += rawDt;
        updateOrcs(rawDt);
        if (screen === "battle") updateWeapons(rawDt);
      } else if (screen === "build") {
        for (const t of turrets) {
          const def = TURRETS[t.kind];
          if (!def.omni && !def.zone) t.angle = t.aim + Math.sin(time * def.sweep * 2.2 + t.phase) * def.arc / 2;
        }
      }
    }
    hudTimer -= rawDt;
    if (screen === "battle" && hudTimer <= 0) { hudTimer = 0.5; updateHud(); }
  }
  draw();
  for (const f of fxList) f.fx.update(rawDt * f.speed);
  fxList = fxList.filter((f) => !f.fx.done());
  clearFrame(fxFrame);
  for (const f of fxList) f.fx.draw(fxFrame);
  composite(fxFrame, fxImage.data, null);
  fxCtx.putImageData(fxImage, 0, 0);
  requestAnimationFrame(loop);
}
showScreen();
requestAnimationFrame(loop);

if (DEMO) {
  loadMap(1);
  // preset: fill pads with a mix, aim at corridor
  const mix = ["flame", "archer", "cannon", "archer", "mortar", "laser", "archer", "tesla", "frost", "archer"];
  let mi = 0;
  for (const slot of field.slots) {
    tool = mix[mi++ % mix.length];
    if (copiesLeft(tool) > 0) placeAt(slot);
  }
  tool = "archer";
  startBattle();
}
window.__game = {
  get screen() { return screen; }, get alive() { return alive; }, get kills() { return kills; },
  get toSpawn() { return toSpawn; }, get baseHp() { return baseHp; }, get fps() { return fps; },
  get crystals() { return meta.crystals; }, get turrets() { return turrets.length; },
  loadMap, startBattle,
  placeAll(kind) { tool = kind; for (const s of field.slots) placeAt(s); },
  fireAbility,
  debugFlood(n) { baseHp = baseMax = 999999; for (let i = 0; i < n; i++) { const sp = field.spawns[i % field.spawns.length]; spawnOrc(i % 6, sp.x, sp.y - Math.random() * 500); } },
};
