// Persistent progression: meta currency, unlocks, settings, and mid-run checkpoints.
export const STAR_TO_SKULL_RATE = 25

const KEY = 'horde-defense-save-v5'
const RUN_KEY = 'horde-defense-run-v3'
const LEGACY_KEYS = ['horde-defense-save-v4', 'horde-defense-save-v3', 'horde-defense-save-v2', 'graveyard-defense-save-v1']

export function defaultSave() {
  return {
    version: 7,
    meta: 0, // skulls/fangs, earned win or lose
    gems: 0, // gems currency (achievements, bosses, daily first clear, escape, simulated shop)
    bonusRunCoins: 0, // coin packs purchased in shop applied to next run
    selectedHeat: 0, // 0..5 Heat/Bounty level persisted between runs
    metaLevels: {},
    unlockedMaps: [],
    stars: {},
    bestWave: {},
    weaponsUnlocked: [],
    ownedShopWeapons: [],
    ownedCosmetics: [],
    equippedKeepSkin: null,
    equippedTurretSkin: null,
    mapLayouts: {}, // { [mapId]: [{ weaponId, x, y, angle, mergeTier }] } in landscape coords
    achievements: {}, // { [achId]: { unlockedAt, claimed } }
    achStats: {
      merges: 0,
      upgrades: 0,
      bossesKilled: 0,
      mapsPlayed: [],
      escapeWins: 0,
      escapeBestScore: 0,
      shopBuys: 0,
      maxRaid: 0,
      flyingKills: 0,
      burrowerKills: 0,
      ghostKills: 0,
      bestStreak: 0,
      noLeakRaids: 0,
      closeCallWins: 0,
      coinsEarned: 0,
      rareDraftPicks: 0,
    },
    funModes: {
      escape: { bestScore: 0, wins: 0 },
      boss_rush: { bestScore: 0, bestWave: 0, wins: 0 },
      endless_night: { bestScore: 0, bestWave: 0 },
      daily_challenge: { bestScore: 0, wins: 0, lastDate: null },
      twin_siege: { bestScore: 0, bestWave: 0, wins: 0 },
    },
    raidFailStreak: {}, // { [mapId]: { raid, count } } for comeback mercy bonus
    dailyFirstClearDate: null,
    tutorialStep: 0,
    settings: { music: 0.5, sfx: 0.8, quality: 'high', vibration: true, adrenalineFx: true, speed: 1 },
    stats: { runs: 0, victories: 0, kills: 0, waves: 0, skullsSpent: 0 },
    migrationNotice: null,
  }
}

