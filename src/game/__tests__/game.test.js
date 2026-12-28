import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ARTIFACT_DEFS,
  BALANCE,
  BUILDING_DEFS,
  CHAPTERS,
  COMBAT_JUICE,
  DAILY_CONFIG,
  DAY_HERO_SPOTS,
  DIFFICULTY_DEFS,
  ENEMY_DEFS,
  ENEMY_IDS,
  FUSION_RECIPES,
  GATES,
  GATE_KEYS,
  HERO_DEFS,
  HERO_IDS,
  HERO_JOB_DEFS,
  MAX_RANK,
  PORTAL_CONFIG,
  QUEST_DEFS,
  RANK_MERGE_COSTS,
  UNIT_VISUALS,
  WEATHER_DEFS,
  WORLD,
  TOWN_STAGES,
  deriveTownStageFromProgress,
  generateWaveSpec,
  getActiveGatesForNight,
  getHeroJob,
  getNightWeather,
  getUnlockedGates,
} from '../config.js'
import { EVENTS, createEventBus } from '../eventBus.js'
import {
  canCraftRecipe,
  canUnlockChapter,
  claimAllDaily,
  claimDailyGift,
  claimQuest,
  dismissCozyRescueOffer,
  equipArtifact,
  findMergePairs,
  fuseRecipe,
  getBuildingUpgradeCost,
  getClaimableQuestCount,
  getDailyStatus,
  getDawnStars,
  getDefeatUpgradeHint,
  getEffectiveDifficulty,
  getGateForecast,
  getHeroStats,
  getNearestUnlockProgress,
  getPortalFairness,
  getPortalOdds,
  getPreNightScout,
  getQuestProgress,
  getTownCaps,
  getTownStageInfo,
  hasAvailableMergeOrFusion,
  mergeHeroes,
  recordDailyProgress,
  rollPortal,
  selectChapter,
  setCozyForThisNight,
  setDifficulty,
  setSkipScout,
  shouldOfferCozyRescue,
  unlockChapter,
  upgradeBuilding,
  upgradeTownStage,
} from '../meta.js'
import {
  KEY,
  LEGACY_KEY,
  SAVE_VERSION,
  defaultSave,
  loadSave,
  migrateSave,
  persistSave,
  resetSave,
} from '../save.js'
import {
  applyNightResult,
  createNightRun,
  dispatchHero,
  getEffectiveRange,
  getNightSnapshot,
  stepNight,
  triggerRallyHorn,
} from '../simulation.js'

function makeTestEnemy(run, enemyId, gateKey, x, y, hpOverride = null) {
  const def = ENEMY_DEFS[enemyId]
  const hp = hpOverride ?? def.hp
  const e = {
    entityId: `e_${run.nextEntityId++}`,
    id: def.id,
    name: def.name,
    gateKey,
    def,
    x,
    y,
    facing: 1,
    hp,
    maxHp: hp,
    dmg: def.dmg,
    rate: def.rate,
    spd: def.spd,
    range: def.range,
    armor: def.armor || 0,
    bounty: def.bounty,
    bountyMult: 1,
    hpScale: 1,
    isSlime: Boolean(def.isSlime),
    isBoss: Boolean(def.isBoss),
    tall: Boolean(def.tall),
    attackTimer: 0.01,
    slowTimer: 0,
    slowFactor: 0,
    freezeTimer: 0,
    burnTimer: 0,
    burnDps: 0,
    burnTickAccum: 0,
    hasSplit: false,
    passedGate: false,
    hitFlash: 0,
    anim: 'walk',
    animTimer: 0,
  }
  run.enemies.push(e)
  return e
}

function placeHero(run, heroId, gateKey, x, y, extraSave = null) {
  const baseSave = extraSave || defaultSave()
  if (!baseSave.roster.some((h) => h.id === heroId)) {
    baseSave.roster.push({ uid: `test_${heroId}`, id: heroId, rank: 1, artifactId: null })
  }
  const slotData = baseSave.roster.find((h) => h.id === heroId)
  const stats = getHeroStats(baseSave, slotData)
  const slot = {
    uid: slotData.uid,
    id: heroId,
    name: stats.name,
    rarity: stats.rarity,
    role: stats.role,
    rank: slotData.rank,
    artifactId: slotData.artifactId,
    supply: stats.supply,
    maxHp: stats.maxHp,
    woundedCooldown: stats.woundedCooldown,
    stats,
    state: 'deployed',
    cooldown: 0,
    gateKey,
  }
  run.roster.push(slot)
  const unit = {
    entityId: `h_${run.nextEntityId++}`,
    uid: slot.uid,
    id: heroId,
    name: slot.name,
    rank: slot.rank,
    gateKey,
    x,
    y,
    postX: x,
    postY: y,
    facing: 1,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    stats,
    attackTimer: 0.01,
    healTimer: 0.01,
    attackCount: 0,
    shieldTimer: 0,
    hitFlash: 0,
    anim: 'idle',
    animTimer: 0,
    arrived: true,
  }
  run.heroes.push(unit)
  return { unit, slot }
}

function runSteps(run, steps, dt = 0.05) {
  const allEvents = []
  for (let i = 0; i < steps; i++) {
    const res = stepNight(run, dt)
    allEvents.push(...res.events)
  }
  return allEvents
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Config contract integrity', () => {
  it('defines all 11 heroes, 6 enemies, 5 recipes, 5 buildings, 5 artifacts, 3 chapters, 10 quests', () => {
    expect(HERO_IDS).toHaveLength(11)
    expect(Object.keys(HERO_DEFS).sort()).toEqual([...HERO_IDS].sort())
    expect(ENEMY_IDS).toHaveLength(6)
    expect(Object.keys(ENEMY_DEFS).sort()).toEqual([...ENEMY_IDS].sort())
    expect(FUSION_RECIPES).toHaveLength(5)
    expect(Object.keys(BUILDING_DEFS)).toHaveLength(5)
    expect(Object.keys(ARTIFACT_DEFS)).toHaveLength(5)
    expect(CHAPTERS).toHaveLength(3)
    expect(QUEST_DEFS).toHaveLength(10)
    expect(GATE_KEYS).toEqual(['N', 'E', 'S', 'W'])

    // Verify all 5 buildings sit inside the courtyard bounds
    for (const b of Object.values(BUILDING_DEFS)) {
      expect(b.x).toBeGreaterThan(WORLD.CX - WORLD.THW)
      expect(b.x).toBeLessThan(WORLD.CX + WORLD.THW)
      expect(b.y).toBeGreaterThan(WORLD.CY - WORLD.THH)
      expect(b.y).toBeLessThan(WORLD.CY + WORLD.THH)
    }
  })

  it('town stages unlock gates 1 -> 2 -> 3 -> 4 and waves respect locked gates', () => {
    expect(TOWN_STAGES.map((t) => t.gates)).toEqual([
      ['W'],
      ['W', 'E'],
      ['W', 'E', 'N'],
      ['W', 'E', 'N', 'S'],
    ])
    expect(getUnlockedGates(1)).toEqual(['W'])
    expect(getActiveGatesForNight(1, 1)).toEqual(['W'])
    expect(getActiveGatesForNight(3, 2)).toEqual(['W', 'E'])
    expect(getActiveGatesForNight(3, 4)).toEqual(['W', 'E', 'N', 'S'])
    // Night 1 at Stage 1: all 10 goblins come down the West road.
    const n1 = generateWaveSpec(1, 1, 1)
    expect(n1.gates).toEqual(['W'])
    expect(n1.groups[0].gates).toEqual(['W'])
    expect(n1.groups[0].count).toBe(10)
    // Later waves remap locked-gate groups instead of dropping enemies.
    const n9s1 = generateWaveSpec(9, 1, 1)
    expect(n9s1.groups.every((g) => g.gates.every((k) => k === 'W'))).toBe(true)
    const total = (spec) => spec.groups.reduce((a, g) => a + g.count, 0)
    expect(total(n9s1)).toBe(total(generateWaveSpec(9, 1, 4)))
    expect(generateWaveSpec(2, 1, 2).gates).toEqual(['W', 'E'])
    expect(generateWaveSpec(3, 1, 4).gates).toEqual(['N', 'E', 'S', 'W'])
    // Existing progress derives a stage so no played gate is lost.
    expect(deriveTownStageFromProgress(0)).toBe(1)
    expect(deriveTownStageFromProgress(1)).toBe(2)
    expect(deriveTownStageFromProgress(3)).toBe(3)
    expect(deriveTownStageFromProgress(5)).toBe(4)

    const endless10 = generateWaveSpec(10, 1)
    const endless11 = generateWaveSpec(11, 2)
    expect(endless10.gates).toEqual(['N', 'E', 'S', 'W'])
    expect(endless10.hasBoss).toBe(true)
    expect(endless11.hasBoss).toBe(true)
    expect(endless11.clearBonus).toBeGreaterThan(endless10.clearBonus)
  })
})

