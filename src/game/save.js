// Four Gates! — Versioned save/load (localStorage now, cloud-ready shape later).
// Pure ESM module (React-free, Phaser-free).

import {
  ARTIFACT_DEFS,
  BUILDING_DEFS,
  CHAPTERS,
  DAILY_CONFIG,
  DIFFICULTY_DEFS,
  HERO_DEFS,
  MAX_RANK,
  MAX_TOWN_STAGE,
  PORTAL_CONFIG,
  QUEST_DEFS,
  TOWN_LIFE,
  GATE_KEYS,
  getUnlockedGates,
  deriveTownStageFromProgress,
} from './config.js'

export const KEY = 'game2_save_v2'
export const LEGACY_KEY = 'game2_save_v1'
export const SAVE_VERSION = 9

const VALID_DAILY_TASK_IDS = new Set(DAILY_CONFIG.tasks.map((t) => t.id))
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/

const STARTER_HERO_IDS = ['militia', 'slinger', 'woodsman']
const VALID_CHAPTER_IDS = new Set(CHAPTERS.map((c) => c.id))
const VALID_QUEST_IDS = new Set(QUEST_DEFS.map((q) => q.id))

export function makeHeroUid(seq) {
  return `hero_${seq}`
}

function defaultStats() {
  return {
    summons: 0,
    merges: 0,
    fusions: 0,
    nightsSurvived: 0,
    nightsLost: 0,
    enemiesDefeated: 0,
    bossesDefeated: 0,
    rallyUses: 0,
    upgrades: 0,
    dispatches: 0,
    totalGoldEarned: 0,
    bestNight: 0,
  }
}

function defaultBuildings() {
  return {
    portal: 1,
    mill: 1,
    barracks: 1,
    forge: 1,
    keep: 1,
  }
}

function defaultSettings() {
  return {
    music: true,
    sfx: true,
    muted: false,
    reduceShake: false,
    reduceFlash: false,
  }
}

function defaultRoster() {
  return STARTER_HERO_IDS.map((id, idx) => ({
    uid: makeHeroUid(idx + 1),
    id,
    rank: 1,
    shards: 0,
    artifactId: null,
  }))
}

function defaultDaily() {
  return {
    lastSeenDate: null,
    lastClaimDate: null,
    missedDays: 0,
    taskDate: null,
    tasks: {
      win_night: 0,
      deploy_heroes: 0,
      town_action: 0,
    },
    deployedHeroIdsToday: [],
    claimedTasks: [],
    skipScout: false,
  }
}

export const defaultSave = () => ({
  version: SAVE_VERSION,
  gold: 110,
  gems: 15,
  chapter: 1,
  night: 1,
  townStage: 1,
  unlockedChapters: [1],
  chapterNights: { 1: 1, 2: 1, 3: 1 },
  bestNightByChapter: { 1: 0, 2: 0, 3: 0 },
  roster: defaultRoster(),
  nextHeroUid: STARTER_HERO_IDS.length + 1,
  artifacts: ['sunblade'],
  buildings: defaultBuildings(),
  settings: defaultSettings(),
  pity: 0,
  newHeroPity: 0,
  hasFirstSummon: false,
  claimedQuests: [],
  stats: defaultStats(),
  daily: defaultDaily(),
  difficulty: 'standard',
  nightDefeats: {},
  cozyOfferShownFor: {},
  cozyNightOverride: null,
  tutorialSeen: false,
  resources: { ...TOWN_LIFE.startResources },
  population: TOWN_LIFE.startPopulation,
  happiness: TOWN_LIFE.happinessStart,
  assignments: { N: [], E: [], S: [], W: ['hero_1', 'hero_2'] },
  gateCapacity: { N: TOWN_LIFE.gateCapacityStart, E: TOWN_LIFE.gateCapacityStart, S: TOWN_LIFE.gateCapacityStart, W: TOWN_LIFE.gateCapacityStart },
  townUpgrades: { market: 0, park: 0, walls: 0 },
  townExpansion: 0,
  workerPriority: 'balanced',
  workerRoles: { ...TOWN_LIFE.startWorkerRoles },
})

function safeInt(value, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, Math.floor(n)))
}

