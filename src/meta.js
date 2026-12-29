// Thornwall — meta progression.
// Embers are earned every run, win or lose, and spent on a permanent
// upgrade tree between runs. This module is pure data + save handling:
// the game reads metaBonuses()/unlockedTowers()/unlockedAbilities() at
// run start and calls recordRun() when a run ends.

export const META_KEY = 'thornwall-meta-v1';

// ---------------------------------------------------------------------------
// Upgrade tree
// cost is embers per level (flat — a max:3 node costs `cost` three times).
// requires lists upgrade ids that must be owned (level >= 1) first.
// Archer and cannon towers start unlocked and have no node here.
// ---------------------------------------------------------------------------
export const UPGRADES = [
  // --- Unlock towers -------------------------------------------------------
  { id: 'unlock_ballista',  category: 'towers',  name: 'Ballista Tower',  icon: '🎯', cost: 40,  max: 1, requires: [],
    desc: 'Unlock the Ballista: slow, huge single-target bolts that pierce a line.' },
  { id: 'unlock_frost',     category: 'towers',  name: 'Frost Tower',     icon: '❄️', cost: 90,  max: 1, requires: ['unlock_ballista'],
    desc: 'Unlock the Frost Tower: chilling shots that slow the horde.' },
  { id: 'unlock_lightning', category: 'towers',  name: 'Lightning Tower', icon: '⚡', cost: 240, max: 1, requires: ['unlock_frost'],
    desc: 'Unlock the Lightning Tower: arcs that chain between nearby enemies.' },
  { id: 'unlock_firemage',  category: 'towers',  name: 'Fire Mage Tower', icon: '🔥', cost: 140, max: 1, requires: ['unlock_ballista'],
    desc: 'Unlock the Fire Mage: burning splash damage over time.' },
  { id: 'unlock_catapult',  category: 'towers',  name: 'Catapult',        icon: '🪨', cost: 400, max: 1, requires: ['unlock_firemage'],
    desc: 'Unlock the Catapult: lobbed boulders with massive area damage.' },
  { id: 'unlock_goldmine',  category: 'towers',  name: 'Gold Mine',       icon: '⛏️', cost: 110, max: 1, requires: ['unlock_ballista'],
    desc: 'Unlock the Gold Mine: generates gold every wave instead of attacking.' },

  // --- Tower power ---------------------------------------------------------
  { id: 'tower_damage', category: 'power', name: 'Sharpened Arms',   icon: '🗡️', cost: 60, max: 3, requires: [],
    desc: 'All towers deal +10% damage per level.' },
  { id: 'tower_range',  category: 'power', name: 'Watchtower Sight', icon: '🔭', cost: 50, max: 3, requires: ['tower_damage'],
    desc: 'All towers gain +6% range per level.' },
  { id: 'tower_rate',   category: 'power', name: 'Drilled Crews',    icon: '⏱️', cost: 80, max: 3, requires: ['tower_damage'],
    desc: 'All towers fire +8% faster per level.' },

  // --- Economy -------------------------------------------------------------
  { id: 'start_gold', category: 'economy', name: 'War Chest',    icon: '💰', cost: 20,  max: 3, requires: [],
    desc: 'Start each run with +100 gold per level.' },
  { id: 'kill_gold',  category: 'economy', name: 'Bounty Boards', icon: '🪙', cost: 90,  max: 3, requires: ['start_gold'],
    desc: 'Enemies drop +12% gold per level.' },
  { id: 'interest',   category: 'economy', name: 'Guild Interest', icon: '🏦', cost: 160, max: 3, requires: ['kill_gold'],
    desc: 'Earn 2% interest per level on unspent gold at the end of each wave.' },

  // --- Gate ----------------------------------------------------------------
  { id: 'gate_health', category: 'gate', name: 'Reinforced Gate', icon: '🚪', cost: 40,  max: 3, requires: [],
    desc: 'The gate gains +250 health per level.' },
  { id: 'gate_repair', category: 'gate', name: 'Field Masons',    icon: '🔨', cost: 120, max: 3, requires: ['gate_health'],
    desc: 'Masons repair 25 gate health per level after every wave.' },

  // --- Abilities -----------------------------------------------------------
  { id: 'unlock_rally',     category: 'abilities', name: 'Rally Horn',  icon: '📯', cost: 70,  max: 1, requires: [],
    desc: 'Unlock Rally: all towers fire much faster for a few seconds.' },
  { id: 'unlock_frostnova', category: 'abilities', name: 'Frost Nova',  icon: '🧊', cost: 130, max: 1, requires: ['unlock_rally'],
    desc: 'Unlock Frost Nova: freeze every enemy on the field solid.' },
  { id: 'unlock_meteor',    category: 'abilities', name: 'Meteor',      icon: '☄️', cost: 300, max: 1, requires: ['unlock_frostnova'],
    desc: 'Unlock Meteor: call down a meteor for devastating area damage.' },
  { id: 'ability_cooldown', category: 'abilities', name: 'War Drums',   icon: '🥁', cost: 100, max: 3, requires: ['unlock_rally'],
    desc: 'Ability cooldowns are 10% shorter per level.' },

  // --- Horde intel ---------------------------------------------------------
  { id: 'ember_gain', category: 'intel', name: 'Horde Intel', icon: '🔥', cost: 80, max: 3, requires: [],
    desc: 'Scouts mark the richest targets: +20% embers earned per level.' },
];

