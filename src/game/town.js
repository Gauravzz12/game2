// Four Gates! overhaul — town life economy: assignments, gate capacity,
// population/happiness, passive income, resources, town upgrades.
// Pure ESM (React-free, Phaser-free). All numbers from config TOWN_LIFE.
import { GATE_KEYS, TOWN_LIFE, getUnlockedGates } from './config.js'
import { getHeroStats } from './meta.js'

const clone = (save) => JSON.parse(JSON.stringify(save))

export function expansionLevel(save) {
  return Math.max(0, Math.min(TOWN_LIFE.expansionMax, Math.floor(save.townExpansion || 0)))
}
// Hard population cap: only Expand Town raises it.
export function populationCap(save) {
  return TOWN_LIFE.housingBase + expansionLevel(save) * TOWN_LIFE.housingPerLevel
}
export const housingCap = populationCap
export function isTownFull(save) { return save.population >= populationCap(save) }
export function expandTown(save) {
  const level = expansionLevel(save)
  if (level >= TOWN_LIFE.expansionMax) return { ok: false, reason: 'Town is at max size', save }
  const cost = TOWN_LIFE.expansionCosts[level]
  if (!canAfford(save, cost)) return { ok: false, reason: `Need ${costLabel(cost)} to expand`, save }
  const next = payCost(save, cost)
  next.townExpansion = level + 1
  next.stats.upgrades = (next.stats.upgrades || 0) + 1
  return { ok: true, save: next, cost, cap: populationCap(next) }
}

export function incomePerMin(save) {
  const marketMult = 1 + 0.25 * (save.townUpgrades?.market || 0)
  return save.population * TOWN_LIFE.incomePerPersonPerMin * (save.happiness / 100) * marketMult
}

export function foodUsePerMin(save) {
  return save.population * TOWN_LIFE.foodPerPersonPerMin
}

// Happiness target from conditions; actual happiness drifts toward it.
export function happinessTarget(save) {
  let t = 55
  t += (save.townUpgrades?.park || 0) * 6
  t += (save.townUpgrades?.market || 0) * 2
  if (save.resources.food >= save.population) t += 14
  else if (save.resources.food > 0) t += 4
  else t -= 28 // hungry town
  const cap = housingCap(save)
  if (save.population > cap) t -= Math.min(30, (save.population - cap) * 2) // overcrowded
  else if (save.population >= cap * 0.85) t -= 6
  else t += 6
  return Math.max(0, Math.min(100, Math.round(t)))
}

export function happinessLabel(h) {
  if (h >= 80) return 'Thriving'
  if (h >= 65) return 'Happy'
  if (h >= 50) return 'Content'
  if (h >= 35) return 'Unhappy'
  return 'Miserable'
}

// One peace tick (dt seconds). Returns { save, events } — income/food are
// fractional internally via carry fields so small ticks still add up.
export function tickTown(save, dtSec) {
  const next = clone(save)
  const events = []
  const dtMin = dtSec / 60
  next._incomeCarry = (next._incomeCarry || 0) + incomePerMin(next) * dtMin
  const goldGain = Math.floor(next._incomeCarry)
  if (goldGain > 0) {
    next._incomeCarry -= goldGain
    next.gold += goldGain
    next.stats.totalGoldEarned = (next.stats.totalGoldEarned || 0) + goldGain
  }
  next._foodCarry = (next._foodCarry || 0) + foodUsePerMin(next) * dtMin
  const foodUse = Math.floor(next._foodCarry)
  if (foodUse > 0) {
    next._foodCarry -= foodUse
    next.resources.food = Math.max(0, next.resources.food - foodUse)
  }
  // Happiness drifts toward target (~2 pts per 10s)
  const target = happinessTarget(next)
  const step = dtSec * 0.2
  if (next.happiness < target) next.happiness = Math.min(target, next.happiness + step)
  else if (next.happiness > target) next.happiness = Math.max(target, next.happiness - step)
  next.happiness = Math.round(next.happiness * 10) / 10
  // Population: happy towns attract, miserable towns lose people.
  next._popCarry = (next._popCarry || 0) + dtSec
  if (next._popCarry >= 20) {
    next._popCarry = 0
    const cap = housingCap(next)
    if (next.happiness >= 65 && next.population < cap && next.resources.food > 0) {
      next.population += 1
      events.push({ type: 'arrive', population: next.population })
    } else if (next.happiness < 35 && next.population > 6) {
      next.population -= 1
      events.push({ type: 'leave', population: next.population })
    } else if (next.population > cap) {
      next.population -= 1
      events.push({ type: 'leave', population: next.population, reason: 'overcrowded' })
    }
  }
  return { save: next, events }
}

// ── Specialized gatherers ───────────────────────────────────────────────
// Each gatherer type only does its own job: wood chops forest, food
// harvests fields, stone mines quarry. Counts live in save.workerRoles;
// everyone else in the population is a townsfolk (market/park/home).
export const WORKER_ROLE_KEYS = ['wood', 'food', 'stone']

