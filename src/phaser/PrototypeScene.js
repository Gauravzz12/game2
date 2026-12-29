// Four Gates! — finished first prototype scene.
// Pre-overhaul design restored: original animated pixel unit sheets +
// world buildings, plus agent-sprite-forge civilians/props/terrain
// (src/assets/sprites/forge, extracted via extract_prop_pack /
// extract_terrain_tiles, host_image route). Mechanics: living town,
// raid horn + setup, pre-assigned gate defense, auto-battle with
// player controls (pause/speed/rally/abilities/focus-fire), gathering.
import Phaser from 'phaser'
import { GATES, GATE_KEYS, HERO_DEFS, ENEMY_DEFS, WORLD, getUnlockedGates } from '../game/config.js'
import { createRaid, raidSnapshot, stepRaid, triggerRally, triggerAbility, setFocus } from '../game/raid.js'
import { EVENTS, eventBus } from '../game/eventBus.js'
import { playSfx } from '../game/audio.js'

const FORGE = import.meta.glob('../assets/sprites/forge/*.png', { eager: true, query: '?url', import: 'default' })
const WORLD_MODS = import.meta.glob('../assets/sprites/world/*.png', { eager: true, query: '?url', import: 'default' })
const UNITS = import.meta.glob('../assets/sprites/units/*.png', { eager: true, query: '?url', import: 'default' })
const CIVS = import.meta.glob('../assets/sprites/civilians/*.png', { eager: true, query: '?url', import: 'default' })
const byName = (mods) => {
  const m = {}
  for (const [p, u] of Object.entries(mods)) m[p.split('/').pop().replace('.png', '')] = u
  return m
}
const FORGE_URLS = byName(FORGE)
const WORLD_URLS = byName(WORLD_MODS)
const UNIT_URLS = byName(UNITS)
const CIV_URLS = byName(CIVS)

