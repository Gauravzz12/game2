// Four Gates! overhaul — smooth, glossy, Clash-Royale-style vector diorama.
// Everything is drawn with anti-aliased Phaser Graphics shapes: rounded
// buildings, chunky characters with bob/limb swing, soft shadows. No pixel
// sprites anywhere. Peace = civilians/workers living in town (heroes hidden
// in the keep). Setup = civilians rush indoors, assigned heroes man gates.
// Battle = heroes rush out and auto-fight (sim in game/raid.js).
import Phaser from 'phaser'
import { GATES, GATE_KEYS, UNIT_VISUALS, getUnlockedGates } from '../game/config.js'
import { createRaid, raidSnapshot, stepRaid, triggerRally } from '../game/raid.js'
import { EVENTS, eventBus } from '../game/eventBus.js'
import { playSfx } from '../game/audio.js'

const C = (hex) => Phaser.Display.Color.HexStringToColor(hex).color
const OUTLINE = 0x3a2415

const HOUSES = [
  { x: 572, y: 362, roof: '#e05252', s: 0.9 }, { x: 868, y: 362, roof: '#4a90d9', s: 0.9 },
  { x: 558, y: 556, roof: '#f2a541', s: 0.86 }, { x: 882, y: 556, roof: '#7bc950', s: 0.86 },
  { x: 412, y: 322, roof: '#f2a541', s: 0.82 }, { x: 1032, y: 322, roof: '#4a90d9', s: 0.82 },
  { x: 412, y: 602, roof: '#7bc950', s: 0.82 }, { x: 1032, y: 602, roof: '#e05252', s: 0.82 },
]
const NODES = {
  wood: { x: 250, y: 210, label: '🪵 Forest' },
  food: { x: 255, y: 715, label: '🌾 Fields' },
  stone: { x: 1195, y: 205, label: '🪨 Quarry' },
}
const CIV_COLORS = ['#e05252', '#4a90d9', '#f2a541', '#7bc950', '#9b6dd6', '#ef7aa5', '#3fb8af', '#f6d743']
const SKIN = ['#ffd9b3', '#f2c094', '#c98a5e', '#8a5a3b']

function rr(g, x, y, w, h, r, color, alpha = 1) {
  g.fillStyle(color, alpha)
  g.fillRoundedRect(x, y, w, h, r)
}
function shadow(g, x, y, w, h, alpha = 0.22) {
  g.fillStyle(0x1e3a1a, alpha)
  g.fillEllipse(x, y, w, h)
}

export default class SmoothTownScene extends Phaser.Scene {
  constructor() {
    super('SmoothTownScene')
    this.save = null
    this.phase = 'peace' // peace | setup | battle | gather
    this.civilians = []
    this.workers = []
    this.heroUnits = new Map()
    this.enemyUnits = new Map()
    this.raid = null
    this.paused = false
    this.hudTimer = 0
    this.timeSec = 0
  }

  create() {
    this.save = this.game.registry.get('save')
    this.cameras.main.setBackgroundColor('#79c25f')
    this.drawWorld()
    this.buildDynamics()
    this.spawnCivilians()
    this.setupCamera()
    this.bindEvents()
    this.refreshGateLabels()
  }

