// Four Gates! — HD detailed pixel-art diorama (approved HD pixel proof).
// All units/buildings/trees/terrain are generated HD pixel sprites/textures
// (src/assets/pixelhd), nearest-neighbor + DPR rendering for crisp edges.
// Gameplay unchanged:
// peace civilians/workers, raid horn + setup, pre-assigned gate defense,
// auto-battle + Rally, gathering.
import Phaser from 'phaser'
import { GATES, GATE_KEYS, getUnlockedGates } from '../game/config.js'
import { createRaid, raidSnapshot, stepRaid, triggerRally } from '../game/raid.js'
import { EVENTS, eventBus } from '../game/eventBus.js'
import { playSfx } from '../game/audio.js'

const CLASH = import.meta.glob('../assets/pixelhd/*.webp', { eager: true, query: '?url', import: 'default' })
const SPRITES = {}
for (const [path, url] of Object.entries(CLASH)) SPRITES[path.split('/').pop().replace('.webp', '')] = url

const HOUSES = [
  { x: 452, y: 355, img: 'house_red' }, { x: 990, y: 355, img: 'house_blue' },
  { x: 452, y: 612, img: 'house_purple' }, { x: 992, y: 612, img: 'house_red' },
  { x: 372, y: 330, img: 'house_blue' }, { x: 1072, y: 330, img: 'house_purple' },
  { x: 372, y: 615, img: 'house_red' }, { x: 1072, y: 615, img: 'house_blue' },
]
const NODES = {
  wood: { x: 235, y: 225, label: '🪵 Forest', img: 'forest' },
  food: { x: 250, y: 720, label: '🌾 Fields', img: 'wheat' },
  stone: { x: 1205, y: 220, label: '🪨 Quarry', img: 'quarry' },
}
const CIV_SPRITES = ['villager_man', 'villager_woman', 'villager_elder', 'villager_girl', 'villager_kid']

function rr(g, x, y, w, h, r, color, alpha = 1) {
  g.fillStyle(color, alpha); g.fillRoundedRect(x, y, w, h, r)
}

export default class SmoothTownScene extends Phaser.Scene {
  constructor() {
    super('SmoothTownScene')
    this.save = null
    this.phase = 'peace'
    this.civilians = []
    this.workers = []
    this.heroUnits = new Map()
    this.enemyUnits = new Map()
    this.raid = null
    this.paused = false
    this.hudTimer = 0
    this.timeSec = 0
  }

  preload() {
    for (const [name, url] of Object.entries(SPRITES)) this.load.image(`px_${name}`, url)
  }

  create() {
    this.save = this.game.registry.get('save')
    this.cameras.main.setBackgroundColor('#79c25f')
    this.drawWorld()
    this.spawnCivilians()
    this.setupCamera()
    this.bindEvents()
    this.refreshGateLabels()
  }

  img(name, x, y, height, depth = null) {
    const s = this.add.image(x, y, `px_${name}`).setOrigin(0.5, 1)
    s.setScale(height / s.height)
    s.setDepth(depth ?? (300 + y))
    return s
  }

  shadowAt(x, y, w, depth = 250) {
    const g = this.add.graphics().setDepth(depth)
    g.fillStyle(0x1e3a1a, 0.20); g.fillEllipse(x, y, w, w * 0.24)
    return g
  }

  building(name, x, y, height) {
    this.shadowAt(x, y - 4, height * 0.95, 260 + y * 0.1)
    return this.img(name, x, y, height)
  }

