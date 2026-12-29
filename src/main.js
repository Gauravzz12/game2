import "./style.css";
import { W, H, CELL, COLS, ROWS, GY, LANDSCAPES, TOOLS, TOOL_ORDER, TYPES, UNLOCK, WEIGHT, ECON, waveCount, waveHpScale, spawnInterval } from "./config.js";
import { initAudio, setMuted, isMuted, sfx } from "./audio.js";
import { createFrame, clearFrame, createFx, composite } from "./pixelfx/core/index.js";
import * as powFx from "./pixelfx/fx/explosions/cartoon-pow.js";
import * as lightningFx from "./pixelfx/fx/lightning/lightning-strike.js";
import * as portalFx from "./pixelfx/fx/spawn/spawn-portal.js";
import * as collectFx from "./pixelfx/fx/pickups/collect-burst.js";

const $ = (id) => document.getElementById(id);
const stage = $("stage"), ctx = $("game").getContext("2d"), fxCtx = $("fx").getContext("2d");
ctx.imageSmoothingEnabled = true;

const SPRITE_NAMES = [...Object.keys(TYPES), ...TOOL_ORDER];
const IMG = {};
for (const n of SPRITE_NAMES) { const i = new Image(); i.src = `/sprites/${n}.png`; IMG[n] = i; }

// ---------- pixelfx layer ----------
const fxFrame = createFrame(W, H), fxImage = new ImageData(W, H);
let fxList = [];
function spawnFx(mod, x, y, speed = 2.6) {
  if (fxList.length > 9) return;
  fxList.push({ fx: createFx(mod, { x, y, seed: (Math.random() * 1e9) | 0 }), speed });
}

// ---------- grid / flow ----------
const key = (c, r) => r * COLS + c;
const GATE = [[7, ROWS - 1], [8, ROWS - 1]];
let blocked = new Set(), obstacles = new Set(), structures = new Map();
let flow = new Int32Array(COLS * ROWS).fill(-1);
let landscape = 0;
function computeFlow(extra) {
  const dist = new Int32Array(COLS * ROWS).fill(-1), q = [];
  for (const [c, r] of GATE) { dist[key(c, r)] = 0; q.push([c, r]); }
  while (q.length) {
    const [c, r] = q.shift();
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
      const k = key(nc, nr);
      if (dist[k] >= 0 || blocked.has(k) || obstacles.has(k) || (extra && extra.has(k))) continue;
      dist[k] = dist[key(c, r)] + 1; q.push([nc, nr]);
    }
  }
  return dist;
}
const pathExists = (extra) => { const d = computeFlow(extra); for (let c = 0; c < COLS; c++) if (d[key(c, 0)] >= 0) return true; return false; };

function genObstacles() {
  obstacles = new Set();
  let seed = 4242 + landscape * 977;
  const r = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < 24; i++) {
    const c = Math.floor(r() * COLS), row = 2 + Math.floor(r() * (ROWS - 5));
    obstacles.add(key(c, row));
    if (r() < 0.45 && c + 1 < COLS) obstacles.add(key(c + 1, row));
  }
  for (const [c, row] of GATE) obstacles.delete(key(c, row));
  if (!pathExists(null)) { obstacles.clear(); }
}

// ---------- ground prerender ----------
const groundCanvas = document.createElement("canvas");
groundCanvas.width = W; groundCanvas.height = H;
function renderGround() {
  const L = LANDSCAPES[landscape], g = groundCanvas.getContext("2d");
  let seed = 1234 + landscape * 555;
  const r = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  g.fillStyle = L.ground; g.fillRect(0, 0, W, H);
  // soft checker
  for (let row = 0; row < ROWS; row++) for (let c = 0; c < COLS; c++)
    if ((c + row) % 2 === 0) { g.fillStyle = L.alt; g.globalAlpha = 0.5; g.fillRect(c * CELL, GY + row * CELL, CELL, CELL); }
  g.globalAlpha = 1;
  // organic patches
  for (let i = 0; i < 90; i++) {
    g.fillStyle = i % 3 ? L.patch : L.alt;
    g.globalAlpha = 0.35 + r() * 0.3;
    g.beginPath();
    g.ellipse(r() * W, GY + r() * ROWS * CELL, 18 + r() * 46, 10 + r() * 26, r() * 3, 0, 7);
    g.fill();
  }
  g.globalAlpha = 1;
  // texture speckles / tufts / flowers / cracks
  for (let i = 0; i < 700; i++) {
    const x = r() * W, y = GY + r() * ROWS * CELL;
    if (landscape === 0) { // meadow grass blades + flowers
      g.strokeStyle = L.decor; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - 2, y - 5 - r() * 4); g.moveTo(x + 2, y); g.lineTo(x + 3, y - 4 - r() * 4); g.stroke();
      if (r() < 0.06) { g.fillStyle = ["#fff4dc", "#ffd23e", "#e88bb0"][i % 3]; g.beginPath(); g.arc(x, y - 4, 2.2, 0, 7); g.fill(); }
    } else if (landscape === 1) { // desert ripples + pebbles
      g.strokeStyle = L.decor; g.globalAlpha = 0.5; g.lineWidth = 1.6;
      g.beginPath(); g.arc(x, y, 6 + r() * 8, 0.2, 2.4); g.stroke(); g.globalAlpha = 1;
      if (r() < 0.2) { g.fillStyle = "#9a8464"; g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill(); }
    } else if (landscape === 2) { // snow sparkle + drifts
      g.fillStyle = "rgba(255,255,255,0.75)";
      g.beginPath(); g.arc(x, y, 1.4 + r() * 1.6, 0, 7); g.fill();
      if (r() < 0.08) { g.fillStyle = "rgba(255,255,255,0.5)"; g.beginPath(); g.ellipse(x, y, 16, 6, 0, 0, 7); g.fill(); }
    } else { // swamp reeds + puddles
      if (r() < 0.3) { g.fillStyle = "rgba(74,127,165,0.4)"; g.beginPath(); g.ellipse(x, y, 9 + r() * 12, 4 + r() * 5, 0, 0, 7); g.fill(); }
      g.strokeStyle = L.decor; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 7 - r() * 5); g.stroke();
    }
  }
  // dirt spawn strip + gate apron
  g.fillStyle = L.dirt; g.fillRect(0, GY - 40, W, 44);
  for (let i = 0; i < 160; i++) {
    g.fillStyle = i % 2 ? "rgba(0,0,0,0.14)" : "rgba(255,255,255,0.10)";
    g.beginPath(); g.arc(r() * W, GY - 38 + r() * 40, 1.5 + r() * 3, 0, 7); g.fill();
  }
  g.fillStyle = L.dirt;
  g.beginPath(); g.ellipse(W / 2, GY + ROWS * CELL + 6, 120, 30, 0, 0, 7); g.fill();
  // edge vignette (flat translucent bands, no gradient)
  g.fillStyle = "rgba(30,40,20,0.10)"; g.fillRect(0, 0, 10, H); g.fillRect(W - 10, 0, 10, H);
  g.fillStyle = "rgba(30,40,20,0.06)"; g.fillRect(10, 0, 8, H); g.fillRect(W - 18, 0, 8, H);
}