describe('Save v3 & legacy migration', () => {
  it('migrates blank v1 save into playable starter state', () => {
    const v1 = {
      version: 1,
      gold: 0,
      gems: 0,
      playerLevel: 1,
      xp: 0,
      progress: {},
      upgrades: {},
      settings: { music: false, sfx: true, muted: false },
      stats: {},
    }
    const migrated = migrateSave(v1)
    expect(migrated.version).toBe(SAVE_VERSION)
    expect(migrated.gold).toBe(110)
    expect(migrated.gems).toBe(15)
    expect(migrated.roster.map((h) => h.id)).toEqual(['militia', 'slinger', 'woodsman'])
    expect(new Set(migrated.roster.map((h) => h.uid)).size).toBe(3)
    expect(migrated.artifacts).toContain('sunblade')
    expect(migrated.chapter).toBe(1)
    expect(migrated.night).toBe(1)
    expect(migrated.unlockedChapters).toEqual([1])
    expect(migrated.buildings).toEqual({ portal: 1, mill: 1, barracks: 1, forge: 1, keep: 1 })
    expect(migrated.settings).toEqual({
      music: false,
      sfx: true,
      muted: false,
      reduceShake: false,
      reduceFlash: false,
    })
  })

  it('falls back to legacy localStorage key game2_save_v1 and persists current version', () => {
    const store = new Map()
    store.set(
      LEGACY_KEY,
      JSON.stringify({
        version: 1,
        gold: 250,
        gems: 22,
        progress: { night: 3 },
        stats: { kills: 19, nights: 2 },
      }),
    )
    vi.stubGlobal('localStorage', {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, v),
      removeItem: (k) => store.delete(k),
    })

    const loaded = loadSave()
    expect(loaded.version).toBe(SAVE_VERSION)
    expect(loaded.gold).toBe(250)
    expect(loaded.gems).toBe(22)
    expect(loaded.night).toBe(3)
    expect(loaded.stats.enemiesDefeated).toBe(19)
    expect(loaded.stats.nightsSurvived).toBe(2)
    expect(store.has(KEY)).toBe(true)

    persistSave({ ...loaded, gold: 300 })
    expect(JSON.parse(store.get(KEY)).gold).toBe(300)

    const reset = resetSave()
    expect(reset.gold).toBe(110)
    expect(store.has(KEY)).toBe(false)
    expect(store.has(LEGACY_KEY)).toBe(false)
  })
})