function normalizeUidSeq(roster, explicitNext) {
  let maxSeq = 0
  for (const h of roster) {
    const m = /^hero_(\d+)$/.exec(String(h.uid || ''))
    if (m) maxSeq = Math.max(maxSeq, Number(m[1]))
  }
  return Math.max(maxSeq + 1, safeInt(explicitNext, maxSeq + 1, 1))
}

function sanitizeRoster(rawRoster) {
  if (!Array.isArray(rawRoster) || rawRoster.length === 0) return defaultRoster()
  const usedUids = new Set()
  const clean = []
  let fallbackCounter = 1
  for (const item of rawRoster) {
    if (!item || typeof item !== 'object') continue
    const id = String(item.id || '')
    if (!HERO_DEFS[id]) continue
    let uid = typeof item.uid === 'string' && item.uid.trim() ? item.uid.trim() : makeHeroUid(fallbackCounter++)
    while (usedUids.has(uid)) uid = makeHeroUid(fallbackCounter++)
    usedUids.add(uid)
    const artifactId = item.artifactId && ARTIFACT_DEFS[item.artifactId] ? item.artifactId : null
    clean.push({
      uid,
      id,
      rank: safeInt(item.rank, 1, 1, MAX_RANK),
      shards: safeInt(item.shards, 0, 0, 99),
      artifactId,
    })
  }
  // Unique heroes: one of each type. Duplicate copies collapse into shards
  // (2 shards = rank up) so nothing the player earned is lost.
  const byId = new Map()
  for (const h of clean) {
    const prev = byId.get(h.id)
    if (!prev) { byId.set(h.id, h); continue }
    const keep = h.rank > prev.rank ? h : prev
    const drop = keep === h ? prev : h
    keep.shards = (keep.shards || 0) + (drop.shards || 0) + 1
    if (!keep.artifactId && drop.artifactId) keep.artifactId = drop.artifactId
    while (keep.shards >= TOWN_LIFE.dupShardsPerRank && keep.rank < MAX_RANK) {
      keep.shards -= TOWN_LIFE.dupShardsPerRank
      keep.rank += 1
    }
    byId.set(h.id, keep)
  }
  const unique = [...byId.values()]
  return unique.length > 0 ? unique : defaultRoster()
}