// ---------- state ----------
let state = "menu"; // menu | build | wave | over
let paused = false, speedMul = 1, time = 0;
let enemies = [], shots = [], beams = [], corpses = [], particles = [], floaters = [];
let gold = ECON.startGold, lives = ECON.startLives, wave = 0, kills = 0;
let toSpawn = 0, spawnTimer = 0, spawnQueue = [];
let shake = 0, flashRed = 0, slowmo = 0;
let tool = null;            // selected build tool (placement mode)
let ghost = null;           // {c, r} placement cell
let selected = null;        // tapped structure (panel)
let hintStep = 0, hudTimer = 0;
let best = +(localStorage.getItem("hordeBest") || 0);
const DEMO = new URLSearchParams(location.search).has("demo");

function banner(txt) {
  const b = $("banner"); b.textContent = txt;
  b.classList.remove("show"); void b.offsetWidth; b.classList.add("show");
}
let toastTimer = 0;
function toast(txt) {
  const t = $("toast"); t.textContent = txt; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}
function hint(txt) {
  const h = $("hint");
  if (!txt) { h.style.display = "none"; return; }
  h.textContent = txt; h.style.display = "block";
}

// ---------- build bar / HUD ----------
const buildBar = $("buildBar");
const cardEls = {};
for (const id of TOOL_ORDER) {
  const t = TOOLS[id];
  const b = document.createElement("button");
  b.className = "card"; b.dataset.tool = id;
  b.innerHTML = `<img src="/sprites/${id}.png" alt=""><span class="nm">${t.name}</span><span class="cost">🪙 ${t.cost}</span>`;
  b.addEventListener("click", () => selectTool(id));
  buildBar.appendChild(b); cardEls[id] = b;
}
const unlocked = (id) => wave + 1 >= TOOLS[id].unlock || wave >= TOOLS[id].unlock;
function updateHud() {
  $("wavePill").textContent = `🌊 Wave ${Math.max(1, wave)}`;
  $("goldPill").textContent = `🪙 ${gold}`;
  $("livesPill").textContent = `❤️ ${lives}`;
  $("killsPill").textContent = `💀 ${kills}`;
  for (const id of TOOL_ORDER) {
    const t = TOOLS[id], el = cardEls[id];
    const isUnlocked = unlocked(id);
    el.classList.toggle("locked", !isUnlocked);
    el.classList.toggle("selected", tool === id);
    el.classList.toggle("cant", isUnlocked && gold < t.cost);
    let tag = el.querySelector(".lockTag");
    if (!isUnlocked && !tag) { tag = document.createElement("span"); tag.className = "lockTag"; el.appendChild(tag); }
    if (tag) { tag.textContent = `🔒 W${t.unlock}`; tag.style.display = isUnlocked ? "none" : "block"; }
    el.querySelector(".cost").textContent = isUnlocked ? `🪙 ${t.cost}` : `Wave ${t.unlock}`;
  }
  const sb = $("startBtn");
  if (state === "wave") { sb.disabled = true; sb.textContent = `🌊 ${toSpawn + enemies.length} orcs left…`; }
  else if (state === "build") { sb.disabled = false; sb.textContent = `▶  SEND WAVE ${wave + 1}  (${waveCount(wave + 1)} orcs)`; }
  else { sb.disabled = true; sb.textContent = "🏰 HORDE DEFENSE"; }
  $("placeBar").classList.toggle("show", !!tool);
  if (tool) {
    const ok = ghost && placementValid(tool, ghost.c, ghost.r).ok;
    $("confirmPlace").disabled = !ok;
    $("confirmPlace").textContent = ok ? `✓ Place ${TOOLS[tool].name} · 🪙${TOOLS[tool].cost}` : "✕ Can't place here";
  }
}
function selectTool(id) {
  initAudio();
  if (!unlocked(id)) { toast(`🔒 ${TOOLS[id].name} unlocks at wave ${TOOLS[id].unlock}`); sfx.invalid(); return; }
  if (tool === id) { cancelPlacement(); return; }
  tool = id; selected = null; $("panel").classList.remove("show");
  if (!ghost) ghost = { c: 7, r: 10 };
  sfx.select();
  hint(`Drag to position · green = can build · ${TOOLS[id].desc}`);
  updateHud();
}
function cancelPlacement() { tool = null; hint(""); updateHud(); }

// ---------- placement ----------
function cellsFor(kind, c, r) {
  const f = TOOLS[kind].foot, cells = [];
  for (let dc = 0; dc < f; dc++) for (let dr = 0; dr < f; dr++) cells.push(key(c + dc, r + dr));
  return cells;
}
function placementValid(kind, c, r) {
  const def = TOOLS[kind], f = def.foot;
  if (c < 0 || r < 1 || c + f > COLS || r + f > ROWS - 1) return { ok: false, why: "edge" };
  if (gold < def.cost) return { ok: false, why: "gold" };
  const cells = cellsFor(kind, c, r);
  if (cells.some((k) => blocked.has(k) || obstacles.has(k))) return { ok: false, why: "blocked" };
  if (kind === "mine" && [...structures.values()].filter((s) => s.kind === "mine").length >= ECON.maxMines)
    return { ok: false, why: "minecap" };
  if (!pathExists(new Set(cells))) return { ok: false, why: "sealed" };
  return { ok: true };
}
function placeAt(kind, c, r) {
  const v = placementValid(kind, c, r);
  if (!v.ok) {
    sfx.invalid();
    toast(v.why === "gold" ? "🪙 Not enough gold" : v.why === "sealed" ? "🚫 That would seal the path!" : v.why === "minecap" ? `⛏️ Max ${ECON.maxMines} mines` : "🚫 Blocked spot");
    return false;
  }
  gold -= TOOLS[kind].cost;
  const f = TOOLS[kind].foot;
  for (const k of cellsFor(kind, c, r)) blocked.add(k);
  const s = { kind, c, r, lvl: 1, cd: 0, angle: -Math.PI / 2, x: (c + f / 2) * CELL, y: GY + (r + f / 2) * CELL, invested: TOOLS[kind].cost, pop: 0.25 };
  structures.set(key(c, r), s);
  flow = computeFlow(null);
  sfx.place();
  burst(s.x, s.y + 14, 10, "#c9b18a", 60);
  if (hintStep === 0) { hintStep = 1; hint("Nice! Add barricades to maze them, then SEND WAVE ▶"); }
  updateHud();
  return true;
}
function structureAt(c, r) {
  for (const s of structures.values()) {
    const f = TOOLS[s.kind].foot;
    if (c >= s.c && c < s.c + f && r >= s.r && r < s.r + f) return s;
  }
  return null;
}
const towerStats = (s) => {
  const d = TOOLS[s.kind];
  return {
    dmg: d.dmg ? d.dmg * Math.pow(ECON.upgradeDmgMult, s.lvl - 1) : 0,
    range: d.range ? d.range + (s.lvl - 1) * ECON.upgradeRangeAdd : 0,
    rate: d.rate || 0,
    income: d.income ? d.income * s.lvl : 0,
  };
};
const upgradeCost = (s) => Math.floor(TOOLS[s.kind].cost * ECON.upgradeCostMult * s.lvl);