  drawWorld() {
    // Detailed HD pixel terrain textures (mirror-tiled, seamless)
    const grass = this.add.tileSprite(720, 460, 3040, 2120, 'px_tex_grass').setDepth(-100)
    grass.setTileScale(0.42)
    const g = this.add.graphics().setDepth(-90)
    // Rivers: water texture strips with sandy banks
    const riverStrip = (x) => {
      const bank = this.add.tileSprite(x, 460, 74, 2120, 'px_tex_road').setDepth(-95)
      bank.setTileScale(0.3)
      const water = this.add.tileSprite(x, 460, 54, 2120, 'px_tex_water').setDepth(-94)
      water.setTileScale(0.3)
    }
    riverStrip(332)
    riverStrip(1112)
    // Dirt roads from each gate outward + town cross roads
    for (const key of GATE_KEYS) {
      const gate = GATES[key]
      const len = 1180
      const cx = gate.x + gate.outX * (len / 2 - 60)
      const cy = gate.y + gate.outY * (len / 2 - 60)
      const road = this.add.tileSprite(cx, cy, len, 96, 'px_tex_road').setDepth(-93)
      road.setTileScale(0.32)
      road.setRotation(Math.atan2(gate.outY, gate.outX))
    }
    // Cobblestone plaza
    const plaza = this.add.tileSprite(720, 478, 520, 360, 'px_tex_cobble')
    plaza.setTint(0xf2e2bc).setDepth(-92)
    plaza.setTileScale(0.46)
    const plazaMask = this.make.graphics({ x: 0, y: 0 }, false)
    plazaMask.fillStyle(0xffffff, 1); plazaMask.fillEllipse(720, 478, 520, 360)
    plaza.setMask(plazaMask.createGeometryMask())
    g.lineStyle(7, 0x9a7b4f, 0.55); g.strokeEllipse(720, 478, 520, 360)
    // Wall ring from generated wall segments
    const wallSeg = (x, y, rot) => {
      const s = this.img('wall', x, y, 62, 280 + y * 0.1)
      s.setRotation(rot)
    }
    for (let x = 545; x <= 900; x += 88) { if (Math.abs(x - 720) > 70) { wallSeg(x, 318, 0); wallSeg(x, 652, 0) } }
    for (let y = 360; y <= 575; y += 82) { if (Math.abs(y - 460) > 70) { wallSeg(497, y + 26, Math.PI / 2); wallSeg(943, y + 26, Math.PI / 2) } }
    // Resource nodes + fields
    this.building('forest', NODES.wood.x, NODES.wood.y + 55, 185)
    this.building('wheat', NODES.food.x, NODES.food.y + 45, 150)
    this.building('wheat', 1185, 752, 140)
    this.building('quarry', NODES.stone.x, NODES.stone.y + 50, 165)
    // Trees scattered with breathing room
    const trees = [[150, 420, 'tree_round'], [150, 130, 'tree_pine'], [455, 150, 'tree_round'], [985, 150, 'tree_pine'],
      [1305, 430, 'tree_round'], [1305, 650, 'tree_pine'], [455, 800, 'tree_pine'], [985, 805, 'tree_round'],
      [120, 850, 'tree_round'], [1330, 140, 'tree_round'], [610, 155, 'tree_pine'], [835, 155, 'tree_round']]
    for (const [x, y, t] of trees) this.building(t, x, y + 45, 125)
    for (const [x, y] of [[565, 705], [885, 705], [540, 255], [905, 255], [180, 590], [1265, 590]]) this.building('bush', x, y, 62)
    for (const [x, y] of [[150, 760], [1290, 760], [150, 300], [1290, 300]]) this.building('fence', x, y, 56)
    // Town buildings — spread out
    for (const h of HOUSES) this.building(h.img, h.x, h.y + 42, 112)
    this.building('keep', 720, 512, 222)
    this.building('market', 578, 660, 122)
    this.building('stall', 868, 660, 110)
    this.building('fountain', 724, 692, 96)
    this.building('forge', 425, 528, 112)
    this.building('portal', 1018, 528, 128)
    this.building('barracks', 592, 338, 104)
    this.building('mill', 1092, 548, 150)
    this.building('playground', 962, 700, 92)
    this.building('crates', 492, 692, 64)
    for (const [x, y] of [[628, 440], [816, 440], [628, 575], [816, 575]]) this.building('lamp', x, y + 30, 74)
    // Gates
    this.gateSprites = {}
    for (const key of GATE_KEYS) {
      const gate = GATES[key]
      this.shadowAt(gate.x, gate.y + 30, 150, 270)
      this.gateSprites[key] = this.img('gatehouse', gate.x, gate.y + 52, 168)
    }
    for (const node of Object.values(NODES)) {
      this.add.text(node.x, node.y - 95, node.label, {
        fontFamily: 'Arial, sans-serif', fontSize: '26px', fontStyle: 'bold', color: '#ffffff',
        stroke: '#2e4a22', strokeThickness: 6,
      }).setOrigin(0.5).setDepth(900)
    }
    this.gateGfx = this.add.graphics().setDepth(940)
    this.gateLabels = {}
    for (const key of GATE_KEYS) {
      const gate = GATES[key]
      const ly = key === 'N' ? gate.y - 118 : gate.y - 132
      this.gateLabels[key] = this.add.text(gate.x, ly, '', {
        fontFamily: 'Arial, sans-serif', fontSize: '27px', fontStyle: 'bold', color: '#ffffff',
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
          rr(g, gate.x - w / 2, gate.y - 168, w, 16, 8, 0x2b1608, 0.88)
          rr(g, gate.x - w / 2 + 2, gate.y - 166, (w - 4) * frac, 12, 6, frac > 0.35 ? 0x58c94e : 0xe05252)
        }
      }
    }
  }