describe('Meta progression', () => {
  it('boosts portal odds with building/chapter and enforces 10-roll mythic pity', () => {
    let save = defaultSave()
    const baseOdds = getPortalOdds(save)
    expect(baseOdds.common + baseOdds.rare + baseOdds.mythic + baseOdds.legendary).toBeCloseTo(1, 6)

    save.buildings.portal = 4
    save.chapter = 3
    const boosted = getPortalOdds(save)
    expect(boosted.rare + boosted.mythic + boosted.legendary).toBeGreaterThan(
      baseOdds.rare + baseOdds.mythic + baseOdds.legendary,
    )

    // Give lots of gold and force common rolls (rng = 0.99) until pity #10
    save = { ...defaultSave(), gold: 1000, gems: 0, pity: 0, hasFirstSummon: true }
    for (let i = 0; i < PORTAL_CONFIG.mythicPity - 1; i++) {
      const r = rollPortal(save, 1, () => 0.99, 'gold')
      expect(r.ok).toBe(true)
      expect(r.pulled[0].rarity).toBe('common')
      expect(r.pulled[0].wasPity).toBe(false)
      save = r.save
    }
    expect(save.pity).toBe(PORTAL_CONFIG.mythicPity - 1)

    const pityRoll = rollPortal(save, 1, () => 0.99, 'gold')
    expect(pityRoll.ok).toBe(true)
    expect(['mythic', 'legendary']).toContain(pityRoll.pulled[0].rarity)
    expect(pityRoll.pulled[0].wasPity).toBe(true)
    expect(pityRoll.save.pity).toBe(0)
    expect(pityRoll.save.stats.summons).toBe(10)

    // 5-roll via gems
    const gemRoll = rollPortal({ ...defaultSave(), gems: 15 }, 5, () => 0.5, 'auto')
    expect(gemRoll.ok).toBe(true)
    expect(gemRoll.cost).toEqual({ currency: 'gems', amount: PORTAL_CONFIG.roll5Gems })
    expect(gemRoll.pulled).toHaveLength(5)
    expect(gemRoll.save.gems).toBe(0)
  })

  it('merges duplicate heroes, scales stats, and preserves artifacts', () => {
    let save = defaultSave()
    save.gold = 300
    save.roster.push({ uid: 'hero_99', id: 'militia', rank: 1, artifactId: 'sunblade' })

    const pairs = findMergePairs(save)
    expect(pairs).toHaveLength(1)
    expect(pairs[0].cost).toBe(RANK_MERGE_COSTS[1])
    expect(hasAvailableMergeOrFusion(save)).toBe(true)

    const baseStats = getHeroStats(save, save.roster[0])
    const merged = mergeHeroes(save, save.roster[0].uid, 'hero_99')
    expect(merged.ok).toBe(true)
    expect(merged.hero.rank).toBe(2)
    expect(merged.hero.artifactId).toBe('sunblade')
    expect(merged.save.gold).toBe(300 - RANK_MERGE_COSTS[1])
    expect(merged.save.stats.merges).toBe(1)

    const r2Stats = getHeroStats(merged.save, merged.hero)
    expect(r2Stats.hp).toBeGreaterThan(baseStats.hp * 1.4)
    expect(r2Stats.dmg).toBeGreaterThan(baseStats.dmg * 1.4)
    expect(MAX_RANK).toBe(4)

    // Rejects distinct hero types
    expect(mergeHeroes(save, save.roster[0].uid, save.roster[1].uid).ok).toBe(false)
  })

  it('crafts all 5 fusion recipes accurately', () => {
    let save = defaultSave()
    save.gold = 2000
    save.roster = [
      { uid: 'u1', id: 'militia', rank: 1, artifactId: null },
      { uid: 'u2', id: 'herbalist', rank: 1, artifactId: null },
      { uid: 'u3', id: 'slinger', rank: 1, artifactId: null },
      { uid: 'u4', id: 'pyro', rank: 1, artifactId: null },
      { uid: 'u5', id: 'spearman', rank: 1, artifactId: null },
      { uid: 'u6', id: 'woodsman', rank: 1, artifactId: null },
      { uid: 'u7', id: 'pyro', rank: 1, artifactId: null },
    ]

    expect(canCraftRecipe(save, 'paladin').ok).toBe(true)
    save = fuseRecipe(save, 'paladin').save
    save = fuseRecipe(save, 'storm').save
    save = fuseRecipe(save, 'frost').save
    expect(save.roster.map((h) => h.id)).toEqual(expect.arrayContaining(['paladin', 'storm', 'frost']))

    save = fuseRecipe(save, 'sunknight').save
    save = fuseRecipe(save, 'dragon').save
    expect(save.roster.map((h) => h.id)).toEqual(expect.arrayContaining(['sunknight', 'dragon']))
    expect(save.stats.fusions).toBe(5)
  })

  it('upgrades buildings, enforces stage cap + max level, equips/swaps artifacts', () => {
    let save = defaultSave()
    save.gold = 5000
    // Stage 1 caps buildings at Lv 2; upgrading the town raises the cap.
    save = upgradeBuilding(save, 'keep').save
    expect(save.buildings.keep).toBe(2)
    const capped = upgradeBuilding(save, 'keep')
    expect(capped.ok).toBe(false)
    expect(capped.reason).toMatch(/Stage 2/)
    save.townStage = 4
    save.buildings.keep = 1
    const keepCost = getBuildingUpgradeCost(save, 'keep')
    const capsBefore = getTownCaps(save)
    const up = upgradeBuilding(save, 'keep')
    expect(up.ok).toBe(true)
    expect(up.cost).toBe(keepCost)
    expect(up.save.stats.upgrades).toBe(2) // cap-check upgrade + this one
    expect(getTownCaps(up.save).maxKeepHp).toBe(capsBefore.maxKeepHp + BUILDING_DEFS.keep.keepHpPerLevel)

    save = up.save
    for (let i = 0; i < 3; i++) save = upgradeBuilding(save, 'keep').save
    expect(save.buildings.keep).toBe(5)
    expect(upgradeBuilding(save, 'keep').ok).toBe(false)

    // Artifact equip & swap
    const eq1 = equipArtifact(save, 'sunblade', save.roster[0].uid)
    expect(eq1.ok).toBe(true)
    const eq2 = equipArtifact(eq1.save, 'sunblade', save.roster[1].uid)
    expect(eq2.save.roster[0].artifactId).toBeNull()
    expect(eq2.save.roster[1].artifactId).toBe('sunblade')
    const un = equipArtifact(eq2.save, null, save.roster[1].uid)
    expect(un.save.roster[1].artifactId).toBeNull()
  })

  it('handles chapter unlocks, switching, quests, and gate forecasts', () => {
    let save = defaultSave()
    expect(canUnlockChapter(save, 2).ok).toBe(false)
    save.gold = 1000
    save.stats.bestNight = 4
    expect(canUnlockChapter(save, 2).ok).toBe(true)
    const unlocked = unlockChapter(save, 2)
    expect(unlocked.ok).toBe(true)
    expect(unlocked.save.chapter).toBe(2)
    expect(unlocked.save.night).toBe(1)
    expect(selectChapter(unlocked.save, 1).ok).toBe(true)

    // Quests
    let qs = defaultSave()
    qs.stats.summons = 3
    qs.stats.bossesDefeated = 1
    expect(getClaimableQuestCount(qs)).toBe(2)
    const c1 = claimQuest(qs, 'q_summon_3')
    expect(c1.ok).toBe(true)
    expect(c1.save.artifacts).toContain('feather')
    expect(claimQuest(c1.save, 'q_summon_3').ok).toBe(false)
    expect(getQuestProgress(c1.save)).toHaveLength(10)

    const fc = getGateForecast(5, 1)
    expect(fc.hasBoss).toBe(true)
    expect(fc.gates).toEqual(['N', 'E', 'S', 'W'])
    expect(fc.totalEnemies).toBeGreaterThan(0)
  })
})

