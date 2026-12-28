// Four Gates! — Pure headless Night combat simulation.
// React-free, Phaser-free, deterministic when supplied with a custom rng().

import {
  BALANCE,
  DAWN_HEADLINES,
  ENEMY_DEFS,
  GATES,
  GATE_KEYS,
  RALLY_QUIPS,
  WEATHER_RANGED_THRESHOLD,
  WORLD,
  generateWaveSpec,
  getDifficultyDef,
  getHeroJob,
  getNightWeather,
  getUnlockedGates,
} from './config.js'
import {
  getDifficultyLootMult,
  getEffectiveDifficulty,
  getHeroStats,
  getNightKey,
  getTownCaps,
  isRepeatNight,
} from './meta.js'

export function getEffectiveRange(run, baseRange) {
  const r = Number(baseRange) || 0
  if (r <= WEATHER_RANGED_THRESHOLD) return r
  const mult = run?.weather?.rangedRangeMult ?? 1
  return Math.round(r * mult)
}

function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay)
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v))
}

function pickFrom(list, rng) {
  if (!list || list.length === 0) return ''
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))]
}

function buildSpawnQueue(waveSpec) {
  const queue = []
  let idCounter = 1
  for (const group of waveSpec.groups) {
    const def = ENEMY_DEFS[group.enemyId]
    if (!def) continue
    for (let i = 0; i < group.count; i++) {
      const gateKey = group.gates[i % group.gates.length]
      queue.push({
        seq: idCounter++,
        enemyId: group.enemyId,
        gateKey,
        spawnTime: Number((group.delay + i * group.spacing).toFixed(3)),
        hpScale: group.hpScale || 1,
        bountyMult: group.bountyMult || 1,
        spawnAdvance: group.spawnAdvance || 0,
      })
    }
  }
  queue.sort((a, b) => a.spawnTime - b.spawnTime || a.seq - b.seq)
  return queue
}

function makeGateState(gateKey, maxGateHp, active, locked = false) {
  const cfg = GATES[gateKey]
  return {
    key: gateKey,
    label: cfg.label,
    x: cfg.x,
    y: cfg.y,
    hp: maxGateHp,
    maxHp: maxGateHp,
    active,
    locked,
    breached: false,
    hitFlash: 0,
    enemyCount: 0,
    heroCount: 0,
    bossPresent: false,
  }
}

export function createNightRun(save, rng = Math.random) {
  const chapterId = save?.chapter || 1
  const night = save?.night || 1
  const caps = getTownCaps(save)
  const townStage = Math.max(1, save?.townStage || 1)
  const unlockedGates = getUnlockedGates(townStage)
  const unlockedSet = new Set(unlockedGates)
  const waveSpec = generateWaveSpec(night, chapterId, townStage)
  const activeSet = new Set(waveSpec.gates)

  const gates = {}
  for (const key of GATE_KEYS) {
    gates[key] = makeGateState(key, caps.maxGateHp, activeSet.has(key), !unlockedSet.has(key))
  }

  const roster = (save?.roster || [])
    .map((h) => {
      const stats = getHeroStats(save, h)
      if (!stats) return null
      return {
        uid: h.uid,
        id: h.id,
        name: stats.name,
        rarity: stats.rarity,
        role: stats.role,
        rank: stats.rank,
        artifactId: stats.artifactId,
        supply: stats.supply,
        maxHp: stats.maxHp,
        woundedCooldown: stats.woundedCooldown,
        stats,
        state: 'ready', // ready | deployed | wounded
        cooldown: 0,
        gateKey: null,
      }
    })
    .filter(Boolean)

  const spawnQueue = buildSpawnQueue(waveSpec)
  const difficultyId = getEffectiveDifficulty(save, chapterId, night)
  const difficultyDef = getDifficultyDef(difficultyId)
  const repeatNight = isRepeatNight(save, chapterId, night)
  const lootMult = getDifficultyLootMult(difficultyId, repeatNight)

  return {
    phase: 'night', // night | dawn | defeat
    chapterId,
    night,
    townStage,
    unlockedGates,
    waveSpec,
    weather: getNightWeather(chapterId, night, waveSpec),
    difficulty: difficultyId,
    difficultyDef,
    isRepeatNight: repeatNight,
    lootMult,
    caps,
    rng,
    time: 0,
    hitStopTimer: 0,
    hitStopCooldown: 0,
    speed: 1,
    paused: false,
    keepHp: caps.maxKeepHp,
    maxKeepHp: caps.maxKeepHp,
    keepHitFlash: 0,
    supply: Math.round(caps.maxSupply * BALANCE.startSupplyRatio),
    maxSupply: caps.maxSupply,
    supplyRegen: caps.supplyRegen,
    rallyCharge: BALANCE.rallyStartCharge,
    rallyTimer: 0,
    gates,
    roster,
    heroes: [],
    enemies: [],
    projectiles: [],
    spawnQueue,
    totalEnemies: spawnQueue.length,
    enemiesSpawned: 0,
    enemiesKilled: 0,
    bossesKilled: 0,
    bountyGold: 0,
    dispatches: 0,
    deployedHeroIds: [],
    rallyUses: 0,
    nextEntityId: 1,
    lastHudTime: -1,
    hudDirty: true,
    summary: null,
    settled: false,
  }
}

export function dispatchHero(run, heroUid, gateKey) {
  if (!run || run.phase !== 'night') return { ok: false, reason: 'Night is not active' }
  if (!GATES[gateKey]) return { ok: false, reason: 'Invalid gate' }
  if (run.gates[gateKey]?.locked) return { ok: false, reason: 'Gate locked — upgrade your town stage' }

  const slot = run.roster.find((h) => h.uid === heroUid)
  if (!slot) return { ok: false, reason: 'Hero not found' }
  if (slot.state === 'deployed') return { ok: false, reason: 'Hero is already deployed' }
  if (slot.state === 'wounded') return { ok: false, reason: `Recovering (${slot.cooldown.toFixed(1)}s)` }
  if (run.supply < slot.supply) return { ok: false, reason: 'Not enough Supply' }

  run.supply -= slot.supply
  slot.state = 'deployed'
  slot.gateKey = gateKey
  slot.cooldown = 0
  run.dispatches += 1
  if (!run.deployedHeroIds) run.deployedHeroIds = []
  if (!run.deployedHeroIds.includes(slot.id)) {
    run.deployedHeroIds.push(slot.id)
  }

  const gateCfg = GATES[gateKey]
  const onGateCount = run.heroes.filter((h) => h.gateKey === gateKey).length
  const lateralOffset = ((onGateCount % 3) - 1) * 28 * (onGateCount >= 3 ? 0.8 : 1)
  const depthOffset = Math.floor(onGateCount / 3) * 28

  // Position heroes along gate exterior facing outward (vertical spread on E/W, horizontal on N/S)
  const postX = gateCfg.postX + gateCfg.outX * depthOffset + (gateCfg.dx === 0 ? lateralOffset : 0)
  const postY = gateCfg.postY + gateCfg.outY * depthOffset + (gateCfg.dy === 0 ? lateralOffset : 0)

  const unit = {
    entityId: `h_${run.nextEntityId++}`,
    uid: slot.uid,
    id: slot.id,
    name: slot.name,
    rank: slot.rank,
    gateKey,
    x: WORLD.CX,
    y: WORLD.CY,
    postX,
    postY,
    facing: gateCfg.outX < 0 ? -1 : 1,
    hp: slot.maxHp,
    maxHp: slot.maxHp,
    stats: slot.stats,
    attackTimer: 0.1,
    healTimer: slot.stats.healCd ? slot.stats.healCd * 0.5 : 0,
    attackCount: 0,
    shieldTimer: 0,
    hitFlash: 0,
    anim: 'walk',
    animTimer: 0,
    arrived: false,
  }

  run.heroes.push(unit)
  run.hudDirty = true

  return {
    ok: true,
    hero: unit,
    events: [
      { type: 'fx', fxKey: 'summon_rise', x: unit.x, y: unit.y, scale: 0.8 },
      { type: 'sfx', sfxKey: 'deploy' },
      { type: 'unitAnim', kind: 'hero', uid: unit.entityId, anim: 'walk' },
    ],
  }
}

