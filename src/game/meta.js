// Four Gates! — Pure meta progression logic (portal summons, merges, fusions,
// buildings, artifacts, chapters, quests, wave forecast).
// Pure ESM module (React-free, Phaser-free). Every mutating action returns a new save copy.

import {
  ARTIFACT_DEFS,
  BALANCE,
  BUILDING_DEFS,
  CHAPTERS,
  DAILY_CONFIG,
  DAWN_STAR_THRESHOLDS,
  DIFFICULTY_DEFS,
  ENEMY_DEFS,
  FUSION_RECIPES,
  GATE_KEYS,
  HERO_DEFS,
  HERO_IDS,
  MAX_RANK,
  PORTAL_CONFIG,
  QUEST_DEFS,
  RANK_MERGE_COSTS,
  RANK_SCALING,
  MAX_TOWN_STAGE,
  SCOUT_TIPS,
  STUCK_RESCUE_DEFEATS,
  TOWN_STAGES,
  TOWN_LIFE,
  generateWaveSpec,
  getChapter,
  getDifficultyDef,
  getEnemyTraits,
  getHeroJob,
  getNightWeather,
  getTownStageDef,
  getUnlockedGates,
} from './config.js'
import { makeHeroUid } from './save.js'

function cloneDaily(raw) {
  const d = raw && typeof raw === 'object' ? raw : {}
  return {
    lastSeenDate: d.lastSeenDate || null,
    lastClaimDate: d.lastClaimDate || null,
    missedDays: Math.max(0, Number(d.missedDays) || 0),
    taskDate: d.taskDate || null,
    tasks: {
      win_night: Math.max(0, Number(d.tasks?.win_night) || 0),
      deploy_heroes: Math.max(0, Number(d.tasks?.deploy_heroes) || 0),
      town_action: Math.max(0, Number(d.tasks?.town_action) || 0),
    },
    deployedHeroIdsToday: Array.isArray(d.deployedHeroIdsToday) ? [...d.deployedHeroIdsToday] : [],
    claimedTasks: Array.isArray(d.claimedTasks) ? [...d.claimedTasks] : [],
    skipScout: d.skipScout === true,
  }
}

function cloneSave(save) {
  return {
    ...save,
    unlockedChapters: [...(save.unlockedChapters || [1])],
    chapterNights: { ...(save.chapterNights || { 1: 1, 2: 1, 3: 1 }) },
    bestNightByChapter: { ...(save.bestNightByChapter || { 1: 0, 2: 0, 3: 0 }) },
    roster: (save.roster || []).map((h) => ({ ...h })),
    artifacts: [...(save.artifacts || [])],
    buildings: { ...(save.buildings || { portal: 1, mill: 1, barracks: 1, forge: 1, keep: 1 }) },
    settings: { ...(save.settings || {}) },
    claimedQuests: [...(save.claimedQuests || [])],
    stats: { ...(save.stats || {}) },
    daily: cloneDaily(save.daily),
    difficulty: typeof save.difficulty === 'string' && DIFFICULTY_DEFS[save.difficulty] ? save.difficulty : 'standard',
    nightDefeats: { ...(save.nightDefeats || {}) },
    cozyOfferShownFor: { ...(save.cozyOfferShownFor || {}) },
    cozyNightOverride: save.cozyNightOverride || null,
  }
}

export function getTownCaps(save) {
  const b = save?.buildings || {}
  const keepLv = Math.max(1, b.keep || 1)
  const portalLv = Math.max(1, b.portal || 1)
  const millLv = Math.max(1, b.mill || 1)
  const barracksLv = Math.max(1, b.barracks || 1)
  const forgeLv = Math.max(1, b.forge || 1)

  return {
    maxKeepHp: BALANCE.baseKeepHp + (keepLv - 1) * BUILDING_DEFS.keep.keepHpPerLevel,
    maxGateHp: BALANCE.baseGateHp + (keepLv - 1) * BUILDING_DEFS.keep.gateHpPerLevel,
    portalOddsBoost: (portalLv - 1) * BUILDING_DEFS.portal.oddsBoostPerLevel,
    dawnGoldMult: 1 + (millLv - 1) * BUILDING_DEFS.mill.goldMultPerLevel,
    supplyRegen: BALANCE.baseSupplyRegen + (millLv - 1) * BUILDING_DEFS.mill.supplyRegenPerLevel,
    maxSupply: BALANCE.baseSupplyMax + (barracksLv - 1) * BUILDING_DEFS.barracks.maxSupplyPerLevel,
    recoveryCutSec: (barracksLv - 1) * BUILDING_DEFS.barracks.recoveryCutPerLevel,
    forgeDmgMult: 1 + (forgeLv - 1) * BUILDING_DEFS.forge.dmgMultPerLevel,
    forgeHpMult: 1 + (forgeLv - 1) * BUILDING_DEFS.forge.hpMultPerLevel,
  }
}

export function getPortalOdds(save) {
  const portalLv = Math.max(1, save?.buildings?.portal || 1)
  const chapter = getChapter(save?.chapter || 1)
  const boost = (portalLv - 1) * BUILDING_DEFS.portal.oddsBoostPerLevel + (chapter.oddsBoost || 0)

  const base = PORTAL_CONFIG.odds
  const actualBoost = Math.max(0, Math.min(boost, base.common - PORTAL_CONFIG.minCommonOdds))

  const common = base.common - actualBoost
  const rare = base.rare + actualBoost * 0.55
  const mythic = base.mythic + actualBoost * 0.32
  const legendary = base.legendary + actualBoost * 0.13
  const sum = common + rare + mythic + legendary

  return {
    common: common / sum,
    rare: rare / sum,
    mythic: mythic / sum,
    legendary: legendary / sum,
  }
}

function heroesByRarity(rarity) {
  return HERO_IDS.filter((id) => HERO_DEFS[id].rarity === rarity)
}

function pickRarity(odds, rng, pityHit) {
  if (pityHit) {
    const highTotal = odds.mythic + odds.legendary
    const r = rng() * highTotal
    return r < odds.legendary ? 'legendary' : 'mythic'
  }
  const r = rng()
  if (r < odds.legendary) return 'legendary'
  if (r < odds.legendary + odds.mythic) return 'mythic'
  if (r < odds.legendary + odds.mythic + odds.rare) return 'rare'
  return 'common'
}