const UPGRADE_BY_ID = new Map(UPGRADES.map((u) => [u.id, u]));

// Tower ids in display order; archer + cannon are always available.
const TOWER_UNLOCKS = [
  ['archer', null],
  ['cannon', null],
  ['ballista', 'unlock_ballista'],
  ['frost', 'unlock_frost'],
  ['lightning', 'unlock_lightning'],
  ['firemage', 'unlock_firemage'],
  ['catapult', 'unlock_catapult'],
  ['goldmine', 'unlock_goldmine'],
];

const ABILITY_UNLOCKS = [
  ['rally', 'unlock_rally'],
  ['frostnova', 'unlock_frostnova'],
  ['meteor', 'unlock_meteor'],
];

// ---------------------------------------------------------------------------
// Save shape
// ---------------------------------------------------------------------------
export function defaultMeta() {
  return {
    embers: 0,
    stars: {},       // mapId -> 0..3 (best)
    bestWave: {},    // mapId -> highest wave reached
    upgrades: {},    // upgradeId -> level owned
    seenEnemies: [], // enemy ids the player has encountered (codex)
    settings: { muted: false, volume: 0.8 },
    totalKills: 0,
    runs: 0,
  };
}

function cleanCount(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// Merge a parsed save over the defaults, dropping anything malformed so a
// corrupt or older save can never break the game.
function sanitizeMeta(raw) {
  const meta = defaultMeta();
  if (!raw || typeof raw !== 'object') return meta;

  meta.embers = cleanCount(raw.embers);
  meta.totalKills = cleanCount(raw.totalKills);
  meta.runs = cleanCount(raw.runs);

  if (raw.stars && typeof raw.stars === 'object') {
    for (const [mapId, stars] of Object.entries(raw.stars)) {
      meta.stars[mapId] = Math.min(3, cleanCount(stars));
    }
  }
  if (raw.bestWave && typeof raw.bestWave === 'object') {
    for (const [mapId, wave] of Object.entries(raw.bestWave)) {
      meta.bestWave[mapId] = cleanCount(wave);
    }
  }
  if (raw.upgrades && typeof raw.upgrades === 'object') {
    for (const [id, level] of Object.entries(raw.upgrades)) {
      const node = UPGRADE_BY_ID.get(id);
      if (!node) continue; // unknown/removed upgrade
      const owned = Math.min(node.max, cleanCount(level));
      if (owned > 0) meta.upgrades[id] = owned;
    }
  }
  if (Array.isArray(raw.seenEnemies)) {
    meta.seenEnemies = [...new Set(raw.seenEnemies.filter((id) => typeof id === 'string'))];
  }
  if (raw.settings && typeof raw.settings === 'object') {
    meta.settings.muted = Boolean(raw.settings.muted);
    const volume = Number(raw.settings.volume);
    if (Number.isFinite(volume)) {
      meta.settings.volume = Math.min(1, Math.max(0, volume));
    }
  }
  return meta;
}

export function loadMeta() {
  try {
    if (typeof localStorage === 'undefined') return defaultMeta();
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return defaultMeta();
    return sanitizeMeta(JSON.parse(raw));
  } catch {
    return defaultMeta();
  }
}

export function saveMeta(meta) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(META_KEY, JSON.stringify(meta));
    }
  } catch {
    // Storage full/blocked — keep playing with the in-memory meta.
  }
  return meta;
}