  // ── Sprite units ──────────────────────────────────────────────────────────
  makeUnit(sprite, height, kind = 'civilian') {
    const c = this.add.container(0, 0)
    const shadowG = this.add.graphics()
    shadowG.fillStyle(0x1e3a1a, 0.30); shadowG.fillEllipse(0, 3, height * 0.62, height * 0.20)
    const ring = this.add.graphics()
    if (kind === 'hero' || kind === 'enemy') {
      ring.lineStyle(5, kind === 'hero' ? 0xffc93d : 0xe03a6a, 0.95)
      ring.strokeEllipse(0, 2, height * 0.72, height * 0.24)
    }
    const img = this.add.image(0, 0, `px_${sprite}`).setOrigin(0.5, 1)
    img.setScale(height / img.height)
    const hpBar = this.add.graphics()
    c.add([shadowG, ring, img, hpBar])
    c.userData = { img, hpBar, kind, height, baseScale: img.scaleX }
    return c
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
    const bob = moving ? Math.abs(Math.sin(phase)) * 6 : Math.sin(this.timeSec * 2.4 + phase) * 1.8
    const lunge = u.lunge > 0 ? Math.sin((0.18 - u.lunge) / 0.18 * Math.PI) * 14 : 0
    const dir = u.facing || 1
    unit.setPosition(u.x + lunge * dir, u.y - bob)
    unit.setDepth(400 + u.y)
    const img = unit.userData.img
    const squash = moving ? 1 + Math.sin(phase * 2) * 0.045 : 1 + Math.sin(this.timeSec * 2.4 + phase) * 0.015
    img.setScale(unit.userData.baseScale * dir, unit.userData.baseScale * squash)
    img.setRotation(moving ? Math.sin(phase) * 0.055 : Math.sin(this.timeSec * 1.8 + phase) * 0.02)
    if (u.flash > 0) img.setTintFill(0xffffff)
    else img.clearTint()
    unit.setAlpha(u.alpha ?? 1)
  }

  spawnCivilians() {
    for (const c of this.civilians) c.unit.destroy()
    for (const w of this.workers) w.unit.destroy()
    this.civilians = []
    this.workers = []
    const pop = this.save?.population || 24
    const count = Math.max(9, Math.min(16, Math.round(pop * 0.55)))
    const spots = [
      [720, 585], [655, 555], [790, 558], [845, 620], [612, 632], [700, 640], [765, 632],
      [600, 500], [848, 500], [678, 520], [768, 518], [720, 700], [565, 440], [880, 440],
      [650, 690], [800, 692],
    ]
    for (let i = 0; i < count; i++) {
      const sprite = CIV_SPRITES[i % CIV_SPRITES.length]
      const kid = sprite.includes('kid') || sprite.includes('girl')
      const unit = this.makeUnit(sprite, kid ? 52 : 66)
      const [x, y] = spots[i % spots.length]
      this.civilians.push({
        unit, x: x + (i % 3) * 16, y, tx: x, ty: y, kid, alpha: 1,
        wait: Math.random() * 3, walkPhase: Math.random() * 6, spd: kid ? 72 : 46,
        home: HOUSES[i % HOUSES.length], facing: 1,
      })
    }
    const nodeKeys = Object.keys(NODES)
    for (let i = 0; i < 6; i++) {
      const unit = this.makeUnit(i % 2 ? 'worker_logs' : 'worker_sack', 72)
      this.workers.push({
        unit, x: 720, y: 600, node: nodeKeys[i % 3], state: 'toNode', wait: i * 1.7,
        walkPhase: Math.random() * 6, spd: 80, facing: 1, alpha: 1,
      })
    }
  }

