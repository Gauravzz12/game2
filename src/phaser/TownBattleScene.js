// Four Gates! — Cozy Day courtyard & Twilight Night 4-gate battle scene (Phaser 4.3).
// All simulation rules stay in src/game/simulation.js; this scene renders state,
// plays pixelfx/audio, handles map taps & keyboard hotkeys, and syncs via eventBus.

import Phaser from 'phaser'
import { playSfx, setMusicState } from '../game/audio.js'
import {
  BALANCE,
  BUILDING_DEFS,
  BUILDING_VISUALS,
  COMBAT_JUICE,
  DAY_CHATTER,
  DAY_HERO_SPOTS,
  ENEMY_DEFS,
  GATES,
  GATE_KEYS,
  HERO_DEFS,
  RALLY_QUIPS,
  RARITIES,
  STAGE_UP_CELEBRATION,
  UNIT_VISUALS,
  WORLD,
  getChapter,
  getUnlockedGates,
} from '../game/config.js'
import { EVENTS, eventBus } from '../game/eventBus.js'
import { getBuildingUpgradeCost, getGateForecast, getTownCaps } from '../game/meta.js'
import {
  createNightRun,
  dispatchHero,
  getNightSnapshot,
  stepNight,
  triggerRallyHorn,
} from '../game/simulation.js'
import { FX_MANIFEST, getFxTextureKey, getUnitTextureKey, getWorldTextureKey } from './assetUrls.js'
import { SpriteLoader, getUnitDisplayTextureKey, getWorldDisplayTextureKey } from './SpriteLoader.js'

// Expanded surroundings: roads/fields/forest continue well past the town so
// the camera can pan/zoom out over a bigger map. Combat geometry is unchanged.
const OVERSCAN = {
  minX: -950,
  maxX: WORLD.W + 950,
  minY: -680,
  maxY: WORLD.H + 680,
}

const FONT_FAMILY = '"Trebuchet MS", system-ui, sans-serif'

const DEPTH = {
  GROUND: 0,
  WATER: 2,
  ROADS: 4,
  COURTYARD: 6,
  DECOR_LOW: 8,
  GROUND_DUSK: 9,
  GROUND_LANTERNS: 9.5,
  SHADOWS: 10,
  BUILDINGS: 20,
  GATES: 24,
  UNITS_BASE: 30,
  PROJECTILES: 55,
  TREES_HIGH: 60,
  DUSK: 70,
  LANTERNS: 74,
  CLOUDS: 78,
  FX: 82,
  POPUPS: 90,
  BADGES: 94,
}

const BUILDING_IDS = Object.keys(BUILDING_DEFS)

function hexToInt(hex, fallback = 0xffffff) {
  if (typeof hex !== 'string') return fallback
  const clean = hex.trim().replace('#', '')
  if (clean.length === 6) {
    const val = Number.parseInt(clean, 16)
    return Number.isFinite(val) ? val : fallback
  }
  return fallback
}

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v))
}

function isEditableTarget(target) {
  if (!target || typeof target.tagName !== 'string') return false
  const tag = target.tagName.toUpperCase()
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay)
}

export default class TownBattleScene extends Phaser.Scene {
  constructor() {
    super('town-battle')
  }

  init() {
    this.save = this.registry.get('save') || null
    this.phase = 'day' // day | night | dawn | defeat
    this.run = null
    this.selectedGate = 'W'
    this.mood = 0 // 0 = sunny Day, 1 = twilight Night
    this.moodTarget = 0
    this.moodTween = null
    this.chapterId = this.save?.chapter || 1
    this.clock = 0
    this.lastHudPush = 0
    this.prevBountyGold = 0
    this._lastDuskColor = -1
    this._lastDuskAlpha = -1
    this._lastCoinSfxAt = -1

    // Game-feel camera trauma (always decays on real rawDt)
    this.trauma = 0
    this.shakeTime = 0
    this.camTargetX = WORLD.CX
    this.camTargetY = WORLD.CY + 14
    this.camTargetZoom = 1
    this.camCurX = WORLD.CX
    this.camCurY = WORLD.CY + 14
    this.camCurZoom = 1
    this.camFree = false // true once the player pans/zooms manually
    this.camPointers = new Map()
    this.camPinchDist = 0
    this.orientationPaused = false
    this.stageDecor = null
    this.stageDecorStage = 0

    this.spriteLoader = null
    this.envObjects = []
    this.trees = []
    this.clouds = []
    this.birds = []
    this.waterRipples = []
    this.lanternPools = []
    this.buildingGlows = []
    this.stageNightGlows = []
    this.portalShimmers = []
    this.buildings = new Map()
    this.gates = new Map()
    this.dayUnits = new Map()
    this.heroSprites = new Map()
    this.enemySprites = new Map()
    this.dyingSprites = []
    this.chatterBubbles = []
    this.chatterTimer = 3.2
    this.portalShimmerTimer = 0
    this.activePopups = 0
    this.rallyBanner = null
    this.juiceParticles = Array.from({ length: COMBAT_JUICE.maxParticles }, () => ({
      active: false, kind: 'dust', x: 0, y: 0, vx: 0, vy: 0, r: 4,
      color: 0xffffff, stroke: 0x1b0f08, life: 0, maxLife: 0.4,
      grav: 0, phase: 0, homeDelay: 0,
    }))
    this.juiceRings = Array.from({ length: COMBAT_JUICE.maxRings }, () => ({
      active: false, x: 0, y: 0, r0: 12, r1: 60, color: 0xf2be22,
      strokeWidth: 4, life: 0, maxLife: 0.35, alpha: 0.9, staticCue: false,
    }))
    this.weatherGraphics = null
    this.puddleGraphics = null
    this.weatherTintRect = null
    this.weatherRain = []
    this.weatherEmbers = []
    this.weatherFog = []
    this.unsubs = []
    this._onKeyDown = null
    this._onResize = null
    this._qaOwner = false
  }

  create() {
    this.spriteLoader = new SpriteLoader(this)
    this.chapterId = this.save?.chapter || 1

    this._buildLayers()
    this._buildEnvironment()
    this._buildSkyDetails()
    this._buildMoodAndLanterns()
    this._buildBuildings()
    this._buildGatehouses()
    this._syncDayUnits()

    // Dynamic projectile + chain-lightning + pooled combat juice graphics layers
    this.fxGraphics = this.add.graphics().setDepth(DEPTH.PROJECTILES)
    this.shieldGraphics = this.add.graphics().setDepth(DEPTH.UNITS_BASE + 16)
    this.juiceGraphics = this.add.graphics().setDepth(DEPTH.FX + 2)
    this._initWeatherPools()

    // Initial camera frame for cozy Day view
    this._computeCameraTargets(true)
    const cam = this.cameras.main
    cam.setZoom(this.camCurZoom)
    cam.centerOn(this.camCurX, this.camCurY)
    cam.setBackgroundColor(getChapter(this.chapterId).dayPalette.grass)

    // Preload any extra units in player roster silently in background
    this._warmRosterTextures()

    this._buildStageDecor()

    // Wire EventBus, keyboard, resize, camera pan/zoom, read-only QA getter
    this._installCameraInput()
    this._bindEvents()
    this._installQaGetter()

    // Push initial phase/gate + start cozy Day music
    eventBus.emit(EVENTS.PHASE_CHANGE, {
      phase: 'day',
      night: this.save?.night || 1,
      chapterId: this.chapterId,
    })
    eventBus.emit(EVENTS.GATE_SELECT, { gateKey: this.selectedGate })
    setMusicState('day', this.save?.settings)

    this.events.once('shutdown', this._cleanup, this)
    this.events.once('destroy', this._cleanup, this)
  }

  _buildLayers() {
    const w = OVERSCAN.maxX - OVERSCAN.minX + 400
    const h = OVERSCAN.maxY - OVERSCAN.minY + 400

    // Deep twilight tint over terrain/roads/courtyard (keeps buildings & units crisp!)
    this.duskGround = this.add
      .rectangle(WORLD.CX, WORLD.CY, w, h, 0x16263d, 0)
      .setDepth(DEPTH.GROUND_DUSK)

    // Subtle upper atmospheric cool night wash so sprites sit naturally in twilight
    this.duskRect = this.add
      .rectangle(WORLD.CX, WORLD.CY, w, h, 0x16263d, 0)
      .setDepth(DEPTH.DUSK)

    this.starLayer = this.add.graphics().setDepth(DEPTH.GROUND_DUSK + 0.2).setAlpha(0)
    const rng = mulberry32(404)
    for (let i = 0; i < 80; i++) {
      const sx = OVERSCAN.minX + 180 + rng() * (OVERSCAN.maxX - OVERSCAN.minX - 360)
      const sy = OVERSCAN.minY + 120 + rng() * (OVERSCAN.maxY - OVERSCAN.minY - 240)
      if (Math.abs(sx - WORLD.CX) < 300 && Math.abs(sy - WORLD.CY) < 220) continue
      this.starLayer.fillStyle(0xfff5d6, 0.3 + rng() * 0.4)
      this.starLayer.fillRect(Math.round(sx), Math.round(sy), rng() > 0.7 ? 3 : 2, rng() > 0.7 ? 3 : 2)
    }
  }

  _clearEnv() {
    for (const obj of this.envObjects) obj.destroy()
    this.envObjects = []
    this.trees = []
    this.waterRipples = []
  }

  _trackEnv(obj) {
    this.envObjects.push(obj)
    return obj
  }