export function migrateSave(parsed) {
  const base = defaultSave()
  if (!parsed || typeof parsed !== 'object') return base

  const rawVersion = safeInt(parsed.version, 1, 0, SAVE_VERSION + 10)
  const isV1 = rawVersion < 2

  // Preserve currencies; if migrating a blank v1 shell with 0 gold & no roster, grant v2 starters.
  const hasLegacyProgress = Array.isArray(parsed.roster) && parsed.roster.length > 0
  const gold = isV1 && !hasLegacyProgress && safeInt(parsed.gold, 0) === 0
    ? base.gold
    : safeInt(parsed.gold, base.gold, 0)
  const gems = isV1 && !hasLegacyProgress && safeInt(parsed.gems, 0) === 0
    ? base.gems
    : safeInt(parsed.gems, base.gems, 0)

  const roster = sanitizeRoster(parsed.roster)

  // Artifacts: keep valid owned artifacts, ensure equipped ones are in owned list
  const artifactSet = new Set()
  if (Array.isArray(parsed.artifacts)) {
    for (const a of parsed.artifacts) {
      if (ARTIFACT_DEFS[a]) artifactSet.add(a)
    }
  }
  for (const h of roster) {
    if (h.artifactId && ARTIFACT_DEFS[h.artifactId]) artifactSet.add(h.artifactId)
  }
  if (artifactSet.size === 0) artifactSet.add('sunblade')

  // Enforce 1 owner per physical artifact copy
  const equippedSeen = new Set()
  for (const h of roster) {
    if (!h.artifactId) continue
    if (equippedSeen.has(h.artifactId)) {
      h.artifactId = null
    } else {
      equippedSeen.add(h.artifactId)
    }
  }

  // Unlocked chapters
  const unlockedSet = new Set([1])
  if (Array.isArray(parsed.unlockedChapters)) {
    for (const cid of parsed.unlockedChapters) {
      const n = safeInt(cid, 0)
      if (VALID_CHAPTER_IDS.has(n)) unlockedSet.add(n)
    }
  }
  const unlockedChapters = [...unlockedSet].sort((a, b) => a - b)

  const rawChapter = safeInt(parsed.chapter, 1, 1)
  const chapter = unlockedSet.has(rawChapter) ? rawChapter : 1

  const legacyNight = safeInt(parsed.progress?.night ?? parsed.night, 1, 1)
  const chapterNights = { 1: 1, 2: 1, 3: 1 }
  if (parsed.chapterNights && typeof parsed.chapterNights === 'object') {
    for (const cid of VALID_CHAPTER_IDS) {
      chapterNights[cid] = safeInt(parsed.chapterNights[cid], 1, 1)
    }
  } else {
    chapterNights[chapter] = legacyNight
  }
  const night = safeInt(parsed.night ?? chapterNights[chapter], 1, 1)
  chapterNights[chapter] = Math.max(chapterNights[chapter], night)

  const bestNightByChapter = { 1: 0, 2: 0, 3: 0 }
  if (parsed.bestNightByChapter && typeof parsed.bestNightByChapter === 'object') {
    for (const cid of VALID_CHAPTER_IDS) {
      bestNightByChapter[cid] = safeInt(parsed.bestNightByChapter[cid], 0, 0)
    }
  }

  // Buildings
  const buildings = defaultBuildings()
  const rawBuildings = parsed.buildings && typeof parsed.buildings === 'object' ? parsed.buildings : {}
  for (const [bId, def] of Object.entries(BUILDING_DEFS)) {
    buildings[bId] = safeInt(rawBuildings[bId], 1, 1, def.maxLevel)
  }

  // Settings
  const rawSettings = parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}
  const settings = {
    music: rawSettings.music !== false,
    sfx: rawSettings.sfx !== false,
    muted: rawSettings.muted === true,
    reduceShake: rawSettings.reduceShake === true,
    reduceFlash: rawSettings.reduceFlash === true,
  }

  // Stats
  const rawStats = parsed.stats && typeof parsed.stats === 'object' ? parsed.stats : {}
  const stats = defaultStats()
  for (const k of Object.keys(stats)) {
    stats[k] = safeInt(rawStats[k], 0, 0)
  }
  // Support legacy v1 stat aliases gracefully if present
  if (isV1 && rawStats.kills && !stats.enemiesDefeated) {
    stats.enemiesDefeated = safeInt(rawStats.kills, 0, 0)
  }
  if (isV1 && rawStats.nights && !stats.nightsSurvived) {
    stats.nightsSurvived = safeInt(rawStats.nights, 0, 0)
  }

  // Claimed quests
  const claimedSet = new Set()
  if (Array.isArray(parsed.claimedQuests)) {
    for (const qid of parsed.claimedQuests) {
      if (VALID_QUEST_IDS.has(qid)) claimedSet.add(qid)
    }
  }

  // Town Stage (v3): keep a valid saved stage; older saves derive the
  // minimum stage from progress so no already-played gate is ever lost.
  const bestNightEver = Math.max(
    stats.bestNight || 0,
    ...Object.values(bestNightByChapter),
    Math.max(0, night - 1),
  )
  const derivedStage = deriveTownStageFromProgress(bestNightEver)
  const savedStage = safeInt(parsed.townStage, 0, 0, MAX_TOWN_STAGE)
  const townStage = Math.max(1, savedStage, rawVersion < 3 ? derivedStage : 1)

  // Daily return loop (v5): sanitize dates, tasks, and catch-up counters
  const rawDaily = parsed.daily && typeof parsed.daily === 'object' ? parsed.daily : {}
  const sanitizeDateKey = (v) => (typeof v === 'string' && DATE_KEY_RE.test(v) ? v : null)
  const daily = defaultDaily()
  daily.lastSeenDate = sanitizeDateKey(rawDaily.lastSeenDate)
  daily.lastClaimDate = sanitizeDateKey(rawDaily.lastClaimDate)
  daily.missedDays = safeInt(rawDaily.missedDays, 0, 0, DAILY_CONFIG.maxCatchUpDays)
  daily.taskDate = sanitizeDateKey(rawDaily.taskDate)
  const rawTasks = rawDaily.tasks && typeof rawDaily.tasks === 'object' ? rawDaily.tasks : {}
  for (const def of DAILY_CONFIG.tasks) {
    daily.tasks[def.id] = safeInt(rawTasks[def.id], 0, 0, def.target)
  }
  if (Array.isArray(rawDaily.deployedHeroIdsToday)) {
    const heroSet = new Set()
    for (const hid of rawDaily.deployedHeroIdsToday) {
      if (typeof hid === 'string' && HERO_DEFS[hid]) heroSet.add(hid)
    }
    daily.deployedHeroIdsToday = [...heroSet]
  }
  if (Array.isArray(rawDaily.claimedTasks)) {
    const claimedTaskSet = new Set()
    for (const tid of rawDaily.claimedTasks) {
      if (VALID_DAILY_TASK_IDS.has(tid)) claimedTaskSet.add(tid)
    }
    daily.claimedTasks = [...claimedTaskSet]
  }
  daily.skipScout = rawDaily.skipScout === true

  // Difficulty (v6): explicit player choice ('cozy' | 'standard' | 'brave'), per-night defeat count & rescue tracking
  const difficulty = typeof parsed.difficulty === 'string' && DIFFICULTY_DEFS[parsed.difficulty]
    ? parsed.difficulty
    : 'standard'
  const NIGHT_KEY_RE = /^\d+:\d+$/
  const nightDefeats = {}
  if (parsed.nightDefeats && typeof parsed.nightDefeats === 'object') {
    for (const [k, v] of Object.entries(parsed.nightDefeats)) {
      if (NIGHT_KEY_RE.test(k)) {
        const count = safeInt(v, 0, 0, 999)
        if (count > 0) nightDefeats[k] = count
      }
    }
  }
  const cozyOfferShownFor = {}
  if (parsed.cozyOfferShownFor && typeof parsed.cozyOfferShownFor === 'object') {
    for (const [k, v] of Object.entries(parsed.cozyOfferShownFor)) {
      if (NIGHT_KEY_RE.test(k) && v === true) cozyOfferShownFor[k] = true
    }
  }
  const cozyNightOverride = typeof parsed.cozyNightOverride === 'string' && NIGHT_KEY_RE.test(parsed.cozyNightOverride)
    ? parsed.cozyNightOverride
    : null

  return {
    version: SAVE_VERSION,
    gold,
    gems,
    chapter,
    night,
    townStage,
    unlockedChapters,
    chapterNights,
    bestNightByChapter,
    roster,
    nextHeroUid: normalizeUidSeq(roster, parsed.nextHeroUid),
    artifacts: [...artifactSet],
    buildings,
    settings,
    pity: safeInt(parsed.pity, 0, 0, 99),
    newHeroPity: safeInt(parsed.newHeroPity, 0, 0, Math.max(0, PORTAL_CONFIG.newHeroPity - 1)),
    hasFirstSummon: parsed.hasFirstSummon === true || (rawVersion < 4 && stats.summons > 0),
    claimedQuests: [...claimedSet],
    stats,
    daily,
    difficulty,
    nightDefeats,
    cozyOfferShownFor,
    cozyNightOverride,
    tutorialSeen: parsed.tutorialSeen === true,
    ...migrateTownLife(parsed, roster, townStage),
  }
}

