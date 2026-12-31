// Persistent progression: meta currency, unlocks, stars, settings.
const KEY = 'horde-defense-save-v2'
const LEGACY_KEY = 'graveyard-defense-save-v1'

export function defaultSave() {
  return {
    version: 2,
    meta: 0, // skulls, earned win or lose
    metaLevels: {},
    unlockedMaps: [],
    stars: {},
    bestWave: {},
    weaponsUnlocked: [],
    settings: { music: 0.5, sfx: 0.8, quality: 'high' },
    stats: { runs: 0, victories: 0, kills: 0, waves: 0 },
  }
}

function mergeSave(parsed) {
  const base = defaultSave()
  if (!parsed || typeof parsed !== 'object') return base
  return {
    ...base,
    ...parsed,
    version: 2,
    meta: typeof parsed.meta === 'number' && Number.isFinite(parsed.meta) ? parsed.meta : base.meta,
    settings: { ...base.settings, ...(parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}) },
    stats: { ...base.stats, ...(parsed.stats && typeof parsed.stats === 'object' ? parsed.stats : {}) },
    metaLevels: parsed.metaLevels && typeof parsed.metaLevels === 'object' ? { ...parsed.metaLevels } : {},
    stars: parsed.stars && typeof parsed.stars === 'object' ? { ...parsed.stars } : {},
    bestWave: parsed.bestWave && typeof parsed.bestWave === 'object' ? { ...parsed.bestWave } : {},
    unlockedMaps: Array.isArray(parsed.unlockedMaps) ? [...parsed.unlockedMaps] : [],
    weaponsUnlocked: Array.isArray(parsed.weaponsUnlocked) ? [...parsed.weaponsUnlocked] : [],
  }
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      return mergeSave(JSON.parse(raw))
    }
    const legacyRaw = localStorage.getItem(LEGACY_KEY)
    if (legacyRaw) {
      const migrated = mergeSave(JSON.parse(legacyRaw))
      try { localStorage.setItem(KEY, JSON.stringify(migrated)) } catch { /* private mode */ }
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
