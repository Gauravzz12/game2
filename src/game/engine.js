// Graveyard Defense core engine: Phaser scene + game state machine.
// Build before the wave (free wall/island placement, sweep arcs), abilities
// during the wave, dense pooled skeleton streams, campaign + endless.
import Phaser from 'phaser'
import { MAPS, WEAPONS, ENEMIES, ABILITIES, META_UPGRADES, wavePlan, turretStats, upgradeCost } from '../data/gameData.js'
import { createTextures, drawMapTexture } from '../art/textures.js'
import { FX_SHEETS } from '../art/fxManifest.js'
import { SoundBank } from '../audio/sfx.js'
import { UI } from '../ui/menus.js'
import { loadSave, storeSave, metaEffects, metaCost, metaLevel } from './save.js'

export const WORLD_W = 1920
export const WORLD_H = 1080
const PATH_HALF = 86 // placement exclusion half-width around route centrelines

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

export class GraveyardGame {
  constructor() {
    this.save = loadSave()
    this.sound = new SoundBank()
    this.sound.setVolumes(this.save.settings.music, this.save.settings.sfx)
    this.screen = 'title'
    this.state = 'menu' // menu | build | battle | report
    this.paused = false
    this.speed = 1
    this.map = MAPS[0]
    this.mode = 'campaign'
    this.enemies = []
    this.turrets = []
    this.projectiles = []
    this.corpses = []
    this.effects = [] // transient sprites {sprite, life, maxLife, grow}
    this.selectedWeapon = null
    this.selectedTurret = null
    this.armedAbility = null
    this.abilityCd = {}
    this.ghostAngle = 0
    this.hudTimer = 0
    this.minimapTimer = 0
    this.time = 0

    this.ui = new UI(document.getElementById('ui'), {
      onPlay: () => { this.unlockAudio(); this.ui.showMapSelect(this.save, MAPS) },
      onMap: (mapId, mode) => { this.unlockAudio(); this.startRun(mapId, mode) },
      onMetaOpen: () => this.ui.showMeta(this.save, META_UPGRADES),
      onMetaBuy: (id) => this.buyMeta(id),
      onSettings: (s) => {
        this.save.settings = { ...this.save.settings, ...s }
        this.sound.setVolumes(s.music, s.sfx)
        storeSave(this.save)
      },
      onHowTo: () => this.ui.showHowTo(),
      onBack: () => this.showTitle(),
      onSelectWeapon: (id) => this.selectWeapon(id),
      onStartWave: () => this.startWave(),
      onAbility: (id) => this.armAbility(id),
      onSpeed: (n) => { this.speed = n; this.sound.play('click') },
      onPause: () => { this.paused = true; this.ui.showPause() },
      onResume: () => { this.paused = false; this.ui.hidePause() },
      onRestart: () => { this.paused = false; this.ui.hidePause(); this.startRun(this.map.id, this.mode) },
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
      width: 960,
      height: 540,
      backgroundColor: '#2e3a30',
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      render: { antialias: true, roundPixels: false },
      scene: {
        preload() { game.onPreload(this) },
        create() { game.onCreate(this) },
        update(t, dt) { game.onUpdate(Math.min(dt, 50) / 1000) },
      },
    })
    this.MAPS = MAPS; this.WEAPONS = WEAPONS; this.ENEMIES = ENEMIES
    this.ABILITIES = ABILITIES; this.META_UPGRADES = META_UPGRADES
    window.__game = this // QA hook
  }

  unlockAudio() {
    this.sound.resume()
    if (this.state === 'menu') this.sound.startMusic('menu')
  }

  onPreload(scene) {
    for (const fx of FX_SHEETS) scene.load.atlas(fx.key, fx.png, fx.json)
  }

  // ---------- scene setup ----------
  onCreate(scene) {
    this.scene = scene
    createTextures(scene, { WEAPONS, ENEMIES, ABILITIES })
    for (const map of MAPS) drawMapTexture(scene, map)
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
    this.mapImage = scene.add.image(0, 0, `map_${this.map.id}`).setOrigin(0).setDepth(0)
    this.corpseLayer = scene.add.container(0, 0).setDepth(2)
    this.enemyLayer = scene.add.container(0, 0).setDepth(4)
    this.turretLayer = scene.add.container(0, 0).setDepth(6)
    this.projLayer = scene.add.container(0, 0).setDepth(8)
    this.fxLayer = scene.add.container(0, 0).setDepth(10)
    this.ghostGfx = scene.add.graphics().setDepth(12)
    this.ghost = scene.add.image(0, 0, `turret_${WEAPONS[0].id}`).setDepth(13).setVisible(false).setAlpha(0.85)
    this.minimap = scene.add.image(12, 420, `minimap_${this.map.id}`).setOrigin(0).setScrollFactor(0).setDepth(50)
    this.minimapGfx = scene.add.graphics().setScrollFactor(0).setDepth(51)
    this.minimap.setVisible(false)

    const cam = scene.cameras.main
    cam.setBounds(0, 0, WORLD_W, WORLD_H)
    cam.centerOn(560, 420)

    this.setupInput()
    this.showTitle()
  }

