import { describe, expect, it } from 'vitest'
import { defaultSave, migrateSave, SAVE_VERSION } from '../save.js'
import {
  assignHero, autoAssign, defenseReadiness, gatherSurge, happinessTarget,
  adjustWorkerRole, expandTown, holdFestival, incomePerMin, isTownFull, populationCap, tickTown, townsfolkCount, workerCount, workerRoles, upgradeGateCapacity, upgradeTown,
} from '../town.js'
import { createRaid, stepRaid, triggerRally } from '../raid.js'
import { rollPortal } from '../meta.js'

describe('overhaul save v7 migration', () => {
  it('preserves gold/gems/heroes/stage and adds town life fields', () => {
    const old = {
      version: 6, gold: 777, gems: 42, night: 8, townStage: 4,
      roster: [
        { uid: 'hero_1', id: 'militia', rank: 2, artifactId: null },
        { uid: 'hero_2', id: 'militia', rank: 1, artifactId: null },
        { uid: 'hero_3', id: 'pyro', rank: 1, artifactId: null },
      ],
      stats: { bestNight: 7 },
    }
    const m = migrateSave(old)
    expect(m.version).toBe(SAVE_VERSION)
    expect(m.gold).toBe(777)
    expect(m.gems).toBe(42)
    expect(m.townStage).toBe(4)
    // Unique heroes: duplicate militia collapsed into shard progress
    expect(m.roster.filter((h) => h.id === 'militia')).toHaveLength(1)
    expect(m.roster.find((h) => h.id === 'militia').shards).toBe(1)
    expect(m.resources.wood).toBeGreaterThan(0)
    expect(m.population).toBeGreaterThan(0)
    // Auto-assigned defense on unlocked gates, capacity respected
    const assigned = Object.values(m.assignments).flat()
    expect(assigned.length).toBe(2)
    for (const [g, list] of Object.entries(m.assignments)) {
      expect(list.length).toBeLessThanOrEqual(m.gateCapacity[g])
    }
  })

  it('duplicate summon becomes shards, never a second copy', () => {
    const save = { ...defaultSave(), gold: 9999, hasFirstSummon: true, newHeroPity: 0 }
    // rng 0.99 historically pulls a common duplicate of a starter in this pool;
    // regardless of which hero, roster ids must stay unique.
    let s = save
    for (let i = 0; i < 6; i++) {
      const r = rollPortal(s, 1, () => 0.99, 'gold')
      expect(r.ok).toBe(true)
      s = r.save
      const ids = s.roster.map((h) => h.id)
      expect(new Set(ids).size).toBe(ids.length)
    }
  })
})

describe('gate assignment & capacity', () => {
  it('enforces per-gate capacity and one gate per hero', () => {
    let save = { ...defaultSave(), townStage: 2 }
    save = autoAssign(save)
    expect(defenseReadiness(save).ready).toBe(true)
    const bench = save.roster.find((h) => !Object.values(save.assignments).flat().includes(h.uid))
    if (bench) {
      const full = assignHero(save, bench.uid, 'W')
      // W may or may not be full after auto-assign; capacity rule must hold either way
      if (!full.ok) expect(full.reason).toMatch(/full/)
    }
    // Moving a hero removes them from the old gate
    const hero = save.roster[0]
    const moved = assignHero(save, hero.uid, 'E')
    if (moved.ok) {
      expect(moved.save.assignments.W).not.toContain(hero.uid)
      expect(moved.save.assignments.E).toContain(hero.uid)
    }
    const locked = assignHero(save, hero.uid, 'S')
    expect(locked.ok).toBe(false)
  })

  it('capacity upgrade costs gold+wood and raises the limit', () => {
    const save = { ...defaultSave(), gold: 500 }
    const r = upgradeGateCapacity(save, 'W')
    expect(r.ok).toBe(true)
    expect(r.save.gateCapacity.W).toBe(3)
    expect(r.save.gold).toBe(500 - 120)
    expect(r.save.resources.wood).toBe(save.resources.wood - 20)
    const poor = upgradeGateCapacity({ ...defaultSave(), gold: 0 }, 'W')
    expect(poor.ok).toBe(false)
  })
})