// ---------------------------------------------------------------------------
// Buying
// ---------------------------------------------------------------------------
export function upgradeLevel(meta, id) {
  const node = UPGRADE_BY_ID.get(id);
  if (!node || !meta?.upgrades) return 0;
  return Math.min(node.max, cleanCount(meta.upgrades[id]));
}

export function canBuy(meta, id) {
  const node = UPGRADE_BY_ID.get(id);
  if (!node) return { ok: false, reason: 'Unknown upgrade', cost: 0 };
  if (upgradeLevel(meta, id) >= node.max) {
    return { ok: false, reason: 'Max level reached', cost: node.cost };
  }
  const missing = node.requires.filter((req) => upgradeLevel(meta, req) < 1);
  if (missing.length > 0) {
    const names = missing.map((req) => UPGRADE_BY_ID.get(req)?.name ?? req);
    return { ok: false, reason: `Requires ${names.join(', ')} first`, cost: node.cost };
  }
  if (cleanCount(meta?.embers) < node.cost) {
    return { ok: false, reason: `Not enough embers (need ${node.cost})`, cost: node.cost };
  }
  return { ok: true, reason: '', cost: node.cost };
}

// Deducts embers, raises the level and saves. Returns true on success.
export function buyUpgrade(meta, id) {
  const check = canBuy(meta, id);
  if (!check.ok) return false;
  meta.embers = cleanCount(meta.embers) - check.cost;
  meta.upgrades[id] = upgradeLevel(meta, id) + 1;
  saveMeta(meta);
  return true;
}

// ---------------------------------------------------------------------------
// What the meta gives a run
// ---------------------------------------------------------------------------
export function unlockedTowers(meta) {
  return TOWER_UNLOCKS
    .filter(([, upgradeId]) => upgradeId === null || upgradeLevel(meta, upgradeId) >= 1)
    .map(([towerId]) => towerId);
}

export function unlockedAbilities(meta) {
  return ABILITY_UNLOCKS
    .filter(([, upgradeId]) => upgradeLevel(meta, upgradeId) >= 1)
    .map(([abilityId]) => abilityId);
}

// Base values with upgrades folded in: multipliers are neutral at 1,
// startGold/gateHp are the totals a run should start with.
// interestRate (fraction of unspent gold per wave) and repairPerWave
// (gate health restored after each wave) ride along for those systems.
export function metaBonuses(meta) {
  const lvl = (id) => upgradeLevel(meta, id);
  return {
    dmgMul: 1 + 0.10 * lvl('tower_damage'),
    rangeMul: 1 + 0.06 * lvl('tower_range'),
    rateMul: 1 + 0.08 * lvl('tower_rate'),
    startGold: 300 + 100 * lvl('start_gold'),
    killGoldMul: 1 + 0.12 * lvl('kill_gold'),
    gateHp: 1000 + 250 * lvl('gate_health'),
    emberMul: 1 + 0.20 * lvl('ember_gain'),
    abilityCdMul: 1 - 0.10 * lvl('ability_cooldown'),
    interestRate: 0.02 * lvl('interest'),
    repairPerWave: 25 * lvl('gate_repair'),
  };
}