// ---------- panel ----------
function openPanel(s) {
  selected = s;
  const d = TOOLS[s.kind], st = towerStats(s);
  $("panelTitle").textContent = `${d.icon} ${d.name} ${"★".repeat(s.lvl)}`;
  let lines = `<i>${d.desc}</i><br>`;
  if (st.dmg) lines += `Damage <b>${st.dmg.toFixed(0)}</b> · Range <b>${st.range.toFixed(0)}</b> · Rate <b>${st.rate}/s</b>`;
  if (d.splash) lines += ` · Splash <b>${d.splash}</b>`;
  if (d.chain) lines += ` · Chains <b>${d.chain + s.lvl - 1}</b>`;
  if (d.pierce) lines += ` · Pierces <b>${d.pierce + s.lvl - 1}</b>`;
  if (d.slow && s.kind === "frost") lines += `Slows horde by <b>${Math.round(d.slow * 100)}%</b>`;
  if (d.slow && s.kind === "oil") lines += `Horde speed <b>−${Math.round(d.slow * 100)}%</b> on the slick`;
  if (st.income) lines += `Income <b>+🪙${st.income}</b> every wave`;
  if (s.kind === "barricade") lines += `Pure maze power. The horde must walk around.`;
  $("panelStats").innerHTML = lines;
  const ub = $("upgradeBtn");
  if (s.kind === "barricade" || s.kind === "oil") { ub.disabled = true; ub.textContent = "Max level"; }
  else if (s.lvl >= ECON.maxLevel) { ub.disabled = true; ub.textContent = "★ MAX LEVEL"; }
  else {
    const cost = upgradeCost(s);
    ub.disabled = gold < cost;
    ub.textContent = `⬆ Upgrade to ★${s.lvl + 1} · 🪙${cost}`;
  }
  $("sellBtn").textContent = `Sell +🪙${Math.floor(s.invested * ECON.sellRefund)}`;
  $("panel").classList.add("show");
}
$("panelClose").addEventListener("click", () => { selected = null; $("panel").classList.remove("show"); sfx.tap(); });
$("upgradeBtn").addEventListener("click", () => {
  if (!selected) return;
  const cost = upgradeCost(selected);
  if (gold < cost || selected.lvl >= ECON.maxLevel) { sfx.invalid(); return; }
  gold -= cost; selected.invested += cost; selected.lvl++; selected.pop = 0.3;
  sfx.upgrade(); spawnFx(collectFx, selected.x, selected.y - 10, 2.4);
  burst(selected.x, selected.y, 16, "#ffd23e", 90);
  openPanel(selected); updateHud();
});
$("sellBtn").addEventListener("click", () => {
  if (!selected) return;
  gold += Math.floor(selected.invested * ECON.sellRefund);
  for (const k of cellsFor(selected.kind, selected.c, selected.r)) blocked.delete(k);
  structures.delete(key(selected.c, selected.r));
  flow = computeFlow(null);
  burst(selected.x, selected.y, 12, "#c9b18a", 70);
  selected = null; $("panel").classList.remove("show");
  sfx.sell(); updateHud();
});
$("confirmPlace").addEventListener("click", () => {
  if (!tool || !ghost) return;
  if (placeAt(tool, ghost.c, ghost.r) && gold < TOOLS[tool].cost) cancelPlacement();
  updateHud();
});
$("cancelPlace").addEventListener("click", () => { cancelPlacement(); sfx.tap(); });

// ---------- waves / enemies ----------
function startWave() {
  if (state !== "build") return;
  initAudio();
  wave++;
  // unlock announcements
  for (const id of TOOL_ORDER)
    if (TOOLS[id].unlock === wave) {
      toast(`🔓 NEW: ${TOOLS[id].icon} ${TOOLS[id].name}!`);
      cardEls[id].classList.add("newUnlock");
      setTimeout(() => cardEls[id].classList.remove("newUnlock"), 3200);
      sfx.unlock();
    }
  const count = waveCount(wave);
  spawnQueue = [];
  const pool = Object.keys(WEIGHT).filter((t) => wave >= UNLOCK[t]);
  let total = 0; for (const t of pool) total += WEIGHT[t];
  for (let i = 0; i < count; i++) {
    let roll = Math.random() * total, type = "goblin";
    for (const t of pool) { roll -= WEIGHT[t]; if (roll <= 0) { type = t; break; } }
    spawnQueue.push(type);
  }
  if (wave % 5 === 0) { spawnQueue.splice(Math.floor(spawnQueue.length * 0.55), 0, "chief"); banner(`⚔️ WAVE ${wave} — ORC CHIEF ⚔️`); sfx.boss(); }
  else { banner(`WAVE ${wave}`); sfx.horn(); }
  toSpawn = spawnQueue.length; spawnTimer = 0;
  state = "wave"; hint("");
  updateHud();
}
function spawnEnemy(type) {
  const t = TYPES[type], scale = waveHpScale(wave);
  const c = 1 + Math.floor(Math.random() * (COLS - 2));
  enemies.push({
    type, x: c * CELL + 15 + (Math.random() - 0.5) * 24, y: GY - 16 - Math.random() * 34,
    r: t.r, size: t.size, hp: t.hp * scale, maxHp: t.hp * scale,
    speed: t.speed * (0.88 + Math.random() * 0.3), leak: t.leak, gold: t.gold,
    wob: Math.random() * 9, flash: 0, slowUntil: 0, burnUntil: 0, burnDps: 0, progress: 0, pop: 0,
  });
  if (type === "chief") spawnFx(portalFx, W / 2, GY + 50, 1.8);
}
function burst(x, y, n, color, speed = 80, life = 0.5, size = 3) {
  for (let i = 0; i < n; i++) {
    if (particles.length > 420) return;
    const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.9);
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 26, t: 0, life: life * (0.6 + Math.random() * 0.8), color, size: size * (0.6 + Math.random()) });
  }
}
function floater(x, y, txt, color = "#ffd23e") {
  if (floaters.length > 24) return;
  floaters.push({ x, y, txt, color, t: 0 });
}
function damage(e, dmg, src) {
  if (e.dead) return;
  if (TYPES[e.type].armor && src !== "magic") dmg *= 1 - TYPES[e.type].armor;
  e.hp -= dmg; e.flash = 0.09;
  if (e.hp > 0) return;
  e.dead = true; kills++; gold += e.gold;
  corpses.push({ x: e.x, y: e.y, t: 0, rot: Math.random() * 3 });
  if (corpses.length > 110) corpses.shift();
  burst(e.x, e.y, e.type === "ogre" || e.type === "chief" ? 26 : 6, "#7a9a3c", 95, 0.45, 3.4);
  if (Math.random() < 0.16) spawnFx(powFx, e.x, e.y, 3.2);
  sfx.pop();
  if (e.gold >= 5) floater(e.x, e.y - 16, `+🪙${e.gold}`);
  if (e.type === "chief") {
    banner("👑 CHIEF DOWN!"); shake = 9; slowmo = 0.55;
    spawnFx(collectFx, e.x, e.y, 2); sfx.clear();
  }
  if (e.type === "bomber") {
    spawnFx(powFx, e.x, e.y, 2.1); burst(e.x, e.y, 18, "#e07b39", 130, 0.5, 4); sfx.boom();
    for (const o of enemies) if (o !== e && !o.dead && Math.hypot(o.x - e.x, o.y - e.y) < 54) damage(o, 16, "magic");
  }
}
function waveCleared() {
  const bonus = ECON.waveBonusBase + wave * ECON.waveBonusPerWave;
  let income = 0;
  for (const s of structures.values()) if (s.kind === "mine") { income += towerStats(s).income; floater(s.x, s.y - 30, `+🪙${towerStats(s).income}`); }
  gold += bonus + income;
  state = "build";
  if (wave > best) { best = wave; localStorage.setItem("hordeBest", best); }
  if (wave % 5 === 0) {
    let refund = 0;
    for (const s of structures.values()) refund += s.invested;
    structures = new Map(); blocked = new Set(); selected = null;
    $("panel").classList.remove("show");
    landscape = (landscape + 1) % LANDSCAPES.length;
    genObstacles(); renderGround(); flow = computeFlow(null);
    gold += refund;
    banner(`${LANDSCAPES[landscape].emoji} ${LANDSCAPES[landscape].name}`);
    toast(`🗺️ New land! Structures refunded +🪙${refund} — rebuild!`);
  } else {
    banner("WAVE CLEAR!");
    toast(`🪙 +${bonus} bonus${income ? ` · mines +${income}` : ""} — build, then send wave ${wave + 1}`);
  }
  sfx.clear(); if (income) sfx.coin();
  updateHud();
  if (DEMO) setTimeout(startWave, 900);
}
function gameOver() {
  state = "over";
  if (wave > best) { best = wave; localStorage.setItem("hordeBest", best); }
  $("menuEmoji").textContent = "💀";
  document.querySelector("#menuCard h1").innerHTML = "THE GATE<br>HAS FALLEN";
  document.querySelector("#menuCard .tag").textContent = `You survived to wave ${wave} · ${kills} orcs slain`;
  $("playBtn").textContent = "↻  DEFEND AGAIN";
  $("bestLine").textContent = `🏆 Best wave: ${best}`;
  $("overlay").style.display = "flex";
  sfx.over();
}
function resetGame() {
  enemies = []; shots = []; beams = []; corpses = []; particles = []; floaters = []; fxList = [];
  structures = new Map(); blocked = new Set();
  gold = ECON.startGold; lives = ECON.startLives; wave = 0; kills = 0; toSpawn = 0;
  landscape = 0; genObstacles(); renderGround(); flow = computeFlow(null);
  tool = null; selected = null; paused = false; hintStep = 0;
  $("overlay").style.display = "none";
  $("panel").classList.remove("show");
  state = "build";
  banner(`${LANDSCAPES[0].emoji} ${LANDSCAPES[0].name}`);
  hint("👇 Pick a tower below, drag it into place");
  updateHud();
}