export function getPortalFairness(save) {
  const odds = getPortalOdds(save)
  const ownedIds = new Set((save?.roster || []).map((h) => h.id))
  const unownedIds = HERO_IDS.filter((id) => !ownedIds.has(id))
  const mythicPityMax = PORTAL_CONFIG.mythicPity
  const mythicPity = Math.min(mythicPityMax, save?.pity || 0)
  const newHeroPityMax = PORTAL_CONFIG.newHeroPity
  const newHeroPity = Math.min(newHeroPityMax, save?.newHeroPity || 0)
  const firstNewReady = Boolean(PORTAL_CONFIG.firstSummonGuaranteedNew && !save?.hasFirstSummon && unownedIds.length > 0)
  const remainingToNew = unownedIds.length === 0
    ? 0
    : firstNewReady
      ? 1
      : Math.max(1, newHeroPityMax - newHeroPity)
  const perPullGems = PORTAL_CONFIG.roll5Gems / 5
  const worstCaseGems = Math.ceil(remainingToNew * perPullGems)
  const worstCaseGold = remainingToNew * PORTAL_CONFIG.roll1Gold
  return {
    odds,
    ownedCount: ownedIds.size,
    totalHeroes: HERO_IDS.length,
    unownedCount: unownedIds.length,
    mythicPity,
    mythicPityMax,
    newHeroPity,
    newHeroPityMax,
    firstNewReady,
    remainingToNew,
    worstCaseGems,
    worstCaseGold,
    maxRankDupGold: PORTAL_CONFIG.maxRankDupGold,
  }
}

export function rollPortal(save, count = 1, rng = Math.random, currency = 'auto') {
  const n = Math.max(1, Math.floor(Number(count) || 1))
  let payCurrency = 'gold'
  let cost = PORTAL_CONFIG.roll1Gold * n

  if (n === 5) {
    if (currency === 'gems') {
      payCurrency = 'gems'
      cost = PORTAL_CONFIG.roll5Gems
    } else if (currency === 'gold') {
      payCurrency = 'gold'
      cost = PORTAL_CONFIG.roll5Gold
    } else if ((save.gems || 0) >= PORTAL_CONFIG.roll5Gems) {
      payCurrency = 'gems'
      cost = PORTAL_CONFIG.roll5Gems
    } else {
      payCurrency = 'gold'
      cost = PORTAL_CONFIG.roll5Gold
    }
  } else if (currency === 'gems') {
    payCurrency = 'gems'
    cost = Math.ceil((PORTAL_CONFIG.roll5Gems / 5) * n)
  }

  if ((save[payCurrency] || 0) < cost) {
    return { ok: false, reason: `Not enough ${payCurrency}`, cost: { currency: payCurrency, amount: cost }, save }
  }

  const next = cloneSave(save)
  next[payCurrency] -= cost

  const odds = getPortalOdds(next)
  const ownedIds = new Set(next.roster.map((h) => h.id))
  const pulled = []
  let pity = next.pity || 0
  let newHeroPity = next.newHeroPity || 0
  let hasFirstSummon = Boolean(next.hasFirstSummon)

  for (let i = 0; i < n; i++) {
    const nextPityCount = pity + 1
    const pityHit = nextPityCount >= PORTAL_CONFIG.mythicPity
    const unownedPool = HERO_IDS.filter((id) => !ownedIds.has(id))
    const isFirstNew = Boolean(PORTAL_CONFIG.firstSummonGuaranteedNew && !hasFirstSummon && unownedPool.length > 0)
    const nextNewPity = newHeroPity + 1
    const newPityHit = unownedPool.length > 0 && (isFirstNew || nextNewPity >= PORTAL_CONFIG.newHeroPity)

    let rarity = pickRarity(odds, rng, pityHit)
    let heroId = null
    let wasNewPity = false

    if (newPityHit) {
      wasNewPity = !isFirstNew
      const highUnowned = unownedPool.filter((id) => {
        const rr = HERO_DEFS[id].rarity
        return rr === 'mythic' || rr === 'legendary'
      })
      const sameRarityUnowned = unownedPool.filter((id) => HERO_DEFS[id].rarity === rarity)
      const pickPool = pityHit && highUnowned.length > 0
        ? highUnowned
        : sameRarityUnowned.length > 0
          ? sameRarityUnowned
          : unownedPool
      const idx = Math.min(pickPool.length - 1, Math.floor(rng() * pickPool.length))
      heroId = pickPool[idx]
      rarity = HERO_DEFS[heroId].rarity
    } else {
      const pool = heroesByRarity(rarity)
      const idx = Math.min(pool.length - 1, Math.floor(rng() * pool.length))
      heroId = pool[idx]
    }

    hasFirstSummon = true
    const isNew = !ownedIds.has(heroId)
    let dupRefundGold = 0
    let hero

    if (!isNew) {
      // Unique heroes: a duplicate is upgrade progress, never a second copy.
      const existing = next.roster.find((h) => h.id === heroId)
      if (existing.rank >= MAX_RANK && PORTAL_CONFIG.maxRankDupGold > 0) {
        dupRefundGold = PORTAL_CONFIG.maxRankDupGold
        next.gold += dupRefundGold
      } else {
        existing.shards = (existing.shards || 0) + 1
        while (existing.shards >= TOWN_LIFE.dupShardsPerRank && existing.rank < MAX_RANK) {
          existing.shards -= TOWN_LIFE.dupShardsPerRank
          existing.rank += 1
        }
      }
      hero = { ...existing }
    } else {
      hero = {
        uid: makeHeroUid(next.nextHeroUid++),
        id: heroId,
        rank: 1,
        shards: 0,
        artifactId: null,
      }
      next.roster.push(hero)
      ownedIds.add(heroId)
    }

    if (rarity === 'mythic' || rarity === 'legendary') {
      pity = 0
    } else {
      pity = nextPityCount
    }
    if (isNew) {
      newHeroPity = 0
    } else if (HERO_IDS.some((id) => !ownedIds.has(id))) {
      newHeroPity = Math.min(PORTAL_CONFIG.newHeroPity - 1, nextNewPity)
    } else {
      newHeroPity = 0
    }

    pulled.push({
      hero: { ...hero },
      rarity,
      isNew,
      wasPity: pityHit,
      wasNewPity,
      wasFirstNew: isFirstNew,
      dupRefundGold,
    })
  }

  next.pity = pity
  next.newHeroPity = newHeroPity
  next.hasFirstSummon = hasFirstSummon
  next.stats.summons = (next.stats.summons || 0) + n

  return {
    ok: true,
    save: next,
    pulled,
    cost: { currency: payCurrency, amount: cost },
    pity,
    newHeroPity,
  }
}