describe('Night combat simulation', () => {
  it('spends Supply on dispatch and handles wounded retreat recovery', () => {
    const save = defaultSave()
    const run = createNightRun(save, () => 0.5)
    const militia = run.roster.find((h) => h.id === 'militia')
    const startSupply = run.supply

    const d = dispatchHero(run, militia.uid, 'W')
    expect(d.ok).toBe(true)
    expect(run.supply).toBe(startSupply - militia.supply)
    expect(dispatchHero(run, militia.uid, 'E').ok).toBe(false)

    // Simulate lethal enemy blow on Militia to force wounded retreat
    const heroUnit = run.heroes[0]
    heroUnit.hp = 5
    makeTestEnemy(run, 'goblin_moss', 'W', heroUnit.x + 10, heroUnit.y, 100)
    run.spawnQueue = []
    runSteps(run, 12, 0.05)

    expect(militia.state).toBe('wounded')
    expect(militia.cooldown).toBeGreaterThan(0)
    expect(militia.cooldown).toBeLessThanOrEqual(BALANCE.woundedCooldown)

    // Wind Boots + Barracks reduce recovery time
    const fastSave = defaultSave()
    fastSave.buildings.barracks = 3 // -1.6s
    fastSave.artifacts.push('swift')
    fastSave.roster[0].artifactId = 'swift' // -30%
    const fastStats = getHeroStats(fastSave, fastSave.roster[0])
    expect(fastStats.woundedCooldown).toBeLessThan(BALANCE.woundedCooldown * 0.7)

    // Advance time until recovered
    for (let i = 0; i < 240; i++) stepNight(run, 0.05)
    expect(militia.state).toBe('ready')
  })

  it('triggers Militia buckler guard, Archer crit, Woodsman cleave+knockback, Pike Guard slow', () => {
    // Militia buckler on 3rd attack
    let run = createNightRun(defaultSave(), () => 0.5)
    run.spawnQueue = []
    const { unit: militia } = placeHero(run, 'militia', 'W', 460, 460)
    makeTestEnemy(run, 'goblin_moss', 'W', 440, 460, 9999)
    for (let i = 0; i < 70 && militia.attackCount < 3; i++) stepNight(run, 0.05)
    expect(militia.attackCount).toBe(3)
    expect(militia.shieldTimer).toBeGreaterThan(0)

    // Archer crit (rng = 0.01 < 0.20)
    run = createNightRun(defaultSave(), () => 0.01)
    run.spawnQueue = []
    placeHero(run, 'slinger', 'W', 460, 460)
    makeTestEnemy(run, 'goblin_moss', 'W', 320, 460, 500)
    const archerEv = runSteps(run, 30, 0.05)
    expect(archerEv.some((e) => e.type === 'damageText' && e.crit)).toBe(true)

    // Woodsman cleave up to 4 foes + knockback
    run = createNightRun(defaultSave(), () => 0.5)
    run.spawnQueue = []
    placeHero(run, 'woodsman', 'W', 460, 460)
    const foes = [0, 1, 2, 3, 4].map((i) => makeTestEnemy(run, 'goblin_moss', 'W', 440 - i * 4, 460, 500))
    const startXs = foes.map((f) => f.x)
    const woodEv = runSteps(run, 10, 0.05)
    expect(woodEv.some((e) => e.fxKey === 'heavy_cleave')).toBe(true)
    const damagedCount = foes.filter((f, i) => f.hp < 500 && f.x <= startXs[i]).length
    expect(damagedCount).toBe(4)

    // Pike Guard 40% slow
    run = createNightRun(defaultSave(), () => 0.5)
    run.spawnQueue = []
    placeHero(run, 'spearman', 'W', 460, 460)
    const slowed = makeTestEnemy(run, 'goblin_moss', 'W', 410, 460, 500)
    const pikeEv = runSteps(run, 10, 0.05)
    expect(pikeEv.some((e) => e.fxKey === 'spear_sweep')).toBe(true)
    expect(slowed.slowFactor).toBeCloseTo(0.4, 2)
    expect(slowed.slowTimer).toBeGreaterThan(0)
  })

  it('triggers Pyromancer burn, Cleric heal, Frost Mage freeze, Storm Bow chain, Paladin/SunKnight/Dragon', () => {
    // Pyromancer fireball AoE + burn DoT
    let run = createNightRun(defaultSave(), () => 0.5)
    run.spawnQueue = []
    placeHero(run, 'pyro', 'W', 460, 460)
    const p1 = makeTestEnemy(run, 'goblin_moss', 'W', 320, 460, 500)
    const p2 = makeTestEnemy(run, 'goblin_moss', 'W', 300, 460, 500)
    runSteps(run, 35, 0.05)
    expect(p1.burnTimer).toBeGreaterThan(0)
    expect(p2.hp).toBeLessThan(500)

    // Cleric AoE heal wounded ally
    run = createNightRun(defaultSave(), () => 0.5)
    run.spawnQueue = []
    placeHero(run, 'herbalist', 'W', 460, 460)
    const { unit: hurtAlly } = placeHero(run, 'militia', 'W', 450, 460)
    hurtAlly.hp = 50
    const healEv = runSteps(run, 15, 0.05)
    expect(hurtAlly.hp).toBeGreaterThan(50)
    expect(healEv.some((e) => e.fxKey === 'healing_bloom')).toBe(true)

    // Frost Mage chill & 3rd cast freeze
    run = createNightRun(defaultSave(), () => 0.5)
    run.spawnQueue = []
    const { unit: frost } = placeHero(run, 'frost', 'W', 460, 460)
    const fe = makeTestEnemy(run, 'goblin_moss', 'W', 320, 460, 9999)
    let froze = false
    for (let i = 0; i < 120; i++) {
      stepNight(run, 0.05)
      if (fe.freezeTimer > 0) froze = true
    }
    expect(frost.attackCount).toBeGreaterThanOrEqual(3)
    expect(froze).toBe(true)

    // Storm Bow chain lightning 3 targets + armor pierce vs Ash Raider
    run = createNightRun(defaultSave(), () => 0.5)
    run.spawnQueue = []
    placeHero(run, 'storm', 'W', 460, 460)
    const a1 = makeTestEnemy(run, 'goblin_ash', 'W', 330, 460, 500)
    const a2 = makeTestEnemy(run, 'goblin_ash', 'W', 280, 460, 500)
    const a3 = makeTestEnemy(run, 'goblin_ash', 'W', 230, 460, 500)
    const stormEv = runSteps(run, 10, 0.05)
    expect(stormEv.some((e) => e.fxKey === 'chain_lightning')).toBe(true)
    expect(500 - a1.hp).toBe(HERO_DEFS.storm.dmg) // armor-piercing full damage!
    expect(a2.hp).toBeLessThan(500)
    expect(a3.hp).toBeLessThan(500)

    // Paladin smite + self-heal
    run = createNightRun(defaultSave(), () => 0.5)
    run.spawnQueue = []
    const { unit: pal } = placeHero(run, 'paladin', 'W', 460, 460)
    pal.hp = 100
    makeTestEnemy(run, 'goblin_moss', 'W', 430, 460, 500)
    const palEv = runSteps(run, 10, 0.05)
    expect(pal.hp).toBeGreaterThan(100)
    expect(palEv.some((e) => e.fxKey === 'holy_smite')).toBe(true)

    // Sun Knight solar spin-slash + knockback
    run = createNightRun(defaultSave(), () => 0.5)
    run.spawnQueue = []
    placeHero(run, 'sunknight', 'W', 460, 460)
    const sk = makeTestEnemy(run, 'goblin_moss', 'W', 430, 460, 500)
    const skEv = runSteps(run, 10, 0.05)
    expect(skEv.some((e) => e.fxKey === 'holy_pillar')).toBe(true)
    expect(sk.x).toBeLessThan(430)

    // Dragon Tamer meteor on 3rd cast
    run = createNightRun(defaultSave(), () => 0.5)
    run.spawnQueue = []
    const { unit: dragon } = placeHero(run, 'dragon', 'W', 460, 460)
    makeTestEnemy(run, 'goblin_moss', 'W', 320, 460, 9999)
    let sawMeteor = false
    for (let i = 0; i < 120; i++) {
      const { events } = stepNight(run, 0.05)
      if (events.some((e) => e.fxKey === 'meteor')) sawMeteor = true
    }
    expect(dragon.attackCount).toBeGreaterThanOrEqual(3)
    expect(sawMeteor).toBe(true)
  })

  it('handles Bomber ranged shot, Ash Raider 30% resist, Pickle-Slayer Pin, War Chief AoE, King Slime split', () => {
    // Goblin Bomber ranged projectile
    let run = createNightRun(defaultSave(), () => 0.5)
    run.spawnQueue = []
    const { unit: h } = placeHero(run, 'militia', 'W', 460, 460)
    makeTestEnemy(run, 'goblin_ember', 'W', 350, 460, 500)
    runSteps(run, 15, 0.05)
    expect(run.projectiles.some((p) => p.from === 'enemy') || h.hp < h.maxHp).toBe(true)

    // Ash Raider 30% physical resist vs physical hero
    run = createNightRun(defaultSave(), () => 0.5)
    run.spawnQueue = []
    placeHero(run, 'militia', 'W', 460, 460)
    const ash = makeTestEnemy(run, 'goblin_ash', 'W', 440, 460, 500)
    runSteps(run, 10, 0.05)
    expect(500 - ash.hp).toBe(Math.round(HERO_DEFS.militia.dmg * 0.7))

    // Pickle-Slayer Pin +45% vs slimes
    const slimeSave = defaultSave()
    slimeSave.artifacts.push('slimebane')
    slimeSave.roster[0].artifactId = 'slimebane'
    run = createNightRun(slimeSave, () => 0.5)
    run.spawnQueue = []
    placeHero(run, 'militia', 'W', 460, 460, slimeSave)
    const sl = makeTestEnemy(run, 'slime_green', 'W', 440, 460, 500)
    runSteps(run, 10, 0.05)
    expect(500 - sl.hp).toBe(Math.round(HERO_DEFS.militia.dmg * 1.45))

    // War Chief AoE slam hits multiple heroes
    run = createNightRun(defaultSave(), () => 0.5)
    run.spawnQueue = []
    const { unit: w1 } = placeHero(run, 'militia', 'W', 460, 450)
    const { unit: w2 } = placeHero(run, 'woodsman', 'W', 460, 470)
    makeTestEnemy(run, 'boss_warchief', 'W', 430, 460, 9999)
    runSteps(run, 10, 0.05)
    expect(w1.hp).toBeLessThan(w1.maxHp)
    expect(w2.hp).toBeLessThan(w2.maxHp)

    // King Slime splits into 2 slimes at 50% HP
    run = createNightRun(defaultSave(), () => 0.5)
    run.spawnQueue = []
    run.totalEnemies = 1
    placeHero(run, 'sunknight', 'E', 980, 460)
    const king = makeTestEnemy(run, 'boss_kingslime', 'E', 1010, 460, 200)
    king.hp = 120 // one swing drops below 100 (50%)
    const splitEv = runSteps(run, 10, 0.05)
    expect(splitEv.some((e) => e.type === 'bossSplit')).toBe(true)
    expect(king.hasSplit).toBe(true)
    expect(run.enemies.filter((e) => e.id === 'slime_green')).toHaveLength(2)
    expect(run.totalEnemies).toBe(3)
  })

  it('activates Rally Horn, resolves Dawn & Defeat settlements idempotently, and respects hitStopTimer', () => {
    const save = defaultSave()
    const run = createNightRun(save, () => 0.5)
    expect(triggerRallyHorn(run).ok).toBe(false)

    run.rallyCharge = 100
    const { unit } = placeHero(run, 'militia', 'W', 460, 460)
    unit.hp = 100
    const horn = triggerRallyHorn(run)
    expect(horn.ok).toBe(true)
    expect(run.rallyCharge).toBe(0)
    expect(run.rallyTimer).toBe(BALANCE.rallyDuration)
    expect(unit.hp).toBeGreaterThan(100)

    // Hit-stop pauses simulation then resumes in real dt
    run.hitStopTimer = 0.05
    const tBefore = run.time
    stepNight(run, 0.03)
    expect(run.time).toBe(tBefore)
    stepNight(run, 0.03)
    expect(run.hitStopTimer).toBe(0)

    // Dawn Victory
    run.spawnQueue = []
    run.enemies = []
    run.bountyGold = 40
    stepNight(run, 0.05)
    expect(run.phase).toBe('dawn')
    expect(run.summary.goldEarned).toBeGreaterThan(40)
    expect(getNightSnapshot(run).phase).toBe('dawn')

    const settled = applyNightResult(save, run)
    expect(settled.alreadySettled).toBe(false)
    expect(settled.save.night).toBe(2)
    expect(settled.save.stats.nightsSurvived).toBe(1)
    expect(settled.save.gold).toBe(save.gold + run.summary.goldEarned)
    expect(applyNightResult(settled.save, run).alreadySettled).toBe(true)

    // Defeat consolation
    const loseRun = createNightRun(defaultSave(), () => 0.5)
    loseRun.spawnQueue = []
    loseRun.bountyGold = 50
    loseRun.gates.W.hp = 0
    loseRun.keepHp = 5
    makeTestEnemy(loseRun, 'goblin_moss', 'W', GATES.W.keepX - 10, GATES.W.keepY, 500)
    runSteps(loseRun, 15, 0.05)
    expect(loseRun.phase).toBe('defeat')
    expect(loseRun.summary.goldEarned).toBe(Math.round(50 * BALANCE.defeatConsolationGoldRatio))
    const loseSettle = applyNightResult(defaultSave(), loseRun)
    expect(loseSettle.save.night).toBe(1)
    expect(loseSettle.save.stats.nightsLost).toBe(1)
  })

  it('town stage upgrade needs milestone + gold, migration keeps played gates', () => {
    let save = defaultSave()
    save.gold = 5000
    // No milestone yet (bestNight 0): cannot buy Stage 2.
    expect(getTownStageInfo(save).milestoneMet).toBe(false)
    expect(upgradeTownStage(save).ok).toBe(false)
    save.stats.bestNight = 1
    const up = upgradeTownStage(save)
    expect(up.ok).toBe(true)
    expect(up.save.townStage).toBe(2)
    expect(up.save.gold).toBe(5000 - TOWN_STAGES[1].cost)
    // Stage 3 needs Night 3 survived.
    expect(upgradeTownStage(up.save).ok).toBe(false)
    up.save.stats.bestNight = 5
    save = upgradeTownStage(up.save).save
    save = upgradeTownStage(save).save
    expect(save.townStage).toBe(4)
    expect(upgradeTownStage(save).ok).toBe(false)
    // v2 save that already survived Night 4 migrates to Stage 3 for free.
    const v2 = { ...defaultSave(), version: 2, townStage: undefined, night: 5, stats: { ...defaultSave().stats, bestNight: 4 } }
    expect(migrateSave(v2).townStage).toBe(3)
    const fresh = migrateSave({ ...defaultSave(), version: 2, townStage: undefined })
    expect(fresh.townStage).toBe(1)
    expect(fresh.version).toBe(SAVE_VERSION)
  })

  it('Night 1 pacing: first contact and first kill land in seconds, night is clearable', () => {
    const run = createNightRun(defaultSave(), () => 0.5)
    // Dispatch the 3 starters immediately, like a first-time player would.
    // Stage 1: West gate only — all three starters defend it.
    for (const [id, gate] of [['militia', 'W'], ['woodsman', 'W'], ['slinger', 'W']]) {
      const slot = run.roster.find((h) => h.id === id)
      expect(dispatchHero(run, slot.uid, gate).ok).toBe(true)
    }
    let firstDamageAt = null
    let firstKillAt = null
    let t = 0
    while (run.phase === 'night' && t < 120) {
      stepNight(run, 1 / 30)
      t += 1 / 30
      if (firstDamageAt === null && run.enemies.some((e) => e.hp < e.maxHp)) firstDamageAt = t
      if (firstKillAt === null && run.enemiesKilled > 0) firstKillAt = t
    }
    // Measured (Stage 1, 1 gate, spawnAdvance): damage ~2.0s, kill ~3.2s, dawn ~12.8s.
    expect(firstDamageAt).not.toBeNull()
    expect(firstDamageAt).toBeLessThanOrEqual(5)
    expect(firstKillAt).not.toBeNull()
    expect(firstKillAt).toBeLessThanOrEqual(8)
    expect(run.phase).toBe('dawn')
    expect(run.enemiesKilled).toBe(10)
    expect(run.keepHp).toBe(run.maxKeepHp)
    expect(t).toBeLessThanOrEqual(40)
  })

  it('supports eventBus subscribe, unsubscribe, emit, and clear', () => {
    const bus = createEventBus()
    const seen = []
    const unsub = bus.on(EVENTS.HUD_UPDATE, (p) => seen.push(p))
    bus.emit(EVENTS.HUD_UPDATE, { hp: 100 })
    unsub()
    bus.emit(EVENTS.HUD_UPDATE, { hp: 50 })
    expect(seen).toEqual([{ hp: 100 }])
    bus.on(EVENTS.CMD_RALLY_HORN, () => seen.push('horn'))
    bus.clear()
    expect(bus.emit(EVENTS.CMD_RALLY_HORN, {})).toBe(0)
  })

  it('enforces T2b readability invariants (outline radius, distinct accents, scale, clear posts & day spots)', () => {
    expect(UNIT_VISUALS.outlineRadius).toBeGreaterThanOrEqual(2)
    expect(UNIT_VISUALS.outlinePad).toBeGreaterThanOrEqual(UNIT_VISUALS.outlineRadius + 2)
    expect(UNIT_VISUALS.enemyTallScale).toBeLessThan(UNIT_VISUALS.bossScale)

    const heroColors = HERO_IDS.map((id) => UNIT_VISUALS.heroAccent[id])
    expect(heroColors.every(Boolean)).toBe(true)
    expect(new Set(heroColors).size).toBe(HERO_IDS.length)

    // Gate hero posts sit cleanly outside gatehouse centers (>= 58px outward).
    for (const key of GATE_KEYS) {
      const g = GATES[key]
      expect(Math.hypot(g.postX - g.x, g.postY - g.y)).toBeGreaterThanOrEqual(58)
    }

    // Every Day hero spot stays strictly off all 5 building core footprints.
    expect(DAY_HERO_SPOTS.length).toBeGreaterThanOrEqual(11)
    for (const spot of DAY_HERO_SPOTS) {
      for (const b of Object.values(BUILDING_DEFS)) {
        const dx = Math.abs(spot.x - b.x)
        const dy = spot.y - b.y
        const onBuilding = dx < 56 && dy > -72 && dy < 28
        expect(onBuilding).toBe(false)
      }
    }
  })

  it('emits T4 combat juice events (kill, hitStop 40-70ms, damageText uid/kind, gateHit) with valid pool bounds', () => {
    expect(COMBAT_JUICE.maxParticles).toBeGreaterThanOrEqual(64)
    expect(COMBAT_JUICE.maxRings).toBeGreaterThanOrEqual(16)
    expect(BALANCE.hitStopKill).toBeGreaterThanOrEqual(0.04)
    expect(BALANCE.hitStopKill).toBeLessThanOrEqual(0.07)
    expect(BALANCE.hitStopBoss).toBeGreaterThanOrEqual(BALANCE.hitStopKill)
    expect(BALANCE.hitStopBoss).toBeLessThanOrEqual(0.07)

    const save = defaultSave()
    const run = createNightRun(save)
    run.enemies = []
    run.spawns = []
    placeHero(run, 'militia', 'W', 450, 460, save)
    makeTestEnemy(run, 'goblin_moss', 'W', 420, 460, 10)
    const evs = runSteps(run, 15, 0.05)

    const dmgEv = evs.find((e) => e.type === 'damageText' && e.kind === 'enemy')
    expect(dmgEv).toBeTruthy()
    expect(dmgEv.uid).toMatch(/^e_/)

    const killEv = evs.find((e) => e.type === 'kill')
    expect(killEv).toBeTruthy()
    expect(killEv.bounty).toBeGreaterThan(0)

    const hsEv = evs.find((e) => e.type === 'hitStop')
    expect(hsEv).toBeTruthy()
    expect(hsEv.duration).toBeGreaterThanOrEqual(0.04)
    expect(hsEv.duration).toBeLessThanOrEqual(0.07)

    // Verify gateHit event fires when an enemy strikes the W gatehouse
    const run2 = createNightRun(save)
    run2.enemies = []
    run2.spawns = []
    makeTestEnemy(run2, 'goblin_moss', 'W', GATES.W.x - 16, GATES.W.y, 100)
    const evs2 = runSteps(run2, 30, 0.05)
    const gateEv = evs2.find((e) => e.type === 'gateHit')
    expect(gateEv).toBeTruthy()
    expect(gateEv.gateKey).toBe('W')
    expect(gateEv.dmg).toBeGreaterThan(0)
  })

  it('T6 weather schedule avoids FTUE/new-gate/first-boss nights and applies exact modifier math', () => {
    // Scripted pacing: N1, N2, N3 (new gate), N5 (War Chief boss), N9 (King Slime boss) = clear
    for (const n of [1, 2, 3, 5, 9]) {
      expect(getNightWeather(1, n).id).toBe('clear')
    }
    // First weather night is scripted gentle Rain on Ch.1 Night 4
    expect(getNightWeather(1, 4).id).toBe('rain')
    expect(getNightWeather(1, 6).id).toBe('fog')
    expect(getNightWeather(1, 7).id).toBe('ember')

    // Forecast matches simulation weather
    expect(getGateForecast(4, 1, 2).weather.id).toBe('rain')
    expect(getGateForecast(6, 1, 3).weather.id).toBe('fog')
    expect(getGateForecast(7, 1, 3).weather.id).toBe('ember')

    // Rain: exact 15% slower on BOTH hero and enemy
    const saveClear = { ...defaultSave(), night: 1, townStage: 1 }
    const runClear = createNightRun(saveClear)
    runClear.enemies = []
    runClear.spawnQueue = []
    runClear.weather = WEATHER_DEFS.clear
    const { unit: hClear } = placeHero(runClear, 'militia', 'W', 720, 460, saveClear)
    hClear.postX = 416
    hClear.arrived = false
    const eClear = makeTestEnemy(runClear, 'goblin_moss', 'W', 100, 460, 500)
    runSteps(runClear, 10, 0.05)

    const runRain = createNightRun(saveClear)
    runRain.enemies = []
    runRain.spawnQueue = []
    runRain.weather = WEATHER_DEFS.rain
    const { unit: hRain } = placeHero(runRain, 'militia', 'W', 720, 460, saveClear)
    hRain.postX = 416
    hRain.arrived = false
    const eRain = makeTestEnemy(runRain, 'goblin_moss', 'W', 100, 460, 500)
    runSteps(runRain, 10, 0.05)

    const hDistClear = 720 - hClear.x
    const hDistRain = 720 - hRain.x
    const eDistClear = eClear.x - 100
    const eDistRain = eRain.x - 100
    expect(hDistRain / hDistClear).toBeCloseTo(0.85, 2)
    expect(eDistRain / eDistClear).toBeCloseTo(0.85, 2)

    // Fog: ranged range -20%, melee unchanged
    const fogRun = { weather: WEATHER_DEFS.fog }
    expect(getEffectiveRange(fogRun, HERO_DEFS.slinger.range)).toBe(Math.round(HERO_DEFS.slinger.range * 0.8))
    expect(getEffectiveRange(fogRun, ENEMY_DEFS.goblin_ember.range)).toBe(Math.round(ENEMY_DEFS.goblin_ember.range * 0.8))
    expect(getEffectiveRange(fogRun, HERO_DEFS.militia.range)).toBe(HERO_DEFS.militia.range)
    expect(getEffectiveRange(fogRun, HERO_DEFS.spearman.range)).toBe(HERO_DEFS.spearman.range)

    // Ember Wind: chill/freeze duration exactly 50% shorter
    const runStd = createNightRun(saveClear)
    runStd.enemies = []
    runStd.spawnQueue = []
    runStd.weather = WEATHER_DEFS.clear
    placeHero(runStd, 'spearman', 'W', 450, 460, saveClear)
    const es = makeTestEnemy(runStd, 'goblin_moss', 'W', 410, 460, 500)
    runSteps(runStd, 4, 0.05)

    const runEmber = createNightRun(saveClear)
    runEmber.enemies = []
    runEmber.spawnQueue = []
    runEmber.weather = WEATHER_DEFS.ember
    placeHero(runEmber, 'spearman', 'W', 450, 460, saveClear)
    const ee = makeTestEnemy(runEmber, 'goblin_moss', 'W', 410, 460, 500)
    runSteps(runEmber, 4, 0.05)

    expect(es.slowTimer).toBeGreaterThan(0)
    expect(ee.slowTimer).toBeGreaterThan(0)
    expect(ee.slowTimer / es.slowTimer).toBeCloseTo(0.5, 1)
  })

  it('T5b derives Rally banner text from config, maps all heroes to T12 job tags, and separates stacked enemies', () => {
    const expectedPct = Math.round((BALANCE.rallyAtkMult - 1) * 100)
    expect(COMBAT_JUICE.rallyBannerText).toContain(`+${expectedPct}% ATK`)

    const validJobs = new Set(Object.keys(HERO_JOB_DEFS))
    for (const id of HERO_IDS) {
      const job = getHeroJob(id)
      expect(validJobs.has(job.id)).toBe(true)
      expect(job.label.length).toBeGreaterThan(0)
      expect(job.icon.length).toBeGreaterThan(0)
    }

    const save = defaultSave()
    const run = createNightRun(save)
    const snap = getNightSnapshot(run)
    for (const r of snap.roster) {
      expect(validJobs.has(r.job?.id)).toBe(true)
    }

    // Two overlapping goblins in W lane separate smoothly
    run.enemies = []
    run.spawnQueue = []
    const g1 = makeTestEnemy(run, 'goblin_moss', 'W', 250, 460, 500)
    const g2 = makeTestEnemy(run, 'goblin_moss', 'W', 250, 460, 500)
    runSteps(run, 10, 0.05)
    expect(Math.hypot(g2.x - g1.x, g2.y - g1.y)).toBeGreaterThan(8)
  })

  it('T7 summon fairness: first summon guaranteed NEW, newHeroPity, worst-case math, max-rank dup refund & v4 migration', () => {
    // 1. Fresh save: first summon guaranteed NEW even with rng = 0.99
    const fresh = { ...defaultSave(), gold: 1000 }
    const fInfo = getPortalFairness(fresh)
    expect(fInfo.firstNewReady).toBe(true)
    expect(fInfo.remainingToNew).toBe(1)
    expect(fInfo.worstCaseGems).toBe(3)
    const first = rollPortal(fresh, 1, () => 0.99, 'gold')
    expect(first.ok).toBe(true)
    expect(first.pulled[0].isNew).toBe(true)
    expect(first.pulled[0].wasFirstNew).toBe(true)
    expect(first.save.hasFirstSummon).toBe(true)
    expect(first.save.newHeroPity).toBe(0)

    // 2. Hard newHeroPity guarantees an unowned hero on pull #10 after 9 forced duplicates
    let dupSave = { ...first.save, gold: 2000, newHeroPity: 0, pity: 0 }
    for (let i = 0; i < PORTAL_CONFIG.newHeroPity - 1; i++) {
      const r = rollPortal(dupSave, 1, () => 0.99, 'gold')
      expect(r.pulled[0].isNew).toBe(false)
      dupSave = r.save
    }
    expect(dupSave.newHeroPity).toBe(PORTAL_CONFIG.newHeroPity - 1)
    const fBefore = getPortalFairness(dupSave)
    expect(fBefore.remainingToNew).toBe(1)
    expect(fBefore.worstCaseGold).toBe(PORTAL_CONFIG.roll1Gold)

    const guaranteed = rollPortal(dupSave, 1, () => 0.99, 'gold')
    expect(guaranteed.pulled[0].isNew).toBe(true)
    expect(guaranteed.pulled[0].wasNewPity).toBe(true)
    expect(guaranteed.save.newHeroPity).toBe(0)

    // 3. Max-rank duplicate converts honestly to maxRankDupGold instead of dead copy
    const maxSave = {
      ...defaultSave(),
      gold: 200,
      hasFirstSummon: true,
      roster: [{ uid: 'hero_1', id: 'woodsman', rank: MAX_RANK, artifactId: null }],
    }
    // Wait: unowned heroes exist so ensure rng doesn't hit newHeroPity
    const dupMax = rollPortal({ ...maxSave, newHeroPity: 0 }, 1, () => 0.99, 'gold')
    // Pool of commons has 3 heroes; index floor(0.99 * 3) = 2 -> 'woodsman' (owned at MAX_RANK)
    expect(dupMax.pulled[0].dupRefundGold).toBe(PORTAL_CONFIG.maxRankDupGold)
    expect(dupMax.save.gold).toBe(200 - PORTAL_CONFIG.roll1Gold + PORTAL_CONFIG.maxRankDupGold)

    // 4. v3 -> v4 save migration preserves progress and initializes newHeroPity / hasFirstSummon safely
    const v3Save = {
      ...defaultSave(),
      version: 3,
      stats: { ...defaultSave().stats, summons: 5 },
    }
    delete v3Save.newHeroPity
    delete v3Save.hasFirstSummon
    const migrated = migrateSave(v3Save)
    expect(migrated.version).toBe(SAVE_VERSION)
    expect(migrated.newHeroPity).toBe(0)
    expect(migrated.hasFirstSummon).toBe(true)
  })

  it('T8: daily save-clock catch-up (no reset, rollback-safe), scout wave parity, dawn stars, hints & v4->v5 migration', () => {
    const day1 = Date.UTC(2026, 11, 10, 12, 0, 0)
    const day2 = Date.UTC(2026, 11, 11, 12, 0, 0)
    const day5 = Date.UTC(2026, 11, 14, 12, 0, 0) // 3 missed days after day1 (11,12,13)
    const dayRollback = Date.UTC(2026, 11, 8, 12, 0, 0)

    // 1. Same-day gift cannot double-claim; daily tasks track normal play
    let save = defaultSave()
    const g1 = claimDailyGift(save, day1)
    expect(g1.ok).toBe(true)
    expect(g1.reward.gold).toBe(DAILY_CONFIG.baseGold)
    expect(g1.reward.gems).toBe(DAILY_CONFIG.baseGems)
    expect(claimDailyGift(g1.save, day1).ok).toBe(false)

    save = recordDailyProgress(g1.save, {
      winNight: true,
      deployedHeroIds: ['militia', 'slinger', 'woodsman'],
      townAction: true,
    }, day1)
    const st1 = getDailyStatus(save, day1)
    expect(st1.giftClaimed).toBe(true)
    expect(st1.tasks.length).toBeLessThanOrEqual(3)
    expect(st1.tasks.every((t) => t.claimable)).toBe(true)
    const allRes = claimAllDaily(save, day1)
    expect(allRes.ok).toBe(true)
    expect(allRes.reward.claimedTaskCount).toBe(3)
    save = allRes.save
    const goldAfterDay1 = save.gold

    // 2. Next day: normal gift, tasks reset cleanly, earned gold untouched
    const st2 = getDailyStatus(save, day2)
    expect(st2.giftClaimed).toBe(false)
    expect(st2.missedDays).toBe(0)
    expect(st2.catchUpGold).toBe(0)
    expect(save.gold).toBe(goldAfterDay1)

    // 3. Skipping 3 full days grants honest catch-up bonus capped at maxCatchUpDays, never wipes progress
    const st5 = getDailyStatus(save, day5)
    expect(st5.missedDays).toBe(DAILY_CONFIG.maxCatchUpDays)
    expect(st5.catchUpGold).toBe(DAILY_CONFIG.maxCatchUpDays * DAILY_CONFIG.catchUpGoldPerMissedDay)
    expect(st5.giftGold).toBe(DAILY_CONFIG.baseGold + st5.catchUpGold)
    expect(save.gold).toBe(goldAfterDay1)

    // 4. Clock rollback cannot double-claim or farm catch-up
    const g5 = claimDailyGift(save, day5)
    expect(g5.ok).toBe(true)
    expect(g5.reward.catchUpGold).toBe(DAILY_CONFIG.maxCatchUpDays * DAILY_CONFIG.catchUpGoldPerMissedDay)
    const rolled = getDailyStatus(g5.save, dayRollback)
    expect(rolled.rolledBack).toBe(true)
    expect(claimDailyGift(g5.save, dayRollback).ok).toBe(false)

    // 5. Scout panel cross-checked verbatim against generateWaveSpec for N1, N4 (multi-gate+rain), N5 (boss)
    for (const cfg of [
      { night: 1, townStage: 1 },
      { night: 4, townStage: 2 },
      { night: 5, townStage: 3 },
    ]) {
      const testSave = { ...defaultSave(), night: cfg.night, townStage: cfg.townStage, chapter: 1 }
      const scout = getPreNightScout(testSave)
      const spec = generateWaveSpec(cfg.night, 1, cfg.townStage)
      const expectedTotal = spec.groups.reduce((s, g) => s + g.count, 0)
      expect(scout.totalEnemies).toBe(expectedTotal)
      const scoutEnemySum = scout.enemies.reduce((s, e) => s + e.count, 0)
      expect(scoutEnemySum).toBe(expectedTotal)
      const scoutGateSum = Object.values(scout.byGateCounts).reduce((s, n) => s + n, 0)
      expect(scoutGateSum).toBe(expectedTotal)
      expect(scout.hasBoss).toBe(spec.hasBoss)
      expect(scout.readinessLines.length).toBeGreaterThanOrEqual(1)
      expect(scout.readinessLines.length).toBeLessThanOrEqual(2)
    }

    // 6. Dawn stars thresholds, nearest unlock bar & defeat hint
    expect(getDawnStars(350, 350)).toBe(3)
    expect(getDawnStars(280, 350)).toBe(3)
    expect(getDawnStars(200, 350)).toBe(2)
    expect(getDawnStars(50, 350)).toBe(1)
    expect(getDawnStars(0, 350)).toBe(0)
    expect(getNearestUnlockProgress(defaultSave()).kind).toBe('stage')
    expect(getDefeatUpgradeHint({ ...defaultSave(), gold: 100 }).text.length).toBeGreaterThan(10)

    // 7. v4 -> v6 migration & skipScout toggle
    const v4 = { ...defaultSave(), version: 4 }
    delete v4.daily
    const migratedV5 = migrateSave(v4)
    expect(migratedV5.version).toBe(SAVE_VERSION)
    expect(migratedV5.daily.skipScout).toBe(false)
    expect(migratedV5.daily.tasks.deploy_heroes).toBe(0)
    expect(setSkipScout(migratedV5, true).daily.skipScout).toBe(true)
  })

  it('T8 difficulty: exact HP/loot % for Cozy/Standard/Brave, unchanged dmg/spd/count, FTUE guard, stuck rescue & v5->v6 migration', () => {
    const base = { ...defaultSave(), night: 2, townStage: 2, chapterNights: { 1: 2, 2: 1, 3: 1 }, bestNightByChapter: { 1: 1, 2: 0, 3: 0 }, stats: { ...defaultSave().stats, bestNight: 1 } }

    // 1. FTUE guard: hidden on fresh Night 1, visible on Night 2+
    expect(getPreNightScout(defaultSave()).showDifficultyUi).toBe(false)
    expect(getPreNightScout(base).showDifficultyUi).toBe(true)

    // 2. Sim enemy HP scaling exact while damage, speed & count stay identical
    const runCozy = createNightRun(setDifficulty(base, 'cozy'), () => 0.5)
    const runStd = createNightRun(setDifficulty(base, 'standard'), () => 0.5)
    const runBrave = createNightRun(setDifficulty(base, 'brave'), () => 0.5)
    expect(runCozy.totalEnemies).toBe(runStd.totalEnemies)
    expect(runBrave.totalEnemies).toBe(runStd.totalEnemies)
    for (let i = 0; i < 8; i++) {
      stepNight(runCozy, 0.05)
      stepNight(runStd, 0.05)
      stepNight(runBrave, 0.05)
    }
    expect(runStd.enemies.length).toBeGreaterThan(0)
    const eC = runCozy.enemies[0]
    const eS = runStd.enemies[0]
    const eB = runBrave.enemies[0]
    expect(eC.maxHp).toBe(Math.round(ENEMY_DEFS[eC.id].hp * eC.hpScale * DIFFICULTY_DEFS.cozy.enemyHpMult))
    expect(eB.maxHp).toBe(Math.round(ENEMY_DEFS[eB.id].hp * eB.hpScale * DIFFICULTY_DEFS.brave.enemyHpMult))
    expect(eC.dmg).toBe(eS.dmg)
    expect(eB.dmg).toBe(eS.dmg)
    expect(eC.spd).toBe(eS.spd)
    expect(eB.spd).toBe(eS.spd)

    // 3. Loot scaling: Cozy first-clear 100%, Cozy repeat 80%, Brave 125%; switching preserves unlocks/stars
    const firstCozy = getPreNightScout(setDifficulty(base, 'cozy'))
    const firstStd = getPreNightScout(setDifficulty(base, 'standard'))
    const firstBrave = getPreNightScout(setDifficulty(base, 'brave'))
    expect(firstCozy.lootMult).toBe(1.0)
    expect(firstCozy.rewardTotalGold).toBe(firstStd.rewardTotalGold)
    expect(firstBrave.lootMult).toBe(1.25)
    expect(firstBrave.rewardTotalGold).toBeGreaterThan(firstStd.rewardTotalGold)

    const repeatSave = { ...base, bestNightByChapter: { 1: 2, 2: 0, 3: 0 } }
    const repeatCozy = getPreNightScout(setDifficulty(repeatSave, 'cozy'))
    expect(repeatCozy.isRepeatNight).toBe(true)
    expect(repeatCozy.lootMult).toBe(0.8)
    expect(repeatSave.bestNightByChapter[1]).toBe(2)
    expect(setDifficulty(repeatSave, 'cozy').unlockedChapters).toEqual([1])

    // 4. Stuck-player rescue after 2 defeats on the same night (never auto-switches)
    const defeatSummary = { outcome: 'defeat', chapterId: 1, night: 2, goldEarned: 10, gemsEarned: 0, enemiesKilled: 3, bossesKilled: 0, dispatches: 2, rallyUses: 0 }
    let s = { ...base }
    s = applyNightResult(s, { summary: defeatSummary, settled: false }).save
    expect(s.nightDefeats['1:2']).toBe(1)
    expect(shouldOfferCozyRescue(s, defeatSummary)).toBe(false)
    expect(getEffectiveDifficulty(s, 1, 2)).toBe('standard')
    s = applyNightResult(s, { summary: defeatSummary, settled: false }).save
    expect(s.nightDefeats['1:2']).toBe(2)
    expect(shouldOfferCozyRescue(s, defeatSummary)).toBe(true)
    expect(getEffectiveDifficulty(s, 1, 2)).toBe('standard')

    // Dismissing marks offer shown so it never repeats for this night
    const dismissed = dismissCozyRescueOffer(s, 1, 2)
    expect(shouldOfferCozyRescue(dismissed, defeatSummary)).toBe(false)

    // Accepting applies Cozy to THAT night only and clears on dawn win
    const cozyNight = setCozyForThisNight(s, 1, 2)
    expect(getEffectiveDifficulty(cozyNight, 1, 2)).toBe('cozy')
    expect(getEffectiveDifficulty(cozyNight, 1, 3)).toBe('standard')
    const afterWin = applyNightResult(cozyNight, {
      summary: { outcome: 'dawn', chapterId: 1, night: 2, goldEarned: 80, gemsEarned: 3, enemiesKilled: 14, bossesKilled: 0, dispatches: 3, rallyUses: 1 },
      settled: false,
    }).save
    expect(afterWin.cozyNightOverride).toBeNull()
    expect(afterWin.nightDefeats['1:2']).toBeUndefined()
    expect(afterWin.difficulty).toBe('standard')

    // 5. v5 -> v6 migration
    const v5 = { ...defaultSave(), version: 5 }
    delete v5.difficulty
    delete v5.nightDefeats
    const m = migrateSave(v5)
    expect(m.version).toBe(SAVE_VERSION)
    expect(m.difficulty).toBe('standard')
    expect(m.nightDefeats).toEqual({})
  })
})
