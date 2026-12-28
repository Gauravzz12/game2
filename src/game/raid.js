// Four Gates! overhaul — auto-battle raid simulation.
// Heroes are PRE-ASSIGNED to gates; when the horn sounds they rush out and
// fight on their own. Player verbs during battle: Rally only. Pure ESM.
import {
  ENEMY_DEFS, GATES, TOWN_LIFE, WORLD, generateWaveSpec, getDifficultyDef, getUnlockedGates,
} from './config.js'
import { getHeroStats } from './meta.js'

let seq = 1

export const HERO_ABILITIES = {
  militia:{name:'Shield Slam',icon:'🛡️',cd:14,desc:'Stun + damage nearby foes'},
  slinger:{name:'Volley',icon:'🏹',cd:16,desc:'Hit all foes near target'},
  woodsman:{name:'Cleave',icon:'🪓',cd:14,desc:'Big damage around him'},
  spearman:{name:'Impale',icon:'🗡️',cd:15,desc:'Huge hit on strongest foe'},
  pyro:{name:'Fireball',icon:'🔥',cd:18,desc:'Explode a group of foes'},
  herbalist:{name:'Bloom Heal',icon:'🌸',cd:18,desc:'Heal all heroes'},
  frost:{name:'Deep Freeze',icon:'❄️',cd:20,desc:'Slow all foes'},
  storm:{name:'Chain Lightning',icon:'⚡',cd:18,desc:'Zap 4 foes'},
  paladin:{name:'Holy Light',icon:'✨',cd:20,desc:'Heal + damage nearby'},
  sunknight:{name:'Sun Strike',icon:'☀️',cd:20,desc:'Massive hit on strongest foe'},
  dragon:{name:'Dragon Breath',icon:'🐉',cd:22,desc:'Burn all foes in front'},
}
export function setFocus(run, enemyUid){ run.focusUid = enemyUid || null; return run.focusUid }
export function triggerAbility(run, heroUid){
  const h=run.heroes.find(x=>x.heroUid===heroUid && !x.dead); if(!h) return false
  const ab=HERO_ABILITIES[h.heroId]; if(!ab || (h.abilityCd||0)>0) return false
  h.abilityCd=ab.cd; h.lunge=0.25; h.atkSeq=(h.atkSeq||0)+1
  const foes=run.enemies.filter(e=>!e.dead)
  const near=foes.filter(e=>dist(h,e)<190); const strongest=[...foes].sort((a,b)=>b.hp-a.hp)[0]
  const hit=(e,mult)=>{ if(e) damage(run,e,h.dmg*mult,{magic:h.magic}) }
  if(h.heroId==='herbalist'||h.heroId==='paladin'){ for(const a of run.heroes) if(!a.dead){a.hp=Math.min(a.maxHp,a.hp+Math.round(a.maxHp*0.22)); run.events.push({type:'heal',x:a.x,y:a.y-36,amount:Math.round(a.maxHp*0.22)})} if(h.heroId==='paladin') near.forEach(e=>hit(e,2)) }
  else if(h.heroId==='frost'){ foes.forEach(e=>{e.slowLeft=Math.max(e.slowLeft||0,4); hit(e,1)}) }
  else if(h.heroId==='storm'){ [...foes].sort((a,b)=>dist(h,a)-dist(h,b)).slice(0,4).forEach(e=>hit(e,2.4)) }
  else if(h.heroId==='spearman'||h.heroId==='sunknight'){ hit(strongest,6) }
  else if(h.heroId==='militia'){ near.forEach(e=>{e.slowLeft=Math.max(e.slowLeft||0,2.5); hit(e,1.8)}) }
  else { (near.length?near:foes.slice(0,4)).forEach(e=>hit(e,2.6)) }
  run.events.push({type:'ability',x:h.x,y:h.y-70,heroId:h.heroId,name:ab.name,icon:ab.icon})
  return true
}