  showTitle() {
    this.state = 'menu'
    this.clearBattlefield()
    this.map = MAPS[0]
    if (this.scene) {
      this.mapImage.setTexture(`map_${this.map.id}`)
      this.scene.cameras.main.setZoom(0.62)
      this.scene.cameras.main.centerOn(760, 540)
      this.minimap.setVisible(false)
    }
    this.ui.hideScreens()
    this.ui.showTitle(this.save)
    this.sound.startMusic('menu')
  }

  clearBattlefield() {
    for (const e of this.enemies) e.sprite.destroy()
    for (const t of this.turrets) t.sprite.destroy()
    for (const p of this.projectiles) p.sprite.destroy()
    for (const c of this.corpses) c.sprite.destroy()
    for (const f of this.effects) f.sprite.destroy()
    for (const p of this.pits || []) p.sprite.destroy()
    this.pits = []
    this.enemies = []; this.turrets = []; this.projectiles = []
    this.corpses = []; this.effects = []
    this.selectedWeapon = null; this.selectedTurret = null; this.armedAbility = null
    if (this.ghost) this.ghost.setVisible(false)
    if (this.ghostGfx) this.ghostGfx.clear()
  }

  // ---------- run lifecycle ----------
  weaponUnlocked(w) {
    if (!w.unlock) return true
    if (w.unlock.meta) return metaLevel(this.save, w.unlock.meta) > 0
    if (w.unlock.map) return (this.save.stars[w.unlock.map] || 0) > 0
    return true
  }

  startRun(mapId, mode) {
    this.map = MAPS.find(m => m.id === mapId) || MAPS[0]
    this.mode = mode || 'campaign'
    this.fx = metaEffects(this.save, META_UPGRADES)
    this.clearBattlefield()
    this.state = 'build'
    this.paused = false
    this.speed = 1
    this.wave = 0
    this.coins = Math.round(this.map.startCoins + this.fx.startCoins)
    this.maxHealth = Math.round(this.map.health + this.fx.health)
    this.health = this.maxHealth
    this.kills = 0
    this.coinsEarned = 0
    this.metaEarned = 0
    this.spawnLeft = 0
    this.spawnTimer = 0
    this.time = 0
    this.bridgeTimer = undefined
    this.mechanicTimer = this.map.mechanic?.interval || 12
    this.abilityCd = {}
    for (const a of ABILITIES) this.abilityCd[a.id] = 0
    this.save.stats.runs++
    storeSave(this.save)

    this.mapImage.setTexture(`map_${this.map.id}`)
    const cam = this.scene.cameras.main
    cam.setZoom(1)
    const start = this.map.routes[0][0]
    cam.centerOn(clamp(start[0] + 560, 480, WORLD_W - 480), clamp(start[1] + 120, 270, WORLD_H - 270))
    this.minimap.setTexture(`minimap_${this.map.id}`).setVisible(true)

    this.ui.hideScreens()
    this.setupMechanic()
    this.ui.showHUD()
    const unlocked = WEAPONS.filter(w => this.weaponUnlocked(w)).map(w => w.id)
    const hotbarWeapons = this.map.mechanic?.type === 'burrow'
      ? [{ id: 'burrow-pit', name: 'Burrow Pit', kind: 'pit', cost: this.map.mechanic.cost || 40,
           desc: 'Dig on the path: skeletons fall in until it fills with corpses.' }, ...WEAPONS]
      : WEAPONS
    this.hotbarWeapons = hotbarWeapons
    if (this.map.mechanic?.type === 'burrow') unlocked.push('burrow-pit')
    this.ui.showHotbar(hotbarWeapons, null, this.coins, unlocked)
    this.ui.showAbilities(ABILITIES, this.abilityFractions(), null)
    this.ui.setHint(this.map.mechanic ? `${this.map.mechanic.name}: ${this.map.mechanic.desc}` : 'Pick a weapon, tap a wall to place it.')
    this.sound.startMusic('menu')
    this.pushHUD()
  }

  startWave() {
    if (this.state !== 'build') return
    this.wave++
    this.plan = wavePlan(this.map, this.wave, this.mode === 'endless')
    this.mechanicTimer = this.map.mechanic?.interval || 12
    this.spawnLeft = this.plan.total
    this.spawnTimer = 0
    this.state = 'battle'
    this.selectedWeapon = null
    this.ghost.setVisible(false)
    this.ghostGfx.clear()
    this.selectTurret(null)
    this.ui.setHint('')
    this.sound.play('horn')
    if (this.plan.boss) this.sound.play('boss')
    this.sound.startMusic(this.plan.boss ? 'boss' : 'battle')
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
    const best = this.save.bestWave[this.map.id] || 0
    if (this.wave > best) this.save.bestWave[this.map.id] = this.wave
    storeSave(this.save)
    this.sound.play('waveClear')
    this.ui.toast(`Wave ${this.wave} cleared! +${bonus + interest} coins, +${bones} bones`)
    if (this.mode === 'campaign' && this.wave >= this.map.waves) return this.endRun(true)
    this.state = 'build'
    for (const pit of this.pits || []) { pit.filled = 0; this.updatePitVisual(pit) }
    this.sound.startMusic('menu')
    this.ui.setHint('Build phase — place/upgrade turrets, then START WAVE.')
    this.pushHUD()
  }