  _buildEnvironment() {
    this._clearEnv()
    const chapter = getChapter(this.chapterId)
    const pal = chapter.dayPalette
    const grass = hexToInt(pal.grass, 0x73ab50)
    const grassAlt = hexToInt(pal.grassAlt, 0x669b45)
    const road = hexToInt(pal.road, 0xd9be8f)
    const roadEdge = hexToInt(pal.roadEdge, 0xb69764)
    const wall = hexToInt(pal.wall, 0xc9bfa8)
    const wallTop = hexToInt(pal.wallTop, 0xdfd7c3)
    const water = hexToInt(pal.water, 0x68a9c9)
    const foliage = hexToInt(pal.foliage, 0x4f8636)
    const rng = mulberry32(chapter.id * 9173 + 42)

    this.cameras.main.setBackgroundColor(pal.grass)

    // 1. Overscan meadow ground + Clash-style subtle checker mow stripes + soft grass patches
    const ground = this._trackEnv(this.add.graphics().setDepth(DEPTH.GROUND))
    ground.fillStyle(grass, 1)
    ground.fillRect(
      OVERSCAN.minX,
      OVERSCAN.minY,
      OVERSCAN.maxX - OVERSCAN.minX,
      OVERSCAN.maxY - OVERSCAN.minY,
    )
    const tileSz = 96
    for (let tx = Math.floor(OVERSCAN.minX / tileSz) * tileSz; tx < OVERSCAN.maxX; tx += tileSz) {
      for (let ty = Math.floor(OVERSCAN.minY / tileSz) * tileSz; ty < OVERSCAN.maxY; ty += tileSz) {
        const checker = ((Math.round(tx / tileSz) + Math.round(ty / tileSz)) & 1) === 0
        if (checker) {
          ground.fillStyle(grassAlt, 0.28)
          ground.fillRect(tx, ty, tileSz, tileSz)
        } else {
          ground.fillStyle(0xfff4c2, 0.065)
          ground.fillRect(tx, ty, tileSz, tileSz)
        }
      }
    }
    for (let i = 0; i < 64; i++) {
      const px = OVERSCAN.minX + rng() * (OVERSCAN.maxX - OVERSCAN.minX)
      const py = OVERSCAN.minY + rng() * (OVERSCAN.maxY - OVERSCAN.minY)
      const rx = 55 + rng() * 120
      const ry = 35 + rng() * 75
      ground.fillStyle(grassAlt, 0.2 + rng() * 0.14)
      ground.fillEllipse(px, py, rx, ry)
    }

    // Gentle sunlit courtyard lawn halo so the central arena pops
    ground.fillStyle(0xfdf0c6, 0.14)
    ground.fillEllipse(WORLD.CX, WORLD.CY, 760, 560)

    // 2. Winding creek with defined dark-outlined earthen banks, pebbles & foam flecks
    const creek = this._trackEnv(this.add.graphics().setDepth(DEPTH.WATER))
    const upperBrook = [
      { x: -560, y: 120 },
      { x: -180, y: 170 },
      { x: 180, y: 205 },
      { x: 350, y: 260 },
      { x: 390, y: 460 },
      { x: 325, y: 690 },
      { x: 165, y: 805 },
      { x: -240, y: 860 },
      { x: -580, y: 820 },
    ]
    const eastBrook = [
      { x: 1085, y: -420 },
      { x: 1125, y: -120 },
      { x: 1075, y: 170 },
      { x: 1110, y: 460 },
      { x: 1080, y: 740 },
      { x: 1165, y: 980 },
      { x: 1260, y: 1320 },
    ]
    const drawStream = (pts, width) => {
      const trace = () => {
        creek.beginPath()
        creek.moveTo(pts[0].x, pts[0].y)
        for (let i = 1; i < pts.length; i++) creek.lineTo(pts[i].x, pts[i].y)
        creek.strokePath()
      }
      // Subtle grassy lip shadow
      creek.lineStyle(width + 30, 0x355024, 0.34)
      trace()
      // Sandy pebbled bank + crisp dark earthen edge
      creek.lineStyle(width + 20, 0x2b1e16, 0.62)
      trace()
      creek.lineStyle(width + 16, roadEdge, 0.92)
      trace()
      // Deep bank water shadow
      creek.lineStyle(width + 4, 0x2f5f78, 0.88)
      trace()
      // Main clear creek water + sunlit center ribbon
      creek.lineStyle(width, water, 1)
      trace()
      creek.lineStyle(Math.max(8, width * 0.44), 0x8fd2ed, 0.34)
      trace()
      // Shoreline pebbles along bends
      for (let i = 1; i < pts.length - 1; i++) {
        const px = pts[i].x
        const py = pts[i].y
        creek.fillStyle(0x9a9380, 0.85)
        creek.fillEllipse(px - width * 0.62, py - 18, 10, 6)
        creek.fillStyle(0xc9bfa8, 0.8)
        creek.fillEllipse(px + width * 0.62, py + 14, 8, 5)
      }
    }
    drawStream(upperBrook, 36)
    drawStream(eastBrook, 38)

    // Animated water shimmer dashes
    const rippleCoords = [
      [180, 206], [285, 240], [386, 360], [382, 570], [285, 725], [80, 818],
      [1086, 120], [1096, 320], [1098, 595], [1110, 800],
    ]
    for (let i = 0; i < rippleCoords.length; i++) {
      const [rx, ry] = rippleCoords[i]
      const r = this._trackEnv(
        this.add.rectangle(rx, ry, 20, 3.5, 0xf2fbff, 0.72).setDepth(DEPTH.WATER + 1),
      )
      this.waterRipples.push({ obj: r, baseX: rx, phase: i * 1.15 })
    }

    // 3. Four cardinal dirt/cobble roads with crisp borders, wheel ruts & curb edge stones
    const roads = this._trackEnv(this.add.graphics().setDepth(DEPTH.ROADS))
    const roadW = 92
    const drawRoadBand = (x, y, w, h) => {
      roads.fillStyle(0x2b1e16, 0.48)
      roads.fillRect(x - 9, y - 9, w + 18, h + 18)
      roads.fillStyle(roadEdge, 1)
      roads.fillRect(x - 6, y - 6, w + 12, h + 12)
      roads.fillStyle(road, 1)
      roads.fillRect(x, y, w, h)
    }
    // Horizontal W-E road
    drawRoadBand(OVERSCAN.minX, WORLD.CY - roadW / 2, OVERSCAN.maxX - OVERSCAN.minX, roadW)
    // Vertical N-S road
    drawRoadBand(WORLD.CX - roadW / 2, OVERSCAN.minY, roadW, OVERSCAN.maxY - OVERSCAN.minY)

    // Subtle cart wheel ruts down the center of each fighting lane
    roads.fillStyle(0xb0905f, 0.34)
    roads.fillRect(OVERSCAN.minX, WORLD.CY - 22, OVERSCAN.maxX - OVERSCAN.minX, 8)
    roads.fillRect(OVERSCAN.minX, WORLD.CY + 14, OVERSCAN.maxX - OVERSCAN.minX, 8)
    roads.fillRect(WORLD.CX - 22, OVERSCAN.minY, 8, OVERSCAN.maxY - OVERSCAN.minY)
    roads.fillRect(WORLD.CX + 14, OVERSCAN.minY, 8, OVERSCAN.maxY - OVERSCAN.minY)

    // Alternating curb edge stones framing W-E and N-S lanes (instant lane readability!)
    for (let x = OVERSCAN.minX + 20; x < OVERSCAN.maxX; x += 28) {
      if (Math.abs(x - WORLD.CX) < WORLD.THW + 14) continue
      if (Math.abs(x - 390) < 48 || Math.abs(x - 1110) < 48) continue // bridges
      const col = Math.round(x / 28) % 2 === 0 ? 0xcab895 : 0xa38e69
      roads.fillStyle(0x2b1e16, 0.65)
      roads.fillRoundedRect(x - 1, WORLD.CY - roadW / 2 - 8, 22, 8, 2)
      roads.fillRoundedRect(x - 1, WORLD.CY + roadW / 2 + 1, 22, 8, 2)
      roads.fillStyle(col, 0.96)
      roads.fillRoundedRect(x, WORLD.CY - roadW / 2 - 7, 20, 6, 2)
      roads.fillRoundedRect(x, WORLD.CY + roadW / 2 + 2, 20, 6, 2)
    }
    for (let y = OVERSCAN.minY + 20; y < OVERSCAN.maxY; y += 28) {
      if (Math.abs(y - WORLD.CY) < WORLD.THH + 14) continue
      const col = Math.round(y / 28) % 2 === 0 ? 0xcab895 : 0xa38e69
      roads.fillStyle(0x2b1e16, 0.65)
      roads.fillRoundedRect(WORLD.CX - roadW / 2 - 8, y - 1, 8, 22, 2)
      roads.fillRoundedRect(WORLD.CX + roadW / 2 + 1, y - 1, 8, 22, 2)
      roads.fillStyle(col, 0.96)
      roads.fillRoundedRect(WORLD.CX - roadW / 2 - 7, y, 6, 20, 2)
      roads.fillRoundedRect(WORLD.CX + roadW / 2 + 2, y, 6, 20, 2)
    }

    // Subtle cobblestone pavers along roads
    for (let x = OVERSCAN.minX + 30; x < OVERSCAN.maxX; x += 38) {
      if (Math.abs(x - WORLD.CX) < WORLD.THW + 10) continue
      const yOff = (rng() - 0.5) * 58
      roads.fillStyle(rng() > 0.45 ? 0xe7d3aa : 0xc5a875, 0.58)
      roads.fillRoundedRect(x, WORLD.CY + yOff - 8, 22 + rng() * 10, 14, 4)
    }
    for (let y = OVERSCAN.minY + 30; y < OVERSCAN.maxY; y += 36) {
      if (Math.abs(y - WORLD.CY) < WORLD.THH + 10) continue
      const xOff = (rng() - 0.5) * 58
      roads.fillStyle(rng() > 0.45 ? 0xe7d3aa : 0xc5a875, 0.58)
      roads.fillRoundedRect(WORLD.CX + xOff - 10, y, 18, 18 + rng() * 8, 4)
    }

    // Cozy timber-and-stone bridges over the West & East creek crossings
    const drawBridge = (bx, by, bw, bh) => {
      const leftX = bx - bw / 2
      const topY = by - bh / 2
      // Water drop shadow
      roads.fillStyle(0x1f4152, 0.35)
      roads.fillRoundedRect(leftX - 2, topY + 6, bw + 8, bh + 4, 4)
      // Dark chocolate outer timber frame
      roads.fillStyle(0x361f0e, 1)
      roads.fillRoundedRect(leftX - 4, topY - 4, bw + 8, bh + 8, 5)
      // Warm stone approach curbs on left & right ends
      roads.fillStyle(0xb9ae96, 1)
      roads.fillRect(leftX, topY, 8, bh)
      roads.fillRect(leftX + bw - 8, topY, 8, bh)
      // Alternating vertical oak deck planks
      const plankColors = [0xa87848, 0x996b3e, 0x8d6036]
      const deckStart = leftX + 8
      const deckEnd = leftX + bw - 8
      let pIdx = 0
      for (let px = deckStart; px < deckEnd; px += 10) {
        const pw = Math.min(10, deckEnd - px)
        roads.fillStyle(plankColors[pIdx % plankColors.length], 1)
        roads.fillRect(px, topY + 6, pw, bh - 12)
        // Dark seam line + subtle nail heads
        roads.fillStyle(0x4f3219, 0.85)
        roads.fillRect(px, topY + 6, 1.5, bh - 12)
        roads.fillStyle(0x3d2817, 0.9)
        roads.fillRect(px + 3, topY + 11, 2, 2)
        roads.fillRect(px + 3, topY + bh - 13, 2, 2)
        pIdx++
      }
      // Subtle weathered highlight center tread
      roads.fillStyle(0xc69b6b, 0.25)
      roads.fillRect(deckStart, by - 16, deckEnd - deckStart, 32)
      // Sturdy timber top & bottom side railings
      roads.fillStyle(0x361f0e, 1)
      roads.fillRect(leftX - 2, topY - 2, bw + 4, 11)
      roads.fillRect(leftX - 2, topY + bh - 9, bw + 4, 11)
      roads.fillStyle(0x8e6138, 1)
      roads.fillRect(leftX, topY, bw, 7)
      roads.fillRect(leftX, topY + bh - 7, bw, 7)
      roads.fillStyle(0xb68653, 0.8)
      roads.fillRect(leftX, topY, bw, 2)
      roads.fillRect(leftX, topY + bh - 7, bw, 2)
      // Stone corner posts with cream cap
      const corners = [
        [leftX - 2, topY - 4],
        [leftX + bw - 10, topY - 4],
        [leftX - 2, topY + bh - 8],
        [leftX + bw - 10, topY + bh - 8],
      ]
      for (const [cx, cy] of corners) {
        roads.fillStyle(0x361f0e, 1)
        roads.fillRoundedRect(cx - 1, cy - 1, 14, 14, 3)
        roads.fillStyle(0xc5b89d, 1)
        roads.fillRoundedRect(cx, cy, 12, 12, 2)
        roads.fillStyle(0xe8e0cd, 1)
        roads.fillRect(cx + 2, cy + 2, 8, 5)
      }
    }
    drawBridge(390, WORLD.CY, 78, 106)
    drawBridge(1110, WORLD.CY, 78, 106)

    // 4. Courtyard cobblestone square & low crenellated town walls
    const court = this._trackEnv(this.add.graphics().setDepth(DEPTH.COURTYARD))
    const left = WORLD.CX - WORLD.THW
    const right = WORLD.CX + WORLD.THW
    const top = WORLD.CY - WORLD.THH
    const bottom = WORLD.CY + WORLD.THH

    // Outer courtyard wall shadow
    court.fillStyle(0x2e3c20, 0.28)
    court.fillRoundedRect(left - 14, top - 10, WORLD.THW * 2 + 28, WORLD.THH * 2 + 26, 20)

    // Sunny courtyard base turf + stone plaza
    court.fillStyle(grass, 1)
    court.fillRoundedRect(left - 6, top - 6, WORLD.THW * 2 + 12, WORLD.THH * 2 + 12, 16)
    court.fillStyle(road, 0.92)
    court.fillRoundedRect(left + 12, top + 12, WORLD.THW * 2 - 24, WORLD.THH * 2 - 24, 14)

    // Cross cobblestone plaza leading to all 4 gates
    court.fillStyle(0xe8d9b8, 0.95)
    court.fillRect(WORLD.CX - 42, top, 84, WORLD.THH * 2)
    court.fillRect(left, WORLD.CY - 42, WORLD.THW * 2, 84)
    court.fillCircle(WORLD.CX, WORLD.CY, 78)

    // Courtyard paving accents
    for (let i = 0; i < 80; i++) {
      const sx = left + 26 + rng() * (WORLD.THW * 2 - 52)
      const sy = top + 26 + rng() * (WORLD.THH * 2 - 52)
      court.fillStyle(rng() > 0.5 ? 0xf2e6c9 : 0xcab286, 0.55)
      court.fillRoundedRect(sx, sy, 14 + rng() * 12, 9 + rng() * 6, 3)
    }

    // Green garden beds tucked into the 4 courtyard corners
    const gardenCorners = [
      [left + 44, top + 34],
      [right - 84, top + 34],
      [left + 44, bottom - 60],
      [right - 84, bottom - 60],
    ]
    for (const [gx, gy] of gardenCorners) {
      court.fillStyle(grassAlt, 0.9)
      court.fillRoundedRect(gx, gy, 40, 26, 8)
      court.fillStyle(0xf2be22, 0.9)
      court.fillCircle(gx + 12, gy + 12, 3)
      court.fillStyle(0xe26b5c, 0.9)
      court.fillCircle(gx + 26, gy + 15, 3)
    }

    // Low crenellated stone curtain walls (with wide gaps at N, E, S, W gatehouses)
    const wallThick = 16
    const drawWallSeg = (x, y, w, h) => {
      court.fillStyle(0x361f0e, 1)
      court.fillRoundedRect(x - 2, y - 2, w + 4, h + 4, 4)
      court.fillStyle(wall, 1)
      court.fillRect(x, y, w, h)
      court.fillStyle(wallTop, 1)
      court.fillRect(x, y, w, Math.max(6, Math.min(8, h * 0.48)))
      // Battlement merlons
      court.fillStyle(0xefe9da, 0.9)
      if (w > h) {
        for (let mx = x + 6; mx < x + w - 12; mx += 22) {
          court.fillRect(mx, y - 3, 12, 6)
        }
      } else {
        for (let my = y + 6; my < y + h - 12; my += 22) {
          court.fillRect(x + 2, my, 12, 8)
        }
      }
    }
    const gap = 58
    // North walls
    drawWallSeg(left - 8, top - 8, WORLD.THW - gap + 8, wallThick)
    drawWallSeg(WORLD.CX + gap, top - 8, WORLD.THW - gap + 8, wallThick)
    // South walls
    drawWallSeg(left - 8, bottom - 8, WORLD.THW - gap + 8, wallThick)
    drawWallSeg(WORLD.CX + gap, bottom - 8, WORLD.THW - gap + 8, wallThick)
    // West walls
    drawWallSeg(left - 8, top - 8, wallThick, WORLD.THH - gap + 8)
    drawWallSeg(left - 8, WORLD.CY + gap, wallThick, WORLD.THH - gap + 8)
    // East walls
    drawWallSeg(right - 8, top - 8, wallThick, WORLD.THH - gap + 8)
    drawWallSeg(right - 8, WORLD.CY + gap, wallThick, WORLD.THH - gap + 8)

    // Cute corner stone watch-turrets with warm terracotta roofs
    const turrets = [
      [left, top],
      [right, top],
      [left, bottom],
      [right, bottom],
    ]
    for (const [tx, ty] of turrets) {
      court.fillStyle(0x2b1e16, 1)
      court.fillCircle(tx, ty, 20)
      court.fillStyle(wall, 1)
      court.fillCircle(tx, ty, 17)
      court.fillStyle(wallTop, 1)
      court.fillCircle(tx, ty - 2, 13)
      court.fillStyle(chapter.id === 3 ? 0x994a36 : 0xc05e42, 1)
      court.fillCircle(tx, ty - 4, 10)
      court.fillStyle(0xf2be22, 1)
      court.fillCircle(tx, ty - 5, 3)
    }

    // 5. Warm timber fences flanking outer roads
    const decor = this._trackEnv(this.add.graphics().setDepth(DEPTH.DECOR_LOW))
    const drawFenceH = (x1, x2, y) => {
      decor.fillStyle(0x52341b, 1)
      decor.fillRect(x1, y - 3, x2 - x1, 4)
      decor.fillRect(x1, y + 3, x2 - x1, 3)
      for (let fx = x1; fx <= x2; fx += 24) {
        decor.fillStyle(0x361f0e, 1)
        decor.fillRect(fx - 3, y - 7, 7, 15)
        decor.fillStyle(0x9a6d3c, 1)
        decor.fillRect(fx - 2, y - 6, 5, 13)
      }
    }
    drawFenceH(150, 315, WORLD.CY - 62)
    drawFenceH(150, 315, WORLD.CY + 60)
    drawFenceH(1165, 1320, WORLD.CY - 62)
    drawFenceH(1165, 1320, WORLD.CY + 60)

    const drawFenceV = (x, y1, y2) => {
      decor.fillStyle(0x52341b, 1)
      decor.fillRect(x - 3, y1, 6, y2 - y1)
      for (let fy = y1; fy <= y2; fy += 24) {
        decor.fillStyle(0x361f0e, 1)
        decor.fillRect(x - 5, fy - 4, 10, 9)
        decor.fillStyle(0x9a6d3c, 1)
        decor.fillRect(x - 4, fy - 3, 8, 7)
      }
    }
    drawFenceV(WORLD.CX - 62, 136, 250)
    drawFenceV(WORLD.CX + 62, 136, 250)
    drawFenceV(WORLD.CX - 62, 668, 764)
    drawFenceV(WORLD.CX + 62, 668, 764)

    // Small wooden signposts & lantern braziers near the 4 gate approaches + outer road lanterns
    const brazierSpots = [
      [GATES.N.x - 52, GATES.N.y - 26], [GATES.N.x + 52, GATES.N.y - 26],
      [GATES.S.x - 52, GATES.S.y + 26], [GATES.S.x + 52, GATES.S.y + 26],
      [GATES.W.x - 36, GATES.W.y - 54], [GATES.W.x - 36, GATES.W.y + 54],
      [GATES.E.x + 36, GATES.E.y - 54], [GATES.E.x + 36, GATES.E.y + 54],
      // Outer road lantern posts lighting the fighting approaches at night
      [255, WORLD.CY - 62], [255, WORLD.CY + 60],
      [1225, WORLD.CY - 62], [1225, WORLD.CY + 60],
      [WORLD.CX - 62, 186], [WORLD.CX + 62, 186],
      [WORLD.CX - 62, 718], [WORLD.CX + 62, 718],
    ]
    for (const [bx, by] of brazierSpots) {
      decor.fillStyle(0x2b1e16, 1)
      decor.fillRect(bx - 3, by - 12, 6, 14)
      decor.fillStyle(0x6b4a33, 1)
      decor.fillRect(bx - 5, by - 14, 10, 5)
      decor.fillStyle(0xf5b449, 1)
      decor.fillCircle(bx, by - 16, 4)
      decor.fillStyle(0xfff5c0, 0.9)
      decor.fillCircle(bx - 1, by - 17, 1.8)
    }

    // Cozy roadside crates, barrels, hay bales & plump hedgerow bushes flanking the lanes
    const drawCrate = (x, y) => {
      decor.fillStyle(0x1b0f08, 0.32)
      decor.fillEllipse(x + 2, y + 6, 20, 8)
      decor.fillStyle(0x2b1e16, 1)
      decor.fillRoundedRect(x - 8, y - 8, 16, 15, 2)
      decor.fillStyle(0xb07c48, 1)
      decor.fillRect(x - 6, y - 6, 12, 11)
      decor.lineStyle(1.4, 0x6b4426, 0.95)
      decor.lineBetween(x - 6, y - 6, x + 6, y + 5)
      decor.strokeRect(x - 6, y - 6, 12, 11)
    }
    const drawBarrel = (x, y) => {
      decor.fillStyle(0x1b0f08, 0.32)
      decor.fillEllipse(x + 2, y + 6, 16, 7)
      decor.fillStyle(0x2b1e16, 1)
      decor.fillCircle(x, y, 8)
      decor.fillStyle(0x9a6435, 1)
      decor.fillCircle(x, y, 6)
      decor.fillStyle(0x5f5a52, 1)
      decor.strokeCircle(x, y, 5)
      decor.fillStyle(0xc8955e, 0.65)
      decor.fillCircle(x - 1.5, y - 1.5, 2.2)
    }
    const drawBush = (x, y, s = 1, hasBerries = false) => {
      decor.fillStyle(0x25331a, 0.28)
      decor.fillEllipse(x + 2, y + 7 * s, 36 * s, 12 * s)
      decor.fillStyle(0x2b1e16, 1)
      decor.fillCircle(x - 8 * s, y, 11 * s)
      decor.fillCircle(x + 8 * s, y + 1 * s, 10 * s)
      decor.fillCircle(x, y - 6 * s, 12 * s)
      decor.fillStyle(foliage, 1)
      decor.fillCircle(x - 8 * s, y, 8.5 * s)
      decor.fillCircle(x + 8 * s, y + 1 * s, 7.5 * s)
      decor.fillCircle(x, y - 6 * s, 9.5 * s)
      decor.fillStyle(chapter.id === 3 ? 0xd98645 : 0x7ec252, 0.9)
      decor.fillCircle(x - 2 * s, y - 9 * s, 5.2 * s)
      if (hasBerries) {
        decor.fillStyle(0xe25b4e, 1)
        decor.fillCircle(x - 6 * s, y - 1 * s, 2.2 * s)
        decor.fillCircle(x + 6 * s, y - 2 * s, 2.1 * s)
        decor.fillCircle(x + 1 * s, y - 9 * s, 2 * s)
      }
    }
    // Bridge-side props & bushes framing W, E, N, S lanes
    drawCrate(326, WORLD.CY - 72)
    drawBarrel(308, WORLD.CY - 72)
    drawCrate(1168, WORLD.CY + 74)
    drawBarrel(1188, WORLD.CY + 72)
    drawBush(310, WORLD.CY + 78, 0.95, true)
    drawBush(192, WORLD.CY - 82, 1.05, false)
    drawBush(202, WORLD.CY + 84, 1.0, true)
    drawBush(1196, WORLD.CY - 84, 1.05, true)
    drawBush(1290, WORLD.CY + 82, 0.95, false)
    drawBush(1295, WORLD.CY - 80, 1.0, false)
    drawBush(WORLD.CX - 86, 200, 0.95, true)
    drawBush(WORLD.CX + 86, 210, 0.9, false)
    drawBush(WORLD.CX - 86, 706, 0.95, false)
    drawBush(WORLD.CX + 86, 700, 0.9, true)

    // Goblin camp / forest edge spawn archways at all 4 lane ends (no spawning from empty void!)
    const drawSpawnArch = (x, y, orient) => {
      const a = this._trackEnv(this.add.graphics().setDepth(DEPTH.TREES_HIGH + 2))
      const drawPost = (px, py) => {
        // Mossy flanking boulder
        a.fillStyle(0x1b0f08, 0.34)
        a.fillEllipse(px + 3, py + 9, 32, 12)
        a.fillStyle(0x2b1e16, 1)
        a.fillCircle(px, py + 2, 14)
        a.fillStyle(0x6d6860, 1)
        a.fillCircle(px, py + 1, 11)
        a.fillStyle(0x8e897f, 1)
        a.fillCircle(px - 3, py - 2, 6)
        a.fillStyle(foliage, 0.9)
        a.fillEllipse(px + 3, py - 6, 11, 6)
        // Spiked timber camp post
        a.fillStyle(0x2b1e16, 1)
        a.fillRect(px - 7, py - 34, 14, 34)
        a.fillStyle(0x6b4121, 1)
        a.fillRect(px - 5, py - 32, 10, 30)
        // Pointed stake tip
        a.fillStyle(0x2b1e16, 1)
        a.fillTriangle(px - 7, py - 34, px + 7, py - 34, px, py - 46)
        a.fillStyle(0x9a6435, 1)
        a.fillTriangle(px - 4, py - 34, px + 4, py - 34, px, py - 42)
        // Torn crimson camp pennant
        a.fillStyle(0x2b1e16, 1)
        a.fillTriangle(px + 4, py - 31, px + 4, py - 18, px + 18, py - 25)
        a.fillStyle(0xc93a2e, 1)
        a.fillTriangle(px + 5, py - 29, px + 5, py - 20, px + 15, py - 25)
      }
      if (orient === 'v') {
        // Horizontal approach road (W / E): posts sit above & below the road so enemies pass cleanly between
        drawPost(x, y - 56)
        drawPost(x, y + 54)
        // Overhead subtle shadow banner bar framing the spawn edge
        a.fillStyle(0x2b1e16, 0.25)
        a.fillRect(x - 10, y - 50, 20, 102)
      } else {
        // Vertical approach road (N / S): posts sit left & right of the road with timber cross-beam
        drawPost(x - 56, y)
        drawPost(x + 56, y)
        a.fillStyle(0x2b1e16, 1)
        a.fillRoundedRect(x - 62, y - 34, 124, 13, 3)
        a.fillStyle(0x7c4c26, 1)
        a.fillRect(x - 58, y - 31, 116, 7)
        // Warning skull-gem shield in center of arch beam
        a.fillStyle(0xc93a2e, 1)
        a.fillCircle(x, y - 27, 7)
        a.lineStyle(2, 0x2b1e16, 1)
        a.strokeCircle(x, y - 27, 7)
        a.fillStyle(0xfff3d4, 1)
        a.fillCircle(x, y - 27, 2.8)
      }
    }
    drawSpawnArch(88, WORLD.CY, 'v')
    drawSpawnArch(1352, WORLD.CY, 'v')
    drawSpawnArch(WORLD.CX, 118, 'h')
    drawSpawnArch(WORLD.CX, 790, 'h')

    // 6. Grass tufts, wildflowers & pebbles scattered across the meadow
    const flowerColors =
      chapter.id === 3
        ? [0xf2be22, 0xe87b4a, 0xfff3d4]
        : chapter.id === 2
          ? [0xf8f1c9, 0x9bd3e6, 0xde9ec4]
          : [0xfff5d4, 0xf2be22, 0xe97160]
    for (let i = 0; i < 260; i++) {
      const fx = OVERSCAN.minX + 60 + rng() * (OVERSCAN.maxX - OVERSCAN.minX - 120)
      const fy = OVERSCAN.minY + 60 + rng() * (OVERSCAN.maxY - OVERSCAN.minY - 120)
      if (Math.abs(fx - WORLD.CX) < WORLD.THW + 30 && Math.abs(fy - WORLD.CY) < WORLD.THH + 30) continue
      if (Math.abs(fx - WORLD.CX) < 62 || Math.abs(fy - WORLD.CY) < 62) continue
      if (rng() < 0.55) {
        // Grass tuft
        decor.fillStyle(foliage, 0.72)
        decor.fillTriangle(fx, fy, fx - 4, fy - 9, fx + 2, fy)
        decor.fillTriangle(fx + 3, fy, fx + 6, fy - 10, fx + 9, fy)
      } else if (rng() < 0.8) {
        // Tiny wildflower cluster
        const fc = flowerColors[Math.floor(rng() * flowerColors.length)]
        decor.fillStyle(fc, 0.92)
        decor.fillCircle(fx, fy, 3)
        decor.fillCircle(fx + 6, fy + 3, 2.5)
      } else {
        // Smooth pebble
        decor.fillStyle(0x9a9688, 0.75)
        decor.fillEllipse(fx, fy, 9, 5)
      }
    }

    // 7. Plump swaying storybook trees & bushes framing the valley perimeter
    const treeCount = 84
    let placed = 0
    let attempts = 0
    while (placed < treeCount && attempts < 520) {
      attempts++
      const tx = OVERSCAN.minX + 90 + rng() * (OVERSCAN.maxX - OVERSCAN.minX - 180)
      const ty = OVERSCAN.minY + 80 + rng() * (OVERSCAN.maxY - OVERSCAN.minY - 160)
      // Keep courtyard & roads completely clear for readability and pathing
      if (Math.abs(tx - WORLD.CX) < WORLD.THW + 85 && Math.abs(ty - WORLD.CY) < WORLD.THH + 85) continue
      if (Math.abs(tx - WORLD.CX) < 105 || Math.abs(ty - WORLD.CY) < 105) continue
      if (tx > 1030 && tx < 1165) continue // keep creek bed clear
      if (dist(tx, ty, 386, WORLD.CY) < 110) continue

      const scale = 0.8 + rng() * 0.5
      const tree = this._createTreeContainer(tx, ty, scale, foliage, chapter.id, rng)
      this._trackEnv(tree)
      this.trees.push({
        container: tree,
        baseX: tx,
        phase: rng() * Phaser.Math.TAU,
        amp: 1.4 + rng() * 1.4,
      })
      placed++
    }
  }

  _createTreeContainer(x, y, scale, foliageInt, chapterId, rng) {
    const c = this.add.container(x, y).setDepth(DEPTH.TREES_HIGH + Math.round(y * 0.001))
    const g = this.add.graphics()

    const shadeColor = chapterId === 3 ? 0x7f4328 : chapterId === 2 ? 0x2c573c : 0x386625
    const midColor = foliageInt
    const topColor = chapterId === 3 ? 0xd98645 : chapterId === 2 ? 0x5ca16d : 0x78b84c

    // Ground shadow
    g.fillStyle(0x27351b, 0.25)
    g.fillEllipse(0, 6, 48 * scale, 18 * scale)

    // Warm oak trunk
    g.fillStyle(0x2b1e16, 1)
    g.fillRect(-7 * scale, -18 * scale, 14 * scale, 22 * scale)
    g.fillStyle(0x7c5331, 1)
    g.fillRect(-5 * scale, -17 * scale, 10 * scale, 20 * scale)

    // Layered plump storybook foliage puffs
    const isPine = rng() < 0.3
    if (isPine) {
      g.fillStyle(0x2b1e16, 1)
      g.fillTriangle(-24 * scale, -12 * scale, 24 * scale, -12 * scale, 0, -64 * scale)
      g.fillStyle(shadeColor, 1)
      g.fillTriangle(-21 * scale, -14 * scale, 21 * scale, -14 * scale, 0, -60 * scale)
      g.fillStyle(midColor, 1)
      g.fillTriangle(-17 * scale, -28 * scale, 17 * scale, -28 * scale, 0, -62 * scale)
      g.fillStyle(topColor, 1)
      g.fillTriangle(-11 * scale, -40 * scale, 11 * scale, -40 * scale, 0, -64 * scale)
    } else {
      g.fillStyle(0x2b1e16, 1)
      g.fillCircle(-12 * scale, -28 * scale, 17 * scale)
      g.fillCircle(12 * scale, -26 * scale, 16 * scale)
      g.fillCircle(0, -40 * scale, 19 * scale)
      g.fillStyle(shadeColor, 1)
      g.fillCircle(-11 * scale, -27 * scale, 14 * scale)
      g.fillCircle(11 * scale, -25 * scale, 13 * scale)
      g.fillStyle(midColor, 1)
      g.fillCircle(-10 * scale, -30 * scale, 12 * scale)
      g.fillCircle(9 * scale, -28 * scale, 11 * scale)
      g.fillCircle(0, -39 * scale, 16 * scale)
      g.fillStyle(topColor, 1)
      g.fillCircle(-3 * scale, -44 * scale, 10 * scale)
    }
    c.add(g)
    return c
  }

