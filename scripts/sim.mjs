// Headless balance & horde simulator for Graveyard Defense.
// Uses actual gameData.js maps, weapons, enemies, wavePlan, turretStats,
// draft choices, evolutions, elite variants, and meta upgrades.
// Usage: node scripts/sim.mjs [seeds=12]

import {
  MAPS, WEAPONS, ENEMIES, ABILITIES, META_UPGRADES,
  WORLD_P, orientMap, buildSplineRoute, CHANNEL_BASE_W,
  wavePlan, raidPhaseAt, turretStats, ECONOMY, MAX_WEAPON_LEVEL,
  MAX_MERGE_TIER, MERGE_MIN_LEVEL, canMergeTurrets,
  placementCost, mergeCost,
  UNIQUE_ATTACK_LEVEL, weaponUniqueAttack, ELEMENTAL_COMBOS, ABILITY_KILL_CHARGE,
  weaponUpgradeCost, weaponMetaUnlocked, weaponsUnlockingAtWave,
  ELITE_MODS, RUN_CONFIG, RELICS, WEAPON_EVOLUTIONS, WEAPON_EVOLUTIONS_T2,
  RUN_START_PATRONS, ELEMENT_INFUSIONS, DUAL_ELEMENT_COMBOS, activeElementCombos, heatConfig, generateTypedDraftChoices, specialDamageMultiplier,
} from '../src/data/gameData.js';
import { metaEffects } from '../src/game/save.js';

const SEEDS = Math.max(1, Number(process.argv[2]) || 12);
const DT = 0.14; // Fast headless simulation tick

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildMapGraph(baseMap) {
  const m = orientMap(baseMap, true);
  const chW = m.channelW || CHANNEL_BASE_W;
  const edges = m.graph.edges.map((e, idx) => {
    const spline = buildSplineRoute(e.pts, 18, idx, chW, m.widenZones, false);
    const cum = [0];
    let length = 0;
    for (let i = 1; i < spline.length; i++) {
      length += Math.hypot(spline[i].x - spline[i - 1].x, spline[i].y - spline[i - 1].y);
      cum.push(length);
    }
    return { ...e, spline, cum, length };
  });
  const byId = new Map(edges.map((e) => [e.id, e]));
  const outgoing = new Map();
  for (const e of edges) {
    if (!outgoing.has(e.from)) outgoing.set(e.from, []);
    outgoing.get(e.from).push(e);
  }
  const dist = new Map([['keep', 0]]);
  let ch = true;
  while (ch) {
    ch = false;
    for (const e of edges) {
      const dt = dist.get(e.to);
      if (dt == null) continue;
      const nd = dt + e.length;
      if (dist.get(e.from) == null || nd < dist.get(e.from)) { dist.set(e.from, nd); ch = true; }
    }
  }
  for (const e of edges) {
    e.distFrom = dist.get(e.from) ?? Infinity;
    e.distTo = dist.get(e.to) ?? Infinity;
  }
  const carve = (m.carveChannels || []).flatMap((r, idx) =>
    buildSplineRoute(r, 18, edges.length + idx, chW, m.widenZones, true)
  );
  const allSplines = [...edges.flatMap((e) => e.spline), ...carve];
  return { map: m, edges, byId, outgoing, spawns: m.graph.spawns, allSplines };
}

function sampleEdgePos(edge, s) {
  const sp = edge.spline;
  const cs = Math.max(0, Math.min(edge.length, s));
  let lo = 0, hi = sp.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (edge.cum[mid] < cs) lo = mid + 1; else hi = mid; }
  const i1 = Math.max(1, lo), i0 = i1 - 1;
  const span = Math.max(1e-6, edge.cum[i1] - edge.cum[i0]);
  const f = (cs - edge.cum[i0]) / span;
  const a = sp[i0], b = sp[i1];
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