const HOUSES = [
  { x: 252, y: 600, img: 'house_red' }, { x: 668, y: 600, img: 'house_blue' },
  { x: 252, y: 1092, img: 'house_blue' }, { x: 668, y: 1092, img: 'house_red' },
]
// Expansion houses appear outside the walls, 2 per Expand Town level.
const EXPANSION_HOUSES = [
  { x: 118, y: 560, img: 'house_blue' }, { x: 802, y: 560, img: 'house_red' },
  { x: 118, y: 1140, img: 'house_red' }, { x: 802, y: 1140, img: 'house_blue' },
  { x: 262, y: 392, img: 'house_red' }, { x: 658, y: 392, img: 'house_blue' },
  { x: 262, y: 1318, img: 'house_blue' }, { x: 658, y: 1318, img: 'house_red' },
  { x: 118, y: 850, img: 'house_red' }, { x: 802, y: 850, img: 'house_blue' },
]
const NODES = {
  wood: { x: 150, y: 230, label: '🪵 Forest', img: 'forest' },
  food: { x: 150, y: 1470, label: '🌾 Fields', img: 'wheat' },
  stone: { x: 770, y: 230, label: '🪨 Quarry', img: 'quarry' },
}
const CIV_SPRITES = ['villager_man', 'villager_woman', 'villager_elder', 'villager_baker', 'villager_girl', 'villager_kid']
const GATHERER_SPRITES = { wood: 'gatherer_wood', food: 'gatherer_food', stone: 'gatherer_stone' }
const ROLE_POPUP = { wood: '+4 🪵', food: '+4 🌾', stone: '+4 🪨' }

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
      if (url) this.load.spritesheet(`hero_${id}`, url, { frameWidth: 48, frameHeight: 48 })
    }
    for (const [name, url] of Object.entries(CIV_URLS)) {
      this.load.spritesheet(`civ_${name}`, url, { frameWidth: 48, frameHeight: 48 })
    }
    for (const id of Object.keys(ENEMY_DEFS)) {
      const url = UNIT_URLS[`enemy_${id}`]
      if (url) this.load.spritesheet(`enemy_${id}`, url, { frameWidth: 48, frameHeight: 48 })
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
      const defs = { idle: [0, 1, 3, -1], walk: [8, 11, 9, -1], attack: [24, 27, 12, 0], hurt: [40, 41, 10, 0], death: [42, 43, 5, 0], work: [24, 27, 8, -1], carry: [46, 49, 8, -1] }
      for (const [i, d] of ['down', 'up', 'right', 'left'].entries()) {
        defs[`idle_${d}`] = [i * 2, i * 2 + 1, 3, -1]
        defs[`walk_${d}`] = [8 + i * 4, 11 + i * 4, 9, -1]
        defs[`attack_${d}`] = [24 + i * 4, 27 + i * 4, 12, 0]
        defs[`work_${d}`] = [24 + i * 4, 27 + i * 4, 8, -1]
        defs[`carry_${d}`] = [46, 49, 8, -1]
      }
      for (const [name, [start, end, frameRate, repeat]] of Object.entries(defs)) {
        const animKey = `${key}_${name}`
        if (!this.anims.exists(animKey)) {
          this.anims.create({ key: animKey, frames: this.anims.generateFrameNumbers(key, { start, end }), frameRate, repeat })
        }
      }
    }
    for (const id of Object.keys(HERO_DEFS)) mk(`hero_${id}`)
    for (const id of Object.keys(ENEMY_DEFS)) mk(`enemy_${id}`)
    for (const name of Object.keys(CIV_URLS)) {
      const key = `civ_${name}`
      if (!this.textures.exists(key)) continue
      const defs = { idle: [0, 1, 3, -1], walk: [8, 11, 9, -1], work: [24, 27, 8, -1], carry: [46, 49, 8, -1], hurt: [40, 41, 10, 0], death: [42, 43, 5, 0] }
      for (const [i, d] of ['down', 'up', 'right', 'left'].entries()) {
        defs[`idle_${d}`] = [i * 2, i * 2 + 1, 3, -1]
        defs[`walk_${d}`] = [8 + i * 4, 11 + i * 4, 9, -1]
        defs[`work_${d}`] = [24 + i * 4, 27 + i * 4, 8, -1]
        defs[`carry_${d}`] = [46, 49, 8, -1]
      }
      for (const [anim, [start, end, frameRate, repeat]] of Object.entries(defs)) {
        const animKey = `${key}_${anim}`
        if (!this.anims.exists(animKey)) {
          this.anims.create({ key: animKey, frames: this.anims.generateFrameNumbers(key, { start, end }), frameRate, repeat })
        }
      }
    }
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
    const grass = this.add.tileSprite(WORLD.CX, WORLD.CY, 2200, 2800, 'forge_tex_grass').setDepth(-100)
    grass.setTileScale(0.55)
    // River down the east side, fields/forest west — portrait lanes stay clear
    const bank = this.add.tileSprite(878, WORLD.CY, 84, 2800, 'forge_tex_road').setDepth(-96); bank.setTileScale(0.45)
    const water = this.add.tileSprite(878, WORLD.CY, 62, 2800, 'forge_tex_water').setDepth(-95); water.setTileScale(0.45)
    for (const key of GATE_KEYS) {
      const gate = GATES[key]
      const len = key === 'N' || key === 'S' ? 980 : 760
      const road = this.add.tileSprite(gate.x + gate.outX * (len / 2 - 30), gate.y + gate.outY * (len / 2 - 30), len, 104, 'forge_tex_road').setDepth(-94)
      road.setTileScale(0.45)
      road.setRotation(Math.atan2(gate.outY, gate.outX))
    }
    this.drawPavement()
    this.drawWalls(0)
    this.building('forge_forest', NODES.wood.x, NODES.wood.y + 70, 210)
    this.building('forge_wheat', NODES.food.x, NODES.food.y + 55, 175)
    this.building('forge_quarry', NODES.stone.x, NODES.stone.y + 60, 185)
    const trees = [[90, 430, 'forge_tree_round'], [830, 430, 'forge_tree_pine'], [90, 1270, 'forge_tree_pine'],
      [830, 1270, 'forge_tree_round'], [300, 150, 'forge_tree_pine'], [620, 150, 'forge_tree_round'],
      [300, 1560, 'forge_tree_round'], [620, 1560, 'forge_tree_pine'], [60, 700, 'forge_tree_round'], [860, 1020, 'forge_tree_round']]
    for (const [x, y, tr] of trees) this.building(tr, x, y + 55, 140)
    // Big town, spread inside walls: houses corners, keep center, services south
    for (const h of HOUSES) this.building(`forge_${h.img}`, h.x, h.y + 48, 124)
    this.building('world_bldg_keep', WORLD.CX, WORLD.CY + 78, 248)
    this.building('forge_stall', 292, 1168, 116)
    this.building('forge_fountain', WORLD.CX, 1196, 100)
    this.building('forge_playground', 630, 1168, 108)
    this.building('world_bldg_forge', 276, 972, 108)
    this.building('world_bldg_portal', 618, 988, 112)
    this.building('world_bldg_barracks', 276, 716, 104)
    this.building('world_bldg_mill', 792, 1410, 158)
    for (const [x, y] of [[356, 742], [564, 742]]) this.building('forge_lamp', x, y + 34, 86)
    this.expansionGroup = this.add.container(0, 0).setDepth(0)
    this.drawExpansion()
    this.gateSprites = {}
    // Each gate faces outward: N = back view (tunnel leads north),
    // S = front view, W = side profile arch west, E = mirrored profile.
    const GATE_ART = {
      N: { key: 'world_gatehouse_north', dx: 0, dy: 72, h: 188 },
      S: { key: 'world_gatehouse', dx: 0, dy: 64, h: 188 },
      W: { key: 'world_gatehouse_west', dx: 46, dy: 66, h: 176 },
      E: { key: 'world_gatehouse_west', dx: -46, dy: 66, h: 176, flip: true },
    }
    for (const key of GATE_KEYS) {
      const gate = GATES[key]
      const art = GATE_ART[key]
      this.shadowAt(gate.x + art.dx * 0.5, gate.y + 38, 165, 270)
      const spr = this.img(art.key, gate.x + art.dx, gate.y + art.dy, art.h)
      if (art.flip) spr.setFlipX(true)
      this.gateSprites[key] = spr
    }
    for (const node of Object.values(NODES)) {
      this.add.text(node.x, node.y - 105, node.label, {
        fontFamily: 'Arial, sans-serif', fontSize: '30px', fontStyle: 'bold', color: '#ffffff',
        stroke: '#2e4a22', strokeThickness: 7,
      }).setOrigin(0.5).setDepth(900)
    }
    this.gateGfx = this.add.graphics().setDepth(1390)
    this.focusGfx = this.add.graphics().setDepth(1150)
    this.gateLabels = {}
    for (const key of GATE_KEYS) {
      const gate = GATES[key]
      const lx = gate.x + (key === 'W' ? -6 : key === 'E' ? 6 : 0)
      const ly = gate.y + (key === 'S' ? 118 : key === 'N' ? -138 : -128)
      this.gateLabels[key] = this.add.text(lx, ly, '', {
        fontFamily: 'Arial, sans-serif', fontSize: '31px', fontStyle: 'bold', color: '#ffffff',
        stroke: '#3a2415', strokeThickness: 8, align: 'center',
        backgroundColor: '#00000066', padding: { x: 12, y: 5 },
      }).setOrigin(0.5).setDepth(1400)
    }
    this.projGfx = this.add.graphics().setDepth(1100)
  }

  // Paved town interior: cobble streets connect all 4 gates to the central
  // plaza/keep, buildings sit on pavement, grass remains only as garden
  // yards. Stone curbs border every paved edge — no patchy grey rectangles.
  drawPavement() {
    const x0 = 172, x1 = 748, y0 = 482, y1 = 1218, cx = WORLD.CX, cy = WORLD.CY
    const cobble = (x, y, w, h, depth, tint) => {
      const t = this.add.tileSprite(x, y, w, h, 'forge_tex_cobble').setDepth(depth)
      t.setTileScale(0.5); t.setTint(tint); return t
    }
    // Whole built-up interior paved, warm sunlit cobble
    cobble(cx, cy, x1 - x0, y1 - y0, -93, 0xf3e3bd)
    // Main cross avenues gate-to-gate, slightly deeper tone
    cobble(cx, cy, 168, y1 - y0, -92, 0xe6cf9e)
    cobble(cx, cy, x1 - x0, 168, -92, 0xe6cf9e)
    // Central plaza around keep + fountain
    const plaza = cobble(cx, cy + 96, 400, 470, -91, 0xf8ecc9)
    const pm = this.make.graphics({ x: 0, y: 0 }, false)
    pm.fillStyle(0xffffff, 1); pm.fillEllipse(cx, cy + 96, 400, 470)
    plaza.setMask(pm.createGeometryMask())
    // Gate aprons: pavement spills out through each arch onto the dirt road
    for (const key of GATE_KEYS) {
      const g = GATES[key]
      const vert = key === 'N' || key === 'S'
      cobble(g.x + g.outX * 62, g.y + g.outY * 62, vert ? 190 : 210, vert ? 210 : 190, -91, 0xeed9ab)
    }
    // Garden yards (grass) at the house corners + playground corner
    const yards = [[252, 612, 196, 168], [668, 612, 196, 168], [252, 1104, 196, 168], [652, 1104, 210, 168]]
    for (const [x, y, w, h] of yards) {
      const t = this.add.tileSprite(x, y, w, h, 'forge_tex_grass').setDepth(-87)
      t.setTileScale(0.5)
      const m = this.make.graphics({ x: 0, y: 0 }, false)
      m.fillStyle(0xffffff, 1); m.fillRoundedRect(x - w / 2, y - h / 2, w, h, 42)
      t.setMask(m.createGeometryMask())
    }
    // Stone curbs + avenue edge lines + plaza ring
    const curb = this.add.graphics().setDepth(-89)
    curb.lineStyle(7, 0x9a8560, 1); curb.strokeRect(x0 + 4, y0 + 4, x1 - x0 - 8, y1 - y0 - 8)
    curb.lineStyle(5, 0xb39b6d, 0.95)
    curb.lineBetween(cx - 84, y0 + 6, cx - 84, y1 - 6); curb.lineBetween(cx + 84, y0 + 6, cx + 84, y1 - 6)
    curb.lineBetween(x0 + 6, cy - 84, x1 - 6, cy - 84); curb.lineBetween(x0 + 6, cy + 84, x1 - 6, cy + 84)
    // Warm sunlit wash so cobble reads pale stone, not dark grey
    const wash = this.add.graphics().setDepth(-88.5)
    wash.fillStyle(0xf7e3b0, 0.30); wash.fillRect(x0, y0, x1 - x0, y1 - y0)
    for (const key of GATE_KEYS) {
      const g = GATES[key]; const vert = key === 'N' || key === 'S'
      wash.fillRect(g.x + g.outX * 62 - (vert ? 95 : 105), g.y + g.outY * 62 - (vert ? 105 : 95), vert ? 190 : 210, vert ? 210 : 190)
    }
    curb.lineStyle(5, 0x6f9a4e, 1)
    for (const [x, y, w, h] of yards) curb.strokeRoundedRect(x - w / 2, y - h / 2, w, h, 42)
  }

  // Wall ring with gate gaps; expansion adds an outer ring further out.
  drawWalls(inset) {
    const wall = this.add.graphics().setDepth(275 - inset)
    const hedge = inset > 0
    wall.fillStyle(hedge ? 0x5d9c4a : 0xb5a98f, hedge ? 0.92 : 1); wall.lineStyle(3, hedge ? 0x3f7031 : 0x8a7a5c, 1)
    const x0 = 170 - inset, x1 = 750 + inset, y0 = 480 - inset, y1 = 1220 + inset, th = hedge ? 14 : 17
    const seg = (x, y, w, h) => { wall.fillRect(x, y, w, h); wall.strokeRect(x, y, w, h) }
    seg(x0, y0, 460 - 78 - x0, th); seg(460 + 78, y0, x1 - 460 - 78, th)
    seg(x0, y1 - th, 460 - 78 - x0, th); seg(460 + 78, y1 - th, x1 - 460 - 78, th)
    seg(x0, y0, th, 850 - 78 - y0); seg(x0, 850 + 78, th, y1 - 850 - 78)
    seg(x1 - th, y0, th, 850 - 78 - y0); seg(x1 - th, 850 + 78, th, y1 - 850 - 78)
    wall.fillStyle(hedge ? 0x74b45c : 0xcabfa4, 1)
    for (let x = x0 + 8; x < x1 - 8; x += 44) { if (Math.abs(x - 460) > 92) { wall.fillRect(x, y0 - 9, 24, 12); wall.fillRect(x, y1 - 3, 24, 12) } }
    for (let y = y0 + 8; y < y1 - 8; y += 44) { if (Math.abs(y - 850) > 92) { wall.fillRect(x0 - 9, y, 12, 24); wall.fillRect(x1 - 3, y, 12, 24) } }
    return wall
  }

  // Visual town growth: outer wall ring + new houses per expansion level.
  drawExpansion() {
    if (!this.expansionGroup) return
    this.expansionGroup.removeAll(true)
    const level = Math.max(0, Math.min(5, this.save?.townExpansion || 0))
    this.expansionLevel = level
    if (level === 0) return
    const wall = this.drawWalls(level * 30)
    this.expansionGroup.add(wall)
    EXPANSION_HOUSES.slice(0, level * 2).forEach((h) => {
      const sh = this.shadowAt(h.x, h.y + 42, 125, 262)
      const im = this.img(`forge_${h.img}`, h.x, h.y + 48, 116)
      this.expansionGroup.add([sh, im])
    })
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
        const bx = gate.x + (key === 'W' ? 28 : key === 'E' ? -28 : 0)
        const by = gate.y + (key === 'N' ? 16 : key === 'S' ? 10 : 12)
        const bw = key === 'W' || key === 'E' ? 22 : 34
        const bh = 28
        g.lineStyle(14, 0x2b1608, 0.92)
        g.lineBetween(bx - bw, by - bh, bx + bw, by + bh)
        g.lineBetween(bx + bw, by - bh, bx - bw, by + bh)
        g.lineStyle(8, 0xb07c48, 1)
        g.lineBetween(bx - bw, by - bh, bx + bw, by + bh)
        g.lineBetween(bx + bw, by - bh, bx - bw, by + bh)
        this.gateLabels[key].setText(`🔒 ${key}`)
      } else {
        this.gateLabels[key].setText(`🛡️ ${key} ${guards}/${cap}`)
        if (raidGate && this.phase === 'battle') {
          const w = 132; const frac = Math.max(0, raidGate.hp / raidGate.maxHp)
          rr(g, gate.x - w / 2, gate.y - 196, w, 18, 9, 0x2b1608, 0.88)
          rr(g, gate.x - w / 2 + 2, gate.y - 194, (w - 4) * frac, 14, 7, frac > 0.35 ? 0x58c94e : 0xe05252)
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
      ? this.add.sprite(0, 0, sheetKey).setOrigin(0.5, 46 / 48)
      : this.add.image(0, 0, spriteKey).setOrigin(0.5, 1)
    img.setScale(height / img.height)
    if (sheetKey) img.play(`${sheetKey}_idle`)
    const hpBar = this.add.graphics()
    c.add([shadowG, ring, img, hpBar])
    c.userData = { img, hpBar, kind, height, baseScale: img.scaleX, sheetKey, anim: 'idle', dir: 'down', px: null, py: null }
    return c
  }

  setAnim(unit, name) {
    const { img, sheetKey } = unit.userData
    if (!sheetKey) return
    const dirName = `${name}_${unit.userData.dir || 'down'}`
    const key = this.anims.exists(`${sheetKey}_${dirName}`) ? dirName : name
    if (unit.userData.anim === key) return
    unit.userData.anim = key
    img.play(`${sheetKey}_${key}`, true)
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
    const lunge = u.lunge > 0 ? Math.sin(Math.min(1, (0.18 - u.lunge) / 0.18) * Math.PI) * 12 : 0
    const dir = u.facing || 1
    // 4-direction facing from movement vector (chunky cast)
    const ud = unit.userData
    if (ud.px !== null && moving) {
      const dx = u.x - ud.px; const dy = u.y - ud.py
      if (Math.abs(dx) + Math.abs(dy) > 0.4) {
        ud.dir = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'down' : 'up')
      }
    }
    ud.px = u.x; ud.py = u.y
    const hurt = u.flash > 0 ? -dir * 5 * Math.min(1, u.flash / 0.12) : 0
    unit.setPosition(u.x + lunge * dir + hurt, u.y - bob)
    unit.setDepth(400 + u.y)
    const img = unit.userData.img
    img.setScale(unit.userData.baseScale, unit.userData.baseScale)
    if (u.flash > 0) img.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL)
    else img.clearTint()
    unit.setAlpha(u.alpha ?? 1)
    if (unit.userData.sheetKey) {
      if (u.dead) this.setAnim(unit, 'death')
      else if (u.animState) this.setAnim(unit, u.animState)
      else if (u.lunge > 0.02) {
        // Restart the strike each swing so windup->hit->recover reads clean.
        if (u.lunge > 0.15 && unit.userData.atkMark !== u.atkSeq) {
          unit.userData.atkMark = u.atkSeq
          unit.userData.anim = ''
        }
        this.setAnim(unit, 'attack')
      } else if (moving) {
        this.setAnim(unit, 'walk')
        // Leg cadence follows ground speed: no sliding, no moonwalk.
        const spd = u.spd || 90
        img.anims.timeScale = Phaser.Math.Clamp(spd / 110, 0.75, 1.7)
      } else this.setAnim(unit, 'idle')
    }
  }

  spawnCivilians() {
    for (const c of this.civilians) c.unit.destroy()
    for (const w of this.workers) w.unit.destroy()
    this.civilians = []
    this.workers = []
    const pop = this.save?.population ?? 10
    const roles = this.save?.workerRoles || { wood: 2, food: 3, stone: 2 }
    const roleTotal = (roles.wood || 0) + (roles.food || 0) + (roles.stone || 0)
    const townsfolk = Math.max(0, pop - roleTotal)
    // Fresh town (10 people): everyone is visible. Bigger towns show a
    // lively sample so the plaza never gets congested.
    const visibleTownsfolk = Math.min(townsfolk, 6)
    const spots = [[300, 980], [620, 980], [270, 1120], [650, 1120], [460, 1150], [300, 880]]
    for (let i = 0; i < visibleTownsfolk; i++) {
      const sprite = CIV_SPRITES[i % CIV_SPRITES.length]
      const kid = sprite.includes('kid') || sprite.includes('girl')
      const sheetKey = CIV_URLS[sprite] ? `civ_${sprite}` : null
      const unit = sheetKey
        ? this.makeUnit(null, kid ? 92 : 110, 'civilian', sheetKey)
        : this.makeUnit(`forge_${sprite}`, kid ? 66 : 84)
      const [x, y] = spots[i % spots.length]
      this.civilians.push({
        unit, x: x + (i % 3) * 14, y, tx: x, ty: y, kid, alpha: 1, animState: 'idle',
        wait: Math.random() * 3, walkPhase: Math.random() * 6, spd: kid ? 78 : 48,
        home: HOUSES[i % HOUSES.length], facing: 1,
      })
    }
    // Specialized gatherers: each type only works its own node.
    const visibleCap = 12
    const scale = roleTotal > visibleCap ? visibleCap / roleTotal : 1
    let wi = 0
    for (const role of ['wood', 'food', 'stone']) {
      const count = Math.round((roles[role] || 0) * scale)
      for (let i = 0; i < count; i++, wi++) {
        const sprite = GATHERER_SPRITES[role]
        const sheetKey = CIV_URLS[sprite] ? `civ_${sprite}` : null
        const unit = sheetKey
          ? this.makeUnit(null, 116, 'civilian', sheetKey)
          : this.makeUnit(role === 'wood' ? 'forge_worker_logs' : 'forge_worker_sack', 90)
        this.workers.push({
          unit, role, x: WORLD.CX + (wi % 5 - 2) * 62, y: 1000 + (wi % 3) * 44,
          node: role, state: 'toNode', wait: wi * 1.3, animState: 'walk',
          walkPhase: Math.random() * 6, spd: 84, facing: 1, alpha: 1,
        })
      }
    }
  }

  updateCivilians(dt) {
    const indoors = this.phase === 'setup' || this.phase === 'battle'
    this.indoorsTime = indoors ? (this.indoorsTime || 0) + dt : 0
    for (const c of this.civilians) {
      let moving = false
      if (indoors) {
        const hx = c.home.x; const hy = c.home.y + 52
        const d = Math.hypot(hx - c.x, hy - c.y)
        if (d > 10) {
          c.x += ((hx - c.x) / d) * Math.min(d, 230 * dt)
          c.y += ((hy - c.y) / d) * Math.min(d, 230 * dt)
          c.walkPhase += dt * 11; moving = true; c.alpha = 1
          c.facing = hx >= c.x ? 1 : -1
          c.animState = 'walk'
        } else c.alpha = 0
        if (this.indoorsTime > 2.5) c.alpha = 0
      } else {
        c.alpha = 1
        c.wait -= dt
        const d = Math.hypot(c.tx - c.x, c.ty - c.y)
        if (d > 6) {
          c.x += ((c.tx - c.x) / d) * Math.min(d, c.spd * dt)
          c.y += ((c.ty - c.y) / d) * Math.min(d, c.spd * dt)
          c.walkPhase += dt * (c.kid ? 12 : 8.5); moving = true
          c.facing = c.tx >= c.x ? 1 : -1
          c.animState = 'walk'
        } else if (c.wait <= 0) {
          const anchors = c.kid ? [[604, 1110], [545, 1060], [460, 1105]]
            : [[460, 1040], [345, 1095], [580, 1095], [400, 960], [525, 960], [460, 1140]]
          const [ax, ay] = anchors[Math.floor(Math.random() * anchors.length)]
          c.tx = ax + (Math.random() - 0.5) * 90
          c.ty = ay + (Math.random() - 0.5) * 56
          c.wait = 1.6 + Math.random() * 3.5
          c.animState = Math.random() < 0.45 ? 'work' : 'idle'
        } else if (c.animState === 'walk') c.animState = 'idle'
      }
      this.animateUnit(c.unit, c, dt, moving)
    }
    for (const w of this.workers) {
      if (indoors) { w.alpha = 0; this.animateUnit(w.unit, w, dt, false); continue }
      w.alpha = 1
      const node = NODES[w.role]
      let moving = false
      if (w.state === 'work') {
        // Chop / mine / harvest at their own node, tool swinging.
        w.animState = 'work'
        w.facing = node.x >= w.x ? 1 : -1
        w.wait -= dt
        if (w.wait <= 0) {
          w.state = 'return'
          this.popText(w.x, w.y - 96, ROLE_POPUP[w.role], '#ffffff', 27)
        }
      } else {
        const dest = w.state === 'toNode'
          ? { x: node.x + (w.role === 'food' ? 34 : -30), y: node.y + 78 }
          : { x: WORLD.CX, y: 1046 }
        const d = Math.hypot(dest.x - w.x, dest.y - w.y)
        w.animState = w.state === 'return' ? 'carry' : 'walk'
        if (d > 14) {
          const spd = this.phase === 'gather' ? 132 : w.spd
          w.x += ((dest.x - w.x) / d) * Math.min(d, spd * dt)
          w.y += ((dest.y - w.y) / d) * Math.min(d, spd * dt)
          w.walkPhase += dt * 10.5; moving = true
          w.facing = dest.x >= w.x ? 1 : -1
        } else if (w.state === 'toNode') {
          w.state = 'work'
          w.wait = this.phase === 'gather' ? 1.8 : 2.6
        } else {
          // Home with the load: drop it off, head back to the same node.
          this.popText(WORLD.CX, 950, ROLE_POPUP[w.role], '#b6f09c', 27)
          w.state = 'toNode'
        }
      }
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
    cam.setBounds(-420, -260, 1760, 2220)
    const fit = () => {
      // Portrait: whole town + N/S lanes big; E/W spawns just off-edge (pan/zoom).
      const zoom = Phaser.Math.Clamp(Math.min(this.scale.width / 920, this.scale.height / 1960), 0.25, 2.4)
      cam.setZoom(zoom)
      cam.centerOn(WORLD.CX, WORLD.CY)
      this.baseZoom = zoom
    }
    fit()
    this.scale.on('resize', fit)
    const pointers = new Map()
    let drag = null
    let pinchDist = 0
    this.input.on('pointerdown', (p) => {
      pointers.set(p.id, { x: p.x, y: p.y })
      drag = { x: p.x, y: p.y, moved: false }
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()]
        pinchDist = Math.hypot(a.x - b.x, a.y - b.y)
      }
    })
    this.input.on('pointermove', (p) => {
      if (!pointers.has(p.id)) return
      pointers.set(p.id, { x: p.x, y: p.y })
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()]
        const d = Math.hypot(a.x - b.x, a.y - b.y)
        if (pinchDist > 0) cam.setZoom(Phaser.Math.Clamp(cam.zoom * (d / pinchDist), this.baseZoom * 0.55, this.baseZoom * 2.6))
        pinchDist = d
        if (drag) drag.moved = true
        return
      }
      if (!drag || !p.isDown) return
      const dx = p.x - drag.x; const dy = p.y - drag.y
      if (Math.abs(dx) + Math.abs(dy) > 7) drag.moved = true
      if (drag.moved) {
        cam.scrollX -= dx / cam.zoom
        cam.scrollY -= dy / cam.zoom
        drag.x = p.x; drag.y = p.y
      }
    })
    const endPointer = (p) => { pointers.delete(p.id); pinchDist = 0 }
    this.input.on('pointerup', (p) => {
      endPointer(p)
      if (drag && !drag.moved) {
        const wp = cam.getWorldPoint(p.x, p.y)
        if (this.phase === 'battle' && this.raid) {
          const foe = this.raid.enemies.filter((e) => !e.dead)
            .sort((a, b) => Math.hypot(a.x - wp.x, a.y - wp.y) - Math.hypot(b.x - wp.x, b.y - wp.y))[0]
          if (foe && Math.hypot(foe.x - wp.x, foe.y - wp.y) < 110) {
            setFocus(this.raid, foe.uid)
            this.popText(foe.x, foe.y - 115, '🎯 Focus!', '#ff5a4e', 36)
            playSfx('click', this.save?.settings)
          } else if (this.raid.focusUid) {
            setFocus(this.raid, null)
            this.popText(wp.x, wp.y - 36, 'Focus off', '#ffffff', 28)
          }
          eventBus.emit(EVENTS.HUD_UPDATE, raidSnapshot(this.raid))
        } else if (this.phase === 'peace' || this.phase === 'setup') {
          for (const key of GATE_KEYS) {
            const gate = GATES[key]
            if (Math.hypot(wp.x - gate.x, wp.y - gate.y) < 135) {
              eventBus.emit(EVENTS.GATE_SELECT, { gateKey: key })
              break
            }
          }
        }
      }
      drag = null
    })
    this.input.on('pointerupoutside', endPointer)
    this.input.on('wheel', (p, objs, dx, dy) => {
      cam.setZoom(Phaser.Math.Clamp(cam.zoom * (dy > 0 ? 0.92 : 1.08), this.baseZoom * 0.55, this.baseZoom * 2.6))
    })
  }

  bindEvents() {
    this.offs = [
      eventBus.on(EVENTS.CMD_SYNC_SAVE, ({ save }) => {
        const popChanged = Math.abs((save.population || 0) - (this.save?.population || 0)) >= 6
        const prioChanged = JSON.stringify(save.workerRoles || {}) !== JSON.stringify(this.save?.workerRoles || {})
        this.save = save
        if ((save.townExpansion || 0) !== (this.expansionLevel || 0)) this.drawExpansion()
        if ((popChanged || prioChanged) && this.phase === 'peace') this.spawnCivilians()
        this.refreshGateLabels()
        if (this.phase === 'setup') this.showSetupHeroes()
      }),
      eventBus.on('cmd:setPhase', ({ phase }) => this.setPhase(phase)),
      eventBus.on('cmd:startRaid', ({ save }) => this.startRaid(save)),
      eventBus.on(EVENTS.CMD_RALLY_HORN, () => {
        if (this.raid && triggerRally(this.raid)) {
          playSfx('horn', this.save?.settings)
          this.burst(WORLD.CX, 700, 0xffd93d, 26, 190)
          this.popText(WORLD.CX, 620, '📯 RALLY!', '#ffd93d', 50)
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
        this.cameras.main.centerOn(WORLD.CX, WORLD.CY)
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
      this.popText(WORLD.CX, 330, '📯 RAID INCOMING!', '#ff5a4e', 56)
    }
    if (phase === 'gather') {
      this.clearBattleUnits()
      for (const w of this.workers) { w.state = 'toNode'; w.wait = Math.random() * 0.8 }
      this.popText(WORLD.CX, 360, '🧺 Workers gather supplies!', '#b6f09c', 42)
    }
    this.refreshGateLabels()
  }

  makeHeroUnit(heroId) {
    return this.makeUnit(null, heroId === 'dragon' || heroId === 'sunknight' ? 150 : 132, 'hero', `hero_${heroId}`)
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
        const laneOff = (i - (uids.length - 1) / 2) * 74
        const x = gate.x - gate.outX * 104 + (gate.dy !== 0 ? laneOff : 0)
        const y = gate.y - gate.outY * 104 + 30 + (gate.dx !== 0 ? laneOff : 0)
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
    this.popText(WORLD.CX, 330, '⚔️ Heroes, to the gates!', '#ffd93d', 50)
    this.refreshGateLabels()
    eventBus.emit(EVENTS.HUD_UPDATE, raidSnapshot(this.raid))
  }

  syncBattleUnits(dt) {
    const run = this.raid
    for (const h of run.heroes) {
      const entry = this.heroUnits.get(h.uid)
      if (!entry) continue
      entry.unit.setVisible(true)
      const hMoved = Math.hypot(h.x - (entry.px ?? h.x), h.y - (entry.py ?? h.y)) > 0.6
      entry.px = h.x; entry.py = h.y
      h.alpha = h.dead ? 0.85 : 1
      this.animateUnit(entry.unit, h, dt, hMoved && !h.dead)
      this.setHpBar(entry.unit, h.hp / h.maxHp)
    }
    for (const e of run.enemies) {
      let entry = this.enemyUnits.get(e.uid)
      if (!entry) {
        const unit = this.makeUnit(null, e.isBoss ? 176 : e.enemyId.includes('slime') ? 118 : 130, 'enemy', `enemy_${e.enemyId}`)
        entry = { unit }
        this.enemyUnits.set(e.uid, entry)
      }
      entry.unit.setVisible(true)
      const eMoved = Math.hypot(e.x - (entry.px ?? e.x), e.y - (entry.py ?? e.y)) > 0.6
      entry.px = e.x; entry.py = e.y
      e.alpha = e.dead ? 0.85 : 1
      this.animateUnit(entry.unit, e, dt, eMoved && !e.dead)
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