export function getHeroStats(save, heroOrId) {
  const hero = typeof heroOrId === 'string' ? { id: heroOrId, rank: 1, artifactId: null } : heroOrId
  const def = HERO_DEFS[hero?.id]
  if (!def) return null

  const rank = Math.max(1, Math.min(MAX_RANK, hero.rank || 1))
  const caps = getTownCaps(save)
  const artifact = hero.artifactId ? ARTIFACT_DEFS[hero.artifactId] || null : null

  const rankHpMult = 1 + (rank - 1) * RANK_SCALING.hpPerRank
  const rankDmgMult = 1 + (rank - 1) * RANK_SCALING.dmgPerRank

  const hp = Math.round(def.hp * rankHpMult * caps.forgeHpMult * (1 + (artifact?.hpMult || 0)))
  const dmg = Math.round(def.dmg * rankDmgMult * caps.forgeDmgMult * (1 + (artifact?.dmgMult || 0)))
  const rate = Number((def.rate * (1 + (artifact?.attackSpeedMult || 0))).toFixed(3))
  const spd = Math.round(def.spd * (1 + (artifact?.moveSpeedMult || 0)))
  const heal = def.heal ? Math.round(def.heal * rankHpMult * (1 + (artifact?.hpMult || 0) * 0.5)) : 0
  const selfHeal = def.selfHeal ? Math.round(def.selfHeal * rankHpMult) : 0
  const burnDps = def.burnDps ? Math.round(def.burnDps * rankDmgMult * caps.forgeDmgMult) : 0

  const baseRec = Math.max(BALANCE.minWoundedCooldown, BALANCE.woundedCooldown - caps.recoveryCutSec)
  const woundedCooldown = Number(
    Math.max(BALANCE.minWoundedCooldown, baseRec * (1 - (artifact?.recoveryCutMult || 0))).toFixed(2),
  )

  return {
    ...def,
    uid: hero.uid || null,
    rank,
    artifactId: artifact?.id || null,
    hp,
    maxHp: hp,
    dmg,
    rate,
    dps: Number((dmg * rate * (1 + (def.critChance || 0) * ((def.critMult || 1) - 1))).toFixed(1)),
    spd,
    heal,
    selfHeal,
    burnDps,
    slimeDmgMult: 1 + (artifact?.slimeDmgMult || 0),
    woundedCooldown,
  }
}