// ---------- update ----------
function update(dt) {
  time += dt;
  shake = Math.max(0, shake - dt * 26);
  flashRed = Math.max(0, flashRed - dt);
  for (const p of particles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 190 * dt; }
  particles = particles.filter((p) => p.t < p.life);
  for (const f of floaters) { f.t += dt; f.y -= 34 * dt; }
  floaters = floaters.filter((f) => f.t < 1.15);
  for (const c of corpses) c.t += dt;
  corpses = corpses.filter((c) => c.t < 7);
  if (state !== "wave" && state !== "build") return;

  if (state === "wave") {
    if (toSpawn > 0) {
      spawnTimer -= dt;
      const iv = spawnInterval(wave);
      while (spawnTimer <= 0 && toSpawn > 0) { spawnEnemy(spawnQueue[spawnQueue.length - toSpawn]); toSpawn--; spawnTimer += iv; }
    } else if (!enemies.length) { waveCleared(); return; }
  }

  // oil slicks slow; frost auras applied in tower pass
  const oils = [...structures.values()].filter((s) => s.kind === "oil");
  const buckets = new Map();
  for (const e of enemies) {
    const k = Math.floor(e.x / 34) + Math.floor(e.y / 34) * 100;
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(e);
  }
  const shamans = enemies.filter((e) => e.type === "shaman");
  for (const e of enemies) {
    e.flash = Math.max(0, e.flash - dt);
    e.wob += dt * 7.5;
    if (time < e.burnUntil) {
      damage(e, e.burnDps * dt, "magic");
      if (Math.random() < 0.25) particles.push({ x: e.x + (Math.random() - 0.5) * 12, y: e.y - 8, vx: 0, vy: -34, t: 0, life: 0.4, color: "#e07b39", size: 3.4 });
      if (e.dead) continue;
    }
    const c = Math.max(0, Math.min(COLS - 1, Math.floor(e.x / CELL)));
    const r = Math.max(0, Math.min(ROWS - 1, Math.floor((e.y - GY) / CELL)));
    let best = null, bestD = flow[key(c, r)];
    for (const [dc, dr] of [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1]]) {
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
      const d = flow[key(nc, nr)];
      if (d >= 0 && (bestD < 0 || d < bestD)) { bestD = d; best = [nc, nr]; }
    }
    let tx, ty;
    if (r >= ROWS - 1) { tx = W / 2; ty = H + 40; }
    else if (best) { tx = best[0] * CELL + 15; ty = GY + best[1] * CELL + 15; }
    else { tx = e.x; ty = e.y + 40; }
    const dx = tx - e.x, dy = ty - e.y, dist = Math.hypot(dx, dy) || 1;
    let sp = e.speed;
    if (time < e.slowUntil) sp *= 0.52;
    for (const o of oils) if (Math.abs(e.x - o.x) < 34 && Math.abs(e.y - o.y) < 34) { sp *= 1 - TOOLS.oil.slow; break; }
    if (e.type === "chief" && e.hp < e.maxHp * 0.35) sp *= 1.5;
    if (shamans.some((d) => d !== e && Math.hypot(d.x - e.x, d.y - e.y) < 96))
      e.hp = Math.min(e.maxHp, e.hp + dt * 2.4);
    let mx = dx / dist * sp, my = dy / dist * sp;
    if (e.type === "goblin") mx += Math.sin(e.wob * 1.7) * 30;
    const bk = Math.floor(e.x / 34) + Math.floor(e.y / 34) * 100;
    for (const o of buckets.get(bk) || []) {
      if (o === e) continue;
      const ox = e.x - o.x, oy = e.y - o.y, od = Math.hypot(ox, oy);
      if (od > 0 && od < e.r + o.r) { mx += ox / od * 36; my += oy / od * 36; }
    }
    e.x = Math.max(12, Math.min(W - 12, e.x + mx * dt));
    e.y += my * dt;
    e.progress = r * 100 - (bestD < 0 ? 0 : bestD);
    if (e.y > GY + ROWS * CELL - 4) {
      e.dead = true; e.leaked = true;
      lives -= e.leak; flashRed = 0.32; shake = Math.max(shake, 6);
      floater(W / 2, GY + ROWS * CELL - 52, `-${e.leak} ❤️`, "#ff8a7a");
      sfx.leak(); updateHud();
      if (lives <= 0) { lives = 0; updateHud(); gameOver(); return; }
    }
  }
  enemies = enemies.filter((e) => !e.dead);

  // towers
  for (const s of structures.values()) {
    s.pop = Math.max(0, (s.pop || 0) - dt);
    const def = TOOLS[s.kind];
    if (!def.dmg) continue;
    const st = towerStats(s);
    s.cd -= dt;
    if (s.kind === "frost") {
      for (const e of enemies)
        if (Math.hypot(e.x - s.x, e.y - s.y) < st.range) {
          e.slowUntil = time + 0.3;
          if (s.cd <= 0) damage(e, st.dmg, "magic");
        }
      if (s.cd <= 0) { s.cd = 1; sfx.frost(); }
      continue;
    }
    let target = null, bestP = -1e9;
    for (const e of enemies)
      if (Math.hypot(e.x - s.x, e.y - s.y) < st.range && e.progress > bestP) { bestP = e.progress; target = e; }
    if (!target) continue;
    const want = Math.atan2(target.y - s.y, target.x - s.x);
    let da = want - s.angle;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    s.angle += da * Math.min(1, dt * 10);
    if (s.cd > 0) continue;
    s.cd = 1 / def.rate;
    if (s.kind === "lightning") {
      let from = { x: s.x, y: s.y - 18 }, cur = target;
      const hitSet = new Set();
      for (let i = 0; i < def.chain + s.lvl - 1 && cur; i++) {
        beams.push({ x1: from.x, y1: from.y, x2: cur.x, y2: cur.y, t: 0.14 });
        damage(cur, st.dmg * Math.pow(0.75, i), "magic");
        hitSet.add(cur); from = cur;
        let next = null, nd = 98;
        for (const e of enemies) {
          if (hitSet.has(e) || e.dead) continue;
          const d = Math.hypot(e.x - from.x, e.y - from.y);
          if (d < nd) { nd = d; next = e; }
        }
        cur = next;
      }
      sfx.zap();
      if (Math.random() < 0.3) spawnFx(lightningFx, target.x, target.y - 18, 3.2);
    } else if (s.kind === "cannon" || s.kind === "catapult") {
      shots.push({ kind: "shell", x: s.x, y: s.y - 16, tx: target.x, ty: target.y, t: 0, dur: s.kind === "catapult" ? 1.05 : 0.68, dmg: st.dmg, splash: def.splash + s.lvl * 5, big: s.kind === "catapult" });
      burst(s.x + Math.cos(s.angle) * 26, s.y + Math.sin(s.angle) * 26, 5, "#e8dcc0", 55, 0.32, 3);
      if (s.kind === "cannon") sfx.cannon(); else sfx.catapult();
    } else if (s.kind === "mage") {
      shots.push({ kind: "fireball", x: s.x, y: s.y - 16, target, speed: 330, dmg: st.dmg, splash: def.splash, burn: def.burn * Math.pow(ECON.upgradeDmgMult, s.lvl - 1) });
      sfx.fire();
    } else if (s.kind === "ballista") {
      const a = Math.atan2(target.y - s.y, target.x - s.x);
      shots.push({ kind: "bolt", x: s.x, y: s.y, vx: Math.cos(a) * 620, vy: Math.sin(a) * 620, dmg: st.dmg, pierce: def.pierce + s.lvl - 1, hit: new Set(), life: 0.55, angle: a });
      sfx.ballista();
    } else {
      shots.push({ kind: "arrow", x: s.x, y: s.y - 12, target, speed: 540, dmg: st.dmg });
      sfx.arrow();
    }
  }
  enemies = enemies.filter((e) => !e.dead);

  for (const s of [...shots]) {
    const kill = () => shots.splice(shots.indexOf(s), 1);
    if (s.kind === "arrow" || s.kind === "fireball") {
      if (!s.target || s.target.dead) { kill(); continue; }
      const dx = s.target.x - s.x, dy = s.target.y - s.y, d = Math.hypot(dx, dy) || 1;
      s.x += dx / d * s.speed * dt; s.y += dy / d * s.speed * dt;
      s.angle = Math.atan2(dy, dx);
      if (s.kind === "fireball" && Math.random() < 0.8)
        particles.push({ x: s.x, y: s.y, vx: (Math.random() - 0.5) * 26, vy: (Math.random() - 0.5) * 26, t: 0, life: 0.32, color: "#e07b39", size: 4 });
      if (d < 15) {
        kill();
        if (s.kind === "arrow") damage(s.target, s.dmg);
        else {
          spawnFx(powFx, s.x, s.y, 2.6); burst(s.x, s.y, 14, "#e07b39", 110, 0.45, 4); sfx.boom();
          for (const e of enemies) if (Math.hypot(e.x - s.x, e.y - s.y) < s.splash) {
            damage(e, s.dmg, "magic"); e.burnUntil = time + 2.2; e.burnDps = Math.max(e.burnDps, s.burn);
          }
        }
      }
    } else if (s.kind === "bolt") {
      s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
      for (const e of enemies) {
        if (s.hit.has(e) || e.dead) continue;
        if (Math.hypot(e.x - s.x, e.y - s.y) < e.r + 7) {
          s.hit.add(e); damage(e, s.dmg);
          burst(e.x, e.y, 5, "#a02c2c", 80, 0.35, 3);
          if (s.hit.size >= s.pierce) { kill(); break; }
        }
      }
      if (s.life <= 0 && shots.includes(s)) kill();
    } else { // shell
      s.t += dt / s.dur;
      if (s.t >= 1) {
        kill();
        spawnFx(powFx, s.tx, s.ty, s.big ? 2.2 : 2.8);
        burst(s.tx, s.ty, s.big ? 30 : 18, "#8a6b42", 150, 0.55, 4.4);
        burst(s.tx, s.ty, 10, "#e07b39", 110, 0.4, 4);
        shake = Math.max(shake, s.big ? 4.5 : 2.4);
        sfx.boom();
        for (const e of enemies) if (Math.hypot(e.x - s.tx, e.y - s.ty) < s.splash) damage(e, s.dmg);
      }
    }
  }
  enemies = enemies.filter((e) => !e.dead);
  for (const b of [...beams]) { b.t -= dt; if (b.t <= 0) beams.splice(beams.indexOf(b), 1); }
  hudTimer -= dt; if (state === "wave" && hudTimer <= 0) { hudTimer = 0.25; updateHud(); }
}