export function createRaid(save, rng = Math.random) {
  const raidNo = save.night
  const spec = generateWaveSpec(raidNo, save.chapter, save.townStage)
  const diff = getDifficultyDef(save.difficulty)
  const wallsMult = 1 + 0.35 * (save.townUpgrades?.walls || 0)
  const heroes = []
  for (const gateKey of getUnlockedGates(save.townStage)) {
    const gate = GATES[gateKey]
    const uids = save.assignments?.[gateKey] || []
    uids.forEach((uid, i) => {
      const hero = save.roster.find((h) => h.uid === uid)
      if (!hero) return
      const st = getHeroStats(save, hero)
      const laneOff = (i - (uids.length - 1) / 2) * 52
      const perpX = gate.dy !== 0 ? laneOff : 0
      const perpY = gate.dx !== 0 ? laneOff : 0
      heroes.push({
        uid: `rh_${seq++}`, heroUid: uid, heroId: hero.id, name: st.name, team: 'hero', gate: gateKey,
        x: WORLD.CX + perpX * 0.3, y: WORLD.CY + perpY * 0.3, // start inside keep
        postX: gate.postX + perpX, postY: gate.postY + perpY,
        hp: Math.round(st.hp * TOWN_LIFE.heroHpMult), maxHp: Math.round(st.hp * TOWN_LIFE.heroHpMult), dmg: Math.round(st.dmg * TOWN_LIFE.heroDmgMult), rate: st.rate, spd: st.spd * 1.5,
        range: Math.max(46, st.range), splash: st.splash || 0, heal: st.heal || 0,
        critChance: st.critChance || 0, critMult: st.critMult || 1,
        slow: st.slow || 0, magic: Boolean(st.magic), projectile: Boolean(st.projectile) || st.range > 100,
        cd: 0, abilityCd: 6, state: 'rush', targetUid: null, flash: 0, dead: false, walkPhase: rng() * 6,
      })
    })
  }
  const spawnQueue = []
  for (const group of spec.groups) {
    for (let i = 0; i < group.count; i++) {
      const gateKey = group.gates[i % group.gates.length]
      spawnQueue.push({
        at: (group.delay || 0) + i * (group.spacing || 1),
        enemyId: group.enemyId, gate: gateKey,
        hpScale: (group.hpScale || 1) * diff.enemyHpMult,
        bountyMult: group.bountyMult || 1,
        laneOff: (rng() - 0.5) * 64,
      })
    }
  }
  spawnQueue.sort((a, b) => a.at - b.at)
  return {
    raidNo, chapterId: save.chapter, title: spec.title, difficulty: save.difficulty,
    time: 0, heroes, enemies: [], spawnQueue, projectiles: [], events: [],
    gates: Object.fromEntries(getUnlockedGates(save.townStage).map((g) => [g, {
      hp: Math.round(TOWN_LIFE.gateHp * wallsMult), maxHp: Math.round(TOWN_LIFE.gateHp * wallsMult),
    }])),
    keepHp: Math.round(TOWN_LIFE.keepHp * wallsMult),
    keepMaxHp: Math.round(TOWN_LIFE.keepHp * wallsMult),
    bounty: 0, kills: 0, totalEnemies: spawnQueue.length,
    rallyCd: 0, rallyLeft: 0, focusUid: null, outcome: null, clearBonus: spec.clearBonus,
    hasBoss: spec.hasBoss, settled: false,
  }
}

