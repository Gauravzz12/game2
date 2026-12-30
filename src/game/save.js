// Persistent progression: meta currency, unlocks, stars, settings.
const KEY = 'graveyard-defense-save-v1'

export function defaultSave() {
  return {
    version: 1,
    meta: 0, // bones, earned win or lose
    metaLevels: {},
    unlockedMaps: [],
    stars: {},
    bestWave: {},
    weaponsUnlocked: [],
    settings: { music: 0.5, sfx: 0.8, quality: 'high' },
    stats: { runs: 0, victories: 0, kills: 0, waves: 0 },
  }
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return defaultSave()
    const parsed = JSON.parse(raw)
    const base = defaultSave()
    return {
      ...base, ...parsed,
      settings: { ...base.settings, ...(parsed.settings || {}) },
      stats: { ...base.stats, ...(parsed.stats || {}) },
      metaLevels: parsed.metaLevels || {},
      stars: parsed.stars || {},
      bestWave: parsed.bestWave || {},
      unlockedMaps: parsed.unlockedMaps || [],
      weaponsUnlocked: parsed.weaponsUnlocked || [],
    }
  } catch {
    return defaultSave()
  }
}

export function storeSave(save) {
  try { localStorage.setItem(KEY, JSON.stringify(save)) } catch { /* private mode */ }
}

export function metaLevel(save, id) { return save.metaLevels[id] || 0 }

// Aggregate meta effects used by the engine. META_UPGRADES entries carry
// `perLevel` as an object of effect deltas, e.g. { damagePct: 0.04 }.
export function metaEffects(save, metaUpgrades) {
  const fx = {
    startCoins: 0, health: 0, damagePct: 0, ratePct: 0, rangePct: 0,
    coinPct: 0, abilityCdPct: 0, sellPct: 0, interestPct: 0, metaPct: 0,
    turretCap: 0,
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