function mergeSave(parsed) {
  const base = defaultSave()
  if (!parsed || typeof parsed !== 'object') return base
  const rawStats = parsed.stats && typeof parsed.stats === 'object' ? parsed.stats : {}
  const rawAchStats = parsed.achStats && typeof parsed.achStats === 'object' ? parsed.achStats : {}
  const notice = parsed.migrationNotice && typeof parsed.migrationNotice === 'object'
    ? { ...parsed.migrationNotice }
    : null
  const rawLayouts = parsed.mapLayouts && typeof parsed.mapLayouts === 'object' ? parsed.mapLayouts : {}
  const mapLayouts = {}
  for (const [mid, arr] of Object.entries(rawLayouts)) {
    if (Array.isArray(arr)) {
      mapLayouts[mid] = arr.filter(x => x && typeof x === 'object' && x.weaponId).map(x => ({
        weaponId: String(x.weaponId),
        x: Number(x.x) || 0,
        y: Number(x.y) || 0,
        angle: Number(x.angle) || 0,
        mergeTier: Math.max(0, Math.min(3, Math.floor(Number(x.mergeTier) || 0))),
        ...(Number.isFinite(Number(x.paidCost)) && Number(x.paidCost) > 0 ? { paidCost: Math.round(Number(x.paidCost)) } : {}),
      }))
    }
  }
  const rawFun = parsed.funModes && typeof parsed.funModes === 'object' ? parsed.funModes : {}
  const escBest = Math.max(Number(rawFun.escape?.bestScore) || 0, Number(rawAchStats.escapeBestScore) || 0)
  const escWins = Math.max(Number(rawFun.escape?.wins) || 0, Number(rawAchStats.escapeWins) || 0)
  return {
    ...base,
    ...parsed,
    version: 7,
    meta: typeof parsed.meta === 'number' && Number.isFinite(parsed.meta) ? parsed.meta : base.meta,
    gems: typeof parsed.gems === 'number' && Number.isFinite(parsed.gems) && parsed.gems >= 0 ? Math.floor(parsed.gems) : base.gems,
    bonusRunCoins: typeof parsed.bonusRunCoins === 'number' && Number.isFinite(parsed.bonusRunCoins) && parsed.bonusRunCoins >= 0 ? Math.floor(parsed.bonusRunCoins) : 0,
    selectedHeat: typeof parsed.selectedHeat === 'number' && Number.isFinite(parsed.selectedHeat) ? Math.max(0, Math.min(5, Math.floor(parsed.selectedHeat))) : 0,
    settings: { ...base.settings, ...(parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}) },
    stats: {
      ...base.stats,
      ...rawStats,
      skullsSpent: typeof rawStats.skullsSpent === 'number' && Number.isFinite(rawStats.skullsSpent) && rawStats.skullsSpent > 0
        ? rawStats.skullsSpent
        : 0,
    },
    metaLevels: parsed.metaLevels && typeof parsed.metaLevels === 'object' ? { ...parsed.metaLevels } : {},
    stars: parsed.stars && typeof parsed.stars === 'object' ? { ...parsed.stars } : {},
    bestWave: parsed.bestWave && typeof parsed.bestWave === 'object' ? { ...parsed.bestWave } : {},
    unlockedMaps: Array.isArray(parsed.unlockedMaps) ? [...parsed.unlockedMaps] : [],
    weaponsUnlocked: Array.isArray(parsed.weaponsUnlocked) ? [...parsed.weaponsUnlocked] : [],
    ownedShopWeapons: Array.isArray(parsed.ownedShopWeapons) ? [...new Set(parsed.ownedShopWeapons.filter(Boolean))] : [],
    ownedCosmetics: Array.isArray(parsed.ownedCosmetics) ? [...new Set(parsed.ownedCosmetics.filter(Boolean))] : [],
    equippedKeepSkin: typeof parsed.equippedKeepSkin === 'string' && parsed.equippedKeepSkin ? parsed.equippedKeepSkin : null,
    equippedTurretSkin: typeof parsed.equippedTurretSkin === 'string' && parsed.equippedTurretSkin ? parsed.equippedTurretSkin : null,
    mapLayouts,
    achievements: parsed.achievements && typeof parsed.achievements === 'object' ? { ...parsed.achievements } : {},
    achStats: {
      ...base.achStats,
      ...rawAchStats,
      mapsPlayed: Array.isArray(rawAchStats.mapsPlayed) ? [...new Set(rawAchStats.mapsPlayed.filter(Boolean))] : [],
    },
    funModes: {
      escape: { bestScore: escBest, wins: escWins },
      boss_rush: {
        bestScore: Math.max(0, Math.floor(Number(rawFun.boss_rush?.bestScore) || 0)),
        bestWave: Math.max(0, Math.floor(Number(rawFun.boss_rush?.bestWave) || 0)),
        wins: Math.max(0, Math.floor(Number(rawFun.boss_rush?.wins) || 0)),
      },
      endless_night: {
        bestScore: Math.max(0, Math.floor(Number(rawFun.endless_night?.bestScore) || 0)),
        bestWave: Math.max(0, Math.floor(Number(rawFun.endless_night?.bestWave) || 0)),
      },
      daily_challenge: {
        bestScore: Math.max(0, Math.floor(Number(rawFun.daily_challenge?.bestScore) || 0)),
        wins: Math.max(0, Math.floor(Number(rawFun.daily_challenge?.wins) || 0)),
        lastDate: typeof rawFun.daily_challenge?.lastDate === 'string' ? rawFun.daily_challenge.lastDate : null,
      },
      twin_siege: {
        bestScore: Math.max(0, Math.floor(Number(rawFun.twin_siege?.bestScore) || 0)),
        bestWave: Math.max(0, Math.floor(Number(rawFun.twin_siege?.bestWave) || 0)),
        wins: Math.max(0, Math.floor(Number(rawFun.twin_siege?.wins) || 0)),
      },
    },
    raidFailStreak: parsed.raidFailStreak && typeof parsed.raidFailStreak === 'object' ? { ...parsed.raidFailStreak } : {},
    dailyFirstClearDate: typeof parsed.dailyFirstClearDate === 'string' ? parsed.dailyFirstClearDate : null,
    tutorialStep: typeof parsed.tutorialStep === 'number' && Number.isFinite(parsed.tutorialStep) ? Math.max(0, Math.floor(parsed.tutorialStep)) : 0,
    migrationNotice: notice,
  }
}