export function defaultWorkerRoles(population, priority = 'balanced') {
  const pop = Math.max(0, Math.floor(population || 0))
  // ~70% of the town gathers; at least 3 townsfolk stay in town when possible.
  const gatherers = Math.max(0, Math.min(pop, Math.round(pop * 0.7)))
  const weights = { wood: 2, food: 3, stone: 2 }
  if (WORKER_ROLE_KEYS.includes(priority)) weights[priority] += 4
  const totalW = weights.wood + weights.food + weights.stone
  const roles = { wood: 0, food: 0, stone: 0 }
  let assigned = 0
  for (const k of WORKER_ROLE_KEYS) {
    roles[k] = Math.floor((gatherers * weights[k]) / totalW)
    assigned += roles[k]
  }
  // Hand out the remainder food-first (town eats), then wood, then stone.
  for (const k of ['food', 'wood', 'stone']) {
    if (assigned >= gatherers) break
    roles[k] += 1; assigned += 1
  }
  return roles
}

// Clamp role counts to the population (people who left stop gathering).
export function normalizeWorkerRoles(save) {
  const pop = Math.max(0, Math.floor(save.population || 0))
  const raw = save.workerRoles && typeof save.workerRoles === 'object' ? save.workerRoles : null
  if (!raw) return defaultWorkerRoles(pop, save.workerPriority)
  const roles = { wood: 0, food: 0, stone: 0 }
  let total = 0
  for (const k of WORKER_ROLE_KEYS) {
    roles[k] = Math.max(0, Math.min(pop, Math.floor(raw[k] || 0)))
    total += roles[k]
  }
  // Over-assigned (population shrank): trim stone, then wood, then food.
  for (const k of ['stone', 'wood', 'food']) {
    while (total > pop && roles[k] > 0) { roles[k] -= 1; total -= 1 }
  }
  return roles
}

export function workerRoles(save) { return normalizeWorkerRoles(save) }
export function workerCount(save) {
  const r = normalizeWorkerRoles(save)
  return r.wood + r.food + r.stone
}
export function townsfolkCount(save) {
  return Math.max(0, Math.floor(save.population || 0) - workerCount(save))
}

// Player adjusts one role by +/-1 within the population.
export function adjustWorkerRole(save, role, delta) {
  if (!WORKER_ROLE_KEYS.includes(role)) return { ok: false, reason: 'Unknown job', save }
  const roles = normalizeWorkerRoles(save)
  const next = clone(save)
  if (delta > 0 && workerCount(save) >= save.population) {
    return { ok: false, reason: 'Everyone already has a job — grow the town first', save }
  }
  if (delta < 0 && roles[role] <= 0) return { ok: false, reason: `No ${role} gatherers to remove`, save }
  roles[role] += delta > 0 ? 1 : -1
  next.workerRoles = roles
  return { ok: true, save: next, roles }
}

// Post-raid gathering surge: each specialized gatherer brings back only
// their own resource.
export function gatherSurge(save) {
  const next = clone(save)
  const roles = normalizeWorkerRoles(next)
  next.workerRoles = roles
  const gained = { wood: 0, food: 0, stone: 0 }
  for (const k of WORKER_ROLE_KEYS) gained[k] = roles[k] * TOWN_LIFE.gatherBonusPerWorker
  for (const k of WORKER_ROLE_KEYS) next.resources[k] += gained[k]
  return { save: next, gained, workers: workerCount(next), roles }
}

// ── Defense assignment ──────────────────────────────────────────────────────
export function assignedGateOf(save, heroUid) {
  for (const g of GATE_KEYS) if ((save.assignments?.[g] || []).includes(heroUid)) return g
  return null
}

export function assignHero(save, heroUid, gateKey) {
  const next = clone(save)
  for (const g of GATE_KEYS) next.assignments[g] = (next.assignments[g] || []).filter((u) => u !== heroUid)
  if (gateKey) {
    if (!getUnlockedGates(next.townStage).includes(gateKey)) return { ok: false, reason: 'Gate locked', save }
    if (next.assignments[gateKey].length >= next.gateCapacity[gateKey]) {
      return { ok: false, reason: `${gateKey} gate full (${next.gateCapacity[gateKey]} guards)`, save }
    }
    if (!next.roster.some((h) => h.uid === heroUid)) return { ok: false, reason: 'No such hero', save }
    next.assignments[gateKey].push(heroUid)
  }
  return { ok: true, save: next }
}