// ---------- draw ----------
const spriteCache = new Map();
function cachedSprite(name, size, white = false) {
  const img = IMG[name];
  if (!img || !img.complete || !img.naturalWidth) return null;
  const k = name + "|" + Math.round(size) + (white ? "|w" : "");
  if (spriteCache.has(k)) return spriteCache.get(k);
  let w = Math.round(size), h = Math.max(2, Math.round(size * img.naturalHeight / img.naturalWidth));
  const maxH = Math.round(size * 1.3);
  if (h > maxH) { w = Math.max(2, Math.round(w * maxH / h)); h = maxH; }
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  g.drawImage(img, 0, 0, c.width, h);
  if (white) { g.globalCompositeOperation = "source-in"; g.fillStyle = "#ffffff"; g.fillRect(0, 0, c.width, h); }
  spriteCache.set(k, c);
  return c;
}
function drawSprite(img, x, y, size, alpha = 1) {
  if (!img || !img.complete || !img.naturalWidth) return;
  const h = size * img.naturalHeight / img.naturalWidth;
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, x - size / 2, y - h / 2, size, h);
  ctx.globalAlpha = 1;
}
function drawObstacles() {
  const L = LANDSCAPES[landscape];
  for (const k of obstacles) {
    const c = k % COLS, r = Math.floor(k / COLS);
    const x = c * CELL + 15, y = GY + r * CELL + 15;
    ctx.fillStyle = "rgba(0,0,0,0.20)";
    ctx.beginPath(); ctx.ellipse(x, y + 11, 14, 5, 0, 0, 7); ctx.fill();
    if (L.obstacle === "water") {
      ctx.fillStyle = "#4a7fa5"; ctx.fillRect(c * CELL - 1, GY + r * CELL - 1, CELL + 2, CELL + 2);
      ctx.strokeStyle = "rgba(255,255,255,0.45)"; ctx.lineWidth = 2;
      const wob = Math.sin(time * 2.2 + x * 0.4) * 2.4;
      ctx.beginPath(); ctx.moveTo(x - 10, y - 3 + wob); ctx.lineTo(x + 8, y - 3 + wob); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - 6, y + 6 - wob); ctx.lineTo(x + 11, y + 6 - wob); ctx.stroke();
    } else if (L.obstacle === "rock") {
      ctx.fillStyle = "#8d8578";
      ctx.beginPath(); ctx.moveTo(x - 14, y + 11); ctx.lineTo(x - 9, y - 8); ctx.lineTo(x + 2, y - 14); ctx.lineTo(x + 13, y - 4); ctx.lineTo(x + 14, y + 11); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#a89e8c";
      ctx.beginPath(); ctx.moveTo(x - 9, y - 8); ctx.lineTo(x + 2, y - 14); ctx.lineTo(x + 6, y - 2); ctx.lineTo(x - 3, y + 2); ctx.closePath(); ctx.fill();
    } else {
      ctx.fillStyle = "#5a4230"; ctx.fillRect(x - 2.6, y + 3, 5.2, 10);
      if (L.obstacle === "pine") {
        ctx.fillStyle = "#35604c";
        ctx.beginPath(); ctx.moveTo(x - 15, y + 8); ctx.lineTo(x, y - 20); ctx.lineTo(x + 15, y + 8); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#437a5f";
        ctx.beginPath(); ctx.moveTo(x - 10, y - 2); ctx.lineTo(x, y - 20); ctx.lineTo(x + 10, y - 2); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        ctx.beginPath(); ctx.moveTo(x - 5, y - 11); ctx.lineTo(x, y - 20); ctx.lineTo(x + 5, y - 11); ctx.closePath(); ctx.fill();
      } else {
        ctx.fillStyle = "#3a6b2d"; ctx.beginPath(); ctx.arc(x, y - 4, 15, 0, 7); ctx.fill();
        ctx.fillStyle = "#4c8439"; ctx.beginPath(); ctx.arc(x - 5, y - 9, 9.5, 0, 7); ctx.fill();
        ctx.fillStyle = "#4c8439"; ctx.beginPath(); ctx.arc(x + 7, y - 6, 8, 0, 7); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.25)"; ctx.beginPath(); ctx.arc(x - 7, y - 12, 4, 0, 7); ctx.fill();
      }
    }
  }
}
function drawGate() {
  const x = W / 2, y = GY + ROWS * CELL;
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath(); ctx.ellipse(x, y + 16, 104, 14, 0, 0, 7); ctx.fill();
  // side towers
  for (const tx of [x - 96, x + 96]) {
    ctx.fillStyle = "#7d8898"; ctx.fillRect(tx - 24, y - 52, 48, 66);
    ctx.fillStyle = "#66738a"; ctx.fillRect(tx - 24, y - 52, 48, 10);
    ctx.fillStyle = "#8a4a3a";
    ctx.beginPath(); ctx.moveTo(tx - 30, y - 52); ctx.lineTo(tx, y - 84); ctx.lineTo(tx + 30, y - 52); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#ffd98a"; ctx.fillRect(tx - 5, y - 36, 10, 14);
  }
  // wall + arch
  ctx.fillStyle = "#8b97a9"; ctx.fillRect(x - 96, y - 40, 192, 54);
  ctx.fillStyle = "#76839a";
  for (let i = 0; i < 8; i++) ctx.fillRect(x - 96 + i * 25, y - 52, 15, 14);
  ctx.fillStyle = "#2c2118";
  ctx.beginPath(); ctx.arc(x, y + 14, 30, Math.PI, 0); ctx.lineTo(x + 30, y + 14); ctx.lineTo(x - 30, y + 14); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#5a4230"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(x, y + 14, 30, Math.PI, 0); ctx.stroke();
  // banner + flag
  ctx.fillStyle = "#a02c2c"; ctx.fillRect(x - 15, y - 40, 30, 34);
  ctx.fillStyle = "#ffd23e"; ctx.font = "bold 17px sans-serif"; ctx.textAlign = "center";
  ctx.fillText("⚔", x, y - 17);
  ctx.fillStyle = "#4a3826"; ctx.fillRect(x - 2, y - 96, 4, 30);
  ctx.fillStyle = "#c84040";
  const fw = Math.sin(time * 6) * 3;
  ctx.beginPath(); ctx.moveTo(x + 2, y - 96); ctx.lineTo(x + 27, y - 89 + fw); ctx.lineTo(x + 2, y - 81); ctx.closePath(); ctx.fill();
}
function drawStructure(s, ghostAlpha = 1) {
  const size = s.kind === "barricade" ? 46 : s.kind === "oil" ? 72 : 80 + (s.lvl - 1) * 4;
  const popScale = 1 + (s.pop || 0) * 0.55;
  ctx.fillStyle = "rgba(0,0,0,0.26)";
  ctx.beginPath(); ctx.ellipse(s.x, s.y + size * 0.34, size * 0.44, size * 0.16, 0, 0, 7); ctx.fill();
  if (s.lvl >= 3 && s.kind !== "barricade" && s.kind !== "oil") {
    ctx.strokeStyle = s.lvl >= 4 ? "#ffd23e" : "#c9a86a"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(s.x, s.y + size * 0.3, size * 0.46, size * 0.19, 0, 0, 7); ctx.stroke();
  }
  if (s.kind === "frost" && ghostAlpha === 1) {
    const ring = (time * 1.05 + s.x * 0.01) % 1;
    ctx.strokeStyle = `rgba(170,220,245,${0.4 - ring * 0.36})`; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(s.x, s.y, 22 + ring * (towerStats(s).range - 22), 0, 7); ctx.stroke();
  }
  ctx.save(); ctx.translate(s.x, s.y); ctx.scale(popScale, popScale);
  if (s.kind === "cannon" || s.kind === "catapult" || s.kind === "ballista") ctx.rotate(s.angle + Math.PI / 2);
  const sc = cachedSprite(s.kind, size);
  if (sc) { ctx.globalAlpha = ghostAlpha; ctx.drawImage(sc, -sc.width / 2, -sc.height / 2); ctx.globalAlpha = 1; }
  else drawSprite(IMG[s.kind], 0, 0, size, ghostAlpha);
  ctx.restore();
  if (s.lvl > 1 && ghostAlpha === 1) {
    ctx.font = "bold 13px sans-serif"; ctx.textAlign = "center";
    ctx.fillStyle = "#4a3826";
    const label = "★".repeat(s.lvl);
    ctx.fillText(label, s.x + 1, s.y + 47);
    ctx.fillStyle = "#ffd23e"; ctx.fillText(label, s.x, s.y + 46);
  }
  if (s.kind === "mine" && ghostAlpha === 1 && Math.random() < 0.02)
    particles.push({ x: s.x + (Math.random() - 0.5) * 30, y: s.y - 14, vx: 0, vy: -22, t: 0, life: 0.7, color: "#ffd23e", size: 3 });
}
function drawEnemy(e) {
  ctx.fillStyle = "rgba(0,0,0,0.26)";
  ctx.beginPath(); ctx.ellipse(e.x, e.y + e.r * 0.85, e.r * 0.95, e.r * 0.38, 0, 0, 7); ctx.fill();
  if (e.type === "shaman") {
    const p = (time * 1.35 + e.wob) % 1;
    ctx.strokeStyle = `rgba(150,230,150,${0.5 - p * 0.45})`; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(e.x, e.y, 15 + p * 82, 0, 7); ctx.stroke();
  }
  ctx.save(); ctx.translate(e.x, e.y);
  const hop = Math.abs(Math.sin(e.wob));
  ctx.translate(0, -hop * 2.6); ctx.scale(1 + hop * 0.06, 1 - hop * 0.08);
  const sc = cachedSprite(e.type, e.size);
  if (sc) {
    ctx.drawImage(sc, -sc.width / 2, -sc.height / 2);
    if (e.flash > 0) {
      const wc = cachedSprite(e.type, e.size, true);
      if (wc) { ctx.globalAlpha = 0.6; ctx.drawImage(wc, -wc.width / 2, -wc.height / 2); ctx.globalAlpha = 1; }
    }
  } else { ctx.fillStyle = "#4c8439"; ctx.beginPath(); ctx.arc(0, 0, e.r, 0, 7); ctx.fill(); }
  ctx.restore();
  if (time < e.slowUntil) { ctx.font = "11px sans-serif"; ctx.textAlign = "center"; ctx.fillText("❄️", e.x, e.y - e.r - 9); }
  if ((e.type === "chief" || e.type === "ogre") && e.hp < e.maxHp) {
    ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fillRect(e.x - 25, e.y - e.r - 15, 50, 6);
    ctx.fillStyle = "#c84040"; ctx.fillRect(e.x - 25, e.y - e.r - 15, 50 * Math.max(0, e.hp / e.maxHp), 6);
  }
}
function pathPreview(extraCells) {
  const d = computeFlow(extraCells);
  let c = 7, r = 0;
  if (d[key(c, r)] < 0) { for (let i = 0; i < COLS; i++) if (d[key(i, 0)] >= 0) { c = i; break; } }
  const pts = [{ x: c * CELL + 15, y: GY - 8 }];
  let guard = 0;
  while (r < ROWS - 1 && guard++ < 400) {
    let best = null, bestD = d[key(c, r)];
    for (const [dc, dr] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
      const dd = d[key(nc, nr)];
      if (dd >= 0 && dd < bestD) { bestD = dd; best = [nc, nr]; }
    }
    if (!best) break;
    [c, r] = best;
    pts.push({ x: c * CELL + 15, y: GY + r * CELL + 15 });
  }
  pts.push({ x: W / 2, y: GY + ROWS * CELL + 4 });
  return pts;
}
function drawPlacement() {
  if (selected) {
    const st = towerStats(selected);
    if (st.range) {
      ctx.fillStyle = "rgba(255,244,220,0.14)";
      ctx.strokeStyle = "rgba(255,210,62,0.85)"; ctx.lineWidth = 2.4; ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.arc(selected.x, selected.y, st.range, 0, 7); ctx.fill(); ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  if (!tool || !ghost) return;
  const def = TOOLS[tool], f = def.foot;
  const v = placementValid(tool, ghost.c, ghost.r);
  // path preview with ghost applied
  const pts = pathPreview(new Set(cellsFor(tool, ghost.c, ghost.r)));
  ctx.strokeStyle = v.ok ? "rgba(255,244,220,0.9)" : "rgba(255,120,100,0.9)";
  ctx.lineWidth = 4; ctx.setLineDash([3, 11]); ctx.lineCap = "round";
  ctx.beginPath();
  pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.stroke(); ctx.setLineDash([]);
  // footprint cells
  for (let dc = 0; dc < f; dc++) for (let dr = 0; dr < f; dr++) {
    const x = (ghost.c + dc) * CELL, y = GY + (ghost.r + dr) * CELL;
    ctx.fillStyle = v.ok ? "rgba(70,220,70,0.55)" : "rgba(235,50,35,0.6)";
    ctx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2.4;
    ctx.strokeRect(x + 1, y + 1, CELL - 2, CELL - 2);
  }
  const gx = (ghost.c + f / 2) * CELL, gy = GY + (ghost.r + f / 2) * CELL;
  if (def.range) {
    ctx.fillStyle = "rgba(255,244,220,0.13)";
    ctx.strokeStyle = "rgba(255,244,220,0.8)"; ctx.lineWidth = 2.2; ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.arc(gx, gy, def.range, 0, 7); ctx.fill(); ctx.stroke();
    ctx.setLineDash([]);
  }
  drawStructure({ kind: tool, c: ghost.c, r: ghost.r, lvl: 1, x: gx, y: gy, angle: -Math.PI / 2, pop: 0 }, 0.75);
}
function draw() {
  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  ctx.drawImage(groundCanvas, 0, 0);
  // spawn label
  ctx.font = "bold 14px sans-serif"; ctx.textAlign = "center";
  ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fillText("☠ THE HORDE COMES ☠", W / 2 + 1, GY - 13);
  ctx.fillStyle = "#f2e4c8"; ctx.fillText("☠ THE HORDE COMES ☠", W / 2, GY - 14);
  for (const c of corpses) {
    ctx.fillStyle = `rgba(110,26,32,${Math.max(0, 0.5 - c.t * 0.07)})`;
    ctx.beginPath(); ctx.ellipse(c.x, c.y, 13, 8, c.rot, 0, 7); ctx.fill();
  }
  drawObstacles();
  drawGate();
  const structs = [...structures.values()].sort((a, b) => a.y - b.y);
  for (const s of structs) if (s.kind === "oil") drawStructure(s);
  drawPlacement();
  const sorted = [...enemies].sort((a, b) => a.y - b.y);
  for (const e of sorted) drawEnemy(e);
  for (const s of structs) if (s.kind !== "oil") drawStructure(s);
  // shots
  for (const s of shots) {
    if (s.kind === "arrow" || s.kind === "bolt") {
      ctx.strokeStyle = s.kind === "bolt" ? "#5a4230" : "#e8dcc0";
      ctx.lineWidth = s.kind === "bolt" ? 4.4 : 2.6; ctx.lineCap = "round";
      const len = s.kind === "bolt" ? 22 : 11;
      ctx.beginPath();
      ctx.moveTo(s.x - Math.cos(s.angle || 0) * len, s.y - Math.sin(s.angle || 0) * len);
      ctx.lineTo(s.x + Math.cos(s.angle || 0) * 5, s.y + Math.sin(s.angle || 0) * 5);
      ctx.stroke();
      if (s.kind === "bolt") { ctx.fillStyle = "#c8ccd4"; ctx.beginPath(); ctx.arc(s.x + Math.cos(s.angle) * 7, s.y + Math.sin(s.angle) * 7, 3.6, 0, 7); ctx.fill(); }
    } else if (s.kind === "fireball") {
      ctx.fillStyle = "#f2a03e"; ctx.beginPath(); ctx.arc(s.x, s.y, 8, 0, 7); ctx.fill();
      ctx.fillStyle = "#ffd23e"; ctx.beginPath(); ctx.arc(s.x, s.y, 4.6, 0, 7); ctx.fill();
    } else {
      const x = s.x + (s.tx - s.x) * s.t, y = s.y + (s.ty - s.y) * s.t - Math.sin(s.t * Math.PI) * (s.big ? 96 : 72);
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.beginPath(); ctx.ellipse(s.x + (s.tx - s.x) * s.t, s.y + (s.ty - s.y) * s.t, s.big ? 11 : 8, 4.4, 0, 0, 7); ctx.fill();
      ctx.fillStyle = s.big ? "#6a6a72" : "#2c313a";
      ctx.beginPath(); ctx.arc(x, y, s.big ? 11 : 8, 0, 7); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.beginPath(); ctx.arc(x - 3, y - 3, 3, 0, 7); ctx.fill();
    }
  }
  ctx.strokeStyle = "#ffe98a"; ctx.lineWidth = 2.6; ctx.lineCap = "round";
  for (const b of beams) {
    ctx.beginPath(); ctx.moveTo(b.x1, b.y1);
    ctx.lineTo((b.x1 + b.x2) / 2 + (Math.random() - 0.5) * 24, (b.y1 + b.y2) / 2 + (Math.random() - 0.5) * 24);
    ctx.lineTo(b.x2, b.y2); ctx.stroke();
  }
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.font = "bold 16px sans-serif"; ctx.textAlign = "center";
  for (const f of floaters) {
    ctx.globalAlpha = Math.max(0, 1 - f.t / 1.15);
    ctx.fillStyle = "rgba(0,0,0,0.45)"; ctx.fillText(f.txt, f.x + 1, f.y + 1);
    ctx.fillStyle = f.color; ctx.fillText(f.txt, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  if (flashRed > 0) { ctx.fillStyle = `rgba(200,40,40,${flashRed * 0.55})`; ctx.fillRect(0, 0, W, H); }
  if (paused && state !== "menu") {
    ctx.fillStyle = "rgba(38,44,28,0.55)"; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#fff4dc"; ctx.font = "900 44px sans-serif"; ctx.textAlign = "center";
    ctx.fillText("⏸ PAUSED", W / 2, H / 2);
  }
}

// ---------- input ----------
function stagePos(ev) {
  const rect = stage.getBoundingClientRect();
  return {
    x: (ev.clientX - rect.left) / rect.width * W,
    y: (ev.clientY - rect.top) / rect.height * H,
    touch: ev.pointerType === "touch",
  };
}
let dragging = false;
for (const id of ["placeBar", "panel", "overlay"])
  $(id).addEventListener("pointerdown", (ev) => ev.stopPropagation());
stage.addEventListener("pointerdown", (ev) => {
  initAudio();
  if (state !== "build" && state !== "wave") return;
  const p = stagePos(ev);
  if (tool) {
    dragging = true;
    moveGhost(p);
  } else {
    const c = Math.floor(p.x / CELL), r = Math.floor((p.y - GY) / CELL);
    const s = structureAt(c, r);
    if (s) { openPanel(s); sfx.tap(); }
    else { selected = null; $("panel").classList.remove("show"); }
  }
});
stage.addEventListener("pointermove", (ev) => {
  if (!tool || !dragging) return;
  moveGhost(stagePos(ev));
});
window.addEventListener("pointerup", () => { dragging = false; });
function moveGhost(p) {
  const f = TOOLS[tool].foot;
  const lift = p.touch ? 52 : 0; // keep ghost visible above finger
  ghost = {
    c: Math.max(0, Math.min(COLS - f, Math.round(p.x / CELL - f / 2))),
    r: Math.max(1, Math.min(ROWS - 1 - f, Math.round((p.y - lift - GY) / CELL - f / 2))),
  };
  updateHud();
}
$("startBtn").addEventListener("click", () => { cancelPlacement(); startWave(); });
$("speedBtn").addEventListener("click", (ev) => {
  speedMul = speedMul >= 3 ? 1 : speedMul + 1;
  ev.currentTarget.textContent = `${speedMul}×`;
  sfx.tap();
});
$("pauseBtn").addEventListener("click", (ev) => {
  if (state === "menu" || state === "over") return;
  paused = !paused;
  ev.currentTarget.textContent = paused ? "▶️" : "⏸️";
  sfx.tap();
});
$("muteBtn").addEventListener("click", (ev) => {
  initAudio();
  setMuted(!isMuted());
  ev.currentTarget.textContent = isMuted() ? "🔇" : "🔊";
});
$("playBtn").addEventListener("click", () => { initAudio(); sfx.horn(); resetGame(); });
if (best > 0) $("bestLine").textContent = `🏆 Best wave: ${best}`;

// ---------- loop ----------
let last = performance.now(), fpsCount = 0, fpsTime = 0, fps = 60, fxWasActive = false;
function loop(now) {
  const rawDt = Math.min(0.05, (now - last) / 1000);
  last = now;
  fpsCount++; fpsTime += rawDt;
  if (fpsTime >= 0.5) { fps = Math.round(fpsCount / fpsTime); fpsCount = 0; fpsTime = 0; }
  let dt = rawDt;
  if (slowmo > 0) { slowmo -= rawDt; dt *= 0.35; }
  if (!paused) for (let i = 0; i < speedMul; i++) update(dt);
  draw();
  if (!paused) for (const f of fxList) f.fx.update(rawDt * f.speed);
  fxList = fxList.filter((f) => !f.fx.done());
  if (fxList.length || fxWasActive) {
    clearFrame(fxFrame);
    for (const f of fxList) f.fx.draw(fxFrame);
    composite(fxFrame, fxImage.data, null);
    fxCtx.putImageData(fxImage, 0, 0);
    fxWasActive = fxList.length > 0;
  }
  requestAnimationFrame(loop);
}
genObstacles(); renderGround(); flow = computeFlow(null);
updateHud();
requestAnimationFrame(loop);

if (DEMO) {
  resetGame();
  gold = 1600; wave = 6; // unlocks through mage
  const preset = [
    ["barricade", 2, 8], ["barricade", 3, 8], ["barricade", 4, 8], ["barricade", 5, 8], ["barricade", 6, 8],
    ["barricade", 9, 8], ["barricade", 10, 8], ["barricade", 11, 8], ["barricade", 12, 8], ["barricade", 13, 8],
    ["archer", 2, 11], ["cannon", 6, 12], ["lightning", 11, 11], ["frost", 6, 17], ["ballista", 11, 17],
    ["mage", 2, 18], ["oil", 7, 14], ["mine", 13, 20],
  ];
  for (const [t, c, r] of preset) placeAt(t, c, r);
  wave = 6; updateHud(); startWave();
}
window.__game = {
  get state() { return state; }, get wave() { return wave; },
  get enemies() { return enemies.length; }, get toSpawn() { return toSpawn; },
  get lives() { return lives; }, get gold() { return gold; }, get kills() { return kills; },
  get fps() { return fps; }, get landscape() { return LANDSCAPES[landscape].name; },
  get structures() { return structures.size; }, get tool() { return tool; }, get ghost() { return ghost; }, placementValid,
  placeAt, selectTool, startWave, resetGame,
  setGhost(c, r) { ghost = { c, r }; updateHud(); },
  setWave(n) { wave = n; updateHud(); }, setLandscape(n) { landscape = n; structures = new Map(); blocked = new Set(); genObstacles(); renderGround(); flow = computeFlow(null); },
};