  updateCivilians(dt) {
    const indoors = this.phase === 'setup' || this.phase === 'battle'
    for (const c of this.civilians) {
      let moving = false
      if (indoors) {
        const hx = c.home.x; const hy = c.home.y + 46
        const d = Math.hypot(hx - c.x, hy - c.y)
        if (d > 10) {
          c.x += ((hx - c.x) / d) * Math.min(d, 165 * dt)
          c.y += ((hy - c.y) / d) * Math.min(d, 165 * dt)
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
          const anchors = c.kid ? [[905, 640], [845, 620], [790, 600], [720, 640]]
            : [[720, 600], [612, 632], [828, 632], [655, 520], [790, 520], [720, 690], [600, 560], [850, 560]]
          const [ax, ay] = anchors[Math.floor(Math.random() * anchors.length)]
          c.tx = ax + (Math.random() - 0.5) * 100
          c.ty = ay + (Math.random() - 0.5) * 64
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
        const spd = this.phase === 'gather' ? 128 : w.spd
        w.x += ((dest.x - w.x) / d) * Math.min(d, spd * dt)
        w.y += ((dest.y - w.y) / d) * Math.min(d, spd * dt)
        w.walkPhase += dt * 10.5; moving = true
        w.facing = dest.x >= w.x ? 1 : -1
      } else if (w.state === 'toNode') {
        w.state = 'chop'; w.wait = 1.6
        this.popText(node.x, node.y - 60, '+4', '#ffffff')
      } else if (w.state === 'chop') {
        w.state = 'return'
      } else {
        w.state = 'toNode'
        w.node = Object.keys(NODES)[Math.floor(Math.random() * 3)]
        w.wait = this.phase === 'gather' ? 0.2 : 1 + Math.random() * 3
      }
      if (w.state === 'chop') w.lunge = 0.15
      else w.lunge = 0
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
      const w = this.scale.width; const h = this.scale.height
      const zoom = Phaser.Math.Clamp(Math.min(w / 1600, h / 880), 0.3, 2.2)
      cam.setZoom(zoom)
      cam.centerOn(720, 515)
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
      if (drag && !drag.moved && (this.phase === 'peace' || this.phase === 'setup')) {
        const wp = cam.getWorldPoint(p.x, p.y)
        for (const key of GATE_KEYS) {
          const gate = GATES[key]
          if (Math.hypot(wp.x - gate.x, wp.y - gate.y) < 110) {
            eventBus.emit(EVENTS.GATE_SELECT, { gateKey: key })
            break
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
        this.save = save
        if (popChanged && this.phase === 'peace') this.spawnCivilians()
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
        }
      }),
      eventBus.on(EVENTS.CMD_PAUSE, ({ paused }) => { this.paused = Boolean(paused) }),
      eventBus.on(EVENTS.CMD_RECENTER, () => {
        this.cameras.main.centerOn(720, 470)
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
    return this.makeUnit(heroId, heroId === 'dragon' ? 96 : 88, 'hero')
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
  }

  startRaid(save) {
    this.save = save
    this.phase = 'battle'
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
      entry.unit.setVisible(!h.dead)
      if (!h.dead) {
        this.animateUnit(entry.unit, { ...h, alpha: 1 }, dt, h.state === 'rush')
        this.setHpBar(entry.unit, h.hp / h.maxHp)
      }
    }
    for (const e of run.enemies) {
      let entry = this.enemyUnits.get(e.uid)
      if (!entry) {
        const isSlime = e.enemyId.includes('slime')
        const unit = this.makeUnit(e.enemyId, e.isBoss ? 128 : isSlime ? 76 : 82, 'enemy')
        entry = { unit }
        this.enemyUnits.set(e.uid, entry)
      }
      entry.unit.setVisible(!e.dead)
      if (!e.dead) {
        this.animateUnit(entry.unit, { ...e, alpha: 1 }, dt, true)
        this.setHpBar(entry.unit, e.hp / e.maxHp)
      }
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
      else if (ev.type === 'death') this.burst(ev.x, ev.y - 30, ev.team === 'enemy' ? 0xa8d97a : 0xffd93d, ev.isBoss ? 36 : 15, ev.isBoss ? 180 : 110)
      else if (ev.type === 'impact') this.burst(ev.x, ev.y, ev.team === 'hero' ? 0x9fdcff : 0xffa53d, 7, 64)
      else if (ev.type === 'gateHit') this.burst(ev.x, ev.y, 0xc9d4e0, 5, 55)
      else if (ev.type === 'gateDown') { this.popText(ev.x, ev.y - 80, '💥 GATE DOWN!', '#ff5a4e', 38); this.cameras.main.shake(220, 0.006) }
      else if (ev.type === 'keepHit') this.burst(ev.x, ev.y, 0xe05252, 8, 80)
    }
  }

  update(time, deltaMs) {
    if (this.paused) return
    const dt = Math.min(0.05, deltaMs / 1000)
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