function migrateWorkerRoles(parsed) {
  const pop = safeInt(parsed.population, TOWN_LIFE.startPopulation, 0, 999)
  const raw = parsed.workerRoles && typeof parsed.workerRoles === 'object' ? parsed.workerRoles : null
  if (raw) {
    const roles = { wood: 0, food: 0, stone: 0 }
    let total = 0
    for (const k of ['wood', 'food', 'stone']) { roles[k] = safeInt(raw[k], 0, 0, pop); total += roles[k] }
    for (const k of ['stone', 'wood', 'food']) while (total > pop && roles[k] > 0) { roles[k] -= 1; total -= 1 }
    return roles
  }
  const gatherers = Math.max(0, Math.min(pop, Math.round(pop * 0.7)))
  const weights = { wood: 2, food: 3, stone: 2 }
  if (['wood', 'food', 'stone'].includes(parsed.workerPriority)) weights[parsed.workerPriority] += 4
  const totalW = weights.wood + weights.food + weights.stone
  const roles = { wood: 0, food: 0, stone: 0 }
  let assigned = 0
  for (const k of ['wood', 'food', 'stone']) { roles[k] = Math.floor((gatherers * weights[k]) / totalW); assigned += roles[k] }
  for (const k of ['food', 'wood', 'stone']) { if (assigned >= gatherers) break; roles[k] += 1; assigned += 1 }
  return roles
}