  endRun(victory) {
    this.state = 'report'
    let stars = 0
    if (victory) {
      stars = this.health >= this.maxHealth * 0.75 ? 3 : this.health >= this.maxHealth * 0.4 ? 2 : 1
      if (stars > (this.save.stars[this.map.id] || 0)) this.save.stars[this.map.id] = stars
      const idx = MAPS.findIndex(m => m.id === this.map.id)
      if (MAPS[idx + 1] && !this.save.unlockedMaps.includes(MAPS[idx + 1].id)) {
        this.save.unlockedMaps.push(MAPS[idx + 1].id)
      }
      this.save.stats.victories++
      const bones = Math.round(60 * (1 + this.fx.metaPct))
      this.metaEarned += bones
      this.save.meta += bones
    }
    this.save.stats.kills += this.kills
    storeSave(this.save)
    this.sound.play(victory ? 'victory' : 'defeat')
    this.sound.startMusic('menu')
    this.ui.showReport({
      victory, waves: this.wave, kills: this.kills, coinsEarned: this.coinsEarned,
      metaEarned: this.metaEarned, stars, mapName: this.map.name, mode: this.mode,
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
  setupInput() {
    const scene = this.scene
    this.pointers = new Map()
    this.drag = null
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
      const k = ev.key.toLowerCase()
      if (k >= '1' && k <= '8') {
        const w = WEAPONS[Number(k) - 1]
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
    cam.setZoom(clamp(z, 0.5, 1.7))
    cam.centerOn(cx, cy)
    this.clampCamera()
  }

  clampCamera() {
    const cam = this.scene.cameras.main
    const vw = 960 / cam.zoom, vh = 540 / cam.zoom
    cam.scrollX = clamp(cam.scrollX, 0, Math.max(0, WORLD_W - vw))
    cam.scrollY = clamp(cam.scrollY, 0, Math.max(0, WORLD_H - vh))
  }

  handleTap(p) {
    const wx = p.worldX, wy = p.worldY
    if (this.state === 'battle' && this.armedAbility) {
      this.fireAbility(this.armedAbility, wx, wy)
      return
    }
    if (this.state !== 'build') return
    // tap existing turret -> panel
    const t = this.turrets.find(t => dist2(wx, wy, t.x, t.y) < 34 ** 2)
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
      this.ui.setHint('Tap ON the skeleton path to dig a burrow pit. It fills with corpses, then they walk over it. Emptied each wave.')
      this.ui.updateHotbar(Math.floor(this.coins), this.selectedWeapon)
      this.sound.play('click')
      return
    }
    const w = WEAPONS.find(w => w.id === id)
    if (id && w && !this.weaponUnlocked(w)) {
      this.sound.play('invalid')
      this.ui.toast(`${w.name} is locked — ${w.unlock?.meta ? 'unlock in the Bone Shop' : 'clear the previous map'}`)
      return
    }
    this.selectedWeapon = (!forceOff && this.selectedWeapon !== id) ? id : null
    this.ghostAngleManual = false
    this.selectTurret(null)
    if (this.selectedWeapon) {
      this.ghost.setTexture(`turret_${id}`).setVisible(true)
      this.ui.setHint('Tap a wall/island to place. Q/E rotates aim.')
      this.sound.play('click')
    } else {
      this.ghost.setVisible(false)
      this.ghostGfx.clear()
    }
    this.ui.updateHotbar(Math.floor(this.coins), this.selectedWeapon)
  }

  placementValid(x, y) {
    if (x < 36 || y < 36 || x > WORLD_W - 36 || y > WORLD_H - 36) return false
    if (this.turrets.some(t => dist2(x, y, t.x, t.y) < 54 ** 2)) return false
    for (const [ix, iy, r] of this.map.islands) {
      if (dist2(x, y, ix, iy) < (r - 8) ** 2) return true
    }
    for (const route of this.map.routes) {
      for (let i = 0; i < route.length - 1; i++) {
        if (segDist(x, y, route[i], route[i + 1]).d < PATH_HALF) return false
      }
    }
    return true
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
    if (this.coins < w.cost) {
      this.sound.play('invalid'); this.ui.toast('Not enough coins'); return false
    }
    if (!this.placementValid(x, y)) {
      this.sound.play('invalid')
      this.ui.toast('Cannot build on the skeleton path')
      this.scene.cameras.main.shake(90, 0.0022)
      return false
    }
    const near = this.nearestRoutePoint(x, y)
    const baseAngle = this.ghostAngleManual ? this.ghostAngle : Math.atan2(near.y - y, near.x - x)
    const sprite = this.scene.add.image(x, y, `turret_${w.id}`).setDepth(6)
    this.turretLayer.add(sprite)
    const turret = {
      weapon: w, level: 1, x, y, sprite, baseAngle, angle: baseAngle,
      phase: Math.random() * Math.PI * 2, cooldown: Math.random() * 0.2,
      invested: w.cost, stats: null,
    }
    turret.stats = this.computeStats(turret)
    this.turrets.push(turret)
    this.coins -= w.cost
    this.sound.play('place')
    this.burst(x, y, 0xd8c9a3, 8, 60)
    if (this.coins < w.cost) this.selectWeapon(null, true)
    this.ui.updateHotbar(Math.floor(this.coins), this.selectedWeapon)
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

  updateGhost(p) {
    if (!this.scene) return
    const wx = p.worldX, wy = p.worldY
    this.pointerWorld = { x: wx, y: wy }
    this.ghostGfx.clear()
    if (this.state === 'battle' && this.armedAbility) {
      const a = ABILITIES.find(a => a.id === this.armedAbility)
      this.ghostGfx.lineStyle(3, 0xe8dcc0, 0.9)
      this.ghostGfx.strokeCircle(wx, wy, a?.radius || 140)
      this.ghostGfx.fillStyle(0xc4452f, 0.18)
      this.ghostGfx.fillCircle(wx, wy, a?.radius || 140)
      return
    }
    if (this.state !== 'build' || !this.selectedWeapon || this.selectedWeapon === 'burrow-pit') { this.ghost.setVisible(false); return }
    const w = WEAPONS.find(w => w.id === this.selectedWeapon)
    if (!w) return
    const valid = this.placementValid(wx, wy) && this.coins >= w.cost
    const near = this.nearestRoutePoint(wx, wy)
    if (!this.ghostAngleManual) this.ghostAngle = Math.atan2(near.y - wy, near.x - wx)
    this.ghost.setPosition(wx, wy).setVisible(true)
      .setRotation(this.ghostAngle)
      .setTint(valid ? 0xd8ffd0 : 0xff8a76)
    const range = (w.range || 300) * (1 + (this.fx?.rangePct || 0))
    this.ghostGfx.lineStyle(3, valid ? 0xf0e6cc : 0xc4452f, 0.9)
    this.ghostGfx.strokeCircle(wx, wy, range)
    const arc = Phaser.Math.DegToRad(w.arc || 70)
    this.ghostGfx.fillStyle(valid ? 0x2e3a30 : 0xc4452f, 0.34)
    this.ghostGfx.slice(wx, wy, range, this.ghostAngle - arc / 2, this.ghostAngle + arc / 2, false)
    this.ghostGfx.fillPath()
  }

  selectTurret(turret) {
    this.selectedTurret = turret
    if (!turret) { this.ui.hideTurretPanel(); return }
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
    t.sprite.setScale(1 + (t.level - 1) * 0.07)
    this.sound.play('upgrade')
    this.burst(t.x, t.y, 0xf0d488, 14, 90)
    this.selectTurret(t)
    this.ui.updateHotbar(Math.floor(this.coins), this.selectedWeapon)
    this.pushHUD()
  }

  sellTurret() {
    const t = this.selectedTurret
    if (!t || this.state !== 'build') return
    this.coins += Math.round(t.invested * (0.7 + this.fx.sellPct))
    t.sprite.destroy()
    this.turrets = this.turrets.filter(x => x !== t)
    this.sound.play('sell')
    this.selectTurret(null)
    this.ui.updateHotbar(Math.floor(this.coins), this.selectedWeapon)
    this.pushHUD()
  }

  rotateAim(dir) {
    if (this.selectedTurret && this.state === 'build') {
      this.selectedTurret.baseAngle += dir * Math.PI / 12
      this.sound.play('click')
    } else if (this.selectedWeapon) {
      this.ghostAngleManual = true
      this.ghostAngle += dir * Math.PI / 12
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
      this.explodeAt(x, y, a.radius, a.damage, 0xe08a4c)
      this.sound.play('explosion')
      this.scene.cameras.main.shake(160, 0.004)
    } else if (a.kind === 'meteor') {
      this.sound.play('meteor')
      for (let i = 0; i < 7; i++) {
        const mx = x + (Math.random() - 0.5) * a.radius * 1.5
        const my = y + (Math.random() - 0.5) * a.radius * 1.5
        this.scene.time.delayedCall(i * 130, () => {
          if (this.state === 'battle') { this.explodeAt(mx, my, a.radius * 0.55, a.damage, 0xe08a4c); this.sound.play('explosion') }
        })
      }
    } else if (a.kind === 'freeze') {
      this.sound.play('freeze')
      this.flashFx('frostNova', x, y, a.radius * 2, 0.7, 0x8fb3b8)
      for (const e of this.enemiesNear(x, y, a.radius)) {
        e.stunUntil = Math.max(e.stunUntil, this.time + 3.5)
        this.damageEnemy(e, a.damage, 'aoe')
      }
    } else if (a.kind === 'nova') {
      this.sound.play('ability')
      this.flashFx('frostNova', x, y, a.radius * 2, 0.6, 0xf0d488)
      for (const e of this.enemiesNear(x, y, a.radius)) {
        e.slowMul = Math.min(e.slowMul, 0.45)
        e.slowUntil = this.time + 3
        this.damageEnemy(e, a.damage, 'aoe')
      }
    }
    this.ui.showAbilities(ABILITIES, this.abilityFractions(), null)
  }

  explodeAt(x, y, radius, damage, tint) {
    this.flashFx('explosion', x, y, radius * 2, 0.35, tint)
    this.burst(x, y, tint, 22, 220)
    for (const e of this.enemiesNear(x, y, radius)) this.damageEnemy(e, damage, 'aoe')
  }

  // ---------- spawning & enemies ----------
  spawnEnemy(def, hpMul, speedMul) {
    const route = this.map.routes[Math.floor(Math.random() * this.map.routes.length)]
    const start = route[0]
    const sprite = this.scene.add.sprite(start[0], start[1], `enemy_${def.id}`, 0).setDepth(4)
    sprite.setScale(def.scale || 1)
    if (this.scene.anims.exists(`enemy_${def.id}_walk`)) {
      sprite.play({ key: `enemy_${def.id}_walk`, frameRate: 6 + (def.speed / 18) })
    }
    this.enemyLayer.add(sprite)
    const hp = Math.round(def.hp * hpMul)
    const e = {
      def, sprite, hp, maxHp: hp, route, wp: 1,
      x: start[0], y: start[1],
      ox: (Math.random() - 0.5) * 110, oy: (Math.random() - 0.5) * 110,
      speed: def.speed * speedMul * (0.9 + Math.random() * 0.2),
      slowMul: 1, slowUntil: 0, stunUntil: 0, turnUntil: 0,
      dotDps: 0, dotUntil: 0, abilityTimer: 2 + Math.random() * 2,
      dead: false, golden: false,
    }
    if (def.behavior === 'ghost') sprite.setAlpha(0.62)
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
    while (this.spawnTimer <= 0 && this.spawnLeft > 0) {
      this.spawnTimer += this.plan.interval
      this.spawnLeft--
      const bossCount = typeof this.plan.boss === 'number' ? this.plan.boss : (this.plan.boss ? 1 : 0)
      const spawnedSoFar = this.plan.total - this.spawnLeft
      const isBoss = bossCount > 0 && spawnedSoFar > 0 &&
        Math.floor(Math.max(0, spawnedSoFar / this.plan.total - 0.55) * bossCount / 0.45) !==
        Math.floor(Math.max(0, (spawnedSoFar - 1) / this.plan.total - 0.55) * bossCount / 0.45)
      const def = isBoss ? (ENEMIES.find(e => e.behavior === 'boss') || this.pickEnemyDef()) : this.pickEnemyDef()
      this.spawnEnemy(def, this.plan.hpMul, this.plan.speedMul)
      if (isBoss) { this.ui.toast('A GIANT SKELETON APPROACHES'); this.sound.play('boss') }
    }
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
      if (this.time < e.stunUntil) { e.sprite.anims.pause(); continue }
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
      if (d < 42 && this.time >= e.turnUntil) {
        e.wp++
        e.ox = (Math.random() - 0.5) * 110
        e.oy = (Math.random() - 0.5) * 110
        if (e.wp >= e.route.length) { this.leakEnemy(e); continue }
      } else if (d > 1) {
        const v = e.speed * mul * dt
        e.x += dx / d * v
        e.y += dy / d * v
        e.sprite.setFlipX(dx < 0)
      }
      e.sprite.setPosition(e.x, e.y)
      e.sprite.setDepth(4 + e.y / 10000)
      // burrow pits
      for (const pit of pits) {
        if (pit.filled < pit.capacity && dist2(e.x, e.y, pit.x, pit.y) < pit.radius ** 2) {
          pit.filled++
          this.burst(pit.x, pit.y, 0x8a6b48, 10, 110)
          this.sound.play('death')
          this.killEnemy(e, true)
          this.updatePitVisual(pit)
          break
        }
      }
      if (e.dead) continue
      // necromancer aura: revive a corpse nearby
      if (e.def.behavior === 'necro') {
        e.abilityTimer -= dt
        if (e.abilityTimer <= 0) {
          e.abilityTimer = 4
          const corpse = this.corpses.find(c => dist2(c.x, c.y, e.x, e.y) < 190 ** 2)
          if (corpse) {
            corpse.life = 0
            const grunt = ENEMIES.find(x => x.behavior === 'normal') || ENEMIES[0]
            const revived = this.spawnEnemy(grunt, this.plan.hpMul, this.plan.speedMul)
            revived.x = corpse.x; revived.y = corpse.y
            revived.route = e.route; revived.wp = e.wp
            this.flashFx('spawnRing', corpse.x, corpse.y, 90, 0.4, 0xb8a888)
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
    this.health -= e.def.damage
    if (e.def.damage > 0) {
      this.sound.play('leak')
      this.scene.cameras.main.shake(120, 0.003)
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
    e.sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL)
    this.scene.time.delayedCall(45, () => { if (!e.dead && e.sprite.active) { e.sprite.clearTint(); e.sprite.setTintMode(Phaser.TintModes.MULTIPLY) } })
    if (e.hp <= 0) this.killEnemy(e)
  }

  killEnemy(e, noReward = false) {
    if (e.dead) return
    e.dead = true
    this.kills++
    if (!noReward) {
      const reward = e.def.reward * (1 + this.fx.coinPct)
      this.coins += reward
      this.coinsEarned += reward
      if (e.golden) { this.sound.play('coin'); this.ui.toast(`Golden skeleton! +${Math.round(reward)} coins`) }
    }
    this.sound.play('death')
    // corpse decal
    const corpse = this.scene.add.image(e.x, e.y, 'corpse').setDepth(2)
      .setRotation(Math.random() * Math.PI * 2).setScale(e.def.scale || 1)
    this.corpseLayer.add(corpse)
    this.corpses.push({ sprite: corpse, x: e.x, y: e.y, life: 9 })
    if (this.corpses.length > 420) { const old = this.corpses.shift(); old.sprite.destroy() }
    this.burst(e.x, e.y, 0xe8dcc0, 5, 80)
    if (e.def.behavior === 'bomber') {
      this.explodeAt(e.x, e.y, 105, 14, 0xe08a4c)
      this.sound.play('explosion')
    }
    if (e.def.behavior === 'boss') {
      this.explodeAt(e.x, e.y, 190, 30, 0xf0d488)
      this.ui.toast('GIANT SKELETON DOWN!')
      this.coins += 150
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
    for (const t of this.turrets) {
      const w = t.weapon, s = t.stats
      const buff = this.moonlightBuff(t)
      const sweepKinds = ['stream', 'shell', 'mortar', 'cone', 'beam', 'sniper', 'acid']
      if (this.state === 'battle' || this.state === 'build') {
        if (sweepKinds.includes(w.kind)) {
          const arc = Phaser.Math.DegToRad(w.arc || 70)
          t.angle = t.baseAngle + Math.sin(this.time * ((w.sweep || 45) / 40) + t.phase) * arc / 2
        } else {
          const target = this.nearestEnemy(t.x, t.y, s.range)
          if (target) t.angle = angleLerp(t.angle, Math.atan2(target.y - t.y, target.x - t.x), Math.min(1, dt * 7))
        }
        t.sprite.setRotation(t.angle)
      }
      if (this.state !== 'battle') continue
      t.cooldown -= dt
      if (t.cooldown > 0) continue
      const fired = this.fireTurret(t, buff)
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
        this.sound.play(w.kind === 'frost' ? 'frost' : 'shoot')
        return true
      }
      case 'shell': case 'mortar': {
        this.spawnProjectile(t, mx, my, t.angle, dmg)
        this.sound.play('cannon')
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
          this.damageEnemy(target, dmg * Math.pow(0.75, hit), 'zap')
          from = target
          pool = this.enemiesNear(from.x, from.y, 150)
          hit++
        }
        this.sound.play('zap')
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
            this.damageEnemy(e, dmg * 0.35, 'dot')
            any = true
          }
        }
        if (any) {
          this.coneFx(t.x, t.y, t.angle, s.range)
          this.sound.play('flame')
        }
        return any
      }
      case 'beam': {
        // hitscan along sweep line, pierces
        let any = false
        for (const e of this.enemiesNear(t.x, t.y, s.range)) {
          const a = Math.atan2(e.y - t.y, e.x - t.x)
          let d = Math.abs((a - t.angle) % (Math.PI * 2))
          if (d > Math.PI) d = Math.PI * 2 - d
          const dist = Math.hypot(e.x - t.x, e.y - t.y)
          if (d * dist < 26) { this.damageEnemy(e, dmg, 'beam'); any = true }
        }
        this.beamFx(t.x, t.y, t.angle, s.range)
        this.sound.play('laser')
        return true
      }
      case 'nova': case 'holy': {
        const targets = this.enemiesNear(t.x, t.y, s.range)
        if (!targets.length) return false
        this.flashFx(w.kind === 'holy' ? 'frostNova' : 'explosion', t.x, t.y, s.range * 2, 0.4, 0xf0d488)
        for (const e of targets) {
          this.damageEnemy(e, dmg, 'aoe')
          if (w.kind === 'holy') e.stunUntil = Math.max(e.stunUntil, this.time + 0.7)
        }
        this.sound.play('ability')
        return true
      }
      case 'shredder': {
        const targets = this.enemiesNear(t.x, t.y, s.range)
        if (!targets.length) return false
        for (const e of targets) this.damageEnemy(e, dmg, 'aoe')
        this.burst(t.x, t.y, 0xd8c9a3, 10, 160)
        this.sound.play('shoot')
        return true
      }
      default: return false
    }
  }

  spawnProjectile(t, x, y, angle, dmg) {
    const w = t.weapon, s = t.stats
    const tex = { stream: 'proj_stream', sniper: 'proj_stream', frost: 'proj_frost', acid: 'proj_frost', shell: 'proj_shell', mortar: 'proj_mortar' }[w.kind] || 'proj_stream'
    const sprite = this.scene.add.image(x, y, tex).setDepth(8).setRotation(angle)
    this.projLayer.add(sprite)
    const speed = s.projSpeed || w.projSpeed || 700
    this.projectiles.push({
      sprite, x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      dmg, kind: w.kind, aoe: s.aoe || 0, pierce: s.pierce || 0,
      slow: s.slow || 0, slowDur: s.slowDur || 0, dot: s.dot || 0, dotDur: s.dotDur || 0,
      life: (s.range || 320) / speed * 1.15, hitSet: new Set(),
      tx: x + Math.cos(angle) * (s.range || 320) * 0.85,
      ty: y + Math.sin(angle) * (s.range || 320) * 0.85,
      t0: this.time, flight: (s.range || 320) * 0.85 / speed,
    })
  }

  updateProjectiles(dt) {
    for (const p of this.projectiles) {
      if (p.dead) continue
      p.life -= dt
      if (p.kind === 'mortar') {
        const k = clamp((this.time - p.t0) / Math.max(0.1, p.flight), 0, 1)
        p.x = p.sprite.x + (p.tx - p.sprite.x) * Math.min(1, dt * 3)
        p.y = p.sprite.y + (p.ty - p.sprite.y) * Math.min(1, dt * 3)
        p.sprite.setScale(1 + Math.sin(k * Math.PI) * 0.9)
        if (k >= 1 || p.life <= 0) {
          this.explodeAt(p.tx, p.ty, p.aoe || 110, p.dmg, 0xe08a4c)
          this.sound.play('explosion')
          p.dead = true
        }
      } else {
        p.x += p.vx * dt
        p.y += p.vy * dt
        const hits = this.enemiesNear(p.x, p.y, 24)
        for (const e of hits) {
          if (p.hitSet.has(e)) continue
          p.hitSet.add(e)
          if (p.aoe > 0) {
            for (const t of this.enemiesNear(p.x, p.y, p.aoe)) {
              if (p.slow) { t.slowMul = Math.min(t.slowMul, 1 - p.slow); t.slowUntil = this.time + p.slowDur }
              if (p.dot) { t.dotDps = Math.max(t.dotDps, p.dot); t.dotUntil = this.time + p.dotDur }
            }
            this.explodeAt(p.x, p.y, p.aoe, p.dmg, p.kind === 'acid' ? 0x9ab86a : 0xe08a4c)
            this.sound.play('explosion')
            p.dead = true
            break
          }
          if (p.slow) { e.slowMul = Math.min(e.slowMul, 1 - p.slow); e.slowUntil = this.time + p.slowDur }
          if (p.dot) { e.dotDps = Math.max(e.dotDps, p.dot); e.dotUntil = this.time + p.dotDur }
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
    this.flashFx('frostNova', x, y, 150, 2.2, 0x9ab86a)
    for (const e of this.enemiesNear(x, y, 78)) {
      e.dotDps = Math.max(e.dotDps, p.dot || p.dmg)
      e.dotUntil = this.time + (p.dotDur || 3)
      e.slowMul = Math.min(e.slowMul, 0.75)
      e.slowUntil = this.time + 2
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
        this.explodeAt(bx, by, br, 70, 0xb8a888)
        for (const en of this.enemiesNear(bx, by, br)) en.stunUntil = Math.max(en.stunUntil, this.time + 3)
        this.sound.play('explosion')
        this.scene.cameras.main.shake(200, 0.004)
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
          this.flashFx('frostNova', zx, zy, zr * 2, 0.7, 0x7fa8b8)
          for (const e of this.enemiesNear(zx, zy, zr)) {
            this.damageEnemy(e, m.damage || 8, 'aoe')
            e.x -= (m.push || 160)
          }
        }
        this.ui.toast('The floodgate flushes the lane!')
      } else if (m.type === 'bell') {
        this.sound.play('horn')
        const bx = m.x ?? 960, by = m.y ?? 540, r = m.radius || 520
        this.flashFx('frostNova', bx, by, r * 2, 0.8, 0xf0d488)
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
          g.sprite.setPosition(zx, zy).setTint(0xf0d488)
          // join nearest route at nearest waypoint
          let best = null
          for (const route of this.map.routes) {
            route.forEach(([rx, ry], i) => {
              const d = dist2(zx, zy, rx, ry)
              if (!best || d < best.d) best = { d, route, wp: Math.min(i + 1, route.length - 1) }
            })
          }
          if (best) { g.route = best.route; g.wp = best.wp }
          this.flashFx('spawnRing', zx, zy, 120, 0.5, 0xf0d488)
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
  burst(x, y, tint, count, speed) {
    if (this.save.settings.quality === 'low') count = Math.ceil(count / 2)
    for (let i = 0; i < count; i++) {
      const s = this.scene.add.image(x, y, 'corpse').setDepth(10).setScale(0.28).setTint(tint)
      this.fxLayer.add(s)
      const a = Math.random() * Math.PI * 2
      const v = speed * (0.35 + Math.random() * 0.85)
      this.effects.push({ sprite: s, life: 0.45, maxLife: 0.45, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, spin: (Math.random() - 0.5) * 14 })
    }
  }

  flashFx(texture, x, y, size, life, tint) {
    // Prefer Pixelfx sprite-sheet animations when loaded (fx_<name>).
    const fxName = { frostNova: 'frost_nova', spawnRing: 'spawn' }[texture] || texture
    const fxKey = `fx_${fxName}`
    if (this.scene.textures.exists(fxKey)) {
      const s = this.scene.add.sprite(x, y, fxKey).setDepth(11)
      const frame = s.frame
      const scale = size / Math.max(frame.width, frame.height)
      s.setScale(scale)
      if (tint) s.setTint(tint)
      if (this.scene.anims.exists(fxKey)) s.play(fxKey)
      this.fxLayer.add(s)
      this.effects.push({ sprite: s, life, maxLife: life, grow: 0 })
      return s
    }
    const s = this.scene.add.image(x, y, texture).setDepth(11)
    s.setDisplaySize(size * 0.55, size * 0.55)
    if (tint) s.setTint(tint)
    this.fxLayer.add(s)
    this.effects.push({ sprite: s, life, maxLife: life, grow: size })
    return s
  }

  zapFx(x1, y1, x2, y2) {
    const d = Math.hypot(x2 - x1, y2 - y1)
    const s = this.scene.add.image((x1 + x2) / 2, (y1 + y2) / 2, 'zap').setDepth(11)
    s.setDisplaySize(d, 26)
    s.setRotation(Math.atan2(y2 - y1, x2 - x1))
    this.fxLayer.add(s)
    this.effects.push({ sprite: s, life: 0.16, maxLife: 0.16 })
  }

  beamFx(x, y, angle, range) {
    const s = this.scene.add.image(x + Math.cos(angle) * range / 2, y + Math.sin(angle) * range / 2, 'beam').setDepth(11)
    s.setDisplaySize(range, 14)
    s.setRotation(angle)
    this.fxLayer.add(s)
    this.effects.push({ sprite: s, life: 0.14, maxLife: 0.14 })
  }

  coneFx(x, y, angle, range) {
    const s = this.scene.add.image(x + Math.cos(angle) * range * 0.45, y + Math.sin(angle) * range * 0.45, 'flame').setDepth(11)
    s.setDisplaySize(range * 0.95, range * 0.62)
    s.setRotation(angle)
    s.setAlpha(0.8)
    this.fxLayer.add(s)
    this.effects.push({ sprite: s, life: 0.22, maxLife: 0.22 })
  }

  updateEffects(dt) {
    for (const f of this.effects) {
      f.life -= dt
      const k = clamp(f.life / f.maxLife, 0, 1)
      if (f.grow) {
        const size = f.grow * (1.15 - k * 0.6)
        f.sprite.setDisplaySize(size, size)
      }
      if (f.vx !== undefined) {
        f.sprite.x += f.vx * dt
        f.sprite.y += f.vy * dt
        f.vy += 420 * dt
        f.sprite.rotation += (f.spin || 0) * dt
      }
      f.sprite.setAlpha(Math.min(1, k * 1.6))
      if (f.life <= 0) f.sprite.destroy()
    }
    this.effects = this.effects.filter(f => f.life > 0)
    for (const c of this.corpses) {
      c.life -= dt
      c.sprite.setAlpha(clamp(c.life / 2.5, 0, 1))
      if (c.life <= 0) c.sprite.destroy()
    }
    this.corpses = this.corpses.filter(c => c.life > 0)
  }

  // ---------- HUD / minimap ----------
  pushHUD() {
    if (!this.ui) return
    this.ui.updateHUD({
      coins: Math.floor(this.coins), health: Math.max(0, this.health), maxHealth: this.maxHealth,
      wave: Math.max(1, this.wave), wavesTotal: this.mode === 'endless' ? '∞' : this.map.waves,
      remaining: this.spawnLeft + this.enemies.length, kills: this.kills,
      state: this.state, mode: this.mode, speed: this.speed, metaEarned: this.metaEarned,
      mapName: this.map.name,
      mechanic: this.map.mechanic ? `${this.map.mechanic.name}: ${this.map.mechanic.desc}` : '',
    })
  }

  drawMinimap() {
    if (!this.minimap.visible) return
    const my = this.state === 'build' ? 300 : 420
    this.minimap.setY(my)
    const g = this.minimapGfx
    g.clear()
    const cam = this.scene.cameras.main
    const sx = 192 / WORLD_W, sy = 108 / WORLD_H
    g.lineStyle(2, 0xf0e6cc, 0.95)
    g.strokeRect(12 + cam.scrollX * sx, my + cam.scrollY * sy, (960 / cam.zoom) * sx, (540 / cam.zoom) * sy)
    g.fillStyle(0xc4452f, 0.9)
    // enemy pressure dots, sampled
    for (let i = 0; i < this.enemies.length; i += 6) {
      const e = this.enemies[i]
      g.fillCircle(12 + e.x * sx, my + e.y * sy, 2)
    }
    g.fillStyle(0xf0d488, 1)
    for (const t of this.turrets) g.fillCircle(12 + t.x * sx, my + t.y * sy, 2.2)
  }

  // ---------- main loop ----------
  onUpdate(rawDt) {
    if (!this.scene) return
    if (this.state === 'menu') {
      const cam = this.scene.cameras.main
      cam.scrollX += rawDt * 14
      if (cam.scrollX > WORLD_W - 960 / cam.zoom) cam.scrollX = 0
      return
    }
    if (this.paused || this.state === 'report') return
    const totalDt = rawDt * this.speed
    const steps = Math.min(8, Math.max(1, Math.ceil(totalDt / (1 / 60))))
    const dt = totalDt / steps
    for (let step = 0; step < steps; step++) this.stepGame(dt)
  }

  stepGame(dt) {
    this.time += dt
    if (this.state === 'battle') {
      this.updateSpawning(dt)
      this.updateMechanic(dt)
      for (const a of ABILITIES) {
        if (this.abilityCd[a.id] > 0) this.abilityCd[a.id] -= dt
      }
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
      this.drawMinimap()
    }
  }

  // QA / debug hooks (headless verification)
  snapshot() {
    return {
      state: this.state, wave: this.wave, coins: Math.floor(this.coins),
      health: this.health, kills: this.kills, enemies: this.enemies.length,
      turrets: this.turrets.length, spawnLeft: this.spawnLeft,
      map: this.map.id, mode: this.mode,
    }
  }
}