export function findMergePairs(save) {
  const groups = new Map()
  for (const h of save?.roster || []) {
    if ((h.rank || 1) >= MAX_RANK) continue
    const key = `${h.id}#${h.rank || 1}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(h)
  }

  const pairs = []
  for (const list of groups.values()) {
    for (let i = 0; i + 1 < list.length; i += 2) {
      const a = list[i]
      const b = list[i + 1]
      const rank = a.rank || 1
      const cost = RANK_MERGE_COSTS[rank]
      pairs.push({
        id: a.id,
        rank,
        heroA: { ...a },
        heroB: { ...b },
        cost,
        canAfford: (save.gold || 0) >= cost,
      })
    }
  }
  return pairs
}

export function mergeHeroes(save, uidA, uidB) {
  if (!uidA || !uidB || uidA === uidB) {
    return { ok: false, reason: 'Select two distinct heroes to merge', save }
  }
  const roster = save?.roster || []
  const idxA = roster.findIndex((h) => h.uid === uidA)
  const idxB = roster.findIndex((h) => h.uid === uidB)
  if (idxA === -1 || idxB === -1) {
    return { ok: false, reason: 'Hero not found in roster', save }
  }

  const a = roster[idxA]
  const b = roster[idxB]
  if (a.id !== b.id) {
    return { ok: false, reason: 'Heroes must be the same type', save }
  }
  if ((a.rank || 1) !== (b.rank || 1)) {
    return { ok: false, reason: 'Heroes must be the same rank', save }
  }
  if ((a.rank || 1) >= MAX_RANK) {
    return { ok: false, reason: 'Hero is already max rank', save }
  }

  const cost = RANK_MERGE_COSTS[a.rank || 1]
  if ((save.gold || 0) < cost) {
    return { ok: false, reason: 'Not enough gold', cost, save }
  }

  const next = cloneSave(save)
  next.gold -= cost
  const upgraded = next.roster.find((h) => h.uid === uidA)
  const consumed = next.roster.find((h) => h.uid === uidB)
  upgraded.rank = (upgraded.rank || 1) + 1
  if (!upgraded.artifactId && consumed.artifactId) {
    upgraded.artifactId = consumed.artifactId
  }
  next.roster = next.roster.filter((h) => h.uid !== uidB)
  next.stats.merges = (next.stats.merges || 0) + 1

  return {
    ok: true,
    save: next,
    hero: { ...upgraded },
    removedUid: uidB,
    cost,
    returnedArtifactId: upgraded.artifactId !== consumed.artifactId ? consumed.artifactId : null,
  }
}

export function canCraftRecipe(save, recipeId) {
  const recipe = FUSION_RECIPES.find((r) => r.id === recipeId)
  if (!recipe) {
    return { ok: false, reason: 'Recipe not found', recipe: null, cost: 0, missingIngredients: [], hasIngredients: false, hasGold: false, matchedUids: [] }
  }

  // Prefer lowest-rank heroes when matching recipe ingredients
  const sorted = [...(save?.roster || [])].sort((a, b) => (a.rank || 1) - (b.rank || 1))
  const used = new Set()
  const matchedUids = []
  const missingIngredients = []

  for (const ingId of recipe.ingredients) {
    const match = sorted.find((h) => h.id === ingId && !used.has(h.uid))
    if (match) {
      used.add(match.uid)
      matchedUids.push(match.uid)
    } else {
      missingIngredients.push(ingId)
    }
  }

  const hasIngredients = missingIngredients.length === 0
  const hasGold = (save?.gold || 0) >= recipe.cost
  const ok = hasIngredients && hasGold
  let reason = null
  if (!hasIngredients) reason = `Missing: ${missingIngredients.map((id) => HERO_DEFS[id]?.name || id).join(', ')}`
  else if (!hasGold) reason = 'Not enough gold'

  return { ok, reason, recipe, cost: recipe.cost, missingIngredients, hasIngredients, hasGold, matchedUids }
}

export function fuseRecipe(save, recipeId) {
  const check = canCraftRecipe(save, recipeId)
  if (!check.ok) {
    return { ok: false, reason: check.reason, save }
  }

  const next = cloneSave(save)
  next.gold -= check.cost

  const consumedSet = new Set(check.matchedUids)
  let inheritedArtifact = null
  for (const h of next.roster) {
    if (consumedSet.has(h.uid) && h.artifactId && !inheritedArtifact) {
      inheritedArtifact = h.artifactId
    }
  }
  next.roster = next.roster.filter((h) => !consumedSet.has(h.uid))

  const forged = {
    uid: makeHeroUid(next.nextHeroUid++),
    id: check.recipe.result,
    rank: 1,
    artifactId: inheritedArtifact,
  }
  next.roster.push(forged)
  next.stats.fusions = (next.stats.fusions || 0) + 1

  return {
    ok: true,
    save: next,
    hero: { ...forged },
    consumedUids: check.matchedUids,
    recipe: check.recipe,
    cost: check.cost,
  }
}

export function getBuildingLevelCap(save, bldgId) {
  const def = BUILDING_DEFS[bldgId]
  if (!def) return 0
  const stageCap = getTownStageDef(save?.townStage || 1).buildingCap
  return Math.min(def.maxLevel, stageCap)
}

export function getBuildingUpgradeCost(save, bldgId) {
  const def = BUILDING_DEFS[bldgId]
  if (!def) return null
  const level = Math.max(1, save?.buildings?.[bldgId] || 1)
  if (level >= getBuildingLevelCap(save, bldgId)) return null
  return Math.round(def.baseCost * Math.pow(def.costGrowth, level - 1))
}

export function upgradeBuilding(save, bldgId) {
  const def = BUILDING_DEFS[bldgId]
  if (!def) return { ok: false, reason: 'Building not found', save }

  const level = Math.max(1, save?.buildings?.[bldgId] || 1)
  if (level >= def.maxLevel) {
    return { ok: false, reason: 'Already at max level', save }
  }
  if (level >= getBuildingLevelCap(save, bldgId)) {
    const nextStage = TOWN_STAGES.find((t) => t.buildingCap > level)
    return {
      ok: false,
      reason: nextStage
        ? `Upgrade town to Stage ${nextStage.stage} (${nextStage.name}) for Lv ${level + 1} buildings`
        : 'Building capped by town stage',
      save,
    }
  }

  const cost = getBuildingUpgradeCost(save, bldgId)
  if ((save.gold || 0) < cost) {
    return { ok: false, reason: 'Not enough gold', cost, save }
  }

  const next = cloneSave(save)
  next.gold -= cost
  next.buildings[bldgId] = level + 1
  next.stats.upgrades = (next.stats.upgrades || 0) + 1

  return {
    ok: true,
    save: next,
    buildingId: bldgId,
    level: level + 1,
    cost,
  }
}

export function equipArtifact(save, artifactId, heroUid) {
  const heroExists = (save?.roster || []).some((h) => h.uid === heroUid)
  if (!heroExists) {
    return { ok: false, reason: 'Hero not found', save }
  }

  const next = cloneSave(save)
  const target = next.roster.find((h) => h.uid === heroUid)

  if (artifactId === null) {
    target.artifactId = null
    return { ok: true, save: next, artifactId: null, heroUid }
  }

  if (!ARTIFACT_DEFS[artifactId] || !next.artifacts.includes(artifactId)) {
    return { ok: false, reason: 'Artifact not owned', save }
  }

  for (const h of next.roster) {
    if (h.artifactId === artifactId) h.artifactId = null
  }
  target.artifactId = artifactId

  return { ok: true, save: next, artifactId, heroUid }
}

export function canUnlockChapter(save, chapterId) {
  const chapter = CHAPTERS.find((c) => c.id === chapterId)
  if (!chapter) {
    return { ok: false, reason: 'Chapter not found', chapter: null, cost: 0, alreadyUnlocked: false, meetsNight: false, meetsChapter: false, hasGold: false }
  }
  const unlocked = save?.unlockedChapters || [1]
  const alreadyUnlocked = unlocked.includes(chapter.id)
  if (alreadyUnlocked) {
    return { ok: false, reason: 'Already unlocked', chapter, cost: 0, alreadyUnlocked: true, meetsNight: true, meetsChapter: true, hasGold: true }
  }

  const meetsChapter = chapter.requiredChapter === null || unlocked.includes(chapter.requiredChapter)
  const prevBest = chapter.requiredChapter ? (save?.bestNightByChapter?.[chapter.requiredChapter] || 0) : (save?.stats?.bestNight || 0)
  const bestOverall = Math.max(prevBest, save?.stats?.bestNight || 0, (save?.night || 1) - 1)
  const meetsNight = bestOverall >= chapter.requiredNight - 1
  const hasGold = (save?.gold || 0) >= chapter.unlockCost
  const ok = meetsChapter && meetsNight && hasGold

  let reason = null
  if (!meetsChapter) reason = `Unlock Chapter ${chapter.requiredChapter} first`
  else if (!meetsNight) reason = `Reach Night ${chapter.requiredNight} first`
  else if (!hasGold) reason = 'Not enough gold'

  return { ok, reason, chapter, cost: chapter.unlockCost, alreadyUnlocked, meetsNight, meetsChapter, hasGold }
}

export function unlockChapter(save, chapterId) {
  const check = canUnlockChapter(save, chapterId)
  if (!check.ok) {
    return { ok: false, reason: check.reason, save }
  }
  const next = cloneSave(save)
  next.gold -= check.cost
  next.chapterNights[next.chapter] = next.night
  next.unlockedChapters.push(chapterId)
  next.unlockedChapters.sort((a, b) => a - b)
  next.chapter = chapterId
  next.night = next.chapterNights[chapterId] || 1

  return { ok: true, save: next, chapter: check.chapter, cost: check.cost }
}

export function selectChapter(save, chapterId) {
  const unlocked = save?.unlockedChapters || [1]
  if (!unlocked.includes(chapterId)) {
    return { ok: false, reason: 'Chapter locked', save }
  }
  const next = cloneSave(save)
  next.chapterNights[next.chapter] = next.night
  next.chapter = chapterId
  next.night = next.chapterNights[chapterId] || 1
  return { ok: true, save: next, chapter: getChapter(chapterId) }
}

export function getQuestProgress(save) {
  const stats = save?.stats || {}
  const claimedSet = new Set(save?.claimedQuests || [])
  return QUEST_DEFS.map((q) => {
    const current = Math.max(0, stats[q.stat] || 0)
    const completed = current >= q.target
    const claimed = claimedSet.has(q.id)
    return {
      ...q,
      current,
      progress: Math.min(1, current / q.target),
      completed,
      claimed,
      claimable: completed && !claimed,
    }
  })
}

export function claimQuest(save, questId) {
  const entry = getQuestProgress(save).find((q) => q.id === questId)
  if (!entry) return { ok: false, reason: 'Quest not found', save }
  if (entry.claimed) return { ok: false, reason: 'Already claimed', save }
  if (!entry.completed) return { ok: false, reason: 'Quest not yet complete', save }

  const next = cloneSave(save)
  const reward = { gold: entry.reward.gold || 0, gems: entry.reward.gems || 0, artifactId: null }
  next.gold += reward.gold
  next.gems += reward.gems
  next.stats.totalGoldEarned = (next.stats.totalGoldEarned || 0) + reward.gold

  if (entry.reward.artifactId && ARTIFACT_DEFS[entry.reward.artifactId]) {
    if (!next.artifacts.includes(entry.reward.artifactId)) {
      next.artifacts.push(entry.reward.artifactId)
      reward.artifactId = entry.reward.artifactId
    }
  }

  next.claimedQuests.push(questId)
  return { ok: true, save: next, quest: entry, reward }
}

export function getBestNightEver(save) {
  return Math.max(
    save?.stats?.bestNight || 0,
    ...Object.values(save?.bestNightByChapter || {}),
    Math.max(0, (save?.night || 1) - 1),
  )
}

export function getTownStageInfo(save) {
  const stage = Math.max(1, Math.min(MAX_TOWN_STAGE, save?.townStage || 1))
  const current = getTownStageDef(stage)
  const next = stage < MAX_TOWN_STAGE ? getTownStageDef(stage + 1) : null
  const bestNight = getBestNightEver(save)
  return {
    stage,
    current,
    next,
    bestNight,
    canUpgrade: Boolean(next) && bestNight >= next.requireBestNight && (save?.gold || 0) >= next.cost,
    milestoneMet: !next || bestNight >= next.requireBestNight,
    canAfford: !next || (save?.gold || 0) >= next.cost,
  }
}

export function upgradeTownStage(save) {
  const info = getTownStageInfo(save)
  if (!info.next) return { ok: false, reason: 'Town is already at max stage', save }
  if (!info.milestoneMet) {
    return {
      ok: false,
      reason: `Survive Night ${info.next.requireBestNight} first to grow into a ${info.next.name}`,
      save,
    }
  }
  if (!info.canAfford) {
    return { ok: false, reason: 'Not enough gold', cost: info.next.cost, save }
  }
  const next = cloneSave(save)
  next.gold -= info.next.cost
  next.townStage = info.next.stage
  next.stats.upgrades = (next.stats.upgrades || 0) + 1
  return { ok: true, save: next, stage: info.next.stage, cost: info.next.cost, def: info.next }
}

export function getGateForecast(night, chapterId = 1, townStage = MAX_TOWN_STAGE) {
  const spec = generateWaveSpec(night, chapterId, townStage)
  const byGate = { N: {}, E: {}, S: {}, W: {} }
  let totalEnemies = 0
  let hasAsh = false
  let hasKingSlime = false

  for (const g of spec.groups) {
    totalEnemies += g.count
    if (g.enemyId === 'goblin_ash') hasAsh = true
    if (g.enemyId === 'boss_kingslime') hasKingSlime = true
    for (let i = 0; i < g.count; i++) {
      const gate = g.gates[i % g.gates.length]
      byGate[gate][g.enemyId] = (byGate[gate][g.enemyId] || 0) + 1
    }
  }

  const formattedByGate = {}
  for (const k of GATE_KEYS) {
    formattedByGate[k] = Object.entries(byGate[k]).map(([enemyId, count]) => ({
      enemyId,
      name: ENEMY_DEFS[enemyId]?.name || enemyId,
      isBoss: Boolean(ENEMY_DEFS[enemyId]?.isBoss),
      count,
    }))
  }

  let tip = SCOUT_TIPS.early
  if (hasKingSlime) tip = SCOUT_TIPS.slime
  else if (spec.hasBoss) tip = SCOUT_TIPS.boss
  else if (hasAsh) tip = SCOUT_TIPS.mid
  else if (spec.gates.length === 4) tip = SCOUT_TIPS.allGates

  return {
    townStage,
    unlockedGates: getUnlockedGates(townStage),
    night: spec.night,
    chapterId: spec.chapterId,
    title: spec.title,
    gates: spec.gates,
    hasBoss: spec.hasBoss,
    weather: getNightWeather(spec.chapterId, spec.night, spec),
    clearBonus: spec.clearBonus,
    totalEnemies,
    tip,
    byGate: formattedByGate,
  }
}

export function hasAvailableMergeOrFusion(save) {
  if (findMergePairs(save).some((p) => p.canAfford)) return true
  return FUSION_RECIPES.some((r) => canCraftRecipe(save, r.id).ok)
}

export function getClaimableQuestCount(save) {
  return getQuestProgress(save).filter((q) => q.claimable).length
}

// --- T8: Daily return loop (UTC-based, NO punishment streaks, honest catch-up bonus) ---

export function getUtcDateKey(nowMs = Date.now()) {
  const d = new Date(nowMs)
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function diffUtcDays(fromKey, toKey) {
  if (!fromKey || !toKey) return 0
  const parse = (k) => {
    const [y, m, d] = String(k).split('-').map(Number)
    return Date.UTC(y, (m || 1) - 1, d || 1)
  }
  return Math.round((parse(toKey) - parse(fromKey)) / 86400000)
}

export function getMsUntilUtcMidnight(nowMs = Date.now()) {
  const d = new Date(nowMs)
  const nextMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)
  return Math.max(0, nextMidnight - nowMs)
}

export function formatDurationCompact(ms) {
  const totalMin = Math.max(0, Math.floor(ms / 60000))
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`
}

export function syncDailyClock(save, nowMs = Date.now()) {
  const today = getUtcDateKey(nowMs)
  const prev = cloneDaily(save?.daily)
  let changed = false

  // Clock rollback guard: if device date moved BEFORE our saved reference dates,
  // do NOT reset tasks, do NOT clear lastClaimDate, do NOT grant catch-up.
  const refDate = prev.lastClaimDate || prev.lastSeenDate || prev.taskDate
  const deltaFromRef = refDate ? diffUtcDays(refDate, today) : 0
  if (refDate && deltaFromRef < 0) {
    return { save, daily: prev, today, rolledBack: true, changed: false }
  }

  // Advance daily task sheet only when moving strictly forward to a new day
  if (!prev.taskDate || diffUtcDays(prev.taskDate, today) > 0) {
    prev.taskDate = today
    prev.tasks = { win_night: 0, deploy_heroes: 0, town_action: 0 }
    prev.deployedHeroIdsToday = []
    prev.claimedTasks = []
    changed = true
  }

  // Honest catch-up calculation: missing 1+ full days boosts next daily gift
  // without resetting any previously earned progress or rewards.
  if (prev.lastClaimDate) {
    const gap = diffUtcDays(prev.lastClaimDate, today)
    if (gap > 1) {
      const missed = Math.min(DAILY_CONFIG.maxCatchUpDays, gap - 1)
      if (missed !== prev.missedDays) {
        prev.missedDays = missed
        changed = true
      }
    } else if (gap === 1 && prev.missedDays !== 0) {
      // Returned the very next day; keep any previously banked missedDays until claimed
    }
  } else if (prev.lastSeenDate) {
    const gap = diffUtcDays(prev.lastSeenDate, today)
    if (gap > 1) {
      const missed = Math.min(DAILY_CONFIG.maxCatchUpDays, prev.missedDays + (gap - 1))
      if (missed !== prev.missedDays) {
        prev.missedDays = missed
        changed = true
      }
    }
  }

  if (prev.lastSeenDate !== today) {
    prev.lastSeenDate = today
    changed = true
  }

  if (!changed) {
    return { save, daily: prev, today, rolledBack: false, changed: false }
  }
  const next = cloneSave(save)
  next.daily = prev
  return { save: next, daily: prev, today, rolledBack: false, changed: true }
}

export function getDailyStatus(save, nowMs = Date.now()) {
  const { daily, today, rolledBack } = syncDailyClock(save, nowMs)
  const resetMs = getMsUntilUtcMidnight(nowMs)
  const giftClaimed = Boolean(daily.lastClaimDate && diffUtcDays(daily.lastClaimDate, today) <= 0)
  const missedDays = giftClaimed ? 0 : Math.min(DAILY_CONFIG.maxCatchUpDays, daily.missedDays || 0)
  const baseGold = DAILY_CONFIG.baseGold
  const catchUpGold = missedDays * DAILY_CONFIG.catchUpGoldPerMissedDay
  const giftGold = baseGold + catchUpGold
  const giftGems = DAILY_CONFIG.baseGems
  const claimedSet = new Set(daily.claimedTasks || [])

  const tasks = DAILY_CONFIG.tasks.map((def) => {
    const current = Math.min(def.target, Math.max(0, Number(daily.tasks?.[def.id]) || 0))
    const completed = current >= def.target
    const claimed = claimedSet.has(def.id)
    return {
      ...def,
      current,
      progress: Math.min(1, current / def.target),
      completed,
      claimed,
      claimable: completed && !claimed,
    }
  })

  const claimableTasksCount = tasks.filter((t) => t.claimable).length
  const unclaimedCount = (giftClaimed ? 0 : 1) + claimableTasksCount

  return {
    today,
    rolledBack,
    resetMs,
    resetLabel: formatDurationCompact(resetMs),
    giftClaimed,
    baseGold,
    catchUpGold,
    missedDays,
    giftGold,
    giftGems,
    tasks,
    claimableTasksCount,
    unclaimedCount,
    hasUnclaimed: unclaimedCount > 0,
    skipScout: daily.skipScout === true,
  }
}

export function claimDailyGift(save, nowMs = Date.now()) {
  const synced = syncDailyClock(save, nowMs)
  const status = getDailyStatus(synced.save, nowMs)
  if (status.giftClaimed) {
    return { ok: false, reason: 'Already claimed today', save: synced.save, reward: null }
  }
  const next = cloneSave(synced.save)
  next.gold = (next.gold || 0) + status.giftGold
  next.gems = (next.gems || 0) + status.giftGems
  next.stats.totalGoldEarned = (next.stats.totalGoldEarned || 0) + status.giftGold
  next.daily.lastClaimDate = status.today
  next.daily.lastSeenDate = status.today
  next.daily.missedDays = 0
  return {
    ok: true,
    save: next,
    reward: {
      gold: status.giftGold,
      baseGold: status.baseGold,
      catchUpGold: status.catchUpGold,
      missedDays: status.missedDays,
      gems: status.giftGems,
    },
  }
}

export function claimDailyTask(save, taskId, nowMs = Date.now()) {
  const synced = syncDailyClock(save, nowMs)
  const status = getDailyStatus(synced.save, nowMs)
  const task = status.tasks.find((t) => t.id === taskId)
  if (!task) return { ok: false, reason: 'Daily task not found', save: synced.save, reward: null }
  if (task.claimed) return { ok: false, reason: 'Already claimed', save: synced.save, reward: null }
  if (!task.completed) return { ok: false, reason: 'Task not yet complete', save: synced.save, reward: null }

  const next = cloneSave(synced.save)
  const gold = task.reward.gold || 0
  const gems = task.reward.gems || 0
  next.gold = (next.gold || 0) + gold
  next.gems = (next.gems || 0) + gems
  next.stats.totalGoldEarned = (next.stats.totalGoldEarned || 0) + gold
  next.daily.claimedTasks = [...new Set([...(next.daily.claimedTasks || []), taskId])]
  return { ok: true, save: next, task, reward: { gold, gems } }
}

export function claimAllDaily(save, nowMs = Date.now()) {
  let cur = syncDailyClock(save, nowMs).save
  let totalGold = 0
  let totalGems = 0
  let claimedGift = false
  let claimedTaskCount = 0

  const giftRes = claimDailyGift(cur, nowMs)
  if (giftRes.ok) {
    cur = giftRes.save
    totalGold += giftRes.reward.gold
    totalGems += giftRes.reward.gems
    claimedGift = true
  }

  const st = getDailyStatus(cur, nowMs)
  for (const t of st.tasks) {
    if (!t.claimable) continue
    const tr = claimDailyTask(cur, t.id, nowMs)
    if (tr.ok) {
      cur = tr.save
      totalGold += tr.reward.gold
      totalGems += tr.reward.gems
      claimedTaskCount += 1
    }
  }

  if (!claimedGift && claimedTaskCount === 0) {
    return { ok: false, reason: 'Nothing to claim right now', save: cur, reward: null }
  }
  return {
    ok: true,
    save: cur,
    reward: { gold: totalGold, gems: totalGems, claimedGift, claimedTaskCount },
  }
}

export function recordDailyProgress(save, patch = {}, nowMs = Date.now()) {
  const synced = syncDailyClock(save, nowMs)
  if (synced.rolledBack) return synced.save
  const next = cloneSave(synced.save)
  let dirty = synced.changed

  if (patch.winNight) {
    const target = DAILY_CONFIG.tasks.find((t) => t.id === 'win_night')?.target || 1
    const cur = next.daily.tasks.win_night || 0
    if (cur < target) {
      next.daily.tasks.win_night = Math.min(target, cur + 1)
      dirty = true
    }
  }

  if (Array.isArray(patch.deployedHeroIds) && patch.deployedHeroIds.length > 0) {
    const seen = new Set(next.daily.deployedHeroIdsToday || [])
    for (const hid of patch.deployedHeroIds) {
      if (HERO_DEFS[hid] && !seen.has(hid)) {
        seen.add(hid)
        dirty = true
      }
    }
    next.daily.deployedHeroIdsToday = [...seen]
    const target = DAILY_CONFIG.tasks.find((t) => t.id === 'deploy_heroes')?.target || 3
    next.daily.tasks.deploy_heroes = Math.min(target, seen.size)
  }

  if (patch.townAction) {
    const target = DAILY_CONFIG.tasks.find((t) => t.id === 'town_action')?.target || 1
    const cur = next.daily.tasks.town_action || 0
    if (cur < target) {
      next.daily.tasks.town_action = Math.min(target, cur + 1)
      dirty = true
    }
  }

  return dirty ? next : save
}

export function setSkipScout(save, skip) {
  const next = cloneSave(save)
  next.daily.skipScout = Boolean(skip)
  return next
}

// --- T8: Dawn stars, nearest unlock progress bar & honest defeat upgrade hint ---

export function getDawnStars(keepHpLeft, maxKeepHp) {
  const max = Math.max(1, Number(maxKeepHp) || 1)
  const hp = Math.max(0, Number(keepHpLeft) || 0)
  if (hp <= 0) return 0
  const ratio = hp / max
  if (ratio >= DAWN_STAR_THRESHOLDS.threeStar) return 3
  if (ratio >= DAWN_STAR_THRESHOLDS.twoStar) return 2
  return 1
}

export function getNearestUnlockProgress(save) {
  const stageInfo = getTownStageInfo(save)
  if (stageInfo.next) {
    const nightGoal = stageInfo.next.requireBestNight
    const bestNight = stageInfo.bestNight
    const goldCost = stageInfo.next.cost
    const gold = save?.gold || 0
    const nightFrac = nightGoal > 0 ? Math.min(1, bestNight / nightGoal) : 1
    const goldFrac = goldCost > 0 ? Math.min(1, gold / goldCost) : 1
    const pct = Math.round(((nightFrac + goldFrac) / 2) * 100)
    const label = !stageInfo.milestoneMet
      ? `Stage ${stageInfo.next.stage} ${stageInfo.next.name} (${stageInfo.next.unlockLabel}): clear Night ${nightGoal}`
      : stageInfo.canAfford
        ? `Stage ${stageInfo.next.stage} ${stageInfo.next.name} ready in Town!`
        : `Stage ${stageInfo.next.stage} ${stageInfo.next.name} (${stageInfo.next.unlockLabel}): ${gold}/${goldCost}g`
    return {
      kind: 'stage',
      label,
      current: Math.min(gold, goldCost),
      target: goldCost,
      pct: stageInfo.canUpgrade ? 100 : pct,
      ready: stageInfo.canUpgrade,
    }
  }

  // Next fallback: closest incomplete quest
  const quests = getQuestProgress(save).filter((q) => !q.claimed)
  if (quests.length > 0) {
    const best = [...quests].sort((a, b) => b.progress - a.progress)[0]
    return {
      kind: 'quest',
      label: best.claimable ? `Quest ready: ${best.title}!` : `Quest: ${best.title} (${best.current}/${best.target})`,
      current: Math.min(best.current, best.target),
      target: best.target,
      pct: Math.round(best.progress * 100),
      ready: best.claimable,
    }
  }

  // Final fallback: hero collection progress
  const owned = new Set((save?.roster || []).map((h) => h.id)).size
  return {
    kind: 'heroes',
    label: `Hero Roster: ${owned}/${HERO_IDS.length} discovered`,
    current: owned,
    target: HERO_IDS.length,
    pct: Math.round((owned / HERO_IDS.length) * 100),
    ready: false,
  }
}

export function getDefeatUpgradeHint(save) {
  const gold = save?.gold || 0
  const pairs = findMergePairs(save)
  const affordablePair = pairs.find((p) => p.canAfford)
  if (affordablePair) {
    return {
      action: 'squad',
      text: `Merge your duplicate ${HERO_DEFS[affordablePair.id]?.name || affordablePair.id} in Squad (🪙${affordablePair.cost}) for +45% HP & +42% DMG.`,
    }
  }
  const craftable = FUSION_RECIPES.find((r) => canCraftRecipe(save, r.id).ok)
  if (craftable) {
    return {
      action: 'squad',
      text: `Fuse ${craftable.name} in Squad (🪙${craftable.cost}) to unlock ${HERO_DEFS[craftable.result]?.name || craftable.result}.`,
    }
  }
  const affordableBuildings = Object.keys(BUILDING_DEFS)
    .map((id) => ({ id, cost: getBuildingUpgradeCost(save, id) }))
    .filter((b) => b.cost !== null && gold >= b.cost)
    .sort((a, b) => a.cost - b.cost)
  if (affordableBuildings.length > 0) {
    const pick = affordableBuildings[0]
    const def = BUILDING_DEFS[pick.id]
    return {
      action: 'building',
      buildingId: pick.id,
      text: `Upgrade ${def.name} in Town (🪙${pick.cost}) — ${def.effectLabel}.`,
    }
  }
  if (gold >= PORTAL_CONFIG.roll1Gold) {
    return {
      action: 'portal',
      text: `Summon a hero at the Portal (🪙${PORTAL_CONFIG.roll1Gold}) to cover more gates.`,
    }
  }
  const keepCost = getBuildingUpgradeCost(save, 'keep')
  if (keepCost !== null) {
    return {
      action: 'building',
      buildingId: 'keep',
      text: `Save ${keepCost - gold}g more to upgrade Town Keep (+${BUILDING_DEFS.keep.keepHpPerLevel} Keep HP, +${BUILDING_DEFS.keep.gateHpPerLevel} Gate HP).`,
    }
  }
  return {
    action: 'retry',
    text: 'Try holding the earliest lane with a Blocker first, then save Rally Horn for the gate rush.',
  }
}

// --- T8: Pre-Night Scout Panel (exact counts matching generateWaveSpec + honest 2-line readiness) ---

export function getPreNightScout(save) {
  const chapterId = save?.chapter || 1
  const night = save?.night || 1
  const townStage = save?.townStage || 1
  const spec = generateWaveSpec(night, chapterId, townStage)
  const caps = getTownCaps(save)
  const weather = getNightWeather(chapterId, night, spec)
  const unlockedGates = getUnlockedGates(townStage)

  const byGateCounts = { N: 0, E: 0, S: 0, W: 0 }
  const enemyMap = new Map()
  let totalEnemies = 0
  let totalBounty = 0
  let hasArmour = false
  let hasRanged = false
  let hasSlime = false
  let bossEntry = null

  for (const g of spec.groups) {
    const def = ENEMY_DEFS[g.enemyId]
    if (!def) continue
    totalEnemies += g.count
    const unitBounty = Math.max(1, Math.round(def.bounty * (g.bountyMult || 1)))
    totalBounty += unitBounty * g.count

    const traits = getEnemyTraits(g.enemyId)
    if (traits.includes('armour')) hasArmour = true
    if (traits.includes('ranged')) hasRanged = true
    if (traits.includes('slime')) hasSlime = true

    if (!enemyMap.has(g.enemyId)) {
      enemyMap.set(g.enemyId, {
        enemyId: g.enemyId,
        name: def.name,
        isBoss: Boolean(def.isBoss),
        traits,
        count: 0,
        gates: [],
      })
    }
    const row = enemyMap.get(g.enemyId)
    row.count += g.count

    for (let i = 0; i < g.count; i++) {
      const gate = g.gates[i % g.gates.length]
      byGateCounts[gate] = (byGateCounts[gate] || 0) + 1
      if (!row.gates.includes(gate)) row.gates.push(gate)
    }

    if (def.isBoss && !bossEntry) {
      bossEntry = {
        enemyId: g.enemyId,
        name: def.name,
        gates: [...new Set(g.gates)],
      }
    }
  }

  const enemies = [...enemyMap.values()].sort((a, b) => Number(b.isBoss) - Number(a.isBoss) || b.count - a.count)
  const effectiveDiff = getEffectiveDifficulty(save, chapterId, night)
  const diffDef = getDifficultyDef(effectiveDiff)
  const repeatNight = isRepeatNight(save, chapterId, night)
  const lootMult = getDifficultyLootMult(effectiveDiff, repeatNight)
  const rewardClearGold = Math.round(spec.clearBonus * caps.dawnGoldMult * lootMult)
  const rewardTotalGold = Math.round((totalBounty + spec.clearBonus) * caps.dawnGoldMult * lootMult)
  const rewardGems = BALANCE.dawnBaseGems + (spec.hasBoss ? BALANCE.dawnBossBonusGems : 0)
  const showDifficultyUi = night >= 2 || Boolean(save?.cozyNightOverride === getNightKey(chapterId, night)) || (save?.stats?.bestNight || 0) >= 1

  // Honest role coverage check (max 2 plain lines, zero fake power score!)
  const ownedIds = (save?.roster || []).map((h) => h.id)
  const ownedMagic = ownedIds.filter((id) => HERO_DEFS[id]?.magic || HERO_DEFS[id]?.armorPierce)
  const ownedSplash = ownedIds.filter((id) => getHeroJob(id) === 'splash')
  const ownedBlockers = ownedIds.filter((id) => getHeroJob(id) === 'blocker')
  const hasSlimePin = (save?.artifacts || []).includes('slimebane')

  const readinessLines = []
  let suggestedAction = null

  if (bossEntry) {
    readinessLines.push(`Boss warning: ${bossEntry.name} hits ${bossEntry.gates.join('/')} — save Rally Horn for the gate clash.`)
  }
  if (hasArmour) {
    if (ownedMagic.length > 0) {
      const heroName = HERO_DEFS[ownedMagic[0]]?.name || ownedMagic[0]
      readinessLines.push(`Armoured foes tonight — deploy ${heroName} (bypasses armour).`)
    } else {
      readinessLines.push('Armoured foes tonight — no magic hero owned yet; Summon or Forge helps.')
      suggestedAction = suggestedAction || { type: 'portal', label: 'Summon' }
    }
  }
  if (readinessLines.length < 2 && hasSlime && !hasSlimePin) {
    readinessLines.push(
      ownedSplash.length > 0
        ? `Slimes inbound — ${HERO_DEFS[ownedSplash[0]]?.name} splash clears groups fast.`
        : 'Slimes inbound — AoE heroes help when slimes crowd a gate.',
    )
  }
  if (readinessLines.length < 2 && hasRanged) {
    readinessLines.push('Bombers attack from afar — send a Blocker forward to absorb splashes.')
  }
  if (readinessLines.length < 2 && weather.id !== 'clear') {
    readinessLines.push(`${weather.label}: ${weather.effect}.`)
  }
  if (readinessLines.length === 0) {
    readinessLines.push(
      ownedBlockers.length > 0
        ? `${spec.gates.length === 1 ? `${spec.gates[0]} gate` : `${spec.gates.join(' · ')} gates`} under attack — deploy ${HERO_DEFS[ownedBlockers[0]]?.name} first.`
        : 'Keep a defender on every attacked gate before spending extra supply.',
    )
  }

  if (!suggestedAction) {
    const forgeCost = getBuildingUpgradeCost(save, 'forge')
    if (forgeCost !== null && (save?.gold || 0) >= forgeCost) {
      suggestedAction = { type: 'building', buildingId: 'forge', label: 'Forge' }
    } else if ((save?.gold || 0) >= PORTAL_CONFIG.roll1Gold) {
      suggestedAction = { type: 'portal', label: 'Summon' }
    } else {
      suggestedAction = { type: 'building', buildingId: 'keep', label: 'Town' }
    }
  }

  const displayTitle = spec.night === 1 && spec.gates.length === 1
    ? 'West Gate Warmup'
    : spec.title

  return {
    night,
    chapterId,
    townStage,
    title: displayTitle,
    unlockedGates,
    attackedGates: spec.gates,
    byGateCounts,
    enemies,
    totalEnemies,
    hasBoss: Boolean(spec.hasBoss),
    bossEntry,
    weather,
    difficulty: effectiveDiff,
    difficultyDef: diffDef,
    isRepeatNight: repeatNight,
    lootMult,
    showDifficultyUi,
    rewardClearGold,
    rewardTotalGold,
    rewardBountyGold: Math.round(totalBounty * caps.dawnGoldMult * lootMult),
    rewardGems,
    dawnGoldMult: caps.dawnGoldMult,
    readinessLines: readinessLines.slice(0, 2),
    suggestedAction,
  }
}

// --- T8 Difficulty Refinement Helpers ---

export function getNightKey(chapterId = 1, night = 1) {
  return `${Math.max(1, Math.floor(Number(chapterId) || 1))}:${Math.max(1, Math.floor(Number(night) || 1))}`
}

export function isRepeatNight(save, chapterId = 1, night = 1) {
  const bestInChapter = save?.bestNightByChapter?.[chapterId] || 0
  return night <= bestInChapter
}

export function getEffectiveDifficulty(save, chapterId = save?.chapter || 1, night = save?.night || 1) {
  const key = getNightKey(chapterId, night)
  if (save?.cozyNightOverride && save.cozyNightOverride === key) {
    return 'cozy'
  }
  const saved = save?.difficulty
  return saved && DIFFICULTY_DEFS[saved] ? saved : 'standard'
}

export function getDifficultyLootMult(diffId, repeat = false) {
  const def = getDifficultyDef(diffId)
  return repeat ? def.repeatLootMult : def.firstClearLootMult
}

export function setDifficulty(save, diffId) {
  if (!DIFFICULTY_DEFS[diffId]) return save
  const next = cloneSave(save)
  next.difficulty = diffId
  next.cozyNightOverride = null
  return next
}

export function setCozyForThisNight(save, chapterId, night) {
  const key = getNightKey(chapterId, night)
  const next = cloneSave(save)
  next.cozyNightOverride = key
  next.cozyOfferShownFor[key] = true
  return next
}

export function dismissCozyRescueOffer(save, chapterId, night) {
  const key = getNightKey(chapterId, night)
  const next = cloneSave(save)
  next.cozyOfferShownFor[key] = true
  return next
}

export function shouldOfferCozyRescue(save, summary) {
  if (!save || !summary || summary.outcome !== 'defeat') return false
  const key = getNightKey(summary.chapterId, summary.night)
  const defeats = save.nightDefeats?.[key] || 0
  const eff = getEffectiveDifficulty(save, summary.chapterId, summary.night)
  const shown = Boolean(save.cozyOfferShownFor?.[key])
  return defeats >= STUCK_RESCUE_DEFEATS && eff !== 'cozy' && !shown
}