// Find high-value valid mesa placement spots near central merges & lower funnel
function findGoodSpots(g, count) {
  const { map, edges, allSplines } = g;
  const keep = map.keepPos;
  const mesaClear = (x, y) => {
    let best = Infinity;
    for (const sm of allSplines) {
      const dx = x - sm.x, dy = y - sm.y;
      if (dx > 220 || dx < -220 || dy > 220 || dy < -220) continue;
      const sc = Math.hypot(dx, dy) - sm.halfW;
      if (sc < best) best = sc;
    }
    return best;
  };
  const routePts = edges.flatMap((e) => e.spline.filter((_, i) => i % 3 === 0));
  const candidates = [];
  for (let y = 180; y <= WORLD_P.h - 140; y += 36) {
    for (let x = 50; x <= WORLD_P.w - 50; x += 36) {
      if (Math.hypot(x - keep[0], y - keep[1]) < 92) continue;
      if (mesaClear(x, y) < 22) continue;
      // Score by how many route samples sit within 320px (choke/merge coverage!)
      let cover = 0;
      for (const pt of routePts) {
        if ((pt.x - x) ** 2 + (pt.y - y) ** 2 < 320 ** 2) cover++;
      }
      // Slight preference for mid-lower choke area so we cover merged branches
      const funnelBias = y > 900 ? 1.15 : 1.0;
      candidates.push({ x, y, score: cover * funnelBias });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const chosen = [];
  for (const c of candidates) {
    if (chosen.length >= count) break;
    if (chosen.some((p) => Math.hypot(p.x - c.x, p.y - c.y) < 62)) continue;
    chosen.push(c);
  }
  return chosen;
}

function computeStatsSim(weapon, lv, fx, mod, mapBiome, mergeTier = 0) {
  const s = { ...turretStats(weapon, lv, mergeTier) };
  if (mod) {
    if (mod.dmgMul) s.damage *= mod.dmgMul;
    if (mod.rateMul) s.rate *= mod.rateMul;
    if (mod.splash && s.aoe > 0) s.aoe *= mod.splash;
    if (mod.chain) s.chain = (s.chain || 0) + mod.chain;
    if (mod.slow) s.slow = Math.min(0.85, (s.slow || 0) + mod.slow);
  }
  s.damage *= 1 + (fx.damagePct || 0);
  if (weapon.biome && weapon.biome === mapBiome) s.damage *= 1.15 + (fx.biomeBonusPct || 0);
  s.rate *= 1 + (fx.ratePct || 0);
  s.range *= 1 + (fx.rangePct || 0);
  if (s.aoe > 0) s.aoe *= 1 + (fx.aoePct || 0);
  if (s.dot > 0) s.dot *= 1 + (fx.dotPct || 0);
  s.evolved = lv >= 5 && !!WEAPON_EVOLUTIONS[weapon.id];
  s.empowered = lv >= 10 && !!WEAPON_EVOLUTIONS_T2[weapon.id];
  s.apex = lv >= 20;
  if (s.evolved) {
    if (weapon.id === 'ballista') s.pierce = (s.pierce || 0) + 2;
    if (weapon.id === 'cannon' || weapon.id === 'mortar') s.cluster = 4;
    if (weapon.id === 'magma') s.cluster = 3;
    if (weapon.id === 'frost') { s.slow = Math.min(0.84, (s.slow || 0) + 0.14); s.damage *= 1.4; }
    if (weapon.id === 'tesla') s.chain = (s.chain || 0) + 2;
    if (weapon.id === 'flamer') { s.arcMul = 1.4; s.dotDur = (s.dotDur || 3) * 1.45; }
    if (weapon.id === 'scatter') s.pellets = (s.pellets || 5) + 2;
    if (weapon.id === 'flak' || weapon.id === 'torpedo' || weapon.id === 'acid' || weapon.id === 'nova') s.aoe *= 1.22;
  }
  if (s.empowered) {
    if (weapon.id === 'ballista') s.pierce = (s.pierce || 0) + 2;
    if (weapon.id === 'cannon' || weapon.id === 'mortar' || weapon.id === 'magma') s.cluster = 6;
    if (weapon.id === 'tesla') s.chain = (s.chain || 0) + 3;
    if (weapon.id === 'scatter') s.pellets = (s.pellets || 7) + 2;
  }
  if (s.apex) {
    if (weapon.id === 'cannon' || weapon.id === 'mortar' || weapon.id === 'magma' || weapon.id === 'torpedo') s.cluster = Math.max(s.cluster || 0, 8);
  }
  return s;
}

function simulateRun({ mapId = 'boot-hill', metaLevels = {}, idle = false, noImproveAfterR1 = false, heatLevel = 0, seed = 1, maxRaid = 14 }) {
  const hCfg = heatConfig(heatLevel);
  const rng = mulberry32(seed);
  const baseMap = MAPS.find((m) => m.id === mapId) || MAPS[0];
  const g = buildMapGraph(baseMap);
  const save = { meta: 0, metaLevels };
  const baseFx = metaEffects(save, META_UPGRADES);
  const fx = { ...baseFx };

  const runWeapons = [...RUN_CONFIG.startWeapons];
  const startLv = Math.min(MAX_WEAPON_LEVEL, 1 + (fx.startWeapons || 0));
  const weaponLevels = {};
  for (const wid of runWeapons) weaponLevels[wid] = startLv;
  const weaponMods = {};
  const typeCapBonus = {};
  const runRelics = [];
  const runAbilities = [...RUN_CONFIG.startAbilities];
  let maxSpots = Math.min(RUN_CONFIG.maxSpotsCap, RUN_CONFIG.startSpots + (fx.startSpots || 0));
  let maxHealth = Math.round(baseMap.health + (fx.health || 0));
  let health = maxHealth;
  let coins = Math.round(baseMap.startCoins + (fx.startCoins || 0));
  let totalKills = 0;
  let metaEarned = 0;
  let totalCoinUpgrades = 0;
  let totalMerges = 0;
  let totalUniques = 0;
  let totalCombos = 0;
  let totalPerfectClears = 0;
  let totalRewardsPicked = 0;
  const runElements = {};
  const raidEcon = [];
  let curEcon = null;

  const spotCoords = findGoodSpots(g, RUN_CONFIG.maxSpotsCap);
  const turrets = [];

  const unlockedWeaponIds = WEAPONS.filter((w) => weaponMetaUnlocked(w, save, baseMap).unlocked).map((w) => w.id);

  function autoPlaceSim(wid) {
    const w = WEAPONS.find((x) => x.id === wid);
    if (!w) return false;
    if (!runWeapons.includes(w.id)) {
      runWeapons.push(w.id);
      weaponLevels[w.id] = weaponLevels[w.id] || 1;
    }
    if (turrets.length >= maxSpots) maxSpots = Math.min(RUN_CONFIG.maxSpotsCap, turrets.length + 1);
    const usedSpots = new Set(turrets.map((t) => `${t.x},${t.y}`));
    const pos = spotCoords.find((p) => !usedSpots.has(`${p.x},${p.y}`)) || spotCoords[turrets.length % spotCoords.length];
    if (!pos) return false;
    turrets.push({
      weapon: w,
      mergeTier: 0,
      paidCost: 0,
      x: pos.x,
      y: pos.y,
      cd: rng() * 0.25,
      uniqueCd: null,
      stats: null,
    });
    return true;
  }

  function refreshTurretStatsSim() {
    for (const t of turrets) {
      t.stats = computeStatsSim(t.weapon, weaponLevels[t.weapon.id] || 1, fx, weaponMods[t.weapon.id], baseMap.biome, t.mergeTier || 0);
    }
  }

  // Hades Run Start: pre-place 3 starter Ballistas + pick 1-of-3 starting Patron Boon
  if (!idle) {
    for (let i = 0; i < 3; i++) autoPlaceSim('ballista');
    if (!noImproveAfterR1) {
      const patron = RUN_START_PATRONS[seed % RUN_START_PATRONS.length];
      const pp = patron?.payload || {};
      if (pp.fx) for (const [k, v] of Object.entries(pp.fx)) if (k in fx) fx[k] += v;
      if (pp.elementId) runElements[pp.elementId] = (runElements[pp.elementId] || 0) + 1;
      if (pp.maxHp) { maxHealth += pp.maxHp; health = Math.min(maxHealth, health + pp.maxHp); }
      if (pp.extraWeaponId) autoPlaceSim(pp.extraWeaponId);
    }
    refreshTurretStatsSim();
  }

  function mergeTurretsSim() {
    if (idle) return;
    let merged = true;
    while (merged) {
      merged = false;
      for (let i = 0; i < turrets.length; i++) {
        const tgt = turrets[i];
        const wid = tgt.weapon.id;
        if ((weaponLevels[wid] || 1) < MERGE_MIN_LEVEL) continue;
        if ((tgt.mergeTier || 0) >= MAX_MERGE_TIER) continue;
        let srcIdx = -1;
        for (let j = turrets.length - 1; j >= 0; j--) {
          if (j === i) continue;
          const check = canMergeTurrets(turrets[j], tgt, weaponLevels);
          if (check.ok) { srcIdx = j; break; }
        }
        if (srcIdx >= 0) {
          const check = canMergeTurrets(turrets[srcIdx], tgt, weaponLevels);
          tgt.mergeTier = check.nextTier;
          turrets.splice(srcIdx, 1);
          totalMerges++;
          merged = true;
          break;
        }
      }
    }
  }

  let raid1PeakAlive = 0;
  let raid1HighTicks = 0;
  let raid1TotalTicks = 0;
  let raid1EndHp = maxHealth;
  let raid2EndHp = 0;
  let raid2Leaks = 0;
  let deathRaid = maxRaid + 1;

  for (let raid = 1; raid <= maxRaid; raid++) {
    curEcon = { raid, startCoins: Math.round(coins), earned: 0, spentPlace: 0, spentUpg: 0, spentMerge: 0, endCoins: 0 };
    const freezeBuild = noImproveAfterR1;
    if (!idle && !freezeBuild) {
      mergeTurretsSim();
      refreshTurretStatsSim();
    }
    const coinsBeforeWave = coins;
    let raidLeaks = 0;
    const hpBeforeRaid = health;

    const plan = wavePlan(baseMap, raid);
    if (hCfg.level > 0) {
      plan.hpMul *= hCfg.hpMul;
      plan.bossHpMul *= hCfg.hpMul;
      plan.miniHpMul *= hCfg.hpMul;
      plan.speedMul *= hCfg.speedMul;
      if (hCfg.extraElites > 0) plan.eliteChance = Math.min(0.65, (plan.eliteChance || 0) + hCfg.extraElites * 0.08);
    }
    const maxAlive = RUN_CONFIG.maxAliveEnemies;
    let spawnLeft = plan.total;
    let spawnTimer = 0;
    const enemies = [];
    let time = 0;
    let missileCd = 4;
    let abilityCharge = 0;
    let cdShavedThisSec = 0;
    let cdShaveClock = 0;
    let streak = 0;
    let streakTimer = 0;

    const pickDef = (bias) => {
      let tot = 0;
      const ws = plan.mix.map((m) => {
        const d = ENEMIES.find((e) => e.id === m.enemy);
        let w = m.weight;
        if (bias === 'swarm' && (d.behavior === 'normal' || d.behavior === 'runner')) w *= 1.5;
        else if (bias === 'heavy' && ['armored', 'brute', 'shield', 'splitter', 'necro'].includes(d.behavior)) w *= 1.85;
        tot += w;
        return w;
      });
      let r = rng() * tot;
      for (let i = 0; i < plan.mix.length; i++) {
        r -= ws[i];
        if (r <= 0) return ENEMIES.find((e) => e.id === plan.mix[i].enemy) || ENEMIES[0];
      }
      return ENEMIES[0];
    };

    const spawnOne = (def, hpMul, forcedEdgeId = null, isBoss = false, isMini = false) => {
      const edgeId = forcedEdgeId || g.spawns[Math.floor(rng() * g.spawns.length)];
      const edge = g.byId.get(edgeId) || g.edges[0];
      let elite = null;
      if (!isBoss && !isMini && def.behavior !== 'boss' && plan.eliteChance > 0 && rng() < plan.eliteChance) {
        const av = ELITE_MODS.filter((m) => raid >= m.minWave);
        if (av.length) elite = av[Math.floor(rng() * av.length)];
      }
      const hp = Math.max(0.5, def.hp * hpMul * (elite ? elite.hpMul : 1));
      const pos = sampleEdgePos(edge, 0);
      enemies.push({
        def, edgeId: edge.id, edge, s: rng() * 18,
        x: pos.x, y: pos.y,
        hp, maxHp: hp,
        armor: (def.armor || 0) + (plan.armorBonus || 0) + (elite ? elite.armorAdd : 0),
        speed: def.speed * plan.speedMul * (elite ? elite.speedMul : 1),
        elite, isBoss, isMini,
        slowMul: 1, slowUntil: 0, stunUntil: 0,
        dotDps: 0, dotUntil: 0, shieldUntil: 0, eliteTimer: 3,
        burrowed: false, burrowTimer: def.behavior === 'burrower' ? 2.5 : 0,
        dead: false,
      });
    };

    // Spatial hash grid for fast sim
    const CELL = 120;
    const COLS = 12, ROWS = 18;
    const grid = Array.from({ length: COLS * ROWS }, () => []);

    const rebuildGrid = () => {
      for (let i = 0; i < grid.length; i++) grid[i].length = 0;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e.dead) continue;
        const cx = Math.max(0, Math.min(COLS - 1, (e.x / CELL) | 0));
        const cy = Math.max(0, Math.min(ROWS - 1, (e.y / CELL) | 0));
        grid[cy * COLS + cx].push(e);
      }
    };

    const nearEnemies = (x, y, rad, limit = 999999) => {
      const out = [];
      const r2 = rad * rad;
      const minX = Math.max(0, Math.min(COLS - 1, ((x - rad) / CELL) | 0));
      const maxX = Math.max(0, Math.min(COLS - 1, ((x + rad) / CELL) | 0));
      const minY = Math.max(0, Math.min(ROWS - 1, ((y - rad) / CELL) | 0));
      const maxY = Math.max(0, Math.min(ROWS - 1, ((y + rad) / CELL) | 0));
      for (let cy = minY; cy <= maxY; cy++) {
        for (let cx = minX; cx <= maxX; cx++) {
          const b = grid[cy * COLS + cx];
          for (let i = 0; i < b.length; i++) {
            const e = b[i];
            if (!e.dead && (e.x - x) ** 2 + (e.y - y) ** 2 <= r2) {
              out.push(e);
              if (out.length >= limit) return out;
            }
          }
        }
      }
      return out;
    };

    const dmgEnemy = (e, rawAmt, src) => {
      if (e.dead) return;
      let d = rawAmt;
      if (time < e.shieldUntil) d *= 0.35;
      const spec = specialDamageMultiplier(e.def.behavior, src, { burrowed: e.burrowed });
      if (spec.mul <= 0) return;
      if (spec.unburrow && e.burrowed) { e.burrowed = false; e.burrowTimer = 3.6; }
      d *= spec.mul;
      const isChilled = time < e.slowUntil || time < e.stunUntil;
      const isBlast = src === 'aoe' || src === 'shell' || src === 'mortar' || src === 'magma' || src === 'torpedo' || src === 'flak' || src === 'quake' || src === 'nova';
      if (isBlast && isChilled) {
        d *= ELEMENTAL_COMBOS.shatter.dmgMul;
        totalCombos++;
      }
      if (runRelics.includes('frost_shatter') && isChilled) d *= 1.35;
      if (runRelics.includes('executioner') && (e.elite || e.def.behavior === 'boss') && e.hp < e.maxHp * 0.5) d *= 1.45;
      const effArmor = Math.max(0, e.armor - (fx.armorPen || 0) - (runElements.blight || 0));
      if (effArmor > 0 && src !== 'aoe' && src !== 'dot') d = Math.max(0.25, d - effArmor);
      if (src !== 'dot' && src !== 'dual_combo') {
        if ((runElements.holy || 0) > 0) d *= (e.elite || e.def.behavior === 'boss') ? (1 + 0.16 + 0.06 * runElements.holy) : (1 + 0.05 * runElements.holy);
        if ((runElements.void || 0) > 0 && e.hp < e.maxHp * 0.35) d *= 1 + 0.12 + 0.05 * runElements.void;
        if ((runElements.rime || 0) > 0) {
          e.slowUntil = Math.max(e.slowUntil || 0, time + 2.2);
          e.slowMul = Math.min(e.slowMul || 1, Math.max(0.5, 1 - (0.18 + 0.06 * runElements.rime)));
        }
        if ((runElements.ember || 0) > 0) {
          e.dotDps = Math.max(e.dotDps || 0, Math.max(2, rawAmt * (0.14 + 0.06 * runElements.ember)));
          e.dotUntil = Math.max(e.dotUntil || 0, time + 2.5);
        }
        if ((runElements.blight || 0) > 0) {
          e.dotDps = Math.max(e.dotDps || 0, Math.max(1.8, rawAmt * (0.12 + 0.05 * runElements.blight)));
          e.dotUntil = Math.max(e.dotUntil || 0, time + 3.0);
        }
        const combosNow = activeElementCombos(runElements);
        if (combosNow.length > 0 && time >= (e.comboCdUntil || 0)) {
          const c = combosNow[0];
          e.comboCdUntil = time + (c.cooldownPerEnemy || 1.6);
          totalCombos++;
          const cDmg = (c.baseDamage + raid * c.perWave) * (1 + Math.max(fx.elementPotencyPct || 0, fx.dotPct || 0));
          for (const t of nearEnemies(e.x, e.y, c.radius || 96, 12)) {
            if (!t.dead) t.hp -= cDmg;
          }
        }
      }
      if (src !== 'dot' && (fx.critChancePct || 0) > 0 && rng() < fx.critChancePct) d *= 2;
      e.hp -= d;
      if (e.hp <= 0) {
        e.dead = true;
        totalKills++;
        streak++;
        streakTimer = 2.4;
        // Kill-charged ability cooldown reduction
        const sbBudget = Math.max(0, ABILITY_KILL_CHARGE.maxShavePerSec - cdShavedThisSec);
        if (sbBudget > 0 && missileCd > 0) {
          const sh = Math.min(sbBudget, ABILITY_KILL_CHARGE.cdShavePerKill);
          cdShavedThisSec += sh;
          missileCd = Math.max(0, missileCd - sh);
        }
        abilityCharge += ABILITY_KILL_CHARGE.chargePerKill;
        if (abilityCharge >= 1) {
          abilityCharge = 0;
          missileCd = Math.max(0, missileCd - ABILITY_KILL_CHARGE.overchargeShaveSec);
        }
        const sb = ECONOMY.streakBonuses[streak]
          || (streak > ECONOMY.streakRepeatStart && (streak - ECONOMY.streakRepeatStart) % ECONOMY.streakRepeatEvery === 0 ? ECONOMY.streakRepeatBonus : 0);
        if (sb > 0) coins += Math.round(sb * (1 + (fx.streakBonusPct || 0)));
        coins += e.def.reward * plan.rewardMul * (e.elite ? e.elite.rewardMul : 1) * (1 + (fx.coinPct || 0));
        if (e.elite?.id === 'splitting' && enemies.length < maxAlive - 5) {
          const grunt = ENEMIES[0];
          for (let k = 0; k < 3; k++) spawnOne(grunt, plan.hpMul * 0.7, e.edgeId);
        }
        if (e.def.behavior === 'boss') {
          metaEarned += Math.round((e.isMini ? ECONOMY.miniBossFangsBonus : ECONOMY.bossFangsBonus) * (1 + (fx.metaPct || 0)));
        }
      }
    };

    let guard = 0;
    while ((spawnLeft > 0 || enemies.length > 0) && health > 0 && guard++ < 4000) {
      time += DT;
      cdShaveClock += DT;
      if (cdShaveClock >= 1) { cdShaveClock = 0; cdShavedThisSec = 0; }
      if (streakTimer > 0) { streakTimer -= DT; if (streakTimer <= 0) streak = 0; }
      // Spawning
      if (spawnLeft > 0 && enemies.length < maxAlive) {
        spawnTimer -= DT;
        while (spawnTimer <= 0 && spawnLeft > 0 && enemies.length < maxAlive) {
          const spawnedNow = plan.total - spawnLeft;
          const phase = raidPhaseAt(spawnedNow / Math.max(1, plan.total));
          const pack = Math.min(spawnLeft, 120, maxAlive - enemies.length);
          spawnTimer += (plan.interval / Math.max(0.35, phase.rateMul || 1)) * pack;
          for (let p = 0; p < pack && spawnLeft > 0 && enemies.length < maxAlive; p++) {
            spawnLeft--;
            const sf = plan.total - spawnLeft;
            const frac = sf / Math.max(1, plan.total);
            const prevFrac = (sf - 1) / Math.max(1, plan.total);
            const crosses = (st, sp, cnt) => {
              if (cnt <= 0) return false;
              for (let i = 0; i < cnt; i++) {
                const th = st + (sp * i) / cnt;
                if (prevFrac < th && frac >= th) return true;
              }
              return false;
            };
            const isBoss = crosses(0.66, 0.30, plan.boss || 0);
            const isMini = !isBoss && crosses(0.36, 0.48, plan.miniBoss || 0);
            const bossDef = ENEMIES.find((x) => x.id === plan.bossId) || ENEMIES.find((x) => x.behavior === 'boss');
            const def = (isBoss || isMini) ? bossDef : pickDef(phase.bias);
            const hm = isBoss ? plan.bossHpMul : isMini ? plan.miniHpMul : plan.hpMul;
            spawnOne(def, hm, null, isBoss, isMini);
          }
        }
      }

      if (raid === 1) {
        raid1TotalTicks++;
        if (enemies.length > raid1PeakAlive) raid1PeakAlive = enemies.length;
        if (enemies.length >= maxAlive * 0.5) raid1HighTicks++;
      }

      // Move enemies
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e.dead) continue;
        if (e.dotUntil > time && e.dotDps > 0) {
          dmgEnemy(e, e.dotDps * DT, 'dot');
          if (e.dead) continue;
        }
        if (e.elite?.id === 'regen' && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.035 * DT);
        if (e.elite?.id === 'shielded') {
          e.eliteTimer -= DT;
          if (e.eliteTimer <= 0) { e.eliteTimer = 6.2; e.shieldUntil = time + 2.2; }
        }
        if (e.def.behavior === 'burrower') {
          e.burrowTimer -= DT;
          if (e.burrowTimer <= 0) { e.burrowed = !e.burrowed; e.burrowTimer = e.burrowed ? 2.2 : 3.0; }
        }
        if (time < e.stunUntil) continue;
        const slow = time < e.slowUntil ? e.slowMul : 1;
        e.s += e.speed * slow * DT;
        while (e.s >= e.edge.length) {
          const ov = e.s - e.edge.length;
          const outs = g.outgoing.get(e.edge.to) || [];
          const prog = outs.filter((o) => o.distTo < e.edge.distTo + 1 || o.to === 'keep');
          const pool = prog.length ? prog : outs;
          if (!pool.length || e.edge.to === 'keep') {
            e.dead = true;
            const baseLeak = e.isBoss ? 25 : e.isMini ? 10 : Math.max(0, Math.round(e.def.damage || 1));
            const leakDmg = Math.max(baseLeak > 0 ? 1 : 0, Math.round(baseLeak * (e.elite ? 2 : 1) * (hCfg.leakDmgMul || 1)));
            health -= leakDmg;
            if (raid === 2) raid2Leaks += leakDmg;
            break;
          }
          const next = pool[Math.floor(rng() * pool.length)];
          e.edge = next;
          e.edgeId = next.id;
          e.s = ov;
        }
        if (!e.dead) {
          const pos = sampleEdgePos(e.edge, e.s);
          e.x = pos.x;
          e.y = pos.y;
        }
      }
      let w = 0;
      for (let i = 0; i < enemies.length; i++) if (!enemies[i].dead) enemies[w++] = enemies[i];
      enemies.length = w;
      if (health <= 0) break;

      rebuildGrid();

      // Active missile ability (simulates reasonable player use)
      if (!idle && enemies.length > 40) {
        missileCd -= DT;
        if (missileCd <= 0) {
          const a = ABILITIES[0];
          missileCd = Math.max(6, a.cooldown * (1 - (fx.abilityCdPct || 0)));
          // Target enemy closest to keep
          let front = enemies[0];
          for (let i = 1; i < enemies.length; i++) {
            if (enemies[i].y > front.y) front = enemies[i];
          }
          const mDmg = a.damage * (1 + (fx.abilityDmgPct || 0));
          for (const t of nearEnemies(front.x, front.y, a.radius)) dmgEnemy(t, mDmg, 'aoe');
        }
      }

      // Turrets fire (+ Lv13 Unique Attack periodic procs!)
      for (const t of turrets) {
        const s = t.stats;
        const lv = weaponLevels[t.weapon.id] || 1;
        if (lv >= UNIQUE_ATTACK_LEVEL) {
          const u = weaponUniqueAttack(t.weapon);
          if (t.uniqueCd == null) t.uniqueCd = u.cooldown * 0.45;
          t.uniqueCd -= DT;
          if (t.uniqueCd <= 0) {
            const uTargets = nearEnemies(t.x, t.y, s.range * 1.15);
            if (uTargets.length) {
              t.uniqueCd = u.cooldown;
              totalUniques++;
              const hitN = Math.min(uTargets.length, 32);
              for (let i = 0; i < hitN; i++) dmgEnemy(uTargets[i], s.damage * 1.8, 'aoe');
            }
          }
        }
        t.cd -= DT;
        if (t.cd > 0) continue;
        const targets = nearEnemies(t.x, t.y, s.range);
        if (!targets.length) { t.cd = 0.1; continue; }
        t.cd = 1 / Math.max(0.05, s.rate);
        const wKind = t.weapon.kind;
        const mTier = t.mergeTier || 0;
        if (wKind === 'frost' || wKind === 'nova' || wKind === 'holy' || wKind === 'quake' || wKind === 'shredder' || wKind === 'coral') {
          for (const e of targets) {
            if (s.slow) {
              const eff = s.slow * (1 - (e.def.slowResist || 0));
              e.slowMul = Math.min(e.slowMul, 1 - eff);
              e.slowUntil = Math.max(e.slowUntil, time + (s.slowDur || 2));
            }
            if ((s.stunDur && (wKind === 'holy' || wKind === 'quake' || s.empowered)) || (wKind === 'frost' && mTier >= 2)) {
              if (time >= (e.stunImmUntil || 0)) {
                const dur = wKind === 'frost' ? (mTier >= 3 ? 0.45 : 0.24) : Math.min(0.9, s.stunDur || 0.4);
                const eff = e.def.behavior === 'boss' ? dur * 0.45 : dur;
                e.stunUntil = Math.max(e.stunUntil, time + eff);
                e.stunImmUntil = time + eff + 2.5;
              }
            }
            if (s.dot) { e.dotDps = Math.max(e.dotDps, s.dot); e.dotUntil = Math.max(e.dotUntil, time + (s.dotDur || 2.5)); }
            dmgEnemy(e, s.damage, 'aoe');
          }
        } else if (wKind === 'shell' || wKind === 'mortar' || wKind === 'magma' || wKind === 'torpedo' || wKind === 'flak' || wKind === 'acid') {
          const shots = (wKind === 'shell' && (mTier === 1 || mTier === 2)) ? 3
            : ((wKind === 'mortar' || wKind === 'magma') && mTier === 3) ? 3
            : ((wKind === 'mortar' || wKind === 'magma') && mTier === 1) ? 2
            : 1;
          const shotDmgMul = shots === 3 ? (wKind === 'shell' ? 0.36 : 0.40) : shots === 2 ? 0.54 : (wKind === 'shell' && mTier >= 3 ? 0.92 : 1);
          const aoeR = (s.aoe || 85) * (wKind === 'shell' && mTier >= 3 ? 1.24 : 1);
          const clus = (wKind === 'shell' && mTier >= 3) ? Math.max(6, s.cluster || 0)
            : (wKind === 'shell' && mTier === 2) ? Math.max(3, s.cluster || 0)
            : ((wKind === 'mortar' || wKind === 'magma') && mTier >= 2) ? Math.max(5, s.cluster || 0)
            : (s.cluster || 0);
          for (let sh = 0; sh < shots; sh++) {
            const aim = targets[Math.floor(rng() * Math.min(8, targets.length))];
            for (const e of nearEnemies(aim.x, aim.y, aoeR)) {
              if (s.slow) { e.slowMul = Math.min(e.slowMul, 1 - s.slow); e.slowUntil = Math.max(e.slowUntil, time + (s.slowDur || 1.6)); }
              if (s.dot) { e.dotDps = Math.max(e.dotDps, s.dot); e.dotUntil = Math.max(e.dotUntil, time + (s.dotDur || 3.5)); }
              dmgEnemy(e, s.damage * shotDmgMul, 'aoe');
            }
            if (clus > 0) {
              for (let c = 0; c < clus; c++) {
                const ca = (Math.PI * 2 * c) / clus;
                for (const e of nearEnemies(aim.x + Math.cos(ca) * 44, aim.y + Math.sin(ca) * 44, 52)) {
                  dmgEnemy(e, s.damage * shotDmgMul * 0.40, 'aoe');
                }
              }
            }
          }
        } else if (wKind === 'zap') {
          const branches = mTier >= 3 ? 3 : mTier >= 2 ? 2 : 1;
          const hits = Math.min((s.chain || 4) * branches, targets.length);
          for (let h = 0; h < hits; h++) {
            const e = targets[h];
            if (s.slow) { e.slowMul = Math.min(e.slowMul, 1 - s.slow); e.slowUntil = Math.max(e.slowUntil, time + 0.6); }
            dmgEnemy(e, s.damage * Math.pow(0.78, h % (s.chain || 4)), 'zap');
          }
          if (mTier >= 3) {
            for (const e of targets) dmgEnemy(e, s.damage * 0.45, 'zap');
          }
        } else if (wKind === 'cone' || wKind === 'hydro') {
          const limit = Math.max(1, Math.ceil(targets.length * (0.35 + mTier * 0.12)));
          for (let i = 0; i < limit; i++) {
            const e = targets[i];
            if (s.dot) { e.dotDps = Math.max(e.dotDps, s.dot); e.dotUntil = Math.max(e.dotUntil, time + (s.dotDur || 3)); }
            if (s.slow) { e.slowMul = Math.min(e.slowMul, 1 - s.slow); e.slowUntil = Math.max(e.slowUntil, time + 1.5); }
            dmgEnemy(e, wKind === 'cone' ? s.damage * 0.35 : s.damage, wKind === 'cone' ? 'dot' : 'aoe');
          }
        } else {
          // Stream / sniper / gatling / harpoon / scatter / venom / cryo / beam
          const bolts = (t.weapon.id === 'ballista')
            ? (mTier >= 3 ? 5 : (mTier === 2 || s.empowered) ? 5 : (mTier === 1 || s.evolved) ? 3 : 1)
            : (t.weapon.id === 'gatling')
              ? Math.min(4, 1 + Math.max(mTier, s.empowered ? 2 : s.evolved ? 1 : 0))
              : (s.pellets || 1);
          const dmgPerBolt = (t.weapon.id === 'ballista' && mTier >= 3) ? s.damage * 0.27
            : (t.weapon.id === 'ballista' && mTier === 2) ? s.damage * 0.28
            : (t.weapon.id === 'ballista' && mTier === 1) ? s.damage * 0.42
            : (t.weapon.id === 'ballista' && s.empowered) ? s.damage * 0.65
            : (t.weapon.id === 'ballista' && s.evolved) ? s.damage * 0.74
            : (t.weapon.id === 'gatling' && mTier > 0 && bolts >= 4) ? s.damage * 0.30
            : (t.weapon.id === 'gatling' && mTier > 0 && bolts === 3) ? s.damage * 0.40
            : (t.weapon.id === 'gatling' && mTier > 0 && bolts === 2) ? s.damage * 0.56
            : (t.weapon.id === 'gatling' && bolts >= 3) ? s.damage * 0.60
            : (t.weapon.id === 'gatling' && bolts === 2) ? s.damage * 0.72
            : s.damage;
          const pierce = (s.pierce || 0) + 1 + (t.weapon.id === 'ballista' && mTier >= 3 ? 6 : 0);
          for (let b = 0; b < bolts; b++) {
            for (let pi = 0; pi < pierce && pi < targets.length; pi++) {
              const e = targets[(b * pierce + pi) % targets.length];
              if (e.dead) continue;
              if (s.slow) { e.slowMul = Math.min(e.slowMul, 1 - s.slow); e.slowUntil = Math.max(e.slowUntil, time + (s.slowDur || 1.5)); }
              if (s.dot) { e.dotDps = Math.max(e.dotDps, s.dot); e.dotUntil = Math.max(e.dotUntil, time + (s.dotDur || 3.5)); }
              dmgEnemy(e, dmgPerBolt, wKind);
              const nbrs = nearEnemies(e.x, e.y, 14, 5);
              let c = 0;
              for (const n of nbrs) {
                if (n !== e && !n.dead) { dmgEnemy(n, dmgPerBolt * 0.2, 'aoe'); if (++c >= 4) break; }
              }
            }
          }
        }
      }
    }

    if (health <= 0) {
      deathRaid = raid;
      const heatFangMul = 1 + (hCfg.fangsPct || 0) / 100;
      const lossFangs = Math.round(
        (ECONOMY.lossFangsBase + raid * ECONOMY.lossFangsPerWave + totalKills * ECONOMY.lossFangsPerKill)
        * (1 + (fx.metaPct || 0))
        * heatFangMul
      );
      metaEarned += lossFangs;
      break;
    }

    // Raid cleared!
    if (raid === 1) raid1EndHp = Math.max(0, health);
    if (raid === 2) raid2EndHp = Math.max(0, health);
    const clearCoins = Math.round((ECONOMY.waveClearBase + raid * ECONOMY.waveClearPerWave) * (1 + (fx.coinPct || 0)));
    const interest = Math.round(coins * (ECONOMY.baseInterest + (fx.interestPct || 0)));
    coins += clearCoins + interest;
    const heatFangMul = 1 + (hCfg.fangsPct || 0) / 100;
    metaEarned += Math.round((ECONOMY.waveFangsBase + raid * ECONOMY.waveFangsPerWave) * (1 + (fx.metaPct || 0)) * heatFangMul);
    if (fx.waveHeal) health = Math.min(maxHealth, health + Math.round(fx.waveHeal));
    if (noImproveAfterR1) continue;
    maxSpots = Math.min(RUN_CONFIG.maxSpotsCap, maxSpots + 1);

    // Wave-gated core weapons unlock when their gate clears
    for (const gw of weaponsUnlockingAtWave(raid, save, baseMap)) {
      if (!gw.unlock && !runWeapons.includes(gw.id)) {
        runWeapons.push(gw.id);
        weaponLevels[gw.id] = weaponLevels[gw.id] || 1;
      }
    }

    // Hades Reward Room: 2 picks on Perfect Clear (0 leaks), 1 pick otherwise
    const perfectClear = health >= hpBeforeRaid;
    if (perfectClear) totalPerfectClears++;
    const numPicks = perfectClear ? 2 : 1;

    for (let pk = 0; pk < numPicks; pk++) {
      const door = (pk === 0 && (raid <= 2 || raid % 2 === 1)) ? 'weapon' : 'boon';
      const counts = {};
      for (const t of turrets) counts[t.weapon.id] = (counts[t.weapon.id] || 0) + 1;
      const choices = generateTypedDraftChoices(door, {
        rand: rng, raid, clearedRaids: raid, map: baseMap, ownedWeapons: runWeapons, unlockedWeaponIds,
        weaponLevels, ownedAbilities: runAbilities, ownedRelics: runRelics, ownedCurses: [],
        ownedElements: runElements, maxSpots, maxSpotsCap: RUN_CONFIG.maxSpotsCap, turretCounts: counts,
        turrets: turrets.map((t) => ({ weaponId: t.weapon.id, mergeTier: t.mergeTier || 0 })),
        fx, weaponMods,
      });
      const scoreCard = (c) => {
        if (c.category === 'new_weapon') {
          const w = WEAPONS.find((x) => x.id === c.payload?.weaponId);
          return 115 + (w?.aoe ? 25 : 0) + (w?.slow ? 20 : 0) + (w?.chain ? 22 : 0);
        }
        if (c.category === 'weapon_merge') return 110;
        if (c.category === 'weapon_upgrade') return 100 + (c.payload?.levelGain || 2) * 12;
        if (c.category === 'deploy_weapon') return 95;
        if (c.category === 'element') return 92;
        if (c.category === 'overdrive_boon') return 88;
        if (c.category === 'relic') return 82;
        if (c.category === 'keep_boon') return health < maxHealth * 0.65 ? 98 : 60;
        if (c.category === 'ability') return 65;
        return 35;
      };
      choices.sort((a, b) => scoreCard(b) - scoreCard(a));
      const pick = choices[0];
      if (!pick) continue;
      totalRewardsPicked++;
      const p = pick.payload || {};
      if (pick.category === 'weapon_upgrade' && p.weaponId) {
        weaponLevels[p.weaponId] = Math.min(MAX_WEAPON_LEVEL, (weaponLevels[p.weaponId] || 1) + (p.levelGain || 2));
        totalCoinUpgrades++;
      } else if (pick.category === 'new_weapon' && p.weaponId) {
        if (!runWeapons.includes(p.weaponId)) runWeapons.push(p.weaponId);
        weaponLevels[p.weaponId] = Math.max(weaponLevels[p.weaponId] || 1, p.startLevel || 1);
        autoPlaceSim(p.weaponId);
      } else if (pick.category === 'deploy_weapon' && p.weaponId) {
        maxSpots = Math.min(RUN_CONFIG.maxSpotsCap, maxSpots + (p.addSpot || 1));
        if (p.bonusLevels) weaponLevels[p.weaponId] = Math.min(MAX_WEAPON_LEVEL, (weaponLevels[p.weaponId] || 1) + p.bonusLevels);
        autoPlaceSim(p.weaponId);
      } else if (pick.category === 'weapon_merge' && p.weaponId) {
        const tgt = turrets.filter((t) => t.weapon.id === p.weaponId && (t.mergeTier || 0) < MAX_MERGE_TIER)
          .sort((a, b) => (a.mergeTier || 0) - (b.mergeTier || 0))[0];
        if (tgt) {
          tgt.mergeTier = Math.min(MAX_MERGE_TIER, (tgt.mergeTier || 0) + 1);
          totalMerges++;
        }
      } else if (pick.category === 'element' && p.elementId) {
        runElements[p.elementId] = (runElements[p.elementId] || 0) + (p.addRank || 1);
        if (p.dmgBonusPct) fx.damagePct = (fx.damagePct || 0) + p.dmgBonusPct;
      } else if (pick.category === 'pom') {
        if (p.pomTarget === 'element' && p.elementId) {
          runElements[p.elementId] = (runElements[p.elementId] || 0) + (p.addRank || 1);
        } else {
          fx.damagePct = (fx.damagePct || 0) + (p.dmgPct || 0.10);
          fx.ratePct = (fx.ratePct || 0) + (p.ratePct || 0.08);
        }
      } else if (pick.category === 'duo_boon') {
        fx.damagePct = (fx.damagePct || 0) + 0.14;
      } else if (pick.category === 'overdrive_boon') {
        if (p.ratePct) fx.ratePct = (fx.ratePct || 0) + p.ratePct;
        if (p.dmgPct) fx.damagePct = (fx.damagePct || 0) + p.dmgPct;
      } else if (pick.category === 'keep_boon') {
        if (p.maxHp) { maxHealth += p.maxHp; health = Math.min(maxHealth, health + p.maxHp); }
        if (p.heal) health = Math.min(maxHealth, health + p.heal);
      } else if (pick.category === 'relic' && p.relicId) {
        runRelics.push(p.relicId);
        const rel = RELICS.find((r) => r.id === p.relicId);
        if (rel?.fx) for (const [k, v] of Object.entries(rel.fx)) if (k in fx) fx[k] += v;
      } else if (pick.category === 'economy') {
        if (p.fangs) metaEarned += p.fangs;
      }
      refreshTurretStatsSim();
    }
    if (curEcon) {
      curEcon.earned = Math.round(Math.max(0, coins - coinsBeforeWave));
      curEcon.endCoins = Math.round(coins);
      raidEcon.push(curEcon);
    }
  }

  const maxLvReached = Math.max(1, ...Object.values(weaponLevels));
  return {
    deathRaid,
    clearedR1: deathRaid > 1,
    clearedR2: deathRaid > 2,
    raid1EndHp,
    raid2EndHp,
    raid2Leaks,
    raid1PeakAlive,
    raid1HighFrac: raid1TotalTicks > 0 ? raid1HighTicks / raid1TotalTicks : 0,
    totalKills,
    metaEarned,
    totalCoinUpgrades,
    totalMerges,
    totalUniques,
    totalCombos,
    totalPerfectClears,
    totalRewardsPicked,
    maxLvReached,
    raidEcon,
  };
}

