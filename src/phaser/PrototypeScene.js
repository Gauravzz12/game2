// Four Gates! — finished first prototype scene.
// Pre-overhaul design restored: original animated pixel unit sheets +
// world buildings, plus agent-sprite-forge civilians/props/terrain
// (src/assets/sprites/forge, extracted via extract_prop_pack /
// extract_terrain_tiles, host_image route). Mechanics: living town,
// raid horn + setup, pre-assigned gate defense, auto-battle with
// player controls (pause/speed/rally/abilities/focus-fire), gathering.
import Phaser from 'phaser'
import { GATES, GATE_KEYS, HERO_DEFS, ENEMY_DEFS, getUnlockedGates } from '../game/config.js'
import { createRaid, raidSnapshot, stepRaid, triggerRally, triggerAbility, setFocus } from '../game/raid.js'
import { EVENTS, eventBus } from '../game/eventBus.js'
import { playSfx } from '../game/audio.js'

const FORGE = import.meta.glob('../assets/sprites/forge/*.png', { eager: true, query: '?url', import: 'default' })
const WORLD = import.meta.glob('../assets/sprites/world/*.png', { eager: true, query: '?url', import: 'default' })
const UNITS = import.meta.glob('../assets/sprites/units/*.png', { eager: true, query: '?url', import: 'default' })
const byName = (mods) => {
  const m = {}
  for (const [p, u] of Object.entries(mods)) m[p.split('/').pop().replace('.png', '')] = u
  return m
}
const FORGE_URLS = byName(FORGE)
const WORLD_URLS = byName(WORLD)
const UNIT_URLS = byName(UNITS)

const HOUSES = [
  { x: 545, y: 385, img: 'house_red' }, { x: 900, y: 385, img: 'house_blue' },
  { x: 545, y: 600, img: 'house_blue' }, { x: 900, y: 600, img: 'house_red' },
]
const NODES = {
  wood: { x: 205, y: 215, label: '🪵 Forest', img: 'forest' },
  food: { x: 215, y: 745, label: '🌾 Fields', img: 'wheat' },
  stone: { x: 1235, y: 215, label: '🪨 Quarry', img: 'quarry' },
}
const CIV_SPRITES = ['villager_man', 'villager_woman', 'villager_elder', 'villager_baker', 'villager_girl', 'villager_kid']

function rr(g, x, y, w, h, r, color, alpha = 1) {
  g.fillStyle(color, alpha); g.fillRoundedRect(x, y, w, h, r)
}

export default class PrototypeScene extends Phaser.Scene {
  constructor() {
    super('PrototypeScene')
    this.save = null
    this.phase = 'peace'
    this.civilians = []
    this.workers = []
    this.heroUnits = new Map()
    this.enemyUnits = new Map()
    this.raid = null
    this.paused = false
    this.userPaused = false
    this.speed = 1
    this.hudTimer = 0
    this.timeSec = 0
  }

  preload() {
    for (const [name, url] of Object.entries(FORGE_URLS)) this.load.image(`forge_${name}`, url)
    for (const [name, url] of Object.entries(WORLD_URLS)) this.load.image(`world_${name}`, url)
    for (const id of Object.keys(HERO_DEFS)) {
      const url = UNIT_URLS[`hero_${id}`]
      if (url) this.load.spritesheet(`hero_${id}`, url, { frameWidth: id === 'dragon' || id === 'sunknight' ? 96 : 64, frameHeight: id === 'dragon' || id === 'sunknight' ? 96 : 64 })
    }
    for (const id of Object.keys(ENEMY_DEFS)) {
      const url = UNIT_URLS[`enemy_${id}`]
      if (url) this.load.spritesheet(`enemy_${id}`, url, { frameWidth: id.startsWith('boss') ? 96 : 64, frameHeight: id.startsWith('boss') ? 96 : 64 })
    }
  }

  create() {
    this.save = this.game.registry.get('save')
    this.cameras.main.setBackgroundColor('#79c25f')
    this.makeAnims()
    this.drawWorld()
    this.spawnCivilians()
    this.setupCamera()
    this.bindEvents()
    this.refreshGateLabels()
  }