describe('town economy', () => {
  it('happy town earns income and attracts people; hungry town loses happiness', () => {
    let save = { ...defaultSave(), population: 20, happiness: 80 }
    expect(incomePerMin(save)).toBeGreaterThan(0)
    const goldBefore = save.gold
    for (let i = 0; i < 60; i++) save = tickTown(save, 1).save
    expect(save.gold).toBeGreaterThan(goldBefore)
    const hungry = { ...defaultSave(), resources: { wood: 0, food: 0, stone: 0 }, happiness: 80 }
    expect(happinessTarget(hungry)).toBeLessThan(50)
    let miserable = { ...defaultSave(), population: 20, happiness: 20, resources: { wood: 0, food: 0, stone: 0 } }
    for (let i = 0; i < 45; i++) miserable = tickTown(miserable, 1).save
    expect(miserable.population).toBeLessThan(20)
  })

  it('festival and town upgrades spend resources', () => {
    const save = { ...defaultSave(), gold: 500 }
    const fest = holdFestival(save)
    expect(fest.ok).toBe(true)
    expect(fest.save.happiness).toBeGreaterThan(save.happiness)
    const park = upgradeTown(save, 'park')
    expect(park.ok).toBe(true)
    expect(park.save.townUpgrades.park).toBe(1)
    expect(happinessTarget(park.save)).toBeGreaterThan(happinessTarget(save))
  })

  it('gather surge brings back resources', () => {
    const save = defaultSave()
    const { save: next, gained, workers } = gatherSurge(save, () => 0.1)
    expect(workers).toBeGreaterThanOrEqual(3)
    const total = gained.wood + gained.food + gained.stone
    expect(total).toBe(workers * 6)
    expect(next.resources.wood + next.resources.food + next.resources.stone)
      .toBe(save.resources.wood + save.resources.food + save.resources.stone + total)
  })
})

describe('auto-battle raid', () => {
  function runRaid(save) {
    const run = createRaid(save, () => 0.5)
    let guard = 0
    while (!run.outcome && guard < 60 * 240) {
      stepRaid(run, 1 / 30)
      guard++
    }
    return run
  }

  it('fresh save with default defense wins Raid 1 without any deployment input', () => {
    const run = runRaid(defaultSave())
    expect(run.heroes.length).toBe(2)
    expect(run.outcome).toBe('victory')
    expect(run.kills).toBe(run.totalEnemies)
    expect(run.bounty).toBeGreaterThan(0)
  })

  it('unguarded gate gets battered and keep takes damage', () => {
    const save = { ...defaultSave(), assignments: { N: [], E: [], S: [], W: [] } }
    const run = runRaid(save)
    expect(run.outcome).toBe('defeat')
    expect(run.keepHp).toBe(0)
  })

  it('rally has a cooldown and boosts damage window', () => {
    const run = createRaid(defaultSave(), () => 0.5)
    expect(triggerRally(run)).toBe(true)
    expect(run.rallyLeft).toBeGreaterThan(0)
    expect(triggerRally(run)).toBe(false)
  })
})