const PROFILES = [
  { name: 'Idle (0 turrets)', idle: true, metaLevels: {} },
  { name: 'Fresh 3xLv1 NO-upgrade', idle: false, noImproveAfterR1: true, metaLevels: {} },
  { name: 'Fresh meta (Heat 0)', idle: false, heatLevel: 0, metaLevels: {} },
  { name: 'Fresh meta (Heat 3)', idle: false, heatLevel: 3, metaLevels: {} },
  { name: 'Fresh meta (Heat 5)', idle: false, heatLevel: 5, metaLevels: {} },
  {
    name: 'Mid meta',
    idle: false,
    metaLevels: {
      unlock_blowdart: 1, unlock_scatter: 1, unlock_tesla: 1,
      war_garrisons: 2, sharpened_bone: 3, quick_hands: 3,
      gate_reinforcement: 2, starting_arsenal: 1, blast_radius: 2,
      critical_strikes: 2, armor_breaker: 1, fortified_walls: 1,
    },
  },
  {
    name: 'Strong meta',
    idle: false,
    metaLevels: {
      unlock_blowdart: 1, unlock_scatter: 1, unlock_tesla: 1, unlock_flak: 1,
      unlock_rail: 1, unlock_torpedo: 1, unlock_magma: 1, unlock_nova: 1,
      war_garrisons: 5, sharpened_bone: 8, quick_hands: 7, tall_towers: 4,
      gate_reinforcement: 5, starting_arsenal: 2, blast_radius: 5,
      critical_strikes: 6, armor_breaker: 5, elemental_potency: 4,
      ability_power: 4, fortified_walls: 4, biome_mastery: 4,
    },
  },
];