  makeAnims() {
    const mk = (key) => {
      if (!this.textures.exists(key)) return
      const defs = { idle: [0, 1, 4, -1], walk: [2, 5, 9, -1], attack: [6, 9, 12, 0], death: [10, 11, 6, 0] }
      for (const [name, [start, end, frameRate, repeat]] of Object.entries(defs)) {
        const animKey = `${key}_${name}`
        if (!this.anims.exists(animKey)) {
          this.anims.create({ key: animKey, frames: this.anims.generateFrameNumbers(key, { start, end }), frameRate, repeat })
        }
      }
    }
    for (const id of Object.keys(HERO_DEFS)) mk(`hero_${id}`)
    for (const id of Object.keys(ENEMY_DEFS)) mk(`enemy_${id}`)
  }

  img(key, x, y, height, depth = null) {
    const s = this.add.image(x, y, key).setOrigin(0.5, 1)
    s.setScale(height / s.height)
    s.setDepth(depth ?? (300 + y))
    return s
  }

  shadowAt(x, y, w, depth = 250) {
    const g = this.add.graphics().setDepth(depth)
    g.fillStyle(0x1e3a1a, 0.20); g.fillEllipse(x, y, w, w * 0.24)
    return g
  }

  building(key, x, y, height) {
    this.shadowAt(x, y - 4, height * 0.9, 260 + y * 0.1)
    return this.img(key, x, y, height)
  }

  drawWorld() {
    const grass = this.add.tileSprite(720, 460, 3040, 2120, 'forge_tex_grass').setDepth(-100)
    grass.setTileScale(0.5)
    // Rivers left/right of town
    for (const x of [330, 1112]) {
      const bank = this.add.tileSprite(x, 460, 76, 2120, 'forge_tex_road').setDepth(-96); bank.setTileScale(0.4)
      const water = this.add.tileSprite(x, 460, 56, 2120, 'forge_tex_water').setDepth(-95); water.setTileScale(0.4)
    }
    // Roads from gates
    for (const key of GATE_KEYS) {
      const gate = GATES[key]
      const len = 1150
      const road = this.add.tileSprite(gate.x + gate.outX * (len / 2 - 40), gate.y + gate.outY * (len / 2 - 40), len, 92, 'forge_tex_road').setDepth(-94)
      road.setTileScale(0.42)
      road.setRotation(Math.atan2(gate.outY, gate.outX))
    }
    // Plaza
    const plaza = this.add.tileSprite(720, 478, 430, 300, 'forge_tex_cobble').setDepth(-93)
    plaza.setTileScale(0.5)
    const mask = this.make.graphics({ x: 0, y: 0 }, false)
    mask.fillStyle(0xffffff, 1); mask.fillEllipse(720, 478, 430, 300)
    plaza.setTint(0xe8dcc0)
    plaza.setMask(mask.createGeometryMask())
    // Simple stone wall ring (original design language, gaps at gates)
    const wall = this.add.graphics().setDepth(275)
    wall.fillStyle(0x9aa3ad, 1); wall.lineStyle(3, 0x6b7280, 1)
    const seg = (x, y, w, h) => { wall.fillRect(x, y, w, h); wall.strokeRect(x, y, w, h) }
    seg(505, 300, 150, 18); seg(785, 300, 150, 18)
    seg(505, 604, 150, 18); seg(785, 604, 150, 18)
    seg(497, 318, 18, 92); seg(497, 512, 18, 92)
    seg(927, 318, 18, 92); seg(927, 512, 18, 92)
    // Resource nodes + sparse trees
    this.building('forge_forest', NODES.wood.x, NODES.wood.y + 55, 175)
    this.building('forge_wheat', NODES.food.x, NODES.food.y + 45, 145)
    this.building('forge_quarry', NODES.stone.x, NODES.stone.y + 50, 155)
    const trees = [[140, 440, 'forge_tree_round'], [140, 140, 'forge_tree_pine'], [470, 150, 'forge_tree_round'],
      [975, 150, 'forge_tree_pine'], [1305, 450, 'forge_tree_round'], [1305, 660, 'forge_tree_pine'],
      [470, 800, 'forge_tree_pine'], [975, 805, 'forge_tree_round'], [120, 850, 'forge_tree_round'], [1330, 150, 'forge_tree_round']]
    for (const [x, y, t] of trees) this.building(t, x, y + 45, 118)
    // Town — spread, no overlap: houses corners, keep center, services south
    for (const h of HOUSES) this.building(`forge_${h.img}`, h.x, h.y + 40, 104)
    this.building('world_bldg_keep', 720, 518, 225)
    this.building('forge_stall', 612, 668, 104)
    this.building('forge_fountain', 724, 692, 92)
    this.building('forge_playground', 838, 668, 96)
    this.building('world_bldg_forge', 420, 535, 108)
    this.building('world_bldg_portal', 1022, 535, 118)
    this.building('world_bldg_barracks', 420, 365, 100)
    this.building('world_bldg_mill', 1095, 730, 132)
    for (const [x, y] of [[640, 448], [802, 448]]) this.building('forge_lamp', x, y + 28, 70)
    // Gates (original gatehouse)
    this.gateSprites = {}
    for (const key of GATE_KEYS) {
      const gate = GATES[key]
      this.shadowAt(gate.x, gate.y + 30, 145, 270)
      this.gateSprites[key] = this.img('world_gatehouse', gate.x, gate.y + 52, 160)
    }
    for (const node of Object.values(NODES)) {
      this.add.text(node.x, node.y - 88, node.label, {
        fontFamily: 'Arial, sans-serif', fontSize: '25px', fontStyle: 'bold', color: '#ffffff',
        stroke: '#2e4a22', strokeThickness: 6,
      }).setOrigin(0.5).setDepth(900)
    }
    this.gateGfx = this.add.graphics().setDepth(940)
    this.focusGfx = this.add.graphics().setDepth(1150)
    this.gateLabels = {}
    for (const key of GATE_KEYS) {
      const gate = GATES[key]
      this.gateLabels[key] = this.add.text(gate.x, gate.y - 122, '', {
        fontFamily: 'Arial, sans-serif', fontSize: '26px', fontStyle: 'bold', color: '#ffffff',
        stroke: '#3a2415', strokeThickness: 7, align: 'center',
        backgroundColor: '#00000055', padding: { x: 10, y: 4 },
      }).setOrigin(0.5).setDepth(950)
    }
    this.projGfx = this.add.graphics().setDepth(1100)
  }