describe('prototype controls', () => {
  it('hero ability fires once then cools down', async () => {
    const { createRaid, triggerAbility, setFocus, raidSnapshot } = await import('../raid.js')
    const save = defaultSave()
    const run = createRaid(save, () => 0.5)
    // spawn some enemies
    const { stepRaid } = await import('../raid.js')
    for (let i = 0; i < 90; i++) stepRaid(run, 1 / 30)
    const hero = run.heroes[0]
    hero.abilityCd = 0
    expect(triggerAbility(run, hero.heroUid)).toBe(true)
    expect(hero.abilityCd).toBeGreaterThan(0)
    expect(triggerAbility(run, hero.heroUid)).toBe(false)
    const foe = run.enemies.find((e) => !e.dead)
    if (foe) {
      setFocus(run, foe.uid)
      expect(raidSnapshot(run).focusUid).toBe(foe.uid)
      setFocus(run, null)
      expect(raidSnapshot(run).focusUid).toBeNull()
    }
    expect(raidSnapshot(run).heroes[0].ability.name).toBeTruthy()
  })
  it('specialized gatherers only bring their own resource', async () => {
    const { gatherSurge } = await import('../town.js')
    const save = { ...defaultSave(), workerRoles: { wood: 0, food: 5, stone: 0 } }
    const { gained, workers } = gatherSurge(save)
    expect(workers).toBe(5)
    expect(gained).toEqual({ wood: 0, food: 30, stone: 0 })
  })
})

describe('portrait town expansion & population cap', () => {
  it('population is hard-capped; only Expand Town raises the cap', () => {
    let save = { ...defaultSave(), population: 30, happiness: 90 }
    expect(populationCap(save)).toBe(30)
    expect(isTownFull(save)).toBe(true)
    for (let i = 0; i < 65; i++) save = tickTown(save, 1).save
    expect(save.population).toBe(30) // happy but full: nobody moves in
    const poor = expandTown({ ...save, gold: 0, resources: { wood: 0, food: 60, stone: 0 } })
    expect(poor.ok).toBe(false)
    const rich = { ...save, gold: 500, resources: { wood: 200, food: 60, stone: 100 } }
    const r = expandTown(rich)
    expect(r.ok).toBe(true)
    expect(r.save.townExpansion).toBe(1)
    expect(populationCap(r.save)).toBe(42)
    expect(r.save.gold).toBe(500 - 150)
    expect(r.save.resources.wood).toBe(200 - 60)
    expect(r.save.resources.stone).toBe(100 - 30)
    let grown = r.save
    for (let i = 0; i < 45; i++) grown = tickTown(grown, 1).save
    expect(grown.population).toBeGreaterThan(30) // newcomers again after expanding
  })

  it('v7 Houses level migrates to townExpansion, save version bumps', () => {
    const m = migrateSave({ version: 7, population: 44, townUpgrades: { houses: 2, market: 1, park: 0, walls: 0 } })
    expect(m.version).toBe(SAVE_VERSION)
    expect(m.townExpansion).toBe(2)
    expect(populationCap(m)).toBe(54)
    expect(m.townUpgrades.houses).toBeUndefined()
  })
})

describe('civilian roles & start population', () => {
  it('fresh town starts with only 10 civilians: 7 gatherers + 3 townsfolk', () => {
    const save = defaultSave()
    expect(save.population).toBe(10)
    expect(workerRoles(save)).toEqual({ wood: 2, food: 3, stone: 2 })
    expect(workerCount(save)).toBe(7)
    expect(townsfolkCount(save)).toBe(3)
  })
  it('role counts adjust within population only', () => {
    let save = defaultSave()
    for (let i = 0; i < 3; i++) save = adjustWorkerRole(save, 'wood', 1).save
    expect(workerRoles(save).wood).toBe(5)
    expect(townsfolkCount(save)).toBe(0)
    const over = adjustWorkerRole(save, 'food', 1)
    expect(over.ok).toBe(false)
    const under = adjustWorkerRole(defaultSave(), 'stone', -1)
    expect(under.ok).toBe(true)
    expect(workerRoles(under.save).stone).toBe(1)
  })
  it('migration preserves progressed population and derives roles', () => {
    const m = migrateSave({ version: 8, population: 39, workerPriority: 'wood' })
    expect(m.version).toBe(SAVE_VERSION)
    expect(m.population).toBe(39)
    expect(workerCount(m)).toBeLessThanOrEqual(39)
    expect(workerRoles(m).wood).toBeGreaterThan(workerRoles(m).stone)
    const fresh = migrateSave({ version: 8 })
    expect(fresh.population).toBe(10)
  })
})