  // ── Static world ──────────────────────────────────────────────────────────
  drawWorld() {
    const g = this.add.graphics().setDepth(-100)
    // Grass with smooth mow stripes
    g.fillStyle(0x79c25f, 1); g.fillRect(-700, -500, 2840, 1920)
    for (let i = -6; i < 18; i++) {
      if (i % 2 === 0) continue
      g.fillStyle(0x84cb68, 0.55); g.fillRect(i * 140, -500, 140, 1920)
    }
    // Soft meadow blobs
    for (let i = 0; i < 46; i++) {
      const x = -500 + ((i * 397) % 2400); const y = -380 + ((i * 271) % 1680)
      g.fillStyle(i % 3 ? 0x8fd475 : 0x6db454, 0.35)
      g.fillEllipse(x, y, 150 + (i % 5) * 40, 60 + (i % 4) * 22)
    }
    // Rivers (smooth thick strokes)
    const river = (pts) => {
      g.lineStyle(46, 0x4aa8e0, 1); g.beginPath(); g.moveTo(pts[0][0], pts[0][1])
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1])
      g.strokePath()
      g.lineStyle(30, 0x63bdf0, 1); g.beginPath(); g.moveTo(pts[0][0], pts[0][1])
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1])
      g.strokePath()
      g.lineStyle(7, 0xbfe6ff, 0.8); g.beginPath(); g.moveTo(pts[0][0] - 6, pts[0][1])
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0] - 6, pts[i][1])
      g.strokePath()
    }
    river([[330, -500], [360, -120], [318, 220], [352, 520], [320, 900], [350, 1420]])
    river([[1110, -500], [1082, -80], [1122, 300], [1090, 640], [1118, 1420]])
    // Roads from each gate
    for (const key of GATE_KEYS) {
      const gate = GATES[key]
      g.lineStyle(104, 0xd9b380, 1); g.lineBetween(gate.x, gate.y, gate.spawnX + gate.outX * 500, gate.spawnY + gate.outY * 500)
      g.lineStyle(88, 0xe8c894, 1); g.lineBetween(gate.x, gate.y, gate.spawnX + gate.outX * 500, gate.spawnY + gate.outY * 500)
      g.lineStyle(6, 0xc9a468, 0.7)
      for (let t = 0.12; t < 1; t += 0.14) {
        const x = gate.x + (gate.spawnX + gate.outX * 500 - gate.x) * t
        const y = gate.y + (gate.spawnY + gate.outY * 500 - gate.y) * t
        g.lineBetween(x - gate.dy * 34, y - gate.dx * 34, x + gate.dy * 34, y + gate.dx * 34)
      }
    }
    // Town plaza + paths
    g.fillStyle(0xead9ae, 1); g.fillEllipse(720, 468, 470, 330)
    g.fillStyle(0xf2e3bc, 1); g.fillEllipse(720, 462, 420, 292)
    g.lineStyle(34, 0xe8c894, 1)
    g.lineBetween(505, 460, 935, 460); g.lineBetween(720, 300, 720, 620)
    // Farm fields (food node + east field)
    const field = (x, y, w, h) => {
      rr(g, x, y, w, h, 18, 0xb9834f)
      for (let i = 0; i < 6; i++) {
        g.fillStyle(i % 2 ? 0xf2c94c : 0xe8b93e, 1)
        g.fillRoundedRect(x + 10, y + 10 + i * ((h - 20) / 6), w - 20, (h - 20) / 6 - 6, 8)
      }
    }
    field(150, 650, 215, 135); field(1085, 650, 215, 135)
    // Forest (wood node) + scattered trees
    this.drawTrees(g, [[180, 150], [250, 110], [320, 160], [205, 225], [300, 240], [150, 300], [1240, 640], [1310, 720], [1180, 760], [130, 470], [1310, 430], [90, 620], [1350, 600], [480, 120], [960, 120], [480, 810], [960, 810], [140, 90], [1300, 90]])
    // Quarry (stone node)
    for (const [x, y, s] of [[1140, 180, 52], [1215, 150, 66], [1275, 205, 48], [1180, 240, 40], [1250, 260, 36]]) {
      shadow(g, x, y + s * 0.42, s * 1.5, s * 0.4)
      g.fillStyle(0x9aa3ad, 1); g.fillEllipse(x, y, s * 1.5, s * 1.05)
      g.fillStyle(0xb8c0c9, 1); g.fillEllipse(x - s * 0.18, y - s * 0.16, s * 0.95, s * 0.62)
      g.fillStyle(0xd4dbe2, 1); g.fillEllipse(x - s * 0.3, y - s * 0.28, s * 0.45, s * 0.3)
    }
    // Flowers
    for (let i = 0; i < 90; i++) {
      const x = -350 + ((i * 337) % 2150); const y = -300 + ((i * 211) % 1520)
      if (Math.abs(x - 720) < 300 && Math.abs(y - 460) < 240) continue
      g.fillStyle([0xffffff, 0xffd93d, 0xff8fab][i % 3], 0.95); g.fillCircle(x, y, 4)
      g.fillStyle(0x4e9b3a, 1); g.fillCircle(x, y + 5, 3)
    }
    // Town wall ring
    g.lineStyle(30, 0x8d99a6, 1); g.strokeRoundedRect(497, 292, 446, 336, 42)
    g.lineStyle(20, 0xaeb9c4, 1); g.strokeRoundedRect(497, 292, 446, 336, 42)
    g.lineStyle(5, 0xd7dee6, 0.9); g.strokeRoundedRect(497, 292, 446, 336, 42)
    for (const [x, y] of [[497, 292], [943, 292], [497, 628], [943, 628]]) {
      shadow(g, x, y + 16, 74, 24)
      g.fillStyle(0x9aa7b5, 1); g.fillCircle(x, y, 30)
      g.fillStyle(0xc3cdd8, 1); g.fillCircle(x, y - 4, 23)
      g.fillStyle(0xe05252, 1); g.fillTriangle(x, y - 52, x, y - 22, x + 26, y - 38)
      g.lineStyle(4, 0x6b4a2a, 1); g.lineBetween(x, y - 54, x, y - 18)
    }
    // Buildings
    for (const h of HOUSES) this.drawHouse(g, h.x, h.y, h.s, h.roof)
    this.drawKeep(g, 720, 408)
    this.drawMarket(g, 636, 520)
    this.drawPark(g, 812, 522)
    this.drawBuilding(g, 588, 452, '#8d6e63', '#5d4037', '⚒️') // forge
    this.drawBuilding(g, 856, 452, '#7e57c2', '#4527a0', '🌀') // portal house
    this.drawBuilding(g, 720, 566, '#26a69a', '#00695c', '⛺') // barracks
    for (const key of GATE_KEYS) this.drawGateBase(g, key)
    // Node labels
    for (const node of Object.values(NODES)) {
      this.add.text(node.x, node.y - 92, node.label, {
        fontFamily: 'Arial, sans-serif', fontSize: '25px', fontStyle: 'bold', color: '#ffffff',
        stroke: '#2e4a22', strokeThickness: 6,
      }).setOrigin(0.5).setDepth(900)
    }
    this.gateGfx = this.add.graphics().setDepth(640)
    this.gateLabels = {}
    for (const key of GATE_KEYS) {
      const gate = GATES[key]
      this.gateLabels[key] = this.add.text(gate.x, gate.y - 92, '', {
        fontFamily: 'Arial, sans-serif', fontSize: '26px', fontStyle: 'bold', color: '#ffffff',
        stroke: '#3a2415', strokeThickness: 7, align: 'center',
      }).setOrigin(0.5).setDepth(950)
    }
  }

  drawTrees(g, spots) {
    for (const [x, y] of spots) {
      const s = 0.85 + ((x + y) % 5) * 0.09
      shadow(g, x, y + 30 * s, 78 * s, 22 * s)
      g.fillStyle(0x7a4a26, 1); g.fillRoundedRect(x - 7 * s, y + 6 * s, 14 * s, 34 * s, 6)
      g.fillStyle(0x2f8f3e, 1); g.fillCircle(x, y - 16 * s, 40 * s)
      g.fillStyle(0x3fae4e, 1); g.fillCircle(x - 24 * s, y + 2 * s, 29 * s); g.fillCircle(x + 24 * s, y + 2 * s, 29 * s)
      g.fillStyle(0x5cc46a, 1); g.fillCircle(x - 12 * s, y - 30 * s, 24 * s)
      g.fillStyle(0x8fe08a, 0.9); g.fillCircle(x - 18 * s, y - 40 * s, 11 * s)
      g.fillStyle(0xe05252, 1)
      g.fillCircle(x + 14 * s, y - 8 * s, 5); g.fillCircle(x - 22 * s, y - 18 * s, 5); g.fillCircle(x + 2 * s, y - 34 * s, 5)
    }
  }

  drawHouse(g, x, y, s, roof) {
    shadow(g, x, y + 34 * s, 108 * s, 26 * s)
    rr(g, x - 42 * s, y - 22 * s, 84 * s, 58 * s, 12 * s, 0xfff3d6)
    g.lineStyle(4, OUTLINE, 0.35); g.strokeRoundedRect(x - 42 * s, y - 22 * s, 84 * s, 58 * s, 12 * s)
    g.fillStyle(C(roof), 1)
    g.fillTriangle(x - 54 * s, y - 18 * s, x + 54 * s, y - 18 * s, x, y - 66 * s)
    g.fillStyle(0xffffff, 0.28)
    g.fillTriangle(x - 54 * s, y - 18 * s, x, y - 66 * s, x, y - 18 * s)
    rr(g, x - 11 * s, y + 4 * s, 22 * s, 32 * s, 9 * s, 0x7a4a26)
    g.fillStyle(0xffd93d, 1); g.fillCircle(x + 5 * s, y + 20 * s, 3.4 * s)
    rr(g, x - 34 * s, y - 8 * s, 17 * s, 17 * s, 5 * s, 0x9fdcff)
    rr(g, x + 17 * s, y - 8 * s, 17 * s, 17 * s, 5 * s, 0x9fdcff)
    g.fillStyle(0xffffff, 0.65); g.fillCircle(x - 29 * s, y - 4 * s, 4 * s); g.fillCircle(x + 22 * s, y - 4 * s, 4 * s)
  }

  drawKeep(g, x, y) {
    shadow(g, x, y + 62, 210, 40, 0.26)
    rr(g, x - 72, y - 52, 144, 112, 18, 0xf3e5c3)
    g.lineStyle(5, OUTLINE, 0.3); g.strokeRoundedRect(x - 72, y - 52, 144, 112, 18)
    for (const dx of [-62, 62]) {
      rr(g, x + dx - 24, y - 92, 48, 150, 14, 0xe8d5ae)
      g.fillStyle(0x4a90d9, 1); g.fillTriangle(x + dx - 34, y - 88, x + dx + 34, y - 88, x + dx, y - 140)
      g.fillStyle(0xffffff, 0.3); g.fillTriangle(x + dx - 34, y - 88, x + dx, y - 140, x + dx, y - 88)
      rr(g, x + dx - 9, y - 66, 18, 24, 8, 0xffe9a8)
    }
    g.fillStyle(0xe05252, 1); g.fillTriangle(x - 86, y - 48, x + 86, y - 48, x, y - 122)
    g.fillStyle(0xffffff, 0.26); g.fillTriangle(x - 86, y - 48, x, y - 122, x, y - 48)
    g.lineStyle(5, 0x6b4a2a, 1); g.lineBetween(x, y - 122, x, y - 158)
    g.fillStyle(0xffd93d, 1); g.fillTriangle(x, y - 158, x, y - 132, x + 42, y - 145)
    rr(g, x - 20, y + 8, 40, 52, 18, 0x7a4a26)
    g.fillStyle(0xffd93d, 1); g.fillCircle(x + 11, y + 34, 4.5)
    rr(g, x - 52, y - 30, 24, 30, 10, 0x9fdcff); rr(g, x + 28, y - 30, 24, 30, 10, 0x9fdcff)
    this.add.text(x, y + 84, '🏰 Keep', {
      fontFamily: 'Arial, sans-serif', fontSize: '24px', fontStyle: 'bold', color: '#fff', stroke: '#3a2415', strokeThickness: 6,
    }).setOrigin(0.5).setDepth(900)
  }

  drawMarket(g, x, y) {
    shadow(g, x, y + 34, 128, 28)
    rr(g, x - 52, y - 8, 104, 44, 10, 0xffe0b2)
    for (let i = 0; i < 6; i++) {
      g.fillStyle(i % 2 ? 0xffffff : 0xe05252, 1)
      g.fillTriangle(x - 60 + i * 20, y - 8, x - 40 + i * 20, y - 8, x - 50 + i * 20, y - 46)
    }
    for (const [dx, col] of [[-34, 0xf2a541], [-10, 0x7bc950], [14, 0xe05252], [36, 0x9b6dd6]]) {
      g.fillStyle(col, 1); g.fillCircle(x + dx, y + 14, 10); g.fillCircle(x + dx + 9, y + 20, 8)
    }
  }

  drawPark(g, x, y) {
    g.fillStyle(0x8fd475, 1); g.fillEllipse(x, y + 16, 150, 76)
    this.drawTrees(g, [[x - 52, y - 18], [x + 56, y - 14]])
    // Slide + swing (kids play here)
    g.lineStyle(7, 0xe05252, 1); g.lineBetween(x - 16, y - 24, x + 18, y + 22)
    g.lineStyle(5, 0x8d99a6, 1); g.lineBetween(x - 16, y - 24, x - 16, y + 24)
    g.lineStyle(5, 0x6b4a2a, 1); g.lineBetween(x + 26, y - 28, x + 62, y - 28)
    g.lineBetween(x + 26, y - 28, x + 20, y + 24); g.lineBetween(x + 62, y - 28, x + 68, y + 24)
    g.lineStyle(3, 0x3a2415, 1); g.lineBetween(x + 44, y - 28, x + 44, y + 8)
    rr(g, x + 32, y + 8, 24, 7, 3, 0xf2a541)
  }

  drawBuilding(g, x, y, roof, dark, icon) {
    shadow(g, x, y + 38, 112, 26)
    rr(g, x - 44, y - 20, 88, 58, 13, 0xfff3d6)
    g.fillStyle(C(roof), 1); g.fillTriangle(x - 56, y - 16, x + 56, y - 16, x, y - 68)
    g.fillStyle(0xffffff, 0.26); g.fillTriangle(x - 56, y - 16, x, y - 68, x, y - 16)
    rr(g, x - 12, y + 4, 24, 34, 10, C(dark))
    this.add.text(x, y - 34, icon, { fontSize: '30px' }).setOrigin(0.5).setDepth(900)
  }

  drawGateBase(g, key) {
    const gate = GATES[key]
    const horiz = gate.dx !== 0
    shadow(g, gate.x, gate.y + 34, horiz ? 92 : 150, 30, 0.26)
    const offs = horiz ? [[0, -58], [0, 58]] : [[-58, 0], [58, 0]]
    for (const [dx, dy] of offs) {
      rr(g, gate.x + dx - 30, gate.y + dy - 52, 60, 96, 15, 0xb9c4d0)
      g.lineStyle(4, OUTLINE, 0.3); g.strokeRoundedRect(gate.x + dx - 30, gate.y + dy - 52, 60, 96, 15)
      g.fillStyle(0x4a90d9, 1); g.fillTriangle(gate.x + dx - 40, gate.y + dy - 48, gate.x + dx + 40, gate.y + dy - 48, gate.x + dx, gate.y + dy - 96)
      g.fillStyle(0xffffff, 0.3); g.fillTriangle(gate.x + dx - 40, gate.y + dy - 48, gate.x + dx, gate.y + dy - 96, gate.x + dx, gate.y + dy - 48)
      rr(g, gate.x + dx - 10, gate.y + dy - 34, 20, 26, 9, 0xffe9a8)
      g.fillStyle(0xffd93d, 1)
      g.fillTriangle(gate.x + dx, gate.y + dy - 118, gate.x + dx, gate.y + dy - 94, gate.x + dx + 30, gate.y + dy - 106)
      g.lineStyle(4, 0x6b4a2a, 1); g.lineBetween(gate.x + dx, gate.y + dy - 120, gate.x + dx, gate.y + dy - 90)
    }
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
      // Doors: closed in peace/setup, open in battle; boarded if locked.
      const horiz = gate.dx !== 0
      const doorOpen = this.phase === 'battle' || this.phase === 'gather'
      if (!isOpen) {
        g.fillStyle(0x6e6259, 0.92)
        if (horiz) g.fillRoundedRect(gate.x - 16, gate.y - 58, 32, 116, 10)
        else g.fillRoundedRect(gate.x - 58, gate.y - 16, 116, 32, 10)
        g.lineStyle(9, 0x8a5a33, 1)
        g.lineBetween(gate.x - 44, gate.y - 40, gate.x + 44, gate.y + 40)
        g.lineBetween(gate.x + 44, gate.y - 40, gate.x - 44, gate.y + 40)
        this.gateLabels[key].setText(`🔒 ${key}`)
      } else {
        if (!doorOpen) {
          g.fillStyle(0x9c6633, 1)
          if (horiz) g.fillRoundedRect(gate.x - 14, gate.y - 56, 28, 112, 9)
          else g.fillRoundedRect(gate.x - 56, gate.y - 14, 112, 28, 9)
          g.lineStyle(4, 0x6e4420, 1)
          if (horiz) g.lineBetween(gate.x, gate.y - 56, gate.x, gate.y + 56)
          else g.lineBetween(gate.x - 56, gate.y, gate.x + 56, gate.y)
        }
        this.gateLabels[key].setText(`🛡️ ${key} ${guards}/${cap}`)
        if (raidGate && this.phase === 'battle') {
          const w = 104; const frac = Math.max(0, raidGate.hp / raidGate.maxHp)
          rr(g, gate.x - w / 2, gate.y - 128, w, 15, 7, 0x2b1608, 0.85)
          rr(g, gate.x - w / 2 + 2, gate.y - 126, (w - 4) * frac, 11, 5, frac > 0.35 ? 0x58c94e : 0xe05252)
        }
      }
    }
  }

  // ── Units ─────────────────────────────────────────────────────────────────
  makeUnit({ color, skin = '#ffd9b3', scale = 1, kind = 'civilian', weapon = null, hair = '#6b4a2a' }) {
    const c = this.add.container(0, 0)
    const shadowG = this.add.graphics()
    shadowG.fillStyle(0x1e3a1a, 0.28); shadowG.fillEllipse(0, 2, 44, 15)
    const ring = this.add.graphics()
    if (kind === 'hero' || kind === 'enemy') {
      ring.lineStyle(5, kind === 'hero' ? 0xffc93d : 0xe03a6a, 0.95)
      ring.strokeEllipse(0, 1, 52, 19)
    }
    const body = this.add.graphics()
    const col = C(color)
    if (kind === 'slime') {
      body.fillStyle(col, 1); body.fillEllipse(0, -20, 58, 46)
      body.fillStyle(0xffffff, 0.45); body.fillEllipse(-13, -34, 24, 15)
      body.fillStyle(0x243b2a, 1); body.fillCircle(-10, -24, 4.5); body.fillCircle(10, -24, 4.5)
      body.lineStyle(3.5, 0x243b2a, 1); body.beginPath(); body.arc(0, -15, 8, 0.25, Math.PI - 0.25); body.strokePath()
    } else {
      // legs + boots
      body.fillStyle(0x5d4a36, 1)
      body.fillRoundedRect(-13, -16, 10, 16, 5); body.fillRoundedRect(3, -16, 10, 16, 5)
      body.fillStyle(0x3a2a1c, 1)
      body.fillRoundedRect(-15, -4, 14, 7, 3); body.fillRoundedRect(1, -4, 14, 7, 3)
      // tunic (chunky rounded trapezoid via ellipse + rect)
      body.fillStyle(col, 1)
      body.fillEllipse(0, -30, 46, 44)
      body.fillRoundedRect(-21, -48, 42, 34, 14)
      body.fillStyle(0xffffff, 0.22); body.fillEllipse(-9, -42, 18, 26)
      // belt
      body.fillStyle(0x6e4420, 1); body.fillRoundedRect(-20, -24, 40, 8, 4)
      body.fillStyle(0xffd93d, 1); body.fillRoundedRect(-6, -25, 12, 10, 3)
      // head
      body.fillStyle(C(skin), 1); body.fillCircle(0, -62, 17)
      body.fillStyle(0xffb3a0, 0.8); body.fillCircle(-11, -56, 5); body.fillCircle(11, -56, 5)
      body.fillStyle(0x2b2118, 1); body.fillCircle(-6, -64, 2.8); body.fillCircle(6, -64, 2.8)
      body.lineStyle(2.6, 0x2b2118, 1); body.beginPath(); body.arc(0, -57, 6, 0.3, Math.PI - 0.3); body.strokePath()
      if (kind === 'enemy') {
        // goblin ears
        body.fillStyle(col, 1)
        body.fillTriangle(-15, -68, -34, -78, -14, -54)
        body.fillTriangle(15, -68, 34, -78, 14, -54)
        body.fillStyle(C(hair), 1); body.fillEllipse(0, -76, 30, 14)
      } else if (kind === 'hero') {
        // helmet / hood crest
        body.fillStyle(0xc9d4e0, 1); body.fillEllipse(0, -72, 38, 24)
        body.fillStyle(col, 1); body.fillEllipse(0, -82, 16, 18)
        body.fillStyle(0xffffff, 0.5); body.fillEllipse(-8, -76, 12, 8)
      } else {
        body.fillStyle(C(hair), 1); body.fillEllipse(0, -73, 34, 18)
      }
    }
    const armL = this.add.container(-20, -44)
    const armLG = this.add.graphics()
    armLG.lineStyle(11, col, 1); armLG.lineBetween(0, 0, -9, 17)
    armLG.fillStyle(C(skin), 1); armLG.fillCircle(-10, 19, 6.5)
    armL.add(armLG)
    const armR = this.add.container(20, -44)
    const armRG = this.add.graphics()
    armRG.lineStyle(11, col, 1); armRG.lineBetween(0, 0, 10, 16)
    armRG.fillStyle(C(skin), 1); armRG.fillCircle(11, 18, 6.5)
    if (weapon === 'sword') {
      armRG.lineStyle(6, 0xdfe8f2, 1); armRG.lineBetween(12, 18, 34, -8)
      armRG.lineStyle(5, 0xffd93d, 1); armRG.lineBetween(6, 12, 18, 24)
    } else if (weapon === 'bow') {
      armRG.lineStyle(5, 0x8a5a33, 1); armRG.beginPath(); armRG.arc(16, 6, 24, -1.2, 1.2); armRG.strokePath()
      armRG.lineStyle(2, 0xffffff, 0.9); armRG.lineBetween(24, -16, 24, 28)
    } else if (weapon === 'staff') {
      armRG.lineStyle(6, 0x8a5a33, 1); armRG.lineBetween(11, 26, 18, -30)
      armRG.fillStyle(0x9fdcff, 1); armRG.fillCircle(19, -36, 9)
      armRG.fillStyle(0xffffff, 0.8); armRG.fillCircle(16, -39, 3.5)
    } else if (weapon === 'axe') {
      armRG.lineStyle(6, 0x8a5a33, 1); armRG.lineBetween(11, 24, 22, -16)
      armRG.fillStyle(0xc9d4e0, 1); armRG.fillEllipse(28, -18, 24, 30)
    } else if (weapon === 'club') {
      armRG.lineStyle(9, 0x8a5a33, 1); armRG.lineBetween(11, 18, 28, -14)
      armRG.fillStyle(0xa06a3a, 1); armRG.fillCircle(30, -18, 11)
    } else if (weapon === 'sack') {
      armRG.fillStyle(0xd9b380, 1); armRG.fillEllipse(20, 6, 30, 34)
      armRG.fillStyle(0xb9834f, 1); armRG.fillEllipse(20, -8, 16, 10)
    }
    armR.add(armRG)
    const hpBar = this.add.graphics()
    c.add([shadowG, ring, armL, body, armR, hpBar])
    c.setScale(scale)
    c.userData = { body, armL, armR, hpBar, kind }
    return c
  }

  setHpBar(unit, frac) {
    const g = unit.userData.hpBar
    g.clear()
    if (frac >= 1) return
    rr(g, -27, -104, 54, 10, 5, 0x2b1608, 0.85)
    rr(g, -25, -102, 50 * Math.max(0, frac), 6, 3, frac > 0.35 ? 0x58c94e : 0xe05252)
  }

  animateUnit(unit, u, dt, moving) {
    const bob = moving ? Math.abs(Math.sin(u.walkPhase)) * 5 : Math.sin(this.timeSec * 2.4 + (u.walkPhase || 0)) * 1.6
    unit.setPosition(u.x, u.y - bob)
    unit.setDepth(300 + u.y)
    const swing = moving ? Math.sin(u.walkPhase) * 0.55 : Math.sin(this.timeSec * 2 + (u.walkPhase || 0)) * 0.08
    unit.userData.armL.setRotation(swing)
    unit.userData.armR.setRotation(u.lunge > 0 ? -1.5 + (0.18 - u.lunge) * 7 : -swing)
    if (u.facing) unit.setScale(Math.abs(unit.scaleX) * (u.facing < 0 ? -1 : 1), Math.abs(unit.scaleY))
    unit.setAlpha(u.flash > 0 ? 0.55 : 1)
  }

  // ── Civilians & workers ───────────────────────────────────────────────────
  spawnCivilians() {
    for (const c of this.civilians) c.unit.destroy()
    for (const w of this.workers) w.unit.destroy()
    this.civilians = []
    this.workers = []
    const pop = this.save?.population || 24
    const count = Math.max(9, Math.min(16, Math.round(pop * 0.55)))
    const spots = [
      [720, 520], [660, 500], [790, 505], [812, 545], [636, 552], [700, 585], [760, 580],
      [600, 470], [845, 470], [680, 440], [770, 438], [720, 620], [585, 410], [858, 410],
      [650, 620], [800, 622], [555, 500], [890, 500], [720, 340], [620, 350], [825, 350], [700, 480],
    ]
    for (let i = 0; i < count; i++) {
      const kid = i % 5 === 4
      const unit = this.makeUnit({
        color: CIV_COLORS[i % CIV_COLORS.length], skin: SKIN[i % SKIN.length],
        scale: kid ? 0.55 : 0.76, hair: ['#6b4a2a', '#2b2118', '#c98a3e', '#8a8a8a'][i % 4],
      })
      const [x, y] = spots[i % spots.length]
      this.civilians.push({
        unit, x: x + (i % 3) * 14, y, tx: x, ty: y, kid,
        state: 'wander', wait: Math.random() * 3, walkPhase: Math.random() * 6, spd: kid ? 66 : 42,
        home: HOUSES[i % HOUSES.length],
      })
    }
    const nodeKeys = Object.keys(NODES)
    for (let i = 0; i < 6; i++) {
      const unit = this.makeUnit({ color: '#b9834f', skin: SKIN[i % SKIN.length], scale: 0.86, weapon: 'sack' })
      this.workers.push({
        unit, x: 720, y: 540, node: nodeKeys[i % 3], state: 'toNode', wait: i * 1.7,
        walkPhase: Math.random() * 6, spd: 74, carry: false,
      })
    }
  }

  updateCivilians(dt) {
    const indoors = this.phase === 'setup' || this.phase === 'battle'
    for (const c of this.civilians) {
      let moving = false
      if (indoors) {
        const d = Math.hypot(c.home.x - c.x, c.home.y + 30 - c.y)
        if (d > 8) {
          c.x += ((c.home.x - c.x) / d) * Math.min(d, 150 * dt)
          c.y += ((c.home.y + 30 - c.y) / d) * Math.min(d, 150 * dt)
          c.walkPhase += dt * 11; moving = true
          c.unit.setAlpha(1)
        } else c.unit.setAlpha(0)
      } else {
        c.unit.setAlpha(1)
        c.wait -= dt
        const d = Math.hypot(c.tx - c.x, c.ty - c.y)
        if (d > 6) {
          c.x += ((c.tx - c.x) / d) * Math.min(d, c.spd * dt)
          c.y += ((c.ty - c.y) / d) * Math.min(d, c.spd * dt)
          c.walkPhase += dt * (c.kid ? 12 : 8); moving = true
        } else if (c.wait <= 0) {
          // Wander plaza / park / market; kids gravitate to the park.
          const anchors = c.kid ? [[812, 545], [790, 520], [845, 560], [720, 560]] : [[720, 520], [636, 552], [812, 545], [660, 470], [790, 470], [720, 600], [600, 520], [850, 520]]
          const [ax, ay] = anchors[Math.floor(Math.random() * anchors.length)]
          c.tx = ax + (Math.random() - 0.5) * 90
          c.ty = ay + (Math.random() - 0.5) * 60
          c.wait = 1 + Math.random() * 3.5
        }
      }
      this.animateUnit(c.unit, c, dt, moving)
    }
    // Workers: peace = steady trips; gather = surge; setup/battle = indoors.
    for (const w of this.workers) {
      if (indoors) { w.unit.setAlpha(0); continue }
      w.unit.setAlpha(1)
      w.wait -= dt
      if (w.wait > 0) { this.animateUnit(w.unit, w, dt, false); continue }
      const node = NODES[w.node]
      const dest = w.state === 'toNode' ? node : { x: 720, y: 545 }
      const d = Math.hypot(dest.x - w.x, dest.y - w.y)
      let moving = false
      if (d > 14) {
        const spd = this.phase === 'gather' ? 118 : w.spd
        w.x += ((dest.x - w.x) / d) * Math.min(d, spd * dt)
        w.y += ((dest.y - w.y) / d) * Math.min(d, spd * dt)
        w.walkPhase += dt * 10; moving = true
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
      this.animateUnit(w.unit, w, dt, moving)
    }
  }

  popText(x, y, text, color = '#ffd93d', size = 26) {
    const t = this.add.text(x, y, text, {
      fontFamily: 'Arial, sans-serif', fontSize: `${size}px`, fontStyle: 'bold', color,
      stroke: '#3a2415', strokeThickness: 6,
    }).setOrigin(0.5).setDepth(1200)
    this.tweens.add({ targets: t, y: y - 56, alpha: 0, duration: 950, ease: 'Cubic.easeOut', onComplete: () => t.destroy() })
  }

  burst(x, y, color, n = 10, power = 90) {
    for (let i = 0; i < n; i++) {
      const p = this.add.circle(x, y, 4 + Math.random() * 5, color).setDepth(1100)
      const a = Math.random() * Math.PI * 2
      this.tweens.add({
        targets: p, x: x + Math.cos(a) * power * (0.4 + Math.random() * 0.7),
        y: y + Math.sin(a) * power * 0.55 - 26, alpha: 0, scale: 0.3,
        duration: 420 + Math.random() * 300, ease: 'Cubic.easeOut', onComplete: () => p.destroy(),
      })
    }
  }

  buildDynamics() {
    // Windmill by the fields + portal swirl + forge smoke
    const g = this.add.graphics().setDepth(420)
    shadow(g, 1085, 600, 104, 26)
    g.fillStyle(0xfff3d6, 1); g.fillTriangle(1048, 596, 1122, 596, 1085, 470)
    g.fillStyle(0xe05252, 1); g.fillTriangle(1062, 512, 1108, 512, 1085, 452)
    rr(g, 1072, 548, 26, 44, 11, 0x7a4a26)
    this.windmill = this.add.container(1085, 486).setDepth(430)
    const blades = this.add.graphics()
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      blades.fillStyle(0xffffff, 0.95)
      blades.fillEllipse(Math.cos(a) * 42, Math.sin(a) * 42, 62, 26)
    }
    blades.fillStyle(0xf2a541, 1); blades.fillCircle(0, 0, 13)
    this.windmill.add(blades)
    this.portalFx = this.add.graphics().setDepth(460)
    this.projGfx = this.add.graphics().setDepth(1000)
  }

  // ── Camera / input ────────────────────────────────────────────────────────
  setupCamera() {
    const cam = this.cameras.main
    cam.setBounds(-650, -480, 2740, 1880)
    const fit = () => {
      const w = this.scale.width; const h = this.scale.height
      const zoom = Phaser.Math.Clamp(Math.min(w / 1680, h / 860), 0.3, 1.05)
      cam.setZoom(zoom)
      cam.centerOn(720, 462)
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
          if (Math.hypot(wp.x - gate.x, wp.y - gate.y) < 105) {
            eventBus.emit(EVENTS.GATE_SELECT, { gateKey: key })
            break
          }
        }
      }
      drag = null
    })
    this.input.on('wheel', (p, objs, dx, dy) => {
      cam.setZoom(Phaser.Math.Clamp(cam.zoom * (dy > 0 ? 0.92 : 1.08), 0.3, 1.25))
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
          this.popText(720, 330, '📯 RALLY!', '#ffd93d', 40)
        }
      }),
      eventBus.on(EVENTS.CMD_PAUSE, ({ paused }) => { this.paused = Boolean(paused) }),
      eventBus.on(EVENTS.CMD_RECENTER, () => {
        this.cameras.main.centerOn(720, 462)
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
      this.popText(720, 250, '📯 RAID INCOMING!', '#ff5a4e', 46)
    }
    if (phase === 'gather') {
      this.clearBattleUnits()
      for (const w of this.workers) { w.state = 'toNode'; w.wait = Math.random() * 0.8 }
      this.popText(720, 280, '🧺 Workers gather supplies!', '#b6f09c', 34)
    }
    this.refreshGateLabels()
  }

  heroWeapon(heroId) {
    return { militia: 'sword', slinger: 'bow', woodsman: 'axe', spearman: 'sword', pyro: 'staff', herbalist: 'staff', frost: 'staff', storm: 'bow', paladin: 'sword', sunknight: 'sword', dragon: 'staff' }[heroId] || 'sword'
  }

  makeHeroUnit(heroId) {
    return this.makeUnit({
      color: UNIT_VISUALS.heroAccent[heroId] || '#4a90d9', kind: 'hero',
      scale: heroId === 'dragon' ? 1.05 : 0.95, weapon: this.heroWeapon(heroId),
    })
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
        const laneOff = (i - (uids.length - 1) / 2) * 54
        const x = gate.x - gate.outX * 74 + (gate.dy !== 0 ? laneOff : 0)
        const y = gate.y - gate.outY * 74 + (gate.dx !== 0 ? laneOff : 0)
        unit.setPosition(x, y).setDepth(300 + y)
        this.heroUnits.set(uid, { unit, x, y, walkPhase: i * 1.3, facing: gate.outX < 0 ? -1 : 1 })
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
      const unit = this.makeHeroUnit(h.heroId)
      this.heroUnits.set(h.uid, { unit })
    }
    this.popText(720, 250, '⚔️ Heroes, to the gates!', '#ffd93d', 42)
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
        this.animateUnit(entry.unit, h, dt, h.state === 'rush')
        this.setHpBar(entry.unit, h.hp / h.maxHp)
      }
    }
    for (const e of run.enemies) {
      let entry = this.enemyUnits.get(e.uid)
      if (!entry) {
        const isSlime = e.enemyId.includes('slime')
        const unit = this.makeUnit({
          color: UNIT_VISUALS.enemyAccent[e.enemyId] || '#7db838', kind: isSlime ? 'slime' : 'enemy',
          scale: e.isBoss ? 1.45 : isSlime ? 0.95 : 0.88, weapon: isSlime ? null : 'club',
          skin: '#a8d97a', hair: '#3a2a1c',
        })
        entry = { unit }
        this.enemyUnits.set(e.uid, entry)
      }
      entry.unit.setVisible(!e.dead)
      if (!e.dead) {
        this.animateUnit(entry.unit, e, dt, true)
        this.setHpBar(entry.unit, e.hp / e.maxHp)
      }
    }
    // Projectiles as glowing orbs with trails
    const g = this.projGfx
    g.clear()
    for (const p of run.projectiles) {
      const col = p.team === 'hero' ? 0x9fdcff : 0xffa53d
      g.fillStyle(col, 0.35); g.fillCircle(p.x, p.y, 15)
      g.fillStyle(col, 1); g.fillCircle(p.x, p.y, 8)
      g.fillStyle(0xffffff, 0.95); g.fillCircle(p.x - 2, p.y - 2, 3.5)
    }
    // Combat events -> juice
    for (const ev of run.events.splice(0)) {
      if (ev.type === 'hit' && ev.amount >= 18) this.popText(ev.x, ev.y, `${ev.amount}`, ev.crit ? '#ffd93d' : '#ffffff', ev.crit ? 34 : 24)
      else if (ev.type === 'heal') this.popText(ev.x, ev.y, `+${ev.amount}`, '#7be382', 24)
      else if (ev.type === 'coin') this.popText(ev.x, ev.y, `+🪙${ev.amount}`, '#ffd93d', 22)
      else if (ev.type === 'death') this.burst(ev.x, ev.y - 24, ev.team === 'enemy' ? 0xa8d97a : 0xffd93d, ev.isBoss ? 34 : 14, ev.isBoss ? 170 : 105)
      else if (ev.type === 'impact') this.burst(ev.x, ev.y, ev.team === 'hero' ? 0x9fdcff : 0xffa53d, 7, 62)
      else if (ev.type === 'gateHit') this.burst(ev.x, ev.y, 0xc9d4e0, 5, 55)
      else if (ev.type === 'gateDown') { this.popText(ev.x, ev.y - 70, '💥 GATE DOWN!', '#ff5a4e', 36); this.cameras.main.shake(220, 0.006) }
      else if (ev.type === 'keepHit') this.burst(ev.x, ev.y, 0xe05252, 8, 80)
    }
  }

  update(time, deltaMs) {
    if (this.paused) return
    const dt = Math.min(0.05, deltaMs / 1000)
    this.timeSec += dt
    if (this.windmill) this.windmill.rotation += dt * 0.9
    if (this.portalFx) {
      const g = this.portalFx
      g.clear()
      const r = 26 + Math.sin(this.timeSec * 3) * 5
      g.lineStyle(7, 0x9fdcff, 0.85); g.strokeCircle(856, 420, r)
      g.lineStyle(5, 0xc39bff, 0.8); g.strokeCircle(856, 420, r * 0.62)
      g.fillStyle(0xe6f6ff, 0.9); g.fillCircle(856 + Math.cos(this.timeSec * 4) * r, 420 + Math.sin(this.timeSec * 4) * r, 6)
    }
    this.updateCivilians(dt)
    if (this.phase === 'setup') {
      for (const entry of this.heroUnits.values()) this.animateUnit(entry.unit, entry, dt, false)
    }
    if (this.phase === 'battle' && this.raid) {
      // Fixed substeps so outcomes don't depend on frame rate.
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