  _buildSkyDetails() {
    const rng = mulberry32(2026)
    // Soft drifting storybook clouds (zero neon, low-opacity cream shadows)
    for (let i = 0; i < 6; i++) {
      const cx = OVERSCAN.minX + rng() * (OVERSCAN.maxX - OVERSCAN.minX)
      const cy = 60 + rng() * (WORLD.H - 120)
      const cloud = this.add.container(cx, cy).setDepth(DEPTH.CLOUDS).setAlpha(0.32)
      const g = this.add.graphics()
      const s = 0.8 + rng() * 0.65
      g.fillStyle(0x3a4d35, 0.22)
      g.fillEllipse(8, 12, 110 * s, 36 * s)
      g.fillStyle(0xfffaf0, 0.72)
      g.fillEllipse(0, 0, 104 * s, 34 * s)
      g.fillCircle(-24 * s, -8 * s, 22 * s)
      g.fillCircle(12 * s, -12 * s, 26 * s)
      cloud.add(g)
      this.clouds.push({ container: cloud, speed: 10 + rng() * 12, baseAlpha: 0.16 + rng() * 0.1 })
    }

    // Little flapping countryside birds
    for (let i = 0; i < 4; i++) {
      const bx = 220 + rng() * 980
      const by = 180 + rng() * 520
      const bird = this.add.graphics().setDepth(DEPTH.CLOUDS + 1)
      bird.setPosition(bx, by)
      this.birds.push({
        gfx: bird,
        x: bx,
        y: by,
        speed: 24 + rng() * 18,
        flapPhase: rng() * Phaser.Math.TAU,
      })
    }
  }

  _ensureLanternTexture(colorHex) {
    const texKey = `lantern_radial_${colorHex}`
    if (this.textures.exists(texKey)) return texKey
    const size = 256
    const canvasTex = this.textures.createCanvas(texKey, size, size)
    if (!canvasTex) return null
    const ctx = canvasTex.getContext()
    const half = size / 2
    const r = (colorHex >> 16) & 255
    const g = (colorHex >> 8) & 255
    const b = colorHex & 255
    const grad = ctx.createRadialGradient(half, half, 4, half, half, half)
    grad.addColorStop(0, `rgba(255, 224, 138, 0.72)`)
    grad.addColorStop(0.32, `rgba(${r}, ${g}, ${b}, 0.36)`)
    grad.addColorStop(0.68, `rgba(${r}, ${g}, ${b}, 0.09)`)
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
    canvasTex.refresh()
    return texKey
  }