  refreshGateLabels() {
    if (!this.save || !this.gateLabels) return
    const unlocked = getUnlockedGates(this.save.townStage || 1)
    const g = this.gateGfx
    g.clear()
    for (const key of GATE_KEYS) {
      const gate = GATES[key]
      const isOpen = unlocked.includes(key)
      const guards = (this.save.assignments?.[key] || []).length
      const cap = this.save.gateCapacity?.[key] || 2
      const raidGate = this.raid?.gates?.[key]
      this.gateSprites[key].setTint(isOpen ? 0xffffff : 0x8a8a92)
      if (!isOpen) {
        g.lineStyle(11, 0x8a5a33, 1)
        g.lineBetween(gate.x - 34, gate.y - 18, gate.x + 34, gate.y + 38)
        g.lineBetween(gate.x + 34, gate.y - 18, gate.x - 34, gate.y + 38)
        this.gateLabels[key].setText(`🔒 ${key}`)
      } else {
        this.gateLabels[key].setText(`🛡️ ${key} ${guards}/${cap}`)
        if (raidGate && this.phase === 'battle') {
          const w = 112; const frac = Math.max(0, raidGate.hp / raidGate.maxHp)
          rr(g, gate.x - w / 2, gate.y - 162, w, 16, 8, 0x2b1608, 0.88)
          rr(g, gate.x - w / 2 + 2, gate.y - 160, (w - 4) * frac, 12, 6, frac > 0.35 ? 0x58c94e : 0xe05252)
        }
      }
    }
  }

  // Animated sheet unit (heroes/enemies) or forge still (civilians)
  makeUnit(spriteKey, height, kind = 'civilian', sheetKey = null) {
    const c = this.add.container(0, 0)
    const shadowG = this.add.graphics()
    shadowG.fillStyle(0x1e3a1a, 0.30); shadowG.fillEllipse(0, 3, height * 0.62, height * 0.20)
    const ring = this.add.graphics()
    if (kind === 'hero' || kind === 'enemy') {
      ring.lineStyle(5, kind === 'hero' ? 0xffc93d : 0xe03a6a, 0.95)
      ring.strokeEllipse(0, 2, height * 0.72, height * 0.24)
    }
    const img = sheetKey
      ? this.add.sprite(0, 0, sheetKey).setOrigin(0.5, 1)
      : this.add.image(0, 0, spriteKey).setOrigin(0.5, 1)
    img.setScale(height / img.height)
    if (sheetKey) img.play(`${sheetKey}_idle`)
    const hpBar = this.add.graphics()
    c.add([shadowG, ring, img, hpBar])
    c.userData = { img, hpBar, kind, height, baseScale: img.scaleX, sheetKey, anim: 'idle' }
    return c
  }