export function triggerRallyHorn(run) {
  if (!run || run.phase !== 'night') return { ok: false, reason: 'Night is not active', events: [] }
  if (run.rallyCharge < BALANCE.rallyChargeMax) {
    return { ok: false, reason: 'Rally Horn not charged', events: [] }
  }

  run.rallyCharge = 0
  run.rallyTimer = BALANCE.rallyDuration
  run.rallyUses += 1
  run.hudDirty = true

  const events = [
    { type: 'sfx', sfxKey: 'horn' },
    { type: 'shake', trauma: 0.42 },
    { type: 'quip', text: pickFrom(RALLY_QUIPS, run.rng) },
    { type: 'fx', fxKey: 'collect_burst', x: WORLD.CX, y: WORLD.CY - 20, scale: 1.2 },
  ]

  // Immediate morale heal burst (15% Max HP) to all active heroes on the field
  for (const h of run.heroes) {
    if (h.hp <= 0) continue
    const healAmt = Math.round(h.maxHp * 0.15)
    h.hp = Math.min(h.maxHp, h.hp + healAmt)
    events.push({ type: 'fx', fxKey: 'healing_bloom', x: h.x, y: h.y, scale: 0.65 })
    events.push({ type: 'damageText', x: h.x, y: h.y - 26, amount: healAmt, heal: true })
  }

  return { ok: true, duration: BALANCE.rallyDuration, events }
}