  _buildMoodAndLanterns() {
    const chapter = getChapter(this.chapterId)
    const lanternHex = hexToInt(chapter.nightPalette.lanternColor, 0xffb74d)
    const texKey = this._ensureLanternTexture(lanternHex)

    // Soft radial candlelight pools resting on the cobblestones beneath buildings & gates
    const spots = [
      { x: GATES.N.x, y: GATES.N.y + 4, r: 108, power: 0.62, gateKey: 'N' },
      { x: GATES.E.x, y: GATES.E.y + 4, r: 108, power: 0.62, gateKey: 'E' },
      { x: GATES.S.x, y: GATES.S.y + 4, r: 108, power: 0.62, gateKey: 'S' },
      { x: GATES.W.x, y: GATES.W.y + 4, r: 108, power: 0.62, gateKey: 'W' },
      { x: BUILDING_DEFS.keep.x, y: BUILDING_DEFS.keep.y + 2, r: 128, power: 0.56 },
      { x: BUILDING_DEFS.portal.x, y: BUILDING_DEFS.portal.y + 2, r: 92, power: 0.42 },
      { x: BUILDING_DEFS.mill.x, y: BUILDING_DEFS.mill.y + 2, r: 80, power: 0.38 },
      { x: BUILDING_DEFS.barracks.x, y: BUILDING_DEFS.barracks.y + 2, r: 80, power: 0.38 },
      { x: BUILDING_DEFS.forge.x, y: BUILDING_DEFS.forge.y + 2, r: 96, power: 0.54 },
      // Approach lane ground pools so active fighting lanes glow bright at night!
      { x: 255, y: WORLD.CY + 2, r: 112, power: 0.44, gateKey: 'W' },
      { x: 390, y: WORLD.CY + 2, r: 94, power: 0.36, gateKey: 'W' },
      { x: 1225, y: WORLD.CY + 2, r: 112, power: 0.44, gateKey: 'E' },
      { x: 1110, y: WORLD.CY + 2, r: 94, power: 0.36, gateKey: 'E' },
      { x: WORLD.CX, y: 186, r: 98, power: 0.42, gateKey: 'N' },
      { x: WORLD.CX, y: 718, r: 98, power: 0.42, gateKey: 'S' },
    ]
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i]
      if (!texKey) continue
      const img = this.add
        .image(s.x, s.y, texKey)
        .setDepth(DEPTH.GROUND_LANTERNS)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDisplaySize(s.r * 2, s.r * 1.55)
        .setAlpha(0)
      this.lanternPools.push({ gfx: img, phase: i * 0.9, power: s.power, gateKey: s.gateKey || null })
    }

    // Small glowing brazier flame halos flanking the 4 gates + outer road lantern posts
    const brazierSpots = [
      [GATES.N.x - 52, GATES.N.y - 42, 'N'], [GATES.N.x + 52, GATES.N.y - 42, 'N'],
      [GATES.S.x - 52, GATES.S.y + 10, 'S'], [GATES.S.x + 52, GATES.S.y + 10, 'S'],
      [GATES.W.x - 36, GATES.W.y - 70, 'W'], [GATES.W.x - 36, GATES.W.y + 38, 'W'],
      [GATES.E.x + 36, GATES.E.y - 70, 'E'], [GATES.E.x + 36, GATES.E.y + 38, 'E'],
      [255, WORLD.CY - 78, 'W'], [255, WORLD.CY + 44, 'W'],
      [1225, WORLD.CY - 78, 'E'], [1225, WORLD.CY + 44, 'E'],
      [WORLD.CX - 62, 170, 'N'], [WORLD.CX + 62, 170, 'N'],
      [WORLD.CX - 62, 702, 'S'], [WORLD.CX + 62, 702, 'S'],
    ]
    if (texKey) {
      for (let i = 0; i < brazierSpots.length; i++) {
        const [bx, by, gateKey] = brazierSpots[i]
        const halo = this.add
          .image(bx, by, texKey)
          .setDepth(DEPTH.LANTERNS)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDisplaySize(44, 44)
          .setAlpha(0)
        this.lanternPools.push({ gfx: halo, phase: i * 1.4 + 0.5, power: 0.7, gateKey })
      }
    }
  }

  _initWeatherPools() {
    const rng = mulberry32(4242)
    this.puddleGraphics = this.add.graphics().setDepth(DEPTH.ROADS + 1)
    this.puddleGraphics.setVisible(false)
    // Glossy road puddles strictly visible during Rain nights
    const puddles = [
      [190, WORLD.CY - 12, 34, 13], [278, WORLD.CY + 18, 40, 14], [462, WORLD.CY + 24, 28, 10],
      [980, WORLD.CY - 18, 32, 12], [1195, WORLD.CY + 14, 38, 14], [1295, WORLD.CY - 12, 30, 11],
      [WORLD.CX - 16, 172, 26, 14], [WORLD.CX + 18, 224, 22, 12],
      [WORLD.CX - 14, 708, 28, 13], [WORLD.CX + 16, 756, 24, 11],
    ]
    for (const [px, py, rw, rh] of puddles) {
      this.puddleGraphics.fillStyle(0x5288a8, 0.34)
      this.puddleGraphics.fillEllipse(px, py, rw, rh)
      this.puddleGraphics.fillStyle(0xbfe8ff, 0.35)
      this.puddleGraphics.fillEllipse(px - rw * 0.14, py - rh * 0.18, rw * 0.48, rh * 0.34)
    }

    this.weatherTintRect = this.add
      .rectangle(WORLD.CX, WORLD.CY, OVERSCAN.maxX - OVERSCAN.minX, OVERSCAN.maxY - OVERSCAN.minY, 0x000000, 0)
      .setDepth(DEPTH.DUSK + 1)

    this.weatherGraphics = this.add.graphics().setDepth(DEPTH.DUSK + 2)

    this.weatherRain = Array.from({ length: 72 }, () => ({
      x: rng() * WORLD.W,
      y: rng() * WORLD.H,
      len: 16 + rng() * 14,
      spd: 520 + rng() * 160,
    }))

    this.weatherEmbers = Array.from({ length: 32 }, () => ({
      x: rng() * WORLD.W,
      y: rng() * WORLD.H,
      vx: -38 - rng() * 34,
      vy: -26 - rng() * 24,
      r: 2 + rng() * 2.2,
      phase: rng() * Phaser.Math.TAU,
    }))

    // Fog banks strictly parked in outer meadow margins so center lanes, gates & units stay razor sharp
    const fogSpots = [
      [170, 235, 190, 62], [310, 175, 160, 56], [175, 685, 200, 64], [320, 745, 150, 52],
      [1270, 225, 200, 62], [1160, 165, 150, 52], [1265, 695, 195, 64], [1170, 755, 155, 52],
      [525, 150, 145, 50], [925, 145, 145, 50], [520, 765, 150, 52], [930, 770, 150, 52],
      [85, 310, 130, 48], [1355, 610, 130, 48],
    ]
    this.weatherFog = fogSpots.map(([x, y, w, h], idx) => ({
      baseX: x, y, w, h, phase: idx * 0.85,
    }))
  }

  _updateWeather(rawDt) {
    if (!this.weatherGraphics || !this.weatherTintRect) return
    const weatherId = this.phase === 'night' && this.run?.weather?.id ? this.run.weather.id : 'clear'
    const reduced = Boolean(this.save?.settings?.reduceFlash || this.save?.settings?.reduceShake)
    this.weatherGraphics.clear()

    if (this.puddleGraphics) {
      this.puddleGraphics.setVisible(weatherId === 'rain')
    }

    if (weatherId === 'clear') {
      this.weatherTintRect.setAlpha(0)
      return
    }

    if (weatherId === 'rain') {
      this.weatherTintRect.setFillStyle(0x2a5473, reduced ? 0.04 : 0.07)
      const count = reduced ? 24 : this.weatherRain.length
      this.weatherGraphics.lineStyle(1.8, 0xd8f1ff, reduced ? 0.28 : 0.44)
      for (let i = 0; i < count; i++) {
        const d = this.weatherRain[i]
        d.x -= d.spd * 0.28 * rawDt
        d.y += d.spd * rawDt
        if (d.y > WORLD.H + 40) {
          d.y = -40
          d.x = ((d.x + WORLD.W + 260) % (WORLD.W + 260)) - 60
        }
        if (d.x < -80) d.x += WORLD.W + 200
        this.weatherGraphics.lineBetween(d.x, d.y, d.x - d.len * 0.28, d.y + d.len)
      }
      return
    }

    if (weatherId === 'fog') {
      this.weatherTintRect.setFillStyle(0xcfdcd6, 0.05)
      const alpha = reduced ? 0.1 : 0.16
      for (const f of this.weatherFog) {
        const drift = Math.sin(this.clock * 0.55 + f.phase) * 18
        this.weatherGraphics.fillStyle(0xe8f0ec, alpha * 0.65)
        this.weatherGraphics.fillEllipse(f.baseX + drift, f.y, f.w * 1.18, f.h * 1.18)
        this.weatherGraphics.fillStyle(0xf0f6f3, alpha * 0.85)
        this.weatherGraphics.fillEllipse(f.baseX + drift - f.w * 0.18, f.y - f.h * 0.1, f.w * 0.72, f.h * 0.78)
        this.weatherGraphics.fillStyle(0xf7fbf9, alpha * 0.7)
        this.weatherGraphics.fillEllipse(f.baseX + drift + f.w * 0.22, f.y + f.h * 0.08, f.w * 0.58, f.h * 0.62)
      }
      return
    }

    if (weatherId === 'ember') {
      this.weatherTintRect.setFillStyle(0xd96e27, reduced ? 0.035 : 0.065)
      const count = reduced ? 14 : this.weatherEmbers.length
      for (let i = 0; i < count; i++) {
        const e = this.weatherEmbers[i]
        e.x += e.vx * rawDt
        e.y += e.vy * rawDt + Math.sin(this.clock * 2.8 + e.phase) * 14 * rawDt
        if (e.x < -40) e.x = WORLD.W + 40
        if (e.y < -40) e.y = WORLD.H + 40
        const pulse = 0.58 + 0.38 * Math.sin(this.clock * 6 + e.phase)
        this.weatherGraphics.fillStyle(0xff8c2b, pulse * (reduced ? 0.6 : 0.85))
        this.weatherGraphics.fillCircle(e.x, e.y, e.r * 1.3)
        this.weatherGraphics.fillStyle(0xffe999, pulse)
        this.weatherGraphics.fillCircle(e.x, e.y, e.r * 0.65)
      }
    }
  }

  _createBuildingFallback(id) {
    const g = this.add.graphics()
    g.lineStyle(3, 0x2b1e16, 1)

    if (id === 'keep') {
      g.fillStyle(0xc8bea6, 1)
      g.fillRoundedRect(-30, -58, 60, 58, 4)
      g.strokeRoundedRect(-30, -58, 60, 58, 4)
      g.fillStyle(0x8e836e, 1)
      g.fillRect(-10, -24, 20, 24)
      g.fillStyle(0xb94f3c, 1)
      g.fillTriangle(-36, -54, 36, -54, 0, -86)
      g.strokeTriangle(-36, -54, 36, -54, 0, -86)
      g.fillStyle(0xf2be22, 1)
      g.fillRect(-2, -96, 4, 14)
      g.fillTriangle(2, -96, 18, -90, 2, -84)
    } else if (id === 'portal') {
      g.fillStyle(0xbcb5a2, 1)
      g.fillRoundedRect(-28, -62, 56, 62, 24)
      g.strokeRoundedRect(-28, -62, 56, 62, 24)
      g.fillStyle(0x74bce8, 0.95)
      g.fillRoundedRect(-17, -48, 34, 48, 16)
      g.fillStyle(0xc9ecff, 0.85)
      g.fillEllipse(0, -26, 20, 28)
    } else if (id === 'mill') {
      g.fillStyle(0xded2b5, 1)
      g.fillRect(-22, -52, 44, 52)
      g.strokeRect(-22, -52, 44, 52)
      g.fillStyle(0x8b5831, 1)
      g.fillTriangle(-28, -52, 28, -52, 0, -76)
      g.strokeTriangle(-28, -52, 28, -52, 0, -76)
      g.fillStyle(0xf4ead0, 1)
      g.fillRect(-34, -46, 68, 8)
      g.fillRect(-4, -74, 8, 66)
      g.strokeRect(-34, -46, 68, 8)
    } else if (id === 'barracks') {
      g.fillStyle(0x9a6d3c, 1)
      g.fillRoundedRect(-30, -44, 60, 44, 4)
      g.strokeRoundedRect(-30, -44, 60, 44, 4)
      g.fillStyle(0x4b77ab, 1)
      g.fillTriangle(-36, -42, 36, -42, 0, -68)
      g.strokeTriangle(-36, -42, 36, -42, 0, -68)
      g.fillStyle(0xf2be22, 1)
      g.fillCircle(0, -34, 9)
      g.strokeCircle(0, -34, 9)
    } else {
      // forge
      g.fillStyle(0x7c746c, 1)
      g.fillRoundedRect(-30, -46, 60, 46, 4)
      g.strokeRoundedRect(-30, -46, 60, 46, 4)
      g.fillStyle(0x52341b, 1)
      g.fillRect(10, -70, 14, 28)
      g.strokeRect(10, -70, 14, 28)
      g.fillStyle(0xe87b35, 1)
      g.fillRoundedRect(-16, -24, 32, 24, 12)
      g.fillStyle(0xf5cb6c, 1)
      g.fillCircle(0, -10, 8)
    }
    return g
  }

  // Town growth made visible: each stage adds houses, plots and fences
  // outside the courtyard walls. Rebuilt when the save's stage changes.
  _buildStageDecor() {
    const stage = Math.max(1, this.save?.townStage || 1)
    if (this.stageDecor && this.stageDecorStage === stage) return
    if (this.stageDecor) this.stageDecor.destroy()
    this.stageDecorStage = stage
    const c = this.add.container(0, 0).setDepth(DEPTH.COURTYARD + 1)
    this.stageDecor = c
    this.stageNightGlows = []
    if (stage < 2) return

    const g = this.add.graphics()
    c.add(g)
    const winGlowTex = this._ensureLanternTexture(0xffbe4d)

    const house = (x, y, roof) => {
      // Directional bottom-right cast shadow (top-left sun) + contact shadow
      g.fillStyle(0x18100a, 0.24)
      g.fillEllipse(x + 12, y + 24, 78, 22)
      g.fillStyle(0x18100a, 0.34)
      g.fillEllipse(x, y + 22, 68, 16)
      // Beveled stone foundation plinth
      g.fillStyle(0x1b0f08, 1)
      g.fillRoundedRect(x - 33, y + 14, 66, 12, 4)
      g.fillStyle(0x6f6556, 1)
      g.fillRoundedRect(x - 30, y + 18, 60, 6, 2)
      g.fillStyle(0xa89f8d, 1)
      g.fillRoundedRect(x - 30, y + 15, 60, 5, 2)
      // Main plaster front face + shaded isometric right cheek
      g.fillStyle(0x1b0f08, 1)
      g.fillRoundedRect(x - 31, y - 18, 62, 37, 4)
      g.fillStyle(0xf6ead0, 1)
      g.fillRoundedRect(x - 28, y - 15, 42, 31, 2)
      g.fillStyle(0xd4be92, 1)
      g.fillRect(x + 14, y - 15, 14, 31)
      // Saturated pitched roof with shadowed eave + bright top-left face
      g.fillStyle(roof, 1)
      g.fillTriangle(x - 38, y - 14, x + 38, y - 14, x, y - 48)
      g.fillStyle(0x000000, 0.18)
      g.fillTriangle(x + 2, y - 14, x + 38, y - 14, x, y - 48)
      g.lineStyle(3, 0x1b0f08, 1)
      g.strokeTriangle(x - 38, y - 14, x + 38, y - 14, x, y - 48)
      // Door & framed warm windows
      g.fillStyle(0x7c4a24, 1)
      g.fillRoundedRect(x - 11, y + 0, 14, 18, 3)
      g.lineStyle(1.5, 0x1b0f08, 1)
      g.strokeRoundedRect(x - 11, y + 0, 14, 18, 3)
      g.fillStyle(0xf7c948, 1)
      g.fillRect(x - 23, y - 8, 9, 9)
      g.strokeRect(x - 23, y - 8, 9, 9)
      g.fillRect(x + 17, y - 8, 8, 9)
      g.strokeRect(x + 17, y - 8, 8, 9)
      if (winGlowTex) {
        const g1 = this.add.image(x - 18.5, y - 3.5, winGlowTex).setDisplaySize(26, 26).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0)
        const g2 = this.add.image(x + 21, y - 3.5, winGlowTex).setDisplaySize(24, 24).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0)
        c.add([g1, g2])
        this.stageNightGlows.push({ img: g1, power: 0.72, phase: x * 0.02 }, { img: g2, power: 0.65, phase: x * 0.02 + 1.4 })
      }
    }
    const plot = (x, y, w, h) => {
      g.fillStyle(0x8a6238, 1)
      g.fillRoundedRect(x - w / 2, y - h / 2, w, h, 6)
      g.lineStyle(2, 0x5d3f22, 1)
      g.strokeRoundedRect(x - w / 2, y - h / 2, w, h, 6)
      g.fillStyle(0x6fae4a, 1)
      for (let ry = y - h / 2 + 9; ry < y + h / 2 - 4; ry += 13) {
        for (let rx = x - w / 2 + 9; rx < x + w / 2 - 4; rx += 15) {
          g.fillCircle(rx, ry, 4)
        }
      }
    }
    const fenceRing = (halfW, halfH) => {
      g.lineStyle(3, 0x8a6238, 0.9)
      g.strokeRect(WORLD.CX - halfW, WORLD.CY - halfH, halfW * 2, halfH * 2)
      g.fillStyle(0x6b4426, 1)
      for (let x = WORLD.CX - halfW; x <= WORLD.CX + halfW; x += 36) {
        if (Math.abs(x - WORLD.CX) < 60) continue // road gap
        g.fillRect(x - 2, WORLD.CY - halfH - 6, 4, 12)
        g.fillRect(x - 2, WORLD.CY + halfH - 6, 4, 12)
      }
      for (let y = WORLD.CY - halfH; y <= WORLD.CY + halfH; y += 36) {
        if (Math.abs(y - WORLD.CY) < 60) continue
        g.fillRect(WORLD.CX - halfW - 2, y - 6, 4, 12)
        g.fillRect(WORLD.CX + halfW - 2, y - 6, 4, 12)
      }
    }

    if (stage >= 2) {
      house(1265, 295, 0xb84a32)
      house(1265, 645, 0x8a5a2b)
      plot(240, 640, 130, 74)
    }
    if (stage >= 3) {
      house(265, 185, 0x7a4a8a)
      house(1185, 130, 0xb84a32)
      plot(1185, 800, 140, 78)
      fenceRing(315, 238)
    }
    if (stage >= 4) {
      house(255, 800, 0x3f6e8a)
      house(1285, 815, 0x8a5a2b)
      plot(250, 300, 120, 70)
      fenceRing(385, 292)
    }
  }

  _makeBuildingDepthBase(width, depth, { isTower = false } = {}) {
    const g = this.add.graphics()
    const shadowInt = hexToInt(BUILDING_VISUALS.shadowColor, 0x21140a)
    const ox = BUILDING_VISUALS.shadowOffsetX || 20
    const oy = BUILDING_VISUALS.shadowOffsetY || 14
    const shadowAlpha = BUILDING_VISUALS.shadowAlpha ?? 0.42
    const penumbraAlpha = BUILDING_VISUALS.penumbraAlpha ?? 0.22
    const aoAlpha = BUILDING_VISUALS.aoAlpha ?? 0.54

    // 1. Directional bottom-right cast shadow extending clearly beyond the plinth on the town floor
    const pw = width * 0.9
    const ph = depth * 0.56
    const lipH = isTower ? 9 : 7
    const castW = pw * 1.12
    const castH = (isTower ? 46 : 40)

    // Soft outer penumbra
    g.fillStyle(shadowInt, penumbraAlpha)
    g.fillEllipse(ox + 8, oy + 4, castW + 18, castH + 14)
    // Main cast body shadow slanted toward bottom-right
    g.fillStyle(shadowInt, shadowAlpha)
    g.fillEllipse(ox + 2, oy + 2, castW, castH)
    // Tight dark contact AO rim directly along the plinth base
    g.fillStyle(shadowInt, aoAlpha)
    g.fillRoundedRect(-pw / 2 - 4, ph / 2 - 2, pw + 14, lipH + 10, 8)

    // 2. Isometric-leaning 3D stone foundation plinth (visible top rim + shaded front drop face)
    const trim = hexToInt(BUILDING_VISUALS.plinthTrim, 0x1b0f08)
    const front = hexToInt(BUILDING_VISUALS.plinthFront, 0x6f6556)
    const top = hexToInt(BUILDING_VISUALS.plinthTop, 0xa89f8d)

    g.fillStyle(trim, 1)
    g.fillRoundedRect(-pw / 2 - 2, -ph / 2 + 2, pw + 4, ph + lipH + 4, 8)
    g.fillStyle(front, 1)
    g.fillRoundedRect(-pw / 2, -ph / 2 + lipH + 2, pw, ph, 6)
    g.fillStyle(top, 1)
    g.fillRoundedRect(-pw / 2, -ph / 2 + 3, pw, ph, 6)
    // Subtle sunlit top highlight + stone joint ticks
    g.fillStyle(0xffffff, 0.16)
    g.fillRect(-pw / 2 + 6, -ph / 2 + 5, pw - 12, 3)
    g.fillStyle(0x3a3228, 0.35)
    for (let sx = -pw / 2 + 16; sx < pw / 2 - 8; sx += 18) {
      g.fillRect(sx, ph / 2 + 3, 2, lipH)
    }

    return g
  }

  _attachNightGlows(container, key, scaleFactor = 1, basePhase = 0, gateKey = null) {
    const specs = BUILDING_VISUALS.glows[key] || []
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i]
      const texKey = this._ensureLanternTexture(hexToInt(s.color, 0xffbe4d))
      if (!texKey) continue
      const img = this.add
        .image(s.x * scaleFactor, s.y * scaleFactor, texKey)
        .setDisplaySize(s.r * 2 * scaleFactor, s.r * 2 * scaleFactor)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0)
      container.add(img)
      this.buildingGlows.push({ img, power: s.power ?? 0.65, phase: basePhase + i * 1.15, gateKey })
    }
  }

  _buildBuildings() {
    this.buildingGlows = []
    for (const id of BUILDING_IDS) {
      const def = BUILDING_DEFS[id]
      const isKeep = id === 'keep'
      const container = this.add.container(def.x, def.y).setDepth(DEPTH.BUILDINGS + Math.round(def.y * 0.01))

      // Grounded directional shadow + 3D stone foundation plinth
      const base = this._makeBuildingDepthBase(isKeep ? 106 : 92, isKeep ? 32 : 28)
      container.add(base)

      const rawKey = getWorldTextureKey(def.icon)
      const displayKey = getWorldDisplayTextureKey(this, rawKey)
      let sprite
      const targetSize = isKeep ? BUILDING_VISUALS.keepSize : BUILDING_VISUALS.buildingSize
      if (this.textures.exists(displayKey)) {
        sprite = this.add.image(0, 8, displayKey).setOrigin(0.5, 0.92)
        sprite.setScale(targetSize / Math.max(sprite.width, sprite.height, 1))
      } else {
        sprite = this._createBuildingFallback(id)
      }
      container.add(sprite)

      // Night window/hearth/portal glow overlays (fade in smoothly with this.mood)
      this._attachNightGlows(container, id, targetSize / 94, BUILDING_IDS.indexOf(id) * 1.4)

      // Chunky oak-rimmed level badge with drop lip
      const lv = this.save?.buildings?.[id] || 1
      const badgeLip = this.add.rectangle(0, 21, 46, 17, 0x361f0e, 0.92)
      const badgeBg = this.add
        .rectangle(0, 19, 44, 17, 0xfcf6e8, 0.98)
        .setStrokeStyle(2, 0x361f0e, 1)
      const badgeText = this.add
        .text(0, 19, `Lv ${lv}`, {
          fontFamily: FONT_FAMILY,
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#2f1e12',
        })
        .setOrigin(0.5)
      container.add([badgeLip, badgeBg, badgeText])

      // Upgrade affordable dot (pulses gently on roof shoulder during Day)
      const upDot = this.add
        .container(28, isKeep ? -74 : -56)
        .setVisible(false)
      const dotBg = this.add.circle(0, 0, 10, 0x55a630).setStrokeStyle(2.5, 0x24150a, 1)
      const dotTxt = this.add
        .text(0, -1, '▲', {
          fontFamily: FONT_FAMILY,
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#fff9e6',
        })
        .setOrigin(0.5)
      upDot.add([dotBg, dotTxt])
      container.add(upDot)

      // Chunky glossy Keep HP bar (visible during Night when damaged)
      let hpLip = null
      let hpBg = null
      let hpFill = null
      let hpGloss = null
      let hpTicks = null
      let hpTxt = null
      const keepBarW = 94
      if (isKeep) {
        const ky = -114
        hpLip = this.add.rectangle(0, ky + 4, keepBarW + 8, 16, 0x1b0f08, 0.54).setVisible(false)
        hpBg = this.add.rectangle(0, ky, keepBarW + 6, 18, 0x24150a).setStrokeStyle(2.5, 0xf2be22, 0.95).setVisible(false)
        hpFill = this.add.rectangle(-keepBarW / 2, ky, keepBarW, 12, 0x62b84a).setOrigin(0, 0.5).setVisible(false)
        hpGloss = this.add.rectangle(-keepBarW / 2, ky - 3.2, keepBarW, 3.5, 0xffffff, 0.42).setOrigin(0, 0.5).setVisible(false)
        hpTicks = this.add.graphics().setVisible(false)
        hpTicks.lineStyle(1.6, 0x1b0f08, 0.65)
        for (const frac of [0.25, 0.5, 0.75]) {
          const tx = -keepBarW / 2 + keepBarW * frac
          hpTicks.lineBetween(tx, ky - 6, tx, ky - 3.2)
          hpTicks.lineBetween(tx, ky + 3.2, tx, ky + 6)
        }
        hpTxt = this.add
          .text(0, ky, '', {
            fontFamily: FONT_FAMILY,
            fontSize: '12px',
            fontStyle: 'bold',
            color: '#fffdf2',
            stroke: '#1b0f08',
            strokeThickness: 2.5,
          })
          .setOrigin(0.5)
          .setResolution(2)
          .setVisible(false)
        container.add([hpLip, hpBg, hpFill, hpGloss, hpTicks, hpTxt])
      }

      // Clickable hit zone
      const hitW = isKeep ? 112 : 96
      const hitH = isKeep ? 114 : 98
      const hitZone = this.add
        .zone(0, -hitH * 0.36, hitW, hitH)
        .setInteractive({ useHandCursor: true })

      const baseScale = sprite.scaleX || 1
      sprite.setData('baseScale', baseScale)

      const isCanvasEvent = (pointer) => {
        const t = pointer?.event?.target
        return !t || t === this.sys.game.canvas
      }

      hitZone.on('pointerover', (pointer) => {
        if (this.phase === 'night' || !isCanvasEvent(pointer)) return
        const bs = sprite.getData('baseScale') ?? 1
        this.tweens.killTweensOf(sprite)
        this.tweens.add({ targets: sprite, scaleX: bs * 1.07, scaleY: bs * 1.07, duration: 90, ease: 'Sine.easeOut' })
      })
      hitZone.on('pointerout', () => {
        const bs = sprite.getData('baseScale') ?? 1
        this.tweens.killTweensOf(sprite)
        this.tweens.add({ targets: sprite, scaleX: bs, scaleY: bs, duration: 110, ease: 'Sine.easeOut' })
      })
      hitZone.on('pointerup', (pointer) => {
        if (this.phase === 'night' || !isCanvasEvent(pointer)) return
        // Ignore drags (camera pan) — only real taps open the building.
        if (Math.hypot(pointer.x - pointer.downX, pointer.y - pointer.downY) > 10) return
        playSfx('click', this.save?.settings)
        this._bounceObject(sprite)
        eventBus.emit(EVENTS.BUILDING_SELECT, { id, buildingId: id })
      })
      container.add(hitZone)

      this.buildings.set(id, {
        id,
        def,
        container,
        sprite,
        badgeText,
        upDot,
        upBaseY: isKeep ? -74 : -56,
        hpLip,
        hpBg,
        hpFill,
        hpGloss,
        hpTicks,
        hpTxt,
        hpBarW: keepBarW,
        hasTexture: this.textures.exists(displayKey),
        bobPhase: BUILDING_IDS.indexOf(id) * 1.1,
        baseScale: sprite.scaleX,
      })
    }
    this._refreshBuildingBadges()
  }

  _refreshBuildingBadges() {
    const isDay = this.phase === 'day'
    for (const [id, entry] of this.buildings.entries()) {
      const lv = this.save?.buildings?.[id] || 1
      entry.badgeText.setText(`Lv ${lv}`)
      const cost = getBuildingUpgradeCost(this.save, id)
      const canAfford = isDay && cost !== null && (this.save?.gold || 0) >= cost
      entry.upDot.setVisible(canAfford)
    }
  }

  _createGateFallback() {
    const g = this.add.graphics()
    g.lineStyle(3, 0x2b1e16, 1)
    // Side stone towers
    g.fillStyle(0xc5baa4, 1)
    g.fillRoundedRect(-44, -52, 24, 56, 3)
    g.strokeRoundedRect(-44, -52, 24, 56, 3)
    g.fillRoundedRect(20, -52, 24, 56, 3)
    g.strokeRoundedRect(20, -52, 24, 56, 3)
    // Arch bridge
    g.fillStyle(0xd8cfbb, 1)
    g.fillRect(-26, -46, 52, 20)
    g.strokeRect(-26, -46, 52, 20)
    // Battlements
    g.fillStyle(0xeae3d1, 1)
    for (const mx of [-42, -28, -12, 4, 22, 34]) {
      g.fillRect(mx, -58, 9, 8)
    }
    // Warm wooden gate door
    g.fillStyle(0x8c5c32, 1)
    g.fillRoundedRect(-18, -28, 36, 32, 8)
    g.strokeRoundedRect(-18, -28, 36, 32, 8)
    // Iron hinges
    g.fillStyle(0x4a433d, 1)
    g.fillRect(-16, -20, 32, 3)
    g.fillRect(-16, -8, 32, 3)
    return g
  }

  _buildGatehouses() {
    const rawKey = getWorldTextureKey('gatehouse')
    const displayKey = getWorldDisplayTextureKey(this, rawKey)
    const gateSize = BUILDING_VISUALS.gateSize || 110
    for (const key of GATE_KEYS) {
      const cfg = GATES[key]
      const container = this.add.container(cfg.x, cfg.y).setDepth(DEPTH.GATES + Math.round(cfg.y * 0.005))

      // Heavy defensive bastion plinth + directional cast shadow
      const base = this._makeBuildingDepthBase(110, 32, { isTower: true })
      container.add(base)

      // Buttercup gold selection ring (snug to bastion plinth)
      const selRing = this.add.graphics()
      selRing.lineStyle(3.5, 0xf2be22, 0.94)
      selRing.strokeEllipse(0, 5, 114, 42)
      selRing.lineStyle(2, 0x361f0e, 0.9)
      selRing.strokeEllipse(0, 5, 120, 46)
      selRing.setVisible(key === this.selectedGate)
      container.add(selRing)

      let sprite
      if (this.textures.exists(displayKey)) {
        sprite = this.add.image(0, 12, displayKey).setOrigin(0.5, 0.9)
        sprite.setScale(gateSize / Math.max(sprite.width, sprite.height, 1))
      } else {
        sprite = this._createGateFallback()
      }
      container.add(sprite)

      // Glowing arrow-slits & side gate lanterns at Night (tagged with gateKey so locked gates stay dark)
      this._attachNightGlows(container, 'gate', gateSize / 88, GATE_KEYS.indexOf(key) * 1.7, key)

      // Wooden barricade / scaffold X-boards shown while gate is locked (makes inactive gates unmistakable)
      const lockGfx = this.add.graphics()
      lockGfx.lineStyle(2.2, 0x2b1e16, 0.92)
      lockGfx.fillStyle(0x8c6239, 0.95)
      // Horizontal plank across doorway
      lockGfx.fillRoundedRect(-30, -24, 60, 10, 2)
      lockGfx.strokeRoundedRect(-30, -24, 60, 10, 2)
      // Diagonal brace beams (X-frame)
      lockGfx.lineStyle(7, 0x2b1e16, 0.9)
      lockGfx.beginPath()
      lockGfx.moveTo(-24, -40); lockGfx.lineTo(24, -2)
      lockGfx.moveTo(24, -40); lockGfx.lineTo(-24, -2)
      lockGfx.strokePath()
      lockGfx.lineStyle(4.2, 0xb07c48, 0.95)
      lockGfx.beginPath()
      lockGfx.moveTo(-24, -40); lockGfx.lineTo(24, -2)
      lockGfx.moveTo(24, -40); lockGfx.lineTo(-24, -2)
      lockGfx.strokePath()
      // Nail heads
      lockGfx.fillStyle(0x361f0e, 1)
      for (const [nx, ny] of [[-22, -38], [22, -38], [-22, -4], [22, -4], [0, -21]]) {
        lockGfx.fillCircle(nx, ny, 2)
      }
      lockGfx.setVisible(false)
      container.add(lockGfx)

      // Damage cracks overlay on wooden door as HP drops
      const crackGfx = this.add.graphics()
      container.add(crackGfx)

      // Chunky glossy defensive-tower HP bar cleanly above battlements
      const hpBarW = 88
      const hpY = -94
      const hpLip = this.add.rectangle(0, hpY + 4, hpBarW + 8, 15, 0x1b0f08, 0.52).setVisible(false)
      const hpBg = this.add.rectangle(0, hpY, hpBarW + 6, 17, 0x24150a).setStrokeStyle(2.5, 0x1b0f08, 1).setVisible(false)
      const hpFill = this.add.rectangle(-hpBarW / 2, hpY, hpBarW, 11, 0x62b84a).setOrigin(0, 0.5).setVisible(false)
      const hpGloss = this.add.rectangle(-hpBarW / 2, hpY - 3, hpBarW, 3.2, 0xffffff, 0.42).setOrigin(0, 0.5).setVisible(false)
      const hpTicks = this.add.graphics().setVisible(false)
      hpTicks.lineStyle(1.5, 0x1b0f08, 0.6)
      for (const frac of [0.25, 0.5, 0.75]) {
        const tx = -hpBarW / 2 + hpBarW * frac
        hpTicks.lineBetween(tx, hpY - 5.5, tx, hpY - 2.8)
        hpTicks.lineBetween(tx, hpY + 2.8, tx, hpY + 5.5)
      }
      const hpTxt = this.add
        .text(0, hpY, '', {
          fontFamily: FONT_FAMILY,
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#fffdf2',
          stroke: '#1b0f08',
          strokeThickness: 2.5,
        })
        .setOrigin(0.5)
        .setResolution(2)
        .setVisible(false)
      container.add([hpLip, hpBg, hpFill, hpGloss, hpTicks, hpTxt])

      // Threat / Gate label badge anchored uniformly ON the gatehouse front threshold (no detached signposts)
      const badgeOffsetX = 0
      const badgeOffsetY = 10
      const badgeBg = this.add
        .rectangle(badgeOffsetX, badgeOffsetY, 50, 20, 0xfcf6e8, 0.98)
        .setStrokeStyle(2.5, 0x361f0e, 1)
      const badgeTxt = this.add
        .text(badgeOffsetX, badgeOffsetY, key, {
          fontFamily: FONT_FAMILY,
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#2f1e12',
        })
        .setOrigin(0.5)
      container.add([badgeBg, badgeTxt])

      // Generous forgiving touch hit zone
      const hitZone = this.add
        .zone(0, -24, 124, 114)
        .setInteractive({ useHandCursor: true })
      hitZone.on('pointerup', (pointer) => {
        const t = pointer?.event?.target
        if (t && t !== this.sys.game.canvas) return
        if (Math.hypot(pointer.x - pointer.downX, pointer.y - pointer.downY) > 10) return
        this._selectGate(key, true)
      })
      container.add(hitZone)

      this.gates.set(key, {
        key,
        cfg,
        container,
        base,
        sprite,
        selRing,
        lockGfx,
        crackGfx,
        hpLip,
        hpBg,
        hpFill,
        hpGloss,
        hpTicks,
        hpTxt,
        hpBarW,
        badgeBg,
        badgeTxt,
        baseScale: sprite.scaleX || 1,
        flashWasOn: false,
      })
    }
    this._refreshGateVisuals()
  }

  _selectGate(gateKey, playClick = false) {
    if (!GATES[gateKey]) return
    if (this.selectedGate !== gateKey) {
      this.selectedGate = gateKey
      eventBus.emit(EVENTS.GATE_SELECT, { gateKey })
    }
    if (playClick && this.phase === 'night') this._panTowardGate(gateKey)
    if (playClick) {
      playSfx('click', this.save?.settings)
      const entry = this.gates.get(gateKey)
      if (entry) this._bounceObject(entry.sprite)
    }
    this._refreshGateVisuals()
  }

  _refreshGateVisuals() {
    const forecast =
      this.phase === 'day'
        ? getGateForecast(this.save?.night || 1, this.chapterId, this.save?.townStage || 1)
        : null

    const unlockedSet = new Set(getUnlockedGates(this.save?.townStage || 1))
    this.unlockedGatesSet = unlockedSet
    const lockScale = BUILDING_VISUALS.lockedGateScale ?? 0.78
    const lockAlpha = BUILDING_VISUALS.lockedGateAlpha ?? 0.4
    const lockTint = hexToInt(BUILDING_VISUALS.lockedGateTint, 0x8d9996)

    for (const key of GATE_KEYS) {
      const entry = this.gates.get(key)
      if (!entry) continue

      const isSelected = key === this.selectedGate
      entry.selRing.setVisible(this.phase === 'night' && isSelected)

      // Locked gate (town stage too low): smaller, dimmed, cool-tinted, boarded up, unlit at Night.
      const baseBadgeY = 10
      if (!unlockedSet.has(key)) {
        entry.sprite.setAlpha(lockAlpha)
        entry.sprite.setScale(entry.baseScale * lockScale)
        entry.sprite.setTint?.(lockTint)
        entry.sprite.setTintMode?.(Phaser.TintModes.MULTIPLY)
        entry.base?.setAlpha(lockAlpha)
        entry.base?.setScale(0.84)
        entry.lockGfx?.setVisible(true)
        entry.lockGfx?.setAlpha(0.82)
        entry.hpLip?.setVisible(false)
        entry.hpBg.setVisible(false)
        entry.hpFill.setVisible(false)
        entry.hpGloss?.setVisible(false)
        entry.hpTicks?.setVisible(false)
        entry.hpTxt?.setVisible(false)
        entry.badgeTxt.setText(`${key} 🔒`).setColor('#6e5d4a').setFontSize(10)
        entry.badgeBg.setFillStyle(0xd8ccb5, 0.82)
        entry.badgeBg.setSize(44, 20)
        entry.badgeBg.updateDisplayOrigin?.()
        const lockBadgeY = -4
        entry.badgeBg.y = lockBadgeY
        entry.badgeTxt.y = lockBadgeY
        continue
      }
      entry.badgeBg.y = baseBadgeY
      entry.badgeTxt.y = baseBadgeY
      entry.sprite.setAlpha(1)
      entry.sprite.setScale(entry.baseScale)
      if (!entry.flashWasOn) {
        entry.sprite.clearTint?.()
        entry.sprite.setTintMode?.(Phaser.TintModes.MULTIPLY)
      }
      entry.base?.setAlpha(1)
      entry.base?.setScale(1)
      entry.lockGfx?.setVisible(false)
      entry.badgeTxt.setFontSize(12)

      if (this.phase === 'night' && this.run) {
        const g = this.run.gates[key]
        const ratio = clamp(g.hp / Math.max(1, g.maxHp), 0, 1)
        const showHp = g.active || ratio < 1
        const bw = entry.hpBarW || 84
        entry.hpLip?.setVisible(showHp)
        entry.hpBg.setVisible(showHp)
        entry.hpFill.setVisible(showHp)
        entry.hpGloss?.setVisible(showHp)
        entry.hpTicks?.setVisible(showHp)
        entry.hpTxt?.setVisible(showHp)
        entry.hpFill.width = Math.max(0, bw * ratio)
        if (entry.hpGloss) entry.hpGloss.width = Math.max(0, bw * ratio)
        entry.hpFill.fillColor = ratio > 0.5 ? 0x62b84a : ratio > 0.25 ? 0xf2be22 : 0xd94a3c
        if (entry.hpTxt && showHp) entry.hpTxt.setText(String(Math.max(0, Math.round(g.hp))))

        // Door damage cracks
        entry.crackGfx.clear()
        if (g.breached) {
          entry.crackGfx.fillStyle(0x2b1e16, 0.85)
          entry.crackGfx.fillRoundedRect(-16, -24, 32, 28, 6)
          entry.crackGfx.fillStyle(0x6b4426, 1)
          entry.crackGfx.fillRect(-15, 2, 12, 5)
          entry.crackGfx.fillRect(4, 3, 11, 5)
        } else if (ratio < 0.72) {
          entry.crackGfx.lineStyle(2, 0x2b1e16, 0.9)
          entry.crackGfx.beginPath()
          entry.crackGfx.moveTo(-6, -22)
          entry.crackGfx.lineTo(0, -14)
          entry.crackGfx.lineTo(-4, -4)
          if (ratio < 0.42) {
            entry.crackGfx.moveTo(8, -20)
            entry.crackGfx.lineTo(2, -10)
            entry.crackGfx.lineTo(10, -2)
          }
          entry.crackGfx.strokePath()
        }

        // Hit flash on gatehouse (warm ADD tint preserves mortar/door/flag detail — never a white box)
        const reduceFlash = Boolean(this.save?.settings?.reduceFlash)
        const reduceShake = Boolean(this.save?.settings?.reduceShake)
        if (g.hitFlash > 0 && !reduceFlash) {
          entry.sprite.setTint?.(0x66482c)
          entry.sprite.setTintMode?.(Phaser.TintModes.ADD)
          if (!reduceShake) {
            entry.sprite.x = Math.sin(this.clock * 78) * 2.5
          }
          entry.flashWasOn = true
        } else if (entry.flashWasOn) {
          entry.sprite.clearTint?.()
          entry.sprite.setTintMode?.(Phaser.TintModes.MULTIPLY)
          entry.sprite.x = 0
          entry.flashWasOn = false
        }

        // Crisp threat badge
        if (g.bossPresent) {
          entry.badgeTxt.setText(`${key} · BOSS`).setColor('#fff7e8')
          entry.badgeBg.setFillStyle(0xc93a2e, 0.98)
          entry.badgeBg.setSize(60, 20)
        } else if (g.enemyCount > 0) {
          entry.badgeTxt.setText(`${key} · ${g.enemyCount}`).setColor('#2f1e12')
          entry.badgeBg.setFillStyle(0xf5b841, 0.98)
          entry.badgeBg.setSize(48, 20)
        } else if (g.breached) {
          entry.badgeTxt.setText(`${key} · !`).setColor('#fff7e8')
          entry.badgeBg.setFillStyle(0x9e3226, 0.95)
          entry.badgeBg.setSize(44, 20)
        } else if (g.active) {
          entry.badgeTxt.setText(key).setColor('#2f1e12')
          entry.badgeBg.setFillStyle(isSelected ? 0xf2be22 : 0xf8efd8, 0.96)
          entry.badgeBg.setSize(32, 20)
        } else {
          entry.badgeTxt.setText(key).setColor('#6e5038')
          entry.badgeBg.setFillStyle(0xe5d2a7, 0.72)
          entry.badgeBg.setSize(32, 20)
        }
        entry.badgeBg.updateDisplayOrigin?.()
      } else {
        entry.hpLip?.setVisible(false)
        entry.hpBg.setVisible(false)
        entry.hpFill.setVisible(false)
        entry.hpGloss?.setVisible(false)
        entry.hpTicks?.setVisible(false)
        entry.hpTxt?.setVisible(false)
        entry.crackGfx.clear()
        if (entry.flashWasOn) {
          entry.sprite.clearTint?.()
          entry.sprite.setTintMode?.(Phaser.TintModes.MULTIPLY)
          entry.sprite.x = 0
          entry.flashWasOn = false
        }
        const totalIncoming = (forecast?.byGate?.[key] || []).reduce((acc, item) => acc + item.count, 0)
        if (totalIncoming > 0) {
          entry.badgeTxt.setText(`${key} · ${totalIncoming}`).setColor('#2f1e12')
          entry.badgeBg.setFillStyle(isSelected ? 0xf2be22 : 0xf8efd8, 0.96)
          entry.badgeBg.setSize(48, 20)
        } else {
          entry.badgeTxt.setText(key).setColor('#6e5038')
          entry.badgeBg.setFillStyle(isSelected ? 0xf2be22 : 0xe5d2a7, 0.85)
          entry.badgeBg.setSize(30, 20)
        }
        entry.badgeBg.updateDisplayOrigin?.()
      }
    }
  }

  _bounceObject(target) {
    if (!target || !target.active) return
    const base = target.getData('baseScale') ?? target.scaleX ?? 1
    target.setData('baseScale', base)
    this.tweens.killTweensOf(target)
    target.setScale(base * 1.18, base * 0.84)
    this.tweens.add({
      targets: target,
      scaleX: base,
      scaleY: base,
      duration: 210,
      ease: 'Back.easeOut',
    })
  }

  _getUnitScale(kind, id, tall = false, isBoss = false) {
    if (kind === 'hero') {
      return tall ? UNIT_VISUALS.heroTallScale : UNIT_VISUALS.heroScale
    }
    if (isBoss) return UNIT_VISUALS.bossScale
    if (id === 'slime_green') return UNIT_VISUALS.enemySlimeScale
    return tall ? UNIT_VISUALS.enemyTallScale : UNIT_VISUALS.enemyScale
  }

  _makeUnitBaseFoot(kind, id, { tall = false, isBoss = false, isDay = false } = {}) {
    const g = this.add.graphics()
    const accentHex =
      kind === 'hero'
        ? UNIT_VISUALS.heroAccent[id] || UNIT_VISUALS.heroRingColor
        : UNIT_VISUALS.enemyAccent[id] || UNIT_VISUALS.enemyRingColor
    const accentInt = hexToInt(accentHex, 0xf5b832)
    const shadowInt = hexToInt(UNIT_VISUALS.shadowColor, 0x17100a)

    // Snug Clash-style base ring hugging boots (never a giant halo swallowing nearby towers).
    const rx = isBoss ? 32 : tall ? 20 : 16
    const ry = isBoss ? 11 : tall ? 7.5 : 6

    // 1. Soft grounded drop shadow ellipse
    g.fillStyle(shadowInt, isDay ? 0.34 : isBoss ? 0.5 : 0.44)
    g.fillEllipse(0, 3, rx * 2.15, ry * 2.05)
    g.fillStyle(shadowInt, isDay ? 0.14 : 0.2)
    g.fillEllipse(0, 4, rx * 2.4, ry * 2.3)

    // 2. Team-colored base ring (warm gold for heroes, red-purple for enemies, double royal ring for bosses)
    const ringAlpha = isDay ? 0.78 : 0.96
    const outerColor =
      kind === 'hero'
        ? hexToInt(UNIT_VISUALS.heroRingColor, 0xf5b832)
        : isBoss
          ? hexToInt(UNIT_VISUALS.bossRingOuter, 0xff3b5c)
          : hexToInt(UNIT_VISUALS.enemyRingColor, 0xe03a6a)
    const darkRim =
      kind === 'hero'
        ? hexToInt(UNIT_VISUALS.heroRingDark, 0x2b1608)
        : hexToInt(UNIT_VISUALS.enemyRingDark, 0x2a0916)

    // Saturated dominant-color base disc for arm's-length hero/enemy identity
    g.fillStyle(accentInt, isDay ? 0.34 : isBoss ? 0.42 : 0.38)
    g.fillEllipse(0, 1, rx * 1.9, ry * 1.85)

    // Dark outer rim for crisp contrast on grass AND twilight roads
    g.lineStyle(isBoss ? 5 : 3.8, darkRim, ringAlpha * 0.92)
    g.strokeEllipse(0, 1, rx * 1.96, ry * 1.9)

    // Bright team stroke
    g.lineStyle(isBoss ? 3 : 2.1, outerColor, ringAlpha)
    g.strokeEllipse(0, 1, rx * 1.96, ry * 1.9)

    if (isBoss) {
      const innerColor = hexToInt(UNIT_VISUALS.bossRingInner, 0xf7c948)
      g.lineStyle(2, innerColor, 0.95)
      g.strokeEllipse(0, 1, rx * 1.56, ry * 1.5)
    }

    // Crisp dominant-hue front marker embedded directly on the ring arc (never floating detached)
    g.fillStyle(accentInt, isDay ? 0.92 : 1)
    g.lineStyle(1.4, darkRim, 0.95)
    g.fillCircle(0, ry * 0.92 + 0.5, isBoss ? 3.8 : 2.6)
    g.strokeCircle(0, ry * 0.92 + 0.5, isBoss ? 3.8 : 2.6)

    return g
  }

  _makeUnitVisual(kind, id, tall = false, isBoss = false) {
    const texKey = getUnitTextureKey(kind, id)
    if (this.textures.exists(texKey)) {
      const displayKey = getUnitDisplayTextureKey(this, texKey)
      const sp = this.add.sprite(0, 0, displayKey, 0)
      sp.setOrigin(0.5, 0.93)
      const scale = this._getUnitScale(kind, id, tall, isBoss)
      sp.setScale(scale)
      sp.setData('isSheet', true)
      sp.setData('texKey', texKey)
      sp.setData('baseScale', scale)
      if (this.anims.exists(`${texKey}:idle`)) {
        sp.play(`${texKey}:idle`)
      }
      return sp
    }

    // Charming cozy fallback chibi pawn while missing art generates
    const def = kind === 'hero' ? HERO_DEFS[id] : ENEMY_DEFS[id]
    const bodyColor =
      kind === 'hero'
        ? hexToInt(UNIT_VISUALS.heroAccent[id] || RARITIES[def?.rarity || 'common']?.color, 0x55a630)
        : hexToInt(UNIT_VISUALS.enemyAccent[id], def?.isSlime ? 0x2cc269 : 0x7db838)
    const r = isBoss ? 28 : tall ? 22 : 18
    const g = this.add.graphics()
    g.fillStyle(0x1b0f08, 1)
    g.fillCircle(0, -r * 0.95, r + 4)
    g.fillStyle(bodyColor, 1)
    g.fillCircle(0, -r * 0.95, r)
    g.fillStyle(kind === 'hero' ? 0xf6dfc2 : 0x8cc665, 1)
    g.fillCircle(0, -r * 1.45, r * 0.72)
    g.lineStyle(3.2, 0x1b0f08, 1)
    g.strokeCircle(0, -r * 1.45, r * 0.72)
    // Cute eyes facing right
    g.fillStyle(0x1b0f08, 1)
    g.fillCircle(5, -r * 1.5, 2.4)
    g.fillCircle(12, -r * 1.5, 2.4)
    g.setData('isSheet', false)
    g.setData('texKey', texKey)
    g.setData('baseScale', 1)
    return g
  }

  _swapUnitToLoadedSheet(entry, kind, id, tall) {
    if (!entry || entry.hasSheet) return
    const texKey = getUnitTextureKey(kind, id)
    if (!this.textures.exists(texKey)) return
    const oldFlip = Boolean(entry.sprite.flipX)
    const idx = entry.container.getIndex(entry.sprite)
    entry.sprite.destroy()
    const sp = this._makeUnitVisual(kind, id, tall, Boolean(entry.isBoss))
    sp.setFlipX(oldFlip)
    if (idx >= 0) entry.container.addAt(sp, idx)
    else entry.container.add(sp)
    entry.sprite = sp
    entry.hasSheet = true
    entry.anim = ''
  }

  _playUnitAnim(entry, kind, id, animName) {
    if (!entry?.hasSheet || !entry.sprite?.active) return
    if (entry.anim === animName && (animName === 'idle' || animName === 'walk')) return
    const animKey = `${getUnitTextureKey(kind, id)}:${animName}`
    if (!this.anims.exists(animKey)) return
    entry.anim = animName
    entry.sprite.play(animKey, true)
  }

  _warmRosterTextures() {
    if (!this.spriteLoader) return
    const roster = this.save?.roster || []
    const uniqueHeroes = new Set(roster.map((h) => h.id))
    for (const id of uniqueHeroes) {
      this.spriteLoader.ensureUnit(id, 'hero').then((ok) => {
        if (!ok || this.spriteLoader.destroyed) return
        for (const dayEntry of this.dayUnits.values()) {
          if (dayEntry.id === id) {
            this._swapUnitToLoadedSheet(dayEntry, 'hero', id, Boolean(HERO_DEFS[id]?.tall))
          }
        }
      })
    }
  }

  _warmNightTextures(run) {
    if (!this.spriteLoader || !run) return
    const heroIds = new Set(run.roster.map((h) => h.id))
    const enemyIds = new Set()
    const fxKeys = new Set([
      'summon_rise',
      'healing_bloom',
      'heal_aoe',
      'shield_block',
      'poof',
      'collect_burst',
      'quake',
    ])

    for (const hid of heroIds) {
      const def = HERO_DEFS[hid]
      if (def?.fxKey) fxKeys.add(def.fxKey)
      if (def?.hitFxKey) fxKeys.add(def.hitFxKey)
      this.spriteLoader.ensureUnit(hid, 'hero').then((ok) => {
        if (!ok || this.spriteLoader.destroyed) return
        for (const entry of this.heroSprites.values()) {
          if (entry.id === hid) this._swapUnitToLoadedSheet(entry, 'hero', hid, Boolean(def?.tall))
        }
      })
    }

    for (const grp of run.waveSpec?.groups || []) {
      enemyIds.add(grp.enemyId)
      const def = ENEMY_DEFS[grp.enemyId]
      if (def?.splitEnemyId) enemyIds.add(def.splitEnemyId)
      if (def?.fxKey) fxKeys.add(def.fxKey)
      if (def?.hitFxKey) fxKeys.add(def.hitFxKey)
    }

    for (const eid of enemyIds) {
      const def = ENEMY_DEFS[eid]
      this.spriteLoader.ensureUnit(eid, 'enemy').then((ok) => {
        if (!ok || this.spriteLoader.destroyed) return
        for (const entry of this.enemySprites.values()) {
          if (entry.id === eid) this._swapUnitToLoadedSheet(entry, 'enemy', eid, Boolean(def?.tall))
        }
      })
    }

    for (const fxKey of fxKeys) {
      this.spriteLoader.ensureFx(fxKey)
    }
  }

  _syncDayUnits() {
    if (this.phase === 'night') return
    const roster = (this.save?.roster || []).slice(0, 12)
    const activeUids = new Set(roster.map((h) => h.uid))

    for (const [uid, entry] of this.dayUnits.entries()) {
      if (!activeUids.has(uid)) {
        entry.container.destroy()
        this.dayUnits.delete(uid)
      }
    }

    roster.forEach((hero, idx) => {
      if (this.dayUnits.has(hero.uid)) return
      const spot = DAY_HERO_SPOTS[idx % DAY_HERO_SPOTS.length]
      const x = spot.x
      const y = spot.y
      const def = HERO_DEFS[hero.id]
      const container = this.add.container(x, y).setDepth(DEPTH.UNITS_BASE + Math.round(y * 0.02))
      const foot = this._makeUnitBaseFoot('hero', hero.id, { tall: Boolean(def?.tall), isDay: true })
      const sprite = this._makeUnitVisual('hero', hero.id, Boolean(def?.tall))
      container.add([foot, sprite])

      this.dayUnits.set(hero.uid, {
        uid: hero.uid,
        id: hero.id,
        container,
        sprite,
        hasSheet: Boolean(sprite.getData('isSheet')),
        x,
        y,
        goalX: x,
        goalY: y,
        spotIdx: idx % DAY_HERO_SPOTS.length,
        waitTimer: 2.2 + (idx % 4) * 1.1,
        anim: 'idle',
      })
    })
  }

  _clearDayUnits() {
    for (const entry of this.dayUnits.values()) {
      entry.container.destroy()
    }
    this.dayUnits.clear()
  }

  _clearBattleSprites() {
    for (const entry of this.heroSprites.values()) entry.container.destroy()
    this.heroSprites.clear()
    for (const entry of this.enemySprites.values()) entry.container.destroy()
    this.enemySprites.clear()
    for (const d of this.dyingSprites) d.container.destroy()
    this.dyingSprites = []
    for (const p of this.juiceParticles) p.active = false
    for (const r of this.juiceRings) r.active = false
    if (this.rallyBanner) {
      this.rallyBanner.destroy()
      this.rallyBanner = null
    }
    this.fxGraphics.clear()
    this.shieldGraphics.clear()
    this.juiceGraphics?.clear()
    const keepEntry = this.buildings.get('keep')
    if (keepEntry) {
      keepEntry.hpLip?.setVisible(false)
      keepEntry.hpBg?.setVisible(false)
      keepEntry.hpFill?.setVisible(false)
      keepEntry.hpGloss?.setVisible(false)
      keepEntry.hpTicks?.setVisible(false)
      keepEntry.hpTxt?.setVisible(false)
    }
  }

  _startNight() {
    if (!this.save) return
    this._clearDayUnits()
    this._clearBattleSprites()
    this._clearChatter()

    this.run = createNightRun(this.save)
    this.phase = 'night'
    this.prevBountyGold = 0
    this.moodTarget = 1
    this._tweenMood(1, 1100)

    const firstGate = this.run.waveSpec?.gates?.[0] || 'W'
    this.selectedGate = firstGate
    this.camFree = false
    this._computeCameraTargets(false)
    this._warmNightTextures(this.run)
    this._refreshBuildingBadges()
    this._refreshGateVisuals()

    playSfx('horn', this.save?.settings)
    setMusicState('night', this.save?.settings)

    eventBus.emit(EVENTS.PHASE_CHANGE, {
      phase: 'night',
      night: this.run.night,
      chapterId: this.run.chapterId,
    })
    eventBus.emit(EVENTS.GATE_SELECT, { gateKey: this.selectedGate })
    eventBus.emit(EVENTS.HUD_UPDATE, getNightSnapshot(this.run))
    this.lastHudPush = this.clock
  }

  _returnToDay() {
    this._clearBattleSprites()
    this.run = null
    this.phase = 'day'
    this.moodTarget = 0
    this._tweenMood(0, 900)
    this._syncDayUnits()
    this.camFree = false
    this._computeCameraTargets(false)
    this._refreshBuildingBadges()
    this._refreshGateVisuals()
    setMusicState('day', this.save?.settings)

    eventBus.emit(EVENTS.PHASE_CHANGE, {
      phase: 'day',
      night: this.save?.night || 1,
      chapterId: this.chapterId,
    })
  }

  _tweenMood(target, duration = 1100) {
    if (this.moodTween) this.moodTween.stop()
    this.moodTween = this.tweens.add({
      targets: this,
      mood: target,
      duration,
      ease: 'Sine.easeInOut',
    })
  }

  _clampCamTarget() {
    this.camTargetZoom = clamp(this.camTargetZoom, 0.32, 1.6)
    this.camTargetX = clamp(this.camTargetX, OVERSCAN.minX + 260, OVERSCAN.maxX - 260)
    this.camTargetY = clamp(this.camTargetY, OVERSCAN.minY + 200, OVERSCAN.maxY - 200)
  }

  _recenterCamera() {
    this.camFree = false
    this._computeCameraTargets(false)
  }

  _panTowardGate(gateKey) {
    const gate = GATES[gateKey]
    if (!gate) return
    // Blend town center -> gate so the gate and its road come into view
    // without losing the town entirely.
    this.camFree = true
    this.camTargetX = WORLD.CX + (gate.postX - WORLD.CX) * 0.55
    this.camTargetY = WORLD.CY + (gate.postY - WORLD.CY) * 0.55
    this._clampCamTarget()
  }

  _installCameraInput() {
    // Extra pointers so pinch-zoom works on touch devices.
    this.input.addPointer(2)

    this.input.on('pointerdown', (pointer) => {
      const t = pointer?.event?.target
      if (t && t !== this.sys.game.canvas) return
      this.camPointers.set(pointer.id, { x: pointer.x, y: pointer.y, startX: pointer.x, startY: pointer.y })
      if (this.camPointers.size === 2) {
        const [a, b] = [...this.camPointers.values()]
        this.camPinchDist = Math.hypot(a.x - b.x, a.y - b.y)
      }
    })

    this.input.on('pointermove', (pointer) => {
      const prev = this.camPointers.get(pointer.id)
      if (!prev || !pointer.isDown) return
      const dx = pointer.x - prev.x
      const dy = pointer.y - prev.y
      const totalDrag = Math.hypot(pointer.x - prev.startX, pointer.y - prev.startY)
      this.camPointers.set(pointer.id, { ...prev, x: pointer.x, y: pointer.y })

      if (this.camPointers.size >= 2) {
        const [a, b] = [...this.camPointers.values()]
        const distNow = Math.hypot(a.x - b.x, a.y - b.y)
        if (this.camPinchDist > 0 && distNow > 0) {
          this.camFree = true
          this.camTargetZoom *= distNow / this.camPinchDist
          this._clampCamTarget()
        }
        this.camPinchDist = distNow
        return
      }

      // Drag threshold: taps (buildings/gates) still register as taps.
      if (totalDrag > 9) {
        this.camFree = true
        const zoom = Math.max(0.2, this.camCurZoom)
        this.camTargetX -= dx / zoom
        this.camTargetY -= dy / zoom
        this._clampCamTarget()
      }
    })

    const release = (pointer) => {
      this.camPointers.delete(pointer.id)
      if (this.camPointers.size < 2) this.camPinchDist = 0
    }
    this.input.on('pointerup', release)
    this.input.on('pointerupoutside', release)

    this.input.on('wheel', (pointer, _objects, _deltaX, deltaY) => {
      const t = pointer?.event?.target
      if (t && t !== this.sys.game.canvas) return
      this.camFree = true
      this.camTargetZoom *= deltaY > 0 ? 0.9 : 1.11
      this._clampCamTarget()
    })
  }

  _computeCameraTargets(snap = false) {
    // Player has taken the camera: keep their framing (just clamp it),
    // unless this is a hard snap (initial load).
    if (this.camFree && !snap) {
      this._clampCamTarget()
      return
    }
    const viewW = Math.max(320, this.scale.width || 1024)
    const viewH = Math.max(240, this.scale.height || 576)
    const isShort = viewH <= 500
    const visualCY = BUILDING_VISUALS.visualCenterY ?? 434
    const stage = this.save?.townStage || 1

    if (this.phase === 'night') {
      // Frame town around its true visual midpoint (N tower HP bar at 196 to S badge at 672).
      // Stage 1-2 have locked/compact N & S gates and a compact left dock -> zoom in closer so units & duels read HUGE.
      // Stage 3-4 reserve top + bottom bands so active N tower HP bar & S badge both clear HUD bars cleanly.
      const nActive = stage >= 3
      const topHud = isShort ? (nActive ? 50 : 54) : 66
      const botHud = isShort ? (nActive ? 86 : 36) : (nActive ? 104 : 68)
      const safeH = Math.max(180, viewH - topHud - botHud)
      const worldSpanY = isShort ? (nActive ? 486 : 492) : (nActive ? 520 : 490)
      const zoomX = viewW / (nActive ? 1320 : 1260)
      const zoomY = safeH / worldSpanY
      const zoom = clamp(Math.min(zoomX, zoomY), 0.50, 0.88)
      const baseCY = nActive ? visualCY : visualCY + 4
      const offsetY = (botHud - topHud) / (2 * zoom)

      this.camTargetZoom = zoom
      this.camTargetX = WORLD.CX
      this.camTargetY = baseCY + offsetY
    } else {
      // Cozy sunlit courtyard framing: top-center is open in Day hub, bottom dock sits in center.
      const topHud = isShort ? 14 : 42
      const botHud = isShort ? 56 : 80
      const safeH = Math.max(180, viewH - topHud - botHud)
      const zoom = clamp(Math.min(viewW / 800, safeH / (isShort ? 476 : 495)), 0.58, 1.18)
      const offsetY = (botHud - topHud) / (2 * zoom)

      this.camTargetZoom = zoom
      this.camTargetX = WORLD.CX
      this.camTargetY = visualCY + offsetY
    }

    if (snap) {
      this.camCurZoom = this.camTargetZoom
      this.camCurX = this.camTargetX
      this.camCurY = this.camTargetY
    }
  }

  _addTrauma(amount) {
    if (this.save?.settings?.reduceShake) return
    this.trauma = clamp(this.trauma + Math.max(0, amount), 0, 1)
  }

  _spawnFx(fxKey, x, y, opts = {}) {
    const manifest = FX_MANIFEST[fxKey]
    const texKey = getFxTextureKey(fxKey)
    const scale = opts.scale ?? 0.9

    if (!manifest || !this.textures.exists(texKey) || !this.anims.exists(`fx:${fxKey}`)) {
      // Trigger lazy load for next cast & show crisp lightweight fallback ring
      this.spriteLoader?.ensureFx(fxKey)
      const ring = this.add.circle(x, y, 16 * scale, 0xfff3c4, 0.55).setDepth(DEPTH.FX)
      ring.setStrokeStyle(3, 0xf2be22, 0.9)
      this.tweens.add({
        targets: ring,
        scale: 1.9,
        alpha: 0,
        duration: 240,
        onComplete: () => ring.destroy(),
      })
      return
    }

    const originX = manifest.pivot[0] / manifest.frameWidth
    const originY = manifest.pivot[1] / manifest.frameHeight
    const sp = this.add.sprite(x, y, texKey, 0).setDepth(DEPTH.FX)
    sp.setOrigin(originX, originY)
    sp.setScale(scale)

    if (opts.targetX !== undefined && opts.targetY !== undefined) {
      const angle = Math.atan2(opts.targetY - y, opts.targetX - x)
      const length = dist(x, y, opts.targetX, opts.targetY)
      sp.setRotation(angle)
      sp.setScale(Math.max(0.4, length / Math.max(32, manifest.frameWidth * 0.85)), scale * 0.85)
      if (fxKey === 'chain_lightning') {
        this._drawLightningBolt(x, y, opts.targetX, opts.targetY)
      }
    }

    sp.play(`fx:${fxKey}`)
    if (manifest.loop) {
      this.tweens.add({
        targets: sp,
        alpha: 0,
        delay: 260,
        duration: 180,
        onComplete: () => sp.destroy(),
      })
    } else {
      sp.once('animationcomplete', () => sp.destroy())
      // Failsafe cleanup if scene switches mid-anim
      this.time.delayedCall(Math.ceil((manifest.frameCount / (manifest.fps || 12)) * 1000) + 120, () => {
        if (sp.active) sp.destroy()
      })
    }
  }

  _drawLightningBolt(ax, ay, bx, by) {
    const g = this.add.graphics().setDepth(DEPTH.FX + 1)
    const segs = 5
    g.lineStyle(4, 0xf2be22, 0.9)
    g.beginPath()
    g.moveTo(ax, ay)
    for (let i = 1; i < segs; i++) {
      const t = i / segs
      const jx = (Math.random() - 0.5) * 18
      const jy = (Math.random() - 0.5) * 18
      g.lineTo(ax + (bx - ax) * t + jx, ay + (by - ay) * t + jy)
    }
    g.lineTo(bx, by)
    g.strokePath()

    g.lineStyle(2, 0xdcf7ff, 1)
    g.beginPath()
    g.moveTo(ax, ay)
    g.lineTo(bx, by)
    g.strokePath()

    this.tweens.add({
      targets: g,
      alpha: 0,
      duration: 150,
      onComplete: () => g.destroy(),
    })
  }

  _spawnParticle(spec) {
    const pool = this.juiceParticles
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i]
      if (p.active) continue
      p.active = true
      p.kind = spec.kind || 'dust'
      p.x = spec.x
      p.y = spec.y
      p.vx = spec.vx || 0
      p.vy = spec.vy || 0
      p.r = spec.r || 4
      p.color = spec.color ?? 0xffffff
      p.stroke = spec.stroke ?? 0x1b0f08
      p.life = 0
      p.maxLife = spec.life || 0.4
      p.grav = spec.grav || 0
      p.phase = spec.phase ?? Math.random() * Phaser.Math.TAU
      p.homeDelay = spec.homeDelay ?? 0.22
      return p
    }
    return null
  }

  _spawnRing(spec) {
    const pool = this.juiceRings
    for (let i = 0; i < pool.length; i++) {
      const r = pool[i]
      if (r.active) continue
      r.active = true
      r.x = spec.x
      r.y = spec.y
      r.r0 = spec.r0 ?? 12
      r.r1 = spec.r1 ?? 56
      r.color = spec.color ?? 0xf2be22
      r.strokeWidth = spec.strokeWidth ?? 4
      r.life = 0
      r.maxLife = spec.life ?? 0.34
      r.alpha = spec.alpha ?? 0.92
      r.staticCue = Boolean(spec.staticCue)
      return r
    }
    return null
  }

  _burstDust(x, y, count, color = 0xe8dcc4, speed = 82, kind = 'dust') {
    for (let i = 0; i < count; i++) {
      const a = (i / Math.max(1, count)) * Phaser.Math.TAU + (Math.random() - 0.5) * 0.45
      const spd = speed * (0.55 + Math.random() * 0.7)
      this._spawnParticle({
        kind,
        x: x + Math.cos(a) * 4,
        y: y + Math.sin(a) * 3 - 4,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd * 0.65 - (kind === 'chip' ? 58 : 22),
        r: kind === 'chip' ? 3.5 + Math.random() * 2.5 : 4.5 + Math.random() * 3.5,
        color,
        stroke: 0x2b1e16,
        life: kind === 'chip' ? 0.46 + Math.random() * 0.16 : 0.36 + Math.random() * 0.18,
        grav: kind === 'chip' ? 240 : -20,
      })
    }
  }

  _burstLoot(x, y, coinCount = 3, gemCount = 0) {
    for (let i = 0; i < coinCount; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.9
      const spd = 70 + Math.random() * 65
      this._spawnParticle({
        kind: 'coin',
        x,
        y: y - 16,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 45,
        r: 5.5,
        color: 0xffd54a,
        stroke: 0x361f0e,
        life: 0.78 + Math.random() * 0.18,
        grav: 260,
        homeDelay: 0.24 + i * 0.04,
      })
    }
    for (let i = 0; i < gemCount; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.5
      const spd = 85 + Math.random() * 55
      this._spawnParticle({
        kind: 'gem',
        x,
        y: y - 22,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 55,
        r: 6.5,
        color: 0x6fd0ff,
        stroke: 0x1b3552,
        life: 0.88 + i * 0.06,
        grav: 220,
        homeDelay: 0.28 + i * 0.06,
      })
    }
  }

  _updateAndRenderJuice(dt) {
    const g = this.juiceGraphics
    if (!g) return
    g.clear()

    // Compute world-space HUD target once per frame (zero DOM reads!)
    const cam = this.cameras?.main
    const hudTarget = cam
      ? cam.getWorldPoint(COMBAT_JUICE.coinTargetScreenX, COMBAT_JUICE.coinTargetScreenY)
      : { x: 240, y: 120 }

    // 1. Pooled expanding rings (deploy, Rally shockwaves, reduceShake gate-hit alerts)
    const rings = this.juiceRings
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i]
      if (!r.active) continue
      r.life += dt
      if (r.life >= r.maxLife) {
        r.active = false
        continue
      }
      const t = r.life / r.maxLife
      const eased = 1 - Math.pow(1 - t, 3)
      const rad = r.staticCue ? r.r0 : r.r0 + (r.r1 - r.r0) * eased
      const a = r.alpha * (1 - t)
      g.lineStyle(r.strokeWidth * (1 - t * 0.45), r.color, a)
      g.strokeEllipse(r.x, r.y, rad * 2, rad * (r.staticCue ? 1.0 : 0.62))
    }

    // 2. Pooled particles (dust, wood/stone chips, homing coins/gems, rally sparkles)
    const pool = this.juiceParticles
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i]
      if (!p.active) continue
      p.life += dt
      if (p.life >= p.maxLife) {
        p.active = false
        continue
      }
      const t = p.life / p.maxLife
      if ((p.kind === 'coin' || p.kind === 'gem') && p.life >= p.homeDelay) {
        // Smooth homing arc straight into the top-left HUD Gold/Wave counter
        const dx = hudTarget.x - p.x
        const dy = hudTarget.y - p.y
        const pull = Math.min(1, dt * 9.5)
        p.x += dx * pull
        p.y += dy * pull
        if (dx * dx + dy * dy < 320) {
          p.active = false
          continue
        }
      } else {
        p.vy += p.grav * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
      }

      const alpha = p.kind === 'coin' || p.kind === 'gem' ? 1 - Math.max(0, t - 0.72) / 0.28 : 1 - t
      if (p.kind === 'dust') {
        const rad = p.r * (0.85 + t * 0.95)
        g.fillStyle(p.color, alpha * 0.85)
        g.fillCircle(p.x, p.y, rad)
      } else if (p.kind === 'chip') {
        const sz = p.r * (1 - t * 0.25)
        g.fillStyle(p.stroke, alpha)
        g.fillRect(p.x - sz / 2 - 1, p.y - sz / 2 - 1, sz + 2, sz + 2)
        g.fillStyle(p.color, alpha)
        g.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz)
      } else if (p.kind === 'coin') {
        const spin = Math.max(0.32, Math.abs(Math.cos(this.clock * 14 + p.phase)))
        g.fillStyle(p.stroke, alpha)
        g.fillEllipse(p.x, p.y, p.r * 2.2 * spin + 2.5, p.r * 2.2 + 2.5)
        g.fillStyle(p.color, alpha)
        g.fillEllipse(p.x, p.y, p.r * 2 * spin, p.r * 2)
        g.fillStyle(0xfff8d6, alpha * 0.9)
        g.fillEllipse(p.x - 0.5, p.y - 1.2, p.r * 0.9 * spin, p.r * 0.75)
      } else if (p.kind === 'gem') {
        const s = p.r
        g.fillStyle(p.stroke, alpha)
        g.fillTriangle(p.x, p.y - s - 2, p.x + s + 2, p.y, p.x, p.y + s + 2)
        g.fillTriangle(p.x, p.y - s - 2, p.x - s - 2, p.y, p.x, p.y + s + 2)
        g.fillStyle(p.color, alpha)
        g.fillTriangle(p.x, p.y - s, p.x + s, p.y, p.x, p.y + s)
        g.fillTriangle(p.x, p.y - s, p.x - s, p.y, p.x, p.y + s)
        g.fillStyle(0xe8f9ff, alpha * 0.95)
        g.fillCircle(p.x - 1.5, p.y - 1.5, 2)
      } else if (p.kind === 'spark') {
        const s = p.r * (1 - t * 0.35)
        g.fillStyle(p.color, alpha)
        g.fillCircle(p.x, p.y, s)
        g.fillStyle(0xffffff, alpha * 0.85)
        g.fillCircle(p.x, p.y, s * 0.45)
      } else if (p.kind === 'confetti') {
        const flutter = Math.cos(this.clock * 11 + p.phase)
        const w = Math.max(2, p.r * 1.6 * Math.abs(flutter))
        const h = p.r * 1.05
        g.fillStyle(p.stroke, alpha * 0.9)
        g.fillRect(p.x - w / 2 - 1, p.y - h / 2 - 1, w + 2, h + 2)
        g.fillStyle(p.color, alpha)
        g.fillRect(p.x - w / 2, p.y - h / 2, w, h)
      }
    }
  }

  _celebrateStageUp(prevStage, nextStage) {
    const before = new Set(getUnlockedGates(prevStage))
    const after = getUnlockedGates(nextStage)
    const newGateKey = after.find((g) => !before.has(g)) || after[after.length - 1]
    const gate = GATES[newGateKey]
    const focusX = gate ? gate.x : WORLD.CX
    const focusY = gate ? gate.y : WORLD.CY
    const reduceFlash = Boolean(this.save?.settings?.reduceFlash)
    const reduceShake = Boolean(this.save?.settings?.reduceShake)

    // Shock rings around new gate & town center
    this._spawnRing({ x: focusX, y: focusY, r0: 18, r1: 112, color: 0xffd54a, strokeWidth: 5, life: 0.7, staticCue: reduceFlash })
    if (!reduceFlash) {
      this._spawnRing({ x: WORLD.CX, y: WORLD.CY, r0: 26, r1: 150, color: 0xf7e7be, strokeWidth: 4, life: 0.65 })
    }

    // Pooled confetti burst (halved under reduceFlash)
    const colors = STAGE_UP_CELEBRATION.confettiColors
    const total = reduceFlash ? Math.round(STAGE_UP_CELEBRATION.confettiCount * 0.4) : STAGE_UP_CELEBRATION.confettiCount
    for (let i = 0; i < total; i++) {
      const originX = i % 2 === 0 ? focusX : WORLD.CX
      const originY = i % 2 === 0 ? focusY - 30 : WORLD.CY - 45
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2
      const spd = 95 + Math.random() * 145
      this._spawnParticle({
        kind: 'confetti',
        x: originX + (Math.random() - 0.5) * 40,
        y: originY,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 65,
        r: 4.5 + Math.random() * 2.5,
        color: colors[i % colors.length],
        stroke: 0x1b0f08,
        life: 1.35 + Math.random() * 0.55,
        grav: 165,
      })
    }

    // Newly unlocked gatehouse bounce pop
    const entry = this.gates.get(newGateKey)
    if (entry?.container && !reduceShake) {
      const baseScale = entry.container.scaleX || 1
      this.tweens.add({
        targets: entry.container,
        scaleX: baseScale * 1.18,
        scaleY: baseScale * 1.18,
        duration: 210,
        yoyo: true,
        ease: 'Back.easeOut',
      })
    }

    // Cinematic pan toward the new gate, then smoothly recenter
    if (gate && this.phase === 'day') {
      if (this._stagePanTimer) this._stagePanTimer.remove(false)
      this._panTowardGate(newGateKey)
      this._stagePanTimer = this.time.delayedCall(2100, () => {
        this._stagePanTimer = null
        if (this.phase === 'day') this._recenterCamera()
      })
    }
  }

  _punchUnitHit(kind, uid, isCrit = false, gateKey = null) {
    const map = kind === 'hero' ? this.heroSprites : this.enemySprites
    const entry = map?.get(uid)
    if (!entry || !entry.sprite?.active) return
    const reduceShake = Boolean(this.save?.settings?.reduceShake)
    if (reduceShake) return

    // Impact squash-and-stretch punch
    const baseScale = entry.sprite.getData('baseScale') || 1
    this.tweens.killTweensOf(entry.sprite)
    entry.sprite.setScale(
      baseScale * (isCrit ? 1.34 : 1.22),
      baseScale * (isCrit ? 0.70 : 0.80),
    )
    this.tweens.add({
      targets: entry.sprite,
      scaleX: baseScale,
      scaleY: baseScale,
      duration: isCrit ? 160 : 120,
      ease: 'Back.easeOut',
    })

    // Visual knockback recoil pop (damped fast back to 0 in _syncBattleSprites — zero sim desync)
    const gateCfg = GATES[gateKey]
    if (gateCfg) {
      const mag = isCrit ? COMBAT_JUICE.critRecoilPx : COMBAT_JUICE.hitRecoilPx
      const dir = kind === 'enemy' ? 1 : -1
      entry.recoilX = (entry.recoilX || 0) + gateCfg.outX * mag * dir
      entry.recoilY = (entry.recoilY || 0) + gateCfg.outY * mag * dir
    }
  }

  _showRallyBanner() {
    if (this.rallyBanner) {
      this.rallyBanner.destroy()
      this.rallyBanner = null
    }
    const cam = this.cameras?.main
    const viewW = this.scale.width || 915
    const isShort = (this.scale.height || 412) <= 500
    const reduceShake = Boolean(this.save?.settings?.reduceShake)
    const topPos = cam
      ? cam.getWorldPoint(viewW / 2, isShort ? 78 : 102)
      : { x: WORLD.CX, y: WORLD.CY - 120 }
    const invZoom = cam ? 1 / Math.max(0.4, cam.zoom) : 1

    const c = this.add.container(topPos.x, topPos.y).setDepth(DEPTH.BADGES + 2)
    const bg = this.add.graphics()
    const w = isShort ? 210 : 250
    const h = isShort ? 34 : 42
    bg.fillStyle(0x361f0e, 1)
    bg.fillRoundedRect(-w / 2 - 3, -h / 2 - 1, w + 6, h + 7, 13)
    bg.fillStyle(0xf5b832, 1)
    bg.fillRoundedRect(-w / 2, -h / 2, w, h, 11)
    bg.fillStyle(0xffe07d, 0.7)
    bg.fillRoundedRect(-w / 2 + 5, -h / 2 + 4, w - 10, h * 0.36, 7)

    const txt = this.add
      .text(0, 0, COMBAT_JUICE.rallyBannerText, {
        fontFamily: FONT_FAMILY,
        fontSize: isShort ? '16px' : '19px',
        fontStyle: 'bold',
        color: '#2b1608',
        stroke: '#fff7dc',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
    c.add([bg, txt])
    c.setScale(reduceShake ? invZoom : invZoom * 0.45)
    c.setAlpha(reduceShake ? 0 : 1)
    this.rallyBanner = c

    if (reduceShake) {
      this.tweens.add({
        targets: c,
        alpha: 1,
        duration: 180,
        hold: COMBAT_JUICE.rallyBannerMs - 400,
        onComplete: () => {
          this.tweens.add({
            targets: c,
            alpha: 0,
            duration: 240,
            onComplete: () => {
              if (this.rallyBanner === c) this.rallyBanner = null
              c.destroy()
            },
          })
        },
      })
    } else {
      this.tweens.add({
        targets: c,
        scaleX: invZoom,
        scaleY: invZoom,
        duration: 210,
        ease: 'Back.easeOut',
        onComplete: () => {
          this.tweens.add({
            targets: c,
            y: topPos.y - 24 * invZoom,
            alpha: 0,
            delay: COMBAT_JUICE.rallyBannerMs - 480,
            duration: 260,
            ease: 'Sine.easeIn',
            onComplete: () => {
              if (this.rallyBanner === c) this.rallyBanner = null
              c.destroy()
            },
          })
        },
      })
    }
  }

  _spawnPopup(x, y, label, color = '#fff7e8', size = 14, opts = {}) {
    if (this.activePopups >= (COMBAT_JUICE.maxPopups || 28)) return
    this.activePopups += 1
    const isCrit = Boolean(opts.crit)
    const reduceShake = Boolean(this.save?.settings?.reduceShake)
    const txt = this.add
      .text(x, y, label, {
        fontFamily: FONT_FAMILY,
        fontSize: `${size}px`,
        fontStyle: 'bold',
        color,
        stroke: '#1b0f08',
        strokeThickness: isCrit ? 5.5 : 4,
      })
      .setOrigin(0.5)
      .setDepth(isCrit ? DEPTH.POPUPS + 1 : DEPTH.POPUPS)

    if (!reduceShake) {
      txt.setScale(isCrit ? 1.72 : 1.34)
      this.tweens.add({
        targets: txt,
        scaleX: isCrit ? 1.08 : 1.0,
        scaleY: isCrit ? 1.08 : 1.0,
        duration: isCrit ? 150 : 110,
        ease: 'Back.easeOut',
      })
    }

    this.tweens.add({
      targets: txt,
      y: y - (isCrit ? 48 : 34),
      alpha: 0,
      duration: isCrit ? 880 : 660,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        this.activePopups = Math.max(0, this.activePopups - 1)
        txt.destroy()
      },
    })
  }

  _spawnChatter(x, y, text, duration = 3200) {
    // Short phone-landscape screens: much smaller, shorter-lived bubbles so
    // chatter never blankets the town.
    const isShort = (this.scale.height || 576) <= 500
    const maxChars = isShort ? 30 : 42
    const display = text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text
    const bubble = this.add.container(x, y - (isShort ? 42 : 54)).setDepth(DEPTH.BADGES)
    const label = this.add
      .text(0, 0, display, {
        fontFamily: FONT_FAMILY,
        fontSize: isShort ? '10px' : '12px',
        fontStyle: 'bold',
        color: '#2f1e12',
        align: 'center',
        wordWrap: { width: isShort ? 112 : 170 },
      })
      .setOrigin(0.5)
    const padX = isShort ? 8 : 12
    const padY = isShort ? 5 : 8
    const w = Math.max(58, label.width + padX * 2)
    const h = Math.max(26, label.height + padY * 2)

    const bg = this.add.graphics()
    bg.fillStyle(0x361f0e, 1)
    bg.fillRoundedRect(-w / 2 - 2, -h / 2 - 2, w + 4, h + 4, 10)
    bg.fillStyle(0xf8efd8, 0.98)
    bg.fillRoundedRect(-w / 2, -h / 2, w, h, 8)
    bg.fillStyle(0xf8efd8, 0.98)
    bg.fillTriangle(-6, h / 2 - 1, 6, h / 2 - 1, 0, h / 2 + 8)
    bg.lineStyle(2, 0x361f0e, 1)
    bg.lineBetween(-6, h / 2, 0, h / 2 + 8)
    bg.lineBetween(6, h / 2, 0, h / 2 + 8)

    bubble.add([bg, label])
    bubble.setScale(0.6)
    this.tweens.add({
      targets: bubble,
      scale: isShort ? 0.85 : 1,
      duration: 180,
      ease: 'Back.easeOut',
    })
    this.chatterBubbles.push({ container: bubble, life: (isShort ? Math.min(duration, 2100) : duration) / 1000 })
  }

  _clearChatter() {
    for (const b of this.chatterBubbles) b.container.destroy()
    this.chatterBubbles = []
  }

  _handleCombatEvents(events) {
    const reduceShake = Boolean(this.save?.settings?.reduceShake)
    for (const ev of events) {
      if (ev.type === 'sfx') {
        playSfx(ev.sfxKey, this.save?.settings)
      } else if (ev.type === 'shake') {
        this._addTrauma(ev.trauma || 0.25)
      } else if (ev.type === 'fx') {
        this._spawnFx(ev.fxKey, ev.x, ev.y, ev)
      } else if (ev.type === 'damageText') {
        if (ev.kind && ev.uid) {
          this._punchUnitHit(ev.kind, ev.uid, Boolean(ev.crit), ev.gateKey)
        }
        if (ev.heal) {
          this._spawnPopup(ev.x, ev.y, `+${ev.amount}`, '#7ef070', COMBAT_JUICE.healPopupSize)
        } else if (ev.crit) {
          this._spawnPopup(ev.x, ev.y - 8, `★ ${ev.amount}!`, '#ffd54a', COMBAT_JUICE.critPopupSize, { crit: true })
          this._spawnRing({ x: ev.x, y: ev.y + 12, r0: 8, r1: 34, color: 0xffd54a, strokeWidth: 3.5, life: 0.24 })
        } else if (ev.resist) {
          this._spawnPopup(ev.x, ev.y, `${ev.amount}`, '#c9ced8', COMBAT_JUICE.resistPopupSize)
        } else {
          this._spawnPopup(ev.x, ev.y, `${ev.amount}`, ev.color || '#fff7e8', COMBAT_JUICE.normalPopupSize)
        }
      } else if (ev.type === 'kill') {
        const poofColor = ev.isSlime ? 0x6be068 : 0xe9ddc7
        this._burstDust(
          ev.x,
          ev.y,
          ev.isBoss ? COMBAT_JUICE.bossPoofCount : COMBAT_JUICE.killPoofCount,
          poofColor,
          ev.isBoss ? 128 : 82,
        )
        this._burstLoot(
          ev.x,
          ev.y,
          ev.isBoss ? COMBAT_JUICE.bossCoinCount : COMBAT_JUICE.killCoinCount,
          ev.isBoss ? COMBAT_JUICE.bossGemCount : 0,
        )
        if (ev.isBoss) {
          this._spawnRing({ x: ev.x, y: ev.y, r0: 18, r1: 112, color: 0xffd54a, strokeWidth: 5, life: 0.48 })
        }
      } else if (ev.type === 'gateHit') {
        if (!reduceShake) {
          this._addTrauma(ev.breached ? 0.65 : COMBAT_JUICE.gateHitTrauma)
        } else {
          // Accessible visual twin when screen shake is disabled
          this._spawnRing({
            x: ev.x, y: ev.y - 24, r0: 54, r1: 54,
            color: ev.breached ? 0xff4b4b : 0xffaa38,
            strokeWidth: ev.breached ? 6 : 4, life: 0.34, alpha: 0.9, staticCue: true,
          })
        }
        this._burstDust(
          ev.x,
          ev.y - 12,
          ev.breached ? COMBAT_JUICE.gateBreachDustCount : COMBAT_JUICE.gateDustCount,
          ev.breached ? 0x8a5b32 : 0xc5b89d,
          ev.breached ? 150 : 92,
          'chip',
        )
      } else if (ev.type === 'unitAnim') {
        const map = ev.kind === 'hero' ? this.heroSprites : this.enemySprites
        const entry = map.get(ev.uid)
        if (entry) this._playUnitAnim(entry, ev.kind, entry.id, ev.anim)
      } else if (ev.type === 'quip') {
        if (ev.text) {
          const heroArr = [...this.heroSprites.values()]
          const anchor = heroArr.length > 0 ? heroArr[Math.floor(Math.random() * heroArr.length)] : null
          this._spawnChatter(anchor ? anchor.container.x : WORLD.CX, anchor ? anchor.container.y : WORLD.CY - 40, ev.text, 2800)
        }
      } else if (ev.type === 'bossSplit') {
        this._spawnPopup(ev.x, ev.y - 44, 'SPLIT!', '#9ae66e', 19, { crit: true })
        this._burstDust(ev.x, ev.y, 12, 0x74e26c, 108)
      } else if (ev.type === 'phase') {
        this._handleNightFinished(ev.phase, ev.summary)
      }
    }
  }

  _handleNightFinished(phase, summary) {
    this.phase = phase
    if (this.run) {
      eventBus.emit(EVENTS.HUD_UPDATE, getNightSnapshot(this.run))
    }
    if (phase === 'dawn') {
      this._tweenMood(0.12, 1200)
      setMusicState('day', this.save?.settings)
    } else {
      setMusicState('off', this.save?.settings)
    }
    // Emit unsettled run so HubScreen owns applyNightResult(), persistSave(), and cmd:syncSave
    eventBus.emit(EVENTS.PHASE_CHANGE, {
      phase,
      summary,
      run: this.run,
      night: this.run?.night || this.save?.night || 1,
      chapterId: this.run?.chapterId || this.chapterId,
    })
  }

  _triggerRallyVisuals(events) {
    // Double golden pooled shockwave rings expanding from the Keep
    this._spawnRing({ x: WORLD.CX, y: WORLD.CY, r0: 32, r1: 420, color: 0xf2be22, strokeWidth: 7, life: 0.65, alpha: 0.95 })
    this._spawnRing({ x: WORLD.CX, y: WORLD.CY, r0: 18, r1: 300, color: 0xfff3c4, strokeWidth: 4, life: 0.50, alpha: 0.9 })

    // Golden morale sparkles around every deployed hero's feet
    for (const h of this.heroSprites.values()) {
      this._burstDust(h.container.x, h.container.y, 6, 0xffe066, 74, 'spark')
    }

    // Chunky Rally Horn slam banner
    this._showRallyBanner()

    // Extra funny rally cheer bubble over a deployed hero (skip if events already include a quip)
    const active = [...this.heroSprites.values()]
    const hasQuip = events.some((e) => e.type === 'quip')
    if (!hasQuip && active.length > 0 && RALLY_QUIPS.length > 0) {
      const target = active[0]
      const quip = RALLY_QUIPS[Math.floor(Math.random() * RALLY_QUIPS.length)]
      this._spawnChatter(target.container.x, target.container.y, quip, 2500)
    }
    this._handleCombatEvents(events)
  }

  _syncBattleSprites() {
    if (!this.run) return
    const reduceFlash = Boolean(this.save?.settings?.reduceFlash)

    // Pop coin reward text whenever enemy bounties tick upward
    if (this.run.bountyGold > this.prevBountyGold) {
      const deltaGold = this.run.bountyGold - this.prevBountyGold
      this.prevBountyGold = this.run.bountyGold
      if (deltaGold >= 4) {
        this._spawnPopup(WORLD.CX + (Math.random() - 0.5) * 40, WORLD.CY - 96, `+${deltaGold}g`, '#f7c948', 13)
        if (this.clock - this._lastCoinSfxAt >= 0.35) {
          this._lastCoinSfxAt = this.clock
          playSfx('coin', this.save?.settings)
        }
      }
    }

    // 1. Heroes
    const liveHeroIds = new Set()
    for (const h of this.run.heroes) {
      liveHeroIds.add(h.entityId)
      let entry = this.heroSprites.get(h.entityId)
      if (!entry) {
        const def = HERO_DEFS[h.id]
        const tall = Boolean(def?.tall)
        const container = this.add.container(h.x, h.y)
        const foot = this._makeUnitBaseFoot('hero', h.id, { tall })
        const sprite = this._makeUnitVisual('hero', h.id, tall)
        const hpY = tall ? -104 : -76
        const hpBg = this.add.rectangle(0, hpY, 40, 7, 0x24150b).setVisible(false)
        const hpFill = this.add.rectangle(-18, hpY, 36, 4, 0x5ec24e).setOrigin(0, 0.5).setVisible(false)
        const rankTxt =
          h.rank >= 2
            ? this.add
                .text(0, hpY - 13, '★'.repeat(Math.min(4, h.rank)), {
                  fontFamily: FONT_FAMILY,
                  fontSize: '12px',
                  fontStyle: 'bold',
                  color: '#f7c948',
                  stroke: '#24150b',
                  strokeThickness: 3,
                })
                .setOrigin(0.5)
            : null
        container.add([foot, sprite, hpBg, hpFill])
        if (rankTxt) container.add(rankTxt)

        // Deploy ring + dust poof + landing hop-bounce (respects reduceShake)
        const baseScale = sprite.getData('baseScale') || 1
        const rarityHex = RARITIES[def?.rarity || 'common']?.color || '#f5b832'
        this._spawnRing({ x: h.x, y: h.y + 2, r0: 10, r1: 48, color: hexToInt(rarityHex, 0xf5b832), strokeWidth: 4, life: 0.36 })
        this._burstDust(h.x, h.y + 2, COMBAT_JUICE.deployDustCount, 0xeadbc0, 74)
        if (!this.save?.settings?.reduceShake) {
          sprite.setScale(baseScale * 1.38, baseScale * 0.66)
          sprite.y = -18
          this.tweens.add({
            targets: sprite,
            scaleX: baseScale,
            scaleY: baseScale,
            y: 0,
            duration: 240,
            ease: 'Bounce.easeOut',
          })
        }

        entry = {
          entityId: h.entityId,
          id: h.id,
          container,
          foot,
          sprite,
          hpBg,
          hpFill,
          hpBarW: 36,
          hasSheet: Boolean(sprite.getData('isSheet')),
          anim: '',
          flashed: false,
          recoilX: 0,
          recoilY: 0,
        }
        this.heroSprites.set(h.entityId, entry)
        if (!entry.hasSheet) {
          this.spriteLoader?.ensureUnit(h.id, 'hero').then((ok) => {
            if (ok && this.heroSprites.has(h.entityId)) {
              this._swapUnitToLoadedSheet(entry, 'hero', h.id, tall)
            }
          })
        }
      }

      entry.recoilX *= 0.78
      entry.recoilY *= 0.78
      if (Math.abs(entry.recoilX) < 0.25) entry.recoilX = 0
      if (Math.abs(entry.recoilY) < 0.25) entry.recoilY = 0
      entry.container.setPosition(Math.round(h.x + entry.recoilX), Math.round(h.y + entry.recoilY))
      entry.container.setDepth(DEPTH.UNITS_BASE + Math.round(h.y * 0.02))
      if (entry.sprite.setFlipX) entry.sprite.setFlipX(h.facing < 0)

      if (h.anim === 'idle' || h.anim === 'walk') {
        this._playUnitAnim(entry, 'hero', h.id, h.anim)
      }

      // Warm additive hit flash preserves pixel outlines & faces
      if (h.hitFlash > 0 && !reduceFlash) {
        entry.sprite.setTint?.(0x70604c)
        entry.sprite.setTintMode?.(Phaser.TintModes.ADD)
        entry.flashed = true
      } else if (entry.flashed) {
        entry.sprite.clearTint?.()
        entry.sprite.setTintMode?.(Phaser.TintModes.MULTIPLY)
        entry.flashed = false
      }

      const ratio = clamp(h.hp / Math.max(1, h.maxHp), 0, 1)
      const showHp = ratio < 0.99
      entry.hpBg.setVisible(showHp)
      entry.hpFill.setVisible(showHp)
      if (showHp) {
        entry.hpFill.width = Math.max(0, (entry.hpBarW || 36) * ratio)
        entry.hpFill.fillColor = ratio > 0.5 ? 0x5ec24e : ratio > 0.25 ? 0xf2be22 : 0xd94a3c
      }
    }

    for (const [eid, entry] of this.heroSprites.entries()) {
      if (!liveHeroIds.has(eid)) {
        this._queueDyingSprite(entry, 'hero')
        this.heroSprites.delete(eid)
      }
    }

    // 2. Enemies
    const liveEnemyIds = new Set()
    for (const e of this.run.enemies) {
      liveEnemyIds.add(e.entityId)
      let entry = this.enemySprites.get(e.entityId)
      if (!entry) {
        const isBoss = Boolean(e.isBoss)
        const tall = Boolean(e.tall)
        const container = this.add.container(e.x, e.y)
        const foot = this._makeUnitBaseFoot('enemy', e.id, { tall, isBoss })
        const sprite = this._makeUnitVisual('enemy', e.id, tall, isBoss)
        const barW = isBoss ? 68 : 36
        const barH = isBoss ? 9 : 7
        const barY = isBoss ? -120 : e.id === 'slime_green' ? -52 : tall ? -96 : -70
        const hpBg = this.add.rectangle(0, barY, barW + 4, barH, 0x24120c).setVisible(isBoss)
        const hpFill = this.add.rectangle(-barW / 2, barY, barW, barH - 3, isBoss ? 0xff475e : 0xe64d58).setOrigin(0, 0.5).setVisible(isBoss)
        container.add([foot, sprite, hpBg, hpFill])

        if (isBoss) {
          const crown = this.add
            .text(0, barY - 15, '👑', { fontSize: '18px' })
            .setOrigin(0.5)
          container.add(crown)
        }

        entry = {
          entityId: e.entityId,
          id: e.id,
          container,
          foot,
          sprite,
          hpBg,
          hpFill,
          barW,
          isBoss,
          hasSheet: Boolean(sprite.getData('isSheet')),
          anim: '',
          tintState: '',
          recoilX: 0,
          recoilY: 0,
        }
        this.enemySprites.set(e.entityId, entry)
        if (!entry.hasSheet) {
          this.spriteLoader?.ensureUnit(e.id, 'enemy').then((ok) => {
            if (ok && this.enemySprites.has(e.entityId)) {
              this._swapUnitToLoadedSheet(entry, 'enemy', e.id, tall)
            }
          })
        }
      }

      entry.recoilX *= 0.78
      entry.recoilY *= 0.78
      if (Math.abs(entry.recoilX) < 0.25) entry.recoilX = 0
      if (Math.abs(entry.recoilY) < 0.25) entry.recoilY = 0
      entry.container.setPosition(Math.round(e.x + entry.recoilX), Math.round(e.y + entry.recoilY))
      entry.container.setDepth(DEPTH.UNITS_BASE + Math.round(e.y * 0.02))
      if (entry.sprite.setFlipX) entry.sprite.setFlipX(e.facing < 0)

      if (e.freezeTimer <= 0 && (e.anim === 'idle' || e.anim === 'walk')) {
        this._playUnitAnim(entry, 'enemy', e.id, e.anim)
      }

      // Status tint priority: warm ADD hit-flash > frozen > burning > slowed > clear
      let nextTint = 'none'
      if (e.hitFlash > 0 && !reduceFlash) nextTint = 'flash'
      else if (e.freezeTimer > 0) nextTint = 'freeze'
      else if (e.burnTimer > 0) nextTint = Math.sin(this.clock * 18) > 0 ? 'burnA' : 'burnB'
      else if (e.slowTimer > 0) nextTint = 'slow'

      if (nextTint !== entry.tintState) {
        entry.tintState = nextTint
        if (nextTint === 'flash') {
          entry.sprite.setTint?.(0x70604c)
          entry.sprite.setTintMode?.(Phaser.TintModes.ADD)
        } else if (nextTint === 'freeze') {
          entry.sprite.setTint?.(0x9ce3ff)
          entry.sprite.setTintMode?.(Phaser.TintModes.MULTIPLY)
        } else if (nextTint === 'burnA') {
          entry.sprite.setTint?.(0xffb36b)
          entry.sprite.setTintMode?.(Phaser.TintModes.MULTIPLY)
        } else if (nextTint === 'burnB') {
          entry.sprite.setTint?.(0xff8442)
          entry.sprite.setTintMode?.(Phaser.TintModes.MULTIPLY)
        } else if (nextTint === 'slow') {
          entry.sprite.setTint?.(0xc5ecff)
          entry.sprite.setTintMode?.(Phaser.TintModes.MULTIPLY)
        } else {
          entry.sprite.clearTint?.()
          entry.sprite.setTintMode?.(Phaser.TintModes.MULTIPLY)
        }
      }

      const ratio = clamp(e.hp / Math.max(1, e.maxHp), 0, 1)
      const showHp = entry.isBoss || ratio < 0.99
      entry.hpBg.setVisible(showHp)
      entry.hpFill.setVisible(showHp)
      if (showHp) {
        entry.hpFill.width = Math.max(0, entry.barW * ratio)
      }
    }

    for (const [eid, entry] of this.enemySprites.entries()) {
      if (!liveEnemyIds.has(eid)) {
        this._queueDyingSprite(entry, 'enemy')
        this.enemySprites.delete(eid)
      }
    }

    // 3. Projectiles + Militia buckler shields
    this.fxGraphics.clear()
    for (const p of this.run.projectiles) {
      const colorInt = hexToInt(p.color, 0xf2d36b)
      const angle = Math.atan2(p.targetY - p.y, p.targetX - p.x)
      if (p.from === 'hero' && p.heroId === 'slinger') {
        const dx = Math.cos(angle) * 10
        const dy = Math.sin(angle) * 10
        this.fxGraphics.lineStyle(3, 0x361f0e, 1)
        this.fxGraphics.lineBetween(p.x - dx, p.y - dy, p.x + dx, p.y + dy)
        this.fxGraphics.lineStyle(2, 0xe8c484, 1)
        this.fxGraphics.lineBetween(p.x - dx, p.y - dy, p.x + dx, p.y + dy)
        this.fxGraphics.fillStyle(0xfff5e0, 1)
        this.fxGraphics.fillCircle(p.x - dx, p.y - dy, 2.5)
      } else if (p.isMeteor) {
        this.fxGraphics.fillStyle(0x361f0e, 0.9)
        this.fxGraphics.fillCircle(p.x, p.y, 13)
        this.fxGraphics.fillStyle(0xe0532c, 1)
        this.fxGraphics.fillCircle(p.x, p.y, 10)
        this.fxGraphics.fillStyle(0xffda73, 1)
        this.fxGraphics.fillCircle(p.x, p.y - 2, 5)
      } else {
        this.fxGraphics.fillStyle(0x2f1e12, 0.9)
        this.fxGraphics.fillCircle(p.x, p.y, p.from === 'enemy' ? 7 : 8)
        this.fxGraphics.fillStyle(colorInt, 1)
        this.fxGraphics.fillCircle(p.x, p.y, p.from === 'enemy' ? 5 : 6)
        this.fxGraphics.fillStyle(0xfff8dc, 0.9)
        this.fxGraphics.fillCircle(p.x - 1, p.y - 1, 2.2)
      }
    }

    this.shieldGraphics.clear()
    const transitPulse = 0.5 + 0.5 * Math.sin(this.clock * 8.5)
    for (const h of this.run.heroes) {
      if (!h.arrived && h.postX != null && h.postY != null) {
        const rx = 18 + transitPulse * 4
        const ry = 7.5 + transitPulse * 1.8
        this.shieldGraphics.fillStyle(0xf5c842, 0.16)
        this.shieldGraphics.fillEllipse(h.postX, h.postY + 2, rx * 2, ry * 2)
        this.shieldGraphics.lineStyle(3.5, 0x1b0f08, 0.72)
        this.shieldGraphics.strokeEllipse(h.postX, h.postY + 2, rx * 2, ry * 2)
        this.shieldGraphics.lineStyle(2, 0xffe27a, 0.92)
        this.shieldGraphics.strokeEllipse(h.postX, h.postY + 2, rx * 2, ry * 2)
        // Dotted breadcrumb path from hero toward post so transit is never lost
        const steps = 3
        for (let s = 1; s <= steps; s += 1) {
          const t = s / (steps + 1)
          const px = h.x + (h.postX - h.x) * t
          const py = h.y + (h.postY - h.y) * t
          this.shieldGraphics.fillStyle(0x1b0f08, 0.65)
          this.shieldGraphics.fillCircle(px, py, 3.6)
          this.shieldGraphics.fillStyle(0xffe27a, 0.9)
          this.shieldGraphics.fillCircle(px, py, 2.2)
        }
      }
      if (h.shieldTimer > 0) {
        this.shieldGraphics.lineStyle(3, 0x8ad0f5, 0.9)
        this.shieldGraphics.strokeCircle(h.x, h.y - 22, 24)
        this.shieldGraphics.lineStyle(1.5, 0xfff8dc, 0.85)
        this.shieldGraphics.strokeCircle(h.x, h.y - 22, 21)
      }
    }

    // Keep HP bar during Night
    const keepEntry = this.buildings.get('keep')
    if (keepEntry?.hpBg && keepEntry.hpFill) {
      const kRatio = clamp(this.run.keepHp / Math.max(1, this.run.maxKeepHp), 0, 1)
      const showKeep = kRatio < 0.99
      const kbw = keepEntry.hpBarW || 90
      keepEntry.hpLip?.setVisible(showKeep)
      keepEntry.hpBg.setVisible(showKeep)
      keepEntry.hpFill.setVisible(showKeep)
      keepEntry.hpGloss?.setVisible(showKeep)
      keepEntry.hpTicks?.setVisible(showKeep)
      keepEntry.hpTxt?.setVisible(showKeep)
      if (showKeep) {
        keepEntry.hpFill.width = Math.max(0, kbw * kRatio)
        if (keepEntry.hpGloss) keepEntry.hpGloss.width = Math.max(0, kbw * kRatio)
        keepEntry.hpFill.fillColor = kRatio > 0.5 ? 0x62b84a : kRatio > 0.25 ? 0xf2be22 : 0xd94a3c
        keepEntry.hpTxt?.setText(String(Math.max(0, Math.round(this.run.keepHp))))
      }
    }
  }

  _queueDyingSprite(entry, kind) {
    this._playUnitAnim(entry, kind, entry.id, 'death')
    this.dyingSprites.push({ container: entry.container, life: 0.45 })
    this.tweens.add({
      targets: entry.container,
      alpha: 0,
      duration: 420,
      ease: 'Sine.easeIn',
    })
  }

  update(_time, delta) {
    if (this.orientationPaused) return
    const rawDt = Math.min(0.1, (Number(delta) || 16) / 1000)
    this.clock += rawDt

    // 1. Decay trauma camera shake on REAL rawDt (never frozen by hit-stop!)
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - 1.65 * rawDt)
      this.shakeTime += rawDt * 34
    }
    const shakePow = this.trauma * this.trauma * (this.save?.settings?.reduceShake ? 0 : 1)
    const shakeX = shakePow * 14 * Math.sin(this.shakeTime * 1.73)
    const shakeY = shakePow * 10 * Math.sin(this.shakeTime * 2.31)

    // Smooth camera lerp toward Day or Night framing
    const camLerp = 1 - Math.exp(-rawDt * 5.2)
    this.camCurZoom = Phaser.Math.Linear(this.camCurZoom, this.camTargetZoom, camLerp)
    this.camCurX = Phaser.Math.Linear(this.camCurX, this.camTargetX, camLerp)
    this.camCurY = Phaser.Math.Linear(this.camCurY, this.camTargetY, camLerp)
    const cam = this.cameras.main
    cam.setZoom(this.camCurZoom)
    cam.centerOn(this.camCurX + shakeX, this.camCurY + shakeY)

    // 2. Smooth Dusk ground wash, very light atmospheric tint (keeps units popping!), Stars & Radial Lantern pools
    const duskColor = hexToInt(getChapter(this.chapterId).nightPalette.ambientTint, 0x16263d)
    const groundAlpha = this.mood * 0.44
    const upperAlpha = this.mood * 0.05
    if (duskColor !== this._lastDuskColor || Math.abs(groundAlpha - this._lastDuskAlpha) > 0.002) {
      this._lastDuskColor = duskColor
      this._lastDuskAlpha = groundAlpha
      this.duskGround.setFillStyle(duskColor, groundAlpha)
      this.duskRect.setFillStyle(duskColor, upperAlpha)
    }
    this.starLayer.setAlpha(clamp((this.mood - 0.3) * 1.1, 0, 0.7))

    const unlockedSet = this.unlockedGatesSet
    for (const lp of this.lanternPools) {
      if (lp.gateKey && unlockedSet && !unlockedSet.has(lp.gateKey)) {
        lp.gfx.setAlpha(0)
        continue
      }
      const flicker = 0.88 + 0.12 * Math.sin(this.clock * 5.2 + lp.phase)
      lp.gfx.setAlpha(this.mood * (lp.power ?? 0.5) * flicker)
    }

    for (const bg of this.buildingGlows) {
      if (bg.gateKey && unlockedSet && !unlockedSet.has(bg.gateKey)) {
        bg.img.setAlpha(0)
        continue
      }
      const flicker = 0.86 + 0.14 * Math.sin(this.clock * 4.6 + bg.phase)
      bg.img.setAlpha(this.mood * (bg.power ?? 0.65) * flicker)
    }

    for (const sg of this.stageNightGlows) {
      const flicker = 0.88 + 0.12 * Math.sin(this.clock * 3.8 + sg.phase)
      sg.img.setAlpha(this.mood * (sg.power ?? 0.65) * flicker)
    }

    for (const r of this.waterRipples) {
      r.obj.x = r.baseX + Math.sin(this.clock * 1.4 + r.phase) * 6
      r.obj.alpha = 0.35 + 0.3 * Math.sin(this.clock * 2.6 + r.phase)
    }

    for (const tree of this.trees) {
      tree.container.x = tree.baseX + Math.sin(this.clock * 1.1 + tree.phase) * tree.amp
    }

    for (const c of this.clouds) {
      c.container.x += c.speed * rawDt
      if (c.container.x > OVERSCAN.maxX + 120) c.container.x = OVERSCAN.minX - 120
      c.container.setAlpha(c.baseAlpha * (1 - this.mood * 0.7))
    }

    for (const b of this.birds) {
      b.x += b.speed * rawDt
      b.y += Math.sin(this.clock * 0.9 + b.flapPhase) * 10 * rawDt
      if (b.x > OVERSCAN.maxX + 60) b.x = OVERSCAN.minX - 60
      const wing = Math.sin(this.clock * 9 + b.flapPhase) * 4
      b.gfx.clear()
      if (this.mood < 0.75) {
        b.gfx.lineStyle(2, 0x3b2c22, (1 - this.mood) * 0.65)
        b.gfx.beginPath()
        b.gfx.moveTo(b.x - 6, b.y + wing)
        b.gfx.lineTo(b.x, b.y)
        b.gfx.lineTo(b.x + 6, b.y + wing)
        b.gfx.strokePath()
      }
    }

    // Subtle sunny portal shimmer during Day
    if (this.phase === 'day') {
      this.portalShimmerTimer -= rawDt
      if (this.portalShimmerTimer <= 0) {
        this.portalShimmerTimer = 0.55
        const pb = BUILDING_DEFS.portal
        const speck = this.add
          .circle(pb.x + (Math.random() - 0.5) * 28, pb.y - 26 + (Math.random() - 0.5) * 18, 2.8, 0xb8e6ff, 0.85)
          .setDepth(DEPTH.BUILDINGS + 6)
        this.tweens.add({
          targets: speck,
          y: speck.y - 26,
          alpha: 0,
          duration: 900,
          onComplete: () => speck.destroy(),
        })
      }
    }

    // Keep buildings firmly planted on their 3D plinths; only bounce the upgrade arrow
    for (const entry of this.buildings.values()) {
      entry.sprite.y = entry.hasTexture ? 8 : 0
      if (entry.upDot.visible) {
        entry.upDot.y = (entry.upBaseY ?? -56) + Math.sin(this.clock * 4.5 + entry.bobPhase) * 2
      }
    }

    // Gate selection ring gentle pulse
    for (const entry of this.gates.values()) {
      if (entry.selRing.visible) {
        entry.selRing.setScale(0.98 + 0.04 * Math.sin(this.clock * 5.0))
      }
    }

    // Update chatter bubbles
    for (let i = this.chatterBubbles.length - 1; i >= 0; i--) {
      const b = this.chatterBubbles[i]
      b.life -= rawDt
      if (b.life <= 0) {
        b.container.destroy()
        this.chatterBubbles.splice(i, 1)
      }
    }

    // Update dying sprites
    for (let i = this.dyingSprites.length - 1; i >= 0; i--) {
      const d = this.dyingSprites[i]
      d.life -= rawDt
      if (d.life <= 0) {
        d.container.destroy()
        this.dyingSprites.splice(i, 1)
      }
    }

    // Update & render pooled combat juice (particles, homing coins/gems, shock rings)
    this._updateAndRenderJuice(rawDt)
    this._updateWeather(rawDt)

    // 3. Day courtyard strolling + funny chatter
    if (this.phase === 'day') {
      this._updateDayStroll(rawDt)
    }

    // 4. Night combat simulation step.
    // Substep by real elapsed time so a slow phone (e.g. 250ms frames) keeps
    // combat at real speed instead of slow-motion; cap total catch-up at
    // 0.3s per frame to avoid a spiral after a long stall/tab switch.
    if (this.phase === 'night' && this.run) {
      let remaining = Math.min(0.3, (Number(delta) || 16) / 1000)
      const events = []
      let hudChanged = false
      let snapshot = null
      while (remaining > 0) {
        const step = Math.min(remaining, 1 / 30)
        const res = stepNight(this.run, step)
        events.push(...res.events)
        hudChanged = hudChanged || res.hudChanged
        snapshot = res.snapshot
        remaining -= step
        if (this.run.phase !== 'night') break
      }
      if (events.length > 0) {
        this._handleCombatEvents(events)
      }
      this._syncBattleSprites()
      this._refreshGateVisuals()

      if (snapshot && (hudChanged || this.clock - this.lastHudPush >= 0.09)) {
        this.lastHudPush = this.clock
        eventBus.emit(EVENTS.HUD_UPDATE, snapshot)
      }
    }
  }

  _updateDayStroll(dt) {
    for (const u of this.dayUnits.values()) {
      if (u.waitTimer > 0) {
        u.waitTimer -= dt
        this._playUnitAnim(u, 'hero', u.id, 'idle')
        if (u.waitTimer <= 0) {
          // Gentle patrol step near this hero's clear plaza/meadow spot (never walks through buildings).
          const home = DAY_HERO_SPOTS[u.spotIdx ?? 0] || { x: u.x, y: u.y }
          u.goalX = home.x + (Math.random() - 0.5) * 24
          u.goalY = home.y + (Math.random() - 0.5) * 14
        }
        continue
      }

      const d = dist(u.x, u.y, u.goalX, u.goalY)
      if (d < 4) {
        u.waitTimer = 1.8 + Math.random() * 2.8
        this._playUnitAnim(u, 'hero', u.id, 'idle')
      } else {
        const move = Math.min(d, 46 * dt)
        const nx = u.x + ((u.goalX - u.x) / d) * move
        const ny = u.y + ((u.goalY - u.y) / d) * move
        if (u.sprite.setFlipX) u.sprite.setFlipX(nx < u.x)
        u.x = nx
        u.y = ny
        u.container.setPosition(Math.round(u.x), Math.round(u.y))
        u.container.setDepth(DEPTH.UNITS_BASE + Math.round(u.y * 0.02))
        this._playUnitAnim(u, 'hero', u.id, 'walk')
      }
    }

    this.chatterTimer -= dt
    if (this.chatterTimer <= 0 && this.dayUnits.size > 0 && DAY_CHATTER.length > 0) {
      // Rarer chatter on short phone screens — town first, jokes second.
      const isShort = (this.scale.height || 576) <= 500
      this.chatterTimer = isShort ? 9 + Math.random() * 5 : 5.4 + Math.random() * 3.2
      if (this.chatterBubbles.length < 1) {
        const list = [...this.dayUnits.values()]
        const pick = list[Math.floor(Math.random() * list.length)]
        const line = DAY_CHATTER[Math.floor(Math.random() * DAY_CHATTER.length)]
        this._spawnChatter(pick.x, pick.y, line, 3400)
      }
    }
  }

  _bindEvents() {
    this.unsubs.push(
      eventBus.on(EVENTS.CMD_START_NIGHT, () => {
        this._startNight()
      }),
      eventBus.on(EVENTS.CMD_DISPATCH, (payload) => {
        if (!this.run || this.phase !== 'night') return
        const gateKey = payload?.gateKey || this.selectedGate
        const res = dispatchHero(this.run, payload?.heroUid, gateKey)
        if (res.ok) {
          this._handleCombatEvents(res.events)
          eventBus.emit(EVENTS.HUD_UPDATE, getNightSnapshot(this.run))
        }
      }),
      eventBus.on(EVENTS.CMD_RALLY_HORN, () => {
        if (!this.run || this.phase !== 'night') return
        const res = triggerRallyHorn(this.run)
        if (res.ok) {
          this._triggerRallyVisuals(res.events)
          eventBus.emit(EVENTS.HUD_UPDATE, getNightSnapshot(this.run))
        }
      }),
      eventBus.on(EVENTS.CMD_SPEED, (payload) => {
        if (!this.run) return
        this.run.speed = payload?.speed === 2 ? 2 : 1
        this.run.hudDirty = true
        eventBus.emit(EVENTS.HUD_UPDATE, getNightSnapshot(this.run))
      }),
      eventBus.on(EVENTS.CMD_PAUSE, (payload) => {
        if (payload?.source === 'orientation') {
          const next = Boolean(payload.paused)
          if (next === this.orientationPaused) return
          this.orientationPaused = next
          if (next) {
            this.tweens?.pauseAll?.()
            setMusicState('off', this.save?.settings)
          } else {
            this.tweens?.resumeAll?.()
            this._computeCameraTargets(false)
            setMusicState(this.phase === 'night' ? 'night' : 'day', this.save?.settings)
          }
          return
        }
        if (!this.run) return
        this.run.paused = Boolean(payload?.paused)
        this.run.hudDirty = true
        eventBus.emit(EVENTS.HUD_UPDATE, getNightSnapshot(this.run))
      }),
      eventBus.on(EVENTS.CMD_RETURN_DAY, () => {
        this._returnToDay()
      }),
      eventBus.on(EVENTS.CMD_SYNC_SAVE, (payload) => {
        const nextSave = payload?.save
        if (!nextSave) return
        const prevChapter = this.chapterId
        const prevStage = this.save?.townStage || 1
        this.save = nextSave
        this.registry.set('save', nextSave)
        this.chapterId = nextSave.chapter || 1

        if (this.chapterId !== prevChapter) {
          this._buildEnvironment()
          // Rebuild lantern color to match new chapter palette
          for (const lp of this.lanternPools) lp.gfx.destroy()
          this.lanternPools = []
          this._buildMoodAndLanterns()
        }
        this._refreshBuildingBadges()
        this._refreshGateVisuals()
        this._buildStageDecor()
        if ((nextSave.townStage || 1) !== prevStage) {
          this._computeCameraTargets(false)
          if ((nextSave.townStage || 1) > prevStage) {
            this._celebrateStageUp(prevStage, nextSave.townStage)
          }
        }
        this._warmRosterTextures()
        if (this.phase === 'day') {
          this._syncDayUnits()
        }
        setMusicState(this.orientationPaused ? 'off' : this.phase === 'night' ? 'night' : 'day', this.save?.settings)
      }),
      eventBus.on(EVENTS.GATE_SELECT, (payload) => {
        if (payload?.gateKey && payload.gateKey !== this.selectedGate && GATES[payload.gateKey]) {
          this.selectedGate = payload.gateKey
          this._refreshGateVisuals()
          if (this.phase === 'night' && this.run && this.run.time > 0.5) {
            this._panTowardGate(payload.gateKey)
          }
        }
      }),
      eventBus.on(EVENTS.CMD_RECENTER, () => {
        this._recenterCamera()
      }),
    )

    this._onKeyDown = (e) => {
      if (this.orientationPaused || isEditableTarget(e.target)) return
      const key = (e.key || '').toLowerCase()
      if (key === 'w') this._selectGate('N', true)
      else if (key === 'd') this._selectGate('E', true)
      else if (key === 's') this._selectGate('S', true)
      else if (key === 'a') this._selectGate('W', true)
      else if (e.code === 'Space' && this.phase === 'night' && this.run && !this.run.paused) {
        e.preventDefault()
        const res = triggerRallyHorn(this.run)
        if (res.ok) {
          this._triggerRallyVisuals(res.events)
          eventBus.emit(EVENTS.HUD_UPDATE, getNightSnapshot(this.run))
        }
      } else if (/^[1-9]$/.test(key) && this.phase === 'night' && this.run && !this.run.paused) {
        const idx = Number(key) - 1
        const slot = this.run.roster[idx]
        if (slot) {
          const res = dispatchHero(this.run, slot.uid, this.selectedGate)
          if (res.ok) {
            this._handleCombatEvents(res.events)
            eventBus.emit(EVENTS.HUD_UPDATE, getNightSnapshot(this.run))
          }
        }
      }
    }
    window.addEventListener('keydown', this._onKeyDown)

    this._onResize = () => {
      if (this.orientationPaused) return
      this._computeCameraTargets(false)
    }
    this.scale.on('resize', this._onResize)
  }

  _installQaGetter() {
    if (typeof window === 'undefined') return
    const sceneRef = this
    this._qaOwner = true
    try {
      Object.defineProperty(window, '__FOUR_GATES__', {
        configurable: true,
        enumerable: false,
        get() {
          const r = sceneRef.run
          const caps = getTownCaps(sceneRef.save)
          const gates = {}
          for (const key of GATE_KEYS) {
            const g = r?.gates?.[key]
            gates[key] = Object.freeze({
              key,
              hp: g ? g.hp : caps.maxGateHp,
              maxHp: g ? g.maxHp : caps.maxGateHp,
              active: g ? g.active : false,
              breached: g ? g.breached : false,
              enemyCount: g ? g.enemyCount : 0,
              heroCount: g ? g.heroCount : 0,
              bossPresent: g ? g.bossPresent : false,
            })
          }
          return Object.freeze({
            phase: sceneRef.phase,
            night: r ? r.night : sceneRef.save?.night || 1,
            chapter: r ? r.chapterId : sceneRef.chapterId,
            keepHp: r ? r.keepHp : caps.maxKeepHp,
            maxKeepHp: r ? r.maxKeepHp : caps.maxKeepHp,
            supply: r ? Math.floor(r.supply) : Math.round(caps.maxSupply * BALANCE.startSupplyRatio),
            maxSupply: r ? r.maxSupply : caps.maxSupply,
            rallyCharge: r ? Math.floor(r.rallyCharge) : BALANCE.rallyStartCharge,
            rallyActive: r ? r.rallyTimer > 0 : false,
            speed: r ? r.speed : 1,
            paused: r ? r.paused : false,
            selectedGate: sceneRef.selectedGate,
            townStage: sceneRef.save?.townStage || 1,
            cam: Object.freeze({
              x: Math.round(sceneRef.camCurX),
              y: Math.round(sceneRef.camCurY),
              zoom: Number(sceneRef.camCurZoom.toFixed(3)),
              free: sceneRef.camFree,
            }),
            activeHeroes: r ? r.heroes.length : sceneRef.dayUnits.size,
            activeEnemies: r ? r.enemies.length : 0,
            remainingEnemies: r ? r.enemies.length + r.spawnQueue.length : 0,
            gates: Object.freeze(gates),
          })
        },
      })
    } catch {
      // Ignore if host environment forbids defining properties on window
    }
  }

  _cleanup() {
    for (const unsub of this.unsubs) unsub()
    this.unsubs = []

    if (this._onKeyDown) {
      window.removeEventListener('keydown', this._onKeyDown)
      this._onKeyDown = null
    }
    if (this._onResize) {
      this.scale.off('resize', this._onResize)
      this._onResize = null
    }
    if (this.moodTween) {
      this.moodTween.stop()
      this.moodTween = null
    }
    if (this.spriteLoader) {
      this.spriteLoader.destroy()
      this.spriteLoader = null
    }
    this._clearChatter()
    this._clearDayUnits()
    this._clearBattleSprites()
    this._clearEnv()
    for (const lp of this.lanternPools) lp.gfx.destroy()
    this.lanternPools = []
    for (const c of this.clouds) c.container.destroy()
    this.clouds = []
    for (const b of this.birds) b.gfx.destroy()
    this.birds = []

    if (this._qaOwner && typeof window !== 'undefined') {
      try {
        delete window.__FOUR_GATES__
      } catch {
        // Ignore teardown issues
      }
      this._qaOwner = false
    }
  }
}