function migrateLegacySave(parsed, metaUpgrades) {
  const migrated = mergeSave(parsed)
  const unlockSet = new Set(
    migrated.unlockedMaps.filter((id) => typeof id === 'string' && id.length > 0)
  )
  if (parsed?.stars && typeof parsed.stars === 'object') {
    for (const [id, val] of Object.entries(parsed.stars)) {
      if ((Number(val) || 0) > 0) unlockSet.add(id)
    }
  }
  if (parsed?.bestWave && typeof parsed.bestWave === 'object') {
    for (const [id, val] of Object.entries(parsed.bestWave)) {
      if ((Number(val) || 0) > 0) unlockSet.add(id)
    }
  }
  migrated.unlockedMaps = [...unlockSet]

  const totalStars = parsed?.stars && typeof parsed.stars === 'object'
    ? Object.values(parsed.stars).reduce((acc, v) => acc + Math.max(0, Math.floor(Number(v) || 0)), 0)
    : 0
  if (totalStars > 0) {
    const granted = totalStars * STAR_TO_SKULL_RATE
    migrated.meta += granted
    migrated.migrationNotice = {
      starsConverted: totalStars,
      skullsGranted: granted,
      rate: STAR_TO_SKULL_RATE,
    }
  } else {
    migrated.migrationNotice = null
  }
  migrated.stars = {}

  if (!(parsed?.stats?.skullsSpent > 0) && Array.isArray(metaUpgrades)) {
    let spent = 0
    for (const up of metaUpgrades) {
      if (!up || typeof up.id !== 'string') continue
      const lvl = Math.max(0, Math.floor(Number(migrated.metaLevels[up.id]) || 0))
      for (let l = 0; l < lvl; l++) {
        spent += metaCost(up, l)
      }
    }
    migrated.stats.skullsSpent = spent
  }
  migrated.version = 5
  return migrated
}

export function loadSave(metaUpgrades = null) {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && (Number(parsed.version) || 0) < 3) {
        const migrated = migrateLegacySave(parsed, metaUpgrades)
        storeSave(migrated)
        return migrated
      }
      return mergeSave(parsed)
    }
    for (const legacyKey of LEGACY_KEYS) {
      const legacyRaw = localStorage.getItem(legacyKey)
      if (!legacyRaw) continue
      const parsed = JSON.parse(legacyRaw)
      const migrated = (Number(parsed?.version) || 0) < 3
        ? migrateLegacySave(parsed, metaUpgrades)
        : mergeSave(parsed)
      storeSave(migrated)
      return migrated
    }
    return defaultSave()
  } catch {
    return defaultSave()
  }
}

export function storeSave(save) {
  try { localStorage.setItem(KEY, JSON.stringify(save)) } catch { /* private mode */ }
}

export function loadActiveRun() {
  try {
    const raw = localStorage.getItem(RUN_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || ![1, 2, 3, 4, 5, 6, 7].includes(parsed.v) || !parsed.mapId) return null
    return parsed
  } catch {
    return null
  }
}

export function saveActiveRun(runState) {
  try {
    if (!runState || typeof runState !== 'object' || ![1, 2, 3, 4, 5, 6, 7].includes(runState.v) || !runState.mapId) return
    localStorage.setItem(RUN_KEY, JSON.stringify(runState))
  } catch { /* private mode */ }
}

export function clearActiveRun() {
  try { localStorage.removeItem(RUN_KEY) } catch { /* private mode */ }
}

export function metaLevel(save, id) { return save.metaLevels[id] || 0 }

// Aggregate meta effects used by the engine. META_UPGRADES entries carry
// `perLevel` as an object of effect deltas, e.g. { damagePct: 6 }.
// Keys ending in `Pct` are stored as percentage points and converted to fractions.
export function metaEffects(save, metaUpgrades) {
  const fx = {
    startCoins: 0,
    health: 0,
    damagePct: 0,
    ratePct: 0,
    rangePct: 0,
    coinPct: 0,
    abilityCdPct: 0,
    sellPct: 0,
    interestPct: 0,
    metaPct: 0,
    turretCap: 0,
    biomeBonusPct: 0,
    trapCapBonus: 0,
    critChancePct: 0,
    armorPen: 0,
    aoePct: 0,
    dotPct: 0,
    abilityDmgPct: 0,
    waveHeal: 0,
    upgradeDiscountPct: 0,
    streakBonusPct: 0,
    startSpots: 0,
    startWeapons: 0,
    draftRerolls: 0,
    missileKillReload: 0,
    luckPct: 0,
    reviveDiscount: 0,
    overdrivePct: 0,
    overdriveSec: 0,
    missileDmgPct: 0,
    missileCdPct: 0,
    elementPotencyPct: 0,
  }
  for (const up of metaUpgrades || []) {
    const lvl = metaLevel(save, up.id)
    if (!lvl || !up.perLevel) continue
    for (const [k, v] of Object.entries(up.perLevel)) {
      if (k in fx) fx[k] += (k.endsWith('Pct') ? v / 100 : v) * lvl
    }
  }
  return fx
}

export function metaCost(upgrade, currentLevel) {
  return Math.round(upgrade.baseCost * Math.pow(upgrade.growth || 1.6, currentLevel))
}
