// Graveyard Defense core engine: Phaser scene + game state machine.
// Build before the wave (free wall/island placement, sweep arcs), abilities
// during the wave, dense pooled skeleton streams, campaign + endless.
import Phaser from 'phaser'
import {
  MAPS, WEAPONS, ENEMIES, ABILITIES, META_UPGRADES,
  WORLD_L, WORLD_P, orientMap,
  wavePlan, turretStats, upgradeCost,
} from '../data/gameData.js'
import { createTextures, drawMapTexture } from '../art/textures.js'
import { FX_SHEETS } from '../art/fxManifest.js'
import { SoundBank } from '../audio/sfx.js'
import { UI } from '../ui/menus.js'
import { loadSave, storeSave, metaEffects, metaCost, metaLevel } from './save.js'

export const WORLD_W = WORLD_L.w
export const WORLD_H = WORLD_L.h

const STREAK_BONUSES = { 25: 10, 50: 20, 100: 35, 200: 50, 350: 75 }
const DEMO_TURRET_IDS = ['ballista', 'cannon', 'frost', 'tesla', 'flamer']
const ZERO_FX = {
  startCoins: 0, health: 0, damagePct: 0, ratePct: 0, rangePct: 0,
  coinPct: 0, abilityCdPct: 0, sellPct: 0, interestPct: 0, metaPct: 0,
  turretCap: 0,
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const dist2 = (x1, y1, x2, y2) => (x1 - x2) ** 2 + (y1 - y2) ** 2
const angleLerp = (a, b, t) => {
  let d = (b - a) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return a + d * t
}

function segDist(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy || 1
  const t = clamp(((px - a[0]) * dx + (py - a[1]) * dy) / len2, 0, 1)
  const x = a[0] + t * dx, y = a[1] + t * dy
  return { d: Math.hypot(px - x, py - y), x, y }
}

const FX_META = Object.fromEntries(FX_SHEETS.map(f => [f.key, f]))

export class GraveyardGame {
  constructor() {
    this.save = loadSave()
    this.sound = new SoundBank()
    this.sound.setVolumes(this.save.settings.music, this.save.settings.sfx)
    this.screen = 'title'
    this.state = 'menu' // menu | build | battle | report
    this.paused = false
    this.muted = (this.save.settings.music === 0 && this.save.settings.sfx === 0)
    this.savedVol = { music: this.save.settings.music || 0.5, sfx: this.save.settings.sfx || 0.8 }
    this.speed = 1
    this.isPortrait = false
    this.worldW = WORLD_L.w
    this.worldH = WORLD_L.h
    this.baseMap = MAPS[0]
    this.map = MAPS[0]
    this.mode = 'campaign'
    this.demoMode = false
    this.demoSpawnTimer = 0
    this.fx = { ...ZERO_FX }
    this.enemies = []
    this.turrets = []
    this.projectiles = []
    this.corpses = []
    this.effects = [] // transient sprites {sprite, life, maxLife, grow, startScale, endScale, baseAlpha, spin}
    this.decals = []  // lingering craters / frost rings / acid puddles
    this.popups = []  // floating text popups
    this.arcLines = [] // transient zap/tracer/ring vectors
    this.exitGlows = [] // pulsing torch_pool sprites at exit gatehouse(s)
    this.exitGlow = null
    this.visibleHotbarWeapons = []
    this.selectedWeapon = null
    this.selectedTurret = null
    this.armedAbility = null
    this.abilityCd = {}
    this.ghostAngle = 0
    this.hudTimer = 0
    this.minimapTimer = 0
    this.minimapOpen = false
    this.autoAbilities = false
    this.hitStop = 0
    this.lastDeathFx = 0
    this.lastImpactFx = 0
    this.streak = 0
    this.streakTimer = 0
    this.lowHpWarned = false
    this.waveTotal = 0
    this.time = 0

    this.ui = new UI(document.getElementById('ui'), {
      onPlay: () => { this.unlockAudio(); this.ui.showMapSelect(this.save, MAPS) },
      onMap: (mapId, mode) => { this.unlockAudio(); this.startRun(mapId, mode) },
      onMetaOpen: () => this.ui.showMeta(this.save, META_UPGRADES),
      onMetaBuy: (id) => this.buyMeta(id),
      onSettings: (s) => {
        this.save.settings = { ...this.save.settings, ...s }
        this.muted = (this.save.settings.music === 0 && this.save.settings.sfx === 0)
        if (!this.muted) this.savedVol = { music: this.save.settings.music, sfx: this.save.settings.sfx }
        this.sound.setVolumes(this.save.settings.music, this.save.settings.sfx)
        this.ui.setMuted?.(this.muted)
        storeSave(this.save)
      },
      onToggleMute: () => this.toggleMute(),
      onToggleMinimap: () => this.toggleMinimap(),
      onToggleAuto: () => this.toggleAuto(),
      onMinimapJump: (fx, fy) => this.jumpToMinimapFrac(fx, fy),
      onCancelWeapon: () => this.selectWeapon(null, true),
      onInfo: () => {
        const m = this.map?.mechanic
        this.ui.toast(m ? `${m.name}: ${m.desc}` : `${this.map.name}: Place turrets on walls/islands and hold the gate.`)
      },
      onHowTo: () => this.ui.showHowTo(),
      onBack: () => this.showTitle(),
      onSelectWeapon: (id) => this.selectWeapon(id),
      onStartWave: () => this.startWave(),
      onAbility: (id) => this.armAbility(id),
      onSpeed: (n) => { this.speed = n; this.sound.play('click') },
      onPause: () => { this.paused = true; this.ui.showPause() },
      onResume: () => { this.paused = false; this.ui.hidePause() },
      onRestart: () => { this.paused = false; this.ui.hidePause(); this.startRun(this.baseMap.id, this.mode) },
      onQuit: () => { this.paused = false; this.ui.hidePause(); this.showTitle() },
      onUpgradeTurret: () => this.upgradeTurret(),
      onSellTurret: () => this.sellTurret(),
      onRotateAim: (dir) => this.rotateAim(dir),
      onClosePanel: () => this.selectTurret(null),
    })

    const game = this
    this.phaser = new Phaser.Game({
      type: Phaser.AUTO,
      parent: 'game',
      backgroundColor: '#1b1f23',
      scale: {
        mode: Phaser.Scale.RESIZE,
        width: '100%',
        height: '100%',
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      render: { antialias: true, roundPixels: false },
      scene: {
        preload() { game.onPreload(this) },
        create() { game.onCreate(this) },
        update(t, dt) { game.onUpdate(Math.min(dt, 50) / 1000) },
      },
    })
    this.MAPS = MAPS; this.WEAPONS = WEAPONS; this.ENEMIES = ENEMIES
    this.ABILITIES = ABILITIES; this.META_UPGRADES = META_UPGRADES
    this.ui.setMuted?.(this.muted)
    window.__game = this // QA hook
  }

  unlockAudio() {
    this.sound.resume()
    if (this.state === 'menu') this.sound.startMusic('menu')
  }

  toggleMute() {
    this.unlockAudio()
    this.muted = !this.muted
    if (this.muted) {
      if (this.save.settings.music > 0 || this.save.settings.sfx > 0) {
        this.savedVol = { music: this.save.settings.music, sfx: this.save.settings.sfx }
      }
      this.save.settings = { ...this.save.settings, music: 0, sfx: 0 }
      this.sound.setVolumes(0, 0)
    } else {
      const m = this.savedVol.music || 0.5
      const s = this.savedVol.sfx || 0.8
      this.save.settings = { ...this.save.settings, music: m, sfx: s }
      this.sound.setVolumes(m, s)
      this.sound.play('click')
    }
    this.ui.setMuted?.(this.muted)
    storeSave(this.save)
  }

  toggleMinimap() {
    this.minimapOpen = !this.minimapOpen
    this.ui.setMinimapOpen?.(this.minimapOpen && (this.state === 'build' || this.state === 'battle'))
    this.sound.play('click')
    this.drawMinimap()
  }

  toggleAuto() {
    this.autoAbilities = !this.autoAbilities
    this.ui.setAutoAbilities?.(this.autoAbilities)
    this.ui.toast(this.autoAbilities ? 'Auto abilities ON' : 'Auto abilities OFF')
    this.sound.play('click')
  }

  jumpToMinimapFrac(fx, fy) {
    if (!this.scene) return
    const cam = this.scene.cameras.main
    cam.centerOn(clamp(fx, 0, 1) * this.worldW, clamp(fy, 0, 1) * this.worldH)
    this.clampCamera()
    this.drawMinimap()
  }

  detectPortrait() {
    if (!this.scene) {
      return typeof window !== 'undefined' ? window.innerHeight > window.innerWidth * 1.05 : false
    }
    const cam = this.scene.cameras.main
    return cam.height > cam.width * 1.05
  }

  ensureMapTexture(baseMap, portrait = this.detectPortrait()) {
    const bm = baseMap || MAPS[0]
    const p = !!portrait
    const mapKey = p ? `map_${bm.id}_p` : `map_${bm.id}`
    const miniKey = p ? `minimap_${bm.id}_p` : `minimap_${bm.id}`
    if (this.scene && (!this.scene.textures.exists(mapKey) || !this.scene.textures.exists(miniKey))) {
      drawMapTexture(this.scene, bm, { portrait: p })
    }
    this.isPortrait = p
    this.worldW = p ? WORLD_P.w : WORLD_L.w
    this.worldH = p ? WORLD_P.h : WORLD_L.h
    this.baseMap = bm
    this.map = orientMap(bm, p)
    if (this.mapImage && this.scene?.textures.exists(mapKey)) {
      this.mapImage.setTexture(mapKey)
    }
    return mapKey
  }

  defaultCenter() {
    return {
      x: this.worldW / 2,
      y: this.isPortrait ? this.worldH * 0.56 : this.worldH / 2,
    }
  }

  minZoom() {
    if (!this.scene) return 0.4
    const cam = this.scene.cameras.main
    return Math.min(cam.width / this.worldW, cam.height / this.worldH)
  }

  idealStartZoom() {
    if (!this.scene) return 0.5
    const cam = this.scene.cameras.main
    if (this.isPortrait) {
      // Portrait (1080x1720): fill 100% phone width, ZERO sidebars
      return cam.width / this.worldW
    }
    // Ultra-wide landscape phones (> 2.0 aspect): fill 100% width with ZERO sidebars
    if (cam.height > 0 && cam.width / cam.height > 2.0) {
      return cam.width / this.worldW
    }
    // Standard ~16:9 desktop: frame entire canyon cleanly
    return Math.min(cam.width / this.worldW, cam.height / this.worldH)
  }

  canAffordAnyMeta() {
    const bones = this.save?.meta || 0
    for (const u of META_UPGRADES) {
      const lvl = metaLevel(this.save, u.id)
      if (lvl < u.max && bones >= metaCost(u, lvl)) return true
    }
    return false
  }

  shake(duration, intensity) {
    if (this.demoMode || !this.scene) return
    this.scene.cameras.main.shake(duration, intensity)
  }

  reorientEntities(fromPortrait, toPortrait) {
    if (fromPortrait === toPortrait) return
    const ratio = WORLD_P.h / WORLD_L.w
    const invRatio = WORLD_L.w / WORLD_P.h
    const mapPt = (x, y) => toPortrait
      ? [Math.round(y), Math.round(x * ratio)]
      : [Math.round(y * invRatio), Math.round(x)]
    const mapAng = (a) => {
      const cx = Math.cos(a), cy = Math.sin(a)
      return toPortrait ? Math.atan2(cx * ratio, cy) : Math.atan2(cx, cy * invRatio)
    }
    for (const t of this.turrets) {
      const [nx, ny] = mapPt(t.x, t.y)
      t.x = nx; t.y = ny
      t.baseAngle = mapAng(t.baseAngle)
      t.angle = mapAng(t.angle)
      t.sprite.setPosition(nx, ny).setRotation(t.angle)
    }
    for (const e of this.enemies) {
      const [nx, ny] = mapPt(e.x, e.y)
      e.x = nx; e.y = ny
      const ri = clamp(e.routeIdx || 0, 0, Math.max(0, (this.map.routes?.length || 1) - 1))
      e.route = this.map.routes[ri] || this.map.routes[0]
      e.sprite.setPosition(nx, ny)
      const [kx, ky] = toPortrait ? [e.kby || 0, (e.kbx || 0) * ratio] : [(e.kby || 0) * invRatio, e.kbx || 0]
      e.kbx = kx; e.kby = ky
    }
    for (const p of this.projectiles) {
      const [nx, ny] = mapPt(p.x, p.y)
      const [tx, ty] = mapPt(p.tx, p.ty)
      p.x = nx; p.y = ny; p.tx = tx; p.ty = ty
      const [vx, vy] = toPortrait ? [p.vy, p.vx * ratio] : [p.vy * invRatio, p.vx]
      p.vx = vx; p.vy = vy
      p.sprite.setPosition(nx, ny).setRotation(Math.atan2(vy, vx))
    }
    for (const c of this.corpses) {
      const [nx, ny] = mapPt(c.x, c.y)
      c.x = nx; c.y = ny
      c.sprite.setPosition(nx, ny)
    }
    for (const pit of this.pits || []) {
      const [nx, ny] = mapPt(pit.x, pit.y)
      pit.x = nx; pit.y = ny
      this.updatePitVisual(pit)
    }
    // Clear ephemeral decals so circles don't linger off-path after an orientation flip
    for (const d of this.decals) d.sprite.destroy()
    this.decals = []
  }

  weaponCap(w) {
    if (!w || w.id === 'burrow-pit') return Infinity
    return (w.maxPlaced || 3) + (this.fx?.turretCap || 0)
  }

  weaponCounts() {
    const out = {}
    for (const t of this.turrets) {
      out[t.weapon.id] = (out[t.weapon.id] || 0) + 1
    }
    return out
  }

  weaponCapsMap() {
    const out = {}
    for (const w of this.hotbarWeapons || WEAPONS) {
      if (w.id === 'burrow-pit') continue
      out[w.id] = this.weaponCap(w)
    }
    return out
  }

  playAt(name, x, opts = {}) {
    if (this.demoMode) return
    let pan = 0
    if (this.scene && Number.isFinite(x)) {
      const cam = this.scene.cameras.main
      const halfW = (cam.width / cam.zoom) * 0.5
      pan = clamp((x - cam.midPoint.x) / Math.max(1, halfW), -0.85, 0.85) * 0.65
    }
    this.sound.play(name, { ...opts, pan })
  }

  onPreload(scene) {
    for (const fx of FX_SHEETS) scene.load.atlas(fx.key, fx.png, fx.json)
  }

  // ---------- scene setup ----------
  onCreate(scene) {
    this.scene = scene
    createTextures(scene, { WEAPONS, ENEMIES, ABILITIES })
    for (const e of ENEMIES) {
      const key = `enemy_${e.id}`
      if (scene.textures.exists(key) && !scene.anims.exists(`${key}_walk`)) {
        scene.anims.create({
          key: `${key}_walk`,
          frames: scene.anims.generateFrameNumbers(key, { start: 0, end: 3 }),
          frameRate: 7, repeat: -1,
        })
      }
    }
    for (const fx of FX_SHEETS) {
      if (scene.textures.exists(fx.key) && !scene.anims.exists(fx.key)) {
        const frames = scene.anims.generateFrameNames(fx.key)
        if (frames.length) scene.anims.create({ key: fx.key, frames, frameRate: fx.fps || 18, repeat: fx.loop ? -1 : 0 })
      }
    }
    const initKey = this.ensureMapTexture(MAPS[0], this.detectPortrait())
    this.mapImage = scene.add.image(0, 0, initKey).setOrigin(0).setDepth(0)
    this.decalLayer = scene.add.container(0, 0).setDepth(1.5)
    this.corpseLayer = scene.add.container(0, 0).setDepth(2)
    this.coverageGfx = scene.add.graphics().setDepth(2.6)
    this.enemyLayer = scene.add.container(0, 0).setDepth(4)
    this.hpGfx = scene.add.graphics().setDepth(5)
    this.turretLayer = scene.add.container(0, 0).setDepth(6)
    this.turretMetaGfx = scene.add.graphics().setDepth(7)
    this.projLayer = scene.add.container(0, 0).setDepth(8)
    this.arcGfx = scene.add.graphics().setDepth(9.5)
    this.fxLayer = scene.add.container(0, 0).setDepth(10)
    this.ghostGfx = scene.add.graphics().setDepth(12)
    this.ghost = scene.add.image(0, 0, `turret_${WEAPONS[0].id}`).setDepth(13).setVisible(false).setAlpha(0.85)

    const cam = scene.cameras.main
    cam.removeBounds()
    const dc = this.defaultCenter()
    cam.setZoom(this.idealStartZoom())
    cam.centerOn(dc.x, dc.y)
    this.clampCamera()

    scene.scale.on('resize', () => {
      if (!this.scene) return
      const mainCam = this.scene.cameras.main
      const nowPortrait = this.detectPortrait()
      if (nowPortrait !== this.isPortrait) {
        if (this.state === 'menu') {
          this.startTitleDemo()
          return
        }
        const prevPortrait = this.isPortrait
        this.ensureMapTexture(this.baseMap, nowPortrait)
        this.reorientEntities(prevPortrait, nowPortrait)
        const c = this.defaultCenter()
        mainCam.setZoom(this.idealStartZoom())
        mainCam.centerOn(c.x, c.y)
        this.clampCamera()
        this.spawnExitGlow()
        this.drawCoverageOverlay()
        this.drawMinimap()
        return
      }
      const minZ = this.minZoom()
      if (mainCam.zoom < minZ) mainCam.setZoom(minZ)
      this.clampCamera()
      this.drawMinimap()
    })

    this.setupInput()
    this.showTitle()
  }

  showTitle() {
    this.state = 'menu'
    this.paused = false
    this.speed = 1
    this.ui.setMinimapOpen?.(false)
    this.ui.hideScreens()
    this.startTitleDemo()
    this.ui.showTitle(this.save, { hasAffordableMeta: this.canAffordAnyMeta() })
    this.sound.startMusic('menu')
  }

  startTitleDemo() {
    this.clearBattlefield()
    this.demoMode = true
    this.demoSpawnTimer = 0
    this.time = 0
    this.fx = { ...ZERO_FX }
    this.ensureMapTexture(MAPS[0], this.detectPortrait())
    if (!this.scene) return
    const cam = this.scene.cameras.main
    const dc = this.defaultCenter()
    cam.setZoom(this.idealStartZoom())
    cam.centerOn(dc.x, dc.y)
    this.clampCamera()
    this.spawnExitGlow()

    // Place 5 demo turrets on central bastion pads facing the nearest canyon road
    const islands = this.map.islands || []
    const padIndices = [2, 3, 4, 5, 6]
    const used = new Set()
    DEMO_TURRET_IDS.forEach((wid, i) => {
      const w = WEAPONS.find(x => x.id === wid)
      if (!w || !islands.length) return
      let idx = clamp(padIndices[i] ?? i, 0, islands.length - 1)
      while (used.has(idx) && used.size < islands.length) idx = (idx + 1) % islands.length
      used.add(idx)
      const isl = islands[idx]
      const px = Array.isArray(isl) ? isl[0] : isl.x
      const py = Array.isArray(isl) ? isl[1] : isl.y
      const near = this.nearestRoutePoint(px, py)
      const baseAngle = Math.atan2(near.y - py, near.x - px)
      const sprite = this.scene.add.image(px, py, `turret_${w.id}`).setDepth(6).setRotation(baseAngle)
      this.turretLayer.add(sprite)
      const turret = {
        weapon: w, level: 2, x: px, y: py, sprite, baseAngle, angle: baseAngle,
        phase: i * 1.15, cooldown: Math.random() * 0.25,
        invested: w.cost, stats: null, recoil: 0,
      }
      turret.stats = this.computeStats(turret)
      sprite.setScale(1 + (turret.level - 1) * 0.07)
      this.turrets.push(turret)
    })

    // Seed an active opening skeleton pack marching down all branches for frame 1 drama
    const routes = this.map.routes || []
    const grunt = ENEMIES.find(e => e.id === 'skeleton') || ENEMIES[0]
    const runner = ENEMIES.find(e => e.id === 'runner') || grunt
    const armored = ENEMIES.find(e => e.id === 'armored') || grunt
    if (routes.length) {
      for (let i = 0; i < 24; i++) {
        const ri = i % routes.length
        const route = routes[ri]
        const def = i % 7 === 0 ? armored : (i % 4 === 0 ? runner : grunt)
        const e = this.spawnEnemy(def, 1.45, 1.05, route, ri)
        const wp = clamp(1 + Math.floor((i / 24) * Math.max(1, route.length - 4)), 1, route.length - 2)
        const prev = route[wp - 1], next = route[wp]
        const t = Math.random()
        e.wp = wp
        e.x = prev[0] + (next[0] - prev[0]) * t + (Math.random() - 0.5) * 32
        e.y = prev[1] + (next[1] - prev[1]) * t + (Math.random() - 0.5) * 32
        e.sprite.setPosition(e.x, e.y)
      }
    }
  }

  clearBattlefield() {
    for (const e of this.enemies) e.sprite.destroy()
    for (const t of this.turrets) t.sprite.destroy()
    for (const p of this.projectiles) p.sprite.destroy()
    for (const c of this.corpses) c.sprite.destroy()
    for (const f of this.effects) f.sprite.destroy()
    for (const d of this.decals) d.sprite.destroy()
    for (const pop of this.popups) pop.text.destroy()
    for (const p of this.pits || []) p.sprite.destroy()
    for (const g of this.exitGlows || []) g.sprite.destroy()
    this.scene?.time?.removeAllEvents?.()
    this.scene?.tweens?.killAll?.()
    this.fxLayer?.removeAll(true)
    this.decalLayer?.removeAll(true)
    this.corpseLayer?.removeAll(true)
    this.enemyLayer?.removeAll(true)
    this.turretLayer?.removeAll(true)
    this.projLayer?.removeAll(true)
    this.exitGlows = []
    this.exitGlow = null
    this.pits = []
    this.enemies = []; this.turrets = []; this.projectiles = []
    this.corpses = []; this.effects = []; this.decals = []
    this.popups = []; this.arcLines = []
    this.hitStop = 0
    this.demoMode = false
    this.streak = 0
    this.streakTimer = 0
    this.lowHpWarned = false
    this.selectedWeapon = null; this.selectedTurret = null; this.armedAbility = null
    if (this.ghost) this.ghost.setVisible(false)
    if (this.ghostGfx) this.ghostGfx.clear()
    if (this.coverageGfx) this.coverageGfx.clear()
    if (this.arcGfx) this.arcGfx.clear()
    if (this.hpGfx) this.hpGfx.clear()
    if (this.turretMetaGfx) this.turretMetaGfx.clear()
    this.dismissToast()
  }

  dismissToast() {
    if (typeof this.ui?.clearToast === 'function') {
      this.ui.clearToast()
      return
    }
    const el = this.ui?.el?.toast
    if (el) {
      el.classList.remove('gd-toast-show')
      clearTimeout(this.ui._toastTimer)
    }
  }

  // ---------- run lifecycle ----------
  weaponUnlocked(w) {
    if (!w.unlock) return true
    if (w.unlock.meta) return metaLevel(this.save, w.unlock.meta) > 0
    if (w.unlock.map) return (this.save.stars[w.unlock.map] || 0) > 0
    return true
  }

  startRun(mapId, mode) {
    const baseMap = MAPS.find(m => m.id === mapId) || MAPS[0]
    this.mode = mode || 'campaign'
    this.fx = metaEffects(this.save, META_UPGRADES)
    this.clearBattlefield()
    this.ensureMapTexture(baseMap, this.detectPortrait())
    this.state = 'build'
    this.paused = false
    this.speed = 1
    this.wave = 0
    this.waveTotal = 0
    this.streak = 0
    this.streakTimer = 0
    this.lowHpWarned = false
    this.coins = Math.round(this.map.startCoins + this.fx.startCoins)
    this.maxHealth = Math.round(this.map.health + this.fx.health)
    this.health = this.maxHealth
    this.kills = 0
    this.coinsEarned = 0
    this.metaEarned = 0
    this.killBonesPaid = 0
    this.spawnLeft = 0
    this.spawnTimer = 0
    this.time = 0
    this.bridgeTimer = undefined
    this.mechanicTimer = this.map.mechanic?.interval || 12
    this.abilityCd = {}
    for (const a of ABILITIES) this.abilityCd[a.id] = 0
    this.save.stats.runs++
    storeSave(this.save)

    const cam = this.scene.cameras.main
    const dc = this.defaultCenter()
    cam.setZoom(this.idealStartZoom())
    cam.centerOn(dc.x, dc.y)
    this.clampCamera()
    this.spawnExitGlow()
    this.minimapOpen = false
    this.ui.setMinimapOpen?.(this.minimapOpen)
    this.ui.setAutoAbilities?.(this.autoAbilities)

    this.ui.hideScreens()
    this.setupMechanic()
    this.ui.showHUD()
    const unlockedIds = WEAPONS.filter(w => this.weaponUnlocked(w)).map(w => w.id)
    const unlockedSet = new Set(unlockedIds)
    // Put usable unlocked weapons first so slots 1..4 are always ready to build
    const ordered = [
      ...WEAPONS.filter(w => unlockedSet.has(w.id)),
      ...WEAPONS.filter(w => !unlockedSet.has(w.id)),
    ]
    const hotbarWeapons = this.map.mechanic?.type === 'burrow'
      ? [{ id: 'burrow-pit', name: 'Burrow Pit', kind: 'pit', cost: this.map.mechanic.cost || 35,
           desc: 'Dig on the road: skeletons fall in until it fills with corpses.' }, ...ordered]
      : ordered
    if (this.map.mechanic?.type === 'burrow') {
      unlockedIds.push('burrow-pit')
      unlockedSet.add('burrow-pit')
    }
    this.hotbarWeapons = hotbarWeapons
    this.visibleHotbarWeapons = hotbarWeapons.filter(w => unlockedSet.has(w.id))
    this.ui.showHotbar(hotbarWeapons, null, this.coins, unlockedIds, this.weaponCounts(), this.weaponCapsMap())
    this.ui.showAbilities(ABILITIES, this.abilityFractions(), null)
    this.ui.setHint('')
    this.sound.startMusic('menu')
    this.pushHUD()
    this.drawMinimap()
    this.drawCoverageOverlay()
  }

  startWave() {
    if (this.state !== 'build') return
    this.wave++
    this.plan = wavePlan(this.map, this.wave, this.mode === 'endless')
    this.waveTotal = this.plan.total
    this.lowHpWarned = false
    this.mechanicTimer = this.map.mechanic?.interval || 12
    this.spawnLeft = this.plan.total
    this.spawnTimer = 0
    this.state = 'battle'
    this.selectedWeapon = null
    this.ghost.setVisible(false)
    this.ghostGfx.clear()
    if (this.coverageGfx) this.coverageGfx.clear()
    this.selectTurret(null)
    this.ui.setHint('')
    this.dismissToast()
    this.sound.play('horn')
    if (this.plan.boss) this.sound.play('boss')
    this.sound.startMusic(this.plan.boss ? 'boss' : 'battle')
    this.ui.showBanner?.(`WAVE ${this.wave}`, 'HOLD THE CANYON!', 'wave')
    this.pushHUD()
  }

  waveCleared() {
    const bonus = Math.round((40 + this.wave * 12) * (1 + this.fx.coinPct))
    const interest = Math.round(this.coins * (0.04 + this.fx.interestPct))
    this.coins += bonus + interest
    const bones = Math.round((6 + this.wave * 2) * (1 + this.fx.metaPct))
    this.metaEarned += bones
    this.save.meta += bones
    this.save.stats.waves++
    const best = this.save.bestWave[this.baseMap.id] || 0
    if (this.wave > best) this.save.bestWave[this.baseMap.id] = this.wave
    storeSave(this.save)
    this.sound.play('waveClear')
    this.ui.showBanner?.(`WAVE ${this.wave} CLEARED!`, `+${bonus + interest}c · +${bones} Bones`, 'win')
    if (this.mode === 'campaign' && this.wave >= this.map.waves) return this.endRun(true)
    this.state = 'build'
    for (const pit of this.pits || []) { pit.filled = 0; this.updatePitVisual(pit) }
    this.sound.startMusic('menu')
    this.ui.setHint('')
    this.pushHUD()
    this.drawCoverageOverlay()
  }

  endRun(victory) {
    this.state = 'report'
    let stars = 0
    if (victory) {
      stars = this.health >= this.maxHealth * 0.75 ? 3 : this.health >= this.maxHealth * 0.4 ? 2 : 1
      if (stars > (this.save.stars[this.baseMap.id] || 0)) this.save.stars[this.baseMap.id] = stars
      const idx = MAPS.findIndex(m => m.id === this.baseMap.id)
      if (MAPS[idx + 1] && !this.save.unlockedMaps.includes(MAPS[idx + 1].id)) {
        this.save.unlockedMaps.push(MAPS[idx + 1].id)
      }
      this.save.stats.victories++
      const bones = Math.round(60 * (1 + this.fx.metaPct))
      this.metaEarned += bones
      this.save.meta += bones
    } else {
      // Incremental loop: losing still pays meaningful Bones so you upgrade and push further!
      const consolation = Math.round((8 + this.wave * 4 + this.kills * 0.08) * (1 + this.fx.metaPct))
      this.metaEarned += consolation
      this.save.meta += consolation
    }
    this.save.stats.kills += this.kills
    storeSave(this.save)
    this.sound.play(victory ? 'victory' : 'defeat')
    this.sound.startMusic('menu')
    this.ui.showReport({
      victory, waves: this.wave, kills: this.kills, coinsEarned: this.coinsEarned,
      metaEarned: this.metaEarned, stars, mapName: this.map.name, mode: this.mode,
      hasAffordableMeta: this.canAffordAnyMeta(),
    })
  }

  buyMeta(id) {
    const up = META_UPGRADES.find(u => u.id === id)
    if (!up) return
    const lvl = metaLevel(this.save, id)
    if (lvl >= up.max) return
    const cost = metaCost(up, lvl)
    if (this.save.meta < cost) { this.sound.play('invalid'); this.ui.toast('Not enough bones'); return }
    this.save.meta -= cost
    this.save.metaLevels[id] = lvl + 1
    storeSave(this.save)
    this.sound.play('upgrade')
    this.ui.showMeta(this.save, META_UPGRADES)
  }

  // ---------- input: pan / zoom / place / target ----------
  minimapRect() {
    if (!this.scene) return { x: 10, y: 48, w: 144, h: 81 }
    const cam = this.scene.cameras.main
    const compact = cam.height < 420
    const w = this.isPortrait ? (compact ? 76 : 108) : (compact ? 128 : 176)
    const h = Math.round(w * (this.worldH / this.worldW))
    return { x: 8, y: 46, w, h }
  }

  jumpToMinimap(px, py) {
    const r = this.minimapRect()
    const fx = clamp((px - r.x) / r.w, 0, 1)
    const fy = clamp((py - r.y) / r.h, 0, 1)
    const cam = this.scene.cameras.main
    cam.centerOn(fx * this.worldW, fy * this.worldH)
    this.clampCamera()
  }

  isOnMinimap(px, py) {
    if (!this.minimap || !this.minimap.visible) return false
    const r = this.minimapRect()
    return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h
  }

  setupInput() {
    const scene = this.scene
    this.pointers = new Map()
    this.drag = null
    this.minimapDragging = false
    scene.input.addPointer(2)
    scene.input.on('pointerdown', (p) => {
      this.unlockAudio()
      this.pointers.set(p.id, { x: p.x, y: p.y })
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()]
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: scene.cameras.main.zoom }
        this.drag = null
        return
      }
      this.drag = { sx: p.x, sy: p.y, camX: scene.cameras.main.scrollX, camY: scene.cameras.main.scrollY, moved: false, button: p.button }
    })
    scene.input.on('pointermove', (p) => {
      if (this.minimapDragging && p.isDown) {
        this.jumpToMinimap(p.x, p.y)
        return
      }
      if (this.pointers.has(p.id)) this.pointers.set(p.id, { x: p.x, y: p.y })
      if (this.pointers.size === 2 && this.pinch) {
        const [a, b] = [...this.pointers.values()]
        const d = Math.hypot(a.x - b.x, a.y - b.y)
        this.setZoom(this.pinch.zoom * d / Math.max(1, this.pinch.d))
        return
      }
      if (this.drag && p.isDown) {
        const dx = p.x - this.drag.sx, dy = p.y - this.drag.sy
        if (Math.abs(dx) + Math.abs(dy) > 14) this.drag.moved = true
        if (this.drag.moved && (this.state === 'build' || this.state === 'battle')) {
          const cam = scene.cameras.main
          cam.scrollX = this.drag.camX - dx / cam.zoom
          cam.scrollY = this.drag.camY - dy / cam.zoom
          this.clampCamera()
        }
      }
      this.updateGhost(p)
    })
    scene.input.on('pointerup', (p) => {
      if (this.minimapDragging) { this.minimapDragging = false; return }
      this.pointers.delete(p.id)
      if (this.pointers.size < 2) this.pinch = null
      if (!this.drag) return
      const wasDrag = this.drag.moved
      const button = this.drag.button
      this.drag = null
      if (wasDrag) return
      if (button === 2) { this.selectWeapon(null, true); this.selectTurret(null); return }
      this.handleTap(p)
    })
    scene.input.on('wheel', (p, _o, _dx, dy) => {
      if (this.state === 'build' || this.state === 'battle') {
        if (this.selectedWeapon && p.event && p.event.shiftKey) {
          this.ghostAngle += dy > 0 ? 0.12 : -0.12
        } else {
          this.setZoom(scene.cameras.main.zoom * (dy > 0 ? 0.9 : 1.1))
        }
      }
    })
    scene.input.keyboard.on('keydown', (ev) => {
      if (this.state === 'menu' || this.state === 'report') return
      const k = ev.key.toLowerCase()
      if (k >= '1' && k <= '8') {
        const list = (this.visibleHotbarWeapons && this.visibleHotbarWeapons.length)
          ? this.visibleHotbarWeapons
          : (this.hotbarWeapons || WEAPONS)
        const w = list[Number(k) - 1]
        if (w) this.selectWeapon(w.id)
      } else if (k === ' ') { ev.preventDefault(); this.startWave() }
      else if (k === 'escape') {
        if (this.selectedWeapon) this.selectWeapon(null, true)
        else if (this.state === 'build' || this.state === 'battle') {
          this.paused = !this.paused
          if (this.paused) this.ui.showPause(); else this.ui.hidePause()
        }
      } else if (k === 'q') this.rotateAim(-1)
      else if (k === 'e') this.rotateAim(1)
    })
    scene.input.mouse?.disableContextMenu()
  }

  setZoom(z) {
    const cam = this.scene.cameras.main
    const cx = cam.midPoint.x, cy = cam.midPoint.y
    cam.setZoom(clamp(z, this.minZoom(), 1.65))
    cam.centerOn(cx, cy)
    this.clampCamera()
  }

  clampCamera() {
    const cam = this.scene.cameras.main
    const halfW = (cam.width / cam.zoom) / 2
    const halfH = (cam.height / cam.zoom) / 2
    const bottomMargin = this.isPortrait ? 180 : 0
    const maxH = this.worldH + bottomMargin
    const cx = halfW * 2 >= this.worldW ? this.worldW / 2 : clamp(cam.midPoint.x, halfW, this.worldW - halfW)
    const cy = halfH * 2 >= maxH
      ? (this.isPortrait ? this.worldH * 0.56 : this.worldH / 2)
      : clamp(cam.midPoint.y, halfH, maxH - halfH)
    cam.centerOn(cx, cy)
  }

  handleTap(p) {
    const wx = p.worldX, wy = p.worldY
    if (this.state === 'battle' && this.armedAbility) {
      this.fireAbility(this.armedAbility, wx, wy)
      return
    }
    if (this.state !== 'build') return
    // tap existing turret -> panel
    const t = this.turrets.find(t => dist2(wx, wy, t.x, t.y) < 42 ** 2)
    if (t && !this.selectedWeapon) { this.selectTurret(t); return }
    if (this.selectedWeapon === 'burrow-pit') { this.digPit(wx, wy); return }
    if (this.selectedWeapon) {
      if (t) { this.selectTurret(t); return }
      this.tryPlace(wx, wy)
    } else if (!t) {
      this.selectTurret(null)
    }
  }

  selectWeapon(id, forceOff = false) {
    if (this.state !== 'build') return
    if (id === 'burrow-pit') {
      this.selectedWeapon = this.selectedWeapon === id ? null : id
      this.ghost.setVisible(false)
      this.ui.setHint(this.selectedWeapon ? 'Tap road to dig pit' : '')
      this.ui.updateHotbar(Math.floor(this.coins), this.selectedWeapon, this.weaponCounts(), this.weaponCapsMap())
      this.sound.play('click')
      return
    }
    const w = WEAPONS.find(w => w.id === id)
    if (id && w && !this.weaponUnlocked(w)) {
      this.sound.play('invalid')
      this.ui.toast(`${w.name} is locked — ${w.unlock?.meta ? 'unlock in Meta Upgrades' : 'clear the previous map'}`)
      return
    }
    if (id && w && !forceOff && (this.weaponCounts()[w.id] || 0) >= this.weaponCap(w)) {
      this.sound.play('invalid')
      this.ui.toast(`${w.name} cap reached (${this.weaponCap(w)}/${this.weaponCap(w)}) — upgrade War Garrisons!`)
      return
    }
    this.selectedWeapon = (!forceOff && this.selectedWeapon !== id) ? id : null
    this.ghostAngleManual = false
    this.selectTurret(null)
    if (this.selectedWeapon) {
      this.ghost.setTexture(`turret_${id}`).setVisible(true)
      this.ui.setHint('Tap a glowing stone bastion pad to build')
      this.sound.play('click')
    } else {
      this.ghost.setVisible(false)
      this.ghostGfx.clear()
      this.ui.setHint('')
    }
    this.drawCoverageOverlay()
    this.ui.updateHotbar(Math.floor(this.coins), this.selectedWeapon, this.weaponCounts(), this.weaponCapsMap())
  }

  nearestOpenPad(x, y, maxSnap = 90) {
    let best = null, bestD = maxSnap * maxSnap
    for (const isl of this.map.islands || []) {
      const [ix, iy] = Array.isArray(isl) ? isl : [isl.x, isl.y]
      if (this.turrets.some(t => dist2(ix, iy, t.x, t.y) < 36 ** 2)) continue
      const d = dist2(x, y, ix, iy)
      if (d < bestD) { bestD = d; best = { x: ix, y: iy } }
    }
    return best
  }

  placementValid(x, y) {
    return !!this.nearestOpenPad(x, y, 88)
  }

  nearestRoutePoint(x, y) {
    let best = { d: 1e9, x, y }
    for (const route of this.map.routes) {
      for (let i = 0; i < route.length - 1; i++) {
        const r = segDist(x, y, route[i], route[i + 1])
        if (r.d < best.d) best = r
      }
    }
    return best
  }

  tryPlace(x, y) {
    const w = WEAPONS.find(w => w.id === this.selectedWeapon)
    if (!w) return false
    const placed = this.weaponCounts()[w.id] || 0
    const cap = this.weaponCap(w)
    if (placed >= cap) {
      this.sound.play('invalid')
      this.ui.toast(`${w.name} cap reached (${placed}/${cap}) — upgrade War Garrisons!`)
      return false
    }
    if (this.coins < w.cost) {
      this.sound.play('invalid'); this.ui.toast('Not enough coins'); return false
    }
    const pad = this.nearestOpenPad(x, y, 88)
    if (!pad) {
      this.sound.play('invalid')
      this.ui.toast('Tap an empty stone turret pad')
      this.shake(90, 0.0022)
      return false
    }
    const near = this.nearestRoutePoint(pad.x, pad.y)
    const baseAngle = this.ghostAngleManual ? this.ghostAngle : Math.atan2(near.y - pad.y, near.x - pad.x)
    const sprite = this.scene.add.image(pad.x, pad.y, `turret_${w.id}`).setDepth(6)
    this.turretLayer.add(sprite)
    const turret = {
      weapon: w, level: 1, x: pad.x, y: pad.y, sprite, baseAngle, angle: baseAngle,
      phase: Math.random() * Math.PI * 2, cooldown: Math.random() * 0.2,
      invested: w.cost, stats: null, recoil: 0,
    }
    turret.stats = this.computeStats(turret)
    this.turrets.push(turret)
    this.coins -= w.cost
    sprite.setScale(0.3)
    this.scene.tweens.add({ targets: sprite, scaleX: 1, scaleY: 1, duration: 160, ease: 'Back.Out' })
    this.playAt('snap', pad.x)
    this.dismissToast()
    this.burst(pad.x, pad.y, 0xd8c9a3, 10, 72)
    this.addRing(pad.x, pad.y, 44, 0xf0e6cc, 0.28, 3.5)
    this.drawCoverageOverlay()
    if (this.coins < w.cost || (placed + 1) >= cap) this.selectWeapon(null, true)
    this.ui.updateHotbar(Math.floor(this.coins), this.selectedWeapon, this.weaponCounts(), this.weaponCapsMap())
    this.pushHUD()
    return true
  }

  computeStats(turret) {
    const s = { ...turretStats(turret.weapon, turret.level) }
    s.damage *= 1 + this.fx.damagePct
    s.rate *= 1 + this.fx.ratePct
    s.range *= 1 + this.fx.rangePct
    return s
  }

  drawCoverageOverlay() {
    if (!this.coverageGfx) return
    const g = this.coverageGfx
    g.clear()
    if (this.state !== 'build') return
    // Highlight all open bastion pads so players immediately see every valid turret slot
    if (this.selectedWeapon && this.selectedWeapon !== 'burrow-pit') {
      for (const isl of this.map.islands || []) {
        const [ix, iy] = Array.isArray(isl) ? isl : [isl.x, isl.y]
        if (this.turrets.some(t => dist2(ix, iy, t.x, t.y) < 36 ** 2)) continue
        g.fillStyle(0xe8c15a, 0.16)
        g.fillCircle(ix, iy, 36)
        g.lineStyle(3.2, 0xf2cf6c, 0.88)
        g.strokeCircle(ix, iy, 36)
      }
    }
    for (const t of this.turrets) {
      if (t === this.selectedTurret) continue
      const range = t.stats?.range || 300
      const arcDeg = t.weapon.arc || 70
      if (arcDeg >= 355) {
        g.fillStyle(0xf0e6cc, 0.08)
        g.fillCircle(t.x, t.y, range)
        g.lineStyle(2, 0xf0e6cc, 0.38)
        g.strokeCircle(t.x, t.y, range)
      } else {
        const arc = Phaser.Math.DegToRad(arcDeg)
        g.fillStyle(0xf0e6cc, 0.1)
        g.slice(t.x, t.y, range, t.baseAngle - arc / 2, t.baseAngle + arc / 2, false)
        g.fillPath()
        g.lineStyle(2, 0xf0e6cc, 0.48)
        g.beginPath()
        g.moveTo(t.x, t.y)
        g.lineTo(t.x + Math.cos(t.baseAngle - arc / 2) * range, t.y + Math.sin(t.baseAngle - arc / 2) * range)
        g.arc(t.x, t.y, range, t.baseAngle - arc / 2, t.baseAngle + arc / 2, false)
        g.lineTo(t.x, t.y)
        g.strokePath()
      }
    }
  }

  drawAimArrow(g, x, y, ang, r, size, color, alpha = 0.9) {
    const px = x + Math.cos(ang) * r
    const py = y + Math.sin(ang) * r
    const nx = -Math.sin(ang), ny = Math.cos(ang)
    g.fillStyle(color, alpha)
    g.fillTriangle(
      px + Math.cos(ang) * size, py + Math.sin(ang) * size,
      px - Math.cos(ang) * (size * 0.55) + nx * (size * 0.72), py - Math.sin(ang) * (size * 0.55) + ny * (size * 0.72),
      px - Math.cos(ang) * (size * 0.55) - nx * (size * 0.72), py - Math.sin(ang) * (size * 0.55) - ny * (size * 0.72)
    )
  }

  drawTurretRangeOverlay(g, t, alphaMul = 1) {
    if (!t) return
    const s = t.stats
    const range = s.range || 300
    g.lineStyle(3.5, 0xe8c15a, 0.95 * alphaMul)
    g.strokeCircle(t.x, t.y, 32)
    g.lineStyle(2, 0xf0e6cc, 0.42 * alphaMul)
    g.strokeCircle(t.x, t.y, range)
    const arcDeg = t.weapon.arc || 70
    if (arcDeg >= 355) {
      g.fillStyle(0xe8c15a, 0.12 * alphaMul)
      g.fillCircle(t.x, t.y, range)
      g.lineStyle(2.5, 0xf0e6cc, 0.78 * alphaMul)
      g.strokeCircle(t.x, t.y, range)
    } else {
      const arc = Phaser.Math.DegToRad(arcDeg)
      const a0 = t.baseAngle - arc / 2
      const a1 = t.baseAngle + arc / 2
      g.fillStyle(0xf0e6cc, 0.18 * alphaMul)
      g.slice(t.x, t.y, range, a0, a1, false)
      g.fillPath()
      g.lineStyle(2.6, 0xe8c15a, 0.95 * alphaMul)
      g.beginPath()
      g.moveTo(t.x, t.y)
      g.lineTo(t.x + Math.cos(a0) * range, t.y + Math.sin(a0) * range)
      g.arc(t.x, t.y, range, a0, a1, false)
      g.lineTo(t.x, t.y)
      g.strokePath()
      // Crisp centerline + directional arrowhead + reticle at 68% range
      const cx = t.x + Math.cos(t.baseAngle) * range * 0.68
      const cy = t.y + Math.sin(t.baseAngle) * range * 0.68
      g.lineStyle(1.8, 0xf3e9d2, 0.62 * alphaMul)
      g.beginPath()
      g.moveTo(t.x, t.y)
      g.lineTo(t.x + Math.cos(t.baseAngle) * range, t.y + Math.sin(t.baseAngle) * range)
      g.strokePath()
      this.drawAimArrow(g, t.x, t.y, t.baseAngle, range, 11, 0xf3e9d2, 0.95 * alphaMul)
      g.lineStyle(2.2, 0xf3e9d2, 0.88 * alphaMul)
      g.strokeCircle(cx, cy, 10)
    }
  }

  updateGhost(p) {
    if (!this.scene) return
    const wx = p ? p.worldX : (this.pointerWorld?.x ?? 0)
    const wy = p ? p.worldY : (this.pointerWorld?.y ?? 0)
    if (p) this.pointerWorld = { x: wx, y: wy }
    this.ghostGfx.clear()
    if (this.state === 'battle' && this.armedAbility) {
      const a = ABILITIES.find(a => a.id === this.armedAbility)
      const r = a?.radius || 140
      const tint = { freeze: 0x8fd8e8, nova: 0xf0d488, meteor: 0xe07840, missile: 0xd9583a }[a?.kind] || 0xc4452f
      this.ghostGfx.lineStyle(3, 0xf3e9d2, 0.92)
      this.ghostGfx.strokeCircle(wx, wy, r)
      this.ghostGfx.lineStyle(2, tint, 0.8)
      this.ghostGfx.strokeCircle(wx, wy, r * 0.55)
      this.ghostGfx.fillStyle(tint, 0.2)
      this.ghostGfx.fillCircle(wx, wy, r)
      this.ghostGfx.lineStyle(2.5, 0xf3e9d2, 0.85)
      this.ghostGfx.beginPath()
      this.ghostGfx.moveTo(wx - 16, wy); this.ghostGfx.lineTo(wx + 16, wy)
      this.ghostGfx.moveTo(wx, wy - 16); this.ghostGfx.lineTo(wx, wy + 16)
      this.ghostGfx.strokePath()
      return
    }
    if (this.state === 'build' && this.selectedTurret && !this.selectedWeapon) {
      this.ghost.setVisible(false)
      this.drawTurretRangeOverlay(this.ghostGfx, this.selectedTurret, 1)
      return
    }
    if (this.state !== 'build' || !this.selectedWeapon || this.selectedWeapon === 'burrow-pit') { this.ghost.setVisible(false); return }
    const w = WEAPONS.find(w => w.id === this.selectedWeapon)
    if (!w) return
    const pad = this.nearestOpenPad(wx, wy, 88)
    const gx = pad ? pad.x : wx
    const gy = pad ? pad.y : wy
    const capOk = (this.weaponCounts()[w.id] || 0) < this.weaponCap(w)
    const valid = !!pad && this.coins >= w.cost && capOk
    const near = this.nearestRoutePoint(gx, gy)
    if (!this.ghostAngleManual) this.ghostAngle = Math.atan2(near.y - gy, near.x - gx)
    this.ghost.setPosition(gx, gy).setVisible(true)
      .setRotation(this.ghostAngle)
      .setTint(valid ? 0xd8ffd0 : 0xff8a76)
    const range = (w.range || 300) * (1 + (this.fx?.rangePct || 0))
    const edgeCol = valid ? 0xf3e9d2 : 0xd9583a
    const fillCol = valid ? 0x5c8f45 : 0xc4452f
    this.ghostGfx.lineStyle(2.2, edgeCol, 0.55)
    this.ghostGfx.strokeCircle(gx, gy, range)
    const arcDeg = w.arc || 70
    if (arcDeg >= 355) {
      this.ghostGfx.fillStyle(fillCol, 0.16)
      this.ghostGfx.fillCircle(gx, gy, range)
      this.ghostGfx.lineStyle(3, edgeCol, 0.9)
      this.ghostGfx.strokeCircle(gx, gy, range)
    } else {
      const arc = Phaser.Math.DegToRad(arcDeg)
      const a0 = this.ghostAngle - arc / 2
      const a1 = this.ghostAngle + arc / 2
      this.ghostGfx.fillStyle(fillCol, 0.22)
      this.ghostGfx.slice(gx, gy, range, a0, a1, false)
      this.ghostGfx.fillPath()
      this.ghostGfx.lineStyle(2.8, edgeCol, 0.92)
      this.ghostGfx.beginPath()
      this.ghostGfx.moveTo(gx, gy)
      this.ghostGfx.lineTo(gx + Math.cos(a0) * range, gy + Math.sin(a0) * range)
      this.ghostGfx.arc(gx, gy, range, a0, a1, false)
      this.ghostGfx.lineTo(gx, gy)
      this.ghostGfx.strokePath()
      this.drawAimArrow(this.ghostGfx, gx, gy, this.ghostAngle, range, 11, edgeCol, 0.95)
      const rx = gx + Math.cos(this.ghostAngle) * range * 0.68
      const ry = gy + Math.sin(this.ghostAngle) * range * 0.68
      this.ghostGfx.lineStyle(2, edgeCol, 0.85)
      this.ghostGfx.strokeCircle(rx, ry, 10)
    }
  }

  selectTurret(turret) {
    this.selectedTurret = turret
    if (!turret) {
      this.ui.hideTurretPanel()
      if (this.ghostGfx) this.ghostGfx.clear()
      this.drawCoverageOverlay()
      return
    }
    // Clear active build weapon so the floating right-side AIM bar never conflicts with the turret panel.
    if (this.selectedWeapon) {
      this.selectedWeapon = null
      if (this.ghost) this.ghost.setVisible(false)
      this.ui.updateHotbar(Math.floor(this.coins), null, this.weaponCounts(), this.weaponCapsMap())
    }
    this.drawCoverageOverlay()
    if (this.ghostGfx) {
      this.ghostGfx.clear()
      this.drawTurretRangeOverlay(this.ghostGfx, turret, 1)
    }
    const s = turret.stats
    this.ui.showTurretPanel({
      name: turret.weapon.name, level: turret.level,
      damage: Math.round(s.damage * 10) / 10, range: Math.round(s.range),
      rate: Math.round(s.rate * 100) / 100,
      upgradeCost: turret.level >= 5 ? null : upgradeCost(turret.weapon, turret.level),
      sellValue: Math.round(turret.invested * (0.7 + this.fx.sellPct)),
      maxed: turret.level >= 5, coins: this.coins,
    })
    this.sound.play('click')
  }

  upgradeTurret() {
    const t = this.selectedTurret
    if (!t || t.level >= 5 || this.state !== 'build') return
    const cost = upgradeCost(t.weapon, t.level)
    if (this.coins < cost) { this.sound.play('invalid'); this.ui.toast('Not enough coins'); return }
    this.coins -= cost
    t.invested += cost
    t.level++
    t.stats = this.computeStats(t)
    const targetScale = 1 + (t.level - 1) * 0.07
    t.sprite.setScale(targetScale * 1.25)
    this.scene.tweens.add({ targets: t.sprite, scaleX: targetScale, scaleY: targetScale, duration: 180, ease: 'Back.Out' })
    this.playAt('upgrade', t.x)
    this.burst(t.x, t.y, 0xf0d488, 14, 95)
    this.addRing(t.x, t.y, 44, 0xf0d488, 0.35, 4)
    this.floatText(t.x, t.y - 26, `Lv ${t.level}!`, '#f3d97c')
    this.selectTurret(t)
    this.ui.updateHotbar(Math.floor(this.coins), this.selectedWeapon, this.weaponCounts(), this.weaponCapsMap())
    this.pushHUD()
  }

  sellTurret() {
    const t = this.selectedTurret
    if (!t || this.state !== 'build') return
    const val = Math.round(t.invested * (0.7 + this.fx.sellPct))
    this.coins += val
    this.floatText(t.x, t.y - 14, `+${val}c`, '#e8c15a')
    this.burst(t.x, t.y, 0xe8c15a, 8, 70)
    t.sprite.destroy()
    this.turrets = this.turrets.filter(x => x !== t)
    this.playAt('sell', t.x)
    this.selectTurret(null)
    this.drawCoverageOverlay()
    this.ui.updateHotbar(Math.floor(this.coins), this.selectedWeapon, this.weaponCounts(), this.weaponCapsMap())
    this.pushHUD()
  }

  rotateAim(dir) {
    if (this.selectedTurret && this.state === 'build') {
      this.selectedTurret.baseAngle += dir * Math.PI / 12
      this.sound.play('rotate')
      if (this.ghostGfx) {
        this.ghostGfx.clear()
        this.drawTurretRangeOverlay(this.ghostGfx, this.selectedTurret, 1)
      }
      this.drawCoverageOverlay()
    } else if (this.selectedWeapon) {
      this.ghostAngleManual = true
      this.ghostAngle += dir * Math.PI / 12
      this.sound.play('rotate')
      this.updateGhost(null)
    }
  }

  // ---------- abilities ----------
  abilityFractions() {
    const out = {}
    for (const a of ABILITIES) {
      const total = a.cooldown * (1 - this.fx.abilityCdPct)
      out[a.id] = total > 0 ? clamp(1 - (this.abilityCd[a.id] || 0) / total, 0, 1) : 1
    }
    return out
  }

  armAbility(id) {
    if (this.state !== 'battle') return
    const a = ABILITIES.find(a => a.id === id)
    if (!a || this.abilityCd[id] > 0) { this.sound.play('invalid'); return }
    // all abilities are tap-targeted
    this.armedAbility = this.armedAbility === id ? null : id
    this.ui.showAbilities(ABILITIES, this.abilityFractions(), this.armedAbility)
    this.ui.setHint(this.armedAbility ? `Tap a target for ${a.name}` : '')
    this.sound.play('click')
  }

  fireAbility(id, x, y) {
    const a = ABILITIES.find(a => a.id === id)
    if (!a) return
    this.abilityCd[id] = a.cooldown * (1 - this.fx.abilityCdPct)
    this.armedAbility = null
    this.ghostGfx.clear()
    this.ui.setHint('')
    if (a.kind === 'missile') {
      // Airstrike Barrage: swooping war-glider + 4 staggered missiles
      this.playAt('airstrike', x, { volume: 1.05 })
      const ang = this.isPortrait ? 0.34 : 0.42
      const dx = Math.cos(ang), dy = Math.sin(ang)
      if (this.scene.textures.exists('airstrike_glider')) {
        const startX = x - dx * 560, startY = y - dy * 560
        const endX = x + dx * 560, endY = y + dy * 560
        const shadow = this.scene.add.image(startX + 12, startY + 22, 'airstrike_glider')
          .setDepth(12.2).setRotation(ang).setScale(1.36).setTint(0x100c08).setAlpha(0.42)
        const glider = this.scene.add.image(startX, startY, 'airstrike_glider')
          .setDepth(13).setRotation(ang).setScale(1.44)
        this.fxLayer.add([shadow, glider])
        this.scene.tweens.add({
          targets: shadow, x: endX + 12, y: endY + 22, duration: 650, ease: 'Linear',
          onComplete: () => { if (shadow.active) shadow.destroy() },
        })
        this.scene.tweens.add({
          targets: glider, x: endX, y: endY, duration: 650, ease: 'Linear',
          onComplete: () => { if (glider.active) glider.destroy() },
        })
      }
      for (let i = 0; i < 4; i++) {
        const off = (i - 1.5) * 84
        const mx = x + dx * off
        const my = y + dy * off
        this.addRing(mx, my, a.radius * 0.72, 0xe8a860, 0.24 + i * 0.11, 2.5)
        this.scene.time.delayedCall(180 + i * 110, () => {
          if (this.state !== 'battle') return
          this.playFxSheet('fx_missile', mx, my, { size: a.radius * 1.4, tint: 0xffd2a8, depth: 12 })
          this.explodeAt(mx, my, a.radius * 0.88, a.damage * 0.72, 0xe89b52, true, 320)
          this.addDecal(mx, my, a.radius * 0.45, 0x221810, 0.44, 12)
          this.hitStop = Math.max(this.hitStop, 0.025)
          this.playAt('explosion', mx, { volume: 1.0 })
          this.shake(175, 0.0052)
        })
      }
      this.floatText(x, y - 34, 'AIRSTRIKE!', '#ffd28a')
    } else if (a.kind === 'meteor') {
      // Falling Star Shower: 7 staggered meteors with warning rings & blast puffs
      this.playAt('meteor', x)
      this.shake(140, 0.003)
      for (let i = 0; i < 7; i++) {
        const spread = i === 0 ? 0.25 : 1.4
        const mx = x + (Math.random() - 0.5) * a.radius * spread
        const my = y + (Math.random() - 0.5) * a.radius * spread
        this.addRing(mx, my, a.radius * 0.5, 0xe88a48, 0.22 + i * 0.125, 2.5)
        this.scene.time.delayedCall(i * 125, () => {
          if (this.state !== 'battle') return
          this.playFxSheet('fx_meteor', mx, my, { size: a.radius * 1.32, depth: 12 })
          this.spawnPuff(mx, my, 0.4, 1.25, 0.34, 0xf7eee0, 0.9)
          this.addRing(mx, my, a.radius * 0.65, 0xf3c878, 0.34, 4)
          this.addDecal(mx, my, a.radius * 0.38, 0x2c1c10, 0.4, 11)
          this.burst(mx, my, 0xe08a4c, 12, 200)
          this.applyBlastKnockback(mx, my, a.radius * 0.62, 240)
          for (const e of this.enemiesNear(mx, my, a.radius * 0.62)) this.damageEnemy(e, a.damage, 'aoe')
          this.playAt('explosion', mx, { volume: 0.92 })
          this.shake(115, 0.0032)
        })
      }
      this.floatText(x, y - 34, 'STAR SHOWER!', '#f5ba6e')
    } else if (a.kind === 'freeze') {
      // Deep Freeze: solid stun + frosty decal + shattering kills
      this.playAt('freeze', x)
      this.playFxSheet('fx_frost_nova', x, y, { size: a.radius * 2.1, tint: 0xb6e6ee, depth: 11 })
      this.spawnPuff(x, y, 0.55, 1.9, 0.38, 0xdcf4fa, 0.62)
      this.addRing(x, y, a.radius, 0x9cd8e8, 0.52, 5)
      this.addDecal(x, y, a.radius * 0.85, 0x8bcad8, 0.28, 4.2)
      this.shake(120, 0.0028)
      let hitCount = 0
      for (const e of this.enemiesNear(x, y, a.radius)) {
        e.stunUntil = Math.max(e.stunUntil, this.time + 3.5)
        e.slowMul = Math.min(e.slowMul, 0.48)
        e.slowUntil = Math.max(e.slowUntil, this.time + 5.2)
        if (hitCount < 10 && Math.random() < 0.6) {
          this.playFxSheet('fx_frost_hit', e.x, e.y, { size: 58, depth: 11 })
          hitCount++
        }
        this.damageEnemy(e, a.damage, 'aoe')
      }
      this.floatText(x, y - 28, 'DEEP FREEZE!', '#a6e6f5')
    } else if (a.kind === 'nova') {
      // Soul Vortex: spinning whirlwind pulling & pulsing 3 waves before outward burst
      this.playAt('vortex', x, { volume: 1.05 })
      if (this.scene.textures.exists('vortex_ring')) {
        const sc = (a.radius * 2.15) / 148
        const v = this.scene.add.image(x, y, 'vortex_ring').setDepth(11.1).setScale(sc * 0.72).setAlpha(0.92)
        this.fxLayer.add(v)
        this.effects.push({
          sprite: v, life: 1.35, maxLife: 1.35, spin: 5.4,
          startScale: sc * 0.72, endScale: sc * 1.12, baseAlpha: 0.92, fadeOnly: true,
        })
      }
      this.playFxSheet('fx_holy', x, y, { size: a.radius * 1.8, tint: 0xb2e4ec, depth: 11.4 })
      for (let pulse = 0; pulse < 3; pulse++) {
        this.scene.time.delayedCall(pulse * 420, () => {
          if (this.state !== 'battle') return
          const isFinal = pulse === 2
          this.addRing(x, y, a.radius * (isFinal ? 1.08 : 0.9 - pulse * 0.12), isFinal ? 0xf3d478 : 0x8ecad4, 0.36, isFinal ? 5 : 3.5)
          const targets = this.enemiesNear(x, y, a.radius)
          for (const e of targets) {
            const dx = x - e.x, dy = y - e.y
            const d = Math.hypot(dx, dy) || 1
            const weight = e.def.behavior === 'boss' ? 0.15 : e.def.behavior === 'brute' ? 0.42 : 1
            const pull = isFinal ? -230 : 185
            e.kbx += (dx / d) * pull * weight
            e.kby += (dy / d) * pull * weight
            e.slowMul = Math.min(e.slowMul, 0.42)
            e.slowUntil = Math.max(e.slowUntil, this.time + 3.2)
            this.damageEnemy(e, a.damage * (isFinal ? 0.65 : 0.45), 'aoe')
          }
          if (isFinal) {
            this.spawnPuff(x, y, 0.5, 1.8, 0.36, 0xe8f6f8, 0.78)
            this.playFxSheet('fx_holy', x, y, { size: a.radius * 1.95, tint: 0xffe49c, depth: 12 })
            this.playAt('holyBell', x, { volume: 0.9 })
            this.shake(155, 0.004)
          } else {
            this.shake(70, 0.0018)
          }
        })
      }
      this.floatText(x, y - 34, 'SOUL VORTEX!', '#b8ecf2')
    }
    this.ui.showAbilities(ABILITIES, this.abilityFractions(), null)
  }

  applyBlastKnockback(x, y, radius, power = 175) {
    for (const e of this.enemiesNear(x, y, radius)) {
      const dx = e.x - x, dy = e.y - y
      const d = Math.hypot(dx, dy) || 1
      const falloff = clamp(1 - (d / Math.max(1, radius)) * 0.55, 0.35, 1)
      const weight = e.def.behavior === 'boss' ? 0.14 : e.def.behavior === 'brute' ? 0.38 : e.def.behavior === 'armored' ? 0.65 : 1
      e.kbx += (dx / d) * power * falloff * weight
      e.kby += (dy / d) * power * falloff * weight
      // Slight backward push along the canyon lane so blasts visibly stall packed hordes
      const prev = e.route[Math.max(0, e.wp - 1)]
      if (prev) {
        const bx = prev[0] - e.x, by = prev[1] - e.y
        const bd = Math.hypot(bx, by) || 1
        e.kbx += (bx / bd) * power * 0.32 * falloff * weight
        e.kby += (by / bd) * power * 0.32 * falloff * weight
      }
    }
  }

  explodeAt(x, y, radius, damage, tint, big = false, knockForce = null) {
    this.playFxSheet('fx_explosion', x, y, { size: Math.max(90, radius * (big ? 2.1 : 1.9)), tint: tint || 0xffd2a0, depth: 11 })
    const puffMul = clamp(radius / 105, 0.72, 1.55)
    this.spawnPuff(x, y, 0.38 * puffMul, 1.15 * puffMul, big ? 0.34 : 0.26, 0xf7f2e4, 0.92)
    this.addRing(x, y, radius, tint || 0xe08a4c, 0.28, big ? 4 : 2.5)
    this.burst(x, y, tint, big ? 20 : 12, big ? 240 : 180)
    this.applyBlastKnockback(x, y, radius, knockForce ?? (big ? 275 : 170))
    for (const e of this.enemiesNear(x, y, radius)) this.damageEnemy(e, damage, 'aoe')
    this.shake(big ? 125 : 70, big ? 0.0034 : 0.0016)
  }

  // ---------- spawning & enemies ----------
  spawnEnemy(def, hpMul, speedMul, forcedRoute = null, forcedRouteIdx = null) {
    const routes = this.map.routes || []
    const ri = forcedRouteIdx != null
      ? forcedRouteIdx
      : forcedRoute
        ? Math.max(0, routes.indexOf(forcedRoute))
        : Math.floor(Math.random() * Math.max(1, routes.length))
    const route = forcedRoute || routes[ri] || routes[0]
    const start = route[0]
    const sprite = this.scene.add.sprite(start[0], start[1], `enemy_${def.id}`, 0).setDepth(4)
    sprite.setScale((def.scale || 1) * 0.84)
    if (this.scene.anims.exists(`enemy_${def.id}_walk`)) {
      sprite.play({ key: `enemy_${def.id}_walk`, frameRate: 7 + (def.speed / 16) })
    }
    this.enemyLayer.add(sprite)
    const hp = Math.round(def.hp * hpMul)
    const laneOff = (Math.random() - 0.5) * 44
    const e = {
      def, sprite, hp, maxHp: hp, route, routeIdx: ri, wp: 1,
      x: start[0] + (Math.random() - 0.5) * 20, y: start[1] + laneOff,
      ox: (Math.random() - 0.5) * 44, oy: (Math.random() - 0.5) * 44,
      speed: def.speed * speedMul * (0.93 + Math.random() * 0.14),
      kbx: 0, kby: 0, jostlePhase: Math.random() * Math.PI * 2,
      slowMul: 1, slowUntil: 0, stunUntil: 0, turnUntil: 0,
      dotDps: 0, dotUntil: 0, abilityTimer: 2 + Math.random() * 2,
      dead: false, golden: false,
    }
    if (def.behavior === 'ghost') sprite.setAlpha(0.68)
    this.enemies.push(e)
    return e
  }

  pickEnemyDef() {
    const mix = this.plan.mix
    let total = 0
    for (const m of mix) total += m.weight
    let r = Math.random() * total
    for (const m of mix) { r -= m.weight; if (r <= 0) return ENEMIES.find(e => e.id === m.enemy) || ENEMIES[0] }
    return ENEMIES[0]
  }

  updateSpawning(dt) {
    if (this.spawnLeft <= 0) return
    this.spawnTimer -= dt
    const routes = this.map.routes || []
    while (this.spawnTimer <= 0 && this.spawnLeft > 0) {
      // Spawn dense mini-squads across ALL routes simultaneously for wall-to-wall horde rivers!
      const pack = Math.min(this.spawnLeft, Math.max(2, routes.length))
      this.spawnTimer += this.plan.interval * (pack * 0.72)
      for (let p = 0; p < pack; p++) {
        this.spawnLeft--
        const bossCount = typeof this.plan.boss === 'number' ? this.plan.boss : (this.plan.boss ? 1 : 0)
        const spawnedSoFar = this.plan.total - this.spawnLeft
        const isBoss = bossCount > 0 && spawnedSoFar > 0 &&
          Math.floor(Math.max(0, spawnedSoFar / this.plan.total - 0.55) * bossCount / 0.45) !==
          Math.floor(Math.max(0, (spawnedSoFar - 1) / this.plan.total - 0.55) * bossCount / 0.45)
        const def = isBoss ? (ENEMIES.find(e => e.behavior === 'boss') || this.pickEnemyDef()) : this.pickEnemyDef()
        const ri = spawnedSoFar % routes.length
        this.spawnEnemy(def, this.plan.hpMul, this.plan.speedMul, routes[ri], ri)
        if (isBoss) {
          this.ui.showBanner?.('THE GRAVE KING!', 'ALL FIRE ON THE BOSS', 'boss')
          this.sound.play('warning')
        }
      }
    }
  }

  updateDemoSpawning(dt) {
    const routes = this.map.routes || []
    if (!routes.length || this.enemies.length >= 52) return
    this.demoSpawnTimer -= dt
    if (this.demoSpawnTimer > 0) return
    this.demoSpawnTimer = 0.28
    const grunt = ENEMIES.find(e => e.id === 'skeleton') || ENEMIES[0]
    const runner = ENEMIES.find(e => e.id === 'runner') || grunt
    const armored = ENEMIES.find(e => e.id === 'armored') || grunt
    const ri = Math.floor(Math.random() * routes.length)
    const roll = Math.random()
    const def = roll < 0.14 ? armored : (roll < 0.34 ? runner : grunt)
    this.spawnEnemy(def, 1.45, 1.05, routes[ri], ri)
  }

  updateEnemies(dt) {
    const pits = this.pits || []
    for (const e of this.enemies) {
      if (e.dead) continue
      // DoT
      if (e.dotUntil > this.time && e.dotDps > 0) {
        e.hp -= e.dotDps * dt
        if (e.hp <= 0) { this.killEnemy(e); continue }
      }
      // Integrate physical blast knockback even while stunned/frozen
      if (Math.abs(e.kbx) > 0.5 || Math.abs(e.kby) > 0.5) {
        e.x = clamp(e.x + e.kbx * dt, 8, this.worldW - 8)
        e.y = clamp(e.y + e.kby * dt, 8, this.worldH - 8)
        const damp = Math.pow(0.06, dt)
        e.kbx *= damp
        e.kby *= damp
      }
      const stunned = this.time < e.stunUntil
      if (stunned) {
        e.sprite.anims.pause()
        e.sprite.setPosition(e.x, e.y)
        e.sprite.setDepth(4 + e.y / 10000)
        if (!e.flashUntil || this.time >= e.flashUntil) e.sprite.setTint(0x9be2f5)
        continue
      }
      e.sprite.anims.resume()
      let mul = this.time < e.slowUntil ? e.slowMul : 1
      if (e.def.behavior === 'ghost' && mul < 0.55) mul = 0.55
      // moonlight weakening
      if (this.map.mechanic?.type === 'moonlight') {
        for (const [zx, zy, zr] of this.map.mechanic.zones || []) {
          if (dist2(e.x, e.y, zx, zy) < zr * zr) { mul *= 1 - (this.map.mechanic.enemySlowPct || 15) / 100; e.moonlit = true } else e.moonlit = false
        }
        if (e.dead) continue
      }
      const target = e.route[e.wp]
      if (!target) { this.leakEnemy(e); continue }
      let tx = target[0] + e.ox, ty = target[1] + e.oy
      if (this.time < e.turnUntil) { const prev = e.route[Math.max(0, e.wp - 1)]; tx = prev[0] + e.ox; ty = prev[1] + e.oy }
      const dx = tx - e.x, dy = ty - e.y
      const d = Math.hypot(dx, dy)
      if (d < 34 && this.time >= e.turnUntil) {
        e.wp++
        e.ox = (Math.random() - 0.5) * 44
        e.oy = (Math.random() - 0.5) * 44
        if (e.wp >= e.route.length) { this.leakEnemy(e); continue }
      } else if (d > 1) {
        const v = e.speed * mul * dt
        e.x += dx / d * v
        e.y += dy / d * v
        e.sprite.setFlipX(dx < 0)
      }
      // Subtle crowd jostling wobble so dense hordes feel physically alive
      const jx = Math.sin(this.time * 6.5 + e.jostlePhase) * 1.4
      const jy = Math.cos(this.time * 8.1 + e.jostlePhase * 1.3) * 1.2
      e.sprite.setPosition(e.x + jx, e.y + jy)
      e.sprite.setDepth(4 + e.y / 10000)
      if (e.flashUntil && this.time < e.flashUntil) {
        // keep crisp hit flash active
      } else if (e.dotUntil > this.time && e.dotKind === 'acid') {
        e.sprite.setTint(0x9fd068)
      } else if (e.dotUntil > this.time) {
        e.sprite.setTint(0xf2a460)
      } else if (this.time < e.slowUntil) {
        e.sprite.setTint(0x9cd4e0)
      } else if (e.golden) {
        e.sprite.setTint(0xf5d674)
      } else {
        e.sprite.clearTint()
      }
      // burrow pits
      for (const pit of pits) {
        if (pit.filled < pit.capacity && dist2(e.x, e.y, pit.x, pit.y) < pit.radius ** 2) {
          pit.filled++
          this.burst(pit.x, pit.y, 0x8a6b48, 8, 95)
          this.playAt('pitFall', pit.x)
          this.killEnemy(e, true)
          this.updatePitVisual(pit)
          break
        }
      }
      if (e.dead) continue
      // necromancer aura: revive a corpse nearby
      if (e.def.behavior === 'necro' && !this.demoMode) {
        e.abilityTimer -= dt
        if (e.abilityTimer <= 0) {
          e.abilityTimer = 4
          const corpse = this.corpses.find(c => dist2(c.x, c.y, e.x, e.y) < 190 ** 2)
          if (corpse) {
            corpse.life = 0
            const grunt = ENEMIES.find(x => x.behavior === 'normal') || ENEMIES[0]
            const revived = this.spawnEnemy(grunt, this.plan.hpMul, this.plan.speedMul, e.route, e.routeIdx)
            revived.x = corpse.x; revived.y = corpse.y; revived.wp = e.wp
            this.playFxSheet('fx_spawn', corpse.x, corpse.y, { size: 92, tint: 0xd0c29e, depth: 9 })
          }
        }
      }
    }
    this.enemies = this.enemies.filter(e => !e.dead)
  }

  leakEnemy(e) {
    if (e.dead) return
    e.dead = true
    e.sprite.destroy()
    if (this.demoMode) return
    this.health -= e.def.damage
    if (e.def.damage > 0) {
      this.playAt('leak', e.x)
      this.shake(120, 0.003)
      if (!this.lowHpWarned && this.health > 0 && this.health <= this.maxHealth * 0.3) {
        this.lowHpWarned = true
        this.sound.play('warning')
      }
      if (!this.lastLeakToast || this.time - this.lastLeakToast > 4) {
        this.lastLeakToast = this.time
        this.ui.toast(`Skeleton through! Health ${Math.max(0, this.health)}`)
      }
    }
    if (this.health <= 0) { this.health = 0; this.endRun(false) }
    this.pushHUD()
  }

  damageEnemy(e, amount, source) {
    if (e.dead) return
    let dmg = amount * (e.moonlit ? 1 + (this.map.mechanic?.enemyDamageTakenPct || 25) / 100 : 1)
    if (e.def.behavior === 'ghost' && (source === 'stream' || source === 'shell' || source === 'sniper')) dmg *= 0.4
    if (e.def.behavior === 'shield' && (source === 'stream' || source === 'sniper')) dmg *= 0.45
    if (e.def.armor && source !== 'aoe' && source !== 'dot') dmg = Math.max(0.25, dmg - e.def.armor)
    e.hp -= dmg
    e.flashUntil = this.time + 0.055
    e.sprite.setTint(0x908068).setTintMode(Phaser.TintModes.ADD)
    this.scene.time.delayedCall(55, () => {
      if (!e.dead && e.sprite.active) {
        e.sprite.clearTint()
        e.sprite.setTintMode(Phaser.TintModes.MULTIPLY)
      }
    })
    if (e.hp <= 0) this.killEnemy(e)
  }

  killEnemy(e, noReward = false) {
    if (e.dead) return
    e.dead = true
    const wasFrozen = this.time < e.stunUntil
    if (!this.demoMode) {
      this.kills++
      this.streak++
      this.streakTimer = 2.4
      const bonus = STREAK_BONUSES[this.streak]
      if (bonus) {
        this.coins += bonus
        this.coinsEarned += bonus
        this.sound.play('streak')
        this.ui.showBanner?.(`${this.streak}× CARNAGE!`, `+${bonus}c streak bonus`, 'streak')
      }
      if (!noReward) {
        const reward = e.def.reward * (1 + this.fx.coinPct)
        this.coins += reward
        this.coinsEarned += reward
        if (e.golden) {
          this.playAt('killGolden', e.x)
          this.playFxSheet('fx_coin', e.x, e.y, { size: 78, depth: 12 })
          this.floatText(e.x, e.y - 20, `+${Math.round(reward)}c!`, '#f8df7c')
          this.ui.toast(`Golden skeleton! +${Math.round(reward)} coins`)
        }
      }
      this.playAt('death', e.x)
    }
    // persistent bone/ash decal telling the battle story across the trench
    const corpse = this.scene.add.image(e.x, e.y, 'corpse').setDepth(2)
      .setRotation(Math.random() * Math.PI * 2).setScale((e.def.scale || 1) * 0.92)
    this.corpseLayer.add(corpse)
    this.corpses.push({ sprite: corpse, x: e.x, y: e.y, life: this.demoMode ? 12 : 28 })
    const corpseCap = this.demoMode ? 110 : 360
    if (this.corpses.length > corpseCap) { const old = this.corpses.shift(); old.sprite.destroy() }
    if (this.time - this.lastDeathFx > 0.045) {
      this.lastDeathFx = this.time
      this.playFxSheet('fx_death', e.x, e.y, { size: 54 * (e.def.scale || 1), depth: 9.2 })
    }
    this.burst(e.x, e.y, 0xe8dcc0, 4, 80)
    if (wasFrozen) this.burst(e.x, e.y, 0xcfe8ee, 6, 130)
    if (e.def.behavior === 'bomber') {
      this.explodeAt(e.x, e.y, 105, 14, 0xe08a4c)
      this.playAt('explosion', e.x)
    }
    if (!this.demoMode && e.def.behavior === 'boss') {
      this.explodeAt(e.x, e.y, 200, 30, 0xf0d488, true, 320)
      this.playFxSheet('fx_coin', e.x, e.y, { size: 110, depth: 12 })
      this.addDecal(e.x, e.y, 90, 0x2a1d10, 0.45, 14)
      this.hitStop = Math.max(this.hitStop, 0.05)
      this.shake(260, 0.0065)
      this.playAt('killGolden', e.x, { volume: 1.15 })
      this.floatText(e.x, e.y - 36, '+150c BOSS!', '#ffe27c')
      this.ui.toast('GIANT SKELETON DOWN!')
      this.coins += 150
      this.coinsEarned += 150
    }
    e.sprite.destroy()
  }

  enemiesNear(x, y, radius) {
    const out = []
    const r2 = radius * radius
    for (const e of this.enemies) {
      if (!e.dead && dist2(e.x, e.y, x, y) < r2) out.push(e)
    }
    return out
  }

  nearestEnemy(x, y, range) {
    let best = null, bestD = range * range
    for (const e of this.enemies) {
      if (e.dead) continue
      const d = dist2(e.x, e.y, x, y)
      if (d < bestD) { bestD = d; best = e }
    }
    return best
  }

  // ---------- turrets & weapons ----------
  moonlightBuff(t) {
    if (this.map.mechanic?.type !== 'moonlight') return 1
    for (const [zx, zy, zr] of this.map.mechanic.zones || []) {
      if (dist2(t.x, t.y, zx, zy) < zr * zr) return 1 + (this.map.mechanic.turretDamagePct || 35) / 100
    }
    return 1
  }

  updateTurrets(dt) {
    const active = this.state === 'battle' || this.demoMode
    const sweepActive = active || this.state === 'build'
    for (const t of this.turrets) {
      const w = t.weapon, s = t.stats
      const buff = this.moonlightBuff(t)
      const sweepKinds = ['stream', 'shell', 'mortar', 'cone', 'beam', 'sniper', 'acid']
      if (t.recoil > 0) t.recoil = Math.max(0, t.recoil - dt * 28)
      if (sweepActive) {
        if (sweepKinds.includes(w.kind)) {
          const arc = Phaser.Math.DegToRad(w.arc || 70)
          t.angle = t.baseAngle + Math.sin(this.time * ((w.sweep || 45) / 40) + t.phase) * arc / 2
        } else {
          const target = this.nearestEnemy(t.x, t.y, s.range)
          if (target) t.angle = angleLerp(t.angle, Math.atan2(target.y - t.y, target.x - t.x), Math.min(1, dt * 7))
        }
        const rx = -Math.cos(t.angle) * (t.recoil || 0)
        const ry = -Math.sin(t.angle) * (t.recoil || 0)
        t.sprite.setPosition(t.x + rx, t.y + ry)
        t.sprite.setRotation(t.angle)
      }
      if (!active) continue
      t.cooldown -= dt
      if (t.cooldown > 0) continue
      const fired = this.fireTurret(t, buff)
      if (fired && w.kind !== 'nova' && w.kind !== 'holy') t.recoil = (w.kind === 'shell' || w.kind === 'mortar' || w.kind === 'sniper') ? 6 : 2.5
      t.cooldown = fired ? 1 / Math.max(0.05, s.rate) : 0.08
    }
  }

  fireTurret(t, buff) {
    const w = t.weapon, s = t.stats
    const dmg = s.damage * buff
    const mx = t.x + Math.cos(t.angle) * 26, my = t.y + Math.sin(t.angle) * 26
    switch (w.kind) {
      case 'stream': case 'sniper': case 'frost': case 'acid': {
        this.spawnProjectile(t, mx, my, t.angle, dmg)
        if (w.kind === 'sniper') {
          this.spawnMuzzleFlash(t, mx, my, true)
          this.addLine(mx, my, mx + Math.cos(t.angle) * s.range, my + Math.sin(t.angle) * s.range, 0xfff0c8, 4, 0.16)
          this.addRing(mx, my, 18, 0xfff0c8, 0.12, 2.5)
          this.playAt('sniper', t.x)
        } else if (w.kind === 'acid') {
          this.playAt('acid', t.x)
        } else if (w.kind === 'frost') {
          this.playAt('frost', t.x)
          this.addRing(mx, my, 14, 0xa6e6f5, 0.1, 2)
        } else {
          this.spawnMuzzleFlash(t, mx, my, false)
          this.playAt('shoot', t.x)
        }
        return true
      }
      case 'shell': case 'mortar': {
        this.spawnProjectile(t, mx, my, t.angle, dmg)
        this.spawnMuzzleFlash(t, mx, my, true)
        this.addRing(mx, my, 22, 0xf2c87a, 0.14, 3)
        this.burst(mx, my, 0xd8c9a3, 4, 60)
        this.playAt('cannon', t.x)
        return true
      }
      case 'zap': {
        let from = { x: t.x, y: t.y }
        let pool = this.enemiesNear(t.x, t.y, s.range)
        if (!pool.length) return false
        let hit = 0
        const hitSet = new Set()
        while (hit < (s.chain || 3) && pool.length) {
          pool.sort((a, b) => dist2(a.x, a.y, from.x, from.y) - dist2(b.x, b.y, from.x, from.y))
          const target = pool.find(e => !hitSet.has(e))
          if (!target) break
          hitSet.add(target)
          this.zapFx(from.x, from.y, target.x, target.y)
          if (hit < 3) this.playFxSheet('fx_zap', target.x, target.y, { size: 58, tint: 0xd4ecff, depth: 11 })
          if (s.slow) {
            target.slowMul = Math.min(target.slowMul, 1 - s.slow)
            target.slowUntil = Math.max(target.slowUntil, this.time + (s.slowDur || 0.6))
          }
          this.damageEnemy(target, dmg * Math.pow(0.75, hit), 'zap')
          from = target
          pool = this.enemiesNear(from.x, from.y, 150)
          hit++
        }
        this.playAt('zap', t.x)
        return hit > 0
      }
      case 'cone': {
        const arc = Phaser.Math.DegToRad(w.arc || 55)
        let any = false
        for (const e of this.enemiesNear(t.x, t.y, s.range)) {
          const a = Math.atan2(e.y - t.y, e.x - t.x)
          let d = Math.abs((a - t.angle) % (Math.PI * 2))
          if (d > Math.PI) d = Math.PI * 2 - d
          if (d < arc / 2 + 0.25) {
            e.dotDps = Math.max(e.dotDps, (s.dot || dmg) * buff)
            e.dotUntil = this.time + (s.dotDur || 2)
            e.dotKind = 'fire'
            this.damageEnemy(e, dmg * 0.35, 'dot')
            any = true
          }
        }
        if (any) {
          this.spawnMuzzleFlash(t, mx, my, false)
          this.coneFx(t.x, t.y, t.angle, s.range)
          this.playAt('flame', t.x)
        }
        return any
      }
      case 'beam': {
        // hitscan along sweep line, pierces
        for (const e of this.enemiesNear(t.x, t.y, s.range)) {
          const a = Math.atan2(e.y - t.y, e.x - t.x)
          let d = Math.abs((a - t.angle) % (Math.PI * 2))
          if (d > Math.PI) d = Math.PI * 2 - d
          const dist = Math.hypot(e.x - t.x, e.y - t.y)
          if (d * dist < 26) this.damageEnemy(e, dmg, 'beam')
        }
        this.beamFx(mx, my, t.angle, s.range)
        this.addRing(mx, my, 16, 0xfff0c4, 0.14, 2.5)
        this.playAt('laser', t.x)
        return true
      }
      case 'nova': case 'holy': {
        const targets = this.enemiesNear(t.x, t.y, s.range)
        if (!targets.length) return false
        if (w.kind === 'holy') {
          this.playFxSheet('fx_holy', t.x, t.y, { size: s.range * 1.6, tint: 0xfbe196, depth: 11 })
          this.addRing(t.x, t.y, s.range, 0xf3d478, 0.42, 4.5)
          this.playAt('holyBell', t.x, { volume: 0.75 })
        } else {
          this.playFxSheet('fx_frost_nova', t.x, t.y, { size: s.range * 1.85, tint: 0xcab0e8, depth: 11 })
          this.addRing(t.x, t.y, s.range, 0xb89ad8, 0.4, 4)
          this.playAt('ability', t.x, { volume: 0.8 })
        }
        for (const e of targets) {
          this.damageEnemy(e, dmg, 'aoe')
          if (w.kind === 'holy') e.stunUntil = Math.max(e.stunUntil, this.time + 0.7)
          else if (s.slow) { e.slowMul = Math.min(e.slowMul, 1 - s.slow); e.slowUntil = Math.max(e.slowUntil, this.time + (s.slowDur || 1.2)) }
        }
        return true
      }
      case 'shredder': {
        const targets = this.enemiesNear(t.x, t.y, s.range)
        if (!targets.length) return false
        for (const e of targets) this.damageEnemy(e, dmg, 'aoe')
        this.addRing(t.x, t.y, s.range * 0.9, 0xd8cfc0, 0.14, 3.5)
        this.burst(t.x, t.y, 0xd8c9a3, 7, 150)
        this.playAt('shredder', t.x)
        return true
      }
      default: return false
    }
  }

  spawnProjectile(t, x, y, angle, dmg) {
    const w = t.weapon, s = t.stats
    const tex = { stream: 'proj_stream', sniper: 'proj_stream', frost: 'proj_frost', acid: 'proj_frost', shell: 'proj_shell', mortar: 'proj_mortar' }[w.kind] || 'proj_stream'
    const sprite = this.scene.add.image(x, y, tex).setDepth(8).setRotation(angle)
    if (w.kind === 'acid') sprite.setTint(0x9fd068)
    else if (w.kind === 'sniper') sprite.setTint(0xfff0c4).setScale(1.3, 0.85)
    this.projLayer.add(sprite)
    const speed = s.projSpeed || w.projSpeed || 700
    this.projectiles.push({
      sprite, x, y, prevX: x, prevY: y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      dmg, kind: w.kind, aoe: s.aoe || 0, pierce: s.pierce || 0,
      slow: s.slow || 0, slowDur: s.slowDur || 0, dot: s.dot || 0, dotDur: s.dotDur || 0,
      life: (s.range || 320) / speed * 1.15, hitSet: new Set(),
      tx: x + Math.cos(angle) * (s.range || 320) * 0.85,
      ty: y + Math.sin(angle) * (s.range || 320) * 0.85,
      t0: this.time, flight: (s.range || 320) * 0.85 / speed,
      trailTimer: 0,
    })
  }

  updateProjectiles(dt) {
    for (const p of this.projectiles) {
      if (p.dead) continue
      p.life -= dt
      p.prevX = p.x
      p.prevY = p.y
      p.trailTimer = (p.trailTimer || 0) - dt
      if (p.kind === 'mortar') {
        const k = clamp((this.time - p.t0) / Math.max(0.1, p.flight), 0, 1)
        p.x = p.sprite.x + (p.tx - p.sprite.x) * Math.min(1, dt * 3)
        p.y = p.sprite.y + (p.ty - p.sprite.y) * Math.min(1, dt * 3)
        p.sprite.setScale(1 + Math.sin(k * Math.PI) * 0.9)
        if (p.trailTimer <= 0 && this.effects.length < 180) {
          p.trailTimer = 0.055
          this.spawnPuff(p.x, p.y, 0.24, 0.34, 0.28, 0xe8e0cf, 0.56)
        }
        if (k >= 1 || p.life <= 0) {
          this.explodeAt(p.tx, p.ty, p.aoe || 110, p.dmg, 0xe08a4c, true)
          this.addDecal(p.tx, p.ty, (p.aoe || 110) * 0.45, 0x2a1c10, 0.36, 9)
          this.playAt('explosion', p.tx)
          p.dead = true
        }
      } else {
        p.x += p.vx * dt
        p.y += p.vy * dt
        if (p.kind === 'shell' && p.trailTimer <= 0 && this.effects.length < 180) {
          p.trailTimer = 0.045
          this.spawnPuff(p.x, p.y, 0.22, 0.3, 0.24, 0xeae2d2, 0.6)
        } else if (p.kind === 'frost' && p.trailTimer <= 0 && this.effects.length < 180) {
          p.trailTimer = 0.055
          this.spawnPuff(p.x, p.y, 0.16, 0.22, 0.2, 0xc9eef8, 0.55)
        } else if ((p.kind === 'stream' || p.kind === 'sniper') && this.arcLines.length < 120) {
          this.addLine(
            p.prevX, p.prevY, p.x, p.y,
            p.kind === 'sniper' ? 0xfff6d8 : 0xf2e4be,
            p.kind === 'sniper' ? 3.5 : 2,
            p.kind === 'sniper' ? 0.12 : 0.075
          )
        }
        const hits = this.enemiesNear(p.x, p.y, 24)
        for (const e of hits) {
          if (p.hitSet.has(e)) continue
          p.hitSet.add(e)
          if (p.aoe > 0) {
            for (const t of this.enemiesNear(p.x, p.y, p.aoe)) {
              if (p.slow) { t.slowMul = Math.min(t.slowMul, 1 - p.slow); t.slowUntil = Math.max(t.slowUntil, this.time + p.slowDur) }
              if (p.dot) {
                t.dotDps = Math.max(t.dotDps, p.dot)
                t.dotUntil = Math.max(t.dotUntil, this.time + p.dotDur)
                t.dotKind = p.kind === 'acid' ? 'acid' : 'fire'
              }
            }
            if (p.kind === 'acid') {
              this.acidPuddle(p.x, p.y, p)
              this.playAt('acid', p.x)
            } else if (p.kind === 'frost') {
              this.playFxSheet('fx_frost_hit', p.x, p.y, { size: p.aoe * 1.45, tint: 0xb6e6ee, depth: 11 })
              this.addRing(p.x, p.y, p.aoe * 0.9, 0x9cd8e8, 0.24, 2.5)
              for (const t of this.enemiesNear(p.x, p.y, p.aoe)) this.damageEnemy(t, p.dmg, 'aoe')
            } else {
              this.explodeAt(p.x, p.y, p.aoe, p.dmg, 0xe08a4c)
              this.playAt('explosion', p.x)
            }
            p.dead = true
            break
          }
          if (p.slow) { e.slowMul = Math.min(e.slowMul, 1 - p.slow); e.slowUntil = Math.max(e.slowUntil, this.time + p.slowDur) }
          if (p.dot) {
            e.dotDps = Math.max(e.dotDps, p.dot)
            e.dotUntil = Math.max(e.dotUntil, this.time + p.dotDur)
            e.dotKind = p.kind === 'acid' ? 'acid' : 'fire'
          }
          if (this.time - this.lastImpactFx > 0.06 || p.kind === 'sniper') {
            this.lastImpactFx = this.time
            this.playFxSheet('fx_impact', e.x, e.y, { size: p.kind === 'sniper' ? 70 : 42, angle: Math.atan2(p.vy, p.vx), depth: 10.5 })
          }
          this.damageEnemy(e, p.dmg, p.kind)
          if (p.pierce > 0) { p.pierce-- } else { p.dead = true; break }
        }
        if (p.life <= 0) {
          if (p.aoe > 0 && p.kind === 'shell') this.explodeAt(p.x, p.y, p.aoe, p.dmg, 0xe08a4c)
          if (p.kind === 'acid') this.acidPuddle(p.x, p.y, p)
          p.dead = true
        }
      }
      p.sprite.setPosition(p.x, p.y)
      if (p.dead) p.sprite.destroy()
    }
    this.projectiles = this.projectiles.filter(p => !p.dead)
  }

  acidPuddle(x, y, p) {
    this.playFxSheet('fx_acid', x, y, { size: 155, depth: 10.5 })
    this.addDecal(x, y, 76, 0x7da442, 0.34, 4.5)
    for (const e of this.enemiesNear(x, y, 78)) {
      e.dotDps = Math.max(e.dotDps, p.dot || p.dmg)
      e.dotUntil = Math.max(e.dotUntil, this.time + (p.dotDur || 3))
      e.dotKind = 'acid'
      e.slowMul = Math.min(e.slowMul, 0.75)
      e.slowUntil = Math.max(e.slowUntil, this.time + 2)
      this.damageEnemy(e, p.dmg * 0.5, 'dot')
    }
  }

  // ---------- map mechanics ----------
  setupMechanic() {
    this.pits = []
    this.mechanicTimer = this.map.mechanic?.interval || 12
    // burrow: synthetic hotbar entry handled in startRun via pits placement mode
  }

  updateMechanic(dt) {
    const m = this.map.mechanic
    if (!m || this.state !== 'battle') return
    if (m.type === 'portal' && m.bridgeZone) {
      this.bridgeTimer = (this.bridgeTimer ?? (m.bridgeCollapseInterval || 40)) - dt
      if (this.bridgeTimer <= 0) {
        this.bridgeTimer = m.bridgeCollapseInterval || 40
        const [bx, by, br] = m.bridgeZone
        this.explodeAt(bx, by, br, 70, 0xb8a888, true)
        this.addDecal(bx, by, br * 0.55, 0x261c12, 0.45, 12)
        for (const en of this.enemiesNear(bx, by, br)) en.stunUntil = Math.max(en.stunUntil, this.time + 3)
        this.playAt('explosion', bx, { volume: 1.1 })
        this.shake(220, 0.005)
        this.ui.toast('The centre bridge collapses!')
      }
    }
    if (m.type === 'floodgate' || m.type === 'bell' || m.type === 'portal') {
      this.mechanicTimer -= dt
      if (this.mechanicTimer > 0) return
      this.mechanicTimer = m.interval || 14
      if (m.type === 'floodgate') {
        this.sound.play('ability')
        for (const [zx, zy, zr] of m.zones || []) {
          this.playFxSheet('fx_frost_nova', zx, zy, { size: zr * 2, tint: 0x7fa8b8, depth: 11 })
          this.addRing(zx, zy, zr, 0x7fa8b8, 0.45, 4)
          for (const e of this.enemiesNear(zx, zy, zr)) {
            this.damageEnemy(e, m.damage || 8, 'aoe')
            if (this.isPortrait) e.kby -= (m.push || 160) * 2.2
            else e.kbx -= (m.push || 160) * 2.2
          }
        }
        this.ui.toast('The floodgate flushes the lane!')
      } else if (m.type === 'bell') {
        this.sound.play('holyBell', { volume: 1.15 })
        const bx = m.x ?? this.worldW / 2, by = m.y ?? this.worldH / 2, r = m.radius || 520
        this.playFxSheet('fx_holy', bx, by, { size: 300, tint: 0xf0d488, depth: 11 })
        this.addRing(bx, by, r, 0xf0d488, 0.55, 6)
        for (const e of this.enemiesNear(bx, by, r)) {
          e.stunUntil = Math.max(e.stunUntil, this.time + (m.stunDur || 1.6))
          e.turnUntil = this.time + (m.stunDur || 1.6) + 1.2
        }
        this.ui.toast('The haunted bell tolls — skeletons turn back!')
      } else if (m.type === 'portal') {
        const golden = ENEMIES.find(e => e.id === 'golden_skeleton') || ENEMIES[0]
        for (const [zx, zy] of m.zones || []) {
          const g = this.spawnEnemy(golden, 1, this.plan.speedMul)
          g.x = zx; g.y = zy; g.golden = true
          g.sprite.setPosition(zx, zy).setTint(0xf5d674)
          // join nearest route at nearest waypoint
          let best = null
          this.map.routes.forEach((route, ri) => {
            route.forEach(([rx, ry], i) => {
              const d = dist2(zx, zy, rx, ry)
              if (!best || d < best.d) best = { d, route, ri, wp: Math.min(i + 1, route.length - 1) }
            })
          })
          if (best) { g.route = best.route; g.routeIdx = best.ri; g.wp = best.wp }
          this.playFxSheet('fx_spawn', zx, zy, { size: 120, tint: 0xf0d488, depth: 11 })
        }
        this.ui.toast('Golden skeletons flee the grave portals — catch them!')
      }
    }
  }

  digPit(x, y) {
    const m = this.map.mechanic
    if (!m || m.type !== 'burrow') return false
    const cost = m.cost || 40
    if (this.coins < cost) { this.sound.play('invalid'); this.ui.toast('Not enough coins'); return false }
    // pits go ON the path
    let onPath = false
    for (const route of this.map.routes) {
      for (let i = 0; i < route.length - 1; i++) {
        if (segDist(x, y, route[i], route[i + 1]).d < 70) onPath = true
      }
    }
    if (!onPath) { this.sound.play('invalid'); this.ui.toast('Dig burrow pits ON the skeleton path'); return false }
    if ((this.pits || []).some(p => dist2(x, y, p.x, p.y) < 110 ** 2)) {
      this.sound.play('invalid'); this.ui.toast('Too close to another pit'); return false
    }
    this.coins -= cost
    const sprite = this.scene.add.graphics().setDepth(3)
    const pit = { x, y, radius: m.radius || 62, capacity: m.capacity || 24, filled: 0, sprite, cost }
    this.pits.push(pit)
    this.updatePitVisual(pit)
    this.sound.play('place')
    this.pushHUD()
    return true
  }

  updatePitVisual(pit) {
    const g = pit.sprite
    g.clear()
    const fill = pit.filled / pit.capacity
    g.fillStyle(0x3a2c1e, 1)
    g.fillEllipse(pit.x, pit.y, pit.radius * 2, pit.radius * 1.25)
    g.fillStyle(0x6b5136, 1)
    g.fillEllipse(pit.x, pit.y + fill * pit.radius * 0.4, pit.radius * 1.7, pit.radius * (0.55 + fill * 0.6))
    g.lineStyle(4, 0x2c2014, 1)
    g.strokeEllipse(pit.x, pit.y, pit.radius * 2, pit.radius * 1.25)
    // bone markers showing remaining capacity
    g.fillStyle(0xe8dcc0, 1)
    const marks = Math.ceil((1 - fill) * 5)
    for (let i = 0; i < marks; i++) g.fillCircle(pit.x - 24 + i * 12, pit.y - pit.radius * 0.62, 3.5)
  }

  // ---------- fx helpers ----------
  spawnExitGlow() {
    for (const g of this.exitGlows || []) g.sprite.destroy()
    this.exitGlows = []
    this.exitGlow = null
    if (!this.scene || !this.scene.textures.exists('torch_pool')) return
    const exits = []
    for (const route of this.map.routes || []) {
      const end = route[route.length - 1]
      if (!end) continue
      if (exits.some(([ex, ey]) => dist2(ex, ey, end[0], end[1]) < 90 ** 2)) continue
      exits.push([end[0], end[1]])
    }
    exits.forEach(([ex, ey], i) => {
      const gx = (!this.isPortrait && ex >= this.worldW - 120) ? ex - 85 : ex
      const gy = (this.isPortrait && ey >= this.worldH - 120) ? ey - 85 : ey
      const s = this.scene.add.image(gx, gy, 'torch_pool').setDepth(1.8).setDisplaySize(320, 320).setAlpha(0.72)
      this.exitGlows.push({ sprite: s, baseSize: 320, baseAlpha: 0.72, phase: i * 1.7 })
    })
    this.exitGlow = this.exitGlows[0]?.sprite || null
  }

  spawnMuzzleFlash(t, mx, my, isBig = false) {
    if (!this.scene) return
    if (this.scene.textures.exists('muzzle_cone')) {
      const cone = this.scene.add.image(mx, my, 'muzzle_cone')
        .setDepth(10.8).setOrigin(0.1, 0.5).setRotation(t.angle)
        .setDisplaySize(isBig ? 96 : 64, isBig ? 54 : 36)
      this.fxLayer.add(cone)
      this.effects.push({ sprite: cone, life: 0.085, maxLife: 0.085, fadeOnly: true, baseAlpha: 0.95 })
    }
    if (this.scene.textures.exists('torch_pool') && this.effects.length < 180) {
      const size = isBig ? 150 : 120
      const glow = this.scene.add.image(mx, my, 'torch_pool').setDepth(1.9).setDisplaySize(size, size).setAlpha(0.32)
      this.effects.push({ sprite: glow, life: 0.1, maxLife: 0.1, fadeOnly: true, baseAlpha: 0.32 })
    }
    // Snappy barrel squash-stretch on fire
    if (t.sprite?.active) {
      const base = 1 + ((t.level || 1) - 1) * 0.07
      this.scene.tweens.killTweensOf(t.sprite)
      t.sprite.setScale(base * 0.88, base * 1.14)
      this.scene.tweens.add({ targets: t.sprite, scaleX: base, scaleY: base, duration: 110, ease: 'Quad.Out' })
    }
  }

  spawnPuff(x, y, startScale, endScale, life = 0.28, tint = null, baseAlpha = 0.92) {
    if (!this.scene || !this.scene.textures.exists('puff_white')) return null
    const s = this.scene.add.image(x, y, 'puff_white').setDepth(10.6).setScale(startScale).setAlpha(baseAlpha)
    if (tint) s.setTint(tint)
    this.fxLayer.add(s)
    this.effects.push({
      sprite: s, life, maxLife: life, startScale, endScale, baseAlpha, fadeOnly: true,
    })
    return s
  }

  playFxSheet(fxKey, x, y, opts = {}) {
    if (!this.scene || !this.scene.textures.exists(fxKey)) return null
    const meta = FX_META[fxKey] || {}
    const s = this.scene.add.sprite(x, y, fxKey).setDepth(opts.depth ?? 11)
    if (meta.origin) s.setOrigin(meta.origin.x, meta.origin.y)
    const fw = meta.frameWidth || s.frame?.width || 128
    const fh = meta.frameHeight || s.frame?.height || 128
    if (opts.sizeW && opts.sizeH) {
      s.setScale(opts.sizeW / fw, opts.sizeH / fh)
    } else if (opts.size) {
      const sc = opts.size / Math.max(fw, fh)
      s.setScale(sc)
    } else if (opts.scale) {
      s.setScale(opts.scale)
    }
    if (opts.angle != null) s.setRotation(opts.angle)
    if (opts.tint) s.setTint(opts.tint)
    if (opts.alpha != null) s.setAlpha(opts.alpha)
    this.fxLayer.add(s)
    if (this.scene.anims.exists(fxKey)) s.play(fxKey)
    const naturalDur = meta.frames && meta.fps ? (meta.frames / meta.fps) : 0.65
    if (!meta.loop && !opts.life) {
      s.once('animationcomplete', () => { if (s.active) s.destroy() })
      // safety cleanup if animation is interrupted
      this.scene.time.delayedCall(Math.ceil((naturalDur + 0.4) * 1000), () => {
        if (s.active) s.destroy()
      })
    } else {
      const life = opts.life || (meta.loop ? 0.25 : naturalDur)
      this.effects.push({ sprite: s, life, maxLife: life, fadeOnly: true, baseAlpha: opts.alpha ?? 1 })
    }
    return s
  }

  addRing(x, y, radius, color, life = 0.35, width = 3) {
    this.arcLines.push({ type: 'ring', x, y, radius, color, width, life, maxLife: life })
  }

  addLine(x1, y1, x2, y2, color, width = 3, life = 0.16) {
    this.arcLines.push({ type: 'line', x1, y1, x2, y2, color, width, life, maxLife: life })
  }

  addDecal(x, y, radius, color, alpha = 0.35, life = 6) {
    if (this.decals.length >= 24) {
      const old = this.decals.shift()
      old.sprite.destroy()
    }
    const g = this.scene.add.graphics().setDepth(1.5)
    g.fillStyle(color, alpha)
    g.fillCircle(x, y, radius)
    g.lineStyle(2, color, Math.min(0.65, alpha + 0.2))
    g.strokeCircle(x, y, radius * 0.92)
    this.decalLayer.add(g)
    this.decals.push({ sprite: g, life, maxLife: life, baseAlpha: 1 })
  }

  floatText(x, y, msg, color = '#f7efdb') {
    if (this.demoMode || !this.scene || this.popups.length >= 24) return
    const text = this.scene.add.text(x, y, msg, {
      fontFamily: '"Trebuchet MS", "Segoe UI", sans-serif',
      fontSize: '18px',
      fontStyle: 'bold',
      color,
      stroke: '#241a10',
      strokeThickness: 4,
    }).setOrigin(0.5).setDepth(14)
    this.popups.push({ text, life: 0.95, maxLife: 0.95, vy: -38 })
  }

  burst(x, y, tint, count, speed) {
    if (this.save.settings.quality === 'low') count = Math.ceil(count / 2)
    if (this.effects.length > 140) count = Math.min(count, 3)
    for (let i = 0; i < count; i++) {
      const s = this.scene.add.image(x, y, 'corpse').setDepth(10).setScale(0.28).setTint(tint)
      this.fxLayer.add(s)
      const a = Math.random() * Math.PI * 2
      const v = speed * (0.35 + Math.random() * 0.85)
      this.effects.push({ sprite: s, life: 0.45, maxLife: 0.45, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, spin: (Math.random() - 0.5) * 14 })
    }
  }

  flashFx(texture, x, y, size, life, tint) {
    const fxName = { frostNova: 'frost_nova', spawnRing: 'spawn' }[texture] || texture
    const fxKey = `fx_${fxName}`
    if (this.scene.textures.exists(fxKey)) {
      return this.playFxSheet(fxKey, x, y, { size, tint, depth: 11 })
    }
    const s = this.scene.add.image(x, y, texture).setDepth(11)
    s.setDisplaySize(size * 0.55, size * 0.55)
    if (tint) s.setTint(tint)
    this.fxLayer.add(s)
    this.effects.push({ sprite: s, life, maxLife: life, grow: size })
    return s
  }

  zapFx(x1, y1, x2, y2) {
    // Jagged multi-segment lightning arc connecting turret/chain points
    const pts = [{ x: x1, y: y1 }]
    const segs = 5
    const dx = x2 - x1, dy = y2 - y1
    const len = Math.hypot(dx, dy) || 1
    const nx = -dy / len, ny = dx / len
    for (let i = 1; i < segs; i++) {
      const t = i / segs
      const off = (Math.random() - 0.5) * Math.min(26, len * 0.22)
      pts.push({ x: x1 + dx * t + nx * off, y: y1 + dy * t + ny * off })
    }
    pts.push({ x: x2, y: y2 })
    this.arcLines.push({ type: 'poly', pts, color: 0xfff6d2, width: 4, life: 0.16, maxLife: 0.16 })
    this.arcLines.push({ type: 'poly', pts, color: 0x7cb8e8, width: 7, life: 0.14, maxLife: 0.14 })
  }

  beamFx(x, y, angle, range) {
    if (this.scene.textures.exists('fx_beam')) {
      this.playFxSheet('fx_beam', x, y, { sizeW: range, sizeH: 48, angle, depth: 11, life: 0.18 })
    } else {
      const s = this.scene.add.image(x + Math.cos(angle) * range / 2, y + Math.sin(angle) * range / 2, 'beam').setDepth(11)
      s.setDisplaySize(range, 14).setRotation(angle)
      this.fxLayer.add(s)
      this.effects.push({ sprite: s, life: 0.14, maxLife: 0.14 })
    }
    this.addLine(x, y, x + Math.cos(angle) * range, y + Math.sin(angle) * range, 0xfff6cc, 5, 0.12)
  }

  coneFx(x, y, angle, range) {
    const mx = x + Math.cos(angle) * 20, my = y + Math.sin(angle) * 20
    if (this.scene.textures.exists('fx_flame')) {
      this.playFxSheet('fx_flame', mx, my, { sizeW: range * 1.12, sizeH: range * 0.62, angle, depth: 11, life: 0.24, alpha: 0.92 })
    } else {
      const s = this.scene.add.image(x + Math.cos(angle) * range * 0.45, y + Math.sin(angle) * range * 0.45, 'flame').setDepth(11)
      s.setDisplaySize(range * 0.95, range * 0.62).setRotation(angle).setAlpha(0.8)
      this.fxLayer.add(s)
      this.effects.push({ sprite: s, life: 0.22, maxLife: 0.22 })
    }
  }

  updateEffects(dt) {
    for (const g of this.exitGlows || []) {
      if (!g.sprite?.active) continue
      const pulse = 1 + Math.sin(this.time * 3.1 + g.phase) * 0.065
      const sz = g.baseSize * pulse
      g.sprite.setDisplaySize(sz, sz)
      g.sprite.setAlpha(clamp(g.baseAlpha + Math.sin(this.time * 4.7 + g.phase) * 0.14, 0.35, 0.95))
    }

    for (const f of this.effects) {
      f.life -= dt
      const k = clamp(f.life / f.maxLife, 0, 1)
      if (f.grow) {
        const size = f.grow * (1.15 - k * 0.6)
        f.sprite.setDisplaySize(size, size)
      }
      if (f.startScale != null && f.endScale != null) {
        const sc = f.startScale + (f.endScale - f.startScale) * (1 - k * k)
        f.sprite.setScale(sc)
      }
      if (f.vx !== undefined) {
        f.sprite.x += f.vx * dt
        f.sprite.y += f.vy * dt
        f.vy += 420 * dt
      }
      if (f.spin) {
        f.sprite.rotation += f.spin * dt
      }
      const ba = f.baseAlpha ?? 1
      f.sprite.setAlpha(ba * (f.fadeOnly ? Math.min(1, k * 2.2) : Math.min(1, k * 1.6)))
      if (f.life <= 0) f.sprite.destroy()
    }
    this.effects = this.effects.filter(f => f.life > 0)

    for (const d of this.decals) {
      d.life -= dt
      d.sprite.setAlpha(clamp(d.life / 2.0, 0, 1))
      if (d.life <= 0) d.sprite.destroy()
    }
    this.decals = this.decals.filter(d => d.life > 0)

    for (const pop of this.popups) {
      pop.life -= dt
      pop.text.y += pop.vy * dt
      pop.vy *= 0.94
      pop.text.setAlpha(clamp(pop.life / 0.35, 0, 1))
      if (pop.life <= 0) pop.text.destroy()
    }
    this.popups = this.popups.filter(p => p.life > 0)

    if (this.arcGfx) {
      const g = this.arcGfx
      g.clear()
      for (const a of this.arcLines) {
        a.life -= dt
        if (a.life <= 0) continue
        const k = clamp(a.life / a.maxLife, 0, 1)
        if (a.type === 'ring') {
          const r = a.radius * (0.28 + (1 - k) * 0.78)
          g.lineStyle(Math.max(1, a.width * k), a.color, k * 0.92)
          g.strokeCircle(a.x, a.y, r)
        } else if (a.type === 'line') {
          g.lineStyle(Math.max(1, a.width * k), a.color, k)
          g.beginPath()
          g.moveTo(a.x1, a.y1)
          g.lineTo(a.x2, a.y2)
          g.strokePath()
        } else if (a.type === 'poly') {
          g.lineStyle(Math.max(1, a.width * k), a.color, k)
          g.beginPath()
          a.pts.forEach((pt, idx) => idx === 0 ? g.moveTo(pt.x, pt.y) : g.lineTo(pt.x, pt.y))
          g.strokePath()
        }
      }
      this.arcLines = this.arcLines.filter(a => a.life > 0)
    }

    for (const c of this.corpses) {
      c.life -= dt
      c.sprite.setAlpha(clamp(c.life / 5, 0, 0.92))
      if (c.life <= 0) c.sprite.destroy()
    }
    this.corpses = this.corpses.filter(c => c.life > 0)
  }

  drawHpBars() {
    if (!this.hpGfx) return
    const g = this.hpGfx
    g.clear()
    for (const e of this.enemies) {
      if (e.dead || e.hp >= e.maxHp) continue
      const b = e.def.behavior
      if (b !== 'boss' && b !== 'brute' && b !== 'shield' && b !== 'necro' && !e.golden) continue
      const w = b === 'boss' ? 54 : 30
      const h = b === 'boss' ? 6 : 4
      const bx = e.x - w / 2
      const by = e.y - 24 * (e.def.scale || 1)
      const f = clamp(e.hp / e.maxHp, 0, 1)
      g.fillStyle(0x241a10, 0.9)
      g.fillRect(bx - 1, by - 1, w + 2, h + 2)
      g.fillStyle(b === 'boss' ? 0xd94e38 : e.golden ? 0xf5d674 : 0x7fae56, 1)
      g.fillRect(bx, by, w * f, h)
    }
  }

  drawTurretMeta() {
    if (!this.turretMetaGfx) return
    const g = this.turretMetaGfx
    g.clear()
    for (const t of this.turrets) {
      if (t.level <= 1) continue
      const pips = t.level - 1
      const gap = 8
      const startX = t.x - ((pips - 1) * gap) / 2
      const py = t.y + 25
      for (let i = 0; i < pips; i++) {
        g.fillStyle(0x241a10, 1)
        g.fillCircle(startX + i * gap, py, 3.8)
        g.fillStyle(t.level >= 5 ? 0xf7e17c : 0xd9a441, 1)
        g.fillCircle(startX + i * gap, py, 2.3)
      }
    }
  }

  // ---------- HUD / minimap ----------
  pushHUD() {
    if (!this.ui || this.demoMode) return
    const waveProgress = this.state === 'battle'
      ? clamp(1 - (this.spawnLeft + this.enemies.length) / Math.max(1, this.waveTotal || 1), 0, 1)
      : 0
    this.ui.updateHUD({
      coins: Math.floor(this.coins), health: Math.max(0, this.health), maxHealth: this.maxHealth,
      wave: Math.max(1, this.wave), wavesTotal: this.mode === 'endless' ? '∞' : this.map.waves,
      remaining: this.spawnLeft + this.enemies.length, kills: this.kills,
      state: this.state, mode: this.mode, speed: this.speed, metaEarned: this.metaEarned,
      mapName: this.map.name,
      mechanic: this.map.mechanic ? `${this.map.mechanic.name}: ${this.map.mechanic.desc}` : '',
      waveProgress,
      streak: this.streak,
    })
  }

  drawMinimap() {
    const show = this.minimapOpen && (this.state === 'build' || this.state === 'battle')
    this.ui.setMinimapOpen?.(show)
    const canvas = this.ui.el?.minimapCanvas
    if (!show || !canvas || !this.scene) return
    const targetW = this.isPortrait ? 108 : 192
    const targetH = this.isPortrait ? 172 : 108
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const w = canvas.width, h = canvas.height
    const miniKey = this.isPortrait ? `minimap_${this.baseMap.id}_p` : `minimap_${this.baseMap.id}`
    const tex = this.scene.textures.exists(miniKey)
      ? this.scene.textures.get(miniKey)
      : null
    const src = tex?.getSourceImage?.()
    if (src) {
      ctx.drawImage(src, 0, 0, w, h)
    } else {
      ctx.fillStyle = '#2a3236'
      ctx.fillRect(0, 0, w, h)
    }
    const sx = w / this.worldW, sy = h / this.worldH
    // enemy pressure dots, sampled (bosses/golden drawn larger)
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]
      if (e.def.behavior === 'boss') {
        ctx.fillStyle = '#f05c3e'
        ctx.beginPath(); ctx.arc(e.x * sx, e.y * sy, 3.8, 0, Math.PI * 2); ctx.fill()
      } else if (e.golden) {
        ctx.fillStyle = '#f8df7c'
        ctx.beginPath(); ctx.arc(e.x * sx, e.y * sy, 3.1, 0, Math.PI * 2); ctx.fill()
      } else if (i % 5 === 0) {
        ctx.fillStyle = 'rgba(220,76,52,0.9)'
        ctx.beginPath(); ctx.arc(e.x * sx, e.y * sy, 2, 0, Math.PI * 2); ctx.fill()
      }
    }
    // turret gold pips
    ctx.fillStyle = '#f0d488'
    ctx.strokeStyle = '#1b140d'
    ctx.lineWidth = 1
    for (const t of this.turrets) {
      ctx.beginPath(); ctx.arc(t.x * sx, t.y * sy, 2.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
    }
    // camera viewport box (computed from midPoint for exact Phaser zoom accuracy)
    const cam = this.scene.cameras.main
    const vw = cam.width / cam.zoom
    const vh = cam.height / cam.zoom
    const vx = cam.midPoint.x - vw / 2
    const vy = cam.midPoint.y - vh / 2
    ctx.strokeStyle = '#f7efdb'
    ctx.lineWidth = 2
    ctx.strokeRect(
      vx * sx + 1,
      vy * sy + 1,
      Math.max(4, vw * sx - 2),
      Math.max(4, vh * sy - 2)
    )
  }

  updateAutoAbilities() {
    if (!this.autoAbilities || this.state !== 'battle' || this.enemies.length === 0) return
    for (const a of ABILITIES) {
      if ((this.abilityCd[a.id] || 0) > 0) continue
      // Prefer bosses, otherwise pick the densest cluster of enemies
      const boss = this.enemies.find(e => !e.dead && e.def.behavior === 'boss')
      let target = boss || null
      if (!target) {
        let bestScore = 0
        const r2 = (a.radius || 140) ** 2
        const step = Math.max(1, Math.floor(this.enemies.length / 24))
        for (let i = 0; i < this.enemies.length; i += step) {
          const cand = this.enemies[i]
          if (cand.dead) continue
          let count = 0
          for (const other of this.enemies) {
            if (!other.dead && dist2(cand.x, cand.y, other.x, other.y) < r2) count++
          }
          if (count > bestScore) { bestScore = count; target = cand }
        }
        if (bestScore < 3) continue
      }
      if (target) {
        this.fireAbility(a.id, target.x, target.y)
        break
      }
    }
  }

  // ---------- main loop ----------
  onUpdate(rawDt) {
    if (!this.scene) return
    if (this.state === 'menu') {
      const cam = this.scene.cameras.main
      const dc = this.defaultCenter()
      cam.centerOn(dc.x, dc.y)
      if (this.demoMode && !this.paused) {
        this.stepDemo(Math.min(rawDt, 0.05))
      }
      return
    }
    if (this.paused || this.state === 'report') return
    if (this.hitStop > 0) {
      this.hitStop -= rawDt
      this.updateEffects(rawDt * 0.25)
      return
    }
    const totalDt = rawDt * this.speed
    const steps = Math.min(8, Math.max(1, Math.ceil(totalDt / (1 / 60))))
    const dt = totalDt / steps
    for (let step = 0; step < steps; step++) this.stepGame(dt)
  }

  stepDemo(dt) {
    this.time += dt
    this.updateDemoSpawning(dt)
    this.updateEnemies(dt)
    this.updateTurrets(dt)
    this.updateProjectiles(dt)
    this.updateEffects(dt)
    this.drawHpBars()
  }

  stepGame(dt) {
    this.time += dt
    if (this.streakTimer > 0) {
      this.streakTimer -= dt
      if (this.streakTimer <= 0) {
        this.streakTimer = 0
        this.streak = 0
      }
    }
    if (this.state === 'battle') {
      this.updateSpawning(dt)
      this.updateMechanic(dt)
      for (const a of ABILITIES) {
        const prev = this.abilityCd[a.id] || 0
        if (prev > 0) {
          this.abilityCd[a.id] = Math.max(0, prev - dt)
          if (this.abilityCd[a.id] === 0) this.sound.play('ready')
        }
      }
      this.updateAutoAbilities()
      if (this.spawnLeft <= 0 && this.enemies.length === 0 && this.health > 0) {
        this.waveCleared()
      }
    }
    this.updateEnemies(dt)
    this.updateTurrets(dt)
    this.updateProjectiles(dt)
    this.updateEffects(dt)
    this.hudTimer -= dt
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.12
      this.pushHUD()
      if (this.state === 'battle') this.ui.showAbilities(ABILITIES, this.abilityFractions(), this.armedAbility)
      this.drawHpBars()
      this.drawTurretMeta()
      this.drawMinimap()
    }
  }

  // QA / debug hooks (headless verification)
  snapshot() {
    return {
      state: this.state, wave: this.wave, coins: Math.floor(this.coins),
      health: this.health, kills: this.kills, enemies: this.enemies.length,
      turrets: this.turrets.length, spawnLeft: this.spawnLeft,
      map: this.baseMap.id, mode: this.mode,
      isPortrait: this.isPortrait, worldW: this.worldW, worldH: this.worldH,
      demoMode: this.demoMode, streak: this.streak,
    }
  }
}