  setAnim(unit, name) {
    const { img, sheetKey } = unit.userData
    if (!sheetKey || unit.userData.anim === name) return
    unit.userData.anim = name
    img.play(`${sheetKey}_${name}`, true)
  }

  setHpBar(unit, frac) {
    const g = unit.userData.hpBar
    const h = unit.userData.height
    g.clear()
    if (frac >= 1) return
    rr(g, -30, -h - 18, 60, 11, 5, 0x2b1608, 0.88)
    rr(g, -28, -h - 16, 56 * Math.max(0, frac), 7, 3, frac > 0.35 ? 0x58c94e : 0xe05252)
  }

  animateUnit(unit, u, dt, moving) {
    const phase = u.walkPhase || 0
    const bob = unit.userData.sheetKey ? 0 : (moving ? Math.abs(Math.sin(phase)) * 5 : Math.sin(this.timeSec * 2.4 + phase) * 1.6)
    const lunge = u.lunge > 0 ? Math.sin((0.18 - u.lunge) / 0.18 * Math.PI) * 12 : 0
    const dir = u.facing || 1
    unit.setPosition(u.x + lunge * dir, u.y - bob)
    unit.setDepth(400 + u.y)
    const img = unit.userData.img
    img.setScale(unit.userData.baseScale * dir, unit.userData.baseScale)
    if (u.flash > 0) img.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL)
    else img.clearTint()
    unit.setAlpha(u.alpha ?? 1)
    if (unit.userData.sheetKey) {
      if (u.dead) this.setAnim(unit, 'death')
      else if (u.lunge > 0.05) this.setAnim(unit, 'attack')
      else if (moving) this.setAnim(unit, 'walk')
      else this.setAnim(unit, 'idle')
    }
  }

  spawnCivilians() {
    for (const c of this.civilians) c.unit.destroy()
    for (const w of this.workers) w.unit.destroy()
    this.civilians = []
    this.workers = []
    const pop = this.save?.population || 24
    const count = Math.max(8, Math.min(13, Math.round(pop * 0.5)))
    const spots = [[655, 560], [790, 560], [612, 625], [828, 625], [720, 640], [600, 500], [845, 500], [678, 525], [768, 525], [650, 690], [800, 690], [720, 585], [565, 440]]
    for (let i = 0; i < count; i++) {
      const sprite = CIV_SPRITES[i % CIV_SPRITES.length]
      const kid = sprite.includes('kid') || sprite.includes('girl')
      const unit = this.makeUnit(`forge_${sprite}`, kid ? 50 : 64)
      const [x, y] = spots[i % spots.length]
      this.civilians.push({
        unit, x: x + (i % 3) * 14, y, tx: x, ty: y, kid, alpha: 1,
        wait: Math.random() * 3, walkPhase: Math.random() * 6, spd: kid ? 70 : 44,
        home: HOUSES[i % HOUSES.length], facing: 1,
      })
    }
    const prio = this.save?.workerPriority
    const nodeKeys = ['wood', 'food', 'stone'].includes(prio)
      ? [prio, prio, prio, prio, 'wood', 'food', 'stone'].filter((v, i, a) => a.indexOf(v) === i || i < 4)
      : ['wood', 'food', 'stone', 'wood', 'food', 'stone']
    for (let i = 0; i < 6; i++) {
      const unit = this.makeUnit(i % 2 ? 'forge_worker_logs' : 'forge_worker_sack', 70)
      this.workers.push({
        unit, x: 720, y: 600, node: nodeKeys[i % nodeKeys.length], state: 'toNode', wait: i * 1.7,
        walkPhase: Math.random() * 6, spd: 80, facing: 1, alpha: 1,
      })
    }
  }

  updateCivilians(dt) {
    const indoors = this.phase === 'setup' || this.phase === 'battle'
    for (const c of this.civilians) {
      let moving = false
      if (indoors) {
        const hx = c.home.x; const hy = c.home.y + 44
        const d = Math.hypot(hx - c.x, hy - c.y)
        if (d > 10) {
          c.x += ((hx - c.x) / d) * Math.min(d, 170 * dt)
          c.y += ((hy - c.y) / d) * Math.min(d, 170 * dt)
          c.walkPhase += dt * 11; moving = true; c.alpha = 1
          c.facing = hx >= c.x ? 1 : -1
        } else c.alpha = 0
      } else {
        c.alpha = 1
        c.wait -= dt
        const d = Math.hypot(c.tx - c.x, c.ty - c.y)
        if (d > 6) {
          c.x += ((c.tx - c.x) / d) * Math.min(d, c.spd * dt)
          c.y += ((c.ty - c.y) / d) * Math.min(d, c.spd * dt)
          c.walkPhase += dt * (c.kid ? 12 : 8.5); moving = true
          c.facing = c.tx >= c.x ? 1 : -1
        } else if (c.wait <= 0) {
          const anchors = c.kid ? [[838, 640], [790, 600], [720, 640]]
            : [[720, 600], [612, 632], [828, 632], [655, 520], [790, 520], [720, 690]]
          const [ax, ay] = anchors[Math.floor(Math.random() * anchors.length)]
          c.tx = ax + (Math.random() - 0.5) * 90
          c.ty = ay + (Math.random() - 0.5) * 56
          c.wait = 1 + Math.random() * 3.5
        }
      }
      this.animateUnit(c.unit, c, dt, moving)
    }
    for (const w of this.workers) {
      if (indoors) { w.alpha = 0; this.animateUnit(w.unit, w, dt, false); continue }
      w.alpha = 1
      w.wait -= dt
      if (w.wait > 0) { this.animateUnit(w.unit, w, dt, false); continue }
      const node = NODES[w.node]
      const dest = w.state === 'toNode' ? { x: node.x, y: node.y + 60 } : { x: 720, y: 610 }
      const d = Math.hypot(dest.x - w.x, dest.y - w.y)
      let moving = false
      if (d > 16) {
        const spd = this.phase === 'gather' ? 130 : w.spd
        w.x += ((dest.x - w.x) / d) * Math.min(d, spd * dt)
        w.y += ((dest.y - w.y) / d) * Math.min(d, spd * dt)
        w.walkPhase += dt * 10.5; moving = true
        w.facing = dest.x >= w.x ? 1 : -1
      } else if (w.state === 'toNode') {
        w.state = 'chop'; w.wait = 1.6
        this.popText(node.x, node.y - 55, '+4', '#ffffff')
      } else if (w.state === 'chop') {
        w.state = 'return'
      } else {
        w.state = 'toNode'
        const prio = this.save?.workerPriority
        w.node = ['wood', 'food', 'stone'].includes(prio) && Math.random() < 0.8
          ? prio : Object.keys(NODES)[Math.floor(Math.random() * 3)]
        w.wait = this.phase === 'gather' ? 0.2 : 1 + Math.random() * 3
      }
      w.lunge = w.state === 'chop' ? 0.15 : 0
      this.animateUnit(w.unit, w, dt, moving)
    }
  }

  popText(x, y, text, color = '#ffd93d', size = 26) {
    const t = this.add.text(x, y, text, {
      fontFamily: 'Arial, sans-serif', fontSize: `${size}px`, fontStyle: 'bold', color,
      stroke: '#3a2415', strokeThickness: 6,
    }).setOrigin(0.5).setDepth(1300)
    this.tweens.add({ targets: t, y: y - 56, alpha: 0, duration: 950, ease: 'Cubic.easeOut', onComplete: () => t.destroy() })
  }

  burst(x, y, color, n = 10, power = 90) {
    for (let i = 0; i < n; i++) {
      const p = this.add.circle(x, y, 4 + Math.random() * 5, color).setDepth(1200)
      const a = Math.random() * Math.PI * 2
      this.tweens.add({
        targets: p, x: x + Math.cos(a) * power * (0.4 + Math.random() * 0.7),
        y: y + Math.sin(a) * power * 0.55 - 26, alpha: 0, scale: 0.3,
        duration: 420 + Math.random() * 300, ease: 'Cubic.easeOut', onComplete: () => p.destroy(),
      })
    }
  }

  setupCamera() {
    const cam = this.cameras.main
    cam.setBounds(-700, -540, 2840, 2000)
    const fit = () => {
      const zoom = Phaser.Math.Clamp(Math.min(this.scale.width / 1620, this.scale.height / 900), 0.3, 2.2)
      cam.setZoom(zoom)
      cam.centerOn(720, 500)
      this.baseZoom = zoom
    }
    fit()
    this.scale.on('resize', fit)
    let drag = null
    this.input.on('pointerdown', (p) => { drag = { x: p.x, y: p.y, moved: false } })
    this.input.on('pointermove', (p) => {
      if (!drag || !p.isDown) return
      const dx = p.x - drag.x; const dy = p.y - drag.y
      if (Math.abs(dx) + Math.abs(dy) > 7) drag.moved = true
      if (drag.moved) {
        cam.scrollX -= dx / cam.zoom
        cam.scrollY -= dy / cam.zoom
        drag.x = p.x; drag.y = p.y
      }
    })
    this.input.on('pointerup', (p) => {
      if (drag && !drag.moved) {
        const wp = cam.getWorldPoint(p.x, p.y)
        if (this.phase === 'battle' && this.raid) {
          // Focus-fire: tap an enemy, all heroes target it. Tap empty ground clears.
          const foe = this.raid.enemies.filter((e) => !e.dead)
            .sort((a, b) => Math.hypot(a.x - wp.x, a.y - wp.y) - Math.hypot(b.x - wp.x, b.y - wp.y))[0]
          if (foe && Math.hypot(foe.x - wp.x, foe.y - wp.y) < 90) {
            setFocus(this.raid, foe.uid)
            this.popText(foe.x, foe.y - 95, '🎯 Focus!', '#ff5a4e', 30)
            playSfx('click', this.save?.settings)
          } else if (this.raid.focusUid) {
            setFocus(this.raid, null)
            this.popText(wp.x, wp.y - 30, 'Focus off', '#ffffff', 24)
          }
          eventBus.emit(EVENTS.HUD_UPDATE, raidSnapshot(this.raid))
        } else if (this.phase === 'peace' || this.phase === 'setup') {
          for (const key of GATE_KEYS) {
            const gate = GATES[key]
            if (Math.hypot(wp.x - gate.x, wp.y - gate.y) < 110) {
              eventBus.emit(EVENTS.GATE_SELECT, { gateKey: key })
              break
            }
          }
        }
      }
      drag = null
    })
    this.input.on('wheel', (p, objs, dx, dy) => {
      cam.setZoom(Phaser.Math.Clamp(cam.zoom * (dy > 0 ? 0.92 : 1.08), 0.3, 1.3))
    })
  }

  bindEvents() {
    this.offs = [
      eventBus.on(EVENTS.CMD_SYNC_SAVE, ({ save }) => {
        const popChanged = Math.abs((save.population || 0) - (this.save?.population || 0)) >= 6
        const prioChanged = save.workerPriority !== this.save?.workerPriority
        this.save = save
        if ((popChanged || prioChanged) && this.phase === 'peace') this.spawnCivilians()
        this.refreshGateLabels()
        if (this.phase === 'setup') this.showSetupHeroes()
      }),
      eventBus.on('cmd:setPhase', ({ phase }) => this.setPhase(phase)),
      eventBus.on('cmd:startRaid', ({ save }) => this.startRaid(save)),
      eventBus.on(EVENTS.CMD_RALLY_HORN, () => {
        if (this.raid && triggerRally(this.raid)) {
          playSfx('horn', this.save?.settings)
          this.burst(720, 400, 0xffd93d, 26, 190)
          this.popText(720, 320, '📯 RALLY!', '#ffd93d', 42)
          eventBus.emit(EVENTS.HUD_UPDATE, raidSnapshot(this.raid))
        }
      }),
      eventBus.on('cmd:ability', ({ heroUid }) => {
        if (this.raid && triggerAbility(this.raid, heroUid)) {
          playSfx('click', this.save?.settings)
          eventBus.emit(EVENTS.HUD_UPDATE, raidSnapshot(this.raid))
        }
      }),
      eventBus.on('cmd:speed', ({ speed }) => { this.speed = speed === 2 ? 2 : 1 }),
      eventBus.on(EVENTS.CMD_PAUSE, ({ paused, source }) => {
        if (source === 'user') this.userPaused = Boolean(paused)
        else this.paused = Boolean(paused)
      }),
      eventBus.on(EVENTS.CMD_RECENTER, () => {
        this.cameras.main.centerOn(720, 500)
        if (this.baseZoom) this.cameras.main.setZoom(this.baseZoom)
      }),
    ]
    this.events.once('shutdown', () => this.offs.forEach((off) => off()))
    this.events.once('destroy', () => this.offs.forEach((off) => off()))
  }

  setPhase(phase) {
    this.phase = phase
    if (phase === 'peace') {
      this.clearBattleUnits()
      this.raid = null
      this.spawnCivilians()
    }
    if (phase === 'setup') {
      playSfx('horn', this.save?.settings)
      this.showSetupHeroes()
      this.popText(720, 215, '📯 RAID INCOMING!', '#ff5a4e', 48)
    }
    if (phase === 'gather') {
      this.clearBattleUnits()
      for (const w of this.workers) { w.state = 'toNode'; w.wait = Math.random() * 0.8 }
      this.popText(720, 250, '🧺 Workers gather supplies!', '#b6f09c', 36)
    }
    this.refreshGateLabels()
  }

  makeHeroUnit(heroId) {
    return this.makeUnit(null, heroId === 'dragon' || heroId === 'sunknight' ? 96 : 88, 'hero', `hero_${heroId}`)
  }

  showSetupHeroes() {
    this.clearBattleUnits()
    if (!this.save) return
    for (const gateKey of getUnlockedGates(this.save.townStage || 1)) {
      const gate = GATES[gateKey]
      const uids = this.save.assignments?.[gateKey] || []
      uids.forEach((uid, i) => {
        const hero = this.save.roster.find((h) => h.uid === uid)
        if (!hero) return
        const unit = this.makeHeroUnit(hero.id)
        const laneOff = (i - (uids.length - 1) / 2) * 62
        const x = gate.x - gate.outX * 88 + (gate.dy !== 0 ? laneOff : 0)
        const y = gate.y - gate.outY * 88 + 26 + (gate.dx !== 0 ? laneOff : 0)
        const entry = { unit, x, y, walkPhase: i * 1.3, facing: gate.outX < 0 ? -1 : 1, alpha: 1 }
        unit.setPosition(x, y)
        this.heroUnits.set(uid, entry)
        this.animateUnit(unit, entry, 0, false)
      })
    }
  }

  clearBattleUnits() {
    for (const { unit } of this.heroUnits.values()) unit.destroy()
    for (const { unit } of this.enemyUnits.values()) unit.destroy()
    this.heroUnits.clear()
    this.enemyUnits.clear()
    this.projGfx?.clear()
    this.focusGfx?.clear()
  }

  startRaid(save) {
    this.save = save
    this.phase = 'battle'
    this.userPaused = false
    this.speed = 1
    this.clearBattleUnits()
    this.raid = createRaid(save)
    for (const h of this.raid.heroes) {
      this.heroUnits.set(h.uid, { unit: this.makeHeroUnit(h.heroId) })
    }
    this.popText(720, 215, '⚔️ Heroes, to the gates!', '#ffd93d', 44)
    this.refreshGateLabels()
    eventBus.emit(EVENTS.HUD_UPDATE, raidSnapshot(this.raid))
  }

  syncBattleUnits(dt) {
    const run = this.raid
    for (const h of run.heroes) {
      const entry = this.heroUnits.get(h.uid)
      if (!entry) continue
      entry.unit.setVisible(true)
      this.animateUnit(entry.unit, { ...h, alpha: h.dead ? 0.85 : 1 }, dt, h.state === 'rush' || (h.lunge || 0) <= 0 && false)
      this.setHpBar(entry.unit, h.hp / h.maxHp)
    }
    for (const e of run.enemies) {
      let entry = this.enemyUnits.get(e.uid)
      if (!entry) {
        const unit = this.makeUnit(null, e.isBoss ? 124 : e.enemyId.includes('slime') ? 76 : 84, 'enemy', `enemy_${e.enemyId}`)
        entry = { unit }
        this.enemyUnits.set(e.uid, entry)
      }
      entry.unit.setVisible(true)
      this.animateUnit(entry.unit, { ...e, alpha: e.dead ? 0.85 : 1 }, dt, !e.dead)
      this.setHpBar(entry.unit, e.hp / e.maxHp)
    }
    // Focus marker
    const fg = this.focusGfx
    fg.clear()
    const focus = run.focusUid ? run.enemies.find((e) => e.uid === run.focusUid && !e.dead) : null
    if (focus) {
      fg.lineStyle(5, 0xff5a4e, 1)
      fg.strokeCircle(focus.x, focus.y - 42, 52 + Math.sin(this.timeSec * 6) * 5)
    }
    const g = this.projGfx
    g.clear()
    for (const p of run.projectiles) {
      const col = p.team === 'hero' ? 0x9fdcff : 0xffa53d
      g.fillStyle(col, 0.35); g.fillCircle(p.x, p.y, 16)
      g.fillStyle(col, 1); g.fillCircle(p.x, p.y, 8.5)
      g.fillStyle(0xffffff, 0.95); g.fillCircle(p.x - 2, p.y - 2, 3.5)
    }
    for (const ev of run.events.splice(0)) {
      if (ev.type === 'hit' && ev.amount >= 18) this.popText(ev.x, ev.y, `${ev.amount}`, ev.crit ? '#ffd93d' : '#ffffff', ev.crit ? 36 : 25)
      else if (ev.type === 'heal') this.popText(ev.x, ev.y, `+${ev.amount}`, '#7be382', 25)
      else if (ev.type === 'coin') this.popText(ev.x, ev.y, `+🪙${ev.amount}`, '#ffd93d', 23)
      else if (ev.type === 'ability') { this.popText(ev.x, ev.y, `${ev.icon} ${ev.name}!`, '#ffd93d', 34); this.burst(ev.x, ev.y + 30, 0xffd93d, 22, 150) }
      else if (ev.type === 'death') this.burst(ev.x, ev.y - 30, ev.team === 'enemy' ? 0xa8d97a : 0xffd93d, ev.isBoss ? 36 : 15, ev.isBoss ? 180 : 110)
      else if (ev.type === 'impact') this.burst(ev.x, ev.y, ev.team === 'hero' ? 0x9fdcff : 0xffa53d, 7, 64)
      else if (ev.type === 'gateHit') this.burst(ev.x, ev.y, 0xc9d4e0, 5, 55)
      else if (ev.type === 'gateDown') { this.popText(ev.x, ev.y - 80, '💥 GATE DOWN!', '#ff5a4e', 38); this.cameras.main.shake(220, 0.006) }
      else if (ev.type === 'keepHit') this.burst(ev.x, ev.y, 0xe05252, 8, 80)
    }
  }

  update(time, deltaMs) {
    if (this.paused || this.userPaused) return
    const dt = Math.min(0.05, deltaMs / 1000) * (this.phase === 'battle' ? this.speed : 1)
    this.timeSec += dt
    this.updateCivilians(dt)
    if (this.phase === 'setup') {
      for (const entry of this.heroUnits.values()) this.animateUnit(entry.unit, entry, dt, false)
    }
    if (this.phase === 'battle' && this.raid) {
      let remaining = dt
      while (remaining > 0 && !this.raid.outcome) {
        const step = Math.min(1 / 30, remaining)
        stepRaid(this.raid, step)
        remaining -= step
      }
      this.syncBattleUnits(dt)
      this.hudTimer -= dt
      if (this.hudTimer <= 0) {
        this.hudTimer = 0.15
        eventBus.emit(EVENTS.HUD_UPDATE, raidSnapshot(this.raid))
        this.refreshGateLabels()
      }
      if (this.raid.outcome && !this.raid.settled) {
        this.raid.settled = true
        const run = this.raid
        eventBus.emit(EVENTS.HUD_UPDATE, raidSnapshot(run))
        eventBus.emit(EVENTS.PHASE_CHANGE, {
          phase: 'raidEnd',
          outcome: run.outcome,
          summary: {
            raidNo: run.raidNo, chapterId: run.chapterId, outcome: run.outcome,
            kills: run.kills, totalEnemies: run.totalEnemies, bounty: run.bounty,
            clearBonus: run.outcome === 'victory' ? run.clearBonus : Math.round(run.clearBonus * 0.4),
            keepHp: run.keepHp, keepMaxHp: run.keepMaxHp, hasBoss: run.hasBoss,
            heroesAlive: run.heroes.filter((h) => !h.dead).length, heroesTotal: run.heroes.length,
            difficulty: run.difficulty,
          },
        })
      }
    }
  }
}