function migrateTownLife(parsed, roster, townStage) {
  const rawRes = parsed.resources && typeof parsed.resources === 'object' ? parsed.resources : {}
  const resources = {
    wood: safeInt(rawRes.wood, TOWN_LIFE.startResources.wood, 0),
    food: safeInt(rawRes.food, TOWN_LIFE.startResources.food, 0),
    stone: safeInt(rawRes.stone, TOWN_LIFE.startResources.stone, 0),
  }
  const rawUp = parsed.townUpgrades && typeof parsed.townUpgrades === 'object' ? parsed.townUpgrades : {}
  const townUpgrades = {}
  for (const [id, def] of Object.entries(TOWN_LIFE.townUpgrades)) {
    townUpgrades[id] = safeInt(rawUp[id], 0, 0, def.max)
  }
  const rawCap = parsed.gateCapacity && typeof parsed.gateCapacity === 'object' ? parsed.gateCapacity : {}
  const gateCapacity = {}
  for (const g of GATE_KEYS) {
    gateCapacity[g] = safeInt(rawCap[g], TOWN_LIFE.gateCapacityStart, 1, TOWN_LIFE.gateCapacityMax)
  }
  // Assignments: valid uids, one gate per hero, respect capacity + unlocked gates.
  const validUids = new Set(roster.map((h) => h.uid))
  const unlocked = new Set(getUnlockedGates(townStage))
  const assignments = { N: [], E: [], S: [], W: [] }
  const placed = new Set()
  const rawAssign = parsed.assignments && typeof parsed.assignments === 'object' ? parsed.assignments : {}
  for (const g of GATE_KEYS) {
    if (!unlocked.has(g) || !Array.isArray(rawAssign[g])) continue
    for (const uid of rawAssign[g]) {
      if (validUids.has(uid) && !placed.has(uid) && assignments[g].length < gateCapacity[g]) {
        assignments[g].push(uid)
        placed.add(uid)
      }
    }
  }
  // First migration / empty defense: auto-place starters on unlocked gates.
  if (placed.size === 0) {
    const gates = [...unlocked]
    roster.forEach((h, i) => {
      for (let k = 0; k < gates.length; k++) {
        const g = gates[(i + k) % gates.length]
        if (assignments[g].length < gateCapacity[g]) { assignments[g].push(h.uid); break }
      }
    })
  }
  return {
    // v8: Houses upgrade became Expand Town levels (same count, cap +12 each)
    townExpansion: safeInt(parsed.townExpansion ?? rawUp.houses, 0, 0, TOWN_LIFE.expansionMax),
    resources,
    population: safeInt(parsed.population, TOWN_LIFE.startPopulation, 0, 999),
    happiness: safeInt(parsed.happiness, TOWN_LIFE.happinessStart, 0, 100),
    assignments,
    gateCapacity,
    workerPriority: ['wood','food','stone','balanced'].includes(parsed.workerPriority) ? parsed.workerPriority : 'balanced',
    // v9: specialized gatherers. Existing towns keep their population;
    // roles are derived from the old priority when not saved yet.
    workerRoles: migrateWorkerRoles(parsed),
    townUpgrades,
  }
}

export function loadSave() {
  try {
    if (typeof localStorage === 'undefined') return defaultSave()
    let raw = localStorage.getItem(KEY)
    let migratedFromLegacy = false
    if (!raw) {
      raw = localStorage.getItem(LEGACY_KEY)
      migratedFromLegacy = Boolean(raw)
    }
    if (!raw) return defaultSave()
    const parsed = JSON.parse(raw)
    const migrated = migrateSave(parsed)
    if (migratedFromLegacy || parsed?.version !== SAVE_VERSION) {
      persistSave(migrated)
    }
    return migrated
  } catch {
    return defaultSave()
  }
}

export function persistSave(save) {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(KEY, JSON.stringify(save))
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function resetSave() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(KEY)
      localStorage.removeItem(LEGACY_KEY)
    }
  } catch {
    // Ignore storage errors
  }
  return defaultSave()
}