console.log(`=== Graveyard Defense Headless Sim (${SEEDS} seeds/profile, map: boot-hill) ===`);
console.log(`Start: ${RUN_CONFIG.startWeapons.join(',')} (${RUN_CONFIG.startSpots} spots) | R1 total=${wavePlan(MAPS[0], 1).total} hpMul=${wavePlan(MAPS[0], 1).hpMul.toFixed(2)} | R2 total=${wavePlan(MAPS[0], 2).total} hpMul=${wavePlan(MAPS[0], 2).hpMul.toFixed(2)}`);

for (const prof of PROFILES) {
  const runs = [];
  for (let s = 1; s <= SEEDS; s++) {
    runs.push(simulateRun({
      mapId: 'boot-hill',
      metaLevels: prof.metaLevels,
      idle: prof.idle,
      noImproveAfterR1: !!prof.noImproveAfterR1,
      heatLevel: prof.heatLevel || 0,
      seed: s * 97 + 13,
    }));
  }
  const avgDeath = runs.reduce((a, r) => a + r.deathRaid, 0) / runs.length;
  const minDeath = Math.min(...runs.map((r) => r.deathRaid));
  const maxDeath = Math.max(...runs.map((r) => r.deathRaid));
  const r1Clear = Math.round((runs.filter((r) => r.clearedR1).length / runs.length) * 100);
  const r2Clear = Math.round((runs.filter((r) => r.clearedR2).length / runs.length) * 100);
  const avgR2Leaks = Math.round(runs.reduce((a, r) => a + r.raid2Leaks, 0) / runs.length);
  const avgPeak = Math.round(runs.reduce((a, r) => a + r.raid1PeakAlive, 0) / runs.length);
  const avgFangs = Math.round(runs.reduce((a, r) => a + r.metaEarned, 0) / runs.length);
  const avgUpgs = (runs.reduce((a, r) => a + r.totalCoinUpgrades, 0) / runs.length).toFixed(1);
  const avgMerges = (runs.reduce((a, r) => a + r.totalMerges, 0) / runs.length).toFixed(1);
  const avgMaxLv = (runs.reduce((a, r) => a + r.maxLvReached, 0) / runs.length).toFixed(1);
  const avgPerf = (runs.reduce((a, r) => a + (r.totalPerfectClears || 0), 0) / runs.length).toFixed(1);
  const avgRew = (runs.reduce((a, r) => a + (r.totalRewardsPicked || 0), 0) / runs.length).toFixed(1);
  console.log(
    `${prof.name.padEnd(24)} | deathRaid=${avgDeath.toFixed(2)} [${minDeath}..${maxDeath}] | R1=${String(r1Clear).padStart(3)}% R2=${String(r2Clear).padStart(3)}% (R2leak=${String(avgR2Leaks).padStart(3)}) | perf=${avgPerf} rew=${avgRew} merges=${avgMerges} maxLv=${avgMaxLv} | fangs=${avgFangs}`
  );
}