function spawnEnemy(run, item) {
  const def = ENEMY_DEFS[item.enemyId]
  const gate = GATES[item.gate]
  const hp = Math.round(def.hp * item.hpScale)
  run.enemies.push({
    uid: `re_${seq++}`, enemyId: def.id, name: def.name, team: 'enemy', gate: item.gate,
    x: gate.spawnX + (gate.dy !== 0 ? item.laneOff : 0),
    y: gate.spawnY + (gate.dx !== 0 ? item.laneOff : 0),
    hp, maxHp: hp, dmg: def.dmg, rate: def.rate, spd: def.spd * 1.9,
    range: Math.max(40, def.range), splash: def.splash || 0, armor: def.armor || 0,
    bounty: Math.round((def.bounty || 4) * item.bountyMult), isBoss: Boolean(def.isBoss),
    projectile: Boolean(def.ranged), cd: 0, state: 'advance', targetUid: null,
    flash: 0, dead: false, slowLeft: 0, walkPhase: Math.random() * 6,
  })
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

function moveToward(u, tx, ty, dt) {
  const d = Math.hypot(tx - u.x, ty - u.y)
  if (d < 2) return true
  const step = Math.min(d, u.spd * dt * (u.slowLeft > 0 ? 0.55 : 1))
  u.x += ((tx - u.x) / d) * step
  u.y += ((ty - u.y) / d) * step
  u.walkPhase += dt * 9
  u.facing = tx >= u.x ? 1 : -1
  return d - step < 4
}

function damage(run, target, amount, source) {
  if (target.dead) return
  let dmg = amount
  if (target.team === 'enemy' && !source?.magic) dmg *= 1 - (target.armor || 0)
  dmg = Math.max(1, Math.round(dmg))
  target.hp -= dmg
  target.flash = 0.12
  run.events.push({ type: 'hit', x: target.x, y: target.y - 34, amount: dmg, team: target.team, crit: Boolean(source?.crit) })
  if (target.hp <= 0) {
    target.hp = 0
    target.dead = true
    run.events.push({ type: 'death', x: target.x, y: target.y, team: target.team, isBoss: Boolean(target.isBoss) })
    if (target.team === 'enemy') {
      run.kills += 1
      run.bounty += target.bounty
      run.events.push({ type: 'coin', x: target.x, y: target.y - 20, amount: target.bounty })
    }
  }
}

export function triggerRally(run) {
  if (run.outcome || run.rallyCd > 0) return false
  run.rallyCd = TOWN_LIFE.rallyCooldownSec
  run.rallyLeft = TOWN_LIFE.rallyDurationSec
  run.events.push({ type: 'rally' })
  return true
}

export function stepRaid(run, rawDt) {
  if (run.outcome) return run
  const dt = Math.min(0.05, Math.max(0, rawDt))
  run.time += dt
  run.rallyCd = Math.max(0, run.rallyCd - dt)
  run.rallyLeft = Math.max(0, run.rallyLeft - dt)
  while (run.spawnQueue.length && run.spawnQueue[0].at <= run.time) spawnEnemy(run, run.spawnQueue.shift())

  const rallyMult = run.rallyLeft > 0 ? TOWN_LIFE.rallyDmgMult : 1

  // Heroes: rush to post, then fight nearest enemy in their lane area.
  for (const h of run.heroes) {
    if (h.dead) continue
    h.flash = Math.max(0, h.flash - dt)
    h.cd -= dt
    h.abilityCd = Math.max(0,(h.abilityCd||0)-dt)
    if (h.state === 'rush') {
      if (moveToward(h, h.postX, h.postY, dt)) h.state = 'fight'
      continue
    }
    const foes = run.enemies.filter((e) => !e.dead)
    const focus = run.focusUid ? foes.find((e) => e.uid === run.focusUid) : null
    const target = focus || foes.sort((a, b) => dist(h, a) - dist(h, b))[0]
    // Healers mend the most wounded ally in range instead of attacking.
    if (h.heal > 0) {
      const wounded = run.heroes.filter((a) => !a.dead && a.hp < a.maxHp * 0.85 && dist(h, a) < 260)
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]
      if (wounded && h.cd <= 0) {
        h.cd = 1 / h.rate
        wounded.hp = Math.min(wounded.maxHp, wounded.hp + h.heal)
        run.events.push({ type: 'heal', x: wounded.x, y: wounded.y - 36, amount: h.heal })
        continue
      }
    }
    if (!target) {
      // Drift back toward post.
      if (dist(h, { x: h.postX, y: h.postY }) > 30) moveToward(h, h.postX, h.postY, dt)
      continue
    }
    const d = dist(h, target)
    h.facing = target.x >= h.x ? 1 : -1
    if (d > h.range) {
      // Melee heroes chase within their half of the map; ranged hold near post.
      const leash = h.projectile ? 240 : 185
      const ownLaneClear = !foes.some((e) => dist({ x: h.postX, y: h.postY }, e) < 300)
      if (dist({ x: h.postX, y: h.postY }, target) < leash || d < 200 || ownLaneClear) moveToward(h, target.x, target.y, dt)
      else if (dist(h, { x: h.postX, y: h.postY }) > 24) moveToward(h, h.postX, h.postY, dt)
    } else if (h.cd <= 0) {
      h.cd = 1 / h.rate
      h.lunge = 0.18; h.atkSeq = (h.atkSeq || 0) + 1
      const crit = Math.random() < h.critChance
      const amount = h.dmg * rallyMult * (crit ? h.critMult : 1)
      if (h.projectile) {
        run.projectiles.push({ x: h.x, y: h.y - 30, targetUid: target.uid, team: 'hero', dmg: amount, splash: h.splash, slow: h.slow, magic: h.magic, crit, spd: 520, heroId: h.heroId })
      } else {
        damage(run, target, amount, { magic: h.magic, crit })
        if (h.splash > 0) {
          for (const e of run.enemies) if (!e.dead && e !== target && dist(e, target) < h.splash) damage(run, e, amount * 0.6, { magic: h.magic })
        }
        if (h.slow > 0) target.slowLeft = Math.max(target.slowLeft, 1.6)
      }
    }
  }

  // Enemies: fight heroes in the way, else batter the gate, then the keep.
  for (const e of run.enemies) {
    if (e.dead) continue
    e.flash = Math.max(0, e.flash - dt)
    e.slowLeft = Math.max(0, (e.slowLeft || 0) - dt)
    e.cd -= dt
    const gate = GATES[e.gate]
    const heroesAlive = run.heroes.filter((h) => !h.dead)
    const target = heroesAlive.sort((a, b) => dist(e, a) - dist(e, b))[0]
    const gateState = run.gates[e.gate]
    const gateDist = Math.hypot(e.x - gate.x, e.y - gate.y)
    if (target && dist(e, target) < 300) {
      const d = dist(e, target)
      e.facing = target.x >= e.x ? 1 : -1
      if (d > e.range) moveToward(e, target.x, target.y, dt)
      else if (e.cd <= 0) {
        e.cd = 1 / e.rate
        e.lunge = 0.18; e.atkSeq = (e.atkSeq || 0) + 1
        if (e.projectile) run.projectiles.push({ x: e.x, y: e.y - 28, targetUid: target.uid, team: 'enemy', dmg: e.dmg, splash: e.splash, spd: 420, enemyId: e.enemyId })
        else damage(run, target, e.dmg, {})
      }
    } else if (gateState && gateState.hp > 0 && gateDist > 56) {
      moveToward(e, gate.x, gate.y, dt)
    } else if (gateState && gateState.hp > 0) {
      if (e.cd <= 0) {
        e.cd = 1 / e.rate
        e.lunge = 0.18; e.atkSeq = (e.atkSeq || 0) + 1
        gateState.hp = Math.max(0, gateState.hp - e.dmg)
        run.events.push({ type: 'gateHit', gate: e.gate, x: gate.x, y: gate.y - 50, amount: e.dmg })
        if (gateState.hp <= 0) run.events.push({ type: 'gateDown', gate: e.gate, x: gate.x, y: gate.y })
      }
    } else {
      // Through the gate: march on the keep.
      const kd = Math.hypot(e.x - WORLD.CX, e.y - WORLD.CY)
      if (kd > 78) moveToward(e, WORLD.CX, WORLD.CY, dt)
      else if (e.cd <= 0) {
        e.cd = 1 / e.rate
        e.lunge = 0.18; e.atkSeq = (e.atkSeq || 0) + 1
        run.keepHp = Math.max(0, run.keepHp - e.dmg)
        run.events.push({ type: 'keepHit', x: WORLD.CX, y: WORLD.CY - 60, amount: e.dmg })
      }
    }
  }

  // Projectiles
  for (const p of run.projectiles) {
    const pool = p.team === 'hero' ? run.enemies : run.heroes
    const target = pool.find((u) => u.uid === p.targetUid && !u.dead)
    if (!target) { p.done = true; continue }
    const d = Math.hypot(target.x - p.x, target.y - 26 - p.y)
    if (d < 22) {
      p.done = true
      damage(run, target, p.dmg, { magic: p.magic, crit: p.crit })
      if (p.slow > 0 && target.team === 'enemy') target.slowLeft = Math.max(target.slowLeft, 1.6)
      if (p.splash > 0) {
        for (const u of pool) if (!u.dead && u !== target && dist(u, target) < p.splash) damage(run, u, p.dmg * 0.6, { magic: p.magic })
      }
      run.events.push({ type: 'impact', x: target.x, y: target.y - 26, team: p.team, heroId: p.heroId, enemyId: p.enemyId })
    } else {
      p.x += ((target.x - p.x) / d) * p.spd * dt
      p.y += ((target.y - 26 - p.y) / d) * p.spd * dt
    }
  }
  run.projectiles = run.projectiles.filter((p) => !p.done)
  for (const u of [...run.heroes, ...run.enemies]) u.lunge = Math.max(0, (u.lunge || 0) - dt)

  if (run.keepHp <= 0) run.outcome = 'defeat'
  else if (run.spawnQueue.length === 0 && run.enemies.every((e) => e.dead)) run.outcome = 'victory'
  else if (run.time > 240) run.outcome = run.keepHp > 0 ? 'victory' : 'defeat'
  return run
}

export function raidSnapshot(run) {
  return {
    raidNo: run.raidNo, time: run.time, outcome: run.outcome,
    kills: run.kills, totalEnemies: run.totalEnemies,
    enemiesLeft: run.spawnQueue.length + run.enemies.filter((e) => !e.dead).length,
    bounty: run.bounty, keepHp: run.keepHp, keepMaxHp: run.keepMaxHp,
    gates: run.gates, rallyCd: run.rallyCd, rallyLeft: run.rallyLeft,
    heroesAlive: run.heroes.filter((h) => !h.dead).length, heroesTotal: run.heroes.length, focusUid: run.focusUid || null,
    heroes: run.heroes.map((h)=>({heroUid:h.heroUid,heroId:h.heroId,name:h.name,dead:h.dead,hp:Math.ceil(h.hp),maxHp:h.maxHp,abilityCd:Math.ceil(h.abilityCd||0),ability:HERO_ABILITIES[h.heroId]})),
  }
}