// Spread strongest heroes evenly across unlocked gates (respecting capacity).
export function autoAssign(save) {
  const next = clone(save)
  const gates = getUnlockedGates(next.townStage)
  for (const g of GATE_KEYS) next.assignments[g] = []
  const sorted = [...next.roster].sort((a, b) => {
    const sa = getHeroStats(next, a); const sb = getHeroStats(next, b)
    return (sb.hp + sb.dps * 8) - (sa.hp + sa.dps * 8)
  })
  for (const hero of sorted) {
    const gate = gates
      .filter((g) => next.assignments[g].length < next.gateCapacity[g])
      .sort((a, b) => next.assignments[a].length - next.assignments[b].length)[0]
    if (gate) next.assignments[gate].push(hero.uid)
  }
  return next
}

export function gatePower(save, gateKey) {
  return (save.assignments?.[gateKey] || []).reduce((sum, uid) => {
    const hero = save.roster.find((h) => h.uid === uid)
    if (!hero) return sum
    const st = getHeroStats(save, hero)
    return sum + Math.round(st.hp / 10 + st.dps)
  }, 0)
}

export function defenseReadiness(save) {
  const gates = getUnlockedGates(save.townStage)
  const perGate = gates.map((g) => ({
    gate: g,
    guards: (save.assignments?.[g] || []).length,
    capacity: save.gateCapacity[g],
    power: gatePower(save, g),
  }))
  const empty = perGate.filter((x) => x.guards === 0).map((x) => x.gate)
  return { perGate, empty, totalPower: perGate.reduce((s, x) => s + x.power, 0), ready: empty.length === 0 }
}

// ── Spending ────────────────────────────────────────────────────────────────
export function canAfford(save, cost) {
  if (!cost) return true
  if ((cost.gold || 0) > save.gold) return false
  if ((cost.gems || 0) > save.gems) return false
  for (const k of ['wood', 'food', 'stone']) if ((cost[k] || 0) > (save.resources?.[k] || 0)) return false
  return true
}

export function payCost(save, cost) {
  const next = clone(save)
  next.gold -= cost.gold || 0
  next.gems -= cost.gems || 0
  for (const k of ['wood', 'food', 'stone']) next.resources[k] -= cost[k] || 0
  return next
}

export function costLabel(cost) {
  if (!cost) return 'MAX'
  const parts = []
  if (cost.gold) parts.push(`🪙${cost.gold}`)
  if (cost.gems) parts.push(`💎${cost.gems}`)
  for (const k of ['wood', 'food', 'stone']) {
    if (cost[k]) parts.push(`${TOWN_LIFE.resources[k].icon}${cost[k]}`)
  }
  return parts.join(' ')
}

export function upgradeGateCapacity(save, gateKey) {
  const cap = save.gateCapacity[gateKey]
  if (cap >= TOWN_LIFE.gateCapacityMax) return { ok: false, reason: 'Max guards', save }
  const cost = TOWN_LIFE.gateCapacityCosts[cap + 1]
  if (!canAfford(save, cost)) return { ok: false, reason: `Need ${costLabel(cost)}`, save }
  const next = payCost(save, cost)
  next.gateCapacity[gateKey] = cap + 1
  return { ok: true, save: next, cost }
}

export function upgradeTown(save, upgradeId) {
  const def = TOWN_LIFE.townUpgrades[upgradeId]
  if (!def) return { ok: false, reason: 'Unknown upgrade', save }
  const level = save.townUpgrades?.[upgradeId] || 0
  if (level >= def.max) return { ok: false, reason: 'Max level', save }
  const cost = def.costs[level]
  if (!canAfford(save, cost)) return { ok: false, reason: `Need ${costLabel(cost)}`, save }
  const next = payCost(save, cost)
  next.townUpgrades[upgradeId] = level + 1
  next.stats.upgrades = (next.stats.upgrades || 0) + 1
  return { ok: true, save: next, cost }
}

export function holdFestival(save) {
  if (!canAfford(save, TOWN_LIFE.festivalCost)) {
    return { ok: false, reason: `Need ${costLabel(TOWN_LIFE.festivalCost)}`, save }
  }
  const next = payCost(save, TOWN_LIFE.festivalCost)
  next.happiness = Math.min(100, next.happiness + TOWN_LIFE.festivalHappiness)
  return { ok: true, save: next }
}

// Raid consequence on the town itself.
export function applyRaidTownEffects(save, { victory, keepDamageFrac = 0 }) {
  const next = clone(save)
  if (victory) {
    next.happiness = Math.min(100, next.happiness + 6)
  } else {
    next.happiness = Math.max(0, next.happiness - 16)
    const fled = Math.min(next.population - 6, Math.max(1, Math.round(next.population * 0.12)))
    if (fled > 0) next.population -= fled
    next.resources.food = Math.max(0, next.resources.food - Math.round(next.resources.food * 0.3))
    next.resources.wood = Math.max(0, next.resources.wood - Math.round(next.resources.wood * 0.2))
  }
  if (keepDamageFrac > 0.4 && victory) next.happiness = Math.max(0, next.happiness - 5)
  return next
}