function spawnEnemy(run, enemyId, gateKey, hpScale = 1, bountyMult = 1, customPos = null, spawnAdvance = 0) {
  const def = ENEMY_DEFS[enemyId]
  const gateCfg = GATES[gateKey]
  if (!def || !gateCfg) return null

  // Onboarding nights: start partway down the road (config spawnAdvance, px)
  // so first contact happens in seconds instead of after a long empty walk.
  const advance = Math.max(0, Math.min(spawnAdvance || 0, gateCfg.laneLength - 60))
  const spread = (run.rng() - 0.5) * 44
  const x = customPos ? customPos.x : gateCfg.spawnX + gateCfg.dx * advance + (gateCfg.dx === 0 ? spread : 0)
  const y = customPos ? customPos.y : gateCfg.spawnY + gateCfg.dy * advance + (gateCfg.dy === 0 ? spread : 0)

  const diffHpMult = run?.difficultyDef?.enemyHpMult ?? 1
  const maxHp = Math.max(1, Math.round(def.hp * hpScale * diffHpMult))
  const dmg = Math.max(1, Math.round(def.dmg * (1 + (hpScale - 1) * 0.25)))

  const enemy = {
    entityId: `e_${run.nextEntityId++}`,
    id: def.id,
    name: def.name,
    gateKey,
    def,
    x,
    y,
    facing: gateCfg.dx < 0 ? -1 : 1,
    hp: maxHp,
    maxHp,
    dmg,
    rate: def.rate,
    spd: def.spd,
    range: def.range,
    armor: def.armor || 0,
    bounty: Math.max(1, Math.round(def.bounty * bountyMult)),
    bountyMult,
    hpScale,
    isSlime: Boolean(def.isSlime),
    isBoss: Boolean(def.isBoss),
    tall: Boolean(def.tall),
    attackTimer: 0.35,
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

  run.enemies.push(enemy)
  return enemy
}

function applyDamageToEnemy(run, enemy, rawDmg, opts, events) {
  if (!enemy || enemy.hp <= 0) return 0

  const isMagic = Boolean(opts.magic)
  const armorPierce = Boolean(opts.armorPierce)
  const slimeBonus = enemy.isSlime && opts.slimeDmgMult ? opts.slimeDmgMult : 1
  const armorMult = isMagic || armorPierce ? 1 : 1 - (enemy.armor || 0)

  let finalDmg = Math.max(1, Math.round(rawDmg * slimeBonus * armorMult))
  if (opts.crit) {
    finalDmg = Math.max(1, Math.round(finalDmg * (opts.critMult || 1.8)))
  }

  enemy.hp -= finalDmg
  enemy.hitFlash = 0.14

  events.push({
    type: 'damageText',
    kind: 'enemy',
    uid: enemy.entityId,
    gateKey: enemy.gateKey,
    x: enemy.x + (run.rng() - 0.5) * 14,
    y: enemy.y - (enemy.tall ? 44 : 26),
    amount: finalDmg,
    crit: Boolean(opts.crit),
    resist: !isMagic && !armorPierce && enemy.armor > 0,
    color: opts.color || (opts.crit ? '#ffd54a' : isMagic ? '#7dc0ef' : '#fff7e8'),
  })

  const frostMult = run.weather?.frostDurationMult ?? 1
  if (opts.slow && opts.slow > 0) {
    if (opts.slow >= enemy.slowFactor || enemy.slowTimer <= 0) {
      enemy.slowFactor = opts.slow
    }
    enemy.slowTimer = Math.max(enemy.slowTimer, (opts.slowDur || 2.0) * frostMult)
  }

  if (opts.freezeDur && opts.freezeDur > 0) {
    enemy.freezeTimer = Math.max(enemy.freezeTimer, opts.freezeDur * frostMult)
    events.push({ type: 'fx', fxKey: 'ice_spikes', x: enemy.x, y: enemy.y, scale: 0.72 })
  }

  if (opts.burnDps && opts.burnDps > 0) {
    enemy.burnDps = Math.max(enemy.burnDps, opts.burnDps)
    enemy.burnTimer = Math.max(enemy.burnTimer, opts.burnDur || 3.0)
  }

  if (opts.knockback && opts.knockback > 0 && !enemy.isBoss) {
    const gateCfg = GATES[enemy.gateKey]
    enemy.x += gateCfg.outX * opts.knockback
    enemy.y += gateCfg.outY * opts.knockback
    // Clamp gently so knockback never pushes past spawn line
    if (enemy.gateKey === 'W') enemy.x = Math.max(gateCfg.spawnX, enemy.x)
    if (enemy.gateKey === 'E') enemy.x = Math.min(gateCfg.spawnX, enemy.x)
    if (enemy.gateKey === 'N') enemy.y = Math.max(gateCfg.spawnY, enemy.y)
    if (enemy.gateKey === 'S') enemy.y = Math.min(gateCfg.spawnY, enemy.y)
  }

  // King Slime 50% HP split mechanic
  if (
    enemy.def.splitAt > 0 &&
    !enemy.hasSplit &&
    enemy.hp > 0 &&
    enemy.hp <= enemy.maxHp * enemy.def.splitAt
  ) {
    enemy.hasSplit = true
    const childIds = []
    const gateCfg = GATES[enemy.gateKey]
    const count = enemy.def.splitCount || 2
    for (let i = 0; i < count; i++) {
      const offset = (i === 0 ? -1 : 1) * 26
      const cx = enemy.x + (gateCfg.dx === 0 ? offset : 0)
      const cy = enemy.y + (gateCfg.dy === 0 ? offset : 0)
      const child = spawnEnemy(
        run,
        enemy.def.splitEnemyId || 'slime_green',
        enemy.gateKey,
        Math.max(1, enemy.hpScale * 0.65),
        enemy.bountyMult,
        { x: cx, y: cy },
      )
      if (child) {
        child.passedGate = enemy.passedGate
        childIds.push(child.entityId)
      }
    }
    run.totalEnemies += childIds.length
    events.push({ type: 'fx', fxKey: 'poof', x: enemy.x, y: enemy.y, scale: 1.1 })
    events.push({ type: 'fx', fxKey: 'acid_splash', x: enemy.x, y: enemy.y, scale: 1.15 })
    events.push({ type: 'sfx', sfxKey: 'slime' })
    events.push({ type: 'shake', trauma: 0.45 })
    events.push({ type: 'bossSplit', parentUid: enemy.entityId, x: enemy.x, y: enemy.y, children: childIds })
    run.hudDirty = true
  }

  if (enemy.hp <= 0) {
    handleEnemyDeath(run, enemy, events)
  }

  return finalDmg
}

function handleEnemyDeath(run, enemy, events) {
  run.enemiesKilled += 1
  if (enemy.isBoss) run.bossesKilled += 1
  run.bountyGold += enemy.bounty
  run.rallyCharge = clamp(
    run.rallyCharge + (enemy.isBoss ? BALANCE.rallyChargePerKill * 3 : BALANCE.rallyChargePerKill),
    0,
    BALANCE.rallyChargeMax,
  )
  run.hudDirty = true

  events.push({ type: 'unitAnim', kind: 'enemy', uid: enemy.entityId, anim: 'death' })
  events.push({
    type: 'kill',
    uid: enemy.entityId,
    x: enemy.x,
    y: enemy.y,
    bounty: enemy.bounty,
    isBoss: Boolean(enemy.isBoss),
    isSlime: Boolean(enemy.isSlime),
    gateKey: enemy.gateKey,
  })
  events.push({ type: 'fx', fxKey: enemy.isSlime ? 'acid_splash' : 'poof', x: enemy.x, y: enemy.y, scale: enemy.isBoss ? 1.35 : 0.72 })
  events.push({ type: 'sfx', sfxKey: enemy.isSlime ? 'slime' : 'goblin_hit' })

  if (enemy.isBoss) {
    const hs = Math.min(BALANCE.hitStopMax || 0.07, BALANCE.hitStopBoss || 0.068)
    events.push({ type: 'shake', trauma: 0.65 })
    events.push({ type: 'hitStop', duration: hs })
    run.hitStopTimer = Math.max(run.hitStopTimer, hs)
    run.hitStopCooldown = BALANCE.hitStopCooldown || 0.16
  } else if ((run.hitStopCooldown || 0) <= 0) {
    const hs = Math.min(BALANCE.hitStopMax || 0.07, BALANCE.hitStopKill || 0.046)
    events.push({ type: 'hitStop', duration: hs })
    run.hitStopTimer = Math.max(run.hitStopTimer, hs)
    run.hitStopCooldown = BALANCE.hitStopCooldown || 0.16
  }
}

function applyDamageToHero(run, hero, rawDmg, events) {
  if (!hero || hero.hp <= 0) return 0
  const mult = hero.shieldTimer > 0 ? hero.stats.shieldMult || 0.6 : 1
  const dmg = Math.max(1, Math.round(rawDmg * mult))
  hero.hp -= dmg
  hero.hitFlash = 0.14

  events.push({
    type: 'damageText',
    kind: 'hero',
    uid: hero.entityId,
    gateKey: hero.gateKey,
    x: hero.x + (run.rng() - 0.5) * 10,
    y: hero.y - 30,
    amount: dmg,
    color: hero.shieldTimer > 0 ? '#a8d5f5' : '#ff9478',
  })

  if (hero.shieldTimer > 0) {
    events.push({ type: 'fx', fxKey: 'shield_block', x: hero.x, y: hero.y, scale: 0.65 })
  }

  if (hero.hp <= 0) {
    hero.hp = 0
    hero.anim = 'death'
    const slot = run.roster.find((r) => r.uid === hero.uid)
    if (slot) {
      slot.state = 'wounded'
      slot.cooldown = slot.woundedCooldown
      slot.gateKey = null
    }
    events.push({ type: 'unitAnim', kind: 'hero', uid: hero.entityId, anim: 'death' })
    events.push({ type: 'fx', fxKey: 'poof', x: hero.x, y: hero.y, scale: 0.85 })
    run.hudDirty = true
  }
  return dmg
}

function findHeroTarget(run, hero) {
  // Prioritize enemies in the hero's assigned gate first; fall back to any close enemy breaching the keep
  let best = null
  let bestDist = Infinity
  for (const e of run.enemies) {
    if (e.hp <= 0) continue
    const d = dist(hero.x, hero.y, e.x, e.y)
    const gatePriority = e.gateKey === hero.gateKey ? 0 : 120
    const score = d + gatePriority
    if (score < bestDist) {
      bestDist = score
      best = e
    }
  }
  return best
}

function performHeroAttack(run, hero, target, events) {
  const s = hero.stats
  hero.attackCount += 1
  hero.anim = 'attack'
  hero.animTimer = 0.28
  hero.facing = target.x < hero.x ? -1 : 1

  const rallyAtk = run.rallyTimer > 0 ? BALANCE.rallyAtkMult : 1
  const dmg = Math.round(s.dmg * rallyAtk)

  events.push({ type: 'unitAnim', kind: 'hero', uid: hero.entityId, anim: 'attack' })
  events.push({ type: 'sfx', sfxKey: s.sfxKey })

  // Militia buckler guard every Nth attack
  if (s.shieldEvery > 0 && hero.attackCount % s.shieldEvery === 0) {
    hero.shieldTimer = s.shieldDur
    events.push({ type: 'fx', fxKey: 'shield_block', x: hero.x, y: hero.y, scale: 0.8 })
  }

  // Paladin / Sun Knight self-heal on swing
  if (s.selfHeal > 0 && hero.hp > 0 && hero.hp < hero.maxHp) {
    const healed = Math.min(hero.maxHp - hero.hp, s.selfHeal)
    hero.hp += healed
    events.push({ type: 'damageText', x: hero.x, y: hero.y - 30, amount: healed, heal: true })
  }

  // Storm Bow chain lightning (instant arc or lightning projectile)
  if (s.chain && s.chain > 1) {
    const visited = new Set([target.entityId])
    let cur = target
    let curDmg = dmg
    events.push({
      type: 'fx',
      fxKey: s.fxKey,
      x: hero.x,
      y: hero.y - 12,
      targetX: cur.x,
      targetY: cur.y - 12,
    })
    for (let bounce = 0; bounce < s.chain; bounce++) {
      events.push({ type: 'fx', fxKey: s.hitFxKey, x: cur.x, y: cur.y - 8, scale: 0.72 })
      applyDamageToEnemy(
        run,
        cur,
        curDmg,
        { magic: s.magic, armorPierce: s.armorPierce, slimeDmgMult: s.slimeDmgMult, color: '#f2d36b' },
        events,
      )
      if (bounce + 1 >= s.chain) break
      let nextTarget = null
      let nextDist = 165
      for (const cand of run.enemies) {
        if (cand.hp <= 0 || visited.has(cand.entityId)) continue
        const d = dist(cur.x, cur.y, cand.x, cand.y)
        if (d < nextDist) {
          nextDist = d
          nextTarget = cand
        }
      }
      if (!nextTarget) break
      visited.add(nextTarget.entityId)
      events.push({
        type: 'fx',
        fxKey: s.fxKey,
        x: cur.x,
        y: cur.y - 10,
        targetX: nextTarget.x,
        targetY: nextTarget.y - 10,
      })
      cur = nextTarget
      curDmg = Math.max(1, Math.round(curDmg * (s.chainMult || 0.72)))
    }
    return
  }

  // Ranged projectile heroes (Archer, Pyromancer, Cleric, Frost Mage, Dragon Tamer)
  if (s.projectile) {
    const isFreezeCast = s.freezeEvery > 0 && hero.attackCount % s.freezeEvery === 0
    const isMeteorCast = s.meteorEvery > 0 && hero.attackCount % s.meteorEvery === 0
    const isCrit = s.critChance > 0 && run.rng() < s.critChance
    run.projectiles.push({
      id: `p_${run.nextEntityId++}`,
      from: 'hero',
      heroId: s.id,
      x: hero.x,
      y: hero.y - 12,
      targetX: target.x,
      targetY: target.y - 8,
      targetEntityId: target.entityId,
      speed: s.projectileSpeed || 360,
      color: s.projectileColor || '#f2d36b',
      dmg: isMeteorCast ? Math.round(dmg * (s.meteorMult || 1.85)) : dmg,
      magic: s.magic,
      armorPierce: s.armorPierce,
      slimeDmgMult: s.slimeDmgMult,
      crit: isCrit,
      critMult: s.critMult || 1.8,
      splash: isMeteorCast ? s.meteorRadius || 112 : s.splash || 0,
      slow: s.slow || 0,
      slowDur: s.slowDur || 0,
      freezeDur: isFreezeCast ? s.freezeDur || 1.4 : 0,
      burnDps: s.burnDps || 0,
      burnDur: s.burnDur || 0,
      fxKey: isMeteorCast ? 'meteor' : isFreezeCast ? 'frost_nova' : s.fxKey,
      hitFxKey: isMeteorCast ? 'meteor' : isCrit ? s.hitFxKey : s.hitFxKey,
      isMeteor: isMeteorCast,
      isFreezeCast,
    })
    return
  }

  // Melee heroes (Militia, Woodsman, Pike Guard, Paladin, Sun Knight)
  if (s.splash > 0) {
    const hitList = run.enemies
      .filter((e) => e.hp > 0 && dist(target.x, target.y, e.x, e.y) <= s.splash)
      .sort((a, b) => dist(target.x, target.y, a.x, a.y) - dist(target.x, target.y, b.x, b.y))
      .slice(0, s.cleaveCount || 5)

    events.push({ type: 'fx', fxKey: s.fxKey, x: target.x, y: target.y, scale: s.tall ? 1.15 : 0.9 })
    if (s.id === 'sunknight') {
      events.push({ type: 'fx', fxKey: s.hitFxKey, x: hero.x, y: hero.y, scale: 1.0 })
      events.push({ type: 'shake', trauma: 0.25 })
    } else if (s.id === 'paladin') {
      events.push({ type: 'fx', fxKey: s.hitFxKey, x: target.x, y: target.y, scale: 0.8 })
    }

    for (const enemy of hitList) {
      applyDamageToEnemy(
        run,
        enemy,
        dmg,
        {
          magic: s.magic,
          armorPierce: s.armorPierce,
          slimeDmgMult: s.slimeDmgMult,
          slow: s.slow,
          slowDur: s.slowDur,
          knockback: s.knockback,
        },
        events,
      )
    }
  } else {
    events.push({ type: 'fx', fxKey: s.fxKey, x: target.x, y: target.y, scale: 0.72 })
    applyDamageToEnemy(
      run,
      target,
      dmg,
      {
        magic: s.magic,
        armorPierce: s.armorPierce,
        slimeDmgMult: s.slimeDmgMult,
        slow: s.slow,
        slowDur: s.slowDur,
        knockback: s.knockback,
      },
      events,
    )
  }
}

function resolveProjectileHit(run, proj, events) {
  if (proj.from === 'hero') {
    if (proj.splash > 0) {
      events.push({
        type: 'fx',
        fxKey: proj.isMeteor ? 'meteor' : proj.hitFxKey || proj.fxKey,
        x: proj.targetX,
        y: proj.targetY,
        scale: proj.isMeteor ? 1.35 : proj.splash >= 85 ? 1.15 : 0.9,
      })
      if (proj.isFreezeCast) {
        events.push({ type: 'fx', fxKey: 'frost_nova', x: proj.targetX, y: proj.targetY, scale: 1.05 })
      }
      if (proj.isMeteor) {
        events.push({ type: 'shake', trauma: 0.55 })
        events.push({ type: 'hitStop', duration: BALANCE.hitStopBoss })
        run.hitStopTimer = Math.max(run.hitStopTimer, BALANCE.hitStopBoss)
      }
      const victims = run.enemies.filter(
        (e) => e.hp > 0 && dist(proj.targetX, proj.targetY, e.x, e.y) <= proj.splash,
      )
      for (const e of victims) {
        applyDamageToEnemy(
          run,
          e,
          proj.dmg,
          {
            magic: proj.magic,
            armorPierce: proj.armorPierce,
            slimeDmgMult: proj.slimeDmgMult,
            slow: proj.slow,
            slowDur: proj.slowDur,
            freezeDur: proj.freezeDur,
            burnDps: proj.burnDps,
            burnDur: proj.burnDur,
          },
          events,
        )
      }
    } else {
      const target =
        run.enemies.find((e) => e.entityId === proj.targetEntityId && e.hp > 0) ||
        run.enemies.find((e) => e.hp > 0 && dist(proj.targetX, proj.targetY, e.x, e.y) <= 38)
      if (target) {
        events.push({
          type: 'fx',
          fxKey: proj.crit ? proj.hitFxKey : proj.fxKey,
          x: target.x,
          y: target.y,
          scale: proj.crit ? 0.95 : 0.7,
        })
        if (proj.crit) {
          events.push({ type: 'hitStop', duration: BALANCE.hitStopCrit })
          run.hitStopTimer = Math.max(run.hitStopTimer, BALANCE.hitStopCrit)
        }
        applyDamageToEnemy(
          run,
          target,
          proj.dmg,
          {
            magic: proj.magic,
            armorPierce: proj.armorPierce,
            slimeDmgMult: proj.slimeDmgMult,
            crit: proj.crit,
            critMult: proj.critMult,
          },
          events,
        )
      }
    }
    return
  }

  // Enemy projectile (Goblin Bomber firecracker)
  events.push({ type: 'fx', fxKey: 'small_explosion', x: proj.targetX, y: proj.targetY, scale: 0.72 })
  events.push({ type: 'sfx', sfxKey: 'fire' })

  if (proj.targetType === 'hero') {
    const victims = run.heroes.filter(
      (h) => h.hp > 0 && dist(proj.targetX, proj.targetY, h.x, h.y) <= (proj.splash || 38),
    )
    for (const h of victims) applyDamageToHero(run, h, proj.dmg, events)
  } else if (proj.targetType === 'gate') {
    damageGate(run, proj.gateKey, proj.dmg, events)
  } else if (proj.targetType === 'keep') {
    damageKeep(run, proj.dmg, events)
  }
}

function damageGate(run, gateKey, dmg, events) {
  const gate = run.gates[gateKey]
  if (!gate || gate.hp <= 0) return
  gate.hp = Math.max(0, gate.hp - dmg)
  gate.hitFlash = 0.2
  run.hudDirty = true
  const breached = gate.hp === 0 && !gate.breached
  events.push({ type: 'sfx', sfxKey: 'gate_hit' })
  events.push({ type: 'gateHit', gateKey, x: gate.x, y: gate.y, dmg, breached })
  events.push({ type: 'damageText', x: gate.x, y: gate.y - 26, amount: dmg, color: '#ffad73' })
  if (breached) {
    gate.breached = true
    events.push({ type: 'fx', fxKey: 'quake', x: gate.x, y: gate.y, scale: 1.0 })
    events.push({ type: 'shake', trauma: 0.65 })
  }
}

function damageKeep(run, dmg, events) {
  if (run.keepHp <= 0) return
  run.keepHp = Math.max(0, run.keepHp - dmg)
  run.keepHitFlash = 0.24
  run.hudDirty = true
  events.push({ type: 'sfx', sfxKey: 'gate_hit' })
  events.push({ type: 'shake', trauma: 0.38 })
  events.push({ type: 'damageText', x: WORLD.CX, y: WORLD.CY - 48, amount: dmg, color: '#ff7066' })
}

function finishNight(run, phase, events) {
  if (run.phase !== 'night') return
  run.phase = phase
  run.hudDirty = true

  if (phase === 'dawn') {
    const lootMult = run.lootMult ?? 1
    const goldEarned = Math.round((run.bountyGold + run.waveSpec.clearBonus) * run.caps.dawnGoldMult * lootMult)
    const gemsEarned = BALANCE.dawnBaseGems + (run.waveSpec.hasBoss ? BALANCE.dawnBossBonusGems : 0)
    run.summary = {
      outcome: 'dawn',
      chapterId: run.chapterId,
      night: run.night,
      difficulty: run.difficulty || 'standard',
      enemyHpMult: run.difficultyDef?.enemyHpMult ?? 1,
      lootMult,
      isRepeatNight: Boolean(run.isRepeatNight),
      goldEarned,
      gemsEarned,
      bountyGold: run.bountyGold,
      clearBonus: run.waveSpec.clearBonus,
      enemiesKilled: run.enemiesKilled,
      bossesKilled: run.bossesKilled,
      dispatches: run.dispatches,
      deployedHeroIds: [...(run.deployedHeroIds || [])],
      rallyUses: run.rallyUses,
      keepHpLeft: run.keepHp,
      maxKeepHp: run.maxKeepHp,
      headline: pickFrom(DAWN_HEADLINES, run.rng),
    }
    events.push({ type: 'sfx', sfxKey: 'dawn' })
    events.push({ type: 'fx', fxKey: 'collect_burst', x: WORLD.CX, y: WORLD.CY - 30, scale: 1.3 })
  } else {
    const lootMult = run.lootMult ?? 1
    const goldEarned = Math.round(run.bountyGold * BALANCE.defeatConsolationGoldRatio * lootMult)
    run.summary = {
      outcome: 'defeat',
      chapterId: run.chapterId,
      night: run.night,
      difficulty: run.difficulty || 'standard',
      enemyHpMult: run.difficultyDef?.enemyHpMult ?? 1,
      lootMult,
      isRepeatNight: Boolean(run.isRepeatNight),
      goldEarned,
      gemsEarned: 0,
      bountyGold: run.bountyGold,
      clearBonus: 0,
      enemiesKilled: run.enemiesKilled,
      bossesKilled: run.bossesKilled,
      dispatches: run.dispatches,
      deployedHeroIds: [...(run.deployedHeroIds || [])],
      rallyUses: run.rallyUses,
      keepHpLeft: 0,
      maxKeepHp: run.maxKeepHp,
      headline: 'The goblins raided the cookie jar. Regroup and try again!',
    }
    events.push({ type: 'sfx', sfxKey: 'defeat' })
    events.push({ type: 'shake', trauma: 0.75 })
  }

  events.push({ type: 'phase', phase, summary: run.summary })
}

export function stepNight(run, rawDt) {
  const events = []
  if (!run || run.phase !== 'night' || run.paused) {
    return { events, hudChanged: false, snapshot: getNightSnapshot(run) }
  }

  const dtBase = clamp(Number(rawDt) || 0, 0, 0.1)
  if (dtBase <= 0) {
    return { events, hudChanged: false, snapshot: getNightSnapshot(run) }
  }

  if (run.hitStopCooldown > 0) {
    run.hitStopCooldown = Math.max(0, run.hitStopCooldown - dtBase)
  }

  // Real-time safe hit-stop pause (counts down in real dt so combat always resumes cleanly)
  if (run.hitStopTimer > 0) {
    run.hitStopTimer = Math.max(0, run.hitStopTimer - dtBase)
    return { events, hudChanged: false, snapshot: getNightSnapshot(run) }
  }

  const dt = dtBase * (run.speed === 2 ? 2 : 1)
  run.time += dt

  // Supply & Rally charge regeneration
  const prevSupplyInt = Math.floor(run.supply)
  run.supply = Math.min(run.maxSupply, run.supply + run.supplyRegen * dt)
  if (Math.floor(run.supply) !== prevSupplyInt) run.hudDirty = true

  const prevRallyReady = run.rallyCharge >= BALANCE.rallyChargeMax
  run.rallyCharge = Math.min(BALANCE.rallyChargeMax, run.rallyCharge + BALANCE.rallyChargePerSec * dt)
  if (!prevRallyReady && run.rallyCharge >= BALANCE.rallyChargeMax) run.hudDirty = true

  if (run.rallyTimer > 0) {
    run.rallyTimer = Math.max(0, run.rallyTimer - dt)
    if (run.rallyTimer === 0) run.hudDirty = true
  }

  // Visual flash decays
  if (run.keepHitFlash > 0) run.keepHitFlash = Math.max(0, run.keepHitFlash - dt)
  for (const key of GATE_KEYS) {
    if (run.gates[key].hitFlash > 0) run.gates[key].hitFlash = Math.max(0, run.gates[key].hitFlash - dt)
  }

  // Wounded hero retreat cooldowns
  for (const slot of run.roster) {
    if (slot.state === 'wounded') {
      slot.cooldown = Math.max(0, slot.cooldown - dt)
      if (slot.cooldown === 0) {
        slot.state = 'ready'
        run.hudDirty = true
      }
    }
  }

  // Spawn enemies from queue
  while (run.spawnQueue.length > 0 && run.spawnQueue[0].spawnTime <= run.time) {
    const next = run.spawnQueue.shift()
    const enemy = spawnEnemy(run, next.enemyId, next.gateKey, next.hpScale, next.bountyMult, null, next.spawnAdvance)
    if (enemy) {
      run.enemiesSpawned += 1
      run.hudDirty = true
      if (enemy.isBoss) {
        events.push({ type: 'sfx', sfxKey: 'boss_slam' })
        events.push({ type: 'shake', trauma: 0.4 })
        events.push({ type: 'quip', text: `${enemy.name} approaches the ${GATES[enemy.gateKey].label}!` })
      }
    }
  }

  // Update active heroes
  for (const hero of run.heroes) {
    if (hero.hp <= 0) continue
    if (hero.hitFlash > 0) hero.hitFlash = Math.max(0, hero.hitFlash - dt)
    if (hero.shieldTimer > 0) hero.shieldTimer = Math.max(0, hero.shieldTimer - dt)
    if (hero.animTimer > 0) {
      hero.animTimer = Math.max(0, hero.animTimer - dt)
      if (hero.animTimer === 0) hero.anim = 'idle'
    }

    const rallySpd = run.rallyTimer > 0 ? BALANCE.rallySpeedMult : 1

    // Cleric periodic AoE heal bloom
    if (hero.stats.heal > 0) {
      hero.healTimer -= dt
      if (hero.healTimer <= 0) {
        const injured = run.heroes.filter(
          (a) => a.hp > 0 && a.hp < a.maxHp && dist(hero.x, hero.y, a.x, a.y) <= (hero.stats.healRadius || 140),
        )
        if (injured.length > 0) {
          hero.healTimer = hero.stats.healCd || 3.2
          events.push({ type: 'fx', fxKey: 'heal_aoe', x: hero.x, y: hero.y, scale: 0.9 })
          events.push({ type: 'sfx', sfxKey: 'heal' })
          for (const ally of injured) {
            const healed = Math.min(ally.maxHp - ally.hp, hero.stats.heal)
            ally.hp += healed
            events.push({ type: 'fx', fxKey: 'healing_bloom', x: ally.x, y: ally.y, scale: 0.65 })
            events.push({ type: 'damageText', x: ally.x, y: ally.y - 26, amount: healed, heal: true })
          }
        } else {
          hero.healTimer = 0.5
        }
      }
    }

    const target = findHeroTarget(run, hero)
    const heroRange = getEffectiveRange(run, hero.stats.range)
    const inRange = target && dist(hero.x, hero.y, target.x, target.y) <= heroRange

    if (inRange) {
      hero.arrived = true
      hero.attackTimer -= dt
      if (hero.attackTimer <= 0) {
        hero.attackTimer = 1 / (hero.stats.rate * rallySpd)
        performHeroAttack(run, hero, target, events)
      } else if (hero.animTimer <= 0) {
        hero.anim = 'idle'
      }
    } else {
      // Walk to assigned post (or chase nearby enemy in the same gate lane)
      let goalX = hero.postX
      let goalY = hero.postY
      if (target && target.gateKey === hero.gateKey && hero.arrived) {
        goalX = target.x
        goalY = target.y
      }
      const d = dist(hero.x, hero.y, goalX, goalY)
      if (d > 4) {
        const moveMult = run.weather?.moveSpeedMult ?? 1
        const move = Math.min(d, hero.stats.spd * moveMult * dt)
        hero.x += ((goalX - hero.x) / d) * move
        hero.y += ((goalY - hero.y) / d) * move
        hero.facing = goalX < hero.x ? -1 : 1
        if (hero.animTimer <= 0) hero.anim = 'walk'
      } else {
        hero.arrived = true
        if (hero.animTimer <= 0) hero.anim = 'idle'
      }
      hero.attackTimer = Math.max(0, hero.attackTimer - dt)
    }
  }

  // Remove defeated heroes from field (already marked wounded in roster)
  run.heroes = run.heroes.filter((h) => h.hp > 0)

  // Update active projectiles
  const survivingProjectiles = []
  for (const proj of run.projectiles) {
    if (proj.from === 'hero' && proj.targetEntityId) {
      const liveTarget = run.enemies.find((e) => e.entityId === proj.targetEntityId && e.hp > 0)
      if (liveTarget) {
        proj.targetX = liveTarget.x
        proj.targetY = liveTarget.y - 8
      }
    } else if (proj.from === 'enemy' && proj.targetEntityId) {
      const liveHero = run.heroes.find((h) => h.entityId === proj.targetEntityId && h.hp > 0)
      if (liveHero) {
        proj.targetX = liveHero.x
        proj.targetY = liveHero.y
      }
    }
    const d = dist(proj.x, proj.y, proj.targetX, proj.targetY)
    const step = proj.speed * dt
    if (d <= step + 4) {
      resolveProjectileHit(run, proj, events)
    } else {
      proj.x += ((proj.targetX - proj.x) / d) * step
      proj.y += ((proj.targetY - proj.y) / d) * step
      survivingProjectiles.push(proj)
    }
  }
  run.projectiles = survivingProjectiles

  // Update enemies (use index iteration so King Slime splits spawned mid-loop are safe)
  const currentEnemyCount = run.enemies.length
  for (let i = 0; i < currentEnemyCount; i++) {
    const enemy = run.enemies[i]
    if (!enemy || enemy.hp <= 0) continue

    if (enemy.hitFlash > 0) enemy.hitFlash = Math.max(0, enemy.hitFlash - dt)
    if (enemy.animTimer > 0) {
      enemy.animTimer = Math.max(0, enemy.animTimer - dt)
      if (enemy.animTimer === 0) enemy.anim = 'walk'
    }

    // Burn DoT ticks (magic damage)
    if (enemy.burnTimer > 0) {
      enemy.burnTimer = Math.max(0, enemy.burnTimer - dt)
      enemy.burnTickAccum += dt
      if (enemy.burnTickAccum >= 0.5) {
        enemy.burnTickAccum -= 0.5
        const tickDmg = Math.max(1, Math.round(enemy.burnDps * 0.5))
        applyDamageToEnemy(run, enemy, tickDmg, { magic: true, color: '#f2904a' }, events)
        if (enemy.hp <= 0) continue
      }
    }

    if (enemy.slowTimer > 0) {
      enemy.slowTimer = Math.max(0, enemy.slowTimer - dt)
      if (enemy.slowTimer === 0) enemy.slowFactor = 0
    }

    if (enemy.freezeTimer > 0) {
      enemy.freezeTimer = Math.max(0, enemy.freezeTimer - dt)
      continue
    }

    const gate = run.gates[enemy.gateKey]
    const gateCfg = GATES[enemy.gateKey]

    // Find closest hero within enemy engage range
    const enemyRange = getEffectiveRange(run, enemy.range)
    let heroTarget = null
    let heroDist = Infinity
    for (const h of run.heroes) {
      if (h.hp <= 0) continue
      const d = dist(enemy.x, enemy.y, h.x, h.y)
      if (d <= enemyRange + 10 && d < heroDist) {
        heroDist = d
        heroTarget = h
      }
    }

    // Check gate barricade vs Town Keep target
    const distToGate = dist(enemy.x, enemy.y, gate.x, gate.y)
    const distToKeep = dist(enemy.x, enemy.y, gateCfg.keepX, gateCfg.keepY)
    const attackingGate = !heroTarget && gate.hp > 0 && distToGate <= enemyRange + 14
    const attackingKeep = !heroTarget && gate.hp <= 0 && distToKeep <= enemyRange + 16

    if (heroTarget || attackingGate || attackingKeep) {
      enemy.attackTimer -= dt
      if (enemy.attackTimer <= 0) {
        enemy.attackTimer = 1 / enemy.rate
        enemy.anim = 'attack'
        enemy.animTimer = 0.25
        events.push({ type: 'unitAnim', kind: 'enemy', uid: enemy.entityId, anim: 'attack' })

        if (enemy.def.ranged) {
          const tx = heroTarget ? heroTarget.x : attackingGate ? gate.x : WORLD.CX
          const ty = heroTarget ? heroTarget.y : attackingGate ? gate.y : WORLD.CY
          run.projectiles.push({
            id: `ep_${run.nextEntityId++}`,
            from: 'enemy',
            x: enemy.x,
            y: enemy.y - 10,
            targetX: tx,
            targetY: ty,
            targetEntityId: heroTarget ? heroTarget.entityId : null,
            targetType: heroTarget ? 'hero' : attackingGate ? 'gate' : 'keep',
            gateKey: enemy.gateKey,
            speed: enemy.def.projectileSpeed || 250,
            color: enemy.def.projectileColor || '#e87835',
            dmg: enemy.dmg,
            splash: enemy.def.splash || 38,
          })
        } else if (enemy.def.splash > 0) {
          // Boss AoE slam (War Chief & King Slime)
          const slamX = heroTarget ? heroTarget.x : attackingGate ? gate.x : gateCfg.keepX
          const slamY = heroTarget ? heroTarget.y : attackingGate ? gate.y : gateCfg.keepY
          events.push({ type: 'fx', fxKey: enemy.def.fxKey, x: slamX, y: slamY, scale: enemy.isBoss ? 1.1 : 0.8 })
          events.push({ type: 'sfx', sfxKey: enemy.def.sfxKey })
          if (enemy.isBoss) events.push({ type: 'shake', trauma: 0.45 })

          const hitHeroes = run.heroes.filter((h) => h.hp > 0 && dist(slamX, slamY, h.x, h.y) <= enemy.def.splash)
          for (const h of hitHeroes) applyDamageToHero(run, h, enemy.dmg, events)
          if (attackingGate) damageGate(run, enemy.gateKey, enemy.dmg, events)
          else if (attackingKeep) damageKeep(run, enemy.dmg, events)
        } else {
          if (heroTarget) {
            events.push({ type: 'fx', fxKey: enemy.def.fxKey, x: heroTarget.x, y: heroTarget.y, scale: 0.65 })
            applyDamageToHero(run, heroTarget, enemy.dmg, events)
          } else if (attackingGate) {
            damageGate(run, enemy.gateKey, enemy.dmg, events)
          } else if (attackingKeep) {
            damageKeep(run, enemy.dmg, events)
          }
        }
      }
    } else {
      // March toward gate (or straight to Keep once gate is breached)
      const destX = gate.hp > 0 ? gate.x : gateCfg.keepX
      const destY = gate.hp > 0 ? gate.y : gateCfg.keepY
      const d = dist(enemy.x, enemy.y, destX, destY)
      if (gate.hp <= 0) enemy.passedGate = true
      if (d > 2) {
        const moveMult = run.weather?.moveSpeedMult ?? 1
        const effSpd = enemy.spd * moveMult * (1 - enemy.slowFactor)
        const move = Math.min(d, effSpd * dt)
        enemy.x += ((destX - enemy.x) / d) * move
        enemy.y += ((destY - enemy.y) / d) * move
        enemy.facing = destX < enemy.x ? -1 : 1
      }
      enemy.attackTimer = Math.max(0, enemy.attackTimer - dt)
    }
  }

  // Cleanup defeated enemies & update per-gate enemy/hero counters
  run.enemies = run.enemies.filter((e) => e.hp > 0)

  // Gentle same-lane separation steering so enemies read as distinct silhouettes instead of one blob
  const minSep = 24
  for (let i = 0; i < run.enemies.length; i++) {
    const a = run.enemies[i]
    for (let j = i + 1; j < run.enemies.length; j++) {
      const b = run.enemies[j]
      if (a.gateKey !== b.gateKey) continue
      const dx = b.x - a.x
      const dy = b.y - a.y
      const d = Math.hypot(dx, dy)
      if (d >= minSep) continue
      const push = (minSep - d) * 0.18
      // Deterministic perpendicular tie-break when two enemies spawn on the exact same pixel
      const nx = d > 0.01 ? dx / d : (i % 2 === 0 ? 0.6 : -0.6)
      const ny = d > 0.01 ? dy / d : (i % 2 === 0 ? 0.8 : -0.8)
      a.x -= nx * push
      a.y -= ny * push
      b.x += nx * push
      b.y += ny * push
    }
    // Keep nudged enemies cleanly inside the road corridor
    if (a.gateKey === 'W' || a.gateKey === 'E') {
      a.y = clamp(a.y, WORLD.CY - 30, WORLD.CY + 30)
    } else {
      a.x = clamp(a.x, WORLD.CX - 30, WORLD.CX + 30)
    }
  }

  for (const key of GATE_KEYS) {
    const g = run.gates[key]
    g.enemyCount = 0
    g.heroCount = 0
    g.bossPresent = false
  }
  for (const e of run.enemies) {
    const g = run.gates[e.gateKey]
    if (!g) continue
    g.enemyCount += 1
    if (e.isBoss) g.bossPresent = true
  }
  for (const h of run.heroes) {
    if (h.hp <= 0) continue
    const g = run.gates[h.gateKey]
    if (g) g.heroCount += 1
  }

  // Check Defeat or Dawn Victory
  if (run.keepHp <= 0) {
    finishNight(run, 'defeat', events)
  } else if (run.spawnQueue.length === 0 && run.enemies.length === 0) {
    finishNight(run, 'dawn', events)
  }

  const hudChanged = run.hudDirty || run.time - run.lastHudTime >= 0.2
  if (hudChanged) {
    run.hudDirty = false
    run.lastHudTime = run.time
  }

  return {
    events,
    hudChanged,
    snapshot: hudChanged ? getNightSnapshot(run) : null,
  }
}

export function getNightSnapshot(run) {
  if (!run) return null
  const gates = {}
  for (const key of GATE_KEYS) {
    const g = run.gates[key]
    gates[key] = {
      key: g.key,
      label: g.label,
      hp: g.hp,
      maxHp: g.maxHp,
      active: g.active,
      locked: Boolean(g.locked),
      breached: g.breached,
      enemyCount: g.enemyCount,
      heroCount: g.heroCount,
      bossPresent: g.bossPresent,
    }
  }

  return {
    phase: run.phase,
    chapterId: run.chapterId,
    night: run.night,
    townStage: run.townStage || 1,
    time: Number(run.time.toFixed(1)),
    speed: run.speed,
    paused: run.paused,
    keepHp: run.keepHp,
    maxKeepHp: run.maxKeepHp,
    supply: Math.floor(run.supply),
    maxSupply: run.maxSupply,
    supplyRegen: run.supplyRegen,
    rallyCharge: Math.floor(run.rallyCharge),
    rallyMax: BALANCE.rallyChargeMax,
    rallyActive: run.rallyTimer > 0,
    rallyTimer: Number(run.rallyTimer.toFixed(1)),
    enemiesRemaining: run.enemies.length + run.spawnQueue.length,
    enemiesKilled: run.enemiesKilled,
    totalEnemies: run.totalEnemies,
    hasBoss: Boolean(run.waveSpec?.hasBoss),
    weather: run.weather || null,
    bountyGold: run.bountyGold,
    gates,
    roster: run.roster.map((h) => ({
      uid: h.uid,
      id: h.id,
      name: h.name,
      rarity: h.rarity,
      role: h.role,
      job: getHeroJob(h.id),
      rank: h.rank,
      supply: h.supply,
      state: h.state,
      cooldown: Number(h.cooldown.toFixed(1)),
      woundedCooldown: h.woundedCooldown || 11,
      gateKey: h.gateKey,
      canDeploy: h.state === 'ready' && run.supply >= h.supply && run.phase === 'night',
    })),
    summary: run.summary,
  }
}

export function applyNightResult(save, run) {
  if (!save || !run || !run.summary) {
    return { save, summary: null, alreadySettled: false }
  }
  if (run.settled) {
    return { save, summary: run.summary, alreadySettled: true }
  }
  run.settled = true
  const s = run.summary
  const next = {
    ...save,
    unlockedChapters: [...(save.unlockedChapters || [1])],
    chapterNights: { ...(save.chapterNights || { 1: 1, 2: 1, 3: 1 }) },
    bestNightByChapter: { ...(save.bestNightByChapter || { 1: 0, 2: 0, 3: 0 }) },
    roster: (save.roster || []).map((h) => ({ ...h })),
    artifacts: [...(save.artifacts || [])],
    buildings: { ...(save.buildings || {}) },
    settings: { ...(save.settings || {}) },
    claimedQuests: [...(save.claimedQuests || [])],
    stats: { ...(save.stats || {}) },
    daily: save.daily ? {
      ...save.daily,
      tasks: { ...(save.daily.tasks || {}) },
      deployedHeroIdsToday: [...(save.daily.deployedHeroIdsToday || [])],
      claimedTasks: [...(save.daily.claimedTasks || [])],
    } : undefined,
    nightDefeats: { ...(save.nightDefeats || {}) },
    cozyOfferShownFor: { ...(save.cozyOfferShownFor || {}) },
    cozyNightOverride: save.cozyNightOverride || null,
  }

  const nightKey = getNightKey(s.chapterId, s.night)
  next.gold = (next.gold || 0) + (s.goldEarned || 0)
  next.gems = (next.gems || 0) + (s.gemsEarned || 0)
  next.stats.totalGoldEarned = (next.stats.totalGoldEarned || 0) + (s.goldEarned || 0)
  next.stats.enemiesDefeated = (next.stats.enemiesDefeated || 0) + (s.enemiesKilled || 0)
  next.stats.bossesDefeated = (next.stats.bossesDefeated || 0) + (s.bossesKilled || 0)
  next.stats.rallyUses = (next.stats.rallyUses || 0) + (s.rallyUses || 0)
  next.stats.dispatches = (next.stats.dispatches || 0) + (s.dispatches || 0)

  if (s.outcome === 'dawn') {
    next.stats.nightsSurvived = (next.stats.nightsSurvived || 0) + 1
    next.stats.bestNight = Math.max(next.stats.bestNight || 0, s.night)
    next.bestNightByChapter[s.chapterId] = Math.max(next.bestNightByChapter[s.chapterId] || 0, s.night)
    delete next.nightDefeats[nightKey]
    delete next.cozyOfferShownFor[nightKey]
    if (next.cozyNightOverride === nightKey) next.cozyNightOverride = null
    const nextNight = s.night + 1
    next.night = nextNight
    next.chapterNights[s.chapterId] = nextNight
  } else {
    next.stats.nightsLost = (next.stats.nightsLost || 0) + 1
    next.nightDefeats[nightKey] = (next.nightDefeats[nightKey] || 0) + 1
  }

  return { save: next, summary: s, alreadySettled: false }
}