// ---------------------------------------------------------------------------
// Run results
// embersEarned is the final amount to bank — apply metaBonuses().emberMul
// when computing it, it is not applied again here.
// ---------------------------------------------------------------------------
export function recordRun(meta, { mapId, wave = 0, kills = 0, won = false, stars = 0, embersEarned = 0 } = {}) {
  if (mapId != null) {
    const earnedStars = Math.min(3, Math.max(cleanCount(stars), won ? 1 : 0));
    meta.stars[mapId] = Math.max(cleanCount(meta.stars[mapId]), earnedStars);
    meta.bestWave[mapId] = Math.max(cleanCount(meta.bestWave[mapId]), cleanCount(wave));
  }
  meta.embers = cleanCount(meta.embers) + cleanCount(embersEarned);
  meta.totalKills = cleanCount(meta.totalKills) + cleanCount(kills);
  meta.runs = cleanCount(meta.runs) + 1;
  saveMeta(meta);
  return meta;
}

// ---------------------------------------------------------------------------
// Enemy codex
// ---------------------------------------------------------------------------
export const ENEMY_CODEX = [
  { id: 'goblin', icon: '👺', name: 'Goblin',
    desc: 'Small, quick and cowardly. Comes in swarms and hopes you are looking elsewhere.',
    tip: 'Cheap fast-firing towers shred swarms; do not waste catapult shots on them.' },
  { id: 'grunt', icon: '👹', name: 'Orc Grunt',
    desc: 'The backbone of the horde. No tricks, just muscle and a heavy axe.',
    tip: 'Steady damage over time beats burst — grunts soak up single big hits.' },
  { id: 'shield', icon: '🛡️', name: 'Shieldbearer',
    desc: 'Carries a tower shield that shrugs off arrows and bolts from the front.',
    tip: 'Splash damage and fire ignore the shield; place towers to hit its flank.' },
  { id: 'bomber', icon: '💣', name: 'Bomber',
    desc: 'Sprints at the gate strapped with powder kegs. Explodes on death — or on arrival.',
    tip: 'Kill bombers early and far from the gate; frost slows their charge.' },
  { id: 'shaman', icon: '🔮', name: 'Shaman',
    desc: 'Chants behind the front line, healing nearby allies and hastening their steps.',
    tip: 'Prioritise shamans the moment they appear — a healed wave never ends.' },
  { id: 'warg', icon: '🐺', name: 'Warg',
    desc: 'A wolf the size of a horse. Very fast, and it leaps the last stretch to the gate.',
    tip: 'Frost towers and Frost Nova stop wargs cold; slow towers will miss them.' },
  { id: 'spider', icon: '🕷️', name: 'Cave Spider',
    desc: 'Skitters in from the treeline and spits webs that slow your towers\' fire.',
    tip: 'Spread towers out so one web cannot silence your whole defence.' },
  { id: 'wraith', icon: '👻', name: 'Wraith',
    desc: 'Half in this world, half out. Physical shots pass through it more often than not.',
    tip: 'Lightning and fire always connect — save physical towers for the living.' },
  { id: 'ogre', icon: '🧌', name: 'Ogre',
    desc: 'A walking siege engine. Slow, enormously tough, and hits the gate like a battering ram.',
    tip: 'Focus everything on it and use Rally; never let an ogre reach the gate.' },
  { id: 'chief', icon: '👑', name: 'War Chief',
    desc: 'The horde\'s commander. Armoured, relentless, and every enemy near him fights harder.',
    tip: 'Save Meteor for the chief and burn him down before his aura overwhelms you.' },
];
