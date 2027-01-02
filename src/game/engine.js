// Graveyard Defense core engine: Phaser scene + game state machine.
// Build before the wave (free wall/island placement, sweep arcs), abilities
// during the wave, dense pooled skeleton streams, campaign + endless.
import Phaser from 'phaser'
import {
  MAPS, WEAPONS, ENEMIES, ABILITIES, META_UPGRADES,
  WORLD_L, WORLD_P, orientMap,
  CHANNEL_BASE_W, buildSplineRoute, distToSplineSamples,
  wavePlan, turretStats, ECONOMY, MAX_WEAPON_LEVEL,
  MAX_MERGE_TIER, MERGE_MIN_LEVEL, mergeTierInfo, mergePatternFor, canMergeTurrets,
  placementCost, mergeCost, sellRefund,
  UNIQUE_ATTACK_LEVEL, weaponUniqueAttack,
  ELEMENTAL_COMBOS, ABILITY_KILL_CHARGE, weaponComboTag,
  weaponBulkUpgradePlan, weaponGateStatus, weaponMetaUnlocked,
  weaponsUnlockingAtWave, nextWaveUnlockHint,
  weaponMasteryMilestones, nextWeaponMastery, activeWeaponMasteries,
  BETWEEN_WAVE_EVENT_INTERVAL, pickBetweenWaveEvent, streakTierFor,
  ELITE_MODS, RUN_CONFIG, RELICS, CURSED_CARDS,
  RUN_START_PATRONS, patronById, ELEMENT_INFUSIONS, elementById,
  DUAL_ELEMENT_COMBOS, activeElementCombos, DUO_BOONS,
  KEEPSAKES, HEAT_LEVELS, heatConfig,
  rewardDoorsForRaid, boonPatronForRaid, nextRewardPreview, generateTypedDraftChoices,
  isRealmUnlocked, threatPreview, bossStyleFor,
  WEAPON_EVOLUTIONS, WEAPON_EVOLUTIONS_T2, RELIC_SYNERGIES,
  envConfigFor, raidPhaseAt, computeBuildLean, nextMetaUnlock,
  SHOP_COIN_PACKS, SHOP_GEM_PACKS, SHOP_WEAPON_BUNDLES,
  GEM_SINKS, SHOP_COSMETICS,
  ACHIEVEMENTS, achievementStatus, specialDamageMultiplier,
  FUN_MODES, getDailyChallenge,
  pickRaidObjective, mercyBonusFor, weatherForMap,
} from '../data/gameData.js'
import { createTextures, drawMapTexture, makeKeepTexture, getMapEnvAnchors, ensureTurretTierTexture } from '../art/textures.js'
import { FX_SHEETS } from '../art/fxManifest.js'
import { SoundBank } from '../audio/sfx.js'
import { UI } from '../ui/menus.js'
import {
  loadSave, storeSave, metaEffects, metaCost, metaLevel,
  loadActiveRun, saveActiveRun, clearActiveRun,
} from './save.js'
import { showRewardedAd } from './ads.js'
import { HordeEscapeMode } from './escape.js'

export const WORLD_W = WORLD_L.w
export const WORLD_H = WORLD_L.h

const DEMO_TURRET_IDS = ['ballista', 'cannon', 'gatling', 'frost', 'tesla']
const ENEMY_POOL_CAP = 5200
const PROJ_POOL_CAP = 280
const CORPSE_POOL_CAP = 180
const FX_POOL_CAP = 160
const ENV_AMBIENT_POOL_CAP = 32
const GRID_CELL = 96
const GRID_COLS = 22
const GRID_ROWS = 22
const KILL_MILESTONES = [100, 250, 500, 1000, 2500, 5000, 10000]
const RIVER_LANES = [
  -0.94, -0.86, -0.78, -0.70, -0.62, -0.54, -0.46, -0.38, -0.30, -0.22, -0.14, -0.05,
   0.05,  0.14,  0.22,  0.30,  0.38,  0.46,  0.54,  0.62,  0.70,  0.78,  0.86,  0.94,
]
const CLIFF_H_WORLD = 44 // must match textures.js cliff extrusion
const RING10_COS = Array.from({ length: 10 }, (_, i) => Math.cos((i / 10) * Math.PI * 2))
const RING10_SIN = Array.from({ length: 10 }, (_, i) => Math.sin((i / 10) * Math.PI * 2))
const ELITE_RING_HEX = new Map()
for (const m of ELITE_MODS) {
  if (typeof m.ringColor === 'string' && m.ringColor.startsWith('#')) {
    ELITE_RING_HEX.set(m.id, parseInt(m.ringColor.slice(1), 16))
  }
}
function getEliteRingHex(elite) {
  if (!elite) return 0xe8c456
  let col = ELITE_RING_HEX.get(elite.id)
  if (col === undefined) {
    col = typeof elite.ringColor === 'string'
      ? (parseInt(elite.ringColor.replace('#', ''), 16) || 0xe8c456)
      : (Number(elite.ringColor) || 0xe8c456)
    ELITE_RING_HEX.set(elite.id, col)
  }
  return col
}
const ZERO_FX = {
  startCoins: 0, health: 0, damagePct: 0, ratePct: 0, rangePct: 0,
  coinPct: 0, abilityCdPct: 0, sellPct: 0, interestPct: 0, metaPct: 0,
  turretCap: 0, biomeBonusPct: 0, trapCapBonus: 0, critChancePct: 0,
  armorPen: 0, aoePct: 0, dotPct: 0, abilityDmgPct: 0, waveHeal: 0,
  upgradeDiscountPct: 0, streakBonusPct: 0,
  startSpots: 0, startWeapons: 0, draftRerolls: 0,
  blastDmgPct: 0, eliteHpPct: 0, enemySpeedPct: 0, extraLeakDmg: 0,
  missileKillReload: 0,
  luckPct: 0, reviveDiscount: 0, overdrivePct: 0, overdriveSec: 0,
  missileDmgPct: 0, missileCdPct: 0, elementPotencyPct: 0,
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const dist2 = (x1, y1, x2, y2) => (x1 - x2) ** 2 + (y1 - y2) ** 2
function hexToInt(c, fallback = 0xffffff) {
  if (typeof c === 'number' && Number.isFinite(c)) return c & 0xffffff
  if (typeof c === 'string') {
    const s = c.trim().replace(/^#/, '')
    if (/^[0-9a-f]{6}$/i.test(s)) return parseInt(s, 16)
  }
  return fallback
}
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
    this.save = loadSave(META_UPGRADES)
    this.sound = new SoundBank()
    this.sound.setVolumes(this.save.settings.music, this.save.settings.sfx)
    this.screen = 'title'
    this.state = 'menu' // menu | build | battle | report
    this.paused = false
    this.muted = (this.save.settings.music === 0 && this.save.settings.sfx === 0)
    this.savedVol = { music: this.save.settings.music || 0.5, sfx: this.save.settings.sfx || 0.8 }
    this.speed = clamp(Number(this.save.settings?.speed) || 1, 1, 3)
    this.lastRemovedTurret = null
    this._autoPausedByModal = false
    this.escape = new HordeEscapeMode(this)
    this.isPortrait = false
    this.worldW = WORLD_L.w
    this.worldH = WORLD_L.h
    this.baseMap = MAPS[0]
    this.map = MAPS[0]
    this.mode = 'run'
    this.demoMode = false
    this.demoSpawnTimer = 0
    this.fx = { ...ZERO_FX }
    this.enemies = []
    this.turrets = []
    this.projectiles = []
    this.corpses = []
    this.effects = [] // transient sprites {sprite, life, maxLife, grow, startScale, endScale, baseAlpha, spin, pooled}
    this.decals = []  // lingering craters / frost rings / acid puddles
    this.popups = []  // floating text popups
    this.arcLines = [] // transient zap/tracer/ring vectors
    this.hazardPools = [] // lingering burning lava pools
    this.exitGlows = [] // pulsing torch_pool sprites at exit gatehouse(s)
    this.exitGlow = null
    this.envGlows = []
    this.envAmbientPool = []
    this.envAnchors = null
    this.envConfig = null
    this.envDrawTimer = 0
    this.envGateDustTimer = 0
    this.enemySpritePools = new Map()
    this.enemyPoolTotal = 0
    this.projSpritePool = []
    this.corpsePool = []
    this.fxImagePool = []
    this.poolCounters = { enemyReused: 0, enemyCreated: 0, projReused: 0, corpseReused: 0 }
    this.riverLaneIdx = 0
    this.visibleHotbarWeapons = []
    this.selectedWeapon = null
    this.selectedTurret = null
    this.pendingPlace = null // { weapon, x, y, angle }
    this.aimDragging = null  // { kind: 'pending'|'turret', sx, sy, moved, lastTickAngle }
    this.mergeDrag = null    // { source, sx, sy, active, worldX, worldY, hoverTarget }
    this.mergeSelectSource = null // tap-select merge fallback
    this.comboStats = { shatter: 0, toxic: 0 }
    this.uniqueAttacksFired = 0
    this.abilityCharge = 0
    this._cdShavedThisSec = 0
    this._cdShaveResetTimer = 0
    this._lastShatterFx = 0
    this._lastToxicFx = 0
    this._lastUniquePop = 0
    this._hintSeen = {}
    this.lastAimTick = 0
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
    this.lastCritFx = 0
    this.blizzardUntil = 0
    this.streak = 0
    this.streakTimer = 0
    this.bestStreak = 0
    this.biggestBlastKills = 0
    this.closestCallHp = null
    this.closestCallRaid = 0
    this.raidPhase = null
    this.recentLeakCount = 0
    this.recentLeakTimer = 0
    this.slowMoTimer = 0
    this.slowMoCd = 0
    this.heartbeatTimer = 0
    this.nearBreachActive = false
    this.nextKillMilestoneIdx = 0
    this.nextKillMilestone = KILL_MILESTONES[0]
    this.lowHpWarned = false
    this.waveTotal = 0
    this.time = 0

    this.ui = new UI(document.getElementById('ui'), {
      onPlay: () => { this.unlockAudio(); this.ui.showMapSelect(this.save, MAPS) },
      onMap: (mapId) => {
        const m = MAPS.find(x => x.id === mapId)
        if (m && !isRealmUnlocked(m, this.save)) {
          this.sound.play('invalid')
          this.ui.toast(`${m.name} is locked`)
          return
        }
        this.unlockAudio()
        this.startRun(mapId)
      },
      onResumeRun: () => {
        this.unlockAudio()
        if (!this.resumeSavedRun()) this.showTitle()
      },
      onDiscardRun: () => this.discardSavedRun(),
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
      onCancelWeapon: () => {
        if (this.movingTurret) this.cancelMoveTurret()
        else if (this.pendingPlace) this.cancelPendingPlacement()
        else this.selectWeapon(null, true)
      },
      onConfirmPlace: () => {
        if (this.movingTurret) this.confirmMoveTurret()
        else this.confirmPendingPlacement()
      },
      onFlipAim: () => this.flipAim(),
      onSnapAim: () => this.snapAimToLane(),
      onInfo: () => {
        const m = this.map?.mechanic && !['burrow', 'whirlpool', 'briar'].includes(this.map.mechanic.type)
          ? this.map.mechanic
          : null
        this.ui.toast(m ? `${m.name}: ${m.desc}` : `${this.map.name}: Move & aim pre-placed weapons, clear raids, and choose Arsenal or Boon rewards.`)
      },
      onHowTo: () => this.ui.showHowTo(),
      onBack: () => this.showTitle(),
      onSelectWeapon: (id) => this.selectWeapon(id),
      onStartWave: () => this.startWave(),
      onAbility: (id) => this.armAbility(id),
      onSpeed: (n) => {
        this.speed = clamp(Number(n) || 1, 1, 3)
        this.save.settings.speed = this.speed
        storeSave(this.save)
        this.sound.play('click')
      },
      onPause: () => { this.paused = true; this.sound.stopHorde?.(); this.ui.showPause() },
      onResume: () => { this.paused = false; this._autoPausedByModal = false; this.ui.hidePause() },
      onRestart: () => {
        this.paused = false; this._autoPausedByModal = false; this.ui.hidePause(); clearActiveRun()
        if (this.funMode) this.startFunMode(this.funMode, { mapId: this.baseMap.id, dateStr: this.funModeMeta?.dateStr })
        else this.startRun(this.baseMap.id)
      },
      onQuit: () => {
        if (this.state === 'build') this.persistActiveRun()
        if (this.state === 'escape') this.escape.cleanup()
        this.paused = false
        this._autoPausedByModal = false
        this.ui.hidePause()
        this.showTitle()
      },
      onUpgradeTurret: () => {},
      onOverclockTurret: () => {},
      onSellTurret: () => this.removeTurret(),
      onRemoveTurret: () => this.removeTurret(),
      onMoveTurret: () => this.startMoveTurret(),
      onMergeTurret: () => this.startMergeSelect(),
      onClearLayout: () => this.clearLayout(),
      onUndoRemove: () => this.undoLastRemove(),
      onOpenUpgrades: () => this.openUpgrades(),
      onBuyUpgrade: (kind, id, stat) => this.buyRunUpgrade(kind, id, stat),
      onBuyWeaponUpgrade: (weaponId, mode) => this.buyWeaponUpgrade(weaponId, mode),
      onRotateAim: (dir) => this.rotateAim(dir),
      onClosePanel: () => this.selectTurret(null),
      onSupplyAd: () => this.watchAdSupplyCrate(),
      onDoubleFangs: () => this.watchAdDoubleFangs(),
      onStartBoonPick: (id) => this.pickStartBoon(id),
      onKeepsakePick: (id) => this.pickKeepsake(id),
      onSelectHeat: (level) => this.setSelectedHeat(level),
      onRewardDoorPick: (doorId) => this.pickRewardDoor(doorId),
      onDraftPick: (id) => this.pickDraftCard(id),
      onDraftReroll: () => this.rerollDraft(),
      onDraftGemReroll: () => this.rerollDraftWithGems(),
      onDraftSkip: () => this.skipDraft(),
      onEventPick: (optionId) => this.pickBetweenWaveEventOption(optionId),
      onEventSkip: () => this.skipBetweenWaveEvent(),
      onRelicInfo: (id) => this.showRelicToast(id),
      onChoosePerk: (id) => this.pickDraftCard(id),
      onSkipPerk: () => this.skipDraft(),
      onReviveAd: () => this.watchAdRevive(),
      onReviveGems: () => this.reviveWithGems(),
      onReviveDecline: () => this.declineRevive(),
      onShopOpen: () => this.openShop(),
      onShopBuyCoins: (id) => this.buyCoinPack(id),
      onShopBuyGems: (id) => this.buyGemPackSimulated(id),
      onShopBuyBundle: (id, method) => this.buyWeaponBundle(id, method),
      onShopBuyCosmetic: (id) => this.buyCosmetic(id),
      onShopEquipCosmetic: (id) => this.equipCosmetic(id),
      onAchievementsOpen: () => this.openAchievements(),
      onClaimAchievement: (id) => this.claimAchievement(id),
      onClaimAllAchievements: () => this.claimAllAchievements(),
      onEscapeStart: (mapId) => this.startEscape(mapId),
      onEscapeExit: () => this.exitEscape(),
      onEscapeRestart: () => this.startEscape(this.escape?.mapId || 'boot-hill'),
      onFunModesOpen: () => this.openFunModes(),
      onFunModeStart: (modeId, opts) => this.startFunMode(modeId, opts),
      onHeroMove: (vx, vy) => this.setHeroInput(vx, vy),
      onHeroAttack: (down) => this.setHeroAttackHeld(down),
      onHeroDash: () => this.triggerHeroDash(),
      onModalChange: (open) => {
        if (this.state === 'battle') {
          if (open && !this.paused) {
            this._autoPausedByModal = true
            this.paused = true
            this.sound.stopHorde?.()
          } else if (!open && this._autoPausedByModal) {
            this._autoPausedByModal = false
            this.paused = false
          }
        }
      },
    })

    this.runWeapons = []
    this.weaponLevels = {}
    this.runAbilities = []
    this.maxSpots = RUN_CONFIG.startSpots
    this.runRelics = []
    this.runCurses = []
    this.runTypeCapBonus = {}
    this.weaponMods = {}
    this.abilityMods = {}
    this.keepUpgrades = 0
    this.draftRerollsLeft = RUN_CONFIG.startRerolls
    this.seenSpotCard = false
    this.currentDraft = null
    this.prevDraftIds = []
    this.allies = []
    this.hitCounter = 0
    this.vampiricKills = 0
    this.splineRoutes = []
    this.allCarveSplines = []
    this.supplyUsesLeft = ECONOMY.supplyMaxPerRun
    this.reviveUsed = false
    this.doubledFangs = false
    this.awaitingRevive = false
    this.awaitingDraft = false
    this.awaitingEvent = false
    this.currentEvent = null
    this.lastEventId = null
    this.nextRaidMod = null
    this.pendingUnlockToast = null
    this._eventShownForWave = 0
    // Zero-allocation spatial hash grid for 5,000+ alive enemies
    this._grid = Array.from({ length: GRID_COLS * GRID_ROWS }, () => [])
    this._gridActiveCells = []
    this._gridDirty = true

    const game = this
    this.phaser = new Phaser.Game({
      type: Phaser.AUTO,
      parent: 'game',
      backgroundColor: '#1b1f23',
      scale: {
        // HD max: game size = CSS size x devicePixelRatio (cap 3), canvas
        // CSS-stretched to viewport in onCreate. Backing store matches the
        // phone panel instead of rendering CSS-pixel soft.
        mode: Phaser.Scale.NONE,
        width: Math.round((typeof window !== 'undefined' ? window.innerWidth : 960) * Math.min(3, (typeof window !== 'undefined' && window.devicePixelRatio) || 1)),
        height: Math.round((typeof window !== 'undefined' ? window.innerHeight : 540) * Math.min(3, (typeof window !== 'undefined' && window.devicePixelRatio) || 1)),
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
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => this.persistActiveRun())
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.persistActiveRun()
      })
    }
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
    this.rebuildSplines()
    if (this.scene?.cameras?.main) {
      this.scene.cameras.main.setBackgroundColor(
        bm.mesaMode ? (this.map.palette?.path || '#10222e') : '#1b1f23'
      )
    }
    if (this.mapImage && this.scene?.textures.exists(mapKey)) {
      this.mapImage.setTexture(mapKey).setDisplaySize(this.worldW, this.worldH)
    }
    this._keepSig = null
    this.refreshKeepVisual?.()
    return mapKey
  }

  isDualKeep() {
    return !!(this.map?.dualKeep && Array.isArray(this.map?.keepPos2))
  }

  refreshKeepVisual() {
    if (!this.scene || !this.keepSprite) return
    const keepSkin = this.save?.equippedKeepSkin
      ? SHOP_COSMETICS.find(c => c.id === this.save.equippedKeepSkin && c.slot === 'keep')
      : null
    const tier = (this.keepUpgrades || 0) >= 8 ? 3 : (this.keepUpgrades || 0) >= 5 ? 2 : (this.keepUpgrades || 0) >= 2 ? 1 : 0
    const renderOneKeep = (sprite, flagGfx, pos, hp, maxHp, sigKey) => {
      if (!sprite || !pos) return
      const frac = maxHp > 0 ? clamp(hp / maxHp, 0, 1) : 1
      const damage = frac > 0.66 ? 0 : frac > 0.33 ? 1 : 2
      const key = makeKeepTexture(this.scene, this.baseMap || this.map, tier, damage)
      const sig = key + '@' + pos[0] + ',' + pos[1]
      if (this[sigKey] !== sig) {
        this[sigKey] = sig
        sprite.setTexture(key).setPosition(pos[0], pos[1]).setDisplaySize(196, 196)
      }
      sprite.setVisible(true)
      if (keepSkin?.tint) sprite.setTint(keepSkin.tint)
      else sprite.clearTint()
      if (flagGfx) {
        const fx0 = pos[0], fy0 = pos[1] - 104
        const wave = Math.sin(this.time * 6) * 4
        const col = keepSkin?.banner
          ? hexToInt(keepSkin.banner, 0xb64432)
          : ([0xb64432, 0xc96a2e, 0xe87872, 0xf2cc4b, 0x9db8c4, 0xe8668b][tier] || 0xb64432)
        flagGfx.clear()
        flagGfx.lineStyle(2.4, 0x2c241c, 1); flagGfx.beginPath(); flagGfx.moveTo(fx0, fy0 + 16); flagGfx.lineTo(fx0, fy0 - 8); flagGfx.strokePath()
        flagGfx.fillStyle(col, 1)
        flagGfx.fillPoints([{ x: fx0 + 1, y: fy0 - 8 }, { x: fx0 + 24, y: fy0 - 3 + wave }, { x: fx0 + 1, y: fy0 + 3 }], true)
        flagGfx.fillStyle(0xe2bc5a, 1); flagGfx.fillCircle(fx0, fy0 - 9, 2.6)
      }
      if (damage >= 1 && (this.state === 'battle' || this.state === 'build')) {
        this._keepSmokeT = (this._keepSmokeT || 0) - 0.12
        if (this._keepSmokeT <= 0) {
          this._keepSmokeT = damage >= 2 ? 0.16 : 0.4
          this.spawnPuff(pos[0] + (Math.random() - 0.5) * 30, pos[1] - 78, 0.22, 0.55, 0.9, damage >= 2 ? 0x4a3a30 : 0x8a8078, 0.5)
          if (damage >= 2) this.burst(pos[0], pos[1] - 40, 0xf07830, 3, 60)
        }
      }
    }
    const keep1 = this.map?.keepPos || [this.worldW / 2, this.worldH - 150]
    renderOneKeep(this.keepSprite, this.keepFlag, keep1, this.health, this.maxHealth, '_keepSig')
    if (this.isDualKeep() && this.keepSprite2) {
      renderOneKeep(this.keepSprite2, this.keepFlag2, this.map.keepPos2, this.health2 ?? this.health, this.maxHealth2 ?? this.maxHealth, '_keepSig2')
    } else {
      this.keepSprite2?.setVisible(false)
      this.keepFlag2?.clear()
    }
  }

  // Route GRAPH: explicit map.graph (Boot Hill/desert) or auto-derived by
  // splitting routes at shared points (merges/forks) for the other maps.
  // Enemies flow edge -> node -> weighted branch choice. distToKeep (Dijkstra
  // on reversed graph) forbids cycles: only progress-making edges are taken.
  buildGraph() {
    const widen = this.map?.widenZones || []
    let edges = []
    let spawns = []
    if (this.map?.graph?.edges?.length) {
      edges = this.map.graph.edges.map(e => ({ ...e }))
      spawns = [...(this.map.graph.spawns || [])]
    } else {
      const routes = this.map?.routes || []
      const key = (pt) => pt[0] + ',' + pt[1]
      const counts = new Map()
      for (const r of routes) for (const pt of r) counts.set(key(pt), (counts.get(key(pt)) || 0) + 1)
      const nodeId = new Map()
      const nid = (pt) => {
        const k = key(pt)
        if (!nodeId.has(k)) nodeId.set(k, 'n' + nodeId.size)
        return nodeId.get(k)
      }
      const seen = new Set()
      routes.forEach((route, ri) => {
        let start = 0
        for (let i = 1; i < route.length; i++) {
          const isNode = i === route.length - 1 || counts.get(key(route[i])) > 1
          if (!isNode) continue
          const pts = route.slice(start, i + 1)
          const from = nid(pts[0]), to = nid(pts[pts.length - 1])
          const sig = from + '>' + to + ':' + pts.map(key).join('|')
          if (!seen.has(sig) && pts.length >= 2) {
            seen.add(sig)
            const id = 'e' + edges.length
            edges.push({ id, from, to, w: 1, pts })
            if (start === 0 && ri < routes.length) spawns.push(id)
          }
          start = i
        }
      })
      // Cross-link routes (appended last, endpoints on other routes) are not spawns:
      // a spawn edge must start at a map edge / route mouth far from keep.
      const keep = this.map?.keepPos || [this.worldW, this.worldH / 2]
      spawns = spawns.filter(id => {
        const e = edges.find(x => x.id === id)
        const [x, y] = e.pts[0]
        return x <= 10 || y <= 10 || x >= this.worldW - 10 || y >= this.worldH - 10
      })
      if (!spawns.length && edges.length) spawns = [edges[0].id]
    }
    // Splines + cumulative arc lengths (movement is arc-length based)
    const channelW = this.map?.channelW || CHANNEL_BASE_W
    this.channelW = channelW
    edges.forEach((e, idx) => {
      e.spline = buildSplineRoute(e.pts, 18, idx, channelW, widen, false)
      e.cum = [0]
      e.length = 0
      for (let i = 1; i < e.spline.length; i++) {
        e.length += Math.hypot(e.spline[i].x - e.spline[i - 1].x, e.spline[i].y - e.spline[i - 1].y)
        e.cum.push(e.length)
      }
    })
    // distToKeep: Dijkstra from keep-side terminal nodes on reversed graph.
    const outgoing = new Map(), incoming = new Map()
    for (const e of edges) {
      if (!outgoing.has(e.from)) outgoing.set(e.from, [])
      if (!incoming.has(e.to)) incoming.set(e.to, [])
      outgoing.get(e.from).push(e)
      incoming.get(e.to).push(e)
    }
    const dist = new Map()
    const terminals = edges.filter(e => !outgoing.has(e.to)).map(e => e.to)
    for (const t of terminals) dist.set(t, 0)
    if (edges.some(e => e.to === 'keep')) dist.set('keep', 0)
    if (edges.some(e => e.to === 'keepB')) dist.set('keepB', 0)
    let changed = true
    while (changed) {
      changed = false
      for (const e of edges) {
        const dt = dist.get(e.to)
        if (dt == null) continue
        const nd = dt + e.length
        if (dist.get(e.from) == null || nd < dist.get(e.from)) { dist.set(e.from, nd); changed = true }
      }
    }
    for (const e of edges) {
      e.distFrom = dist.get(e.from) ?? Infinity
      e.distTo = dist.get(e.to) ?? Infinity
    }
    this.graphEdges = edges
    this.graphById = new Map(edges.map(e => [e.id, e]))
    this.graphOutgoing = outgoing
    this.spawnEdgeIds = spawns.filter(id => this.graphById.has(id))
    this.splineRoutes = edges.map(e => e.spline)
    this.map.routes = edges.map(e => e.pts)
    const routeCarve = edges.flatMap((e, idx) => buildSplineRoute(e.pts, 18, idx, channelW, widen, false))
    const extraCarve = (this.map?.carveChannels || []).flatMap((r, idx) =>
      buildSplineRoute(r, 18, edges.length + idx, channelW, widen, true))
    this.allCarveSplines = [...routeCarve, ...extraCarve]
    this.computeFloorLimits()
    this.smoothFloorLimits()
  }

  // FLOOR-ONLY: visible floor = navy channel minus the south cliff band
  // (plateau mask extruded CLIFF_H south). Precompute per-sample lateral
  // limits by testing candidate points against channel clearance + cliff
  // test (point is cliff if shifting north up to CLIFF_H hits plateau).
  clearanceAt(x, y) {
    let best = Infinity
    for (const arr of this._clearanceLists || []) {
      for (let i = 0; i < arr.length; i++) {
        const sm = arr[i]
        const dx = x - sm.x, dy = y - sm.y
        if (dx > 220 || dx < -220 || dy > 220 || dy < -220) continue
        const sc = Math.hypot(dx, dy) - sm.halfW
        if (sc < best) best = sc
      }
    }
    return best
  }

  isFloorPoint(x, y, margin = 6) {
    if (this.clearanceAt(x, y) > -margin) return false // on mesa top / edge
    for (const d of [14, 28, CLIFF_H_WORLD]) {
      if (this.clearanceAt(x, y - d) > 3) return false // cliff wall band
    }
    return true
  }

  computeFloorLimits() {
    this._clearanceLists = this.splineRoutes
    for (const e of this.graphEdges || []) {
      for (const sm of e.spline) {
        const hw = sm.halfW || CHANNEL_BASE_W / 2
        const nx = sm.nx || 0, ny = sm.ny || 0
        const ok = (lat) => this.isFloorPoint(sm.x + nx * lat, sm.y + ny * lat, 5)
        let lo = 0, hi = 0
        if (ok(0)) {
          let a = 0, b = hw
          for (let i = 0; i < 7; i++) { const m = (a + b) / 2; if (ok(m)) a = m; else b = m }
          hi = a
          a = 0; b = -hw
          for (let i = 0; i < 7; i++) { const m = (a + b) / 2; if (ok(m)) a = m; else b = m }
          lo = a
        } else {
          let fMin = Infinity, fMax = -Infinity
          for (let l = -hw; l <= hw; l += 4) {
            if (ok(l)) { if (l < fMin) fMin = l; if (l > fMax) fMax = l }
          }
          if (fMin <= fMax) { lo = fMin; hi = fMax }
          else { lo = -hw * 0.35; hi = hw * 0.35 }
        }
        sm.latMin = lo
        sm.latMax = hi
      }
    }
  }

  // Smooth lateral floor limits along each edge so lane position never snaps
  // sideways when the visible floor width changes sample to sample.
  smoothFloorLimits() {
    for (const e of this.graphEdges || []) {
      const sp = e.spline
      // Conservative smoothing: never wider than the narrowest true floor in
      // the window (averaging spilled lanes onto the fork wedge/cliff).
      const lo = sp.map(sm => sm.latMin ?? -50), hi = sp.map(sm => sm.latMax ?? 50)
      for (let i = 0; i < sp.length; i++) {
        const a = Math.max(0, i - 2), b = Math.min(sp.length - 1, i + 2)
        let slo = -Infinity, shi = Infinity
        for (let j = a; j <= b; j++) { slo = Math.max(slo, lo[j]); shi = Math.min(shi, hi[j]) }
        sp[i].latMin = slo
        sp[i].latMax = shi
      }
    }
  }

  // Position at arc-length s along an edge, in a stable lateral lane.
  // laneFrac -0.92..0.92 maps into the smoothed visible-floor limits, so the
  // patch is floor-only by construction and never cuts cliffs.
  sampleEdge(edge, s, laneFrac, kbLat = 0, latOverride = null) {
    const sp = edge?.spline
    if (!sp?.length) return { x: 0, y: 0, tx: 0, ty: 1, nx: 1, ny: 0, idx: 0 }
    const cs = clamp(s, 0, edge.length || 0)
    let lo = 0, hi = sp.length - 1
    while (lo < hi) { const mid = (lo + hi) >> 1; if ((edge.cum[mid] || 0) < cs) lo = mid + 1; else hi = mid }
    const i1 = Math.max(1, lo), i0 = i1 - 1
    const seg = Math.max(1e-6, (edge.cum[i1] || 0) - (edge.cum[i0] || 0))
    const f = clamp((cs - (edge.cum[i0] || 0)) / seg, 0, 1)
    const a = sp[i0], b = sp[i1]
    const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f
    let tx = a.tx + (b.tx - a.tx) * f, ty = a.ty + (b.ty - a.ty) * f
    const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl
    const nx = -ty, ny = tx
    const latLo = (a.latMin ?? -44) + ((b.latMin ?? -44) - (a.latMin ?? -44)) * f + 5
    const latHi = (a.latMax ?? 44) + ((b.latMax ?? 44) - (a.latMax ?? 44)) * f - 5
    const laneLat = Math.min(latLo, latHi) + ((clamp(laneFrac, -0.94, 0.94) + 0.94) / 1.88) * Math.abs(latHi - latLo)
    const targetLat = clamp(laneLat + kbLat, Math.min(latLo, latHi), Math.max(latLo, latHi))
    const lat = latOverride == null ? targetLat
      : clamp(latOverride, Math.min(latLo, latHi), Math.max(latLo, latHi))
    return { x: x + nx * lat, y: y + ny * lat, tx, ty, nx, ny, idx: i1, lat, targetLat }
  }

  placeOnArc(e) {
    const edge = this.graphById?.get(e.edgeId)
    if (!edge) return
    const pos = this.sampleEdge(edge, (e.s || 0) + (e.kbS || 0), e.laneFrac || 0, e.kbLat || 0, e.latCur ?? null)
    e.latTarget = pos.targetLat
    if (e.latCur == null) e.latCur = pos.lat
    e.x = pos.x + (e.blendX || 0); e.y = pos.y + (e.blendY || 0)
    e.tx = pos.tx; e.ty = pos.ty; e.nx = pos.nx; e.ny = pos.ny
    e.wp = pos.idx
    e.spline = edge.spline
    e.route = edge.pts
  }

  // Clamp an entity onto the channel floor of its current edge sample.
  clampToFloor(e) { this.placeOnArc(e) }

  rebuildSplines() {
    this.branchCounts = {}
    this.spawnCounts = {}
    this._bossWarned = false
    this._miniWarned = false
    if (this.map?.graph?.edges?.length || this.map?.routes?.length) this.buildGraph()
    else { this.splineRoutes = []; this.allCarveSplines = []; this.graphEdges = []; this.spawnEdgeIds = [] }
    this._spotsCache = null
  }

  // Weighted branch choice at a fork; weights shift per raid so pressure
  // moves between branches and one choke cannot be camped all run.
  chooseEdge(edgeIds) {
    const raid = this.wave || 1
    let total = 0
    const weights = edgeIds.map(id => {
      const e = this.graphById.get(id)
      let h = 0
      for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 997
      const shift = 1 + 0.55 * Math.sin(raid * 1.7 + h * 0.37)
      let w = Math.max(0.15, (e?.w || 1) * shift)
      // Elite surge: one branch (deterministic per raid) carries the weight.
      if (this.plan?.event === 'elite-surge' && edgeIds.length > 1) {
        const hot = edgeIds[(raid * 7 + 3) % edgeIds.length]
        if (id === hot) w *= 2.6
      }
      total += w
      return w
    })
    let r = Math.random() * total
    for (let i = 0; i < edgeIds.length; i++) { r -= weights[i]; if (r <= 0) return edgeIds[i] }
    return edgeIds[edgeIds.length - 1]
  }

  // Enemy reached end of its edge: flow through fork/merge or leak at keep.
  advanceEdge(e, overflow = 0) {
    const cur = this.graphById?.get(e.edgeId)
    const outs = (cur && this.graphOutgoing.get(cur.to)) || []
    const progress = outs.filter(o => o.distTo < (cur?.distTo ?? Infinity) + 1 || o.to === 'keep' || o.to === 'keepB')
    const pool = progress.length ? progress : outs
    if (!pool.length || cur?.to === 'keep' || cur?.to === 'keepB') {
      this.leakEnemy(e, cur?.to === 'keepB' ? 1 : 0)
      return false
    }
    const nextId = pool.length === 1 ? pool[0].id : this.chooseEdge(pool.map(o => o.id))
    const next = this.graphById.get(nextId)
    const oldX = e.x, oldY = e.y
    e.edgeId = nextId
    e.spline = next.spline
    e.route = next.pts
    e.s = Math.max(0, overflow)
    e.blendX = 0; e.blendY = 0
    e.latCur = null // new edge: target lat applies, blend carries the offset
    this.placeOnArc(e)
    // Lane-normal rotates at forks/merges: blend from the old position so
    // the goblin visibly flows around the corner instead of teleporting.
    e.blendX = oldX - e.x; e.blendY = oldY - e.y
    e.latCur = e.latTarget // blend already carries the full offset; don't double-correct via lat
    e.x = oldX; e.y = oldY
    this.branchCounts[nextId] = (this.branchCounts[nextId] || 0) + 1
    if (pool.length > 1 && this.sound && Math.random() < 0.02) this.sound.play('surge', { volume: 0.5 })
    return true
  }

  // Weapon spots auto-generated along cliff edges (refs: turrets line the rim).
  placementSpots() {
    if (this._spotsCache && this._spotsKey === this.map?.id + (this.isPortrait ? 'p' : 'l')) return this._spotsCache
    const spots = []
    const keep = this.map?.keepPos || [this.worldW / 2, this.worldH - 150]
    for (const spline of this.splineRoutes || []) {
      let acc = 0
      for (let i = 1; i < spline.length; i++) {
        const a = spline[i - 1], b = spline[i]
        acc += Math.hypot(b.x - a.x, b.y - a.y)
        if (acc < 118) continue
        acc = 0
        for (const side of [-1, 1]) {
          const off = (b.halfW || 61) + 30
          const x = b.x + (b.nx || 0) * off * side
          const y = b.y + (b.ny || 0) * off * side
          if (x < 36 || y < 36 || x > this.worldW - 36 || y > this.worldH - 36) continue
          if (Math.hypot(x - keep[0], y - keep[1]) < 110) continue
          // must sit on mesa: clear of every channel
          let clear = true
          for (const sp2 of this.allCarveSplines || []) {
            if (Math.hypot(x - sp2.x, y - sp2.y) < (sp2.halfW || 61) + 10) { clear = false; break }
          }
          if (!clear) continue
          if (spots.some(([sx, sy]) => Math.hypot(x - sx, y - sy) < 84)) continue
          spots.push([Math.round(x), Math.round(y), 36])
        }
      }
    }
    this._spotsCache = spots.length ? spots : (this.map?.islands || [])
    this._spotsKey = this.map?.id + (this.isPortrait ? 'p' : 'l')
    return this._spotsCache
  }

  weaponLevel(weaponId) {
    if (!weaponId) return 1
    return clamp(Math.floor(this.weaponLevels?.[weaponId]) || 1, 1, MAX_WEAPON_LEVEL)
  }

  turretBaseScale(t) {
    const lvl = this.weaponLevel(t?.weapon?.id) || t?.level || 1
    const tier = Math.floor(lvl / 5)
    const mTier = clamp(Math.floor(Number(t?.mergeTier) || 0), 0, MAX_MERGE_TIER)
    const mt = mergeTierInfo(mTier)
    // Merged tier canvases are 168x168 vs 144x144 base; normalize so scaleMul reflects true on-screen size jump
    const texNorm = mTier > 0 ? (144 / 168) : 1
    const base = this.baseMap?.mesaMode
      ? (0.56 + 0.005 * (lvl - 1) + 0.010 * tier)
      : (1 + (lvl - 1) * 0.014 + 0.022 * tier)
    return base * mt.scaleMul * texNorm
  }

  applyTurretMilestoneTint(t) {
    if (!t?.sprite) return
    const mTier = clamp(Math.floor(Number(t.mergeTier) || 0), 0, MAX_MERGE_TIER)
    const texKey = ensureTurretTierTexture(this.scene, t.weapon, mTier)
    if (this.scene?.textures.exists(texKey) && t.sprite.texture?.key !== texKey) {
      t.sprite.setTexture(texKey)
    }
    const lv = this.weaponLevel(t.weapon?.id)
    const tier = Math.floor(lv / 5)
    // Flat subtle warm/arcane milestone tints (never neon); equipped turret cosmetic takes priority
    const skin = this.save?.equippedTurretSkin
      ? SHOP_COSMETICS.find(c => c.id === this.save.equippedTurretSkin && c.slot === 'turret')
      : null
    const tints = [null, 0xfff3d4, 0xffe2b4, 0xdcf4ff, 0xefd8ff, 0xfff0a8]
    const col = skin?.tint || tints[Math.min(tints.length - 1, tier)]
    if (col) t.sprite.setTint(col)
    else t.sprite.clearTint()
  }

  hasMissileKillReload() {
    return Boolean((this.fx?.missileKillReload || 0) > 0 || this.hasRelic?.('missile_reload'))
  }

  closeBuildOverlays(keep = null) {
    if (keep !== 'turret' && this.selectedTurret) {
      this.selectedTurret = null
      this.ui?.hideTurretPanel?.()
    }
    if (keep !== 'upgrades' && this.ui?._screen === 'upgrades') {
      this.ui.hideScreens()
    }
    if (keep !== 'weapon' && this.selectedWeapon) {
      this.selectedWeapon = null
      this.ui?.updateHotbar?.(Math.floor(this.coins), null, this.weaponCounts(), this.weaponCapsMap())
    }
    if (keep !== 'pending' && this.pendingPlace) {
      this.pendingPlace = null
      this.aimDragging = null
      this.ui?.setPendingAim?.(false)
    }
    if (keep !== 'move' && this.movingTurret) {
      if (this.movingTurret.sprite?.active) this.movingTurret.sprite.setAlpha(1)
      this.movingTurret = null
      this.moveOrigin = null
      this.movePending = null
      this.ui?.setPendingAim?.(false)
    }
    if (keep !== 'mergeSelect' && this.mergeSelectSource) {
      this.mergeSelectSource = null
    }
    if (keep !== 'mergeDrag' && this.mergeDrag) {
      if (this.mergeDrag.source?.sprite?.active) this.mergeDrag.source.sprite.setAlpha(1)
      this.mergeDrag = null
    }
    if (keep !== 'weapon' && keep !== 'pending' && keep !== 'mergeDrag' && this.ghost) {
      this.ghost.setVisible(false)
    }
    if (keep !== 'turret' && keep !== 'weapon' && keep !== 'pending' && keep !== 'mergeSelect' && keep !== 'mergeDrag') {
      this.ghostGfx?.clear()
    }
    this.syncPlacingUI?.()
  }

  hudInsetsCss() {
    if (this.state !== 'build' && this.state !== 'battle' && this.state !== 'report') {
      return { top: 0, bottom: 0 }
    }
    const cam = this.scene?.cameras?.main
    const ch = cam?.height || window.innerHeight || 540
    const topEl = document.querySelector('.gd-hud-top')
    const dockEl = document.querySelector('.gd-dock')
    const topRect = topEl && !topEl.closest('[hidden]') ? topEl.getBoundingClientRect() : null
    const dockRect = dockEl && !dockEl.closest('[hidden]') ? dockEl.getBoundingClientRect() : null
    const dprF = cam && typeof window !== 'undefined' && window.innerWidth
      ? cam.width / window.innerWidth : 1
    const top = (topRect && topRect.height > 0 ? Math.max(0, topRect.bottom) : 52) * dprF
    const bottom = (dockRect && dockRect.height > 0
      ? Math.max(0, (window.innerHeight || ch) - dockRect.top)
      : (this.isPortrait ? 116 : 102)) * dprF
    return { top: top + 8 * dprF, bottom: bottom + 14 * dprF }
  }

  hudInsetsWorld() {
    const cam = this.scene?.cameras?.main
    const zoom = Math.max(0.1, cam?.zoom || 0.5)
    const css = this.hudInsetsCss()
    return { top: css.top / zoom, bottom: css.bottom / zoom }
  }

  defaultCenter() {
    if (this.baseMap?.mesaMode) return { x: this.worldW / 2, y: this.worldH / 2 + 64 }
    const { top, bottom } = this.hudInsetsWorld()
    return {
      x: this.worldW / 2,
      y: (this.worldH + bottom - top) / 2,
    }
  }

  minZoom() {
    if (!this.scene) return 0.4
    const cam = this.scene.cameras.main
    const css = this.hudInsetsCss()
    const availH = Math.max(120, cam.height - css.top - css.bottom)
    if (this.state === 'build' || this.state === 'battle') {
      return Math.min(cam.width / this.worldW, availH / this.worldH)
    }
    return Math.min(cam.width / this.worldW, cam.height / this.worldH)
  }

  idealStartZoom() {
    if (!this.scene) return 0.5
    const cam = this.scene.cameras.main
    if (this.isPortrait || this.baseMap?.mesaMode) {
      // Fill the whole screen edge-to-edge like the reference: zoom to cover
      // (crops a sliver of mesa at the sides) instead of letterboxing the
      // map between navy bands. HUD floats over the terrain.
      const cover = Math.max(cam.width / this.worldW, cam.height / this.worldH)
      return Math.min(cover, (cam.width / this.worldW) * 1.24)
    }
    // Landscape phones/tablets: fill 100% width with ZERO sidebars; clampCamera pans cleanly past dock.
    return cam.width / this.worldW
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
      const mode = t.weapon.aimMode || 'fixed'
      if (mode === 'aura') {
        t.baseAngle = 0
        t.angle = 0
      } else if (mode === 'spin') {
        t.baseAngle = 0
      } else {
        t.baseAngle = mapAng(t.baseAngle)
        t.angle = mapAng(t.angle)
      }
      t.sprite.setPosition(nx, ny).setRotation(0)
    }
    for (const e of this.enemies) {
      const [nx, ny] = mapPt(e.x, e.y)
      e.x = nx; e.y = ny
      const edge = this.graphById?.get(e.edgeId) || this.graphEdges?.[0]
      e.route = edge?.pts || this.map.routes[0]
      if (edge?.spline?.length > 1) {
        e.spline = edge.spline
        e.s = clamp(e.s || 0, 0, edge.length || 0)
        this.placeOnArc(e)
      } else {
        e.spline = null
      }
      e.sprite.setPosition(e.x, e.y)
    }
    for (const ally of this.allies || []) {
      const [nx, ny] = mapPt(ally.x, ally.y)
      ally.x = nx; ally.y = ny
      const edge = this.graphById?.get(ally.edgeId) || this.graphEdges?.[0]
      ally.route = edge?.pts || this.map.routes[0]
      if (edge?.spline?.length > 1) {
        ally.spline = edge.spline
        let bestIdx = 0, bestD = Infinity
        for (let i = 0; i < ally.spline.length; i++) {
          const d = dist2(nx, ny, ally.spline[i].x, ally.spline[i].y)
          if (d < bestD) { bestD = d; bestIdx = i }
        }
        ally.wp = clamp(bestIdx - 1, 0, ally.spline.length - 1)
      } else {
        ally.spline = null
      }
      ally.sprite?.setPosition?.(nx, ny)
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
      if (pit.isImage && pit.sprite?.active) pit.sprite.setPosition(nx, ny)
      this.updatePitVisual(pit)
    }
    for (const pool of this.hazardPools || []) {
      const [nx, ny] = mapPt(pool.x, pool.y)
      pool.x = nx; pool.y = ny
      if (pool.sprite?.active) pool.sprite.setPosition(nx, ny)
    }
    // Clear ephemeral decals so circles don't linger off-path after an orientation flip
    for (const d of this.decals) d.sprite.destroy()
    this.decals = []
  }

  trapConfigForMechanic(m = this.map?.mechanic) {
    if (!m) return null
    if (m.type === 'burrow' || m.type === 'whirlpool' || m.type === 'briar') {
      const kind = m.type === 'whirlpool' ? 'whirlpool' : m.type === 'briar' ? 'briar' : 'pit'
      const id = m.trapId || (kind === 'whirlpool' ? 'whirlpool-trap' : kind === 'briar' ? 'briar-trap' : 'burrow-pit')
      return {
        id,
        name: m.name || (kind === 'whirlpool' ? 'Abyssal Whirlpool' : kind === 'briar' ? 'Briar Snare' : 'Spiked Pit Trap'),
        kind,
        texPrefix: kind === 'whirlpool' ? 'trap_whirlpool' : kind === 'briar' ? 'trap_briar' : 'trap_pit',
        isTrap: true,
        aimMode: 'trap',
        cost: m.cost || 35,
        capacity: m.capacity || 22,
        radius: m.radius || 52,
        desc: m.desc || 'Place on the road to swallow enemies until full.',
      }
    }
    return null
  }

  isTrapId(id) {
    if (!id) return false
    return id === 'burrow-pit' || id === 'whirlpool-trap' || id === 'briar-trap' || id === this.trapConfigForMechanic()?.id
  }

  keepRepairCost() {
    return Math.max(10, Math.round(35 * (1 - Math.min(0.5, this.fx.upgradeDiscountPct || 0))))
  }

  keepFortifyCost(lvl = this.keepUpgrades || 0) {
    return Math.max(15, Math.round(60 * Math.pow(1.45, lvl) * (1 - Math.min(0.5, this.fx.upgradeDiscountPct || 0))))
  }

  applyTurretStun(e, dur, immGap = 2.2) {
    if (!e || e.dead || dur <= 0) return false
    if (this.time < (e.stunImmUntil || 0)) return false
    const effDur = e.def.behavior === 'boss' ? dur * 0.45 : dur
    e.stunUntil = Math.max(e.stunUntil, this.time + effDur)
    e.stunImmUntil = this.time + effDur + immGap
    return true
  }

  applySlow(e, slowFrac, dur) {
    if (!e || e.dead || slowFrac <= 0) return
    const res = clamp(e.def.slowResist || 0, 0, 0.95)
    const eff = slowFrac * (1 - res)
    if (eff <= 0.01) return
    const mul = 1 - eff
    e.slowMul = Math.min(e.slowMul, mul)
    e.slowUntil = Math.max(e.slowUntil, this.time + (dur || 1))
  }

  pushEnemyBack(e, force) {
    if (!e || e.dead || !force) return
    const weight = e.def.behavior === 'boss' ? 0.14 : e.def.behavior === 'brute' ? 0.38 : e.def.behavior === 'armored' ? 0.65 : 1
    // Knockback is a decaying arc offset, never a position teleport: the
    // river stalls/surges smoothly and cannot be shoved onto cliffs.
    e.kbTargetS = clamp((e.kbTargetS || 0) - force * weight * 0.32, -90, 40)
  }

  weaponCap(w) {
    if (!w || w.isTrap || this.isTrapId(w.id)) return Infinity
    return (w.maxPlaced || 3) + (this.runTypeCapBonus?.[w.id] || 0) + (this.fx?.turretCap || 0)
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
      if (w.isTrap || this.isTrapId(w.id)) continue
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
  applyCanvasCss() {
    const canvas = this.phaser?.canvas
    if (canvas) { canvas.style.width = '100vw'; canvas.style.height = '100vh'; canvas.style.margin = '0'; canvas.style.position = 'absolute'; canvas.style.left = '0'; canvas.style.top = '0' }
  }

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
    if (scene.textures.exists('ally_skeleton') && !scene.anims.exists('ally_skeleton_walk')) {
      scene.anims.create({
        key: 'ally_skeleton_walk',
        frames: scene.anims.generateFrameNumbers('ally_skeleton', { start: 0, end: 3 }),
        frameRate: 9, repeat: -1,
      })
    }
    for (const fx of FX_SHEETS) {
      if (scene.textures.exists(fx.key) && !scene.anims.exists(fx.key)) {
        const frames = scene.anims.generateFrameNames(fx.key)
        if (frames.length) scene.anims.create({ key: fx.key, frames, frameRate: fx.fps || 18, repeat: fx.loop ? -1 : 0 })
      }
    }
    this.applyCanvasCss()
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', () => {
        const dpr = Math.min(3, window.devicePixelRatio || 1)
        scene.scale.resize(Math.round(window.innerWidth * dpr), Math.round(window.innerHeight * dpr))
        this.applyCanvasCss()
      })
    }
    const initKey = this.ensureMapTexture(MAPS[0], this.detectPortrait())
    this.mapImage = scene.add.image(0, 0, initKey).setOrigin(0).setDepth(0).setDisplaySize(this.worldW, this.worldH)
    this.envShimmerGfx = scene.add.graphics().setDepth(1.25)
    this.envGlowLayer = scene.add.container(0, 0).setDepth(1.35)
    this.keepSprite = scene.add.image(0, 0, makeKeepTexture(scene, MAPS[0], 0, 0)).setDepth(3.2).setOrigin(0.5, 0.66)
    this.keepFlag = scene.add.graphics().setDepth(3.3)
    this.keepSprite2 = scene.add.image(0, 0, makeKeepTexture(scene, MAPS[0], 0, 0)).setDepth(3.2).setOrigin(0.5, 0.66).setVisible(false)
    this.keepFlag2 = scene.add.graphics().setDepth(3.3)
    this.envAnimGfx = scene.add.graphics().setDepth(3.35)
    this.decalLayer = scene.add.container(0, 0).setDepth(1.5)
    this.corpseLayer = scene.add.container(0, 0).setDepth(2)
    this.coverageGfx = scene.add.graphics().setDepth(2.6)
    this.enemyLayer = scene.add.container(0, 0).setDepth(4)
    this.hpGfx = scene.add.graphics().setDepth(5)
    this.turretLayer = scene.add.container(0, 0).setDepth(6)
    this.turretMetaGfx = scene.add.graphics().setDepth(7)
    this.projLayer = scene.add.container(0, 0).setDepth(8)
    this.envAmbientLayer = scene.add.container(0, 0).setDepth(9.2)
    this.arcGfx = scene.add.graphics().setDepth(9.5)
    this.heroGfx = scene.add.graphics().setDepth(10.6)
    this.fxLayer = scene.add.container(0, 0).setDepth(10)
    this.hero = null
    this.heroInput = { vx: 0, vy: 0 }
    this.heroKeys = { up: false, down: false, left: false, right: false }
    this.heroAttackHeld = false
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
        this.drawTurretMeta()
        this.drawMinimap()
        if (this.state === 'build') this.persistActiveRun()
        return
      }
      const minZ = this.minZoom()
      if (mainCam.zoom < minZ) mainCam.setZoom(minZ)
      this.clampCamera()
      this.drawMinimap()
    })

    this.setupInput()
    this.showTitle()
    if (this.save.migrationNotice) {
      const n = this.save.migrationNotice
      this.ui.toast(`Migrated ${n.starsConverted} legacy stars → +${n.skullsGranted} Fangs (${n.rate}/star)`)
      this.save.migrationNotice = null
      storeSave(this.save)
    }
  }

  showTitle() {
    if (this.escape?.active) this.escape.cleanup()
    this.ui.hideEscapeHUD?.()
    this.state = 'menu'
    this.paused = false
    this._autoPausedByModal = false
    this.ui.setMinimapOpen?.(false)
    this.destroyHero()
    this.ui.hideScreens()
    this.startTitleDemo()
    this.ui.showTitle(this.save, {
      hasAffordableMeta: this.canAffordAnyMeta(),
      unclaimedAchievements: this.unclaimedAchievementsCount(),
      activeRun: loadActiveRun(),
    })
    this.sound.startMusic('menu')
  }

  startTitleDemo() {
    this.clearBattlefield()
    this.demoMode = true
    this.demoSpawnTimer = 0
    this.time = 0
    this.fx = { ...ZERO_FX }
    this.ensureMapTexture(MAPS[0], this.detectPortrait())
    this.rebuildSplines()
    this.refreshKeepVisual?.()
    if (!this.scene) return
    const cam = this.scene.cameras.main
    const dc = this.defaultCenter()
    cam.setZoom(this.idealStartZoom())
    cam.centerOn(dc.x, dc.y)
    this.clampCamera()
    this.spawnExitGlow()

    // Place 5 demo turrets on central bastion pads facing the nearest canyon road
    const islands = this.placementSpots()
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
      const mode = w.aimMode || 'fixed'
      const baseAngle = (mode === 'aura' || mode === 'spin') ? 0 : Math.atan2(near.y - py, near.x - px)
      const sprite = this.scene.add.image(px, py, `turret_${w.id}`).setDepth(6).setRotation(baseAngle)
      this.turretLayer.add(sprite)
      const turret = {
        weapon: w, level: 2, x: px, y: py, sprite, baseAngle, angle: baseAngle,
        phase: i * 1.15, cooldown: Math.random() * 0.25,
        invested: w.cost, stats: null, recoil: 0, spec: null,
      }
      turret.stats = this.computeStats(turret)
      sprite.setScale(this.turretBaseScale(turret))
      this.applyTurretMilestoneTint(turret)
      this.turrets.push(turret)
    })

    // Title demo: goblins pour in from the spawn gates only (no mid-map seeding).
    const grunt = ENEMIES.find(e => e.id === 'skeleton') || ENEMIES[0]
    const runner = ENEMIES.find(e => e.id === 'runner') || grunt
    const armored = ENEMIES.find(e => e.id === 'armored') || grunt
    for (let i = 0; i < 260; i++) {
      const def = i % 7 === 0 ? armored : (i % 4 === 0 ? runner : grunt)
      this.spawnEnemy(def, 1.45, 1.05)
    }
  }

  acquireEnemySprite(texKey, x, y) {
    const bucket = this.enemySpritePools.get(texKey)
    let s = null
    while (bucket?.length) {
      const cand = bucket.pop()
      this.enemyPoolTotal = Math.max(0, this.enemyPoolTotal - 1)
      if (cand?.scene) { s = cand; break }
    }
    if (s) {
      this.poolCounters.enemyReused++
      s.setActive(true)
        .setVisible(true)
        .setAlpha(1)
        .setFlipX(false)
        .setRotation(0)
        .setScale(1)
        .clearTint()
        .setTintMode(Phaser.TintModes.MULTIPLY)
        .setPosition(x, y)
    } else {
      this.poolCounters.enemyCreated++
      s = this.scene.add.sprite(x, y, texKey, 0)
      s._poolKey = texKey
      s.setTintMode(Phaser.TintModes.MULTIPLY)
      this.enemyLayer.add(s)
    }
    return s
  }

  releaseEnemySprite(sprite) {
    if (!sprite) return
    sprite.anims?.stop?.()
    const key = sprite._poolKey || sprite.texture?.key
    if (key && this.enemyPoolTotal < ENEMY_POOL_CAP && sprite.scene) {
      sprite.setActive(false).setVisible(false)
      let bucket = this.enemySpritePools.get(key)
      if (!bucket) {
        bucket = []
        this.enemySpritePools.set(key, bucket)
      }
      bucket.push(sprite)
      this.enemyPoolTotal++
    } else {
      sprite.destroy?.()
    }
  }

  acquireProjSprite(texKey, x, y, angle) {
    let s = this.projSpritePool.pop()
    if (s && s.scene) {
      this.poolCounters.projReused++
      s.setActive(true)
        .setVisible(true)
        .setAlpha(1)
        .setOrigin(0.5)
        .setScale(1, 1)
        .clearTint()
        .setTexture(texKey)
        .setPosition(x, y)
        .setRotation(angle)
        .setDepth(8)
    } else {
      s = this.scene.add.image(x, y, texKey).setDepth(8).setRotation(angle)
      this.projLayer.add(s)
    }
    return s
  }

  releaseProjSprite(sprite) {
    if (!sprite) return
    if (this.projSpritePool.length < PROJ_POOL_CAP && sprite.scene) {
      sprite.setActive(false).setVisible(false)
      this.projSpritePool.push(sprite)
    } else {
      sprite.destroy?.()
    }
  }

  acquireCorpseSprite(x, y, rot, scale) {
    let s = this.corpsePool.pop()
    if (s && s.scene) {
      this.poolCounters.corpseReused++
      s.setActive(true)
        .setVisible(true)
        .setAlpha(0.92)
        .setOrigin(0.5)
        .clearTint()
        .setTexture('corpse')
        .setPosition(x, y)
        .setRotation(rot)
        .setScale(scale)
        .setDepth(2)
    } else {
      s = this.scene.add.image(x, y, 'corpse').setDepth(2).setRotation(rot).setScale(scale).setAlpha(0.92)
      this.corpseLayer.add(s)
    }
    return s
  }

  releaseCorpseSprite(sprite) {
    if (!sprite) return
    if (this.corpsePool.length < CORPSE_POOL_CAP && sprite.scene) {
      sprite.setActive(false).setVisible(false)
      this.corpsePool.push(sprite)
    } else {
      sprite.destroy?.()
    }
  }

  acquireFxImage(texKey, x, y, depth = 10) {
    let s = this.fxImagePool.pop()
    if (s && s.scene) {
      s.setActive(true)
        .setVisible(true)
        .setAlpha(1)
        .setOrigin(0.5, 0.5)
        .setRotation(0)
        .setScale(1, 1)
        .clearTint()
        .setTexture(texKey)
        .setPosition(x, y)
        .setDepth(depth)
    } else {
      s = this.scene.add.image(x, y, texKey).setDepth(depth)
      this.fxLayer.add(s)
    }
    return s
  }

  releaseFxImage(sprite) {
    if (!sprite) return
    if (this.fxImagePool.length < FX_POOL_CAP && sprite.scene) {
      sprite.setActive(false).setVisible(false)
      this.fxImagePool.push(sprite)
    } else {
      sprite.destroy?.()
    }
  }

  clearBattlefield() {
    this.destroyHero()
    for (const e of this.enemies) { e.sprite.destroy(); if (e.nameLabel) e.nameLabel.destroy() }
    for (const ally of this.allies || []) ally.sprite?.destroy?.()
    for (const t of this.turrets) t.sprite.destroy()
    for (const p of this.projectiles) p.sprite.destroy()
    for (const c of this.corpses) c.sprite.destroy()
    for (const f of this.effects) f.sprite.destroy()
    for (const d of this.decals) d.sprite.destroy()
    for (const pop of this.popups) pop.text.destroy()
    for (const p of this.pits || []) { p.sprite?.destroy(); p.barGfx?.destroy() }
    for (const pool of this.hazardPools || []) pool.sprite?.destroy()
    for (const g of this.exitGlows || []) g.sprite.destroy()
    for (const g of this.envGlows || []) g.sprite?.destroy?.()
    this.envGlows = []
    this.envGlowLayer?.removeAll(true)
    this.envShimmerGfx?.clear()
    this.envAnimGfx?.clear()
    for (const p of this.envAmbientPool || []) {
      if (p.sprite?.scene) p.sprite.setVisible(false)
    }
    this.envAnchors = null
    this.envConfig = null
    this.scene?.time?.removeAllEvents?.()
    this.scene?.tweens?.killAll?.()
    this.fxLayer?.removeAll(true)
    this.decalLayer?.removeAll(true)
    this.corpseLayer?.removeAll(true)
    this.enemyLayer?.removeAll(true)
    this.turretLayer?.removeAll(true)
    this.projLayer?.removeAll(true)
    this.enemySpritePools.clear()
    this.enemyPoolTotal = 0
    this.projSpritePool = []
    this.corpsePool = []
    this.fxImagePool = []
    this.exitGlows = []
    this.exitGlow = null
    this.pits = []
    this.hazardPools = []
    this.blizzardUntil = 0
    this.enemies = []; this.allies = []; this.turrets = []; this.projectiles = []
    this.corpses = []; this.effects = []; this.decals = []
    this.popups = []; this.arcLines = []
    this.hitStop = 0
    this.hitCounter = 0
    this.vampiricKills = 0
    this.demoMode = false
    this.streak = 0
    this.streakTimer = 0
    this.raidPhase = null
    this.recentLeakCount = 0
    this.recentLeakTimer = 0
    this.slowMoTimer = 0
    this.slowMoCd = 0
    this.heartbeatTimer = 0
    this.nearBreachActive = false
    this.lowHpWarned = false
    this.awaitingDraft = false
    this.currentDraft = null
    this.ui?.hideRewardDraft?.()
    this.selectedWeapon = null; this.selectedTurret = null; this.pendingPlace = null; this.aimDragging = null; this.armedAbility = null
    this.mergeDrag = null; this.mergeSelectSource = null; this.movingTurret = null
    this.moveOrigin = null; this.movePending = null; this.waveStartSnapshot = null
    this.ui?.setPendingAim?.(false)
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
  hasRelic(id) {
    return (this.runRelics || []).some(r => r.id === id)
  }

  weaponUnlocked(w) {
    if (!w) return false
    if (this.state === 'build' || this.state === 'battle') {
      return this.runWeapons.includes(w.id)
    }
    return weaponMetaUnlocked(w, this.save, this.baseMap).unlocked
  }

  weaponGateFor(w) {
    return weaponGateStatus(w, {
      clearedRaids: this.wave || 0,
      save: this.save,
      map: this.baseMap,
      ownedWeapons: this.runWeapons,
    })
  }

  recomputeFx() {
    const base = metaEffects(this.save, META_UPGRADES)
    const fx = { ...ZERO_FX, ...base }
    for (const relic of this.runRelics || []) {
      if (!relic?.fx) continue
      for (const [k, v] of Object.entries(relic.fx)) {
        if (k in fx) fx[k] += v
      }
    }
    for (const curse of this.runCurses || []) {
      if (!curse?.fx) continue
      for (const [k, v] of Object.entries(curse.fx)) {
        if (k in fx) fx[k] += v
      }
    }
    if (this.runBoonFx && typeof this.runBoonFx === 'object') {
      for (const [k, v] of Object.entries(this.runBoonFx)) {
        if (k in fx) fx[k] += v
      }
    }
    if (this.runKeepsake) {
      const ks = KEEPSAKES.find(k => k.id === this.runKeepsake)
      if (ks?.payload?.missileDmgPct) fx.missileDmgPct += ks.payload.missileDmgPct
      if (ks?.payload?.luckPct) fx.luckPct += ks.payload.luckPct
    }
    for (const duoId of this.runDuos || []) {
      const d = DUO_BOONS.find(x => x.id === duoId)
      if (!d?.fx) continue
      for (const [k, v] of Object.entries(d.fx)) {
        if (k in fx) fx[k] += v
      }
    }
    // Relic combo synergies
    const owned = new Set((this.runRelics || []).map(r => r.id))
    const activeSyn = []
    for (const syn of RELIC_SYNERGIES) {
      if (!syn.pair.every(id => owned.has(id))) continue
      activeSyn.push(syn.name)
      for (const [k, v] of Object.entries(syn.fx)) if (k in fx) fx[k] += v
    }
    for (const name of activeSyn) {
      if (!this._synergiesSeen?.has(name)) {
        this._synergiesSeen = this._synergiesSeen || new Set()
        this._synergiesSeen.add(name)
        if (this.state === 'build' || this.state === 'battle') this.ui?.toast?.(`★ SYNERGY: ${name}!`)
      }
    }
    this.activeSynergies = activeSyn
    this.fx = fx
    for (const t of this.turrets || []) {
      t.level = this.weaponLevel(t.weapon.id)
      t.stats = this.computeStats(t)
      this.applyTurretMilestoneTint(t)
    }
  }

  supplyAmount() {
    return ECONOMY.supplyBase + Math.max(0, this.wave) * ECONOMY.supplyPerWave
  }

  nextWaveThreatText() {
    const t = threatPreview(this.baseMap || this.map, this.wave + 1)
    const fmtK = (n) => n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K' : String(n)
    const parts = [`R${t.raid}: ${fmtK(t.total)}`]
    if (this.nextRaidMod?.label) parts.push(this.nextRaidMod.label)
    else if (t.modifier?.short) parts.push(t.modifier.short)
    else if (t.event === 'boss') parts.push('BOSS')
    else if (t.event === 'elite-surge') parts.push('ELITES')
    else if (t.event === 'golden-rush') parts.push('GOLD')
    else if (t.eliteChance > 0) parts.push(`${Math.round(t.eliteChance * 100)}% Elites`)
    if (t.dualKeep) parts.push('2 KEEPS')
    const nextUnlock = nextWaveUnlockHint(this.wave, this.save, this.baseMap)
    if (nextUnlock?.wave) parts.push(`R${nextUnlock.wave} unlock`)
    return parts.join(' · ')
  }

  objectiveHudStatus() {
    const obj = this.state === 'battle'
      ? this.activeObjective
      : pickRaidObjective(this.baseMap || this.map, this.wave + 1)
    if (!obj) return { text: '', done: false }
    if (this.state !== 'battle') {
      return { text: `OBJ: ${obj.label}`, done: false }
    }
    if (obj.completed) {
      return { text: `✓ ${obj.label}`, done: true }
    }
    if (obj.kind === 'no_leak') {
      return { text: (this.waveLeaks || 0) === 0 ? 'OBJ: 0 Leaks' : 'OBJ: Leaked', done: false }
    }
    if (obj.kind === 'survive_hp') {
      const pct = Math.round((this.minKeepHpFrac() || 0) * 100)
      return { text: `OBJ: HP ${pct}%/${obj.target}%`, done: false }
    }
    return { text: `OBJ: ${Math.min(obj.progress || 0, obj.target)}/${obj.target} ${obj.label.replace(/^\d+×?\s*/, '')}`, done: false }
  }

  minKeepHp() {
    return this.isDualKeep() ? Math.min(this.health, this.health2 ?? this.health) : this.health
  }

  minKeepHpFrac() {
    const f1 = this.maxHealth > 0 ? this.health / this.maxHealth : 0
    if (!this.isDualKeep()) return clamp(f1, 0, 1)
    const f2 = (this.maxHealth2 || this.maxHealth) > 0 ? (this.health2 ?? this.health) / (this.maxHealth2 || this.maxHealth) : 0
    return clamp(Math.min(f1, f2), 0, 1)
  }

  completeRaidObjective(obj) {
    if (!obj || obj.completed) return
    obj.completed = true
    const coins = Math.round(obj.coins || 0)
    const fangs = Math.round(obj.fangs || 0)
    const gems = Math.round(obj.gems || 0)
    if (coins > 0) { this.coins += coins; this.coinsEarned += coins }
    if (fangs > 0) { this.metaEarned += fangs; this.save.meta = (this.save.meta || 0) + fangs }
    if (gems > 0) { this.save.gems = (this.save.gems || 0) + gems }
    storeSave(this.save)
    const bits = []
    if (coins) bits.push(`+${coins}c`)
    if (fangs) bits.push(`+${fangs} Fangs`)
    if (gems) bits.push(`+${gems} Gem`)
    this.sound.play('upgrade')
    this.ui.toast(`★ Objective: ${obj.label} (${bits.join(' · ')})`)
  }

  activeAbilityDefs() {
    return ABILITIES
      .filter(a => this.runAbilities.includes(a.id))
      .map(a => {
        const mod = this.abilityMods?.[a.id] || {}
        const cdPct = (this.fx.abilityCdPct || 0) + (mod.cdPct || 0)
        const dmgPct = (this.fx.abilityDmgPct || 0) + (mod.dmgPct || 0)
        return {
          ...a,
          cooldown: Math.max(4, a.cooldown * Math.max(0.25, 1 - cdPct)),
          damage: a.damage * (1 + dmgPct),
        }
      })
  }

  refreshHotbar() {
    const biome = this.baseMap?.biome
    const decorate = (w) => {
      const gate = this.weaponGateFor(w)
      const lv = this.weaponLevel(w.id)
      return {
        ...w,
        biomeBonus: !!(w.biome && w.biome === biome),
        level: lv,
        masteryTier: Math.floor(lv / 5),
        gate,
      }
    }
    const ownedSet = new Set(this.runWeapons)
    const active = this.runWeapons
      .map(id => WEAPONS.find(w => w.id === id))
      .filter(Boolean)
      .map(decorate)
    // Show upcoming wave-gated & meta-locked weapons greyed in the hotbar so gates are plain
    const locked = WEAPONS
      .filter(w => !ownedSet.has(w.id))
      .map(decorate)
      .sort((a, b) => {
        const wa = a.gate.waveRequired
        const wb = b.gate.waveRequired
        if (wa !== wb) return wa - wb
        if (a.gate.metaUnlocked !== b.gate.metaUnlocked) return a.gate.metaUnlocked ? -1 : 1
        return (a.cost || 0) - (b.cost || 0)
      })
    const unlockedIds = active.map(w => w.id)
    let hotbarWeapons = active
    // Run mode / mesaMode keeps hotbar strictly to drafted/wave-unlocked weapons
    if (!this.baseMap?.mesaMode && this.mode !== 'run') {
      const trapDef = this.trapConfigForMechanic()
      if (trapDef) {
        hotbarWeapons = [trapDef, ...active]
        unlockedIds.push(trapDef.id)
      }
    }
    this.hotbarWeapons = hotbarWeapons
    this.visibleHotbarWeapons = [...hotbarWeapons, ...locked]
    this.ui.showHotbar(this.visibleHotbarWeapons, this.selectedWeapon, Math.floor(this.coins), unlockedIds, this.weaponCounts(), this.weaponCapsMap(), biome)
  }

  refreshAbilities() {
    this.ui.showAbilities(
      this.activeAbilityDefs(),
      this.abilityFractions(),
      this.armedAbility,
      this.abilityCharge || 0,
      { missileFixedCd: !this.hasMissileKillReload() }
    )
  }

  grantRelic(relic) {
    if (!relic) return
    this.runRelics.push(relic)
    this.recomputeFx()
    if (relic.fx?.health) {
      this.maxHealth += relic.fx.health
      this.health = Math.min(this.maxHealth, this.health + relic.fx.health)
    }
    if (relic.fx?.instantCoins) {
      this.coins += relic.fx.instantCoins
      this.coinsEarned += relic.fx.instantCoins
    }
    if (relic.fx?.draftRerolls) {
      this.draftRerollsLeft += relic.fx.draftRerolls
    }
    if (relic.fx?.startSpots) {
      this.maxSpots = Math.min(RUN_CONFIG.maxSpotsCap, this.maxSpots + relic.fx.startSpots)
    }
    this.ui.toast(`Relic: ${relic.name}!`)
  }

  closeRewardDraft() {
    this.awaitingDraft = false
    this.awaitingDoors = false
    this.awaitingStartBoon = false
    this.paused = false
    this.currentDraft = null
    this.pendingRewardType = null
    this.rewardPicksRemaining = 0
    this.rewardPicksTotal = 0
    this.lastPickedRewardType = null
    this.ui.hideRewardDraft?.()
    this.refreshHotbar()
    this.refreshAbilities()
    this.pushHUD()
    this.drawCoverageOverlay()
    this.drawTurretMeta()
    if (this.pendingUnlockToast) {
      const msg = this.pendingUnlockToast
      this.pendingUnlockToast = null
      this.ui.toast(msg)
    }
    if (this.wave > 0 && this.wave % BETWEEN_WAVE_EVENT_INTERVAL === 0 && this._eventShownForWave !== this.wave) {
      this._eventShownForWave = this.wave
      this.openBetweenWaveEvent()
    } else {
      this.updateGuidedHint()
    }
  }

  findBestAutoSpot() {
    const spots = this.placementSpots() || []
    const routePts = (this.splineRoutes || []).flatMap(sp => sp.filter((_, i) => i % 4 === 0))
    const scoreSpot = (x, y) => {
      let cover = 0
      const r2 = 300 * 300
      for (let i = 0; i < routePts.length; i++) {
        const pt = routePts[i]
        const dx = pt.x - x, dy = pt.y - y
        if (dx * dx + dy * dy < r2) cover++
      }
      const midBias = (y > this.worldH * 0.25 && y < this.worldH * 0.78) ? 1.15 : 1.0
      return cover * midBias
    }
    const candidates = []
    for (const [sx, sy] of spots) {
      if (this.placementValidAt(sx, sy)) {
        candidates.push({ x: sx, y: sy, score: scoreSpot(sx, sy) })
      }
    }
    if (!candidates.length) {
      const stepX = 48, stepY = 48
      for (let y = 120; y < this.worldH - 120; y += stepY) {
        for (let x = 60; x < this.worldW - 60; x += stepX) {
          if (this.placementValidAt(x, y)) {
            candidates.push({ x, y, score: scoreSpot(x, y) })
          }
        }
      }
    }
    candidates.sort((a, b) => b.score - a.score)
    return candidates[0] || null
  }

  autoPlaceWeapon(weaponId, opts = {}) {
    const w = WEAPONS.find(x => x.id === weaponId)
    if (!w || !this.scene) return null
    if (!this.runWeapons.includes(w.id)) {
      this.runWeapons.push(w.id)
      this.weaponLevels[w.id] = this.weaponLevels[w.id] || 1
    }
    if (this.turrets.length >= this.maxSpots) {
      this.maxSpots = Math.min(RUN_CONFIG.maxSpotsCap, this.turrets.length + 1)
    }
    const spot = this.findBestAutoSpot()
    if (!spot) return null
    const { x, y } = spot
    const near = this.nearestRoutePoint(x, y)
    const mode = w.aimMode || 'fixed'
    const baseAngle = (mode === 'aura' || mode === 'spin') ? 0 : Math.atan2(near.y - y, near.x - x)
    const mTier = clamp(Math.floor(Number(opts.mergeTier) || 0), 0, MAX_MERGE_TIER)
    const texKey = ensureTurretTierTexture(this.scene, w, mTier)
    const sprite = this.scene.add.image(x, y, texKey).setDepth(6).setRotation(baseAngle)
    this.turretLayer.add(sprite)
    const turret = {
      weapon: w,
      level: this.weaponLevel(w.id),
      mergeTier: mTier,
      spec: null,
      x, y, sprite, baseAngle, angle: baseAngle,
      phase: Math.random() * Math.PI * 2,
      cooldown: Math.random() * 0.2,
      uniqueCd: null, uniqueTelegraph: 0,
      paidCost: 0, invested: 0,
      placedWave: this.wave, stats: null, recoil: 0,
    }
    turret.stats = this.computeStats(turret)
    this.applyTurretMilestoneTint(turret)
    this.turrets.push(turret)
    const targetScale = this.turretBaseScale(turret)
    if (opts.silent) {
      sprite.setScale(targetScale)
    } else {
      sprite.setScale(targetScale * 0.35)
      this.scene.tweens.add({ targets: sprite, scaleX: targetScale, scaleY: targetScale, duration: 180, ease: 'Back.Out' })
      this.burst(x, y, 0xd8c9a3, 10, 72)
      this.addRing(x, y, 36, 0xf0e6cc, 0.32, 3.5)
      this.floatText(x, y - 24, `${w.shortName || w.name}`, '#f5eedc')
    }
    return turret
  }

  ensureStarterWeapons(minCount = 3) {
    const need = Math.max(3, Math.floor(minCount) || 3)
    if (this.maxSpots < need) this.maxSpots = Math.min(RUN_CONFIG.maxSpotsCap, need)
    const starterList = this.runWeapons.length ? this.runWeapons : ['ballista']
    let idx = 0
    while (this.turrets.length < need) {
      const wid = starterList[idx % starterList.length] || 'ballista'
      const placed = this.autoPlaceWeapon(wid, { silent: true })
      if (!placed) break
      idx++
    }
    this.drawCoverageOverlay()
    this.drawTurretMeta()
  }

  openStartBoons() {
    this.awaitingStartBoon = true
    this.awaitingKeepsake = false
    this.awaitingDoors = false
    this.awaitingDraft = false
    this.paused = true
    this.selectWeapon(null, true)
    this.selectTurret(null)
    this.sound.play('draftOpen')
    // Offer 3 patrons from the 5-patron roster (always include 1 Arsenal/Keep + 2 Element patrons)
    const pool = [...RUN_START_PATRONS]
    const vael = pool.find(p => p.patronId === 'vael')
    const others = pool.filter(p => p.patronId !== 'vael').sort(() => Math.random() - 0.5)
    const offered = vael ? [vael, ...others.slice(0, 2)] : pool.slice(0, 3)
    this._offeredStartPatrons = offered
    this.ui.showStartBoons?.({
      patrons: offered,
      mapName: this.baseMap?.name || this.map?.name || 'Mesa',
      heatLevel: this.runHeat || 0,
      heatCfg: heatConfig(this.runHeat || 0),
    })
    this.persistActiveRun()
  }

  pickStartBoon(patronId) {
    if (!this.awaitingStartBoon) return
    const patron = RUN_START_PATRONS.find(p => p.id === patronId || p.patronId === patronId) || RUN_START_PATRONS[0]
    const p = patron?.payload || {}
    this.runPatron = patron.patronId || patron.id
    this.runBoonFx = this.runBoonFx || {}
    if (p.fx) {
      for (const [k, v] of Object.entries(p.fx)) {
        this.runBoonFx[k] = (this.runBoonFx[k] || 0) + v
      }
    }
    if (p.elementId) {
      this.runElements = this.runElements || {}
      this.runElements[p.elementId] = (this.runElements[p.elementId] || 0) + 1
    }
    if (p.maxHp) {
      this.maxHealth += p.maxHp
      this.health = Math.min(this.maxHealth, this.health + p.maxHp)
      if (this.isDualKeep()) {
        this.maxHealth2 = (this.maxHealth2 || this.maxHealth) + p.maxHp
        this.health2 = Math.min(this.maxHealth2, (this.health2 ?? 0) + p.maxHp)
      }
    }
    if (p.rerolls) {
      this.draftRerollsLeft = (this.draftRerollsLeft || 0) + p.rerolls
    }
    this.recomputeFx()
    if (p.extraWeaponId) {
      this.maxSpots = Math.min(RUN_CONFIG.maxSpotsCap, Math.max(this.maxSpots + 1, this.turrets.length + 1))
      this.autoPlaceWeapon(p.extraWeaponId)
    }
    this.awaitingStartBoon = false
    this.sound.play('draftPick')
    this.ui.toast(`Patron: ${patron.title} — ${patron.subtitle}`)
    this.saveMapLayout()
    this.drawCoverageOverlay()
    this.drawTurretMeta()
    this.refreshHotbar()
    this.refreshAbilities()
    // Step 2 of run start: Choose 1 of 3 Keepsakes!
    this.openKeepsakeChoice()
  }

  openKeepsakeChoice() {
    this.awaitingKeepsake = true
    this.awaitingStartBoon = false
    this.paused = true
    const offered = [...KEEPSAKES].sort(() => Math.random() - 0.5).slice(0, 3)
    this._offeredKeepsakes = offered
    this.ui.showKeepsakeChoice?.({
      keepsakes: offered,
      patron: patronById(this.runPatron),
      mapName: this.baseMap?.name || this.map?.name || 'Mesa',
      heatLevel: this.runHeat || 0,
      heatCfg: heatConfig(this.runHeat || 0),
    })
    this.persistActiveRun()
  }

  pickKeepsake(keepsakeId) {
    if (!this.awaitingKeepsake) return
    const ks = KEEPSAKES.find(k => k.id === keepsakeId) || KEEPSAKES[0]
    this.runKeepsake = ks.id
    const p = ks.payload || {}
    if (p.rerolls) {
      this.draftRerollsLeft = (this.draftRerollsLeft || 0) + p.rerolls
    }
    if (p.missileCharged) {
      this.abilityCd = this.abilityCd || {}
      this.abilityCd.missile = 0
    }
    this.recomputeFx()
    this.awaitingKeepsake = false
    this.paused = false
    this.ui.hideStartBoons?.()
    this.sound.play('draftPick')
    this.refreshAbilities()
    this.updateGuidedHint()
    this.pushHUD()
    this.persistActiveRun()
  }

  openRewardDoors() {
    this.dismissToast()
    this.awaitingDoors = true
    this.awaitingDraft = false
    this.paused = true
    this.pendingRewardType = null
    this.pendingDoorPatronId = null
    this.currentDraft = null
    this.selectWeapon(null, true)
    this.selectTurret(null)
    this.sound.play(this.lastClearPerfect ? 'legendary' : 'draftOpen')
    this.sound.setHordeIntensity?.(0, false)
    const totalPicks = Math.max(1, Number(this.rewardPicksTotal) || 1)
    const rem = Math.max(1, Number(this.rewardPicksRemaining) || 1)
    const pickIndex = Math.max(1, Math.min(totalPicks, totalPicks - rem + 1))
    const doors = rewardDoorsForRaid(this.wave + (pickIndex - 1))
    this._currentDoors = doors
    this.ui.showRewardDoors?.({
      raid: this.wave,
      doors,
      perfectClear: !!this.lastClearPerfect,
      pickIndex,
      totalPicks,
      lastPickedType: this.lastPickedRewardType || null,
      unlockedNotice: this.pendingUnlockToast || null,
    })
    this.persistActiveRun()
  }

  pickRewardDoor(doorId) {
    if (!this.awaitingDoors) return
    const type = doorId === 'boon' ? 'boon' : 'weapon'
    const door = (this._currentDoors || rewardDoorsForRaid(this.wave)).find(d => d.id === type)
    this.awaitingDoors = false
    this.pendingRewardType = type
    this.pendingDoorPatronId = door?.patronId || (type === 'weapon' ? 'vael' : boonPatronForRaid(this.wave).id)
    this.sound.play('click')
    this.openRewardDraft(false, type)
  }

  openBetweenWaveEvent() {
    const ev = pickBetweenWaveEvent(this.wave, {
      ownedWeapons: this.runWeapons,
      weaponLevels: this.weaponLevels,
      ownedRelics: (this.runRelics || []).map(r => r.id),
      lastEventId: this.lastEventId,
    })
    if (!ev) return
    this.currentEvent = ev
    this.lastEventId = ev.id
    this.awaitingEvent = true
    this.paused = true
    this.sound.play('draftOpen')
    this.ui.showEventChoice?.(ev)
    this.persistActiveRun()
  }

  pickBetweenWaveEventOption(optionId) {
    if (!this.awaitingEvent || !this.currentEvent) return
    const opt = (this.currentEvent.options || []).find(o => o.id === optionId)
    const p = opt?.payload || {}
    const notes = []
    if (p.coins) {
      this.coins += p.coins
      this.coinsEarned += p.coins
      notes.push(`+${Math.round(p.coins)}c`)
    }
    if (p.fangs) {
      this.metaEarned += p.fangs
      this.save.meta += p.fangs
      storeSave(this.save)
      notes.push(`+${p.fangs} Fangs`)
    }
    if (p.maxHp) {
      this.maxHealth += p.maxHp
      this.health = Math.min(this.maxHealth, this.health + p.maxHp)
      notes.push(`+${p.maxHp} Max HP`)
    }
    if (p.heal) {
      this.health = Math.min(this.maxHealth, this.health + p.heal)
      notes.push(`+${p.heal} HP`)
    }
    if (p.hpDelta) {
      this.health = Math.max(1, Math.min(this.maxHealth, this.health + p.hpDelta))
      notes.push(`${p.hpDelta} HP`)
    }
    if (p.weaponId && p.freeLevels) {
      const prevLv = this.weaponLevel(p.weaponId)
      const nextLv = Math.min(MAX_WEAPON_LEVEL, prevLv + p.freeLevels)
      this.weaponLevels[p.weaponId] = nextLv
      this.applyWeaponLevelChange(p.weaponId, prevLv, nextLv)
      const w = WEAPONS.find(x => x.id === p.weaponId)
      notes.push(`${w?.shortName || p.weaponId} Lv ${prevLv}→${nextLv}`)
    }
    if (p.relicId) {
      const rel = RELICS.find(r => r.id === p.relicId)
      if (rel) {
        this.grantRelic(rel)
        notes.push(rel.name)
      }
    }
    if (p.nextRaidMod) {
      const cur = this.nextRaidMod || { eliteAdd: 0, hpMul: 1, speedMul: 1, label: '' }
      const m = p.nextRaidMod
      this.nextRaidMod = {
        eliteAdd: (cur.eliteAdd || 0) + (m.eliteAdd || 0),
        hpMul: (cur.hpMul || 1) * (m.hpMul || 1),
        speedMul: (cur.speedMul || 1) * (m.speedMul || 1),
        label: [cur.label, m.label].filter(Boolean).join(' · '),
      }
      if (m.label) notes.push(`Next raid: ${m.label}`)
    }
    this.awaitingEvent = false
    this.paused = false
    this.currentEvent = null
    this.ui.hideEventChoice?.()
    this.sound.play('upgrade')
    this.refreshHotbar()
    this.pushHUD()
    if (notes.length) this.ui.toast(`Event: ${notes.join(' · ')}`)
    this.persistActiveRun()
  }

  skipBetweenWaveEvent() {
    if (!this.awaitingEvent) return
    this.awaitingEvent = false
    this.paused = false
    this.currentEvent = null
    this.ui.hideEventChoice?.()
    this.sound.play('click')
    this.pushHUD()
    this.persistActiveRun()
  }

  openRewardDraft(isReroll = false, rewardType = null, opts = {}) {
    this.dismissToast()
    const type = rewardType || this.pendingRewardType || 'weapon'
    this.pendingRewardType = type
    const counts = this.weaponCounts()
    const unlockedWeaponIds = WEAPONS.filter(w => weaponMetaUnlocked(w, this.save, this.baseMap).unlocked).map(w => w.id)
    const heatCfg = heatConfig(this.runHeat || 0)
    const luckPct = (this.fx?.luckPct || 0) + (heatCfg.luckPct || 0) / 100
    const ks = KEEPSAKES.find(k => k.id === this.runKeepsake)
    const minRarity = (!this.firstDraftDone && ks?.payload?.firstEpic) ? 'epic' : null
    const doorPatronId = this.pendingDoorPatronId || (type === 'weapon' ? 'vael' : boonPatronForRaid(this.wave).id)
    const choices = generateTypedDraftChoices(type, {
      raid: this.wave,
      clearedRaids: this.wave,
      map: this.baseMap,
      ownedWeapons: this.runWeapons,
      unlockedWeaponIds,
      weaponLevels: this.weaponLevels,
      ownedAbilities: this.runAbilities,
      ownedRelics: this.runRelics.map(r => r.id),
      ownedCurses: (this.runCurses || []).map(c => c.id),
      ownedElements: this.runElements || {},
      weaponElements: this.weaponElements || {},
      ownedDuos: this.runDuos || [],
      doorPatronId,
      luckPct,
      minRarity,
      forceDuo: !!opts.forceDuo,
      maxSpots: this.maxSpots,
      maxSpotsCap: RUN_CONFIG.maxSpotsCap,
      seenSpotCard: this.seenSpotCard,
      typeCapBonus: this.runTypeCapBonus,
      prevCardIds: isReroll ? this.prevDraftIds : [],
      turretCounts: counts,
      turrets: (this.turrets || []).map(t => ({ weaponId: t.weapon.id, mergeTier: t.mergeTier || 0 })),
      fx: this.fx,
      weaponMods: this.weaponMods,
    })
    if (!choices || !choices.length) {
      this.closeRewardDraft()
      return
    }
    this.currentDraft = choices
    this.prevDraftIds = choices.map(c => c.id)
    if (choices.some(c => c.category === 'add_spot')) this.seenSpotCard = true
    this.awaitingDoors = false
    this.awaitingDraft = true
    this.paused = true
    const hasLegendary = choices.some(c => c.rarity === 'legendary')
    this.sound.play(hasLegendary ? 'legendary' : 'draftOpen')
    this.sound.setHordeIntensity?.(0, false)
    this.selectWeapon(null, true)
    this.selectTurret(null)
    const skipFangs = 8 + this.wave * 3
    const buildLean = computeBuildLean(this.runWeapons, this.weaponLevels, counts, this.runRelics)
    const totalPicks = Math.max(1, Number(this.rewardPicksTotal) || 1)
    const rem = Math.max(1, Number(this.rewardPicksRemaining) || 1)
    const pickIndex = Math.max(1, Math.min(totalPicks, totalPicks - rem + 1))
    this.ui.showRewardDraft?.({
      raid: this.wave,
      rewardType: type,
      patron: patronById(doorPatronId),
      choices,
      rerollsLeft: this.draftRerollsLeft,
      gemRerollCost: GEM_SINKS.draftRerollCost,
      gems: Math.floor(Number(this.save?.gems) || 0),
      skipFangs,
      perfectClear: !!this.lastClearPerfect,
      pickIndex,
      totalPicks,
      maxSpots: this.maxSpots,
      buildLean,
      unlockedNotice: this.pendingUnlockToast || null,
    })
    this.persistActiveRun()
  }

  _finishRewardPick() {
    this.firstDraftDone = true
    this.lastPickedRewardType = this.pendingRewardType || this.lastPickedRewardType
    this.rewardPicksRemaining = Math.max(0, (this.rewardPicksRemaining || 1) - 1)
    if (this.rewardPicksRemaining > 0) {
      this.openRewardDoors()
    } else {
      this.closeRewardDraft()
    }
    this.persistActiveRun()
  }

  pickDraftCard(cardId) {
    const card = (this.currentDraft || []).find(c => c.id === cardId)
    this.sound.play(card?.rarity === 'legendary' ? 'legendary' : 'draftPick')
    if (!card) {
      const relic = RELICS.find(r => r.id === cardId)
      if (relic) this.grantRelic(relic)
      this._finishRewardPick()
      return
    }
    const p = card.payload || {}
    const applyModForWeapon = (wid, mod) => {
      if (!wid || !mod) return
      const cur = this.weaponMods[wid] || {}
      const next = { ...cur }
      if (mod.dmgMul) next.dmgMul = (next.dmgMul || 1) * mod.dmgMul
      if (mod.rateMul) next.rateMul = (next.rateMul || 1) * mod.rateMul
      if (mod.splash) next.splash = (next.splash || 1) * mod.splash
      if (mod.chain) next.chain = (next.chain || 0) + mod.chain
      if (mod.slow) next.slow = (next.slow || 0) + mod.slow
      this.weaponMods[wid] = next
    }
    if (card.category === 'new_weapon' && p.weaponId) {
      if (!this.runWeapons.includes(p.weaponId)) {
        this.runWeapons.push(p.weaponId)
      }
      const startLv = clamp(Number(p.startLevel) || 1, 1, MAX_WEAPON_LEVEL)
      this.weaponLevels[p.weaponId] = Math.max(this.weaponLevels[p.weaponId] || 1, startLv)
      if (p.mod) applyModForWeapon(p.weaponId, p.mod)
      this.autoPlaceWeapon(p.weaponId)
      this.saveMapLayout()
      const w = WEAPONS.find(x => x.id === p.weaponId)
      this.ui.toast(`Deployed ${w?.name || p.weaponId} (Lv ${this.weaponLevels[p.weaponId]}/${MAX_WEAPON_LEVEL})!`)
    } else if (card.category === 'deploy_weapon' && p.weaponId) {
      const addSpot = Math.max(1, Number(p.addSpot) || 1)
      this.maxSpots = Math.min(RUN_CONFIG.maxSpotsCap, this.maxSpots + addSpot)
      if (p.bonusLevels) {
        const prevLv = this.weaponLevel(p.weaponId)
        const nextLv = Math.min(MAX_WEAPON_LEVEL, prevLv + p.bonusLevels)
        this.weaponLevels[p.weaponId] = nextLv
        this.applyWeaponLevelChange(p.weaponId, prevLv, nextLv)
      }
      this.autoPlaceWeapon(p.weaponId)
      this.saveMapLayout()
      const w = WEAPONS.find(x => x.id === p.weaponId)
      this.ui.toast(`Deployed +1 ${w?.name || p.weaponId} on the mesa!`)
    } else if (card.category === 'weapon_merge' && p.weaponId) {
      const candidates = (this.turrets || [])
        .filter(t => t.weapon.id === p.weaponId && (t.mergeTier || 0) < MAX_MERGE_TIER)
        .sort((a, b) => (a.mergeTier || 0) - (b.mergeTier || 0))
      const target = candidates[0]
      if (target) {
        target.mergeTier = clamp((target.mergeTier || 0) + 1, 1, MAX_MERGE_TIER)
        if (p.bonusLevels) {
          const prevLv = this.weaponLevel(p.weaponId)
          const nextLv = Math.min(MAX_WEAPON_LEVEL, prevLv + p.bonusLevels)
          this.weaponLevels[p.weaponId] = nextLv
          this.applyWeaponLevelChange(p.weaponId, prevLv, nextLv)
        }
        target.stats = this.computeStats(target)
        this.applyTurretMilestoneTint(target)
        const tierInfo = mergeTierInfo(target.mergeTier)
        const pat = mergePatternFor(target.weapon, target.mergeTier)
        this.burst(target.x, target.y, tierInfo.ringColor || 0xf2c84b, 14, 150)
        this.addRing(target.x, target.y, 52 + target.mergeTier * 10, tierInfo.ringColor || 0xf2c84b, 0.44, 4.5)
        this.floatText(target.x, target.y - 26, `TIER ${tierInfo.roman}!`, tierInfo.badgeColor || '#f2c84b')
        this.save.achStats = this.save.achStats || {}
        this.save.achStats.merges = (this.save.achStats.merges || 0) + 1
        this.saveMapLayout()
        this.ui.toast(`Forged ${target.weapon.shortName || target.weapon.name} Tier ${tierInfo.roman} — ${pat}!`)
      }
    } else if (card.category === 'pierce_boon') {
      const add = Math.max(1, Number(p.addPierce) || 1)
      this.runPierceBonus = (this.runPierceBonus || 0) + add
      if (p.dmgPct) {
        this.runBoonFx = this.runBoonFx || {}
        this.runBoonFx.damagePct = (this.runBoonFx.damagePct || 0) + p.dmgPct
      }
      this.recomputeFx()
      for (const t of this.turrets || []) t.stats = this.computeStats(t)
      this.ui.toast(`Piercing Bolts +${add} (Total Pierce +${this.runPierceBonus})!`)
    } else if (card.category === 'add_spot') {
      const amt = p.amount || 1
      this.maxSpots = Math.min(RUN_CONFIG.maxSpotsCap, this.maxSpots + amt)
      this.ui.toast(`Spots expanded to ${this.maxSpots}!`)
    } else if (card.category === 'weapon_upgrade' && p.weaponId) {
      const wid = p.weaponId
      const prevLv = this.weaponLevel(wid)
      const gain = Math.max(1, Number(p.levelGain) || 1)
      const nextLv = Math.min(MAX_WEAPON_LEVEL, prevLv + gain)
      this.weaponLevels[wid] = nextLv
      if (p.addCap) {
        this.runTypeCapBonus[wid] = (this.runTypeCapBonus[wid] || 0) + p.addCap
      }
      if (p.mod) applyModForWeapon(wid, p.mod)
      const milestoneHit = this.applyWeaponLevelChange(wid, prevLv, nextLv)
      const w = WEAPONS.find(x => x.id === wid)
      const mMsg = milestoneHit ? ` · ★ Lv${milestoneHit.level} ${milestoneHit.name}!` : ''
      this.ui.toast(`${w?.name || wid} Lv ${prevLv} → Lv ${nextLv}/${MAX_WEAPON_LEVEL}${mMsg}`)
    } else if (card.category === 'element' && p.elementId) {
      const addRank = Math.max(1, Number(p.addRank) || 1)
      if (p.targetWeaponId) {
        this.weaponElements = this.weaponElements || {}
        this.weaponElements[p.targetWeaponId] = this.weaponElements[p.targetWeaponId] || {}
        this.weaponElements[p.targetWeaponId][p.elementId] = (this.weaponElements[p.targetWeaponId][p.elementId] || 0) + addRank
      } else {
        this.runElements = this.runElements || {}
        this.runElements[p.elementId] = (this.runElements[p.elementId] || 0) + addRank
      }
      if (p.dmgBonusPct) {
        this.runBoonFx = this.runBoonFx || {}
        this.runBoonFx.damagePct = (this.runBoonFx.damagePct || 0) + p.dmgBonusPct
      }
      this.recomputeFx()
      this.drawTurretMeta()
      const el = ELEMENT_INFUSIONS.find(x => x.id === p.elementId)
      const scope = p.targetWeaponName ? ` (${p.targetWeaponName}s)` : ' (All Weapons)'
      const newRank = p.targetWeaponId ? this.weaponElements[p.targetWeaponId][p.elementId] : this.runElements[p.elementId]
      const combosNow = activeElementCombos(this.runElements, this.weaponElements)
      const comboNote = combosNow.length ? ` · Combo: ${combosNow[combosNow.length - 1].name}` : ''
      this.ui.toast(`${el?.name || p.elementId} Rank ${newRank}${scope}${comboNote}!`)
    } else if (card.category === 'duo_boon' && p.duoId) {
      const d = DUO_BOONS.find(x => x.id === p.duoId)
      if (d) {
        this.runDuos = this.runDuos || []
        if (!this.runDuos.includes(d.id)) this.runDuos.push(d.id)
        if (d.heal) {
          this.health = Math.min(this.maxHealth, this.health + d.heal)
          if (this.isDualKeep()) this.health2 = Math.min(this.maxHealth2 || this.maxHealth, (this.health2 ?? 0) + d.heal)
        }
        this.recomputeFx()
        this.drawTurretMeta()
        this.ui.toast(`DUO BOON: ${d.name} — ${d.subtitle}!`)
      }
    } else if (card.category === 'pom') {
      const addRank = Math.max(1, Number(p.addRank) || 1)
      if (p.pomTarget === 'element' && p.elementId) {
        this.runElements = this.runElements || {}
        const prev = Math.max(0, Number(this.runElements[p.elementId]) || 0)
        this.runElements[p.elementId] = prev + addRank
        this.runBoonFx = this.runBoonFx || {}
        this.runBoonFx.elementPotencyPct = (this.runBoonFx.elementPotencyPct || 0) + 0.12 * addRank
        this.recomputeFx()
        this.drawTurretMeta()
        const el = elementById(p.elementId)
        this.ui.toast(`Pom of Power: ${el?.name || p.elementId} Rank ${prev} → ${prev + addRank}!`)
      } else {
        this.runBoonFx = this.runBoonFx || {}
        this.runBoonFx.damagePct = (this.runBoonFx.damagePct || 0) + (p.dmgPct || 0.10)
        this.runBoonFx.ratePct = (this.runBoonFx.ratePct || 0) + (p.ratePct || 0.08)
        this.recomputeFx()
        this.ui.toast(`Pom of Power: Patron Boon +${addRank} (+${Math.round((p.dmgPct || 0.10) * 100)}% DMG)!`)
      }
    } else if (card.category === 'keep_boon') {
      if (p.maxHp) {
        this.maxHealth += p.maxHp
        this.health = Math.min(this.maxHealth, this.health + p.maxHp)
        if (this.isDualKeep()) {
          this.maxHealth2 = (this.maxHealth2 || this.maxHealth) + p.maxHp
          this.health2 = Math.min(this.maxHealth2, (this.health2 ?? 0) + p.maxHp)
        }
      }
      if (p.heal) {
        this.health = Math.min(this.maxHealth, this.health + p.heal)
        if (this.isDualKeep()) {
          this.health2 = Math.min(this.maxHealth2 || this.maxHealth, (this.health2 ?? 0) + p.heal)
        }
      }
      this.ui.toast(`Keep fortified: +${p.maxHp || 0} Max HP · Healed ${p.heal || 0}`)
    } else if (card.category === 'overdrive_boon') {
      this.runBoonFx = this.runBoonFx || {}
      if (p.ratePct) this.runBoonFx.ratePct = (this.runBoonFx.ratePct || 0) + p.ratePct
      if (p.dmgPct) this.runBoonFx.damagePct = (this.runBoonFx.damagePct || 0) + p.dmgPct
      this.recomputeFx()
      this.ui.toast(`Overdrive Boon: +${Math.round((p.ratePct || 0) * 100)}% Rate · +${Math.round((p.dmgPct || 0) * 100)}% DMG`)
    } else if (card.category === 'relic') {
      const relicId = p.relicId || card.id
      const relic = RELICS.find(r => r.id === relicId)
      if (relic) this.grantRelic(relic)
      if (p.fangs) {
        this.metaEarned += p.fangs
        this.save.meta += p.fangs
        storeSave(this.save)
      }
    } else if (card.category === 'cursed') {
      const curse = CURSED_CARDS.find(c => c.id === p.curseId)
      if (curse && !(this.runCurses || []).some(x => x.id === curse.id)) {
        this.runCurses = this.runCurses || []
        this.runCurses.push(curse)
        this.recomputeFx()
        if (curse.fx?.maxHpDelta) {
          this.maxHealth = Math.max(25, this.maxHealth + curse.fx.maxHpDelta)
          this.health = Math.min(this.maxHealth, this.health)
        }
        if (curse.fx?.startSpots) {
          this.maxSpots = Math.min(RUN_CONFIG.maxSpotsCap, this.maxSpots + curse.fx.startSpots)
        }
        this.ui.toast(`CURSED: ${curse.name} (${curse.upside} / ${curse.downside})`)
      }
    } else if (card.category === 'ability' && p.abilityId) {
      if (p.unlock) {
        if (!this.runAbilities.includes(p.abilityId)) this.runAbilities.push(p.abilityId)
        this.abilityCd[p.abilityId] = 0
      }
      if (p.cdPct || p.dmgPct) {
        const cur = this.abilityMods[p.abilityId] || { cdPct: 0, dmgPct: 0 }
        this.abilityMods[p.abilityId] = {
          cdPct: (cur.cdPct || 0) + (p.cdPct || 0),
          dmgPct: (cur.dmgPct || 0) + (p.dmgPct || 0),
        }
      }
      this.ui.toast(card.title || 'Skill upgraded!')
    } else if (card.category === 'economy') {
      if (p.fangs) {
        this.metaEarned += p.fangs
        this.save.meta += p.fangs
        storeSave(this.save)
      }
      if (p.rerolls) {
        this.draftRerollsLeft = (this.draftRerollsLeft || 0) + p.rerolls
      }
      if (p.coins) {
        this.coins += p.coins
        this.coinsEarned += p.coins
      }
      if (p.maxHp) {
        this.maxHealth += p.maxHp
        this.health = Math.min(this.maxHealth, this.health + p.maxHp)
      }
      if (p.heal) {
        this.health = Math.min(this.maxHealth, this.health + p.heal)
      }
      if (p.chargeAbilities) {
        for (const aid of this.runAbilities) this.abilityCd[aid] = 0
      }
      this.ui.toast(card.title || 'Trophy claimed!')
    }
    if (card.rarity === 'epic' || card.rarity === 'legendary') {
      this.save.achStats = this.save.achStats || {}
      this.save.achStats.rareDraftPicks = (this.save.achStats.rareDraftPicks || 0) + 1
      storeSave(this.save)
      this.checkAchievements()
    }
    this.sound.play('upgrade')
    this._finishRewardPick()
  }

  rerollDraft() {
    if (!this.awaitingDraft || this.draftRerollsLeft <= 0) return
    this.draftRerollsLeft--
    this.sound.play('click')
    this.openRewardDraft(true, this.pendingRewardType)
    this.persistActiveRun()
  }

  rerollDraftWithGems() {
    if (!this.awaitingDraft) return false
    const cost = GEM_SINKS.draftRerollCost
    if ((this.save?.gems || 0) < cost) {
      this.sound.play('invalid')
      this.ui.toast(`Need ${cost} Gems to reroll`)
      return false
    }
    this.save.gems -= cost
    storeSave(this.save)
    this.sound.play('coin')
    this.ui.toast(`Rerolled reward (-${cost} Gems)`)
    this.openRewardDraft(true, this.pendingRewardType)
    this.persistActiveRun()
    return true
  }

  skipDraft() {
    const skipFangs = 8 + this.wave * 3
    this.metaEarned += skipFangs
    this.save.meta += skipFangs
    storeSave(this.save)
    this.sound.play('coin')
    this.ui.toast(`Skipped reward · +${skipFangs} Fangs`)
    this._finishRewardPick()
  }

  showRelicToast(id) {
    const r = this.runRelics.find(x => x.id === id) || RELICS.find(x => x.id === id)
    if (r) { this.ui.toast(`${r.name}: ${r.desc}`); return }
    const c = (this.runCurses || []).find(x => x.id === id) || CURSED_CARDS.find(x => x.id === id)
    if (c) this.ui.toast(`CURSED · ${c.name}: ${c.desc}`)
  }

  async watchAdSupplyCrate() {
    if (this.state !== 'build' || this.supplyUsesLeft <= 0) return
    const amt = this.supplyAmount()
    const res = await showRewardedAd('supply_crate', {
      title: 'Supply Crate',
      rewardLabel: `+${Math.round(amt)} coins`,
    })
    if (!res.rewarded) {
      if (res.cancelled) this.ui.toast('Supply drop cancelled')
      return
    }
    this.supplyUsesLeft--
    this.coins += amt
    this.coinsEarned += amt
    this.sound.play('killGolden')
    this.ui.toast(`Supply drop! +${Math.round(amt)} coins`)
    this.ui.updateHotbar(Math.floor(this.coins), this.selectedWeapon, this.weaponCounts(), this.weaponCapsMap())
    this.pushHUD()
    this.persistActiveRun()
  }

  async watchAdDoubleFangs() {
    if (this.state !== 'report' || this.doubledFangs || this.metaEarned <= 0) return
    const bonus = this.metaEarned
    const res = await showRewardedAd('double_skulls', {
      title: 'Double Run Rewards',
      rewardLabel: `+${Math.round(bonus)} Fangs`,
    })
    if (!res.rewarded) return
    this.doubledFangs = true
    this.metaEarned += bonus
    this.save.meta += bonus
    storeSave(this.save)
    this.sound.play('victory')
    if (this.lastReport) {
      this.lastReport = {
        ...this.lastReport,
        metaEarned: this.metaEarned,
        doubledFangs: true,
        canDoubleFangs: false,
        hasAffordableMeta: this.canAffordAnyMeta(),
      }
      this.ui.showReport(this.lastReport)
    }
    this.ui.toast(`Rewards doubled! +${Math.round(bonus)} Fangs`)
  }

  clearWaveEntities() {
    for (const e of this.enemies || []) this.releaseEnemySprite(e)
    for (const a of this.allies || []) a.sprite?.destroy?.()
    for (const p of this.projectiles || []) this.releaseProjSprite(p.sprite)
    for (const hp of this.hazardPools || []) hp.sprite?.destroy?.()
    for (const fx of this.effects || []) {
      if (fx.pooled) this.releaseFxImage(fx.sprite)
      else fx.sprite?.destroy?.()
    }
    for (const pop of this.popups || []) pop.sprite?.destroy?.()
    this.enemies = []
    this.allies = []
    this.projectiles = []
    this.hazardPools = []
    this.effects = []
    this.popups = []
    this.arcLines = []
    this.arcGfx?.clear()
    this.hpGfx?.clear()
    this.streak = 0
    this.streakTimer = 0
    this.overdriveTimer = 0
    this.overdriveUsedThisWave = false
    this.weatherActive = null
    this.weatherTimer = 0
    this.weatherTriggeredThisWave = false
    this.slowMoTimer = 0
    this.nearBreachActive = false
    this.recentLeakCount = 0
    this.recentLeakTimer = 0
    this.lowHpWarned = false
    this.armedAbility = null
    for (const t of this.turrets || []) {
      t.cooldown = Math.random() * 0.15
      t.recoil = 0
      t.chargeFrac = 0
      t.uniqueTelegraph = 0
      t._target = null
      t._aligned = false
    }
  }

  _executeRevive() {
    this.reviveUsed = true
    this.awaitingRevive = false
    this.paused = false
    this.ui.hideReviveOffer?.()
    const snap = this.waveStartSnapshot
    if (snap) {
      this.maxHealth = snap.maxHealth
      this.health = Math.max(1, snap.health)
      if (this.isDualKeep()) {
        this.maxHealth2 = snap.maxHealth2 ?? snap.maxHealth
        this.health2 = Math.max(1, snap.health2 ?? this.maxHealth2)
      }
      this.coins = snap.coins
      this.coinsEarned = snap.coinsEarned
      this.nextRaidMod = snap.nextRaidMod ? { ...snap.nextRaidMod } : null
    } else {
      const heal = Math.max(4, Math.ceil(this.maxHealth * ECONOMY.reviveHpPct))
      this.health = Math.max(this.health, Math.min(this.maxHealth, heal))
      if (this.isDualKeep()) {
        this.health2 = Math.max(this.health2 ?? 0, Math.min(this.maxHealth2 || this.maxHealth, heal))
      }
    }
    this.clearWaveEntities()
    this.state = 'build'
    this.startWave(true)
    this.sound.play('waveClear')
    this.ui.showBanner?.(`REVIVE: RAID ${this.wave}`, 'WAVE RESTARTED', 'win')
    this.pushHUD()
  }

  async watchAdRevive() {
    if (!this.awaitingRevive) return
    const res = await showRewardedAd('revive', {
      title: `Revive: restart Raid ${this.wave}`,
      rewardLabel: `Restart Raid ${this.wave} with wave-start HP`,
    })
    if (!res.rewarded) return
    this._executeRevive()
  }

  reviveGemCost() {
    const disc = Math.max(0, Math.floor(Number(this.fx?.reviveDiscount) || 0))
    return Math.max(4, GEM_SINKS.reviveCost - disc)
  }

  setSelectedHeat(level) {
    const clamped = clamp(Math.floor(Number(level) || 0), 0, HEAT_LEVELS.length - 1)
    this.save.selectedHeat = clamped
    storeSave(this.save)
    this.sound.play('click')
    if (this.ui._screen === 'maps') {
      this.ui.showMapSelect(this.save, MAPS)
    }
  }

  reviveWithGems() {
    if (!this.awaitingRevive) return false
    const cost = this.reviveGemCost()
    if ((this.save?.gems || 0) < cost) {
      this.sound.play('invalid')
      this.ui.toast(`Need ${cost} Gems to revive`)
      return false
    }
    this.save.gems -= cost
    storeSave(this.save)
    this._executeRevive()
    return true
  }

  declineRevive() {
    if (!this.awaitingRevive) return
    this.awaitingRevive = false
    this.paused = false
    this.ui.hideReviveOffer?.()
    this.endRun()
  }

  startRun(mapId) {
    if (this.escape?.active) this.escape.cleanup()
    this.ui.hideEscapeHUD?.()
    const baseMap = MAPS.find(m => m.id === mapId) || MAPS[0]
    this.mode = 'run'
    this.funMode = null
    this.funModeMeta = null
    this.funScore = 0
    this.funWaveStartMs = 0
    this._coinsTrackedForAch = 0
    this.waveLeaks = 0
    this.runRelics = []
    this.runCurses = []
    this.runPatron = null
    this.runKeepsake = null
    this.runHeat = clamp(Math.floor(Number(this.save?.selectedHeat) || 0), 0, HEAT_LEVELS.length - 1)
    this.runElements = {}
    this.runPierceBonus = 0
    this.weaponElements = {}
    this.runDuos = []
    this.runBoonFx = {}
    this.firstDraftDone = false
    this.awaitingStartBoon = false
    this.awaitingKeepsake = false
    this.awaitingDoors = false
    this.pendingRewardType = null
    this.pendingDoorPatronId = null
    this.rewardPicksRemaining = 0
    this.rewardPicksTotal = 0
    this.lastPickedRewardType = null
    this.lastClearPerfect = false
    this.comboDamage = {}
    this.recomputeFx()
    this.runWeapons = [...RUN_CONFIG.startWeapons]
    for (const wid of this.save.ownedShopWeapons || []) {
      const sw = WEAPONS.find(w => w.id === wid)
      if (sw && (sw.unlockWave || 0) <= 0 && !this.runWeapons.includes(wid)) {
        this.runWeapons.push(wid)
      }
    }
    const startLv = clamp(1 + (this.fx.startWeapons || 0), 1, MAX_WEAPON_LEVEL)
    this.weaponLevels = {}
    for (const wid of this.runWeapons) this.weaponLevels[wid] = startLv
    this.runAbilities = [...RUN_CONFIG.startAbilities]
    this.maxSpots = Math.min(RUN_CONFIG.maxSpotsCap, RUN_CONFIG.startSpots + (this.fx.startSpots || 0))
    this.runTypeCapBonus = {}
    this.weaponMods = {}
    this.abilityMods = {}
    this.keepUpgrades = 0
    this.draftRerollsLeft = RUN_CONFIG.startRerolls + (this.fx.draftRerolls || 0)
    this.seenSpotCard = false
    this.currentDraft = null
    this.prevDraftIds = []
    this.allies = []
    this.hitCounter = 0
    this.vampiricKills = 0
    this.supplyUsesLeft = ECONOMY.supplyMaxPerRun
    this.reviveUsed = false
    this.doubledFangs = false
    this.awaitingRevive = false
    this.awaitingDraft = false
    this.awaitingEvent = false
    this.currentEvent = null
    this.lastEventId = null
    this.nextRaidMod = null
    this.pendingUnlockToast = null
    this._eventShownForWave = 0
    this.lastReport = null
    this.lastRemovedTurret = null
    this._autoPausedByModal = false
    this.comboStats = { shatter: 0, toxic: 0 }
    this.uniqueAttacksFired = 0
    this.abilityCharge = 0
    this._cdShavedThisSec = 0
    this._cdShaveResetTimer = 0
    this._hintSeen = {}

    this.clearBattlefield()
    this.ensureMapTexture(baseMap, this.detectPortrait())
    this.rebuildSplines()
    this.state = 'build'
    this.paused = false
    this.speed = clamp(Number(this.save.settings?.speed) || 1, 1, 3)
    this.wave = 0
    this.waveTotal = 0
    this.streak = 0
    this.streakTimer = 0
    this.bestStreak = 0
    this.biggestBlastKills = 0
    this.closestCallHp = null
    this.closestCallRaid = 0
    this.raidPhase = null
    this.recentLeakCount = 0
    this.recentLeakTimer = 0
    this.slowMoTimer = 0
    this.slowMoCd = 0
    this.heartbeatTimer = 0
    this.nearBreachActive = false
    this.nextKillMilestoneIdx = 0
    this.nextKillMilestone = KILL_MILESTONES[0]
    this.lowHpWarned = false
    const bonusCoins = Math.max(0, Math.floor(Number(this.save.bonusRunCoins) || 0))
    if (bonusCoins > 0) this.save.bonusRunCoins = 0
    const failRec = this.save?.raidFailStreak?.[baseMap.id]
    this.mercyBonus = mercyBonusFor(failRec?.count || 0)
    const mercyCoins = this.mercyBonus?.coins || 0
    const mercyHp = this.mercyBonus?.hp || 0
    this.coins = Math.round(this.map.startCoins + this.fx.startCoins + bonusCoins + mercyCoins)
    this.maxHealth = Math.round(this.map.health + this.fx.health + mercyHp)
    this.health = this.maxHealth
    this.maxHealth2 = this.maxHealth
    this.health2 = this.maxHealth
    this.failedKeepLabel = null
    this.activeObjective = null
    this.overdriveTimer = 0
    this.overdriveUsedThisWave = false
    this.weatherActive = null
    this.weatherTimer = 0
    this.weatherTriggeredThisWave = false
    this._streakFinishersHit = new Set()
    if (this.mercyBonus) {
      this.ui.toast(`${this.mercyBonus.label}: +${mercyCoins}c · +${mercyHp} HP · -${Math.round((1 - this.mercyBonus.enemyHpMul) * 100)}% enemy HP`)
    } else if (this.isDualKeep()) {
      this.ui.toast('2 KEEPS: Defend BOTH West & East Keeps — lose if either falls!')
    }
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
    this.save.achStats = this.save.achStats || {}
    this.save.achStats.mapsPlayed = Array.isArray(this.save.achStats.mapsPlayed) ? this.save.achStats.mapsPlayed : []
    if (!this.save.achStats.mapsPlayed.includes(baseMap.id)) {
      this.save.achStats.mapsPlayed.push(baseMap.id)
    }
    storeSave(this.save)
    this.checkAchievements()

    this.ui.hideScreens()
    this.ui.hideRewardDraft?.()
    this.setupMechanic()
    this.ui.showHUD()
    this.restoreMapLayout()
    this.ensureStarterWeapons(3)
    this.refreshHotbar()
    this.refreshAbilities()
    this.leakBy = {}; this.leaks = 0; this._hinted = {}
    if (bonusCoins > 0) this.ui.toast(`+${bonusCoins} bonus shop coins added!`)
    this.updateGuidedHint()
    this.pushHUD()

    // Frame camera AFTER HUD & dock are fully rendered so entire map fits cleanly
    const cam = this.scene.cameras.main
    cam.setZoom(this.idealStartZoom())
    const dc = this.defaultCenter()
    cam.centerOn(dc.x, dc.y)
    this.clampCamera()
    this.spawnExitGlow()
    this.minimapOpen = false
    this.ui.setMinimapOpen?.(this.minimapOpen)
    this.ui.setAutoAbilities?.(this.autoAbilities)

    this.sound.startMusic('menu')
    this.drawMinimap()
    this.drawCoverageOverlay()
    this.drawTurretMeta()
    if (!this.funMode) {
      this.openStartBoons()
    }
    this.persistActiveRun()
  }

  startWave(isRestart = false) {
    if (this.state !== 'build' || this.awaitingStartBoon || this.awaitingKeepsake || this.awaitingDoors || this.awaitingDraft || this.awaitingEvent) return
    if (!isRestart) {
      this.wave++
      this.waveStartSnapshot = {
        wave: this.wave,
        health: this.health,
        maxHealth: this.maxHealth,
        health2: this.isDualKeep() ? (this.health2 ?? this.maxHealth2 ?? this.maxHealth) : null,
        maxHealth2: this.isDualKeep() ? (this.maxHealth2 ?? this.maxHealth) : null,
        coins: this.coins,
        coinsEarned: this.coinsEarned,
        nextRaidMod: this.nextRaidMod ? { ...this.nextRaidMod } : null,
      }
    }
    this.waveLeaks = 0
    this.plan = wavePlan(this.map, this.wave)
    const hCfg = heatConfig(this.runHeat || 0)
    if (hCfg.level > 0 && !this.funMode) {
      this.plan.hpMul *= hCfg.hpMul
      this.plan.bossHpMul *= hCfg.hpMul
      this.plan.miniHpMul *= hCfg.hpMul
      this.plan.speedMul *= hCfg.speedMul
      if (hCfg.extraElites > 0) {
        this.plan.eliteChance = Math.min(0.65, (this.plan.eliteChance || 0) + hCfg.extraElites * 0.08)
        this.plan.extraElites = (this.plan.extraElites || 0) + hCfg.extraElites
      }
    }
    if (this.mercyBonus?.enemyHpMul) {
      this.plan.hpMul *= this.mercyBonus.enemyHpMul
      this.plan.bossHpMul *= this.mercyBonus.enemyHpMul
      this.plan.miniHpMul *= this.mercyBonus.enemyHpMul
    }
    this.activeObjective = { ...pickRaidObjective(this.baseMap || this.map, this.wave, this.plan), progress: 0, completed: false }
    this.overdriveTimer = 0
    this.overdriveUsedThisWave = false
    this.weatherActive = null
    this.weatherTimer = 0
    this.weatherTriggeredThisWave = false
    this._streakFinishersHit = new Set()
    for (const t of this.turrets || []) t.stats = this.computeStats(t)
    const modNote = this.nextRaidMod?.label || ''
    if (this.nextRaidMod) {
      if (this.nextRaidMod.eliteAdd) this.plan.eliteChance = Math.min(0.6, (this.plan.eliteChance || 0) + this.nextRaidMod.eliteAdd)
      if (this.nextRaidMod.hpMul) {
        this.plan.hpMul *= this.nextRaidMod.hpMul
        this.plan.bossHpMul *= this.nextRaidMod.hpMul
        this.plan.miniHpMul *= this.nextRaidMod.hpMul
      }
      if (this.nextRaidMod.speedMul) this.plan.speedMul *= this.nextRaidMod.speedMul
      this.nextRaidMod = null
    }
    this.funWaveStartMs = Date.now()
    if (this.funMode === 'boss_rush') {
      // Back-to-back unnamed big goblins inside compact escort swarms
      this.plan.total = 240 + this.wave * 95
      this.plan.interval = 14 / this.plan.total
      this.plan.boss = Math.max(1, Math.min(3, Math.floor((this.wave + 1) / 2)))
      this.plan.miniBoss = this.wave < 5 ? 1 : 2
      this.plan.bossHpMul = Math.max(0.45, this.plan.bossHpMul * 0.42)
      this.plan.miniHpMul = this.plan.bossHpMul * 0.45
      this.plan.event = 'boss'
    } else if (this.funMode === 'endless_night') {
      this.plan.speedMul *= 1.06
      this.plan.total = Math.round(this.plan.total * 1.08)
      this.plan.interval = Math.max(0.0002, (24 + Math.min(10, this.wave)) / this.plan.total)
    } else if (this.funMode === 'daily_challenge' && this.funModeMeta?.modifiers) {
      for (const mod of this.funModeMeta.modifiers) {
        if (mod.enemySpeedMul) this.plan.speedMul *= mod.enemySpeedMul
        if (mod.armorAdd) this.plan.armorBonus = (this.plan.armorBonus || 0) + mod.armorAdd
        if (mod.enemyHpMul) {
          this.plan.hpMul *= mod.enemyHpMul
          this.plan.bossHpMul *= mod.enemyHpMul
          this.plan.miniHpMul *= mod.enemyHpMul
        }
        if (mod.countMul) {
          this.plan.total = Math.round(this.plan.total * mod.countMul)
          this.plan.interval = Math.max(0.0002, 24 / this.plan.total)
        }
        if (mod.earlyFlying && this.wave >= 2 && !this.plan.mix.some(m => m.enemy === 'sky_imp')) {
          this.plan.mix.push({ enemy: 'sky_imp', weight: 0.16 })
        }
      }
    }
    this.waveTotal = this.plan.total
    this.lowHpWarned = false
    this.mechanicTimer = this.map.mechanic?.interval || 12
    this.spawnLeft = this.plan.total
    this.spawnTimer = 0
    this.state = 'battle'
    this.lastRemovedTurret = null
    this.ui.hideUndoToast?.()
    if ((this.save.tutorialStep || 0) < 3) {
      this.save.tutorialStep = 3
      storeSave(this.save)
    }
    this.closeBuildOverlays(null)
    this.coverageGfx?.clear()
    this.ui.setHint('')
    this.dismissToast()
    for (const t of this.turrets) {
      if (this.weaponLevel(t.weapon.id) >= UNIQUE_ATTACK_LEVEL) {
        const u = weaponUniqueAttack(t.weapon)
        t.uniqueCd = Math.min(t.uniqueCd ?? u.cooldown * 0.45, u.cooldown * 0.5)
      }
      t.uniqueTelegraph = 0
    }
    this.sound.play('horn')
    if (this.plan.boss) this.sound.play('boss')
    this.sound.startMusic(this.plan.boss ? 'boss' : 'battle')
    const baseSub = this.plan.event === 'elite-surge' ? 'ELITE SURGE — HEAVY BRANCH + BONUS ELITE FANGS'
      : this.plan.event === 'golden-rush' ? 'GOLDEN SURGE — CATCH GOLD GOBLINS FOR BIG COINS'
      : (this.plan.eliteChance > 0 ? `+${this.plan.armorBonus} ARMOR · ${Math.round(this.plan.eliteChance * 100)}% ELITES` : 'HOLD THE MESA!')
    const sub = modNote ? `${baseSub} · ${modNote}` : baseSub
    this.ui.showBanner?.(`RAID ${this.wave}`, sub, 'wave')
    // NO pre-fill: enemies ONLY enter from spawn gates at map edges and
    // visibly flow in / through forks. Solid river comes from spawn rate.
    this.branchCounts = {}
    this.spawnCounts = {}
    this._bossWarned = false
    this._miniWarned = false
    this.raidPhase = raidPhaseAt(0)
    this.recentLeakCount = 0
    this.recentLeakTimer = 0
    this.slowMoTimer = 0
    this.nearBreachActive = false
    this.heartbeatTimer = 0
    this.sound.play('horn', { volume: 1.1 })
    this.pushHUD()
  }

  spawnCoinFountain(x, y, count = 18) {
    if (!this.scene || !this.scene.textures.exists('coin')) return
    const n = Math.max(6, Math.round(count * this.fxBudget()))
    for (let i = 0; i < n; i++) {
      const s = this.acquireFxImage('coin', x + (Math.random() - 0.5) * 24, y, 11.4)
        .setScale(0.75 + Math.random() * 0.45)
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.15
      const spd = 240 + Math.random() * 210
      const life = 0.72 + Math.random() * 0.36
      this.effects.push({
        sprite: s, life, maxLife: life,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 60,
        spin: (Math.random() - 0.5) * 12,
        baseAlpha: 0.98, pooled: true,
      })
    }
  }

  waveCleared() {
    // Track closest call survived across cleared raids
    if (this.health > 0 && this.health < this.maxHealth) {
      const hpNow = Math.round(this.health)
      if (this.closestCallHp == null || hpNow < this.closestCallHp) {
        this.closestCallHp = hpNow
        this.closestCallRaid = this.wave
      }
    }
    this.raidPhase = null
    this.nearBreachActive = false
    this.slowMoTimer = 0
    this.recentLeakCount = 0
    if (this.hero) {
      this.hero.alive = true
      this.hero.respawnTimer = 0
      this.hero.hp = this.hero.maxHp
      this.hero.invulnUntil = this.time + 0.5
      if (this.hero.sprite) this.hero.sprite.setVisible(true).setAlpha(1)
    }
    const keep = this.map?.keepPos || [this.worldW / 2, this.worldH - 150]
    this.spawnCoinFountain(keep[0], keep[1] - 28, Math.min(26, 14 + this.wave * 2))
    const bonus = Math.round((ECONOMY.waveClearBase + this.wave * ECONOMY.waveClearPerWave) * (1 + this.fx.coinPct))
    const interest = Math.round(this.coins * (ECONOMY.baseInterest + this.fx.interestPct))
    this.coins += bonus + interest
    this.coinsEarned += bonus + interest
    const modFangMul = this.plan?.modifier?.fangMul || 1
    const heatFangMul = !this.funMode ? (1 + (heatConfig(this.runHeat || 0).fangsPct || 0) / 100) : 1
    const perfectClearNow = (this.waveLeaks || 0) === 0
    const luckPerfectMul = perfectClearNow ? (1 + (this.fx.luckPct || 0) * 2) : 1
    const skulls = Math.round((ECONOMY.waveFangsBase + this.wave * ECONOMY.waveFangsPerWave) * (1 + this.fx.metaPct) * (this.baseMap.skullBonus || 1) * modFangMul * heatFangMul * luckPerfectMul)
    this.metaEarned += skulls
    this.save.meta += skulls
    const ksNow = KEEPSAKES.find(k => k.id === this.runKeepsake)
    const ksPerfectHeal = (perfectClearNow && ksNow?.payload?.perfectHeal) ? ksNow.payload.perfectHeal : 0
    const totalWaveHeal = Math.round((this.fx.waveHeal || 0) + ksPerfectHeal)
    if (totalWaveHeal > 0) {
      this.health = Math.min(this.maxHealth, this.health + totalWaveHeal)
      if (this.isDualKeep()) this.health2 = Math.min(this.maxHealth2 || this.maxHealth, (this.health2 ?? this.health) + totalWaveHeal)
    }
    // Reset mercy streak once the player clears the raid they were stuck on
    if (this.save.raidFailStreak?.[this.baseMap.id]) {
      const fRec = this.save.raidFailStreak[this.baseMap.id]
      if (this.wave >= (fRec.raid || 1)) {
        delete this.save.raidFailStreak[this.baseMap.id]
        this.mercyBonus = null
      }
    }
    // Evaluate end-of-raid mini-objective
    if (this.activeObjective && !this.activeObjective.completed) {
      if (this.activeObjective.kind === 'no_leak' && (this.waveLeaks || 0) === 0) {
        this.completeRaidObjective(this.activeObjective)
      } else if (this.activeObjective.kind === 'survive_hp' && Math.round(this.minKeepHpFrac() * 100) >= this.activeObjective.target) {
        this.completeRaidObjective(this.activeObjective)
      }
    }
    // Near-miss bonus: surviving with <= 15 Keep HP rewards extra coins + Fangs!
    const lowHpNow = this.minKeepHp()
    if (lowHpNow > 0 && lowHpNow <= 15) {
      const nBonus = 30
      this.coins += nBonus
      this.coinsEarned += nBonus
      this.metaEarned += 10
      this.save.meta += 10
      this.ui.toast('CLOSE CALL BONUS! +50c · +10 Fangs')
    }
    this.overdriveTimer = 0
    this.weatherActive = null
    this.weatherTimer = 0
    for (const t of this.turrets || []) t.stats = this.computeStats(t)
    this.save.stats.waves++
    const best = this.save.bestWave[this.baseMap.id] || 0
    if (this.wave > best) this.save.bestWave[this.baseMap.id] = this.wave
    this.save.achStats = this.save.achStats || {}
    if (this.wave > (this.save.achStats.maxRaid || 0)) this.save.achStats.maxRaid = this.wave
    if ((this.waveLeaks || 0) === 0) {
      this.save.achStats.noLeakRaids = (this.save.achStats.noLeakRaids || 0) + 1
    }
    if (this.health > 0 && this.health <= 15) {
      this.save.achStats.closeCallWins = (this.save.achStats.closeCallWins || 0) + 1
    }
    const coinsDelta = Math.max(0, Math.floor((this.coinsEarned || 0) - (this._coinsTrackedForAch || 0)))
    if (coinsDelta > 0) {
      this._coinsTrackedForAch = (this._coinsTrackedForAch || 0) + coinsDelta
      this.save.achStats.coinsEarned = (this.save.achStats.coinsEarned || 0) + coinsDelta
    }
    const todayStr = new Date().toISOString().slice(0, 10)
    let dailyGemBonus = 0
    if (this.save.dailyFirstClearDate !== todayStr) {
      this.save.dailyFirstClearDate = todayStr
      dailyGemBonus = 3
      this.save.gems = (this.save.gems || 0) + dailyGemBonus
    }
    storeSave(this.save)
    this.checkAchievements()
    this.sound.play('waveClear')
    this.sound.stopHorde?.()
    // Wave-gated weapons: unlock weapons whose gate cleared at this raid!
    // Core wave-tier weapons (!w.unlock) and owned shop weapons (w.unlock?.shop) auto-join runWeapons immediately;
    // meta/map-unlocked weapons enter the draft pool as NEW WEAPON cards.
    const gateUnlocked = weaponsUnlockingAtWave(this.wave, this.save, this.baseMap)
    const unlockedNames = []
    for (const w of gateUnlocked) {
      if ((!w.unlock || w.unlock?.shop) && !this.runWeapons.includes(w.id)) {
        this.runWeapons.push(w.id)
        this.weaponLevels[w.id] = this.weaponLevels[w.id] || 1
      }
      unlockedNames.push(w.shortName || w.name)
    }
    this.pendingUnlockToast = unlockedNames.length
      ? `New weapon unlocked: ${unlockedNames.join(', ')}`
      : (dailyGemBonus > 0 ? `+${dailyGemBonus} Gems (Daily First Clear!)` : null)

    // Hades-run: Perfect Clear (0 leaks this raid, across both keeps on twin maps) = 2 rewards!
    const perfectClear = (this.waveLeaks || 0) === 0
    this.lastClearPerfect = perfectClear
    this.rewardPicksTotal = perfectClear ? 2 : 1
    this.rewardPicksRemaining = this.rewardPicksTotal
    this.lastPickedRewardType = null

    const spotBefore = this.maxSpots
    this.maxSpots = Math.min(RUN_CONFIG.maxSpotsCap, this.maxSpots + 1)
    this.spotGrantedThisClear = this.maxSpots > spotBefore
    const unlockDetail = unlockedNames.length ? ` · NEW: ${unlockedNames.join(', ')}` : ''
    if (perfectClear) {
      this.burst(keep[0], keep[1] - 24, 0xf4d26a, 24, 210)
      this.addRing(keep[0], keep[1] - 24, 150, 0xf4d26a, 0.55, 6)
      if (this.isDualKeep() && this.map?.keepPos2) {
        this.burst(this.map.keepPos2[0], this.map.keepPos2[1] - 24, 0xf4d26a, 18, 190)
        this.addRing(this.map.keepPos2[0], this.map.keepPos2[1] - 24, 140, 0xf4d26a, 0.55, 5)
      }
      this.ui.showBanner?.('PERFECT CLEAR — 2 rewards', `RAID ${this.wave} · +${skulls} Fangs${unlockDetail}`, 'win')
    } else {
      this.ui.showBanner?.(`RAID ${this.wave} CLEARED!`, `+${skulls} Fangs${unlockDetail}`, 'win')
    }
    this.state = 'build'
    this.blizzardUntil = 0
    for (const ally of this.allies || []) ally.sprite?.destroy?.()
    this.allies = []
    for (const pit of this.pits || []) { pit.filled = 0; this.updatePitVisual(pit) }
    this.sound.startMusic('menu')
    this.ui.setHint('')
    this.refreshHotbar()
    this.pushHUD()
    this.drawCoverageOverlay()

    if (this.funMode === 'boss_rush') {
      const elapsedSec = Math.max(1, (Date.now() - (this.funWaveStartMs || Date.now())) / 1000)
      const roundScore = Math.max(120, Math.round(650 - elapsedSec * 9)) + this.wave * 300
      this.funScore += roundScore
      this.coins += 120
      this.coinsEarned += 120
      if (this.wave >= 5) {
        this.endRun(true)
        return
      }
      this.ui.toast?.(`Boss Round ${this.wave} cleared! +${roundScore} pts`, 'win')
      this.pushHUD()
      return
    }
    if (this.funMode === 'endless_night') {
      const roundScore = 250 + this.wave * 75
      this.funScore += roundScore
      this.ui.toast?.(`Night Raid ${this.wave} survived! +${roundScore} pts`, 'win')
      this.pushHUD()
      return
    }
    if (this.funMode === 'daily_challenge' || this.funMode === 'twin_siege') {
      const roundScore = 220 + this.wave * 60
      this.funScore += roundScore
      if (this.wave >= 5) {
        this.endRun(true)
        return
      }
    }

    this.openRewardDoors()
    this.persistActiveRun()
  }

  openFunModes() {
    this.sound.play('click')
    const daily = getDailyChallenge()
    this.ui.showFunModes?.(this.save, FUN_MODES, daily)
  }

  startFunMode(modeId, opts = {}) {
    if (modeId === 'escape') {
      this.startEscape(opts?.mapId || 'boot-hill')
      return
    }
    const daily = modeId === 'daily_challenge' ? getDailyChallenge(opts?.dateStr || null) : null
    const mapId = modeId === 'daily_challenge'
      ? daily.mapId
      : (opts?.mapId || (modeId === 'twin_siege' ? 'twin-bastion' : (modeId === 'endless_night' ? 'whispering-woods' : 'boot-hill')))
    this.startRun(mapId)
    // Fun modes skip the campaign start boon modal and auto-deploy their starter kit
    this.awaitingStartBoon = false
    this.paused = false
    this.ui.hideStartBoons?.()
    for (const t of [...this.turrets]) {
      t.sprite?.destroy?.()
      t.base?.destroy?.()
      t.badge?.destroy?.()
    }
    this.turrets = []
    this.funMode = modeId
    this.funModeMeta = daily
    this.funScore = 0
    this.funWaveStartMs = Date.now()
    if (modeId === 'boss_rush') {
      this.maxSpots = 6
      this.coins = 220
      this.runWeapons = ['ballista', 'cannon', 'frost', 'tesla', 'rail']
      for (const wid of this.runWeapons) this.weaponLevels[wid] = Math.max(this.weaponLevels[wid] || 1, 3)
      for (const wid of this.runWeapons) this.autoPlaceWeapon(wid, { silent: true })
      this.ui.showBanner?.('BOSS RUSH', '5 TIMED BOSS ROUNDS · FULL STARTER KIT', 'wave')
    } else if (modeId === 'endless_night') {
      this.maxSpots = 8
      this.coins = 240
      this.fx.coinPct = (this.fx.coinPct || 0) + 0.25
      this.runWeapons = ['ballista', 'cannon', 'frost', 'gatling', 'flamer', 'tesla']
      for (const wid of this.runWeapons) this.weaponLevels[wid] = Math.max(this.weaponLevels[wid] || 1, 2)
      for (const wid of this.runWeapons) this.autoPlaceWeapon(wid, { silent: true })
      this.ui.showBanner?.('ENDLESS NIGHT', 'NO DRAFTS · SURVIVE ESCALATING RAIDS', 'wave')
    } else if (modeId === 'twin_siege') {
      this.maxSpots = 6
      this.coins = 220
      this.runWeapons = ['ballista', 'cannon', 'frost', 'tesla']
      for (const wid of this.runWeapons) this.weaponLevels[wid] = Math.max(this.weaponLevels[wid] || 1, 2)
      for (const wid of this.runWeapons) this.autoPlaceWeapon(wid, { silent: true })
      this.ui.showBanner?.('TWIN SIEGE', 'DEFEND BOTH WEST & EAST KEEPS · 5 RAIDS', 'wave')
    } else if (modeId === 'daily_challenge') {
      this.maxSpots = Math.max(3, this.maxSpots + 1)
      this.coins = Math.max(this.coins, 130)
      this.runWeapons = ['ballista', 'cannon', 'frost']
      for (const wid of this.runWeapons) this.weaponLevels[wid] = Math.max(this.weaponLevels[wid] || 1, 1)
      for (const mod of daily.modifiers || []) {
        if (mod.spotDelta) this.maxSpots = Math.max(3, this.maxSpots + mod.spotDelta)
        if (mod.dmgMul) this.fx.damagePct = (this.fx.damagePct || 0) + (mod.dmgMul - 1)
        if (mod.rateMul) this.fx.ratePct = (this.fx.ratePct || 0) + (mod.rateMul - 1)
        if (mod.coinMul) this.fx.coinPct = (this.fx.coinPct || 0) + (mod.coinMul - 1)
      }
      for (const wid of this.runWeapons) this.autoPlaceWeapon(wid, { silent: true })
      const modNames = (daily.modifiers || []).map(m => m.name).join(' + ')
      this.ui.showBanner?.(`DAILY ${daily.dateStr}`, `${daily.mapName.toUpperCase()} · ${modNames}`, 'wave')
    }
    this.selectedWeapon = null
    this.refreshHotbar()
    this.pushHUD()
    this.drawCoverageOverlay()
    this.drawTurretMeta()
  }

  finishFunMode(victory = false) {
    if (!this.funMode) return
    this.endRun(!!victory)
  }

  endRun(victory = false) {
    this.dismissToast()
    // Sound-never-stops fix: kill the horde bed/squeaks the moment the run
    // ends (was: bed kept swelling under the report, even minimised).
    this.sound.stopHorde?.()
    this.raidPhase = null
    this.nearBreachActive = false
    this.slowMoTimer = 0
    this.vibrateKeepFall()
    clearActiveRun()
    this.state = 'report'
    this.awaitingRevive = false
    this.awaitingDraft = false
    this.awaitingEvent = false
    this.paused = false
    this.currentDraft = null
    this.currentEvent = null
    this.ui.hideRewardDraft?.()
    this.ui.hideEventChoice?.()
    const bestPrev = this.save.bestWave[this.baseMap.id] || 0
    const isNewBest = this.wave > bestPrev
    if (isNewBest) this.save.bestWave[this.baseMap.id] = this.wave
    // Track repeated deaths on the same raid for Comeback Mercy bonus
    if (!victory && !this.funMode) {
      this.save.raidFailStreak = this.save.raidFailStreak || {}
      const prevF = this.save.raidFailStreak[this.baseMap.id]
      const failedRaid = Math.max(1, this.wave)
      if (prevF && prevF.raid === failedRaid) {
        prevF.count = (prevF.count || 1) + 1
      } else {
        this.save.raidFailStreak[this.baseMap.id] = { raid: failedRaid, count: 1 }
      }
    }
    const bestRaid = Math.max(bestPrev, this.wave)
    // Roguelike loop: falling always banks scaled Fangs for permanent meta upgrades
    const heatConsolMul = !this.funMode ? (1 + (heatConfig(this.runHeat || 0).fangsPct || 0) / 100) : 1
    const consolation = Math.round(
      (ECONOMY.lossFangsBase + this.wave * ECONOMY.lossFangsPerWave + this.kills * ECONOMY.lossFangsPerKill)
      * (1 + this.fx.metaPct)
      * (this.baseMap.skullBonus || 1)
      * heatConsolMul
    )
    this.metaEarned += consolation
    this.save.meta += consolation
    this.save.stats.kills += this.kills
    this.save.achStats = this.save.achStats || {}
    if ((this.bestStreak || 0) > (this.save.achStats.bestStreak || 0)) {
      this.save.achStats.bestStreak = Math.floor(this.bestStreak)
    }
    const remCoinsDelta = Math.max(0, Math.floor((this.coinsEarned || 0) - (this._coinsTrackedForAch || 0)))
    if (remCoinsDelta > 0) {
      this._coinsTrackedForAch = (this._coinsTrackedForAch || 0) + remCoinsDelta
      this.save.achStats.coinsEarned = (this.save.achStats.coinsEarned || 0) + remCoinsDelta
    }
    let funSummary = null
    if (this.funMode) {
      const modeDef = FUN_MODES.find(m => m.id === this.funMode)
      const finalScore = Math.max(
        10,
        Math.round((this.funScore || 0) + this.kills * 2 + this.wave * 100 + (victory ? Math.round(this.health) * 15 : 0))
      )
      this.funScore = finalScore
      this.save.funModes = this.save.funModes || {}
      const rec = this.save.funModes[this.funMode] || { bestScore: 0, bestWave: 0, wins: 0 }
      const isFunBest = finalScore > (rec.bestScore || 0)
      if (isFunBest) rec.bestScore = finalScore
      if (this.wave > (rec.bestWave || 0)) rec.bestWave = this.wave
      if (victory) rec.wins = (rec.wins || 0) + 1
      if (this.funMode === 'daily_challenge' && this.funModeMeta?.dateStr) {
        rec.lastDate = this.funModeMeta.dateStr
      }
      this.save.funModes[this.funMode] = rec
      const funGems = this.funMode === 'daily_challenge'
        ? (victory ? 5 : (finalScore >= 700 ? 2 : finalScore >= 350 ? 1 : 0))
        : (this.funMode === 'boss_rush' || this.funMode === 'twin_siege')
          ? (victory ? 4 : (finalScore >= 800 ? 2 : finalScore >= 400 ? 1 : 0))
          : Math.min(3, Math.floor(finalScore / 750))
      const funCoins = victory ? (this.funMode === 'daily_challenge' ? 120 : 100) : Math.max(25, Math.min(80, Math.round(finalScore / 15)))
      this.save.gems = (this.save.gems || 0) + funGems
      this.save.bonusRunCoins = (this.save.bonusRunCoins || 0) + funCoins
      funSummary = {
        id: this.funMode,
        name: modeDef?.name || this.funMode,
        score: finalScore,
        bestScore: rec.bestScore,
        isNewBest: isFunBest,
        gems: funGems,
        bonusCoins: funCoins,
        dateStr: this.funModeMeta?.dateStr || null,
      }
    }
    storeSave(this.save)
    this.checkAchievements()
    this.sound.play((victory || (isNewBest && this.wave > 1)) ? 'victory' : 'defeat')
    this.sound.startMusic('menu')
    const nextMeta = nextMetaUnlock(this.save, META_UPGRADES)
    const topLeak = Object.entries(this.leakBy || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || null
    const defeatSuggestion = (() => {
      if (this.wave <= 1) {
        return this.turrets.length < this.maxSpots
          ? `Suggestion: Place all ${this.maxSpots} Ballistas near channel bends and aim them along the road.`
          : 'Suggestion: Aim all 3 Ballistas straight down the central merge channel for maximum pierce.'
      }
      if (this.wave === 2 && this.turrets.length < this.maxSpots) {
        return 'Suggestion: Raid 1 unlocks Cannon + a 4th spot — place your new Cannon at a choke and upgrade Ballista!'
      }
      if (this.coins >= 30) {
        return `Suggestion: You had ${Math.floor(this.coins)} unspent coins — tap UPGRADE between raids to level up your weapons!`
      }
      if (nextMeta?.affordable) {
        return `Suggestion: Visit Meta Shop to unlock ${nextMeta.upgrade.name} (${nextMeta.cost} Fangs) for permanent power.`
      }
      if (topLeak === 'runner') return 'Suggestion: Runners slipped through — upgrade Ballista rate or unlock Frost Spire (Raid 2) to slow them.'
      if (topLeak === 'armored' || topLeak === 'shield') return 'Suggestion: Armored foes soaked bolts — upgrade Siege Cannon or use Burn/Venom weapons.'
      if (topLeak === 'brute' || topLeak === 'boss') return 'Suggestion: Heavy targets breached — focus Cannon + high-level Ballista & time Grave Missile on them.'
      return nextMeta
        ? `Suggestion: Save ${nextMeta.remaining} more Fangs for ${nextMeta.upgrade.name} in Meta Shop.`
        : 'Suggestion: Upgrade core weapons to Lv5 to unlock Drag-Merge tiers and Mastery powers.'
    })()
    this.lastReport = {
      victory: !!victory,
      funMode: funSummary,
      dualKeep: this.isDualKeep(),
      health: Math.max(0, Math.round(this.health)),
      maxHealth: Math.round(this.maxHealth),
      health2: this.isDualKeep() ? Math.max(0, Math.round(this.health2 ?? 0)) : null,
      maxHealth2: this.isDualKeep() ? Math.round(this.maxHealth2 ?? this.maxHealth) : null,
      failedKeepLabel: this.failedKeepLabel || null,
      raid: this.wave,
      waves: this.wave,
      bestRaid,
      isNewBest,
      kills: this.kills,
      coinsEarned: this.coinsEarned,
      metaEarned: this.metaEarned,
      totalFangs: Math.floor(this.save.meta),
      nextUnlock: nextMeta,
      defeatSuggestion,
      mapName: this.map.name,
      layoutName: this.baseMap.layoutName || '',
      leaks: this.leaks || 0,
      bestStreak: this.bestStreak || 0,
      biggestBlastKills: this.biggestBlastKills || 0,
      closestCall: this.closestCallHp != null
        ? `${this.closestCallHp} HP (R${this.closestCallRaid || 1})`
        : (this.wave > 1 ? 'Unscathed' : '—'),
      leakSource: (() => {
        const entries = Object.entries(this.leakBy || {}).sort((a, b) => b[1] - a[1])
        if (!entries.length) return 'No leaks — the Keep fell to a single blow.'
        const label = { normal: 'the plain river', runner: 'fast runners', brute: 'brutes', boss: 'the boss', bomber: 'bombers', armored: 'armored goblins', shield: 'shield goblins', ghost: 'sneaks', necro: 'shamans', healer: 'healers', splitter: 'splitters' }[entries[0][0]] || entries[0][0]
        return `Most Keep damage came from ${label}.`
      })(),
      buildRecap: (() => {
        const counts = {}
        for (const t of this.turrets || []) {
          const name = t.weapon.shortName || t.weapon.name
          const lv = this.weaponLevel(t.weapon.id)
          const key = `${name} Lv${lv}`
          counts[key] = (counts[key] || 0) + 1
        }
        const guns = Object.entries(counts).map(([n, c]) => `${n}×${c}`).join(' · ') || 'No turrets placed'
        const relics = (this.runRelics || []).map(r => r.name).join(' · ')
        const curses = (this.runCurses || []).map(c => c.name).join(' · ')
        const parts = [guns]
        if (relics) parts.push(`Relics: ${relics}`)
        if (curses) parts.push(`Curses: ${curses}`)
        return parts.join(' — ')
      })(),
      mode: 'run',
      runPatron: this.runPatron ? patronById(this.runPatron) : null,
      runKeepsake: this.runKeepsake ? KEEPSAKES.find(k => k.id === this.runKeepsake) || null : null,
      runHeat: this.runHeat || 0,
      heatCfg: heatConfig(this.runHeat || 0),
      runElements: { ...(this.runElements || {}) },
      runPierceBonus: this.runPierceBonus || 0,
      hero: this.hero ? {
        x: Math.round(this.hero.x),
        y: Math.round(this.hero.y),
        hp: Math.round(this.hero.hp),
        maxHp: Math.round(this.hero.maxHp),
        alive: !!this.hero.alive,
        dashing: (this.hero.dashTimer || 0) > 0,
        attacking: (this.hero.slashes?.length || 0) > 0,
        respawnTimer: Math.round((this.hero.respawnTimer || 0) * 10) / 10,
        attackCount: this.hero.attackCount || 0,
        dashCount: this.hero.dashCount || 0,
        heroKills: this.hero.heroKills || 0,
      } : null,
      ballistaPierce: (() => {
        const b = (this.turrets || []).find(t => t.weapon?.id === 'ballista')
        return b ? (b.stats?.pierce || 0) : 0
      })(),
      lastBallistaHits: this._lastBallistaHits || 0,
      maxBallistaHits: this._maxBallistaHits || 0,
      weaponElements: JSON.parse(JSON.stringify(this.weaponElements || {})),
      activeCombos: activeElementCombos(this.runElements, this.weaponElements).map(c => ({
        id: c.id,
        name: c.name,
        color: c.color,
        triggers: this.comboStats?.[c.id] || 0,
        damage: Math.round(this.comboDamage?.[c.id] || 0),
      })),
      runDuos: (this.runDuos || []).map(id => DUO_BOONS.find(d => d.id === id)).filter(Boolean).map(d => ({ id: d.id, name: d.name, color: d.color })),
      hasAffordableMeta: this.canAffordAnyMeta(),
      canDoubleFangs: !this.doubledFangs && this.metaEarned > 0,
      doubledFangs: this.doubledFangs,
    }
    this.ui.showReport(this.lastReport)
    this.pushHUD()
  }

  buyMeta(id) {
    const up = META_UPGRADES.find(u => u.id === id)
    if (!up) return
    const lvl = metaLevel(this.save, id)
    if (lvl >= up.max) return
    const cost = metaCost(up, lvl)
    if (this.save.meta < cost) { this.sound.play('invalid'); this.ui.toast('Not enough skulls'); return }
    this.save.meta -= cost
    this.save.metaLevels[id] = lvl + 1
    this.save.stats.skullsSpent = (this.save.stats.skullsSpent || 0) + cost
    storeSave(this.save)
    this.sound.play('upgrade')
    this.ui.showMeta(this.save, META_UPGRADES)
  }

  serializeActiveRun() {
    if (!this.baseMap) return null
    const turrets = (this.turrets || []).map(t => {
      const mode = t.weapon.aimMode || 'fixed'
      const lx = this.isPortrait ? Math.round(t.y) : Math.round(t.x)
      const ly = this.isPortrait ? Math.round(t.x) : Math.round(t.y)
      const lang = (mode === 'aura' || mode === 'spin')
        ? 0
        : (this.isPortrait ? Math.atan2(Math.cos(t.baseAngle), Math.sin(t.baseAngle)) : t.baseAngle)
      return {
        weaponId: t.weapon.id,
        x: lx,
        y: ly,
        angle: lang,
        level: this.weaponLevel(t.weapon.id),
        mergeTier: clamp(Math.floor(Number(t.mergeTier) || 0), 0, MAX_MERGE_TIER),
        paidCost: Math.max(10, Math.round(Number(t.paidCost) || Number(t.weapon.cost) || 50)),
        invested: 0,
        placedWave: t.placedWave,
      }
    })
    return {
      v: 6,
      savedAt: Date.now(),
      mapId: this.baseMap.id,
      mapName: this.baseMap.name,
      raid: this.wave,
      coins: this.coins,
      coinsEarned: this.coinsEarned,
      metaEarned: this.metaEarned,
      health: this.health,
      maxHealth: this.maxHealth,
      health2: this.isDualKeep() ? this.health2 : null,
      maxHealth2: this.isDualKeep() ? this.maxHealth2 : null,
      kills: this.kills,
      bestStreak: this.bestStreak || 0,
      biggestBlastKills: this.biggestBlastKills || 0,
      closestCallHp: this.closestCallHp,
      closestCallRaid: this.closestCallRaid || 0,
      maxSpots: this.maxSpots,
      runWeapons: [...this.runWeapons],
      weaponLevels: { ...(this.weaponLevels || {}) },
      runAbilities: [...this.runAbilities],
      runRelics: (this.runRelics || []).map(r => r.id),
      runCurses: (this.runCurses || []).map(c => c.id),
      runPatron: this.runPatron || null,
      runKeepsake: this.runKeepsake || null,
      runHeat: this.runHeat || 0,
      runElements: { ...(this.runElements || {}) },
      runPierceBonus: this.runPierceBonus || 0,
      hero: this.hero ? {
        x: Math.round(this.hero.x),
        y: Math.round(this.hero.y),
        hp: Math.round(this.hero.hp),
        maxHp: Math.round(this.hero.maxHp),
        alive: !!this.hero.alive,
        dashing: (this.hero.dashTimer || 0) > 0,
        attacking: (this.hero.slashes?.length || 0) > 0,
        respawnTimer: Math.round((this.hero.respawnTimer || 0) * 10) / 10,
        attackCount: this.hero.attackCount || 0,
        dashCount: this.hero.dashCount || 0,
        heroKills: this.hero.heroKills || 0,
      } : null,
      ballistaPierce: (() => {
        const b = (this.turrets || []).find(t => t.weapon?.id === 'ballista')
        return b ? (b.stats?.pierce || 0) : 0
      })(),
      lastBallistaHits: this._lastBallistaHits || 0,
      maxBallistaHits: this._maxBallistaHits || 0,
      weaponElements: JSON.parse(JSON.stringify(this.weaponElements || {})),
      runDuos: [...(this.runDuos || [])],
      firstDraftDone: !!this.firstDraftDone,
      runBoonFx: { ...(this.runBoonFx || {}) },
      runTypeCapBonus: { ...this.runTypeCapBonus },
      weaponMods: JSON.parse(JSON.stringify(this.weaponMods || {})),
      keepUpgrades: this.keepUpgrades || 0,
      abilityMods: JSON.parse(JSON.stringify(this.abilityMods || {})),
      draftRerollsLeft: this.draftRerollsLeft,
      seenSpotCard: !!this.seenSpotCard,
      supplyUsesLeft: this.supplyUsesLeft,
      reviveUsed: !!this.reviveUsed,
      awaitingStartBoon: !!this.awaitingStartBoon,
      awaitingKeepsake: !!this.awaitingKeepsake,
      awaitingDoors: !!this.awaitingDoors,
      pendingRewardType: this.pendingRewardType || null,
      pendingDoorPatronId: this.pendingDoorPatronId || null,
      rewardPicksRemaining: Math.max(0, Number(this.rewardPicksRemaining) || 0),
      rewardPicksTotal: Math.max(0, Number(this.rewardPicksTotal) || 0),
      lastPickedRewardType: this.lastPickedRewardType || null,
      lastClearPerfect: !!this.lastClearPerfect,
      awaitingDraft: !!this.awaitingDraft,
      currentDraft: this.awaitingDraft ? JSON.parse(JSON.stringify(this.currentDraft || null)) : null,
      prevDraftIds: [...(this.prevDraftIds || [])],
      awaitingEvent: !!this.awaitingEvent,
      currentEvent: this.awaitingEvent ? JSON.parse(JSON.stringify(this.currentEvent || null)) : null,
      lastEventId: this.lastEventId || null,
      nextRaidMod: this.nextRaidMod ? { ...this.nextRaidMod } : null,
      eventShownForWave: this._eventShownForWave || 0,
      turrets,
    }
  }

  persistActiveRun() {
    if (this.demoMode || this.state !== 'build' || !this.baseMap) return
    const payload = this.serializeActiveRun()
    if (payload) saveActiveRun(payload)
  }

  resumeSavedRun() {
    const saved = loadActiveRun()
    if (!saved || !saved.mapId) return false
    const baseMap = MAPS.find(m => m.id === saved.mapId)
    if (!baseMap) {
      clearActiveRun()
      return false
    }
    this.mode = 'run'
    this.runRelics = (saved.runRelics || []).map(id => RELICS.find(r => r.id === id)).filter(Boolean)
    this.runCurses = (saved.runCurses || []).map(id => CURSED_CARDS.find(c => c.id === id)).filter(Boolean)
    this.runWeapons = Array.isArray(saved.runWeapons) && saved.runWeapons.length ? [...saved.runWeapons] : [...RUN_CONFIG.startWeapons]
    // Migrate weapon levels safely: v2 uses saved.weaponLevels; legacy v1 approximates from turret levels + runUpgrades.
    const migratedLevels = {}
    for (const wid of this.runWeapons) migratedLevels[wid] = 1
    if (saved.weaponLevels && typeof saved.weaponLevels === 'object') {
      for (const [wid, lv] of Object.entries(saved.weaponLevels)) {
        migratedLevels[wid] = clamp(Math.floor(Number(lv)) || 1, 1, MAX_WEAPON_LEVEL)
      }
    } else {
      for (const st of Array.isArray(saved.turrets) ? saved.turrets : []) {
        if (!st?.weaponId) continue
        const oldLv = Math.max(1, Math.floor(Number(st.level) || 1)) + (st.spec ? 1 : 0)
        migratedLevels[st.weaponId] = Math.max(migratedLevels[st.weaponId] || 1, oldLv)
      }
      if (saved.runUpgrades && typeof saved.runUpgrades === 'object') {
        for (const [wid, ru] of Object.entries(saved.runUpgrades)) {
          if (!ru || typeof ru !== 'object') continue
          const bonus = Math.floor(((Number(ru.dmg) || 0) + (Number(ru.rate) || 0) + (Number(ru.range) || 0)) / 3)
          migratedLevels[wid] = clamp((migratedLevels[wid] || 1) + bonus, 1, MAX_WEAPON_LEVEL)
        }
      }
    }
    this.weaponLevels = migratedLevels
    this.runPatron = saved.runPatron || null
    this.runKeepsake = saved.runKeepsake || null
    this.runHeat = clamp(Math.floor(Number(saved.runHeat) || 0), 0, HEAT_LEVELS.length - 1)
    this.runElements = saved.runElements && typeof saved.runElements === 'object' ? { ...saved.runElements } : {}
    this.runPierceBonus = Math.max(0, Number(saved.runPierceBonus) || 0)
    this.weaponElements = saved.weaponElements && typeof saved.weaponElements === 'object' ? JSON.parse(JSON.stringify(saved.weaponElements)) : {}
    this.runDuos = Array.isArray(saved.runDuos) ? [...saved.runDuos] : []
    this.firstDraftDone = !!saved.firstDraftDone
    this.runBoonFx = saved.runBoonFx && typeof saved.runBoonFx === 'object' ? { ...saved.runBoonFx } : {}
    this.comboDamage = {}
    this.recomputeFx()
    this.runAbilities = Array.isArray(saved.runAbilities) ? [...saved.runAbilities] : [...RUN_CONFIG.startAbilities]
    this.maxSpots = clamp(Number(saved.maxSpots) || RUN_CONFIG.startSpots, 1, RUN_CONFIG.maxSpotsCap)
    this.runTypeCapBonus = saved.runTypeCapBonus && typeof saved.runTypeCapBonus === 'object' ? { ...saved.runTypeCapBonus } : {}
    this.weaponMods = saved.weaponMods ? JSON.parse(JSON.stringify(saved.weaponMods)) : {}
    this.keepUpgrades = Math.max(0, Number(saved.keepUpgrades) || 0)
    this.abilityMods = saved.abilityMods ? JSON.parse(JSON.stringify(saved.abilityMods)) : {}
    this.draftRerollsLeft = Math.max(0, Number(saved.draftRerollsLeft) || 0)
    this.seenSpotCard = !!saved.seenSpotCard
    this.supplyUsesLeft = Math.max(0, Number(saved.supplyUsesLeft) || 0)
    this.reviveUsed = !!saved.reviveUsed
    this.doubledFangs = false
    this.awaitingRevive = false
    this.awaitingStartBoon = false
    this.awaitingKeepsake = false
    this.awaitingDoors = false
    this.pendingRewardType = saved.pendingRewardType || null
    this.pendingDoorPatronId = saved.pendingDoorPatronId || null
    this.rewardPicksRemaining = Math.max(0, Number(saved.rewardPicksRemaining) || 0)
    this.rewardPicksTotal = Math.max(0, Number(saved.rewardPicksTotal) || 0)
    this.lastPickedRewardType = saved.lastPickedRewardType || null
    this.lastClearPerfect = !!saved.lastClearPerfect
    this.awaitingDraft = false
    this.currentDraft = null
    this.awaitingEvent = false
    this.currentEvent = null
    this.lastEventId = saved.lastEventId || null
    this.nextRaidMod = saved.nextRaidMod ? { ...saved.nextRaidMod } : null
    this.pendingUnlockToast = null
    this._eventShownForWave = Math.max(0, Number(saved.eventShownForWave) || 0)
    this.prevDraftIds = Array.isArray(saved.prevDraftIds) ? [...saved.prevDraftIds] : []
    this.lastReport = null
    this.coins = Number.isFinite(Number(saved.coins)) ? Number(saved.coins) : baseMap.startCoins
    this.coinsEarned = Number(saved.coinsEarned) || 0
    this.metaEarned = Number(saved.metaEarned) || 0
    // Migrate pre-100HP saves: scale keep HP up to the 100 base.
    const savedMax = Number(saved.maxHealth) || baseMap.health
    this.maxHealth = Math.max(100 + this.keepUpgrades * 10, Math.round(savedMax))
    const hpFrac = savedMax > 0 ? clamp((Number(saved.health) || savedMax) / savedMax, 0.01, 1) : 1
    this.health = clamp(Math.round(this.maxHealth * hpFrac), 1, this.maxHealth)
    this.maxHealth2 = Number(saved.maxHealth2) || this.maxHealth
    this.health2 = saved.health2 != null ? clamp(Math.round(Number(saved.health2)), 1, this.maxHealth2) : this.maxHealth2
    this.kills = Math.max(0, Number(saved.kills) || 0)
    this.bestStreak = Math.max(0, Number(saved.bestStreak) || 0)
    this.biggestBlastKills = Math.max(0, Number(saved.biggestBlastKills) || 0)
    this.closestCallHp = saved.closestCallHp != null ? Number(saved.closestCallHp) : null
    this.closestCallRaid = Math.max(0, Number(saved.closestCallRaid) || 0)
    this.syncKillMilestoneCursor()
    this.raidPhase = null
    this.recentLeakCount = 0
    this.recentLeakTimer = 0
    this.slowMoTimer = 0
    this.slowMoCd = 0
    this.heartbeatTimer = 0
    this.nearBreachActive = false
    this.wave = Math.max(0, Number(saved.raid) || 0)
    this.waveTotal = 0
    this.streak = 0
    this.streakTimer = 0
    this.lowHpWarned = false
    this.spawnLeft = 0
    this.spawnTimer = 0
    this.time = 0
    this.bridgeTimer = undefined

    this.clearBattlefield()
    this.ensureMapTexture(baseMap, this.detectPortrait())
    this.rebuildSplines()
    this.state = 'build'
    this.paused = false
    this.speed = clamp(Number(this.save.settings?.speed) || 1, 1, 3)
    this.mechanicTimer = this.map.mechanic?.interval || 12
    this.abilityCd = {}
    for (const a of ABILITIES) this.abilityCd[a.id] = 0

    for (const st of Array.isArray(saved.turrets) ? saved.turrets : []) {
      const w = WEAPONS.find(x => x.id === st.weaponId)
      if (!w || !this.scene) continue
      const mode = w.aimMode || 'fixed'
      const px = this.isPortrait ? Math.round(st.y) : Math.round(st.x)
      const py = this.isPortrait ? Math.round(st.x) : Math.round(st.y)
      const rawAng = Number(st.angle) || 0
      const baseAngle = (mode === 'aura' || mode === 'spin')
        ? 0
        : (this.isPortrait ? Math.atan2(Math.cos(rawAng), Math.sin(rawAng)) : rawAng)
      const mTier = clamp(Math.floor(Number(st.mergeTier) || 0), 0, MAX_MERGE_TIER)
      const texKey = ensureTurretTierTexture(this.scene, w, mTier)
      const sprite = this.scene.add.image(px, py, texKey).setDepth(6).setRotation(baseAngle)
      this.turretLayer.add(sprite)
      const turret = {
        weapon: w,
        level: this.weaponLevel(w.id),
        mergeTier: mTier,
        spec: null,
        x: px,
        y: py,
        sprite,
        baseAngle,
        angle: baseAngle,
        phase: Math.random() * Math.PI * 2,
        cooldown: Math.random() * 0.2,
        uniqueCd: null,
        uniqueTelegraph: 0,
        paidCost: Math.max(10, Math.round(Number(st.paidCost) || Number(w.cost) || 50)),
        invested: 0,
        placedWave: Number.isFinite(Number(st.placedWave)) ? Number(st.placedWave) : this.wave,
        stats: null,
        recoil: 0,
      }
      turret.stats = this.computeStats(turret)
      sprite.setScale(this.turretBaseScale(turret))
      this.applyTurretMilestoneTint(turret)
      this.turrets.push(turret)
    }

    this.ui.hideScreens()
    this.ui.hideRewardDraft?.()
    this.setupMechanic()
    this.ui.showHUD()
    this.refreshHotbar()
    this.refreshAbilities()
    this.ui.setHint('')
    this.pushHUD()

    if (this.scene?.cameras?.main) {
      const cam = this.scene.cameras.main
      cam.setZoom(this.idealStartZoom())
      const dc = this.defaultCenter()
      cam.centerOn(dc.x, dc.y)
      this.clampCamera()
    }
    this.spawnExitGlow()
    this.minimapOpen = false
    this.ui.setMinimapOpen?.(false)
    this.ui.setAutoAbilities?.(this.autoAbilities)

    if (this.turrets.length === 0) {
      this.ensureStarterWeapons(3)
    }

    this.sound.startMusic('menu')
    this.drawCoverageOverlay()
    this.drawTurretMeta()
    this.drawMinimap()

    if (saved.awaitingStartBoon) {
      this.openStartBoons()
    } else if (saved.awaitingKeepsake) {
      this.openKeepsakeChoice()
    } else if (saved.awaitingDoors) {
      if (this.rewardPicksRemaining <= 0) {
        this.rewardPicksRemaining = 1
        this.rewardPicksTotal = Math.max(1, this.rewardPicksTotal || 1)
      }
      this.openRewardDoors()
    } else if (saved.awaitingDraft) {
      if (this.rewardPicksRemaining <= 0) {
        this.rewardPicksRemaining = 1
        this.rewardPicksTotal = Math.max(1, this.rewardPicksTotal || 1)
      }
      if (Array.isArray(saved.currentDraft) && saved.currentDraft.length) {
        this.currentDraft = JSON.parse(JSON.stringify(saved.currentDraft))
        this.awaitingDraft = true
        this.paused = true
        const skipFangs = 8 + this.wave * 3
        const totalPicks = Math.max(1, this.rewardPicksTotal || 1)
        const pickIndex = Math.max(1, Math.min(totalPicks, totalPicks - this.rewardPicksRemaining + 1))
        this.ui.showRewardDraft?.({
          raid: this.wave,
          rewardType: this.pendingRewardType || 'weapon',
          choices: this.currentDraft,
          rerollsLeft: this.draftRerollsLeft,
          gemRerollCost: GEM_SINKS.draftRerollCost,
          gems: Math.floor(Number(this.save?.gems) || 0),
          skipFangs,
          perfectClear: !!this.lastClearPerfect,
          pickIndex,
          totalPicks,
        })
      } else {
        this.openRewardDoors()
      }
    } else if (saved.awaitingEvent && saved.currentEvent) {
      this.currentEvent = JSON.parse(JSON.stringify(saved.currentEvent))
      this.awaitingEvent = true
      this.paused = true
      this.ui.showEventChoice?.(this.currentEvent)
    }
    return true
  }

  discardSavedRun() {
    clearActiveRun()
    this.showTitle()
    this.ui.toast('Saved run cleared')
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
    const fromUi = (p) => !!(p?.event?.target && p.event.target !== scene.game.canvas)
    scene.input.on('pointerdown', (p) => {
      if (fromUi(p)) return
      this.unlockAudio()
      if (this.state === 'escape') {
        this.escape.onPointerDown(p)
        return
      }
      this.pointers.set(p.id, { x: p.x, y: p.y })
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()]
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: scene.cameras.main.zoom }
        this.drag = null
        this.aimDragging = null
        return
      }
      if (this.state === 'build' && p.button !== 2) {
        // Check if dragging the rotary dial handle of a selected directional turret
        if (this.selectedTurret && !this.selectedWeapon) {
          const mode = this.selectedTurret.weapon.aimMode || 'fixed'
          if (mode === 'fixed' || mode === 'sweep') {
            const hp = this.aimHandlePos(this.selectedTurret.x, this.selectedTurret.y, this.selectedTurret.baseAngle, this.selectedTurret.stats?.range || 300)
            if (dist2(p.worldX, p.worldY, hp.x, hp.y) < 52 ** 2) {
              this.aimDragging = { kind: 'turret', sx: p.x, sy: p.y, moved: false, lastTickAngle: this.selectedTurret.baseAngle }
              this.drag = null
              return
            }
          }
        }
        // When a turret is being moved, dragging the aim dial rotates its pending aim!
        if (this.movingTurret && this.movePending) {
          const mode = this.movingTurret.weapon.aimMode || 'fixed'
          if (mode === 'fixed' || mode === 'sweep') {
            const hp = this.aimHandlePos(this.movePending.x, this.movePending.y, this.movePending.angle, this.movingTurret.stats?.range || 300)
            if (dist2(p.worldX, p.worldY, hp.x, hp.y) < 56 ** 2) {
              this.aimDragging = { kind: 'move', sx: p.x, sy: p.y, moved: false, lastTickAngle: this.movePending.angle }
              this.drag = null
              return
            }
          }
        }
        // When a turret is pending on a pad, dragging anywhere rotates it directly!
        if (this.pendingPlace) {
          this.aimDragging = { kind: 'pending', sx: p.x, sy: p.y, moved: false, lastTickAngle: this.pendingPlace.angle }
          this.drag = null
          return
        }
        // Touch-friendly Drag-and-Merge: press & drag any placed turret onto another of the same type
        if (!this.selectedWeapon && !this.movingTurret && !this.mergeSelectSource) {
          const hitTurret = this.turrets.find(t => dist2(p.worldX, p.worldY, t.x, t.y) < 42 ** 2)
          if (hitTurret) {
            this.mergeDrag = {
              source: hitTurret, sx: p.x, sy: p.y, active: false,
              worldX: p.worldX, worldY: p.worldY, hoverTarget: null,
            }
            this.drag = null
            return
          }
        }
      }
      this.drag = { sx: p.x, sy: p.y, camX: scene.cameras.main.scrollX, camY: scene.cameras.main.scrollY, moved: false, button: p.button }
    })
    scene.input.on('pointermove', (p) => {
      if (this.state === 'escape') {
        this.escape.onPointerMove(p)
        return
      }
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
      if (this.mergeDrag && p.isDown) {
        const md = this.mergeDrag
        md.worldX = p.worldX
        md.worldY = p.worldY
        if (!md.active && Math.hypot(p.x - md.sx, p.y - md.sy) > 14) {
          md.active = true
          if (this.selectedTurret) {
            this.selectedTurret = null
            this.ui.hideTurretPanel()
          }
          if (md.source?.sprite?.active) md.source.sprite.setAlpha(0.35)
          this.sound.play('click')
        }
        if (md.active) {
          this.updateMergeDragVisual(p.worldX, p.worldY)
        }
        return
      }
      if (this.aimDragging && p.isDown) {
        const dx = p.x - this.aimDragging.sx, dy = p.y - this.aimDragging.sy
        if (Math.hypot(dx, dy) > 8) this.aimDragging.moved = true
        if (this.aimDragging.moved) {
          const target = this.aimDragging.kind === 'pending'
            ? this.pendingPlace
            : this.aimDragging.kind === 'move'
              ? this.movePending
              : this.selectedTurret
          if (target) {
            const ang = Math.atan2(p.worldY - target.y, p.worldX - target.x)
            if (this.aimDragging.kind === 'pending' || this.aimDragging.kind === 'move') {
              target.angle = ang
              this.ghostAngle = ang
              this.ghostAngleManual = true
            } else {
              target.baseAngle = ang
              target.angle = ang
              target.sprite.setRotation(ang)
              this.drawCoverageOverlay()
            }
            const delta = Math.abs(angleLerp(0, ang - this.aimDragging.lastTickAngle, 1))
            if (delta > 0.24) {
              this.aimDragging.lastTickAngle = ang
              if (this.time - this.lastAimTick > 0.045) {
                this.lastAimTick = this.time
                this.sound.play('rotate')
              }
            }
            this.updateGhost(p)
          }
        }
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
      if (this.state === 'escape') {
        this.escape.onPointerUp(p)
        return
      }
      if (this.minimapDragging) { this.minimapDragging = false; return }
      this.pointers.delete(p.id)
      if (this.pointers.size < 2) this.pinch = null
      if (fromUi(p)) {
        const endedTurretDrag = this.aimDragging?.kind === 'turret' && this.aimDragging.moved
        this.aimDragging = null
        this.drag = null
        if (endedTurretDrag) { this.saveMapLayout(); this.persistActiveRun() }
        return
      }
      if (this.mergeDrag) {
        const md = this.mergeDrag
        this.mergeDrag = null
        if (md.source?.sprite?.active) md.source.sprite.setAlpha(1)
        if (this.ghost) this.ghost.setVisible(false)
        this.ghostGfx?.clear()
        if (!md.active) {
          this.selectTurret(md.source)
          return
        }
        const dropTarget = this.findMergeDropTarget(md.source, p.worldX, p.worldY)
        this.ui.setHint('')
        if (dropTarget) {
          this.mergeTurrets(md.source, dropTarget)
        } else {
          // Dropped elsewhere: weapon cleanly returns to its slot
          this.drawCoverageOverlay()
          this.drawTurretMeta()
        }
        return
      }
      if (this.aimDragging) {
        const wasDrag = this.aimDragging.moved
        const kind = this.aimDragging.kind
        this.aimDragging = null
        if (wasDrag && kind === 'turret') {
          this.saveMapLayout()
          this.persistActiveRun()
          this._markGuidedAimDone()
        }
        if (!wasDrag && (kind === 'pending' || kind === 'move')) this.handleTap(p)
        return
      }
      if (!this.drag) return
      const wasDrag = this.drag.moved
      const button = this.drag.button
      this.drag = null
      if (wasDrag) return
      if (button === 2) {
        if (this.pendingPlace) this.cancelPendingPlacement()
        else { this.selectWeapon(null, true); this.selectTurret(null) }
        return
      }
      this.handleTap(p)
    })
    scene.input.on('wheel', (p, _o, _dx, dy) => {
      if (this.state === 'build' || this.state === 'battle') {
        if (this.pendingPlace) {
          this.rotateAim(dy > 0 ? 1 : -1)
        } else if (this.selectedWeapon && p.event && p.event.shiftKey) {
          this.rotateAim(dy > 0 ? 1 : -1)
        } else {
          this.setZoom(scene.cameras.main.zoom * (dy > 0 ? 0.9 : 1.1))
        }
      }
    })
    scene.input.keyboard.on('keydown', (ev) => {
      if (this.state === 'escape') {
        this.escape.onKey(ev.key, true)
        return
      }
      if (this.state === 'menu' || this.state === 'report') return
      const k = ev.key.toLowerCase()
      if (k === 'w' || k === 'arrowup') { this.heroKeys.up = true; return }
      if (k === 's' || k === 'arrowdown') { this.heroKeys.down = true; return }
      if (k === 'a' || k === 'arrowleft') { this.heroKeys.left = true; return }
      if (k === 'd' || k === 'arrowright') { this.heroKeys.right = true; return }
      if (k === 'j') { this.heroAttackHeld = true; this.triggerHeroAttack(); return }
      if (k === 'k' || k === 'shift') { this.triggerHeroDash(); return }
      if (k >= '1' && k <= '8') {
        const list = (this.visibleHotbarWeapons && this.visibleHotbarWeapons.length)
          ? this.visibleHotbarWeapons
          : (this.hotbarWeapons || WEAPONS)
        const w = list[Number(k) - 1]
        if (w) this.selectWeapon(w.id)
      } else if (k === 'enter' && (this.pendingPlace || this.movingTurret)) {
        ev.preventDefault()
        if (this.movingTurret) this.confirmMoveTurret()
        else this.confirmPendingPlacement()
      } else if (k === ' ') {
        ev.preventDefault()
        if (this.movingTurret) this.confirmMoveTurret()
        else if (this.pendingPlace) this.confirmPendingPlacement()
        else if (this.state === 'battle') this.triggerHeroDash()
        else this.startWave()
      } else if (k === 'escape') {
        if (this.mergeSelectSource) { this.cancelMergeSelect() }
        else if (this.movingTurret) this.cancelMoveTurret()
        else if (this.pendingPlace) this.cancelPendingPlacement()
        else if (this.selectedWeapon) this.selectWeapon(null, true)
        else if (this.state === 'build' || this.state === 'battle') {
          this.paused = !this.paused
          if (this.paused) { this.sound.stopHorde?.(); this.ui.showPause() } else this.ui.hidePause()
        }
      } else if (k === 'q') this.rotateAim(-1)
      else if (k === 'e') this.rotateAim(1)
      else if (k === 'f') this.flipAim()
      else if (k === 'r' && this.state === 'build') this.snapAimToLane()
    })
    scene.input.keyboard.on('keyup', (ev) => {
      if (this.state === 'escape') { this.escape.onKey(ev.key, false); return }
      const k = ev.key.toLowerCase()
      if (k === 'w' || k === 'arrowup') this.heroKeys.up = false
      else if (k === 's' || k === 'arrowdown') this.heroKeys.down = false
      else if (k === 'a' || k === 'arrowleft') this.heroKeys.left = false
      else if (k === 'd' || k === 'arrowright') this.heroKeys.right = false
      else if (k === 'j') this.heroAttackHeld = false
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
    const { top: topMargin, bottom: bottomMargin } = this.hudInsetsWorld()
    const cx = halfW * 2 >= this.worldW ? this.worldW / 2 : clamp(cam.midPoint.x, halfW, this.worldW - halfW)
    const minY = halfH - topMargin
    const maxY = this.worldH + bottomMargin - halfH
    const cy = maxY <= minY
      ? (this.worldH + bottomMargin - topMargin) / 2
      : clamp(cam.midPoint.y, minY, maxY)
    cam.centerOn(cx, cy)
    this.syncTurretPanelAnchor()
  }

  syncTurretPanelAnchor() {
    if (!this.selectedTurret || !this.ui?.setTurretPanelAnchor) return
    const sp = this.worldToClient(this.selectedTurret.x, this.selectedTurret.y)
    const vh = typeof window !== 'undefined' ? (window.innerHeight || 844) : 844
    const anchorTop = !!(sp && sp.y >= vh * 0.54)
    this.ui.setTurretPanelAnchor(anchorTop)
  }

  handleTap(p) {
    const wx = p.worldX, wy = p.worldY
    if (this.state === 'battle' && this.armedAbility) {
      this.fireAbility(this.armedAbility, wx, wy)
      return
    }
    if (this.state !== 'build') return
    if (this.mergeSelectSource) {
      const src = this.mergeSelectSource
      const hit = this.turrets.find(t => t !== src && dist2(wx, wy, t.x, t.y) < 52 ** 2)
      if (!hit) {
        this.cancelMergeSelect()
        return
      }
      this.cancelMergeSelect(true)
      this.mergeTurrets(src, hit)
      return
    }
    if (this.movingTurret) {
      const t = this.movingTurret
      const mp = this.movePending || { x: t.x, y: t.y, angle: t.baseAngle || 0 }
      const mode = t.weapon.aimMode || 'fixed'
      const directed = mode === 'fixed' || mode === 'sweep'
      if (this.placementValidAt(wx, wy, t)) {
        mp.x = wx
        mp.y = wy
        if (directed) {
          const near = this.nearestRoutePoint(wx, wy)
          mp.angle = Math.atan2(near.y - wy, near.x - wx)
          this.ghostAngle = mp.angle
          this.ghostAngleManual = true
        }
        this.movePending = mp
        this.sound.play('click')
        this.updateGhost(null)
        this.syncPlacingUI()
      } else if (directed && this.movePending) {
        // Tapping outside mesa aims the pending moved turret toward the tap
        this.movePending.angle = Math.atan2(wy - mp.y, wx - mp.x)
        this.ghostAngle = this.movePending.angle
        this.ghostAngleManual = true
        this.sound.play('rotate')
        this.updateGhost(null)
      } else {
        this.sound.play('invalid')
        this.ui.toast('Move onto a mesa top — not channel or cliff')
      }
      return
    }
    if (this.pendingPlace) {
      const pp = this.pendingPlace
      // Tapping the pending turret confirms placement immediately
      if (dist2(wx, wy, pp.x, pp.y) < 52 ** 2) {
        this.confirmPendingPlacement()
        return
      }
      // Tapping another valid mesa-top point relocates the pending turret
      if (this.placementValidAt(wx, wy)) {
        this.startPendingPlacement({ x: wx, y: wy }, pp.weapon)
        return
      }
      // Otherwise tapping elsewhere points the pending turret straight toward your tap!
      pp.angle = Math.atan2(wy - pp.y, wx - pp.x)
      this.ghostAngle = pp.angle
      this.ghostAngleManual = true
      this.sound.play('rotate')
      this.updateGhost(p)
      return
    }
    // tap existing turret -> panel
    const t = this.turrets.find(t => dist2(wx, wy, t.x, t.y) < 42 ** 2)
    if (t && !this.selectedWeapon) { this.selectTurret(t); return }
    if (this.selectedWeapon && this.isTrapId(this.selectedWeapon)) { this.digPit(wx, wy); return }
    if (this.selectedWeapon) {
      if (t) { this.selectTurret(t); return }
      const w = WEAPONS.find(x => x.id === this.selectedWeapon)
      const mode = w?.aimMode || 'fixed'
      if (w && (mode === 'fixed' || mode === 'sweep')) {
        if (this.turrets.length >= this.maxSpots) {
          this.sound.play('invalid')
          this.ui.toast(`All ${this.maxSpots} weapon spots used — draft +Spot!`)
          return
        }
        if (!this.placementValidAt(wx, wy)) {
          this.sound.play('invalid')
          this.ui.toast('Place on a mesa top — not channel or cliff')
          this.shake(90, 0.0022)
          return
        }
        const placed = this.weaponCounts()[w.id] || 0
        const cap = this.weaponCap(w)
        if (placed >= cap) {
          this.sound.play('invalid')
          this.ui.toast(`${w.name} cap reached (${placed}/${cap}) — draft +Cap!`)
          return
        }
        this.startPendingPlacement({ x: wx, y: wy }, w)
        return
      }
      this.tryPlace(wx, wy)
    } else if (!t) {
      this.selectTurret(null)
    }
  }

  startPendingPlacement(pad, w) {
    const near = this.nearestRoutePoint(pad.x, pad.y)
    const angle = Math.atan2(near.y - pad.y, near.x - pad.x)
    const cost = this.weaponPlacementCost(w)
    this.pendingPlace = { weapon: w, x: pad.x, y: pad.y, angle, cost }
    this.ghostAngle = angle
    this.ghostAngleManual = true
    this.ui.setPendingAim?.(true, { mode: 'place', cost, canAim: true })
    this.syncPlacingUI()
    this.ui.setHint(`${cost}c · Drag to aim · Tap turret or ✓ PLACE`)
    this.sound.play('click')
    this.drawCoverageOverlay()
    this.updateGhost(null)
  }

  confirmPendingPlacement() {
    const pp = this.pendingPlace
    if (!pp) return false
    this.pendingPlace = null
    this.aimDragging = null
    this.ui.setPendingAim?.(false)
    this.selectedWeapon = pp.weapon.id
    const ok = this.tryPlace(pp.x, pp.y, pp.angle)
    this.selectWeapon(null, true)
    this.updateGhost(null)
    return ok
  }

  cancelPendingPlacement() {
    if (!this.pendingPlace) return
    this.pendingPlace = null
    this.aimDragging = null
    this.ui.setPendingAim?.(false)
    const w = this.selectedWeapon ? WEAPONS.find(x => x.id === this.selectedWeapon) : null
    const cost = w ? this.weaponPlacementCost(w) : 0
    this.ui.setHint(w ? `Tap any mesa top to place (${cost}c)` : '')
    this.syncPlacingUI()
    this.sound.play('click')
    this.drawCoverageOverlay()
    this.updateGhost(null)
  }

  // ---------- Drag-and-Merge & Tap-Select Merge (Build Phase Only) ----------

  checkMerge(source, target) {
    return canMergeTurrets(source, target, this.weaponLevels)
  }

  findMergeDropTarget(source, wx, wy, maxRadius = 56) {
    let best = null, bestD = maxRadius * maxRadius
    for (const t of this.turrets) {
      if (t === source) continue
      const d = dist2(wx, wy, t.x, t.y)
      if (d < bestD) { bestD = d; best = t }
    }
    return best
  }

  drawMergeTargetRings(source, hoverTarget = null) {
    if (!this.ghostGfx || !source) return
    const g = this.ghostGfx
    g.clear()
    // Source anchor dashed-style dim ring
    g.lineStyle(2.2, 0xf2cf6c, 0.55)
    g.strokeCircle(source.x, source.y, 26)
    for (const t of this.turrets) {
      if (t === source) continue
      const res = this.checkMerge(source, t)
      const isHover = t === hoverTarget
      if (res.ok) {
        const r = isHover ? 34 : 29
        g.fillStyle(0x57c95e, isHover ? 0.28 : 0.16)
        g.fillCircle(t.x, t.y, r)
        g.lineStyle(isHover ? 4.5 : 3.2, 0x6ce872, isHover ? 1 : 0.92)
        g.strokeCircle(t.x, t.y, r)
        g.lineStyle(2, 0xd8ffd8, isHover ? 0.9 : 0.5)
        g.strokeCircle(t.x, t.y, r + 5)
      } else {
        g.fillStyle(0xb8382a, isHover ? 0.22 : 0.10)
        g.fillCircle(t.x, t.y, 25)
        g.lineStyle(isHover ? 3.2 : 2, 0xd94e38, isHover ? 0.92 : 0.52)
        g.strokeCircle(t.x, t.y, 25)
      }
    }
  }

  updateMergeDragVisual(wx, wy) {
    const md = this.mergeDrag
    if (!md || !md.source) return
    const src = md.source
    const hover = this.findMergeDropTarget(src, wx, wy, 56)
    md.hoverTarget = hover
    this.drawMergeTargetRings(src, hover)
    // Ghost follows pointer/finger
    const texKey = ensureTurretTierTexture(this.scene, src.weapon, src.mergeTier || 0)
    const mode = src.weapon.aimMode || 'fixed'
    const hoverCheck = hover ? this.checkMerge(src, hover) : null
    const tint = hover ? (hoverCheck.ok ? 0xb8ffb0 : 0xff7a68) : 0xfff4d4
    this.ghost
      .setTexture(texKey)
      .setPosition(wx, wy)
      .setVisible(true)
      .setScale(this.turretBaseScale(src) * 1.12)
      .setRotation((mode === 'aura' || mode === 'spin') ? 0 : (src.baseAngle || 0))
      .setTint(tint)
      .setAlpha(0.92)
    // Line connecting source slot to dragged ghost
    this.ghostGfx.lineStyle(2.5, hoverCheck?.ok ? 0x6ce872 : 0xf2cf6c, 0.72)
    this.ghostGfx.beginPath()
    this.ghostGfx.moveTo(src.x, src.y)
    this.ghostGfx.lineTo(wx, wy)
    this.ghostGfx.strokePath()
    if (hover) {
      if (hoverCheck.ok) {
        const nextRoman = mergeTierInfo(hoverCheck.nextTier).roman
        const pat = mergePatternFor(src.weapon, hoverCheck.nextTier)
        const mCost = mergeCost(src.weapon, hoverCheck.nextTier)
        const affordTag = Math.floor(this.coins) >= mCost ? `${mCost}c` : `Need ${mCost}c`
        this.ui.setHint(`Drop to Merge → ${src.weapon.shortName || src.weapon.name} ${nextRoman} (${pat}) · ${affordTag}`)
      } else {
        this.ui.setHint(`Cannot merge: ${hoverCheck.reason}`)
      }
    } else {
      const lv = this.weaponLevel(src.weapon.id)
      this.ui.setHint(lv < MERGE_MIN_LEVEL
        ? `Need Lv${MERGE_MIN_LEVEL} to merge (currently Lv${lv})`
        : `Drop on another ${src.weapon.shortName || src.weapon.name} to merge (max ${MAX_MERGE_TIER})`)
    }
  }

  /** QA / preview helper: display drag-merge highlight state for a source turret. */
  previewMergeHighlights(sourceTurret, wx = null, wy = null) {
    if (this.state !== 'build' || !sourceTurret) return false
    this.closeBuildOverlays('mergeDrag')
    const px = wx ?? (sourceTurret.x + 56)
    const py = wy ?? (sourceTurret.y - 32)
    this.mergeDrag = {
      source: sourceTurret, sx: sourceTurret.x, sy: sourceTurret.y,
      active: true, worldX: px, worldY: py, hoverTarget: null,
    }
    if (sourceTurret.sprite?.active) sourceTurret.sprite.setAlpha(0.35)
    this.updateMergeDragVisual(px, py)
    return true
  }

  clearMergePreview() {
    if (!this.mergeDrag) return
    if (this.mergeDrag.source?.sprite?.active) this.mergeDrag.source.sprite.setAlpha(1)
    this.mergeDrag = null
    if (this.ghost) this.ghost.setVisible(false)
    this.ghostGfx?.clear()
    this.ui.setHint('')
    this.drawCoverageOverlay()
  }

  startMergeSelect() {
    const t = this.selectedTurret
    if (!t || this.state !== 'build') return false
    const lv = this.weaponLevel(t.weapon.id)
    if (lv < MERGE_MIN_LEVEL) {
      this.sound.play('invalid')
      this.ui.toast(`Need Lv${MERGE_MIN_LEVEL}`)
      return false
    }
    if ((t.mergeTier || 0) >= MAX_MERGE_TIER) {
      this.sound.play('invalid')
      this.ui.toast(`Max merges (${MAX_MERGE_TIER})`)
      return false
    }
    const validTargets = this.turrets.filter(other => other !== t && this.checkMerge(t, other).ok)
    if (!validTargets.length) {
      this.sound.play('invalid')
      this.ui.toast(`Need same weapon (${t.weapon.shortName || t.weapon.name})`)
      return false
    }
    this.closeBuildOverlays('mergeSelect')
    this.mergeSelectSource = t
    this.drawMergeTargetRings(t, null)
    this.ui.setHint(`Tap a green ${t.weapon.shortName || t.weapon.name} to merge · tap empty to cancel`)
    this.sound.play('click')
    return true
  }

  cancelMergeSelect(silent = false) {
    if (!this.mergeSelectSource) return
    this.mergeSelectSource = null
    this.ghostGfx?.clear()
    this.ui.setHint('')
    this.drawCoverageOverlay()
    if (!silent) this.sound.play('click')
  }

  mergeTurrets(source, target) {
    if (this.state !== 'build') return { ok: false, reason: 'Build phase only' }
    const check = this.checkMerge(source, target)
    if (!check.ok) {
      if (check.reason) {
        this.sound.play('invalid')
        this.ui.toast(check.reason)
      }
      return { ok: false, reason: check.reason }
    }
    const mCost = 0
    // Remove source turret (frees its spot!)
    const srcPaid = Math.max(10, Math.round(Number(source.paidCost) || Number(source.weapon.cost) || 50))
    const tgtPaid = Math.max(10, Math.round(Number(target.paidCost) || Number(target.weapon.cost) || 50))
    source.sprite?.destroy?.()
    this.turrets = this.turrets.filter(x => x !== source)
    if (this.movingTurret === source) this.movingTurret = null
    if (this.selectedTurret === source) this.selectedTurret = null

    // Upgrade target merge tier
    target.mergeTier = check.nextTier
    target.paidCost = tgtPaid + srcPaid
    const tierInfo = mergeTierInfo(target.mergeTier)
    const pat = mergePatternFor(target.weapon, target.mergeTier)
    target.stats = this.computeStats(target)
    this.applyTurretMilestoneTint(target)
    const ts = this.turretBaseScale(target)
    this.scene?.tweens?.killTweensOf?.(target.sprite)
    target.sprite?.setScale?.(ts * 1.38)
    this.scene?.tweens?.add?.({ targets: target.sprite, scaleX: ts, scaleY: ts, duration: 240, ease: 'Back.Out' })

    const ringCol = tierInfo.ringColor || 0xf2c84b
    this.burst(source.x, source.y, ringCol, 10, 120)
    this.burst(target.x, target.y, ringCol, 18, 175)
    this.addRing(target.x, target.y, 58 + target.mergeTier * 12, ringCol, 0.48, 5)
    this.addRing(target.x, target.y, 36 + target.mergeTier * 8, 0xfff4d0, 0.34, 3.5)
    this.floatText(target.x, target.y - 28, `MERGE ${tierInfo.roman}!`, tierInfo.badgeColor || '#f2c84b')
    this.playAt(target.mergeTier >= 3 ? 'legendary' : 'upgrade', target.x)
    this.shake(110, 0.0024)

    this.ui.toast(`Merged ${target.weapon.shortName || target.weapon.name} ${tierInfo.roman} — ${pat}!`)
    this.save.achStats = this.save.achStats || {}
    this.save.achStats.merges = (this.save.achStats.merges || 0) + 1
    this.saveMapLayout()
    this.checkAchievements()
    this.drawCoverageOverlay()
    this.drawTurretMeta()
    this.ui.updateHotbar(Math.floor(this.coins), this.selectedWeapon, this.weaponCounts(), this.weaponCapsMap())
    this.pushHUD()
    this.persistActiveRun()
    return { ok: true, tier: target.mergeTier, pattern: pat, cost: mCost }
  }

  maybeQueueMergeHint() {
    if (this.state !== 'build' || this._hintSeen?.merge) return
    const counts = this.weaponCounts()
    const canAnyMerge = Object.entries(counts).some(([wid, cnt]) => cnt >= 2 && this.weaponLevel(wid) >= MERGE_MIN_LEVEL)
    if (canAnyMerge) {
      this._hintSeen.merge = true
      this.ui.queueHint?.('merge', `Drag a weapon onto same weapon to merge (max ${MAX_MERGE_TIER})`, 5200)
    }
  }

  selectWeapon(id, forceOff = false) {
    if (this.state !== 'build') return
    this.closeBuildOverlays('weapon')
    if (this.isTrapId(id)) {
      this.selectedWeapon = (!forceOff && this.selectedWeapon !== id) ? id : null
      this.selectTurret(null)
      this.ghost.setVisible(false)
      this.ghostGfx.clear()
      const trapDef = this.trapConfigForMechanic()
      this.ui.setHint(this.selectedWeapon ? `Tap road to place ${trapDef?.name || 'trap'}` : '')
      this.drawCoverageOverlay()
      this.ui.updateHotbar(Math.floor(this.coins), this.selectedWeapon, this.weaponCounts(), this.weaponCapsMap())
      this.sound.play('click')
      return
    }
    const w = WEAPONS.find(w => w.id === id)
    if (id && w && !forceOff && !this.weaponUnlocked(w)) {
      const gate = this.weaponGateFor(w)
      this.sound.play('invalid')
      const reason = gate.lockReasons?.length ? gate.lockReasons.join(' + ') : 'Locked'
      this.ui.toast(`${w.name}: ${reason}`)
      return
    }
    if (id && w && !forceOff && this.turrets.length >= this.maxSpots) {
      this.sound.play('invalid')
      this.ui.toast(`All ${this.maxSpots} weapon spots used — draft +Spot!`)
      return
    }
    if (id && w && !forceOff && (this.weaponCounts()[w.id] || 0) >= this.weaponCap(w)) {
      this.sound.play('invalid')
      this.ui.toast(`${w.name} cap reached (${this.weaponCap(w)}/${this.weaponCap(w)}) — draft +Cap!`)
      return
    }
    if (id && w && !forceOff) {
      const cost = this.weaponPlacementCost(w)
      if (Math.floor(this.coins) < cost) {
        this.sound.play('invalid')
        this.ui.shakeHotbarWeapon?.(w.id)
        this.ui.toast(`Need ${cost}c to place ${w.shortName || w.name}`)
        return
      }
    }
    this.selectedWeapon = (!forceOff && this.selectedWeapon !== id) ? id : null
    this.ghostAngleManual = false
    this.selectTurret(null)
    if (this.selectedWeapon) {
      const mode = w?.aimMode || 'fixed'
      const cost = this.weaponPlacementCost(w)
      this.ghost.setTexture(`turret_${id}`).setVisible(true)
      if (mode === 'aura' || mode === 'spin') this.ghost.setRotation(0)
      const spot = this.defaultGhostSpot()
      if (spot) this.ghost.setPosition(spot.x, spot.y)
      this.ui.setHint(`Tap any mesa top to place (${cost}c)`)
      this.sound.play('click')
      this.updateGhost(null)
    } else {
      this.ghost.setVisible(false)
      this.ghostGfx.clear()
      this.ui.setHint('')
    }
    this.drawCoverageOverlay()
    this.ui.updateHotbar(Math.floor(this.coins), this.selectedWeapon, this.weaponCounts(), this.weaponCapsMap())
    this.syncPlacingUI()
  }

  nearestOpenPad(x, y, maxSnap = 90) {
    let best = null, bestD = maxSnap * maxSnap
    for (const isl of this.placementSpots()) {
      const [ix, iy] = Array.isArray(isl) ? isl : [isl.x, isl.y]
      if (this.turrets.some(t => dist2(ix, iy, t.x, t.y) < 36 ** 2)) continue
      const d = dist2(x, y, ix, iy)
      if (d < bestD) { bestD = d; best = { x: ix, y: iy } }
    }
    return best
  }

  // FREE PLACEMENT: anywhere on mesa TOP. Valid = clear of channel floor
  // and cliff band (clearance beyond channel edge), away from keep, min
  // spacing from other turrets, inside world. No fixed spot points.
  mesaClearanceAt(x, y) {
    let best = Infinity
    for (const sm of this.allCarveSplines || []) {
      const dx = x - sm.x, dy = y - sm.y
      if (dx > 260 || dx < -260 || dy > 260 || dy < -260) continue
      const sc = Math.hypot(dx, dy) - (sm.halfW || 61)
      if (sc < best) best = sc
    }
    return best
  }

  placementValidAt(x, y, ignoreTurret = null) {
    if (x < 30 || y < 30 || x > this.worldW - 30 || y > this.worldH - 30) return false
    if (this.mesaClearanceAt(x, y) < 22) return false // channel floor / cliff wall / rim
    const keep = this.map?.keepPos || [this.worldW / 2, this.worldH - 150]
    if (Math.hypot(x - keep[0], y - keep[1]) < 92) return false
    if (this.isDualKeep() && Math.hypot(x - this.map.keepPos2[0], y - this.map.keepPos2[1]) < 92) return false
    for (const t of this.turrets) {
      if (t === ignoreTurret) continue
      if (dist2(x, y, t.x, t.y) < 58 ** 2) return false
    }
    return true
  }

  placementValid(x, y) {
    return this.placementValidAt(x, y)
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

  weaponPlacementCost(weapon) {
    const w = typeof weapon === 'object' ? weapon : WEAPONS.find(x => x.id === weapon)
    if (!w) return 0
    const placed = this.weaponCounts()[w.id] || 0
    return placementCost(w, placed)
  }

  turretSellPct() {
    return Math.min(0.95, (ECONOMY.baseSellPct || 0.70) + (this.fx?.sellPct || 0))
  }

  turretSellRefund(turret) {
    if (!turret) return 0
    return sellRefund(turret.weapon, turret.paidCost, this.turretSellPct())
  }

  tryPlace(x, y, forcedAngle = null) {
    const w = WEAPONS.find(w => w.id === this.selectedWeapon)
    if (!w) return false
    if (this.turrets.length >= this.maxSpots) {
      this.sound.play('invalid')
      this.ui.toast(`All ${this.maxSpots} weapon spots used — draft +Spot!`)
      this.selectWeapon(null, true)
      return false
    }
    const placed = this.weaponCounts()[w.id] || 0
    const cap = this.weaponCap(w)
    if (placed >= cap) {
      this.sound.play('invalid')
      this.ui.toast(`${w.name} cap reached (${placed}/${cap}) — draft +Cap!`)
      return false
    }
    const cost = 0
    if (!this.placementValidAt(x, y)) {
      this.sound.play('invalid')
      this.ui.toast('Place on a mesa top — not channel or cliff')
      this.shake(90, 0.0022)
      return false
    }
    const near = this.nearestRoutePoint(x, y)
    const mode = w.aimMode || 'fixed'
    const baseAngle = (mode === 'aura' || mode === 'spin')
      ? 0
      : (forcedAngle != null
        ? forcedAngle
        : (this.ghostAngleManual ? this.ghostAngle : Math.atan2(near.y - y, near.x - x)))
    const sprite = this.scene.add.image(x, y, `turret_${w.id}`).setDepth(6).setRotation(baseAngle)
    this.turretLayer.add(sprite)
    const turret = {
      weapon: w, level: this.weaponLevel(w.id), mergeTier: 0, spec: null, x, y, sprite, baseAngle, angle: baseAngle,
      phase: Math.random() * Math.PI * 2, cooldown: Math.random() * 0.2,
      uniqueCd: null, uniqueTelegraph: 0,
      paidCost: cost, invested: cost, placedWave: this.wave, stats: null, recoil: 0,
    }
    turret.stats = this.computeStats(turret)
    this.applyTurretMilestoneTint(turret)
    this.turrets.push(turret)
    const targetScale = this.turretBaseScale(turret)
    sprite.setScale(targetScale * 0.3)
    this.scene.tweens.add({ targets: sprite, scaleX: targetScale, scaleY: targetScale, duration: 160, ease: 'Back.Out' })
    this.playAt('snap', x)
    this.dismissToast()
    this.burst(x, y, 0xd8c9a3, 10, 72)
    this.addRing(x, y, 32, 0xf0e6cc, 0.28, 3.5)
    this.selectWeapon(null, true)
    this.updateGhost(null)
    this.drawCoverageOverlay()
    this.ui.updateHotbar(Math.floor(this.coins), this.selectedWeapon, this.weaponCounts(), this.weaponCapsMap())
    this.pushHUD()
    this.saveMapLayout()
    this.updateGuidedHint()
    this.maybeQueueMergeHint()
    this.persistActiveRun()
    return true
  }

  computeStats(turret) {
    const lv = this.weaponLevel(turret.weapon.id)
    turret.level = lv
    const mTier = clamp(Math.floor(Number(turret.mergeTier) || 0), 0, MAX_MERGE_TIER)
    turret.mergeTier = mTier
    const s = { ...turretStats(turret.weapon, lv, mTier) }
    const mod = this.weaponMods?.[turret.weapon.id]
    if (mod) {
      if (mod.dmgMul) s.damage *= mod.dmgMul
      if (mod.rateMul) s.rate *= mod.rateMul
      if (mod.splash && s.aoe > 0) s.aoe *= mod.splash
      if (mod.chain) s.chain = (s.chain || 0) + mod.chain
      if (mod.slow) s.slow = Math.min(0.85, (s.slow || 0) + mod.slow)
    }
    s.damage *= 1 + (this.fx.damagePct || 0)
    // Cursed pact: Blood Ordnance boosts blast weapons
    if ((this.fx.blastDmgPct || 0) > 0 && (s.aoe > 0 || turret.weapon.kind === 'shell' || turret.weapon.kind === 'mortar' || turret.weapon.kind === 'magma' || turret.weapon.kind === 'torpedo')) {
      s.damage *= 1 + this.fx.blastDmgPct
    }
    if (turret.weapon.biome && turret.weapon.biome === this.baseMap?.biome) {
      s.damage *= 1.15 + (this.fx.biomeBonusPct || 0)
    }
    s.rate *= 1 + (this.fx.ratePct || 0)
    s.range *= 1 + (this.fx.rangePct || 0)
    if (this.state === 'battle' && this.plan?.modifier?.rangeMul) {
      s.range *= this.plan.modifier.rangeMul
    }
    if (this.state === 'battle' && this.weatherActive?.rateMul) {
      s.rate *= this.weatherActive.rateMul
    }
    if (this.state === 'battle' && (this.overdriveTimer || 0) > 0) {
      const furyBonus = this.fx.overdrivePct || 0
      s.rate *= 1.45 + furyBonus
      s.damage *= 1.35 + furyBonus
    }
    if (s.aoe > 0) s.aoe *= 1 + (this.fx.aoePct || 0)
    if (s.dot > 0) s.dot *= 1 + (this.fx.dotPct || 0)
    // Stackable Pierce upgrade cards apply to bolt/projectile weapons (Ballista starts at 0 = single-target).
    if ((this.runPierceBonus || 0) > 0 && (turret.weapon.kind === 'stream' || turret.weapon.kind === 'sniper' || turret.weapon.kind === 'harpoon' || turret.weapon.kind === 'cryo' || turret.weapon.kind === 'venom' || turret.weapon.kind === 'scatter')) {
      s.pierce = (s.pierce || 0) + this.runPierceBonus
    }
    // Mastery Milestones: Lv5 (Mastery I / Evolution I), Lv10 (Mastery II / Empowerment II),
    // Lv15 (Overdrive), Lv20 (Apex), Lv25 (Grandmaster).
    s.masteryTier = Math.floor(lv / 5)
    s.evolved = lv >= 5 && !!WEAPON_EVOLUTIONS[turret.weapon.id]
    s.empowered = lv >= 10 && !!WEAPON_EVOLUTIONS_T2[turret.weapon.id]
    s.apex = lv >= 20
    const id = turret.weapon.id
    if (s.evolved) {
      if (id === 'cannon' || id === 'mortar') s.cluster = 4
      if (id === 'magma') s.cluster = 3
      if (id === 'frost') { s.slow = Math.min(0.84, (s.slow || 0) + 0.14); s.damage *= 1.4 }
      if (id === 'harpoon') { s.pierce = (s.pierce || 0) + 3; s.knockback = (s.knockback || 70) * 1.55 }
      if (id === 'tesla') s.chain = (s.chain || 0) + 2
      if (id === 'flamer') { s.arcMul = 1.4; s.dotDur = (s.dotDur || 3) * 1.45 }
      if (id === 'scatter') s.pellets = (s.pellets || 5) + 2
      if (id === 'rail') s.pierce = (s.pierce || 0) + 4
      if (id === 'flak' || id === 'torpedo' || id === 'acid' || id === 'nova') s.aoe = (s.aoe || 60) * 1.22
      if (id === 'cryo_lance') { s.pierce = (s.pierce || 0) + 2; s.stunDur = (s.stunDur || 0.85) * 1.4 }
      if (id === 'quake' || id === 'holy') s.stunDur = (s.stunDur || 0.8) * 1.35
    }
    if (s.empowered) {
      if (id === 'cannon' || id === 'mortar' || id === 'magma') s.cluster = 6
      if (id === 'torpedo') s.cluster = 4
      if (id === 'frost') s.stunDur = 0.55
      if (id === 'harpoon') s.stunDur = 0.75
      if (id === 'tesla') { s.chain = (s.chain || 0) + 3; s.stunDur = 0.45 }
      if (id === 'flamer') { s.arcMul = 1.7; s.dot *= 1.35 }
      if (id === 'scatter') s.pellets = (s.pellets || 7) + 2
      if (id === 'quake' || id === 'nova' || id === 'holy' || id === 'shredder') s.range *= 1.18
    }
    if (s.apex) {
      if (id === 'cannon' || id === 'mortar' || id === 'magma' || id === 'torpedo') s.cluster = Math.max(s.cluster || 0, 8)
      if (id === 'flamer') s.arcMul = Math.max(s.arcMul || 1, 1.95)
    }
    return s
  }

  drawAimShape(g, x, y, angle, range, w, s, edgeCol, fillCol, fillAlpha, edgeAlpha, detailed = false) {
    const mode = w.aimMode || 'fixed'
    if (mode === 'track' || mode === 'aura' || mode === 'spin') {
      g.fillStyle(fillCol, fillAlpha)
      g.fillCircle(x, y, range)
      g.lineStyle(detailed ? 2.6 : 2, edgeCol, edgeAlpha)
      g.strokeCircle(x, y, range)
      return
    }
    if (mode === 'fixed') {
      if (detailed) {
        g.lineStyle(1.6, edgeCol, edgeAlpha * 0.36)
        g.strokeCircle(x, y, range)
      }
      const isLob = w.kind === 'mortar' || w.kind === 'magma' || w.kind === 'acid'
      const cos = Math.cos(angle), sin = Math.sin(angle)
      const nx = -sin, ny = cos
      if (w.kind === 'scatter') {
        const arc = Phaser.Math.DegToRad(w.arc || 40)
        const a0 = angle - arc / 2
        const a1 = angle + arc / 2
        g.fillStyle(fillCol, fillAlpha)
        g.slice(x, y, range, a0, a1, false)
        g.fillPath()
        g.lineStyle(detailed ? 2.6 : 2, edgeCol, edgeAlpha)
        g.beginPath()
        g.moveTo(x, y); g.lineTo(x + Math.cos(a0) * range, y + Math.sin(a0) * range)
        g.arc(x, y, range, a0, a1, false)
        g.lineTo(x, y)
        g.strokePath()
      } else {
        const halfW = isLob ? 36 : 30
        const x0 = x + nx * halfW, y0 = y + ny * halfW
        const x1 = x - nx * halfW, y1 = y - ny * halfW
        const ex = x + cos * range, ey = y + sin * range
        g.fillStyle(fillCol, fillAlpha)
        g.beginPath()
        g.moveTo(x0, y0)
        g.lineTo(ex + nx * halfW, ey + ny * halfW)
        g.lineTo(ex - nx * halfW, ey - ny * halfW)
        g.lineTo(x1, y1)
        g.closePath()
        g.fillPath()
        g.lineStyle(detailed ? 2.8 : 2, edgeCol, edgeAlpha)
        g.beginPath()
        g.moveTo(x0, y0); g.lineTo(ex + nx * halfW, ey + ny * halfW)
        g.moveTo(x1, y1); g.lineTo(ex - nx * halfW, ey - ny * halfW)
        g.strokePath()
        if (detailed) {
          g.lineStyle(2, edgeCol, edgeAlpha * 0.72)
          g.beginPath()
          g.moveTo(ex + nx * (halfW + 6), ey + ny * (halfW + 6))
          g.lineTo(ex - nx * (halfW + 6), ey - ny * (halfW + 6))
          g.strokePath()
        }
      }
      if (detailed) {
        g.lineStyle(1.8, edgeCol, edgeAlpha * 0.72)
        g.beginPath()
        g.moveTo(x, y); g.lineTo(x + cos * range, y + sin * range)
        g.strokePath()
        this.drawAimArrow(g, x, y, angle, range, 11, edgeCol, Math.min(1, edgeAlpha + 0.08))
      }
      if (isLob) {
        const lx = x + cos * range * 0.76
        const ly = y + sin * range * 0.76
        const lr = s?.aoe || w.aoe || 70
        g.fillStyle(fillCol, fillAlpha * 0.85)
        g.fillCircle(lx, ly, lr)
        g.lineStyle(detailed ? 2.4 : 1.8, edgeCol, edgeAlpha * 0.88)
        g.strokeCircle(lx, ly, lr)
      }
      return
    }
    // 'sweep'
    if (detailed) {
      g.lineStyle(1.6, edgeCol, edgeAlpha * 0.36)
      g.strokeCircle(x, y, range)
    }
    const arc = Phaser.Math.DegToRad(w.arc || 65)
    const a0 = angle - arc / 2
    const a1 = angle + arc / 2
    g.fillStyle(fillCol, fillAlpha)
    g.slice(x, y, range, a0, a1, false)
    g.fillPath()
    g.lineStyle(detailed ? 2.6 : 2, edgeCol, edgeAlpha)
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + Math.cos(a0) * range, y + Math.sin(a0) * range)
    g.arc(x, y, range, a0, a1, false)
    g.lineTo(x, y)
    g.strokePath()
    // Crisp arc end-markers showing sweep bounds
    const m0x = x + Math.cos(a0) * range, m0y = y + Math.sin(a0) * range
    const m1x = x + Math.cos(a1) * range, m1y = y + Math.sin(a1) * range
    g.fillStyle(edgeCol, edgeAlpha)
    g.fillCircle(m0x, m0y, detailed ? 5.5 : 3.5)
    g.fillCircle(m1x, m1y, detailed ? 5.5 : 3.5)
    if (detailed) {
      g.lineStyle(1.8, edgeCol, edgeAlpha * 0.65)
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + Math.cos(angle) * range, y + Math.sin(angle) * range)
      g.strokePath()
      this.drawAimArrow(g, x, y, angle, range, 11, edgeCol, Math.min(1, edgeAlpha + 0.08))
    }
  }

  drawCoverageOverlay() {
    if (!this.coverageGfx) return
    const g = this.coverageGfx
    g.clear()
    if (this.state !== 'build') return
    for (const t of this.turrets) {
      if (t === this.selectedTurret) continue
      const range = t.stats?.range || 300
      this.drawAimShape(g, t.x, t.y, t.baseAngle, range, t.weapon, t.stats, 0xf0e6cc, 0xf0e6cc, 0.09, 0.42, false)
    }
  }

  drawAimArrow(g, x, y, ang, r, size, color, alpha = 0.9) {
    const px = x + Math.cos(ang) * r
    const py = y + Math.sin(ang) * r
    const nx = -Math.sin(ang), ny = Math.cos(ang)
    g.fillStyle(color, alpha * 0.45)
    g.fillTriangle(
      px + Math.cos(ang) * size, py + Math.sin(ang) * size,
      px - Math.cos(ang) * (size * 0.55) + nx * (size * 0.72), py - Math.sin(ang) * (size * 0.55) + ny * (size * 0.72),
      px - Math.cos(ang) * (size * 0.55) - nx * (size * 0.72), py - Math.sin(ang) * (size * 0.55) - ny * (size * 0.72)
    )
  }

  aimHandleRadius(range) {
    return clamp((range || 300) * 0.42, 68, 112)
  }

  aimHandlePos(x, y, ang, range) {
    const r = this.aimHandleRadius(range)
    return { x: x + Math.cos(ang) * r, y: y + Math.sin(ang) * r, r }
  }

  drawAimDialHandle(g, x, y, ang, range, active = false) {
    const hp = this.aimHandlePos(x, y, ang, range)
    // Crisp flat rotary dial ring + tick notches around the turret
    g.lineStyle(active ? 2.8 : 2, 0xf2cf6c, active ? 0.72 : 0.48)
    g.strokeCircle(x, y, hp.r)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const r0 = hp.r - (i % 2 === 0 ? 7 : 4)
      const r1 = hp.r + (i % 2 === 0 ? 7 : 4)
      g.lineStyle(i % 2 === 0 ? 2.2 : 1.5, 0xf5eedc, active ? 0.58 : 0.36)
      g.beginPath()
      g.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0)
      g.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1)
      g.strokePath()
    }
    // Connector spoke
    g.lineStyle(3, 0xe8c15a, 0.9)
    g.beginPath()
    g.moveTo(x + Math.cos(ang) * 34, y + Math.sin(ang) * 34)
    g.lineTo(hp.x, hp.y)
    g.strokePath()
    // Tactile draggable knob handle (dark ink rim + gold disc + chevron arrow)
    const knobR = active ? 20 : 16
    g.fillStyle(0x140f0a, 1)
    g.fillCircle(hp.x, hp.y, knobR + 3.5)
    g.fillStyle(active ? 0xf2cf6c : 0xeab94e, 1)
    g.fillCircle(hp.x, hp.y, knobR)
    g.fillStyle(0x1f1c1a, 1)
    g.fillCircle(hp.x, hp.y, knobR - 5)
    this.drawAimArrow(g, x, y, ang, hp.r, active ? 9.5 : 8, 0xf5eedc, 1)
  }

  drawTurretRangeOverlay(g, t, alphaMul = 1) {
    if (!t) return
    const s = t.stats
    const range = s.range || 300
    g.lineStyle(3.5, 0xe8c15a, 0.95 * alphaMul)
    g.strokeCircle(t.x, t.y, this.baseMap?.mesaMode ? 24 : 32)
    const mode = t.weapon.aimMode || 'fixed'
    const fillCol = (mode === 'track' || mode === 'aura' || mode === 'spin') ? 0xe8c15a : 0xf0e6cc
    this.drawAimShape(g, t.x, t.y, t.baseAngle, range, t.weapon, s, 0xe8c15a, fillCol, 0.16 * alphaMul, 0.92 * alphaMul, true)
    if (this.state === 'build' && (mode === 'fixed' || mode === 'sweep')) {
      this.drawAimDialHandle(g, t.x, t.y, t.baseAngle, range, this.aimDragging?.kind === 'turret')
    }
  }

  defaultGhostSpot() {
    if (
      this.pointerWorld &&
      this.pointerWorld.x > 0 && this.pointerWorld.x < this.worldW &&
      this.pointerWorld.y > 0 && this.pointerWorld.y < this.worldH
    ) {
      const nearPtr = this.nearestOpenPad(this.pointerWorld.x, this.pointerWorld.y, 140)
      if (nearPtr) return nearPtr
    }
    const tx = this.worldW * 0.5
    const ty = this.worldH * 0.35
    let best = null, bestD = Infinity
    for (const isl of this.placementSpots()) {
      const [ix, iy] = Array.isArray(isl) ? isl : [isl.x, isl.y]
      if (this.turrets.some(t => dist2(ix, iy, t.x, t.y) < 36 ** 2)) continue
      const d = dist2(tx, ty, ix, iy)
      if (d < bestD) { bestD = d; best = { x: ix, y: iy } }
    }
    return best
  }

  syncPlacingUI() {
    const placing = this.state === 'build' && !!(this.selectedWeapon || this.pendingPlace || this.movingTurret)
    this.ui.setPlacing?.(placing)
    if (placing) {
      const pt = this.movePending || this.pendingPlace || (this.ghost?.visible ? { x: this.ghost.x, y: this.ghost.y } : (this.movingTurret ? { x: this.movingTurret.x, y: this.movingTurret.y } : null))
      if (pt) {
        const c = this.worldToClient(pt.x, pt.y)
        if (c) this.ui.positionAimBar?.(c.x, c.y)
      }
    }
  }

  worldToClient(wx, wy) {
    const cam = this.scene?.cameras?.main
    if (!cam || typeof window === 'undefined') return null
    const dprF = window.innerWidth ? cam.width / window.innerWidth : 1
    // worldView is the visible world rect (accounts zoom + camera origin);
    // scrollX alone misplaces the floating aim bar by half a screen.
    const wv = cam.worldView
    return {
      x: ((wx - wv.x) * cam.zoom) / dprF,
      y: ((wy - wv.y) * cam.zoom) / dprF,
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
    if (this.state === 'build' && this.movingTurret && this.movePending) {
      const t = this.movingTurret
      const mp = this.movePending
      const w = t.weapon
      const mode = w.aimMode || 'fixed'
      const directed = mode === 'fixed' || mode === 'sweep'
      const range = t.stats?.range || (w.range || 300) * (1 + (this.fx?.rangePct || 0))
      const aoeScaled = t.stats?.aoe || (w.aoe ? w.aoe * (1 + (this.fx?.aoePct || 0)) : 0)
      const texKey = ensureTurretTierTexture(this.scene, w, t.mergeTier || 0)
      const ghostScale = this.turretBaseScale(t) * 1.08
      this.ghost.setTexture(texKey).setPosition(mp.x, mp.y).setVisible(true)
        .setRotation(directed ? mp.angle : 0).setScale(ghostScale).setTint(0xb8ffb0).setAlpha(0.96)
      this.ghostGfx.lineStyle(4, 0xf2cf6c, 0.96)
      this.ghostGfx.strokeCircle(mp.x, mp.y, this.baseMap?.mesaMode ? 24 : 38)
      this.drawAimShape(this.ghostGfx, mp.x, mp.y, mp.angle, range, w, { aoe: aoeScaled }, 0xf2cf6c, 0x5c8f45, 0.22, 0.96, true)
      if (directed) this.drawAimDialHandle(this.ghostGfx, mp.x, mp.y, mp.angle, range, true)
      const c = this.worldToClient(mp.x, mp.y)
      if (c) this.ui.positionAimBar?.(c.x, c.y)
      return
    }
    if (this.state === 'build' && this.pendingPlace) {
      const pp = this.pendingPlace
      const w = pp.weapon
      const range = (w.range || 300) * (1 + (this.fx?.rangePct || 0))
      const aoeScaled = w.aoe ? w.aoe * (1 + (this.fx?.aoePct || 0)) : 0
      const ghostScale = this.turretBaseScale({ level: 1 }) * 1.08
      this.ghost.setTexture(`turret_${w.id}`).setPosition(pp.x, pp.y).setVisible(true)
        .setRotation(pp.angle).setScale(ghostScale).setTint(0xfff4d4).setAlpha(0.96)
      this.ghostGfx.lineStyle(4, 0xf2cf6c, 0.96)
      this.ghostGfx.strokeCircle(pp.x, pp.y, this.baseMap?.mesaMode ? 24 : 38)
      this.drawAimShape(this.ghostGfx, pp.x, pp.y, pp.angle, range, w, { aoe: aoeScaled }, 0xf2cf6c, 0x5c8f45, 0.22, 0.96, true)
      this.drawAimDialHandle(this.ghostGfx, pp.x, pp.y, pp.angle, range, true)
      const c = this.worldToClient(pp.x, pp.y)
      if (c) this.ui.positionAimBar?.(c.x, c.y)
      return
    }
    if (this.state === 'build' && this.selectedTurret && !this.selectedWeapon) {
      this.ghost.setVisible(false)
      this.drawTurretRangeOverlay(this.ghostGfx, this.selectedTurret, 1)
      return
    }
    if (this.state !== 'build' || !this.selectedWeapon || this.isTrapId(this.selectedWeapon)) {
      this.ghost.setVisible(false)
      return
    }
    const w = WEAPONS.find(w => w.id === this.selectedWeapon)
    if (!w) return
    const gx = wx
    const gy = wy
    const spotsOk = this.turrets.length < this.maxSpots
    const capOk = (this.weaponCounts()[w.id] || 0) < this.weaponCap(w)
    const valid = this.placementValidAt(gx, gy) && spotsOk && capOk
    const mode = w.aimMode || 'fixed'
    const near = this.nearestRoutePoint(gx, gy)
    if (!this.ghostAngleManual) this.ghostAngle = Math.atan2(near.y - gy, near.x - gx)
    this.ghost.setPosition(gx, gy).setVisible(true).setScale(this.turretBaseScale({ level: 1 })).setAlpha(0.85)
      .setRotation((mode === 'aura' || mode === 'spin') ? 0 : this.ghostAngle)
      .setTint(valid ? 0xb8ffb0 : 0xff6a55)
    const range = (w.range || 300) * (1 + (this.fx?.rangePct || 0))
    const aoeScaled = w.aoe ? w.aoe * (1 + (this.fx?.aoePct || 0)) : 0
    const edgeCol = valid ? 0x7ee06a : 0xd9583a
    const fillCol = valid ? 0x5c8f45 : 0xc4452f
    this.drawAimShape(this.ghostGfx, gx, gy, this.ghostAngle, range, w, { aoe: aoeScaled }, edgeCol, fillCol, 0.2, 0.9, true)
    this.ghostGfx.lineStyle(5, 0x140f0a, 0.9)
    this.ghostGfx.strokeCircle(gx, gy, 22)
    this.ghostGfx.lineStyle(3.2, valid ? 0x7ee06a : 0xd9583a, 0.96)
    this.ghostGfx.strokeCircle(gx, gy, 22)
  }

  selectTurret(turret) {
    if (turret) {
      this.closeBuildOverlays('turret')
    }
    this.selectedTurret = turret
    if (!turret) {
      this.ui.hideTurretPanel()
      if (this.ghostGfx) this.ghostGfx.clear()
      this.drawCoverageOverlay()
      return
    }
    this.drawCoverageOverlay()
    if (this.ghostGfx) {
      this.ghostGfx.clear()
      this.drawTurretRangeOverlay(this.ghostGfx, turret, 1)
    }
    const s = turret.stats
    const lv = this.weaponLevel(turret.weapon.id)
    turret.level = lv
    const mTier = clamp(Math.floor(Number(turret.mergeTier) || 0), 0, MAX_MERGE_TIER)
    const tierInfo = mergeTierInfo(mTier)
    const activeMs = activeWeaponMasteries(turret.weapon, lv)
    const nextM = nextWeaponMastery(turret.weapon, lv)
    const uniq = weaponUniqueAttack(turret.weapon)
    const sameTargets = this.turrets.filter(other => other !== turret && this.checkMerge(turret, other).ok)
    const nextMergeTier = Math.min(MAX_MERGE_TIER, mTier + 1)
    const nextMergeCost = 0
    const canMergeNow = this.state === 'build' && sameTargets.length > 0
    const mergeSub = mTier >= MAX_MERGE_TIER
      ? `MAX (${MAX_MERGE_TIER})`
      : lv < MERGE_MIN_LEVEL
        ? `NEED LV${MERGE_MIN_LEVEL}`
        : sameTargets.length > 0
          ? `→ ${mergeTierInfo(nextMergeTier).roman}`
          : 'NEED 2×'
    const sp = this.worldToClient(turret.x, turret.y)
    const vh = typeof window !== 'undefined' ? (window.innerHeight || 844) : 844
    const anchorTop = !!(sp && sp.y >= vh * 0.54)
    this.ui.showTurretPanel({
      id: turret.weapon.id,
      name: turret.weapon.name,
      kind: turret.weapon.kind,
      color: turret.weapon.color,
      aimMode: turret.weapon.aimMode || 'fixed',
      anchorTop,
      screenPos: sp,
      level: lv,
      maxLevel: MAX_WEAPON_LEVEL,
      mergeTier: mTier,
      maxMergeTier: MAX_MERGE_TIER,
      mergeRoman: tierInfo.roman,
      mergePattern: mergePatternFor(turret.weapon, mTier),
      canMerge: canMergeNow,
      mergeSub,
      mergeCost: nextMergeCost,
      sellRefund: this.turretSellRefund(turret),
      uniqueUnlocked: lv >= UNIQUE_ATTACK_LEVEL,
      uniqueLabel: `Lv${UNIQUE_ATTACK_LEVEL}: ${uniq.shortDesc}`,
      comboTag: weaponComboTag(turret.weapon),
      masteryTier: Math.floor(lv / 5),
      inBuild: this.state === 'build',
      biomeBonus: !!(turret.weapon.biome && turret.weapon.biome === this.baseMap?.biome),
      damage: Math.round(s.damage * 10) / 10,
      range: Math.round(s.range),
      rate: Math.round(s.rate * 100) / 100,
      evolution: lv >= 5 ? (WEAPON_EVOLUTIONS[turret.weapon.id]?.name || null) : null,
      evo2: lv >= 10 ? (WEAPON_EVOLUTIONS_T2[turret.weapon.id]?.name || null) : null,
      topMastery: activeMs.length ? `M${activeMs.length}: ${activeMs[activeMs.length - 1].name}` : null,
      evoNext: nextM ? `Lv${nextM.level}: ${nextM.name}` : 'MAX MASTERY',
    })
    this.sound.play('click')
  }

  turretSellInfo(turret = this.selectedTurret) {
    const value = turret ? this.turretSellRefund(turret) : 0
    return { value, isFullRefund: false }
  }

  startMoveTurret() {
    const t = this.selectedTurret
    if (!t || this.state !== 'build') return
    const mode = t.weapon.aimMode || 'fixed'
    const directed = mode === 'fixed' || mode === 'sweep'
    this.selectedTurret = null
    this.ui.hideTurretPanel()
    this.movingTurret = t
    this.moveOrigin = { x: t.x, y: t.y, baseAngle: t.baseAngle || 0, angle: t.angle || 0 }
    this.movePending = { x: t.x, y: t.y, angle: t.baseAngle || 0 }
    if (t.sprite?.active) t.sprite.setAlpha(0.35)
    this.ui.setPendingAim?.(true, { mode: 'move', canAim: directed })
    this.syncPlacingUI()
    this.updateGhost(null)
    this.ui.setHint('Tap mesa to reposition · ✓ PLACE or ✕ CANCEL (free)')
    this.sound.play('click')
  }

  confirmMoveTurret() {
    const t = this.movingTurret
    const mp = this.movePending
    if (!t || !mp || this.state !== 'build') return false
    if (!this.placementValidAt(mp.x, mp.y, t)) {
      this.sound.play('invalid')
      this.ui.toast('Move onto a mesa top — not channel or cliff')
      return false
    }
    const mode = t.weapon.aimMode || 'fixed'
    const directed = mode === 'fixed' || mode === 'sweep'
    t.x = mp.x
    t.y = mp.y
    if (directed) {
      t.baseAngle = mp.angle
      t.angle = mp.angle
      t.sprite?.setRotation?.(mp.angle)
    }
    t.sprite?.setPosition?.(mp.x, mp.y)
    t.sprite?.setAlpha?.(1)
    this.movingTurret = null
    this.moveOrigin = null
    this.movePending = null
    this.aimDragging = null
    this.ui.setPendingAim?.(false)
    this.ghost?.setVisible?.(false)
    this.ghostGfx?.clear?.()
    this.syncPlacingUI()
    this.ui.setHint('')
    this.sound.play('snap')
    this.drawCoverageOverlay()
    this.drawTurretMeta()
    this.selectTurret(t)
    this.saveMapLayout()
    this.persistActiveRun()
    return true
  }

  cancelMoveTurret() {
    const t = this.movingTurret
    const orig = this.moveOrigin
    if (!t) return false
    const mode = t.weapon.aimMode || 'fixed'
    const directed = mode === 'fixed' || mode === 'sweep'
    if (orig) {
      t.x = orig.x
      t.y = orig.y
      t.baseAngle = orig.baseAngle
      t.angle = orig.angle
      t.sprite?.setPosition?.(orig.x, orig.y)
      t.sprite?.setRotation?.(directed ? orig.baseAngle : 0)
    }
    t.sprite?.setAlpha?.(1)
    this.movingTurret = null
    this.moveOrigin = null
    this.movePending = null
    this.aimDragging = null
    this.ui.setPendingAim?.(false)
    this.ghost?.setVisible?.(false)
    this.ghostGfx?.clear?.()
    this.syncPlacingUI()
    this.ui.setHint('')
    this.drawCoverageOverlay()
    this.drawTurretMeta()
    this.sound.play('click')
    return true
  }

  // --- Between-wave Upgrade Screen (weapons Lv 1..25 + Keep repair/fortify) ---
  effectiveWeaponStatsAt(weapon, level) {
    const dummy = { weapon, level, stats: null }
    const savedLv = this.weaponLevels[weapon.id]
    this.weaponLevels[weapon.id] = clamp(level, 1, MAX_WEAPON_LEVEL)
    const s = this.computeStats(dummy)
    if (savedLv === undefined) delete this.weaponLevels[weapon.id]
    else this.weaponLevels[weapon.id] = savedLv
    return s
  }

  applyWeaponLevelChange(wid, prevLv, nextLv) {
    const milestones = weaponMasteryMilestones(wid)
    const crossed = milestones.filter(m => m.level > prevLv && m.level <= nextLv)
    const topHit = crossed.length ? crossed[crossed.length - 1] : null
    const ringColors = [0x8fd8e8, 0xe8c15a, 0xff9a3c, 0x7ed8f2, 0xd48cf2, 0xffe578]
    const ringCol = ringColors[Math.min(ringColors.length - 1, Math.floor(nextLv / 5))]
    for (const t of this.turrets) {
      if (t.weapon.id !== wid) continue
      t.level = nextLv
      t.stats = this.computeStats(t)
      this.applyTurretMilestoneTint(t)
      const ts = this.turretBaseScale(t)
      this.scene?.tweens?.killTweensOf?.(t.sprite)
      t.sprite?.setScale?.(ts * 1.2)
      this.scene?.tweens?.add?.({ targets: t.sprite, scaleX: ts, scaleY: ts, duration: 180, ease: 'Back.Out' })
      this.addRing(t.x, t.y, topHit ? 52 : 38, ringCol, 0.38, topHit ? 4.5 : 3.2)
    }
    this.drawTurretMeta()
    if (this.selectedTurret && this.selectedTurret.weapon.id === wid) {
      this.selectTurret(this.selectedTurret)
    }
    if (prevLv < UNIQUE_ATTACK_LEVEL && nextLv >= UNIQUE_ATTACK_LEVEL) {
      const w = WEAPONS.find(x => x.id === wid)
      const u = weaponUniqueAttack(wid)
      this.ui.toast(`★ Lv${UNIQUE_ATTACK_LEVEL} UNIQUE: ${w?.shortName || wid} — ${u.shortDesc}!`)
    }
    if (prevLv < MERGE_MIN_LEVEL && nextLv >= MERGE_MIN_LEVEL) {
      this.maybeQueueMergeHint()
    }
    return topHit
  }

  upgradePanelData() {
    const coins = Math.floor(this.coins)
    const disc = this.fx.upgradeDiscountPct || 0
    const counts = this.weaponCounts()
    const weapons = this.runWeapons
      .map(id => WEAPONS.find(w => w.id === id))
      .filter(Boolean)
      .map(w => {
        const lv = this.weaponLevel(w.id)
        const nextLv = Math.min(MAX_WEAPON_LEVEL, lv + 1)
        const curS = this.effectiveWeaponStatsAt(w, lv)
        const nxtS = lv < MAX_WEAPON_LEVEL ? this.effectiveWeaponStatsAt(w, nextLv) : curS
        const buy1 = weaponBulkUpgradePlan(w, lv, coins, 1, disc)
        const buy10 = weaponBulkUpgradePlan(w, lv, coins, 10, disc)
        const buyMax = weaponBulkUpgradePlan(w, lv, coins, 'max', disc)
        const activeMs = activeWeaponMasteries(w, lv)
        const nextM = nextWeaponMastery(w, lv)
        const uniq = weaponUniqueAttack(w)
        return {
          id: w.id,
          name: w.name,
          shortName: w.shortName || w.name,
          kind: w.kind,
          color: w.color,
          level: lv,
          maxLevel: MAX_WEAPON_LEVEL,
          masteryTier: Math.floor(lv / 5),
          mergeUnlocked: lv >= MERGE_MIN_LEVEL,
          uniqueLevel: UNIQUE_ATTACK_LEVEL,
          uniqueUnlocked: lv >= UNIQUE_ATTACK_LEVEL,
          uniqueDesc: `Lv${UNIQUE_ATTACK_LEVEL}: ${uniq.shortDesc}`,
          comboTag: weaponComboTag(w),
          placedCount: counts[w.id] || 0,
          dmgNow: Math.round(curS.damage * 10) / 10,
          dmgNext: Math.round(nxtS.damage * 10) / 10,
          rateNow: Math.round(curS.rate * 100) / 100,
          rateNext: Math.round(nxtS.rate * 100) / 100,
          rangeNow: Math.round(curS.range),
          rangeNext: Math.round(nxtS.range),
          buy1,
          buy10,
          buyMax,
          activeMasteries: activeMs,
          nextMastery: nextM,
        }
      })
    const repairCost = this.health >= this.maxHealth ? null : this.keepRepairCost()
    const keepLevel = this.keepUpgrades || 0
    const keepCost = keepLevel >= 12 ? null : this.keepFortifyCost(keepLevel)
    return {
      coins,
      raid: this.wave,
      weapons,
      health: this.health,
      maxHealth: this.maxHealth,
      repairCost,
      keepLevel,
      keepCost,
      nextUnlock: nextWaveUnlockHint(this.wave, this.save, this.baseMap)?.text || null,
    }
  }

  openUpgrades() {
    if (this.state !== 'build' || this.awaitingDraft || this.awaitingEvent) return
    this.closeBuildOverlays('upgrades')
    this.ui.showUpgrades?.(this.upgradePanelData())
    this.sound.play('click')
  }

  buyWeaponUpgrade(weaponId, mode = 1) {
    if (this.state !== 'build' || this.awaitingDraft || this.awaitingEvent) return false
    if (!this.runWeapons.includes(weaponId)) return false
    const w = WEAPONS.find(x => x.id === weaponId)
    if (!w) return false
    const curLv = this.weaponLevel(weaponId)
    const parsedMode = mode === 'max' ? 'max' : Math.max(1, Math.floor(Number(mode) || 1))
    const plan = weaponBulkUpgradePlan(w, curLv, Math.floor(this.coins), parsedMode, this.fx.upgradeDiscountPct || 0)
    if (!plan.affordable || plan.levels <= 0) {
      this.sound.play('invalid')
      return false
    }
    this.coins = Math.max(0, this.coins - plan.totalCost)
    this.weaponLevels[weaponId] = plan.targetLevel
    this.save.achStats = this.save.achStats || {}
    this.save.achStats.upgrades = (this.save.achStats.upgrades || 0) + plan.levels
    if ((this.save.tutorialStep || 0) === 3) this.save.tutorialStep = 4
    storeSave(this.save)
    this.checkAchievements()
    const milestoneHit = this.applyWeaponLevelChange(weaponId, curLv, plan.targetLevel)
    this.sound.play(milestoneHit ? 'legendary' : 'upgrade')
    if (milestoneHit) {
      this.ui.toast(`★ ${w.shortName || w.name} Lv${milestoneHit.level} MASTERY: ${milestoneHit.name}!`)
    }
    this.refreshHotbar()
    this.ui.showUpgrades?.(this.upgradePanelData())
    this.pushHUD()
    this.persistActiveRun()
    return true
  }

  buyRunUpgrade(kind, id, stat) {
    if (this.state !== 'build' || this.awaitingDraft || this.awaitingEvent) return
    if (kind === 'weapon') {
      this.buyWeaponUpgrade(id, stat === 'max' ? 'max' : (Number(stat) || 1))
      return
    }
    if (kind === 'repair') {
      const cost = this.keepRepairCost()
      const needsRepair = this.health < this.maxHealth || (this.isDualKeep() && (this.health2 ?? this.maxHealth2) < (this.maxHealth2 || this.maxHealth))
      if (!needsRepair || this.coins < cost) { this.sound.play('invalid'); return }
      this.coins -= cost
      this.health = Math.min(this.maxHealth, this.health + 20)
      if (this.isDualKeep()) this.health2 = Math.min(this.maxHealth2 || this.maxHealth, (this.health2 ?? 0) + 20)
    } else if (kind === 'keep') {
      const lvl = this.keepUpgrades || 0
      const cost = this.keepFortifyCost(lvl)
      if (lvl >= 12 || this.coins < cost) { this.sound.play('invalid'); return }
      this.coins -= cost
      this.keepUpgrades = lvl + 1
      this.maxHealth += 10
      this.health = Math.min(this.maxHealth, this.health + 10)
      if (this.isDualKeep()) {
        this.maxHealth2 = (this.maxHealth2 || this.maxHealth) + 10
        this.health2 = Math.min(this.maxHealth2, (this.health2 ?? 0) + 10)
      }
    } else {
      return
    }
    this.sound.play('upgrade')
    this.ui.showUpgrades?.(this.upgradePanelData())
    this.pushHUD()
    this.persistActiveRun()
  }

  sellTurret() { this.removeTurret() }

  removeTurret() {
    // Player-choice removal in build phase: frees the weapon spot immediately (no coin economy).
    const t = this.selectedTurret
    if (!t || this.state !== 'build') return
    this.lastRemovedTurret = {
      weaponId: t.weapon.id,
      x: t.x,
      y: t.y,
      baseAngle: t.baseAngle || 0,
      mergeTier: t.mergeTier || 0,
      paidCost: 0,
      refunded: 0,
      placedWave: t.placedWave || 0,
      expiresAt: Date.now() + 6500,
    }
    const removedName = t.weapon.shortName || t.weapon.name
    this.burst(t.x, t.y, 0xe8c15a, 8, 70)
    t.sprite.destroy()
    this.turrets = this.turrets.filter(x => x !== t)
    if (this.movingTurret === t) this.movingTurret = null
    this.playAt('sell', t.x)
    this.selectTurret(null)
    this.drawCoverageOverlay()
    this.ui.updateHotbar(Math.floor(this.coins), this.selectedWeapon, this.weaponCounts(), this.weaponCapsMap())
    this.pushHUD()
    this.drawTurretMeta()
    this.saveMapLayout()
    this.persistActiveRun()
    this.ui.showUndoToast?.(`Removed ${removedName}`, 5500)
  }

  undoLastRemove() {
    const rec = this.lastRemovedTurret
    if (!rec || this.state !== 'build') return false
    if (Date.now() > rec.expiresAt) {
      this.lastRemovedTurret = null
      this.ui.hideUndoToast?.()
      return false
    }
    const w = WEAPONS.find(x => x.id === rec.weaponId)
    if (!w || !this.runWeapons.includes(w.id)) return false
    if (this.turrets.length >= this.maxSpots) {
      this.ui.toast('No open weapon spots to undo')
      return false
    }
    if (!this.placementValidAt(rec.x, rec.y)) {
      this.ui.toast('Spot is now occupied')
      return false
    }
    const refundBack = Math.max(0, Math.round(Number(rec.refunded) || 0))
    if (refundBack > 0 && Math.floor(this.coins) < refundBack) {
      this.sound.play('invalid')
      this.ui.toast(`Need ${refundBack}c to undo remove`)
      return false
    }
    if (refundBack > 0) this.coins = Math.max(0, this.coins - refundBack)
    const mTier = this.weaponLevel(w.id) >= MERGE_MIN_LEVEL
      ? clamp(rec.mergeTier || 0, 0, MAX_MERGE_TIER)
      : 0
    const mode = w.aimMode || 'fixed'
    const baseAngle = (mode === 'aura' || mode === 'spin') ? 0 : (rec.baseAngle || 0)
    const texKey = ensureTurretTierTexture(this.scene, w, mTier)
    const sprite = this.scene.add.image(rec.x, rec.y, texKey).setDepth(6).setRotation(baseAngle)
    this.turretLayer.add(sprite)
    const turret = {
      weapon: w, level: this.weaponLevel(w.id), mergeTier: mTier, spec: null,
      x: rec.x, y: rec.y, sprite, baseAngle, angle: baseAngle,
      phase: Math.random() * Math.PI * 2, cooldown: 0.1,
      uniqueCd: null, uniqueTelegraph: 0,
      paidCost: Math.max(10, Math.round(Number(rec.paidCost) || Number(w.cost) || 50)),
      invested: Math.max(10, Math.round(Number(rec.paidCost) || Number(w.cost) || 50)),
      placedWave: rec.placedWave || this.wave, stats: null, recoil: 0,
    }
    turret.stats = this.computeStats(turret)
    sprite.setScale(this.turretBaseScale(turret))
    this.applyTurretMilestoneTint(turret)
    this.turrets.push(turret)
    this.lastRemovedTurret = null
    this.ui.hideUndoToast?.()
    this.sound.play('snap')
    this.floatText(rec.x, rec.y - 16, 'RESTORED', '#8fe87a')
    this.drawCoverageOverlay()
    this.drawTurretMeta()
    this.ui.updateHotbar(Math.floor(this.coins), this.selectedWeapon, this.weaponCounts(), this.weaponCapsMap())
    this.pushHUD()
    this.saveMapLayout()
    this.persistActiveRun()
    return true
  }

  // ---------- Per-Map Saved Layout Preserve & Restore ----------

  saveMapLayout() {
    if (this.demoMode || !this.baseMap) return
    const list = (this.turrets || []).map(t => {
      const mode = t.weapon.aimMode || 'fixed'
      const lx = this.isPortrait ? Math.round(t.y) : Math.round(t.x)
      const ly = this.isPortrait ? Math.round(t.x) : Math.round(t.y)
      const lang = (mode === 'aura' || mode === 'spin')
        ? 0
        : (this.isPortrait ? Math.atan2(Math.cos(t.baseAngle), Math.sin(t.baseAngle)) : t.baseAngle)
      return {
        weaponId: t.weapon.id,
        x: lx,
        y: ly,
        angle: Math.round(lang * 1000) / 1000,
        mergeTier: clamp(Math.floor(Number(t.mergeTier) || 0), 0, MAX_MERGE_TIER),
        paidCost: Math.max(10, Math.round(Number(t.paidCost) || Number(t.weapon.cost) || 50)),
      }
    })
    this.save.mapLayouts = this.save.mapLayouts || {}
    this.save.mapLayouts[this.baseMap.id] = list
    storeSave(this.save)
  }

  restoreMapLayout() {
    if (!this.baseMap || !this.scene) return { restored: 0, trimmed: 0 }
    const saved = this.save?.mapLayouts?.[this.baseMap.id]
    if (!Array.isArray(saved) || !saved.length) return { restored: 0, trimmed: 0 }
    let restored = 0
    let trimmed = 0
    for (const entry of saved) {
      if (this.turrets.length >= this.maxSpots) { trimmed++; continue }
      const w = WEAPONS.find(x => x.id === entry.weaponId)
      if (!w || !this.runWeapons.includes(w.id)) { trimmed++; continue }
      if ((this.weaponCounts()[w.id] || 0) >= this.weaponCap(w)) { trimmed++; continue }
      let px = clamp(this.isPortrait ? Math.round(entry.y) : Math.round(entry.x), 36, this.worldW - 36)
      let py = clamp(this.isPortrait ? Math.round(entry.x) : Math.round(entry.y), 36, this.worldH - 36)
      if (!this.placementValidAt(px, py)) {
        let found = false
        for (let r = 12; r <= 48 && !found; r += 12) {
          for (let a = 0; a < 8; a++) {
            const ang = (a / 8) * Math.PI * 2
            const nx = clamp(Math.round(px + Math.cos(ang) * r), 36, this.worldW - 36)
            const ny = clamp(Math.round(py + Math.sin(ang) * r), 36, this.worldH - 36)
            if (this.placementValidAt(nx, ny)) { px = nx; py = ny; found = true; break }
          }
        }
        if (!found) { trimmed++; continue }
      }
      const mode = w.aimMode || 'fixed'
      const rawAng = Number(entry.angle) || 0
      const baseAngle = (mode === 'aura' || mode === 'spin')
        ? 0
        : (this.isPortrait ? Math.atan2(Math.cos(rawAng), Math.sin(rawAng)) : rawAng)
      const lv = this.weaponLevel(w.id)
      let mTier = clamp(Math.floor(Number(entry.mergeTier) || 0), 0, MAX_MERGE_TIER)
      if (mTier > 0 && lv < MERGE_MIN_LEVEL) {
        mTier = 0
        trimmed++
      }
      const texKey = ensureTurretTierTexture(this.scene, w, mTier)
      const sprite = this.scene.add.image(px, py, texKey).setDepth(6).setRotation(baseAngle)
      this.turretLayer.add(sprite)
      const turret = {
        weapon: w, level: lv, mergeTier: mTier, spec: null,
        x: px, y: py, sprite, baseAngle, angle: baseAngle,
        phase: Math.random() * Math.PI * 2, cooldown: Math.random() * 0.2,
        uniqueCd: null, uniqueTelegraph: 0,
        paidCost: Math.max(10, Math.round(Number(entry.paidCost) || Number(w.cost) || 50)),
        invested: Math.max(10, Math.round(Number(entry.paidCost) || Number(w.cost) || 50)),
        placedWave: 0, stats: null, recoil: 0,
      }
      turret.stats = this.computeStats(turret)
      sprite.setScale(this.turretBaseScale(turret))
      this.applyTurretMilestoneTint(turret)
      this.turrets.push(turret)
      restored++
    }
    if (restored > 0 || trimmed > 0) {
      this.ui.toast(
        trimmed > 0
          ? `Restored ${restored} turret${restored === 1 ? '' : 's'} (${trimmed} trimmed by spots/locks)`
          : `Restored saved layout (${restored} turret${restored === 1 ? '' : 's'})`
      )
    }
    return { restored, trimmed }
  }

  clearLayout() {
    if (this.state !== 'build') return
    if (!this.turrets.length) {
      this.ui.toast('Layout already clear')
      return
    }
    let totalRefund = 0
    for (const t of this.turrets) {
      totalRefund += this.turretSellRefund(t)
      t.sprite?.destroy?.()
    }
    if (totalRefund > 0) this.coins += totalRefund
    this.turrets = []
    this.movingTurret = null
    this.moveOrigin = null
    this.movePending = null
    this.selectedTurret = null
    this.lastRemovedTurret = null
    this.ui.setPendingAim?.(false)
    this.ui.hideTurretPanel()
    this.ui.hideUndoToast?.()
    this.ghostGfx?.clear()
    this.saveMapLayout()
    this.drawCoverageOverlay()
    this.drawTurretMeta()
    this.ui.updateHotbar(Math.floor(this.coins), this.selectedWeapon, this.weaponCounts(), this.weaponCapsMap())
    this.pushHUD()
    this.persistActiveRun()
    this.sound.play('sell')
    this.ui.toast(totalRefund > 0 ? `Layout cleared (+${totalRefund}c)` : 'Layout cleared')
  }

  // ---------- First-Run Guided Hints (one at a time) ----------

  _markGuidedAimDone() {
    if ((this.save.tutorialStep || 0) === 1) {
      this.save.tutorialStep = 2
      storeSave(this.save)
      this.updateGuidedHint()
    }
  }

  updateGuidedHint() {
    this.ui.setHint('')
  }

  // ---------- Shop, Gems & Simulated Bundles ----------

  openShop() {
    this.ui.showShop?.(this.save, {
      coinPacks: SHOP_COIN_PACKS,
      gemPacks: SHOP_GEM_PACKS,
      bundles: SHOP_WEAPON_BUNDLES,
      cosmetics: SHOP_COSMETICS,
      inRun: this.state === 'build' || this.state === 'battle',
    })
  }

  buyCosmetic(cosmeticId) {
    const item = SHOP_COSMETICS.find(c => c.id === cosmeticId)
    if (!item) return false
    const owned = new Set(this.save.ownedCosmetics || [])
    if (owned.has(item.id)) return this.equipCosmetic(item.id)
    if ((this.save.gems || 0) < item.gemCost) {
      this.sound.play('invalid')
      this.ui.toast(`Need ${item.gemCost} Gems`)
      return false
    }
    this.save.gems -= item.gemCost
    owned.add(item.id)
    this.save.ownedCosmetics = [...owned]
    if (item.slot === 'keep') this.save.equippedKeepSkin = item.id
    else if (item.slot === 'turret') this.save.equippedTurretSkin = item.id
    this.save.achStats = this.save.achStats || {}
    this.save.achStats.shopBuys = (this.save.achStats.shopBuys || 0) + 1
    storeSave(this.save)
    this.refreshKeepVisual?.()
    for (const t of this.turrets || []) this.applyTurretMilestoneTint(t)
    this.sound.play('legendary')
    this.ui.toast(`Unlocked & equipped ${item.name}!`)
    this.openShop()
    return true
  }

  equipCosmetic(cosmeticId) {
    const item = SHOP_COSMETICS.find(c => c.id === cosmeticId)
    if (!item) return false
    const owned = new Set(this.save.ownedCosmetics || [])
    if (!owned.has(item.id)) return false
    if (item.slot === 'keep') {
      this.save.equippedKeepSkin = this.save.equippedKeepSkin === item.id ? null : item.id
    } else if (item.slot === 'turret') {
      this.save.equippedTurretSkin = this.save.equippedTurretSkin === item.id ? null : item.id
    }
    storeSave(this.save)
    this.refreshKeepVisual?.()
    for (const t of this.turrets || []) this.applyTurretMilestoneTint(t)
    this.sound.play('click')
    const equippedNow = (item.slot === 'keep' ? this.save.equippedKeepSkin : this.save.equippedTurretSkin) === item.id
    this.ui.toast(equippedNow ? `Equipped ${item.name}` : `Unequipped ${item.name}`)
    this.openShop()
    return true
  }

  buyCoinPack(packId) {
    const pack = SHOP_COIN_PACKS.find(p => p.id === packId)
    if (!pack) return false
    if ((this.save.gems || 0) < pack.gemCost) {
      this.sound.play('invalid')
      this.ui.toast(`Need ${pack.gemCost} Gems`)
      return false
    }
    this.save.gems -= pack.gemCost
    if (this.state === 'build' || this.state === 'battle') {
      this.coins += pack.coins
      this.pushHUD()
      this.persistActiveRun()
    } else {
      this.save.bonusRunCoins = (this.save.bonusRunCoins || 0) + pack.coins
    }
    this.save.achStats = this.save.achStats || {}
    this.save.achStats.shopBuys = (this.save.achStats.shopBuys || 0) + 1
    storeSave(this.save)
    this.sound.play('coin')
    this.ui.toast(`Purchased +${pack.coins} Run Coins!`)
    this.openShop()
    return true
  }

  buyGemPackSimulated(packId) {
    const pack = SHOP_GEM_PACKS.find(p => p.id === packId)
    if (!pack) return false
    this.save.gems = (this.save.gems || 0) + pack.gems
    this.save.achStats = this.save.achStats || {}
    this.save.achStats.shopBuys = (this.save.achStats.shopBuys || 0) + 1
    storeSave(this.save)
    this.sound.play('legendary')
    this.ui.toast(`Demo Purchase: +${pack.gems} Gems granted!`)
    this.openShop()
    return true
  }

  buyWeaponBundle(bundleId, method = 'gems') {
    const bundle = SHOP_WEAPON_BUNDLES.find(b => b.id === bundleId)
    if (!bundle) return false
    const owned = new Set(this.save.ownedShopWeapons || [])
    const unowned = bundle.weaponIds.filter(wid => !owned.has(wid))
    if (!unowned.length) {
      this.ui.toast('Already owned!')
      return false
    }
    if (method === 'gems') {
      if ((this.save.gems || 0) < bundle.gemCost) {
        this.sound.play('invalid')
        this.ui.toast(`Need ${bundle.gemCost} Gems`)
        return false
      }
      this.save.gems -= bundle.gemCost
    } else {
      this.save.gems = (this.save.gems || 0) + (bundle.bundleBonusGems || 0)
    }
    for (const wid of bundle.weaponIds) owned.add(wid)
    this.save.ownedShopWeapons = [...owned]
    this.save.achStats = this.save.achStats || {}
    this.save.achStats.shopBuys = (this.save.achStats.shopBuys || 0) + 1
    if (this.state === 'build') {
      for (const wid of bundle.weaponIds) {
        const w = WEAPONS.find(x => x.id === wid)
        if (w && (w.unlockWave || 0) <= (this.wave || 0) && !this.runWeapons.includes(wid)) {
          this.runWeapons.push(wid)
          this.weaponLevels[wid] = this.weaponLevels[wid] || 1
        }
      }
      this.refreshHotbar()
      this.persistActiveRun()
    }
    storeSave(this.save)
    this.sound.play('legendary')
    this.ui.toast(
      method === 'gems'
        ? `Unlocked ${bundle.name}!`
        : `Demo Bundle: Unlocked ${bundle.name} + ${bundle.bundleBonusGems || 0} Gems!`
    )
    this.openShop()
    return true
  }

  // ---------- Achievements ----------

  unclaimedAchievementsCount() {
    let n = 0
    for (const ach of ACHIEVEMENTS) {
      if (achievementStatus(ach, this.save).claimable) n++
    }
    return n
  }

  checkAchievements() {
    this.save.achievements = this.save.achievements || {}
    let changed = false
    let newlyUnlocked = null
    for (const ach of ACHIEVEMENTS) {
      const st = achievementStatus(ach, this.save)
      if (st.completed && !this.save.achievements[ach.id]?.unlockedAt) {
        this.save.achievements[ach.id] = {
          ...(this.save.achievements[ach.id] || {}),
          unlockedAt: Date.now(),
          claimed: false,
        }
        changed = true
        newlyUnlocked = ach
      }
    }
    if (changed) {
      storeSave(this.save)
      if (newlyUnlocked && !this.demoMode) {
        this.ui.toast(`★ Achievement Ready: ${newlyUnlocked.name}!`)
      }
    }
    return changed
  }

  openAchievements() {
    this.checkAchievements()
    this.ui.showAchievements?.(this.save, ACHIEVEMENTS)
  }

  claimAchievement(achId) {
    const ach = ACHIEVEMENTS.find(a => a.id === achId)
    if (!ach) return false
    const st = achievementStatus(ach, this.save)
    if (!st.claimable) return false
    this.save.achievements = this.save.achievements || {}
    this.save.achievements[ach.id] = {
      unlockedAt: this.save.achievements[ach.id]?.unlockedAt || Date.now(),
      claimed: true,
    }
    this.save.gems = (this.save.gems || 0) + (ach.gems || 0)
    this.save.meta = (this.save.meta || 0) + (ach.fangs || 0)
    if (ach.coins) {
      if (this.state === 'build' || this.state === 'battle') {
        this.coins += ach.coins
        this.pushHUD()
      } else {
        this.save.bonusRunCoins = (this.save.bonusRunCoins || 0) + ach.coins
      }
    }
    storeSave(this.save)
    this.sound.play('upgrade')
    const bits = []
    if (ach.gems) bits.push(`+${ach.gems} Gems`)
    if (ach.fangs) bits.push(`+${ach.fangs} Fangs`)
    if (ach.coins) bits.push(`+${ach.coins}c`)
    this.ui.toast(`Claimed ${ach.name}: ${bits.join(' · ')}`)
    this.ui.showAchievements?.(this.save, ACHIEVEMENTS)
    return true
  }

  claimAllAchievements() {
    let gems = 0
    let fangs = 0
    let coins = 0
    let count = 0
    this.save.achievements = this.save.achievements || {}
    for (const ach of ACHIEVEMENTS) {
      const st = achievementStatus(ach, this.save)
      if (!st.claimable) continue
      this.save.achievements[ach.id] = {
        unlockedAt: this.save.achievements[ach.id]?.unlockedAt || Date.now(),
        claimed: true,
      }
      gems += ach.gems || 0
      fangs += ach.fangs || 0
      coins += ach.coins || 0
      count++
    }
    if (!count) return 0
    this.save.gems = (this.save.gems || 0) + gems
    this.save.meta = (this.save.meta || 0) + fangs
    if (coins > 0) {
      if (this.state === 'build' || this.state === 'battle') {
        this.coins += coins
        this.pushHUD()
      } else {
        this.save.bonusRunCoins = (this.save.bonusRunCoins || 0) + coins
      }
    }
    storeSave(this.save)
    this.sound.play('legendary')
    const bits = []
    if (gems) bits.push(`+${gems} Gems`)
    if (fangs) bits.push(`+${fangs} Fangs`)
    if (coins) bits.push(`+${coins}c`)
    this.ui.toast(`Claimed ${count}: ${bits.join(' · ')}`)
    this.ui.showAchievements?.(this.save, ACHIEVEMENTS)
    return count
  }

  // ---------- Horde Escape Minigame ----------

  startEscape(mapId = 'boot-hill') {
    this.unlockAudio()
    this.escape.start(mapId || 'boot-hill')
  }

  exitEscape() {
    this.escape.cleanup()
    this.ui.hideEscapeHUD?.()
    this.showTitle()
  }

  steerEscape(dx, dy) {
    this.escape.setSteer(dx, dy)
  }

  damageEscapePlayer(dmg = 1, force = true) {
    return this.escape.hitPlayer(dmg, force)
  }

  rotateAim(dir) {
    if (this.movingTurret && this.movePending && this.state === 'build') {
      const mode = this.movingTurret.weapon.aimMode || 'fixed'
      if (mode !== 'fixed' && mode !== 'sweep') return
      this.movePending.angle += dir * Math.PI / 12
      this.ghostAngle = this.movePending.angle
      this.ghostAngleManual = true
      this.sound.play('rotate')
      this.updateGhost(null)
      return
    }
    if (this.pendingPlace && this.state === 'build') {
      this.pendingPlace.angle += dir * Math.PI / 12
      this.ghostAngle = this.pendingPlace.angle
      this.ghostAngleManual = true
      this.sound.play('rotate')
      this.updateGhost(null)
      return
    }
    if (this.selectedTurret && this.state === 'build') {
      const mode = this.selectedTurret.weapon.aimMode || 'fixed'
      if (mode !== 'fixed' && mode !== 'sweep') return
      this.selectedTurret.baseAngle += dir * Math.PI / 12
      this.selectedTurret.angle = this.selectedTurret.baseAngle
      this.selectedTurret.sprite.setRotation(this.selectedTurret.baseAngle || 0)
      this.sound.play('rotate')
      if (this.ghostGfx) {
        this.ghostGfx.clear()
        this.drawTurretRangeOverlay(this.ghostGfx, this.selectedTurret, 1)
      }
      this.drawCoverageOverlay()
      this.saveMapLayout()
      this._markGuidedAimDone()
      this.persistActiveRun()
    } else if (this.selectedWeapon) {
      const w = WEAPONS.find(x => x.id === this.selectedWeapon)
      const mode = w?.aimMode || 'fixed'
      if (!w || (mode !== 'fixed' && mode !== 'sweep')) return
      this.ghostAngleManual = true
      this.ghostAngle += dir * Math.PI / 12
      this.sound.play('rotate')
      this.updateGhost(null)
    }
  }

  flipAim() {
    if (this.state !== 'build') return
    if (this.movingTurret && this.movePending) {
      const mode = this.movingTurret.weapon.aimMode || 'fixed'
      if (mode !== 'fixed' && mode !== 'sweep') return
      this.movePending.angle += Math.PI
      this.ghostAngle = this.movePending.angle
      this.ghostAngleManual = true
      this.sound.play('rotate')
      this.updateGhost(null)
      return
    }
    if (this.pendingPlace) {
      this.pendingPlace.angle += Math.PI
      this.ghostAngle = this.pendingPlace.angle
      this.ghostAngleManual = true
      this.sound.play('rotate')
      this.updateGhost(null)
      return
    }
    if (this.selectedTurret) {
      const mode = this.selectedTurret.weapon.aimMode || 'fixed'
      if (mode !== 'fixed' && mode !== 'sweep') return
      this.selectedTurret.baseAngle += Math.PI
      this.selectedTurret.angle = this.selectedTurret.baseAngle
      this.selectedTurret.sprite.setRotation(this.selectedTurret.baseAngle || 0)
      this.sound.play('rotate')
      if (this.ghostGfx) {
        this.ghostGfx.clear()
        this.drawTurretRangeOverlay(this.ghostGfx, this.selectedTurret, 1)
      }
      this.drawCoverageOverlay()
      this.saveMapLayout()
      this._markGuidedAimDone()
      this.persistActiveRun()
      return
    }
    if (this.selectedWeapon) {
      const w = WEAPONS.find(x => x.id === this.selectedWeapon)
      const mode = w?.aimMode || 'fixed'
      if (!w || (mode !== 'fixed' && mode !== 'sweep')) return
      this.ghostAngleManual = true
      this.ghostAngle += Math.PI
      this.sound.play('rotate')
      this.updateGhost(null)
    }
  }

  snapAimToLane() {
    if (this.state !== 'build') return
    const isMove = !!(this.movingTurret && this.movePending)
    const target = isMove
      ? { x: this.movePending.x, y: this.movePending.y, weapon: this.movingTurret.weapon, stats: this.movingTurret.stats }
      : (this.pendingPlace || this.selectedTurret)
    if (!target) return
    const mode = target.weapon.aimMode || 'fixed'
    if (mode !== 'fixed' && mode !== 'sweep') return
    // Cycle between nearest road point and up-lane/down-lane tangents so one tap always finds a killer angle!
    const near = this.nearestRoutePoint(target.x, target.y)
    const angToNear = Math.atan2(near.y - target.y, near.x - target.x)
    const cands = [angToNear]
    for (const route of this.map.routes || []) {
      for (let i = 0; i < route.length - 1; i++) {
        const s = segDist(target.x, target.y, route[i], route[i + 1])
        if (s.d < (target.stats?.range || target.weapon.range || 300) * 0.92) {
          cands.push(Math.atan2(route[i][1] - target.y, route[i][0] - target.x))
          cands.push(Math.atan2(route[i + 1][1] - target.y, route[i + 1][0] - target.x))
        }
      }
    }
    // Deduplicate angles within ~16 degrees
    const unique = []
    for (const a of cands) {
      if (!unique.some(u => Math.abs(angleLerp(0, a - u, 1)) < 0.28)) unique.push(a)
    }
    const cur = isMove ? this.movePending.angle : (this.pendingPlace ? this.pendingPlace.angle : this.selectedTurret.baseAngle)
    let pickIdx = 0
    for (let i = 0; i < unique.length; i++) {
      if (Math.abs(angleLerp(0, cur - unique[i], 1)) < 0.28) {
        pickIdx = (i + 1) % unique.length
        break
      }
    }
    const nextAng = unique[pickIdx]
    if (isMove) {
      this.movePending.angle = nextAng
      this.ghostAngle = nextAng
      this.ghostAngleManual = true
      this.updateGhost(null)
    } else if (this.pendingPlace) {
      this.pendingPlace.angle = nextAng
      this.ghostAngle = nextAng
      this.ghostAngleManual = true
      this.updateGhost(null)
    } else {
      this.selectedTurret.baseAngle = nextAng
      this.selectedTurret.angle = nextAng
      this.selectedTurret.sprite.setRotation(this.selectedTurret.baseAngle || 0)
      if (this.ghostGfx) {
        this.ghostGfx.clear()
        this.drawTurretRangeOverlay(this.ghostGfx, this.selectedTurret, 1)
      }
      this.drawCoverageOverlay()
      this.saveMapLayout()
      this._markGuidedAimDone()
      this.persistActiveRun()
    }
    this.sound.play('snap')
  }

  // ---------- abilities ----------
  abilityFractions() {
    const out = {}
    for (const a of ABILITIES) {
      const mod = this.abilityMods?.[a.id] || {}
      const extraMissileCd = a.kind === 'missile' ? (this.fx.missileCdPct || 0) : 0
      const cdPct = (this.fx.abilityCdPct || 0) + (mod.cdPct || 0) + extraMissileCd
      const total = Math.max(4, a.cooldown * Math.max(0.25, 1 - cdPct))
      out[a.id] = total > 0 ? clamp(1 - (this.abilityCd[a.id] || 0) / total, 0, 1) : 1
    }
    return out
  }

  armAbility(id) {
    if (this.state !== 'battle') return
    if (!this.runAbilities.includes(id)) return
    const a = ABILITIES.find(a => a.id === id)
    if (!a || this.abilityCd[id] > 0) { this.sound.play('invalid'); return }
    // all abilities are tap-targeted
    this.armedAbility = this.armedAbility === id ? null : id
    this.refreshAbilities()
    this.ui.setHint(this.armedAbility ? `Tap a target for ${a.name}` : '')
    this.sound.play('click')
  }

  fireAbility(id, x, y) {
    const a = ABILITIES.find(a => a.id === id)
    if (!a || !this.runAbilities.includes(id)) return
    const mod = this.abilityMods?.[id] || {}
    const extraMissileDmg = a.kind === 'missile' ? (this.fx.missileDmgPct || 0) : 0
    const extraMissileCd = a.kind === 'missile' ? (this.fx.missileCdPct || 0) : 0
    const dmgPct = (this.fx.abilityDmgPct || 0) + (mod.dmgPct || 0) + extraMissileDmg
    const cdPct = (this.fx.abilityCdPct || 0) + (mod.cdPct || 0) + extraMissileCd
    const abilDmg = a.damage * (1 + dmgPct)
    this.abilityCd[id] = Math.max(4, a.cooldown * Math.max(0.25, 1 - cdPct))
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
          this.explodeAt(mx, my, a.radius * 0.88, abilDmg * 0.72, 0xe89b52, true, 320)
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
          const k0 = this.kills
          for (const e of this.enemiesNear(mx, my, a.radius * 0.62)) this.damageEnemy(e, abilDmg, 'aoe')
          this.recordBlastKills(this.kills - k0)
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
      const k0 = this.kills
      for (const e of this.enemiesNear(x, y, a.radius)) {
        e.stunUntil = Math.max(e.stunUntil, this.time + 3.5)
        this.applySlow(e, 0.52, 5.2)
        if (hitCount < 10 && Math.random() < 0.6) {
          this.playFxSheet('fx_frost_hit', e.x, e.y, { size: 58, depth: 11 })
          hitCount++
        }
        this.damageEnemy(e, abilDmg, 'aoe')
      }
      this.recordBlastKills(this.kills - k0)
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
          const k0 = this.kills
          for (const e of targets) {
            const dx = x - e.x, dy = y - e.y
            const d = Math.hypot(dx, dy) || 1
            const weight = e.def.behavior === 'boss' ? 0.15 : e.def.behavior === 'brute' ? 0.42 : 1
            const pull = isFinal ? -230 : 185
            e.kbTargetS = clamp((e.kbTargetS || 0) + ((dx * (e.tx || 0) + dy * (e.ty || 1)) / d) * pull * weight * 0.28, -110, 60)
            e.kbTargetLat = clamp((e.kbTargetLat || 0) + ((dx * (e.nx || 1) + dy * (e.ny || 0)) / d) * pull * weight * 0.16, -42, 42)
            this.applySlow(e, 0.58, 3.2)
            this.damageEnemy(e, abilDmg * (isFinal ? 0.65 : 0.45), 'aoe')
          }
          this.recordBlastKills(this.kills - k0)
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
    this.refreshAbilities()
  }

  applyBlastKnockback(x, y, radius, power = 175) {
    for (const e of this.enemiesNear(x, y, radius)) {
      const dx = e.x - x, dy = e.y - y
      const d = Math.hypot(dx, dy) || 1
      const falloff = clamp(1 - (d / Math.max(1, radius)) * 0.55, 0.35, 1)
      const weight = e.def.behavior === 'boss' ? 0.14 : e.def.behavior === 'brute' ? 0.38 : e.def.behavior === 'armored' ? 0.65 : 1
      const along = (dx * (e.tx || 0) + dy * (e.ty || 1)) / d
      const side = (dx * (e.nx || 1) + dy * (e.ny || 0)) / d
      e.kbTargetS = clamp((e.kbTargetS || 0) + (along * 0.55 - 0.45) * power * falloff * weight * 0.3, -110, 50)
      e.kbTargetLat = clamp((e.kbTargetLat || 0) + side * power * falloff * weight * 0.16, -42, 42)
    }
  }

  explodeAt(x, y, radius, damage, tint, big = false, knockForce = null, cluster = 0) {
    // Blasts must READ as blasts: fireball + double shockwave + debris +
    // scorch + shake + a carved hole in the river that refills.
    const now = this.time
    if (big || now - (this.lastExplodeFx || 0) > 0.09) {
      this.lastExplodeFx = now
      this.playFxSheet('fx_explosion', x, y, { size: Math.max(120, radius * 2.6), tint: tint || 0xffd2a0, depth: 11 })
      this.spawnPuff(x, y, 0.5, 1.7, 0.32, 0xffe2b0, 0.85)
      this.addRing(x, y, radius * 1.15, 0xffc46a, 0.4, 6)
      this.addRing(x, y, radius * 0.68, 0xfff0c8, 0.28, 4.5)
      this.burst(x, y, tint ?? 0xf0a050, big ? 26 : 13, big ? 340 : 230)
      this.burst(x, y, 0x5a4632, big ? 10 : 5, 200) // debris chunks
      if (big) {
        this.addDecal(x, y, radius * 0.78, 0x241608, 0.46, 8)
        this.hitStop = Math.max(this.hitStop, 0.028)
      }
    }
    if (cluster > 0) {
      for (let i = 0; i < cluster; i++) {
        const a = (i / cluster) * Math.PI * 2 + Math.random() * 0.7
        const d = radius * (0.55 + Math.random() * 0.4)
        this.explodeAt(x + Math.cos(a) * d, y + Math.sin(a) * d, radius * 0.48, damage * 0.38, tint, false, 130, 0)
      }
    }
    this.applyBlastKnockback(x, y, radius, knockForce ?? (big ? 275 : 170))
    const k0 = this.kills
    for (const e of this.enemiesNear(x, y, radius)) {
      const d = Math.hypot(e.x - x, e.y - y)
      const falloff = 1 - 0.55 * clamp(d / Math.max(1, radius), 0, 1) // centre full, rim 45%
      this.damageEnemy(e, damage * falloff, 'aoe')
    }
    this.recordBlastKills(this.kills - k0)
    this.shake(big ? 150 : 70, big ? 0.0042 : 0.0016)
  }

  recordBlastKills(delta) {
    if (!this.demoMode && delta > (this.biggestBlastKills || 0)) {
      this.biggestBlastKills = delta
    }
  }

  syncKillMilestoneCursor() {
    let idx = 0
    while (idx < KILL_MILESTONES.length && this.kills >= KILL_MILESTONES[idx]) idx++
    this.nextKillMilestoneIdx = idx
    if (idx < KILL_MILESTONES.length) {
      this.nextKillMilestone = KILL_MILESTONES[idx]
    } else {
      const last = KILL_MILESTONES[KILL_MILESTONES.length - 1]
      this.nextKillMilestone = last + (Math.floor((this.kills - last) / 5000) + 1) * 5000
    }
  }

  // ---------- spawning & enemies ----------
  spawnEnemy(def, hpMul, speedMul, forcedEdgeId = null) {
    const spawnIds = this.spawnEdgeIds?.length ? this.spawnEdgeIds : (this.graphEdges?.[0] ? [this.graphEdges[0].id] : [])
    const edgeId = forcedEdgeId && this.graphById?.has(forcedEdgeId)
      ? forcedEdgeId
      : (spawnIds.length ? this.chooseEdge(spawnIds) : null)
    const edge = edgeId ? this.graphById.get(edgeId) : null
    const spline = edge?.spline || null
    const route = edge?.pts || this.map.routes?.[0] || [[0, 0], [this.worldW, this.worldH / 2]]
    this.spawnCounts = this.spawnCounts || {}
    if (edgeId) this.spawnCounts[edgeId] = (this.spawnCounts[edgeId] || 0) + 1
    this.riverLaneIdx = ((this.riverLaneIdx || 0) + 7) % RIVER_LANES.length
    const baseLane = RIVER_LANES[this.riverLaneIdx]
    const laneFrac = clamp(baseLane + (Math.random() - 0.5) * 0.06, -0.94, 0.94)
    // Gate mouth: arc-length 0 is offscreen at the gate; small stagger so
    // packs pour in as a continuous river, never materialising mid-map.
    const spawnS = Math.random() * 14
    const startPos = edge ? this.sampleEdge(edge, spawnS, laneFrac) : null
    const sx = startPos ? startPos.x : route[0][0]
    const sy = startPos ? startPos.y : route[0][1]
    const variantTintPre = {
      bomber: 0xff9a3c, necro: 0xc99aff, healer: 0x8fe08a,
      brute: 0xd63a4a, ghost: 0xbfe8ff, splitter: 0xff7a3c, boss: 0xf2b81e,
    }[def.behavior]
    const useMapPatch = !variantTintPre && def.id !== 'golden_skeleton'
    const mapPatchKey = 'enemy_patch_' + (this.baseMap?.id || this.map?.id || 'boot-hill')
    const isSpecialSilhouette = def.behavior === 'flying' || def.behavior === 'burrower' || def.behavior === 'healer' || def.behavior === 'shield' || def.behavior === 'ghost' || def.behavior === 'splitter'
    const specialTexKey = 'enemy_' + def.id
    const chosenTexKey = (isSpecialSilhouette && this.scene.textures.exists(specialTexKey))
      ? specialTexKey
      : (useMapPatch && this.scene.textures.exists(mapPatchKey) ? mapPatchKey : 'enemy_patch')
    const sprite = this.acquireEnemySprite(chosenTexKey, sx, sy)
    if (def.behavior === 'flying') sprite.setDepth(9.15)
    else sprite.setDepth(9)
    const isStandard = !this.demoMode && def.behavior !== 'boss' && def.id !== 'golden_skeleton'
    let elite = null
    const effEliteChance = (this.plan?.eliteChance || 0) * (this.raidPhase?.eliteMul || 1)
    if (isStandard && effEliteChance > 0 && Math.random() < effEliteChance) {
      const avail = ELITE_MODS.filter(m => this.wave >= m.minWave)
      if (avail.length > 0) {
        let wSum = 0
        for (const m of avail) wSum += m.weight
        let r = Math.random() * wSum
        for (const m of avail) { r -= m.weight; if (r <= 0) { elite = m; break } }
        if (!elite) elite = avail[0]
      }
    }
    // Readable goblin bodies (~8-11px at 390px phone width) packed shoulder-to-shoulder
    // into a solid channel river, with heavies/elites/bosses proportionally larger.
    const isHeavy = def.behavior === 'brute' || def.behavior === 'splitter' || def.behavior === 'boss'
    const scaleFactor = elite ? 1.06 : isHeavy ? 1.02 : 0.82
    const baseScale = (def.scale || 1) * scaleFactor * (elite ? elite.scaleMul : 1)
    sprite.setScale(baseScale)
    const initFrame = Math.floor(Math.random() * 4)
    sprite.setFrame(initFrame)
    const hordeHex = this.map?.palette?.horde || '#f5f1e2'
    const variantTint = variantTintPre
    let patchTint
    if (def.id === 'golden_skeleton') patchTint = 0xf5c542
    else if (variantTint) patchTint = variantTint
    else if (useMapPatch && this.scene.textures.exists(mapPatchKey)) {
      const f = Math.random() < 0.08 ? 255 : Math.round(255 * (0.78 + Math.random() * 0.22))
      patchTint = (f << 16) | (f << 8) | f
    } else {
      patchTint = parseInt(hordeHex.slice(1), 16)
      const f = Math.random() < 0.08 ? 1.0 : 0.78 + Math.random() * 0.22
      const r = Math.min(255, ((patchTint >> 16) & 255) * f) | 0
      const g = Math.min(255, ((patchTint >> 8) & 255) * f) | 0
      const b = Math.min(255, (patchTint & 255) * f) | 0
      patchTint = (r << 16) | (g << 8) | b
    }
    sprite.setTint(patchTint)
    const eliteHpBoost = elite ? (1 + (this.fx?.eliteHpPct || 0)) : 1
    const hp = Math.max(0.2, def.hp * hpMul * (elite ? elite.hpMul : 1) * eliteHpBoost)
    const armor = (def.armor || 0) + (this.demoMode ? 0 : (this.plan?.armorBonus || 0)) + (elite ? elite.armorAdd : 0)
    const curseSpeedMul = 1 + (this.demoMode ? 0 : (this.fx?.enemySpeedPct || 0))
    const e = {
      def, sprite, hp, maxHp: hp, armor, elite, rewardMul: elite ? elite.rewardMul : 1,
      stackCount: 1,
      route, routeIdx: 0, edgeId, spline, wp: 1, laneFrac, s: spawnS, kbS: 0, kbLat: 0, tx: startPos?.tx || 0, ty: startPos?.ty || 1, nx: startPos?.nx || 1, ny: startPos?.ny || 0, travelled: 0, stuckT: 0,
      x: sx, y: sy,
      ox: 0, oy: 0,
      speed: def.speed * speedMul * curseSpeedMul * (elite ? elite.speedMul : 1) * (0.95 + Math.random() * 0.10),
      kbx: 0, kby: 0, jostlePhase: Math.random() * Math.PI * 2,
      slowMul: 1, slowUntil: 0, stunUntil: 0, turnUntil: 0,
      dotDps: 0, dotUntil: 0, dotKind: null, abilityTimer: 2 + Math.random() * 2,
      eliteTimer: 2.5 + Math.random() * 3.5, shieldUntil: 0,
      burrowed: false, burrowTimer: def.behavior === 'burrower' ? (2.2 + Math.random() * 1.4) : 0,
      dead: false, golden: false,
      flashing: false, flashUntil: 0,
      _animPaused: false, _flipX: false, _frame: initFrame, _tintKey: 'patch', _patchTint: patchTint,
    }
    if (def.behavior === 'ghost') sprite.setAlpha(0.68)
    else sprite.setAlpha(1)
    this.enemies.push(e)
    this._gridDirty = true
    return e
  }

  pickEnemyDef(bias = null) {
    const mix = this.plan.mix
    let total = 0
    const weights = mix.map((m) => {
      let w = m.weight
      if (bias) {
        const def = ENEMIES.find(e => e.id === m.enemy)
        const b = def?.behavior
        if (bias === 'swarm' && (b === 'runner' || b === 'normal')) w *= 1.5
        else if (bias === 'heavy' && (b === 'armored' || b === 'brute' || b === 'shield' || b === 'splitter' || b === 'necro')) w *= 1.85
      }
      total += w
      return w
    })
    let r = Math.random() * total
    for (let i = 0; i < mix.length; i++) {
      r -= weights[i]
      if (r <= 0) return ENEMIES.find(e => e.id === mix[i].enemy) || ENEMIES[0]
    }
    return ENEMIES[0]
  }

  // Big goblins: same horde creature, unnamed, no banner/label — just
  // bigger in proportion to power and a different color. Integer leak
  // by size (mini 10 / boss 25), one special ability.
  decorateBoss(e, kind) {
    const style = bossStyleFor(this.baseMap || this.map)[kind]
    e.isBoss = kind === 'boss'
    e.isMiniBoss = kind === 'mini'
    e.bossAbility = style.ability
    e.leakOverride = kind === 'boss' ? 25 : 10
    e.abilityTimer = 4 + Math.random() * 2
    e._patchTint = style.tint
    e.sprite.setTint(style.tint)
    e._tintKey = 'patch'
    const power = 1 + Math.min(0.8, Math.max(0, (this.wave || 1) - 3) * 0.05)
    e.sprite.setScale((kind === 'boss' ? 2.35 : 1.65) * power)
    this.addRing(e.x, e.y, kind === 'boss' ? 90 : 62, style.tint, 0.5, 5)
    return e
  }

  // Escort swarm: boss/mini-boss NEVER walk an empty channel — a pack of
  // normal/elite goblins pours from the same gate around them, so they
  // arrive embedded in the river.
  spawnEscort(edgeId, count) {
    const maxAlive = RUN_CONFIG.maxAliveEnemies || 240
    const grunt = ENEMIES.find(x => x.id === 'skeleton') || ENEMIES[0]
    const runner = ENEMIES.find(x => x.id === 'runner') || grunt
    const armored = ENEMIES.find(x => x.id === 'armored') || grunt
    const brute = ENEMIES.find(x => x.id === 'brute') || grunt
    for (let i = 0; i < count && this.enemies.length < maxAlive; i++) {
      const roll = Math.random()
      const def = roll < 0.06 ? brute : roll < 0.22 ? armored : roll < 0.45 ? runner : grunt
      this.spawnEnemy(def, this.plan.hpMul, this.plan.speedMul, edgeId)
    }
  }

  updateSpawning(dt) {
    if (this.spawnLeft <= 0) return
    const maxAlive = RUN_CONFIG.maxAliveEnemies || 240
    if (this.enemies.length >= maxAlive) return
    this.spawnTimer -= dt
    const routes = this.map.routes || []
    if (!routes.length) return
    let spawnedThisTick = 0
    while (this.spawnTimer <= 0 && this.spawnLeft > 0 && spawnedThisTick < 48) {
      if (this.enemies.length >= maxAlive) break
      const spawnedNow = this.plan.total - this.spawnLeft
      const phaseFrac = spawnedNow / Math.max(1, this.plan.total)
      const phase = raidPhaseAt(phaseFrac)
      if (!this.raidPhase || this.raidPhase.id !== phase.id) {
        this.raidPhase = phase
        if (phase.tone === 'surge' || phase.tone === 'elite' || phase.tone === 'final') {
          this.sound.play('surgeDrum')
        }
        this.pushHUD()
      }
      // Continuous wall-to-wall micro-rows across all river lanes (no 3s clump gaps!)
      const pack = Math.min(this.spawnLeft, 6, maxAlive - this.enemies.length, 48 - spawnedThisTick)
      if (pack <= 0) break
      const effInterval = this.plan.interval / Math.max(0.5, phase.rateMul || 1)
      this.spawnTimer += effInterval * pack
      spawnedThisTick += pack
      for (let p = 0; p < pack && this.spawnLeft > 0; p++) {
        if (this.enemies.length >= maxAlive) break
        this.spawnLeft--
        const bossCount = typeof this.plan.boss === 'number' ? this.plan.boss : (this.plan.boss ? 1 : 0)
        const miniCount = this.plan.miniBoss || 0
        const spawnedSoFar = this.plan.total - this.spawnLeft
        const frac = spawnedSoFar / Math.max(1, this.plan.total)
        const prevFrac = (spawnedSoFar - 1) / Math.max(1, this.plan.total)
        const crosses = (start, span, count) => {
          if (count <= 0 || spawnedSoFar <= 0) return false
          for (let i = 0; i < count; i++) {
            const thresh = start + span * i / count
            if (prevFrac < thresh && frac >= thresh) return true
          }
          return false
        }
        // Boss embedded in elite spike (66%+); mini-boss in surge (36%+).
        const isBoss = crosses(0.66, 0.30, bossCount)
        const isMini = !isBoss && crosses(0.36, 0.48, miniCount)
        const bossId = this.plan.bossId || this.baseMap?.bossId || 'grave_king'
        const def = (isBoss || isMini)
          ? (ENEMIES.find(e => e.id === bossId) || ENEMIES.find(e => e.behavior === 'boss') || this.pickEnemyDef(phase.bias))
          : this.pickEnemyDef(phase.bias)
        const hpMul = isBoss ? (this.plan.bossHpMul || this.plan.hpMul)
          : isMini ? (this.plan.miniHpMul || this.plan.hpMul * 0.3)
          : this.plan.hpMul
        if (this.plan.event === 'golden-rush' && spawnedSoFar > 0 && spawnedSoFar % 1100 === 0) {
          const golden = ENEMIES.find(e2 => e2.id === 'golden_skeleton')
          if (golden) { const g = this.spawnEnemy(golden, 1, this.plan.speedMul); g.golden = true; g.sprite.setScale(1.1); g.sprite.setTint(0xf5d674); g._tintKey = 'gold' }
        }
        const e = this.spawnEnemy(def, hpMul, this.plan.speedMul)
        if (isBoss || isMini) {
          const kind = isBoss ? 'boss' : 'mini'
          this.decorateBoss(e, kind)
          // Escort swarm from the same gate, before AND after in the
          // stream, so the boss is always inside the river — never alone.
          this.spawnEscort(e.edgeId, isBoss ? 220 : 120)
        }
      }
    }
  }

  updateDemoSpawning(dt) {
    if (!this.spawnEdgeIds?.length || this.enemies.length >= 1500) return
    this.demoSpawnTimer -= dt
    if (this.demoSpawnTimer > 0) return
    this.demoSpawnTimer = 0.016
    const grunt = ENEMIES.find(e => e.id === 'skeleton') || ENEMIES[0]
    const runner = ENEMIES.find(e => e.id === 'runner') || grunt
    const armored = ENEMIES.find(e => e.id === 'armored') || grunt
    for (let i = 0; i < 16; i++) {
      const roll = Math.random()
      const def = roll < 0.14 ? armored : (roll < 0.34 ? runner : grunt)
      this.spawnEnemy(def, 1.45, 1.05)
    }
  }

  // NO-TELEPORT guarantee: whatever the path geometry does (lane offset
  // swinging around a sharp fork bend, knockback + blend + lateral
  // convergence stacking), an enemy's visible position never moves more
  // than 1.45x its walk speed in one frame. It lags a few units behind
  // its arc point for a frame or two, then catches up — flow, not jumps.
  clampDisplacement(e, dt) {
    if (e._prevX == null) { e._prevX = e.x; e._prevY = e.y; return }
    const cap = e.speed * (e._chargeMul || 1) * dt * 1.35 + 0.3
    const dx = e.x - e._prevX
    const dy = e.y - e._prevY
    const d = Math.hypot(dx, dy)
    if (d > cap && d > 0.001) {
      e.x = e._prevX + (dx / d) * cap
      e.y = e._prevY + (dy / d) * cap
    }
    e._prevX = e.x
    e._prevY = e.y
  }

  updateEnemies(dt) {
    const pits = this.pits || []
    const mech = this.map.mechanic
    const blizzardActive = mech?.type === 'blizzard' && this.time < (this.blizzardUntil || 0)
    for (const e of this.enemies) {
      if (e.dead) continue
      // DoT
      if (e.dotUntil > this.time && e.dotDps > 0) {
        e.hp -= e.dotDps * dt
        if (e.hp <= 0) { this.killEnemy(e); continue }
      }
      // Knockback: offsets approach their target at a capped rate
      // (<=0.5x walk speed) so displacement never exceeds 1.5x speed*dt —
      // no teleporting backwards. Targets then relax back to the lane.
      {
        const cap = Math.max(10, e.speed * 0.2) * dt
        const approach = (cur, tgt) => cur + clamp(tgt - cur, -cap, cap)
        e.kbS = approach(e.kbS || 0, e.kbTargetS || 0)
        e.kbLat = approach(e.kbLat || 0, e.kbTargetLat || 0)
        const relax = Math.max(14, e.speed * 0.35) * dt
        e.kbTargetS = approach(e.kbTargetS || 0, 0) === (e.kbTargetS || 0) ? (e.kbTargetS || 0)
          : (e.kbTargetS || 0) + clamp(0 - (e.kbTargetS || 0), -relax, relax)
        e.kbTargetLat = (e.kbTargetLat || 0) + clamp(0 - (e.kbTargetLat || 0), -relax, relax)
        // Lateral lane position converges at capped rate (floor limits
        // narrow/widen at forks — no sideways teleport).
        if (e.latCur != null && e.latTarget != null) {
          e.latCur += clamp(e.latTarget - e.latCur, -Math.max(8, e.speed * 0.15) * dt, Math.max(8, e.speed * 0.15) * dt)
        }
        // Edge-transition blend decays at capped rate (flow around corner).
        if (e.blendX || e.blendY) {
          const bl = Math.hypot(e.blendX, e.blendY)
          const step = Math.min(bl, Math.max(12, e.speed * 0.25) * dt)
          if (bl > 0.01) { e.blendX -= (e.blendX / bl) * step; e.blendY -= (e.blendY / bl) * step }
          else { e.blendX = 0; e.blendY = 0 }
        }
      }
      if (e.flashing && this.time >= e.flashUntil) {
        e.flashing = false
        e.sprite.setTintMode(Phaser.TintModes.MULTIPLY)
        e._tintKey = ''
      }
      const stunned = this.time < e.stunUntil
      if (stunned) {
        if (!e._animPaused) {
          e.sprite.anims.pause()
          e._animPaused = true
        }
        this.placeOnArc(e)
        this.clampDisplacement(e, dt)
        e.sprite.setPosition(e.x, e.y)
        if (!e.flashing && e._tintKey !== 'stun') {
          e.sprite.setTint(0x9be2f5)
          e._tintKey = 'stun'
        }
        continue
      }
      if (e._animPaused) {
        e.sprite.anims.resume()
        e._animPaused = false
      }
      if (this.time >= e.slowUntil) e.slowMul = 1
      let mul = this.time < e.slowUntil ? e.slowMul : 1
      const res = clamp(e.def.slowResist || 0, 0, 0.95)
      if (blizzardActive) {
        const bSlow = (mech.slow || 0.45) * (1 - res)
        mul = Math.min(mul, 1 - bSlow)
      }
      // moonlight weakening
      if (mech?.type === 'moonlight') {
        e.moonlit = false
        for (const [zx, zy, zr] of mech.zones || []) {
          if (dist2(e.x, e.y, zx, zy) < zr * zr) {
            mul *= 1 - ((mech.enemySlowPct || 15) / 100) * (1 - res)
            e.moonlit = true
          }
        }
      }
      // quicksand continuous slow + DPS
      if (mech?.type === 'quicksand' && !this.demoMode) {
        for (const [zx, zy, zr] of mech.zones || []) {
          if (dist2(e.x, e.y, zx, zy) < zr * zr) {
            mul *= 1 - ((mech.slowPct || 45) / 100) * (1 - res)
            e.hp -= (mech.dps || 12) * (this.plan?.hpMul || 0.03) * 0.06 * dt
            if (e.hp <= 0) { this.killEnemy(e); break }
          }
        }
        if (e.dead) continue
      }
      if (e.def.behavior === 'ghost' && mul < 0.55) mul = 0.55
      // Elite modifier ongoing abilities: Regenerating & Shielded
      if (e.elite && !this.demoMode) {
        if (e.elite.id === 'regen' && e.hp < e.maxHp) {
          e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.035 * dt)
        } else if (e.elite.id === 'shielded') {
          e.eliteTimer = (e.eliteTimer ?? 3) - dt
          if (e.eliteTimer <= 0) {
            e.eliteTimer = 6.2
            e.shieldUntil = Math.max(e.shieldUntil || 0, this.time + 2.2)
          }
        }
      }
      // Boss/mini-boss special abilities (per map): summon / charge /
      // shield / regen. Summoned goblins join at the boss's gate and flow
      // in — nothing materialises mid-map.
      if (e.bossAbility && !this.demoMode) {
        if (e.bossAbility === 'regen') {
          e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.012 * dt)
        }
        e._chargeMul = (e.bossAbility === 'charge' && this.time < (e.chargeUntil || 0)) ? 1.8 : 1
        mul *= e._chargeMul
        e.abilityTimer -= dt
        if (e.abilityTimer <= 0) {
          if (e.bossAbility === 'summon') {
            e.abilityTimer = 7
            this.spawnEscort(e.edgeId, e.isBoss ? 60 : 36)
            this.addRing(e.x, e.y, 70, 0xf0d488, 0.4, 4)
            this.floatText(e.x, e.y - 34, 'SUMMONS THE SWARM!', '#ffe27c')
          } else if (e.bossAbility === 'charge') {
            e.abilityTimer = 8
            e.chargeUntil = this.time + 2.2
            this.floatText(e.x, e.y - 34, 'CHARGE!', '#ffb08a')
            this.playAt('warning', e.x)
          } else if (e.bossAbility === 'shield') {
            e.abilityTimer = 9
            e.shieldUntil = this.time + 3
            this.addRing(e.x, e.y, 64, 0x9fd4e8, 0.55, 5)
            this.floatText(e.x, e.y - 34, 'SHIELDED!', '#bfe8ff')
          } else if (e.bossAbility === 'regen') {
            e.abilityTimer = 6
            this.addRing(e.x, e.y, 58, 0x8ce078, 0.45, 4)
            this.floatText(e.x, e.y - 34, 'REGENERATING', '#b8f0a8')
          }
        }
      }
      // ARC-LENGTH FLOW: progress s only ever increases (except decaying
      // knockback offset), lane is stable, speed constant per type. No
      // waypoint chasing, lane snapping, corner cutting or fork hesitation.
      const edge = this.graphById?.get(e.edgeId)
      if (edge) {
        const turnMul = this.time < e.turnUntil ? 0 : 1
        const ds = e.speed * mul * turnMul * dt
        e.s = (e.s || 0) + ds
        e.travelled = (e.travelled || 0) + ds
        let guard = 0
        while (e.s >= edge.length && guard++ < 6) {
          const overflow = e.s - edge.length
          if (!this.advanceEdge(e, overflow)) break
          if (e.dead) break
          const ne = this.graphById?.get(e.edgeId)
          if (!ne || e.s < ne.length) break
        }
        if (e.dead) continue
        this.placeOnArc(e)
        this.clampDisplacement(e, dt)
        const flip = (e.tx || 0) < 0
        if (flip !== e._flipX) { e.sprite.setFlipX(flip); e._flipX = flip }
      } else {
        this.leakEnemy(e); continue
      }
      e.sprite.setPosition(e.x, e.y)
      const gf = ((this.time * 9 + e.jostlePhase * 2) | 0) & 3
      if (gf !== e._frame) { e._frame = gf; e.sprite.setFrame(gf) }
      if (!e.flashing) {
        let tintKey = 'patch'
        let tintCol = e._patchTint || 0xffffff
        if (e.dotUntil > this.time && e.dotKind === 'acid') { tintKey = 'acid'; tintCol = 0x9fd068 }
        else if (e.dotUntil > this.time && e.dotKind === 'coral') { tintKey = 'coral'; tintCol = 0x6ce0d0 }
        else if (e.dotUntil > this.time) { tintKey = 'fire'; tintCol = 0xf2a460 }
        else if (this.time < e.slowUntil || blizzardActive) { tintKey = 'slow'; tintCol = 0x9cd4e0 }
        else if (e.golden) { tintKey = 'gold'; tintCol = 0xf5d674 }
        
        if (e._tintKey !== tintKey) {
          e.sprite.setTint(tintCol)
          e._tintKey = tintKey
        }
      }
      // road traps (burrow pits, whirlpools, briar snares) — flying enemies soar right over them
      if (e.def.behavior !== 'flying') for (const pit of pits) {
        if (pit.filled < pit.capacity && dist2(e.x, e.y, pit.x, pit.y) < pit.radius ** 2) {
          pit.filled++
          const burstCol = pit.trapKind === 'whirlpool' ? 0x6caab8 : pit.trapKind === 'briar' ? 0x5c7c44 : 0x8a6b48
          this.burst(pit.x, pit.y, burstCol, 8, 95)
          if (pit.isImage && pit.sprite?.active) {
            this.scene.tweens.killTweensOf(pit.sprite)
            pit.sprite.setScale((pit.baseScaleX || 1) * 1.16, (pit.baseScaleY || 1) * 0.86)
            this.scene.tweens.add({
              targets: pit.sprite,
              scaleX: pit.baseScaleX || 1,
              scaleY: pit.baseScaleY || 1,
              duration: 150,
              ease: 'Back.Out',
            })
          }
          this.playAt('pitFall', pit.x)
          this.killEnemy(e, false)
          this.updatePitVisual(pit)
          break
        }
      }
      if (e.dead) continue
      // burrower cycle: periodically dives underground (heavy resist) & surfaces
      if (e.def.behavior === 'burrower' && !this.demoMode) {
        e.burrowTimer -= dt
        if (e.burrowTimer <= 0) {
          e.burrowed = !e.burrowed
          e.burrowTimer = e.burrowed ? 2.2 : 3.0
          e.sprite.setAlpha(e.burrowed ? 0.42 : 1)
          if (this.time - (this._lastBurrowFx || 0) > 0.25) {
            this._lastBurrowFx = this.time
            this.burst(e.x, e.y + 4, 0x8f6b44, 5, 75)
          }
        }
      }
      // necromancer aura: revive a corpse nearby
      if (e.def.behavior === 'necro' && !this.demoMode) {
        e.abilityTimer -= dt
        if (e.abilityTimer <= 0) {
          e.abilityTimer = 4
          const corpse = this.corpses.find(c => dist2(c.x, c.y, e.x, e.y) < 190 ** 2)
          if (corpse) {
            corpse.life = 0
            const grunt = ENEMIES.find(x => x.behavior === 'normal') || ENEMIES[0]
            const revived = this.spawnEnemy(grunt, this.plan.hpMul, this.plan.speedMul, e.edgeId)
            revived.s = e.s; revived.laneFrac = e.laneFrac; revived.edgeId = e.edgeId
            revived.spline = e.spline
            this.placeOnArc(revived); revived._prevX = revived.x; revived._prevY = revived.y; revived.sprite.setPosition(revived.x, revived.y)
            this.playFxSheet('fx_spawn', corpse.x, corpse.y, { size: 92, tint: 0xd0c29e, depth: 9 })
          }
        }
      }
      // healer aura (swamp_shaman): restore 18% maxHp to allies within 165px every 3.5s
      if (e.def.behavior === 'healer' && !this.demoMode) {
        e.abilityTimer -= dt
        if (e.abilityTimer <= 0) {
          e.abilityTimer = 3.5
          let healed = false
          for (const ally of this.enemiesNear(e.x, e.y, 165)) {
            if (ally.dead || ally.hp >= ally.maxHp) continue
            ally.hp = Math.min(ally.maxHp, ally.hp + ally.maxHp * 0.18)
            healed = true
          }
          if (healed) {
            if (this.scene.textures.exists('heal_ring')) {
              const ring = this.scene.add.image(e.x, e.y, 'heal_ring').setDepth(9.4).setScale(0.35).setAlpha(0.92)
              this.fxLayer.add(ring)
              this.effects.push({
                sprite: ring, life: 0.48, maxLife: 0.48,
                startScale: 0.35, endScale: 2.35, baseAlpha: 0.92, fadeOnly: true,
              })
            }
            this.addRing(e.x, e.y, 165, 0x6ac488, 0.42, 3.2)
            this.playAt('heal', e.x)
          }
        }
      }
    }
    // In-place compaction (zero array allocation in 5,000-enemy hot loop)
    let write = 0
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]
      if (!e.dead) this.enemies[write++] = e
    }
    this.enemies.length = write
    this.rebuildEnemyGrid()
  }

  spawnAllySkeleton(fromEnemy) {
    if (!this.scene || this.allies.length >= 18) return
    const tex = this.scene.textures.exists('ally_skeleton') ? 'ally_skeleton' : 'enemy_skeleton'
    const sprite = this.scene.add.sprite(fromEnemy.x, fromEnemy.y, tex, 0).setDepth(4.2)
    sprite.setScale(0.62)
    if (tex !== 'ally_skeleton') sprite.setTint(0x88e8dc)
    if (tex === 'ally_skeleton' && this.scene.anims.exists('ally_skeleton_walk')) {
      sprite.play('ally_skeleton_walk')
    } else if (this.scene.anims.exists('enemy_skeleton_walk')) {
      sprite.play({ key: 'enemy_skeleton_walk', frameRate: 9 })
    }
    this.enemyLayer.add(sprite)
    const startWp = Math.max(0, (fromEnemy.wp || 1) - 1)
    this.allies.push({
      sprite,
      x: fromEnemy.x,
      y: fromEnemy.y,
      route: fromEnemy.route,
      routeIdx: 0,
      edgeId: fromEnemy.edgeId,
      spline: fromEnemy.spline || null,
      wp: startWp,
      laneFrac: clamp((fromEnemy.laneFrac || 0) * 0.5, -0.5, 0.5),
      speed: 108,
      dmg: 22 + this.wave * 4,
      life: 14,
      dead: false,
    })
  }

  updateAllies(dt) {
    if (!this.allies || !this.allies.length) return
    for (const ally of this.allies) {
      if (ally.dead) continue
      ally.life -= dt
      if (ally.life <= 0) {
        ally.dead = true
        ally.sprite?.destroy?.()
        continue
      }
      // Collide with first enemy reached and detonate in an AoE burst
      const hit = this.enemies.find(e => !e.dead && dist2(e.x, e.y, ally.x, ally.y) < 28 ** 2)
      if (hit) {
        this.explodeAt(ally.x, ally.y, 56, ally.dmg, 0x8ce8d8)
        this.burst(ally.x, ally.y, 0xd8f8f0, 7, 120)
        ally.dead = true
        ally.sprite?.destroy?.()
        continue
      }
      let tx, ty
      if (ally.spline && ally.spline.length > 0) {
        const sp = ally.spline[ally.wp]
        if (!sp) { ally.dead = true; ally.sprite?.destroy?.(); continue }
        const lat = clamp(ally.laneFrac * Math.max(12, (sp.halfW || 44) - 10), (sp.latMin ?? -60) + 9, (sp.latMax ?? 60) - 9)
        tx = sp.x + (sp.nx || 0) * lat
        ty = sp.y + (sp.ny || 0) * lat
      } else if (ally.route && ally.route[ally.wp]) {
        tx = ally.route[ally.wp][0]
        ty = ally.route[ally.wp][1]
      } else {
        ally.dead = true
        ally.sprite?.destroy?.()
        continue
      }
      const dx = tx - ally.x, dy = ty - ally.y
      const d = Math.hypot(dx, dy)
      if (d < 24) {
        ally.wp--
        if (ally.wp < 0) {
          ally.dead = true
          ally.sprite?.destroy?.()
          continue
        }
      } else if (d > 1) {
        const v = ally.speed * dt
        ally.x += (dx / d) * v
        ally.y += (dy / d) * v
        ally.sprite?.setFlipX?.(dx < 0)
      }
      ally.sprite?.setPosition?.(ally.x, ally.y)
      ally.sprite?.setDepth?.(4.2 + ally.y / 10000)
    }
    this.allies = this.allies.filter(a => !a.dead)
  }

  // Keep-hit vibration: small pulse per leak, aggregated so a leaking
  // swarm never buzzes continuously (max ~2.5 pulses/sec). Brute/boss
  // leaks hit harder; keep fall gets its own pattern. Settings toggle
  // (default on), never while hidden or after game over.
  vibrateKeepHit(leakDmg) {
    try {
      if (this.save?.settings?.vibration === false) return
      if (typeof navigator === 'undefined' || !navigator.vibrate) return
      if (typeof document !== 'undefined' && document.hidden) return
      if (this.state !== 'battle') return
      const now = performance.now()
      const big = leakDmg >= 5
      if (!big && now - (this._lastVibrateAt || 0) < 400) return
      if (big && now - (this._lastVibrateAt || 0) < 250) return
      this._lastVibrateAt = now
      navigator.vibrate(big ? [45, 40, 45] : leakDmg >= 3 ? 35 : 18)
    } catch { /* unsupported — silent */ }
  }

  vibrateKeepFall() {
    try {
      if (this.save?.settings?.vibration === false) return
      if (typeof navigator === 'undefined' || !navigator.vibrate) return
      if (typeof document !== 'undefined' && document.hidden) return
      navigator.vibrate([90, 60, 140])
    } catch { /* unsupported — silent */ }
  }

  leakEnemy(e, keepIdx = 0) {
    if (e.dead) return
    e.dead = true
    if (e.nameLabel) { e.nameLabel.destroy(); e.nameLabel = null }
    this.releaseEnemySprite(e.sprite)
    if (this.demoMode) return
    // Integer leak damage (user rule): normal goblin = 1, stronger mobs
    // more (runner 1, armored/shield/shaman 2, bomber 3, brute 5, boss
    // 25+), elites double, Blood Ledger +1. Golden goblin stays harmless.
    const baseLeak = Math.max(0, Math.round(e.leakOverride ?? e.def.damage ?? 1))
    const heatLeakMul = !this.funMode ? (heatConfig(this.runHeat || 0).leakDmgMul || 1) : 1
    const extraLeak = baseLeak > 0
      ? ((this.hasRelic('blood_ledger') ? 1 : 0) + (this.fx.extraLeakDmg || 0))
      : 0
    const leakDmg = Math.max(baseLeak > 0 ? 1 : 0, Math.round((baseLeak * (e.elite ? 2 : 1) + extraLeak) * heatLeakMul))
    const hitKeep2 = keepIdx === 1 && this.isDualKeep()
    const prevHp = hitKeep2 ? (this.health2 ?? this.maxHealth) : this.health
    if (hitKeep2) this.health2 = (this.health2 ?? this.maxHealth) - leakDmg
    else this.health -= leakDmg
    const curHp = hitKeep2 ? this.health2 : this.health
    const curMax = hitKeep2 ? (this.maxHealth2 || this.maxHealth) : this.maxHealth
    this.leakBy = this.leakBy || {}
    this.leakBy[e.def.behavior] = (this.leakBy[e.def.behavior] || 0) + leakDmg
    this.leaks = (this.leaks || 0) + 1
    if (leakDmg > 0) this.waveLeaks = (this.waveLeaks || 0) + 1
    if (leakDmg > 0) {
      this.recentLeakCount = (this.recentLeakCount || 0) + 1
      this.recentLeakTimer = 3.5
      const adrenalineOn = this.save?.settings?.adrenalineFx !== false
      const crossedCritical = prevHp > curMax * 0.25 && curHp > 0 && curHp <= curMax * 0.25
      const heavyBreach = curHp > 0 && curHp <= curMax * 0.25 && leakDmg >= 5
      if (adrenalineOn && (crossedCritical || heavyBreach) && (this.slowMoCd || 0) <= 0) {
        this.slowMoTimer = 0.52
        this.slowMoCd = 6.5
      }
      // B3: Last-Stand Overdrive (once per raid when Keep drops <= 20 HP or < 25%)
      if (!this.overdriveUsedThisWave && curHp > 0 && (curHp <= 20 || curHp <= curMax * 0.25)) {
        this.triggerLastStandOverdrive()
      }
      // Subtle aggregated feedback only: -HP tick by the heart, throttled
      // sound/shake. No center toast covering counters/map.
      this.ui.leakTick?.(leakDmg)
      this.vibrateKeepHit(leakDmg)
      if (leakDmg >= 5 || !this.lastLeakFx || this.time - this.lastLeakFx > 0.7) {
        this.lastLeakFx = this.time
        this.playAt('leak', e.x)
        if (leakDmg >= 5) this.sound.play('squeak', { volume: 1.2 })
        this.shake(90, leakDmg >= 5 ? 0.003 : 0.0012)
      }
      if (!this.lowHpWarned && curHp > 0 && curHp <= curMax * 0.3) {
        this.lowHpWarned = true
        this.sound.play('warning')
      }
    }
    const fallen = this.health <= 0 || (this.isDualKeep() && (this.health2 ?? 1) <= 0)
    if (fallen) {
      if (this.health <= 0) { this.health = 0; this.failedKeepLabel = this.isDualKeep() ? 'West Keep' : null }
      if (this.isDualKeep() && (this.health2 ?? 1) <= 0) { this.health2 = 0; this.failedKeepLabel = 'East Keep' }
      if (!this.reviveUsed && !this.awaitingRevive && !this.demoMode && this.state === 'battle') {
        this.awaitingRevive = true
        this.paused = true
        const snapHp = this.waveStartSnapshot?.health ?? Math.max(4, Math.ceil(this.maxHealth * ECONOMY.reviveHpPct))
        this.ui.showReviveOffer?.(snapHp, this.wave, {
          gemCost: this.reviveGemCost(),
          gems: Math.floor(Number(this.save?.gems) || 0),
          startHealth: snapHp,
        })
      } else if (!this.awaitingRevive) {
        this.endRun()
      }
    }
    this.pushHUD()
  }

  triggerLastStandOverdrive() {
    if (this.overdriveUsedThisWave || this.state !== 'battle') return
    this.overdriveUsedThisWave = true
    const dur = 8.0 + (this.fx.overdriveSec || 0)
    const furyBonus = this.fx.overdrivePct || 0
    const ratePct = Math.round((0.45 + furyBonus) * 100)
    const dmgPct = Math.round((0.35 + furyBonus) * 100)
    this.overdriveTimer = dur
    for (const t of this.turrets || []) t.stats = this.computeStats(t)
    const keep = this.map?.keepPos || [this.worldW / 2, this.worldH - 150]
    this.addRing(keep[0], keep[1] - 20, 175, 0xf4a23c, 0.55, 6)
    if (this.isDualKeep()) {
      const k2 = this.map.keepPos2
      this.addRing(k2[0], k2[1] - 20, 175, 0xf4a23c, 0.55, 6)
    }
    this.sound.play('legendary', { volume: 0.9 })
    this.ui.showBanner?.('LAST STAND OVERDRIVE!', `+${ratePct}% FIRE RATE · +${dmgPct}% DMG (${Math.round(dur * 10) / 10}s)`, 'boss')
  }

  triggerStreakFinisher(milestone) {
    const keep = this.map?.keepPos || [this.worldW / 2, this.worldH - 150]
    const cx = keep[0], cy = Math.max(360, keep[1] - 320)
    const radius = 260
    const dmg = 34 + (this.wave || 1) * 14
    this.addRing(cx, cy, radius, 0xf2c84b, 0.5, 5.5)
    this.burst(cx, cy, 0xf2c84b, 16, 220)
    for (const foe of this.enemiesNear(cx, cy, radius)) {
      if (!foe.dead) {
        foe.stunUntil = Math.max(foe.stunUntil || 0, this.time + 0.9)
        this.damageEnemy(foe, dmg, 'nova')
      }
    }
    const bonus = 25 + Math.min(80, Math.floor(milestone / 15))
    this.coins += bonus
    this.coinsEarned += bonus
    this.sound.play('upgrade', { volume: 0.85 })
    this.ui.toast(`★ ${milestone}× STREAK FINISHER! +${bonus}c`)
  }

  applyElementalDot(e, dps, dur, kind) {
    if (!e || e.dead || dps <= 0) return
    const prevActive = e.dotUntil > this.time && e.dotDps > 0
    const prevKind = e.dotKind
    const isNewFire = kind === 'fire'
    const isNewVenom = kind === 'acid' || kind === 'coral'
    const isPrevFire = prevActive && prevKind === 'fire'
    const isPrevVenom = prevActive && (prevKind === 'acid' || prevKind === 'coral')
    if (!this.demoMode && ((isPrevFire && isNewVenom) || (isPrevVenom && isNewFire))) {
      if (this.time >= (e.toxicComboCdUntil || 0)) {
        const cfg = ELEMENTAL_COMBOS.toxic
        e.toxicComboCdUntil = this.time + cfg.cooldownPerEnemy
        this.comboStats.toxic = (this.comboStats.toxic || 0) + 1
        const toxDmg = (cfg.baseDamage + (this.wave || 1) * cfg.perWave) * (1 + (this.fx.dotPct || 0))
        if (this.time - (this._lastToxicFx || 0) > 0.22) {
          this._lastToxicFx = this.time
          this.addRing(e.x, e.y, cfg.radius, 0x9ce852, 0.36, 4.5)
          this.addRing(e.x, e.y, cfg.radius * 0.56, 0xf2963c, 0.28, 3.2)
          this.burst(e.x, e.y, 0x9ce852, 9, 175)
          this.floatText(e.x, e.y - 22, 'TOXIC BLAST!', cfg.color)
          this.playAt('explosion', e.x, { pitch: 1.25, volume: 0.72 })
        }
        for (const t of this.enemiesNear(e.x, e.y, cfg.radius)) {
          if (!t.dead) this.damageEnemy(t, toxDmg, 'toxic_combo')
        }
      }
    }
    e.dotDps = Math.max(e.dotDps || 0, dps)
    e.dotUntil = Math.max(e.dotUntil || 0, this.time + (dur || 3))
    e.dotKind = kind
  }

  effectiveElementRanks(weaponId = null) {
    const out = {}
    for (const [el, r] of Object.entries(this.runElements || {})) {
      const n = Number(r) || 0
      if (n > 0) out[el] = (out[el] || 0) + n
    }
    if (weaponId && this.weaponElements?.[weaponId]) {
      for (const [el, r] of Object.entries(this.weaponElements[weaponId])) {
        const n = Number(r) || 0
        if (n > 0) out[el] = (out[el] || 0) + n
      }
    }
    return out
  }

  turretElementSummary(weaponId) {
    const ranks = this.effectiveElementRanks(weaponId)
    const entries = Object.entries(ranks).sort((a, b) => b[1] - a[1])
    if (!entries.length) return { dominant: null, elements: [], combos: [] }
    const dominant = elementById(entries[0][0])
    const present = new Set(entries.map(([id]) => id))
    const combos = DUAL_ELEMENT_COMBOS.filter(c => present.has(c.elements[0]) && present.has(c.elements[1]))
    return {
      dominant,
      elements: entries.map(([id, rank]) => ({ el: elementById(id), rank })).filter(x => x.el),
      combos,
    }
  }

  triggerDualElementCombo(combo, e, baseAmount) {
    if (!combo || !e || e.dead || this.demoMode) return
    e.comboCd = e.comboCd || {}
    if (this.time < (e.comboCd[combo.id] || 0)) return
    e.comboCd[combo.id] = this.time + (combo.cooldownPerEnemy || 1.6)

    // Compute potency from element ranks, meta elementPotencyPct, and matching Duo Boon
    const ranks = this.effectiveElementRanks(null)
    const rA = Math.max(1, ranks[combo.elements[0]] || 1)
    const rB = Math.max(1, ranks[combo.elements[1]] || 1)
    const rankMul = 1 + (rA + rB - 2) * 0.16
    const potMul = 1 + Math.max(this.fx.elementPotencyPct || 0, this.fx.dotPct || 0)
    const duoDef = (this.runDuos || []).map(id => DUO_BOONS.find(d => d.id === id)).find(d => d && d.comboId === combo.id)
    const duoDmgMul = 1 + (duoDef?.comboDmgPct || 0)
    const duoRadMul = 1 + (duoDef?.comboRadiusPct || 0)
    const extraChains = duoDef?.extraChains || 0

    const rawDmg = (combo.baseDamage + (this.wave || 1) * combo.perWave + baseAmount * 0.22) * rankMul * potMul * duoDmgMul
    const radius = Math.round((combo.radius || 96) * duoRadMul)
    const colHex = combo.hex || hexToInt(combo.color, 0xc49a38)

    this.comboStats = this.comboStats || {}
    this.comboDamage = this.comboDamage || {}
    this.comboStats[combo.id] = (this.comboStats[combo.id] || 0) + 1

    // Distinct pooled VFX + throttled floating combo name (not spam)
    const showFx = (this.time - (this._lastDualComboFx || 0)) > 0.24
    if (showFx) {
      this._lastDualComboFx = this.time
      const elA = elementById(combo.elements[0])
      const elB = elementById(combo.elements[1])
      this.addRing(e.x, e.y, radius, colHex, 0.5, 7)
      this.addRing(e.x, e.y, radius * 0.55, elA?.hex || colHex, 0.28, 3.0)
      this.burst(e.x, e.y, elB?.hex || colHex, 14, 210)
      if ((this.time - (this._lastComboLabelAt || 0)) > 0.65) {
        this._lastComboLabelAt = this.time
        this.floatText(e.x, e.y - 42, `${combo.name.toUpperCase()}!`, combo.color || '#e8c47a', 36)
      }
      this.playAt('explosion', e.x, { pitch: 1.22, volume: 0.55 })
    }

    // Apply combo-specific real mechanics
    let dealtTotal = 0
    if (combo.chains) {
      // Chain combos: Plague Storm, Plasma Arc, Void Tempest
      const maxJumps = combo.chains + extraChains
      let prev = e
      const hit = new Set([e])
      const firstDmg = this.damageEnemy(e, rawDmg * 0.65, 'dual_combo')
      dealtTotal += firstDmg
      for (let j = 0; j < maxJumps; j++) {
        const nxt = this.enemiesNear(prev.x, prev.y, radius).find(o => !o.dead && !hit.has(o))
        if (!nxt) break
        hit.add(nxt)
        this.zapFx(prev.x, prev.y, nxt.x, nxt.y, colHex, 1)
        const d = this.damageEnemy(nxt, rawDmg * Math.pow(0.84, j), 'dual_combo')
        dealtTotal += d
        if (combo.id === 'plague_storm') {
          this.applyElementalDot(nxt, Math.max(4, rawDmg * 0.22), 3.0, 'acid')
        } else if (combo.id === 'plasma_arc') {
          this.applyElementalDot(nxt, Math.max(4, rawDmg * 0.25), 2.5, 'fire')
        } else if (combo.id === 'void_tempest') {
          nxt.voidVulnUntil = Math.max(nxt.voidVulnUntil || 0, this.time + 3.2)
          nxt.shieldUntil = 0
        }
        prev = nxt
      }
    } else {
      // AoE combos: Steam Burst, Shatter Storm, Eclipse, Toxic Rime, Sunfire, Blightfire, Frozen Sanctum
      for (const t of this.enemiesNear(e.x, e.y, radius)) {
        if (t.dead) continue
        let hitDmg = rawDmg
        if (combo.eliteMul && (t.elite || t.def.behavior === 'boss')) hitDmg *= combo.eliteMul
        if (combo.stunDur) t.stunUntil = Math.max(t.stunUntil || 0, this.time + combo.stunDur)
        if (combo.extraSlow) {
          t.slowUntil = Math.max(t.slowUntil || 0, this.time + 2.6)
          t.slowFactor = Math.min(0.62, Math.max(t.slowFactor || 0, 0.35 + combo.extraSlow))
          this.applyElementalDot(t, Math.max(3.5, rawDmg * 0.2), 3.0, 'acid')
        }
        if (combo.vulnPct) {
          t.voidVulnUntil = Math.max(t.voidVulnUntil || 0, this.time + 3.5)
          t.voidVulnMul = Math.max(t.voidVulnMul || 1, 1 + combo.vulnPct)
          if (t !== e && t.s != null && e.s != null) {
            t.s += Math.sign(e.s - t.s) * Math.min(18, Math.abs(e.s - t.s) * 0.25)
          }
        }
        if (combo.id === 'sunfire' || combo.id === 'blightfire') {
          this.applyElementalDot(t, Math.max(4, rawDmg * 0.22), 2.6, 'fire')
        }
        if (combo.id === 'frozen_sanctum') {
          t.slowUntil = Math.max(t.slowUntil || 0, this.time + 2.4)
          t.slowFactor = Math.max(t.slowFactor || 0, 0.32)
        }
        const d = this.damageEnemy(t, hitDmg, 'dual_combo')
        dealtTotal += d
      }
    }
    this.comboDamage[combo.id] = (this.comboDamage[combo.id] || 0) + Math.max(rawDmg, dealtTotal)
  }

  damageEnemy(e, amount, source, weaponId = null) {
    if (e.dead) return 0
    let dmg = amount * (e.moonlit ? 1 + (this.map.mechanic?.enemyDamageTakenPct || 25) / 100 : 1)
    if (this.time < (e.voidVulnUntil || 0)) dmg *= (e.voidVulnMul || 1.14)
    if (this.time < (e.shieldUntil || 0)) dmg *= (e.elite?.id === 'shielded' && !e.isBoss ? 0.35 : 0.2)
    const spec = specialDamageMultiplier(e.def.behavior, source, { burrowed: e.burrowed })
    if (spec.mul <= 0) {
      if (!this.demoMode && this.time - (this._lastImmuneFx || 0) > 0.35) {
        this._lastImmuneFx = this.time
        this.floatText(e.x, e.y - 18, spec.tag || 'IMMUNE', '#8ec8e8')
      }
      return 0
    }
    if (spec.unburrow && e.burrowed) {
      e.burrowed = false
      e.burrowTimer = 3.6
      e.sprite?.setAlpha(1)
      if (!this.demoMode && this.time - (this._lastUnburrowFx || 0) > 0.28) {
        this._lastUnburrowFx = this.time
        this.burst(e.x, e.y, 0xc4945c, 6, 110)
        this.floatText(e.x, e.y - 20, 'UNBURROW!', '#8ee4ff')
      }
    }
    dmg *= spec.mul
    // Special Mechanic: SHATTER — Frozen/Chilled enemies take +50% BLAST damage!
    const isBlastSrc = source === 'aoe' || source === 'shell' || source === 'mortar' || source === 'magma' || source === 'torpedo' || source === 'flak' || source === 'quake' || source === 'nova'
    const isChilled = this.time < e.slowUntil || this.time < e.stunUntil
    if (isBlastSrc && isChilled) {
      dmg *= ELEMENTAL_COMBOS.shatter.dmgMul
      if (!this.demoMode) {
        this.comboStats.shatter = (this.comboStats.shatter || 0) + 1
        if (this.time - (this._lastShatterFx || 0) > 0.28) {
          this._lastShatterFx = this.time
          this.burst(e.x, e.y, 0xb8f0ff, 6, 150)
          this.addRing(e.x, e.y, 34, 0x9eeeff, 0.24, 3)
          this.floatText(e.x, e.y - 22, 'SHATTER!', ELEMENTAL_COMBOS.shatter.color)
        }
      }
    }
    if (this.hasRelic('frost_shatter') && isChilled) {
      dmg *= 1.35
    }
    if (this.hasRelic('executioner') && (e.elite || e.def.behavior === 'boss') && e.hp / Math.max(1, e.maxHp) < 0.5) {
      dmg *= 1.45
    }
    const effEls = (source !== 'dot' && source !== 'chain_spark' && source !== 'toxic_combo' && source !== 'dual_combo')
      ? this.effectiveElementRanks(weaponId)
      : {}
    const holyRank = Number(effEls.holy) || 0
    if (holyRank > 0) {
      const smiteMul = (e.elite || e.def.behavior === 'boss') ? (1 + 0.16 + 0.06 * holyRank) : (1 + 0.05 * holyRank)
      dmg *= smiteMul
    }
    const voidRank = Number(effEls.void) || 0
    if (voidRank > 0 && e.hp / Math.max(1, e.maxHp) < 0.35) {
      dmg *= 1 + 0.12 + 0.05 * voidRank
    }
    const rawArmor = e.armor != null ? e.armor : (e.def.armor || 0)
    const blightRank = Number(effEls.blight) || 0
    const effArmor = Math.max(0, rawArmor - (this.fx.armorPen || 0) - blightRank)
    if (effArmor > 0 && source !== 'aoe' && source !== 'dot') dmg = Math.max(0.25, dmg - effArmor)
    if (source !== 'dot' && source !== 'dual_combo' && (this.fx.critChancePct || 0) > 0 && Math.random() < this.fx.critChancePct) {
      dmg *= 2
      if (this.time - this.lastCritFx > 0.16) {
        this.lastCritFx = this.time
        this.burst(e.x, e.y, 0xf7e17c, 5, 110)
        this.floatText(e.x, e.y - 18, 'CRIT!', '#ffe27c')
      }
    }
    e.hp -= dmg
    // 6-Element Infusion & Dual-Element Combo triggers
    const isElementalHit = source !== 'dot' && source !== 'chain_spark' && source !== 'toxic_combo' && source !== 'dual_combo'
    if (isElementalHit && Object.keys(effEls).length > 0) {
      e.elemTimers = e.elemTimers || {}
      const pot = 1 + Math.max(this.fx.elementPotencyPct || 0, this.fx.dotPct || 0)
      const emberRank = Number(effEls.ember) || 0
      if (emberRank > 0) {
        e.elemTimers.ember = this.time + 3.0
        const burnDps = Math.max(2, amount * (0.14 + 0.06 * emberRank) * pot)
        if (!e.dotUntil || e.dotUntil < this.time + 2.2) {
          e.dotUntil = this.time + 2.5
          e.dotDps = Math.max(e.dotDps || 0, burnDps)
          e.dotKind = 'fire'
        }
      }
      const rimeRank = Number(effEls.rime) || 0
      if (rimeRank > 0) {
        e.elemTimers.rime = this.time + 3.0
        const sf = Math.min(0.50, 0.18 + 0.06 * rimeRank)
        e.slowUntil = Math.max(e.slowUntil || 0, this.time + 2.2)
        e.slowFactor = Math.max(e.slowFactor || 0, sf)
      }
      if (blightRank > 0) {
        e.elemTimers.blight = this.time + 3.2
        const acidDps = Math.max(1.8, amount * (0.12 + 0.05 * blightRank) * pot)
        if (!e.dotUntil || e.dotUntil < this.time + 2.4) {
          e.dotUntil = this.time + 3.0
          e.dotDps = Math.max(e.dotDps || 0, acidDps)
          e.dotKind = 'acid'
        }
      }
      const stormRank = Number(effEls.storm) || 0
      if (stormRank > 0) {
        e.elemTimers.storm = this.time + 2.8
      }
      if (holyRank > 0) {
        e.elemTimers.holy = this.time + 3.2
      }
      if (voidRank > 0) {
        e.elemTimers.void = this.time + 3.2
        e.voidVulnUntil = Math.max(e.voidVulnUntil || 0, this.time + 3.0)
        e.voidVulnMul = Math.max(e.voidVulnMul || 1, 1 + 0.12 + 0.04 * voidRank)
      }
      // Check dual-element combos on this enemy!
      if (!e.dead && !this.demoMode) {
        for (const combo of DUAL_ELEMENT_COMBOS) {
          const [a, b] = combo.elements
          const hasA = (e.elemTimers[a] || 0) >= this.time
          const hasB = (e.elemTimers[b] || 0) >= this.time
          if (hasA && hasB) {
            this.triggerDualElementCombo(combo, e, amount)
            if (e.dead) break
          }
        }
      }
    }
    e.flashing = true
    e.flashUntil = this.time + 0.055
    if (e._tintKey !== 'flash') {
      e.sprite.setTint(0x908068).setTintMode(Phaser.TintModes.ADD)
      e._tintKey = 'flash'
    }
    const hasStorm = (Number(effEls.storm) || 0) > 0
    if (!this.demoMode && isElementalHit && (this.hasRelic('chain_spark') || hasStorm)) {
      this.hitCounter++
      if (this.hitCounter % 4 === 0) {
        const other = this.enemiesNear(e.x, e.y, 175).find(o => o !== e && !o.dead)
        if (other) {
          this.zapFx(e.x, e.y, other.x, other.y, hasStorm ? 0xc49a38 : 0x7cb8e8)
          this.damageEnemy(other, amount * (this.hasRelic('chain_spark') ? 0.55 : 0.45), 'chain_spark', weaponId)
        }
      }
    }
    if (e.hp <= 0) this.killEnemy(e)
    return dmg
  }

  killEnemy(e, noReward = false) {
    if (e.dead) return
    e.dead = true
    const wasFrozen = this.time < e.stunUntil
    const wasBurning = e.dotUntil > this.time && e.dotKind === 'fire'
    if (!this.demoMode) {
      const count = e.stackCount || 1
      const prevStreak = this.streak
      const prevKills = this.kills
      this.kills += count
      this.streak += count
      if (this.streak > (this.bestStreak || 0)) this.bestStreak = this.streak
      this.streakTimer = 2.4
      // Kill-milestone visual celebrations only (counter pop + ring at Keep, NO banner/sound)
      if (this.nextKillMilestone && this.kills >= this.nextKillMilestone) {
        this.syncKillMilestoneCursor()
        this.ui.killMilestonePop?.()
        const keep = this.map?.keepPos || [this.worldW / 2, this.worldH - 150]
        this.addRing(keep[0], keep[1] - 12, 138, 0xf2cb68, 0.58, 4.2)
        this.addRing(keep[0], keep[1] - 12, 84, 0xfff0b8, 0.44, 3.0)
        this.burst(keep[0], keep[1] - 24, 0xf2cb68, 8, 125)
      }
      let rawBonus = 0
      for (let s = prevStreak + 1; s <= this.streak; s++) {
        const b = ECONOMY.streakBonuses[s] || 0
        if (b > 0) {
          rawBonus += b
        } else if (s > ECONOMY.streakRepeatStart
          && (s - ECONOMY.streakRepeatStart) % ECONOMY.streakRepeatEvery === 0) {
          rawBonus += ECONOMY.streakRepeatBonus
        }
      }
      if (rawBonus > 0) {
        const bonus = Math.round(rawBonus * (1 + (this.fx.streakBonusPct || 0)))
        this.coins += bonus
        this.coinsEarned += bonus
        this.ui.streakBonusTick?.(bonus, streakTierFor(this.streak))
      }
      if (this.hasRelic('vampiric_keep')) {
        const prevV = this.vampiricKills
        this.vampiricKills += count
        if (Math.floor(this.vampiricKills / 120) > Math.floor(prevV / 120) && this.health < this.maxHealth) {
          this.health = Math.min(this.maxHealth, this.health + 1)
          this.floatText(this.worldW * 0.5, this.worldH * 0.84, '+1 KEEP HP', '#8ce078')
        }
      }
      if (this.hasRelic('necro_banner') && Math.floor(this.kills / 6) > Math.floor(prevKills / 6) && this.allies.length < 18) {
        this.spawnAllySkeleton(e)
      }
      // Special-enemy & streak achievement metrics
      if (e.def?.behavior === 'flying') {
        this.save.achStats = this.save.achStats || {}
        this.save.achStats.flyingKills = (this.save.achStats.flyingKills || 0) + 1
      } else if (e.def?.behavior === 'burrower') {
        this.save.achStats = this.save.achStats || {}
        this.save.achStats.burrowerKills = (this.save.achStats.burrowerKills || 0) + 1
      } else if (e.def?.behavior === 'ghost') {
        this.save.achStats = this.save.achStats || {}
        this.save.achStats.ghostKills = (this.save.achStats.ghostKills || 0) + 1
      }
      if (this.streak > (this.save.achStats?.bestStreak || 0)) {
        this.save.achStats = this.save.achStats || {}
        this.save.achStats.bestStreak = Math.floor(this.streak)
      }
      // B1: Mini-objective live progress
      if (this.activeObjective && !this.activeObjective.completed) {
        const obj = this.activeObjective
        if (obj.kind === 'kill_elites' && e.elite) obj.progress = (obj.progress || 0) + 1
        else if (obj.kind === 'kill_flying' && e.def?.behavior === 'flying') obj.progress = (obj.progress || 0) + 1
        else if (obj.kind === 'kill_boss' && e.def?.behavior === 'boss' && !e.isMiniBoss) obj.progress = (obj.progress || 0) + 1
        else if (obj.kind === 'streak') obj.progress = Math.max(obj.progress || 0, Math.floor(this.streak))
        if ((obj.progress || 0) >= obj.target && ['kill_elites', 'kill_flying', 'kill_boss', 'streak'].includes(obj.kind)) {
          this.completeRaidObjective(obj)
        }
      }
      // B3: Streak Combo Finisher at major milestones
      for (const ms of [150, 350, 700, 1200]) {
        if (this.streak >= ms && !this._streakFinishersHit?.has(ms)) {
          this._streakFinishersHit = this._streakFinishersHit || new Set()
          this._streakFinishersHit.add(ms)
          this.triggerStreakFinisher(ms)
          break
        }
      }
      // Kill-charged ability cooldown reduction:
      // Grave Missile has a FIXED cooldown by default; kills only reduce missile cooldown
      // once the player unlocks Missile Reload (meta upgrade or rare draft relic).
      if (this.state === 'battle' && this.runAbilities?.length) {
        const missileKillReload = this.hasMissileKillReload()
        const eligibleAids = this.runAbilities.filter(aid => aid !== 'missile' || missileKillReload)
        if (eligibleAids.length > 0) {
          const shaveBudget = Math.max(0, ABILITY_KILL_CHARGE.maxShavePerSec - (this._cdShavedThisSec || 0))
          if (shaveBudget > 0) {
            const shave = Math.min(shaveBudget, count * ABILITY_KILL_CHARGE.cdShavePerKill)
            this._cdShavedThisSec = (this._cdShavedThisSec || 0) + shave
            for (const aid of eligibleAids) {
              if ((this.abilityCd[aid] || 0) > 0) {
                this.abilityCd[aid] = Math.max(0, this.abilityCd[aid] - shave)
              }
            }
          }
          this.abilityCharge = (this.abilityCharge || 0) + count * ABILITY_KILL_CHARGE.chargePerKill
          if (this.abilityCharge >= 1) {
            this.abilityCharge = 0
            let anyShaved = false
            for (const aid of eligibleAids) {
              if ((this.abilityCd[aid] || 0) > 0) {
                this.abilityCd[aid] = Math.max(0, this.abilityCd[aid] - ABILITY_KILL_CHARGE.overchargeShaveSec)
                anyShaved = true
              }
            }
            if (anyShaved) {
              const keep = this.map?.keepPos || [this.worldW / 2, this.worldH - 150]
              this.addRing(keep[0], keep[1] - 20, 96, 0x9ce8ff, 0.42, 3.5)
              this.floatText(keep[0], keep[1] - 44, 'SKILL CHARGE -4s!', '#9ce8ff')
              this.sound.play('ready', { volume: 0.7 })
            }
          }
        }
      }
      if (!noReward) {
        const reward = e.def.reward * (this.plan?.rewardMul ?? 1) * (e.rewardMul || 1) * (1 + this.fx.coinPct)
        this.coins += reward
        this.coinsEarned += reward
        if (e.golden) {
          this.playAt('killGolden', e.x)
          this.playFxSheet('fx_coin', e.x, e.y, { size: 78, depth: 12 })
          this.floatText(e.x, e.y - 20, `+${Math.round(reward)}c!`, '#f8df7c')
        }
      }
      this.playAt('death', e.x)
    }
    // persistent bone/ash decal telling the battle story across the trench
    if (e.def.behavior === 'boss' || e.def.behavior === 'brute' || e.golden) {
      const corpse = this.acquireCorpseSprite(e.x, e.y, Math.random() * Math.PI * 2, (e.def.scale || 1) * 0.5)
      corpse.setTint(e._patchTint || 0xffffff)
      this.corpses.push({ sprite: corpse, x: e.x, y: e.y, life: 2.5 })
    }
    const corpseCap = 60
    if (this.corpses.length > corpseCap) {
      const old = this.corpses.shift()
      this.releaseCorpseSprite(old.sprite)
    }
    this.goblinPop(e)
    if (this.time - this.lastDeathFx > 0.14) {
      this.lastDeathFx = this.time
      this.playFxSheet('fx_death', e.x, e.y, { size: 38 * (e.def.scale || 1), depth: 9.2 })
    }
    if (wasFrozen) { this.burst(e.x, e.y, 0xcfe8ee, 10, 180); this.addRing(e.x, e.y, 26, 0xb6e6ee, 0.2, 3) }
    if (wasBurning) this.burst(e.x, e.y, 0xf07830, 7, 160)
    if (!this.demoMode && wasBurning && this.hasRelic('volatile_burn')) {
      this.explodeAt(e.x, e.y, 76, 18 + this.wave * 2, 0xf08c38)
    }
    if (e.def.behavior === 'bomber') {
      this.explodeAt(e.x, e.y, 105, 14, 0xe08a4c)
      this.playAt('explosion', e.x)
    }
    const maxAliveCap = RUN_CONFIG.maxAliveEnemies || 5000
    if (!this.demoMode && e.def.behavior === 'splitter' && this.enemies.length < maxAliveCap - 10) {
      const splitId = e.def.splitInto || 'ash_imp'
      const splitDef = ENEMIES.find(x => x.id === splitId)
      if (splitDef && splitDef.id !== e.def.id) {
        const count = e.def.splitCount || 3
        for (let i = 0; i < count; i++) {
          const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4
          const child = this.spawnEnemy(splitDef, this.plan.hpMul, this.plan.speedMul, e.edgeId)
          child.s = Math.max(0, (e.s || 0) + Math.cos(ang) * 10)
          child.spline = e.spline
          child.edgeId = e.edgeId
          child.laneFrac = clamp((e.laneFrac || 0) + (Math.random() - 0.5) * 0.3, -0.94, 0.94)
          this.placeOnArc(child)
          child._prevX = child.x; child._prevY = child.y
          child.sprite.setPosition(child.x, child.y)
        }
        this.burst(e.x, e.y, 0xe07840, 10, 140)
        this.addRing(e.x, e.y, 46, 0xe07840, 0.28, 3)
        this.playAt('split', e.x)
      }
    }
    // Splitting elite variant bursts into 3 goblins on death
    if (!this.demoMode && e.elite?.id === 'splitting' && this.enemies.length < maxAliveCap - 10) {
      const grunt = ENEMIES.find(x => x.id === 'skeleton') || ENEMIES[0]
      for (let i = 0; i < 3; i++) {
        const child = this.spawnEnemy(grunt, (this.plan?.hpMul || 1) * 0.7, this.plan?.speedMul || 1, e.edgeId)
        child.elite = null
        child.s = Math.max(0, (e.s || 0) + (i - 1) * 10)
        child.spline = e.spline
        child.edgeId = e.edgeId
        child.laneFrac = clamp((e.laneFrac || 0) + (i - 1) * 0.2, -0.94, 0.94)
        this.placeOnArc(child)
        child._prevX = child.x; child._prevY = child.y
        child.sprite.setPosition(child.x, child.y)
      }
      this.addRing(e.x, e.y, 34, 0xe86f38, 0.24, 2.5)
    }
    // Elite Surge event: elite kills trickle bonus Fangs!
    if (!this.demoMode && e.elite && this.plan?.event === 'elite-surge') {
      const surgeFangs = (ECONOMY.eliteSurgeFangsPerKill || 0.25) * (1 + (this.fx.metaPct || 0))
      this._eliteFangsFrac = (this._eliteFangsFrac || 0) + surgeFangs
      if (this._eliteFangsFrac >= 1) {
        const whole = Math.floor(this._eliteFangsFrac)
        this._eliteFangsFrac -= whole
        this.metaEarned += whole
        this.save.meta += whole
      }
    }
    if (!this.demoMode && e.def.behavior === 'boss') {
      const bossBonus = Math.round(ECONOMY.bossBonus * (e.isMiniBoss ? 0.45 : 1) * (1 + this.fx.coinPct))
      const fangBounty = Math.round(
        (e.isMiniBoss ? (ECONOMY.miniBossFangsBonus || 6) : (ECONOMY.bossFangsBonus || 18))
        * (1 + (this.fx.metaPct || 0))
        * (this.baseMap?.skullBonus || 1)
      )
      this.explodeAt(e.x, e.y, 200, 30, 0xf0d488, true, 320)
      this.playFxSheet('fx_coin', e.x, e.y, { size: 110, depth: 12 })
      this.addDecal(e.x, e.y, 90, 0x2a1d10, 0.45, 14)
      this.hitStop = Math.max(this.hitStop, e.isMiniBoss ? 0.07 : 0.14)
      this.burst(e.x, e.y, 0xf2b81e, 34, 380)
      this.addRing(e.x, e.y, 190, 0xffe27c, 0.55, 7)
      this.shake(300, 0.0075)
      this.playAt('killGolden', e.x, { volume: 1.15 })
      const bossGemDrop = e.isMiniBoss ? 0 : 2
      this.floatText(e.x, e.y - 36, `+${bossBonus}c · +${fangBounty} Fangs${bossGemDrop > 0 ? ` · +${bossGemDrop} Gems!` : ''}`, '#ffe27c')
      this.coins += bossBonus
      this.coinsEarned += bossBonus
      this.metaEarned += fangBounty
      this.save.meta += fangBounty
      if (bossGemDrop > 0) this.save.gems = (this.save.gems || 0) + bossGemDrop
      this.save.achStats = this.save.achStats || {}
      this.save.achStats.bossesKilled = (this.save.achStats.bossesKilled || 0) + 1
      storeSave(this.save)
      this.checkAchievements()
    }
    if (e.nameLabel) { e.nameLabel.destroy(); e.nameLabel = null }
    this.releaseEnemySprite(e.sprite)
  }

  rebuildEnemyGrid() {
    const active = this._gridActiveCells
    for (let i = 0; i < active.length; i++) active[i].length = 0
    active.length = 0
    const grid = this._grid
    const maxC = GRID_COLS - 1
    const maxR = GRID_ROWS - 1
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]
      if (e.dead) continue
      const cx = clamp((e.x / GRID_CELL) | 0, 0, maxC)
      const cy = clamp((e.y / GRID_CELL) | 0, 0, maxR)
      const cell = grid[cy * GRID_COLS + cx]
      if (cell.length === 0) active.push(cell)
      cell.push(e)
    }
    this._gridDirty = false
  }

  enemiesNear(x, y, radius) {
    if (this._gridDirty) this.rebuildEnemyGrid()
    const out = []
    const r2 = radius * radius
    const minX = clamp(((x - radius) / GRID_CELL) | 0, 0, GRID_COLS - 1)
    const maxX = clamp(((x + radius) / GRID_CELL) | 0, 0, GRID_COLS - 1)
    const minY = clamp(((y - radius) / GRID_CELL) | 0, 0, GRID_ROWS - 1)
    const maxY = clamp(((y + radius) / GRID_CELL) | 0, 0, GRID_ROWS - 1)
    const grid = this._grid
    for (let cy = minY; cy <= maxY; cy++) {
      const row = cy * GRID_COLS
      for (let cx = minX; cx <= maxX; cx++) {
        const cell = grid[row + cx]
        for (let i = 0; i < cell.length; i++) {
          const e = cell[i]
          if (!e.dead && dist2(e.x, e.y, x, y) < r2) out.push(e)
        }
      }
    }
    return out
  }

  nearestEnemy(x, y, range) {
    if (this._gridDirty) this.rebuildEnemyGrid()
    let best = null, bestD = range * range
    const minX = clamp(((x - range) / GRID_CELL) | 0, 0, GRID_COLS - 1)
    const maxX = clamp(((x + range) / GRID_CELL) | 0, 0, GRID_COLS - 1)
    const minY = clamp(((y - range) / GRID_CELL) | 0, 0, GRID_ROWS - 1)
    const maxY = clamp(((y + range) / GRID_CELL) | 0, 0, GRID_ROWS - 1)
    const grid = this._grid
    for (let cy = minY; cy <= maxY; cy++) {
      const row = cy * GRID_COLS
      for (let cx = minX; cx <= maxX; cx++) {
        const cell = grid[row + cx]
        for (let i = 0; i < cell.length; i++) {
          const e = cell[i]
          if (e.dead) continue
          const d = dist2(e.x, e.y, x, y)
          if (d < bestD) { bestD = d; best = e }
        }
      }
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



  // Enemy velocity estimate from spline tangent (for lead prediction).
  enemyVel(e) {
    const mul = this.time < e.slowUntil ? e.slowMul : 1
    const v = e.speed * mul
    return { vx: (e.tx || 0) * v, vy: (e.ty || 0) * v }
  }

  // Where to aim so a projectile at projSpeed intercepts e.
  predictedPos(e, fromX, fromY, projSpeed) {
    const { vx, vy } = this.enemyVel(e)
    const dist = Math.hypot(e.x - fromX, e.y - fromY)
    const tof = projSpeed > 0 ? dist / projSpeed : 0
    return { x: e.x + vx * tof, y: e.y + vy * tof }
  }

  // Best target inside a turret's aim arc: closest to the lane centreline,
  // then nearest. Returns null when nothing is actually shootable.
  pickArcTarget(t, arcRad) {
    const s = t.stats
    const halfArc = arcRad / 2
    let best = null, bestScore = Infinity
    for (const e of this.enemiesNear(t.x, t.y, s.range)) {
      const dx = e.x - t.x, dy = e.y - t.y
      const dist = Math.hypot(dx, dy)
      let diff = Math.abs((Math.atan2(dy, dx) - t.baseAngle) % (Math.PI * 2))
      if (diff > Math.PI) diff = Math.PI * 2 - diff
      if (diff > halfArc) continue
      const score = diff * dist + dist * 0.12 // perpendicular miss + range
      if (score < bestScore) { bestScore = score; best = e }
    }
    return best
  }

  updateTurrets(dt) {
    const active = this.state === 'battle' || this.demoMode
    for (const t of this.turrets) {
      const w = t.weapon, s = t.stats
      const mode = w.aimMode || 'fixed'
      const buff = this.moonlightBuff(t)
      if (t.recoil > 0) t.recoil = Math.max(0, t.recoil - dt * 28)
      t.idleTime = (t.idleTime || 0) + dt
      const directed = mode !== 'aura' && mode !== 'spin'
      const baseScale = this.turretBaseScale(t)
      const mTier = clamp(Math.floor(Number(t.mergeTier) || 0), 0, MAX_MERGE_TIER)

      // Continuous ambient idle particle wisps (pooled, strictly budgeted, visible in build & battle!)
      const bud = this.fxBudget()
      t.idleFxTimer = (t.idleFxTimer || (0.35 + Math.random() * 0.75)) - dt
      if (t.idleFxTimer <= 0 && this.scene && this.effects.length < Math.round(135 * bud)) {
        t.idleFxTimer = (0.55 + Math.random() * 0.65) / Math.max(0.35, bud) / (1 + mTier * 0.18)
        const ang = directed ? (active ? t.angle : t.baseAngle) : 0
        const tipX = t.x + Math.cos(ang) * (20 + mTier * 3)
        const tipY = t.y + Math.sin(ang) * (20 + mTier * 3)
        if (w.kind === 'cone') {
          this.spawnPuff(tipX, tipY, 0.12 + mTier * 0.03, 0.24 + mTier * 0.05, 0.34, 0xf28c38, 0.52)
        } else if (w.kind === 'magma' || w.kind === 'mortar' || w.kind === 'shell') {
          this.spawnPuff(t.x - Math.cos(ang) * 8, t.y - Math.sin(ang) * 8 - 4, 0.11, 0.24, 0.42, w.kind === 'magma' ? 0xf07830 : 0xd8cfc0, 0.42)
        } else if (w.kind === 'frost' || w.kind === 'cryo') {
          this.spawnPuff(t.x + (Math.random() - 0.5) * 18, t.y + (Math.random() - 0.5) * 18, 0.1, 0.22, 0.38, 0xb8ecfa, 0.46)
        } else if (w.kind === 'venom' || w.kind === 'acid') {
          this.spawnPuff(t.x + (Math.random() - 0.5) * 14, t.y - 4, 0.1, 0.22, 0.36, 0x9ce05a, 0.46)
        } else if (w.kind === 'hydro' || w.kind === 'torpedo') {
          this.spawnPuff(tipX, tipY, 0.1, 0.2, 0.34, 0x8cdcf0, 0.42)
        } else if (w.kind === 'zap' || w.kind === 'coral') {
          const sa = Math.random() * Math.PI * 2
          const sr = 12 + mTier * 3
          const zCol = w.id === 'obsidian_tesla' ? 0xf28848 : (w.kind === 'coral' ? 0x78e6d4 : 0x9cd8ff)
          this.addLine(t.x + Math.cos(sa) * 5, t.y + Math.sin(sa) * 5, t.x + Math.cos(sa + 0.6) * sr, t.y + Math.sin(sa + 0.6) * sr, zCol, 1.8 + mTier * 0.3, 0.14)
        } else if (w.kind === 'holy' || w.kind === 'beam' || w.kind === 'nova') {
          this.spawnPuff(t.x + (Math.random() - 0.5) * 14, t.y - 6, 0.09, 0.2, 0.4, w.kind === 'nova' ? 0xc2a0ee : 0xf4dc80, 0.45)
        }
      }

      // Build phase: turrets stay continuously alive (spin/bob/breathe) while respecting placed aim!
      if (!active) {
        if (mode === 'spin') {
          t.angle = (t.angle || 0) + dt * (2.6 + mTier * 0.55)
          t.sprite.setRotation(t.angle)
          t.sprite.setPosition(t.x, t.y)
          t.sprite.setScale(baseScale)
        } else if (mode === 'aura') {
          t.angle = 0
          const pulse = 1 + Math.sin(t.idleTime * 3.1 + t.phase) * (0.032 + mTier * 0.008)
          const bob = Math.sin(t.idleTime * 2.4 + t.phase) * 1.4
          t.sprite.setRotation(0)
          t.sprite.setPosition(t.x, t.y + bob)
          t.sprite.setScale(baseScale * pulse)
        } else {
          t.angle = t.baseAngle
          const bob = Math.sin(t.idleTime * 2.3 + t.phase) * 1.05
          t.sprite.setRotation(t.baseAngle)
          t.sprite.setPosition(t.x, t.y + bob)
          t.sprite.setScale(baseScale)
        }
        continue
      }

      // --- Accurate aiming: every directed turret acquires a real target
      // inside its arc/range and leads it; no blind firing down empty lanes.
      t._target = null
      t._aligned = false
      if (mode === 'fixed' || mode === 'sweep') {
        const arc = Phaser.Math.DegToRad(w.arc || (mode === 'sweep' ? 70 : 26))
        const target = this.pickArcTarget(t, arc)
        t._target = target
        if (target) {
          const pp = this.predictedPos(target, t.x, t.y, s.projSpeed || 900)
          const desired = Math.atan2(pp.y - t.y, pp.x - t.x)
          if (mode === 'fixed') {
            // Aim assist inside the placed lane arc.
            let diff = (desired - t.baseAngle) % (Math.PI * 2)
            if (diff > Math.PI) diff -= Math.PI * 2
            if (diff < -Math.PI) diff += Math.PI * 2
            t.angle = t.baseAngle + clamp(diff, -arc / 2, arc / 2)
            t._aligned = true
          } else {
            // Sweep turret slews toward its target; fires once aligned.
            const slew = Math.max(1.6, (w.sweep || 45) / 32)
            t.angle = angleLerp(t.angle, desired, Math.min(1, dt * slew * 2.2))
            let diff = Math.abs((desired - t.angle) % (Math.PI * 2))
            if (diff > Math.PI) diff = Math.PI * 2 - diff
            t._aligned = diff < 0.09
          }
        } else if (mode === 'sweep') {
          t.angle = t.baseAngle + Math.sin(this.time * ((w.sweep || 45) / 40) + t.phase) * arc / 2
        } else {
          t.angle = t.baseAngle
        }
      } else if (mode === 'track') {
        const target = this.nearestEnemy(t.x, t.y, s.range)
        t._target = target
        if (target) {
          const pp = this.predictedPos(target, t.x, t.y, s.projSpeed || 700)
          t.angle = angleLerp(t.angle, Math.atan2(pp.y - t.y, pp.x - t.x), Math.min(1, dt * 10))
          t._aligned = true
        }
      } else if (mode === 'aura') {
        t.angle = 0
        const pulse = 1 + Math.sin(t.idleTime * 3.4 + t.phase) * (0.034 + mTier * 0.008)
        t.sprite.setScale(baseScale * pulse)
      } else if (mode === 'spin') {
        const hasFoe = !!this.nearestEnemy(t.x, t.y, s.range)
        t.angle += dt * (hasFoe ? (8.2 + mTier * 1.2) : (2.6 + mTier * 0.5))
      }

      const isFixedSpinAura = mode === 'aura' || mode === 'spin'
      // Improved animations: subtle living idle aim sway, rotary spin jitter, aura breathing pulse
      if (!t._target && directed && mode !== 'sweep') {
        t.angle = t.baseAngle + Math.sin(this.time * 1.5 + t.phase) * 0.075
      }
      if (w.kind === 'gatling' && t._target) {
        t.spinPhase = (t.spinPhase || 0) + dt * 28
      }
      const rx = isFixedSpinAura ? 0 : -Math.cos(t.angle) * (t.recoil || 0)
      const ry = isFixedSpinAura ? 0 : -Math.sin(t.angle) * (t.recoil || 0)
      const jitter = (w.kind === 'gatling' && (t.recoil || 0) > 0.4) ? Math.sin((t.spinPhase || 0) * 3) * 1.1 : 0
      t.sprite.setPosition(t.x + rx - Math.sin(t.angle) * jitter, t.y + ry + Math.cos(t.angle) * jitter)
      t.sprite.setRotation(mode === 'aura' ? 0 : t.angle)

      // Mid-level Unique Attack (Lv 13+): periodic special proc with telegraph!
      const lv = this.weaponLevel(w.id)
      t.uniqueTelegraph = 0
      if (this.state === 'battle' && lv >= UNIQUE_ATTACK_LEVEL) {
        const uDef = weaponUniqueAttack(w)
        if (t.uniqueCd == null) t.uniqueCd = uDef.cooldown * 0.45
        t.uniqueCd -= dt
        const hasFoe = !!(t._target && !t._target.dead) || !!this.nearestEnemy(t.x, t.y, s.range * 1.12)
        if (hasFoe) {
          if (t.uniqueCd <= 0.85 && t.uniqueCd > 0) {
            t.uniqueTelegraph = clamp(1 - t.uniqueCd / 0.85, 0, 1)
          } else if (t.uniqueCd <= 0) {
            const didUnique = this.fireUniqueAttack(t, buff)
            t.uniqueCd = didUnique ? uDef.cooldown : 0.4
          }
        } else {
          t.uniqueCd = Math.max(t.uniqueCd, 0.35)
        }
      }

      // Charge glow progress before heavy shots
      const isHeavy = w.kind === 'shell' || w.kind === 'mortar' || w.kind === 'magma' || w.kind === 'sniper' || w.kind === 'torpedo' || w.kind === 'quake' || w.kind === 'nova' || w.kind === 'holy' || w.kind === 'beam' || w.kind === 'cryo'
      t.chargeFrac = (isHeavy && t.cooldown > 0 && t.cooldown < 0.38 && (t._target || isFixedSpinAura))
        ? clamp(1 - t.cooldown / 0.38, 0, 1)
        : 0

      t.cooldown -= dt
      if (t.cooldown > 0) continue
      // Directed projectile turrets only fire at an acquired, aligned target.
      if (directed && w.kind !== 'cone' && w.kind !== 'hydro' && w.kind !== 'beam'
        && (!t._target || t._target.dead || !t._aligned)) {
        t.cooldown = 0.05
        continue
      }
      const fired = this.fireTurret(t, buff)
      if (fired && !isFixedSpinAura) {
        const tierBoost = 1 + (t.mergeTier || 0) * 0.24
        t.recoil = ((w.kind === 'shell' || w.kind === 'mortar' || w.kind === 'magma' || w.kind === 'sniper' || w.kind === 'scatter') ? 7.5 : 3.2) * tierBoost
      }
      t.cooldown = fired ? 1 / Math.max(0.05, s.rate) : 0.05
    }
  }

  fireUniqueAttack(t, buff) {
    const w = t.weapon, s = t.stats
    const u = weaponUniqueAttack(w)
    const target = (t._target && !t._target.dead) ? t._target : this.nearestEnemy(t.x, t.y, s.range * 1.15)
    if (!target) return false
    const ang = (w.aimMode === 'aura' || w.aimMode === 'spin')
      ? Math.atan2(target.y - t.y, target.x - t.x)
      : (t.angle ?? t.baseAngle ?? 0)
    const mx = t.x + Math.cos(ang) * 28, my = t.y + Math.sin(ang) * 28
    const dmg = s.damage * buff
    const colHex = hexToInt(u.color, 0xf2c84b)

    this.uniqueAttacksFired = (this.uniqueAttacksFired || 0) + 1
    this.addRing(t.x, t.y, 64, colHex, 0.42, 4.5)
    this.burst(t.x, t.y, colHex, 10, 140)
    if (this.time - (this._lastUniquePop || 0) > 1.0) {
      this._lastUniquePop = this.time
      this.floatText(t.x, t.y - 30, u.name.toUpperCase() + '!', u.color || '#ffe578')
    }

    switch (w.id) {
      case 'cannon': {
        // Carpet Barrage: 5 staggered shells down the lane!
        for (let i = 0; i < 5; i++) {
          const distF = 0.36 + i * 0.16
          const tx = t.x + Math.cos(ang) * s.range * distF + (Math.random() - 0.5) * 32
          const ty = t.y + Math.sin(ang) * s.range * distF + (Math.random() - 0.5) * 32
          this.scene?.time?.delayedCall(i * 95, () => {
            if (this.state !== 'battle') return
            this.explodeAt(tx, ty, (s.aoe || 95) * 1.1, dmg * 1.25, 0xf09a44, true, 220, 2)
            this.playAt('explosion', tx, { volume: 0.78 })
          })
        }
        this.playAt('cannon', t.x, { volume: 1.0 })
        return true
      }
      case 'ballista': {
        // Piercing Volley: 9-bolt fan with huge pierce!
        for (let i = -4; i <= 4; i++) {
          this.spawnProjectile(t, mx, my, ang + i * 0.065, dmg * 1.35, { pierceAdd: 6, isUnique: true })
        }
        this.addLine(mx, my, mx + Math.cos(ang) * s.range, my + Math.sin(ang) * s.range, 0x9ce2ff, 5, 0.22)
        this.playAt('sniper', t.x)
        return true
      }
      case 'frost': {
        // Frost Nova Freeze: wide solid freeze!
        const rad = s.range * 1.35
        this.playFxSheet('fx_frost_nova', t.x, t.y, { size: rad * 2.1, tint: 0xbef2ff, depth: 11.4 })
        this.addRing(t.x, t.y, rad, 0x9ee8ff, 0.55, 5.5)
        this.addRing(t.x, t.y, rad * 0.65, 0xffffff, 0.4, 3.5)
        for (const e of this.enemiesNear(t.x, t.y, rad)) {
          e.stunUntil = Math.max(e.stunUntil, this.time + 2.2)
          this.applySlow(e, 0.72, 4.5)
          this.damageEnemy(e, dmg * 2.2, 'aoe')
        }
        this.playAt('freeze', t.x)
        return true
      }
      case 'tesla': {
        // Overcharge Chain: leaps across up to 14 enemies with shock stun!
        const hitSet = new Set()
        let from = { x: t.x, y: t.y }
        let pool = this.enemiesNear(t.x, t.y, s.range * 1.25)
        for (let hop = 0; hop < 14 && pool.length; hop++) {
          pool.sort((a, b) => dist2(a.x, a.y, from.x, from.y) - dist2(b.x, b.y, from.x, from.y))
          const nxt = pool.find(e => !hitSet.has(e))
          if (!nxt) break
          hitSet.add(nxt)
          this.zapFx(from.x, from.y, nxt.x, nxt.y)
          nxt.stunUntil = Math.max(nxt.stunUntil, this.time + 0.85)
          this.damageEnemy(nxt, dmg * 1.45, 'zap')
          from = nxt
          pool = this.enemiesNear(from.x, from.y, 195)
        }
        this.playAt('zap', t.x, { volume: 1.05 })
        return hitSet.size > 0
      }
      case 'flamer': {
        // Firestorm Patch: 3 blazing pools along the lane!
        for (let i = 0; i < 3; i++) {
          const px = t.x + Math.cos(ang) * s.range * (0.42 + i * 0.28)
          const py = t.y + Math.sin(ang) * s.range * (0.42 + i * 0.28)
          this.addHazardPool(px, py, 96, (s.dot || 10) * 1.8, 4.2, 4.8)
          this.explodeAt(px, py, 92, dmg * 2.4, 0xff7d3c, false, 120)
        }
        this.coneFx(t.x, t.y, ang, s.range * 1.25)
        this.playAt('flame', t.x, { volume: 1.05 })
        return true
      }
      case 'gatling': {
        // Bullet Hose: 18-bolt rapid hose burst!
        for (let i = 0; i < 6; i++) {
          this.scene?.time?.delayedCall(i * 65, () => {
            if (this.state !== 'battle' || !t.sprite?.active) return
            const baseA = t.angle ?? ang
            for (const off of [-0.08, 0, 0.08]) {
              this.spawnProjectile(t, t.x + Math.cos(baseA) * 26, t.y + Math.sin(baseA) * 26, baseA + off, dmg * 1.1, { pierceAdd: 2, isUnique: true })
            }
          })
        }
        this.playAt('shoot', t.x, { pitch: 1.35, volume: 0.95 })
        return true
      }
      case 'mortar': {
        // Meteor Cluster: giant shell splitting into 8 clusters!
        this.explodeAt(target.x, target.y, (s.aoe || 116) * 1.35, dmg * 1.85, 0xf29644, true, 280, 8)
        this.playFxSheet('fx_meteor', target.x, target.y, { size: 220, depth: 12 })
        this.playAt('meteor', target.x)
        return true
      }
      case 'harpoon': {
        // Drag-Net: 5-spear wide fan dragging & stunning a huge pack!
        for (const off of [-0.28, -0.14, 0, 0.14, 0.28]) {
          this.spawnProjectile(t, mx, my, ang + off, dmg * 1.3, { pierceAdd: 4, isUnique: true })
          this.addLine(t.x, t.y, mx + Math.cos(ang + off) * s.range * 0.78, my + Math.sin(ang + off) * s.range * 0.78, 0x8ce8dc, 3, 0.26)
        }
        for (const e of this.enemiesNear(target.x, target.y, 115)) {
          this.pushEnemyBack(e, 190)
          e.stunUntil = Math.max(e.stunUntil, this.time + 1.2)
        }
        this.playAt('harpoon', t.x, { volume: 1.05 })
        return true
      }
      default: {
        // Tailored unique burst for all other 15 weapons!
        if (w.kind === 'cone' || w.kind === 'hydro') {
          const rad = s.range * 1.2
          this.addRing(t.x, t.y, rad, colHex, 0.45, 5)
          for (const e of this.enemiesNear(t.x, t.y, rad)) {
            this.applySlow(e, 0.55, 3)
            this.pushEnemyBack(e, 185)
            this.damageEnemy(e, dmg * 2.2, 'aoe')
          }
          this.playAt('hydro', t.x)
        } else if (w.kind === 'beam' || w.kind === 'sniper') {
          this.beamFx(mx, my, ang, s.range * 1.3)
          this.addLine(mx, my, mx + Math.cos(ang) * s.range * 1.3, my + Math.sin(ang) * s.range * 1.3, colHex, 8, 0.26)
          for (const e of this.enemiesNear(t.x, t.y, s.range * 1.3)) {
            const a = Math.atan2(e.y - t.y, e.x - t.x)
            let d = Math.abs((a - ang) % (Math.PI * 2))
            if (d > Math.PI) d = Math.PI * 2 - d
            if (d * Math.hypot(e.x - t.x, e.y - t.y) < 42) this.damageEnemy(e, dmg * 3.0, 'beam')
          }
          this.playAt('laser', t.x, { volume: 1.05 })
        } else if (w.kind === 'torpedo' || w.kind === 'flak' || w.kind === 'magma' || w.kind === 'acid') {
          const n = w.kind === 'flak' ? 5 : 3
          for (let i = 0; i < n; i++) {
            const off = (i - (n - 1) / 2) * 0.16
            this.spawnProjectile(t, mx, my, ang + off, dmg * 1.25, { target, isUnique: true })
          }
          this.playAt(w.kind === 'magma' ? 'magma' : 'torpedo', t.x)
        } else if (w.kind === 'scatter' || w.kind === 'venom' || w.kind === 'cryo') {
          const cnt = w.kind === 'scatter' ? 12 : w.kind === 'venom' ? 7 : 3
          for (let i = 0; i < cnt; i++) {
            const frac = cnt > 1 ? i / (cnt - 1) - 0.5 : 0
            this.spawnProjectile(t, mx, my, ang + frac * 0.6, dmg * 1.2, { pierceAdd: 2, isUnique: true })
          }
          this.playAt(w.kind === 'cryo' ? 'frost' : 'scatter', t.x)
        } else {
          // Aura / spin weapons: quake, nova, holy, coral, shredder
          const rad = s.range * 1.32
          this.addRing(t.x, t.y, rad, colHex, 0.5, 5.5)
          this.addRing(t.x, t.y, rad * 0.6, 0xffffff, 0.36, 3.5)
          for (const e of this.enemiesNear(t.x, t.y, rad)) {
            if (w.kind === 'quake' || w.kind === 'holy') e.stunUntil = Math.max(e.stunUntil, this.time + 1.5)
            if (w.kind === 'coral') this.applyElementalDot(e, (s.dot || 10) * 1.5, 4, 'coral')
            if (w.kind === 'nova') this.applySlow(e, 0.55, 3)
            this.damageEnemy(e, dmg * 2.2, 'aoe')
          }
          this.playAt(w.kind === 'holy' ? 'holyBell' : 'quake', t.x)
        }
        return true
      }
    }
  }

  fireTurret(t, buff) {
    const w = t.weapon, s = t.stats
    const dmg = s.damage * buff
    const mTier = clamp(Math.floor(Number(t.mergeTier) || 0), 0, MAX_MERGE_TIER)
    const fireAng = t.angle
    const muzzleDist = 26 + mTier * 4
    const mx = t.x + Math.cos(fireAng) * muzzleDist, my = t.y + Math.sin(fireAng) * muzzleDist
    switch (w.kind) {
      case 'stream': case 'sniper': case 'acid': case 'gatling': case 'harpoon': case 'venom': case 'cryo': {
        if (w.id === 'ballista') {
          if (mTier >= 3) {
            // Merge III: Rail Lance down center + 4 flanking bolts!
            this.spawnProjectile(t, mx, my, fireAng, dmg * 0.72, { pierceAdd: 8, speedMul: 1.45, scaleMul: 1.5, railLance: true })
            for (const off of [-0.15, -0.07, 0.07, 0.15]) this.spawnProjectile(t, mx, my, fireAng + off, dmg * 0.16)
            this.addLine(mx, my, mx + Math.cos(fireAng) * s.range * 0.95, my + Math.sin(fireAng) * s.range * 0.95, 0xfff0b0, 6, 0.18)
          } else if (mTier === 2 || s.empowered || s.apex) {
            // Merge II / Mastery II+: 5-bolt pierce fan
            const bMul = mTier === 2 ? 0.28 : 0.65
            for (const off of [-0.16, -0.08, 0, 0.08, 0.16]) this.spawnProjectile(t, mx, my, fireAng + off, dmg * bMul, { pierceAdd: mTier >= 2 ? 2 : 0 })
            this.addLine(mx, my, mx + Math.cos(fireAng) * s.range * 0.78, my + Math.sin(fireAng) * s.range * 0.78, 0xffe4a8, 4, 0.12)
          } else if (mTier === 1 || s.evolved) {
            // Merge I / Mastery I: 3-bolt fan
            const bMul = mTier === 1 ? 0.42 : 0.74
            for (const off of [-0.09, 0, 0.09]) this.spawnProjectile(t, mx, my, fireAng + off, dmg * bMul)
            this.addLine(mx, my, mx + Math.cos(fireAng) * s.range * 0.7, my + Math.sin(fireAng) * s.range * 0.7, 0xcfe4ff, 3, 0.1)
          } else {
            this.spawnProjectile(t, mx, my, fireAng, dmg)
          }
        } else if (w.id === 'gatling') {
          const streams = Math.min(4, 1 + Math.max(mTier, s.apex ? 3 : s.empowered ? 2 : s.evolved ? 1 : 0))
          const nx = -Math.sin(fireAng) * 9, ny = Math.cos(fireAng) * 9
          const dmgMul = mTier > 0
            ? (streams === 4 ? 0.30 : streams === 3 ? 0.40 : streams === 2 ? 0.56 : 1)
            : (streams === 4 ? 0.52 : streams === 3 ? 0.62 : streams === 2 ? 0.72 : 1)
          for (let i = 0; i < streams; i++) {
            const k = streams > 1 ? (i - (streams - 1) / 2) : 0
            this.spawnProjectile(t, mx + nx * k, my + ny * k, fireAng, dmg * dmgMul, { pierceAdd: mTier >= 3 ? 2 : 0 })
          }
        } else if (w.id === 'harpoon') {
          const spears = 1 + mTier
          const dmgMul = spears >= 4 ? 0.45 : spears === 3 ? 0.56 : spears === 2 ? 0.72 : 1
          const cnt = Math.min(3, spears)
          for (let i = 0; i < cnt; i++) {
            const off = cnt > 1 ? (i - (cnt - 1) / 2) * 0.14 : 0
            this.spawnProjectile(t, mx, my, fireAng + off, dmg * dmgMul, { pierceAdd: mTier * 2 })
            this.addLine(t.x, t.y, mx + Math.cos(fireAng + off) * s.range * 0.58, my + Math.sin(fireAng + off) * s.range * 0.58, mTier >= 3 ? 0xffe49c : 0xa8c6cc, 2.5 + mTier * 0.6, 0.16)
          }
          if (mTier >= 3 && t._target && !t._target.dead) {
            for (const e of this.enemiesNear(t._target.x, t._target.y, 75)) {
              this.pushEnemyBack(e, 110)
              e.stunUntil = Math.max(e.stunUntil, this.time + 0.55)
            }
          }
        } else if (w.id === 'blowdart') {
          const darts = Math.min(4, 1 + Math.max(mTier, s.apex ? 3 : s.empowered ? 2 : s.evolved ? 1 : 0))
          const dmgMul = darts >= 4 ? 0.58 : darts === 3 ? 0.68 : darts === 2 ? 0.78 : 1
          for (let i = 0; i < darts; i++) {
            const off = darts > 1 ? (i - (darts - 1) / 2) * 0.08 : 0
            this.spawnProjectile(t, mx, my, fireAng + off, dmg * dmgMul)
          }
        } else if (mTier >= 2 || s.apex) {
          const shots = mTier >= 3 ? 3 : 2
          const mul = shots === 3 ? 0.58 : 0.72
          for (let i = 0; i < shots; i++) {
            const off = (i - (shots - 1) / 2) * 0.075
            this.spawnProjectile(t, mx, my, fireAng + off, dmg * mul, { pierceAdd: mTier })
          }
        } else {
          this.spawnProjectile(t, mx, my, fireAng, dmg, { pierceAdd: mTier })
        }
        if (w.goldBonus && !this.demoMode) {
          this.coins += 0.35
          this.coinsEarned += 0.35
        }
        if (w.kind === 'sniper') {
          this.spawnMuzzleFlash(t, mx, my, true)
          const rx2 = mx + Math.cos(fireAng) * s.range
          const ry2 = my + Math.sin(fireAng) * s.range
          this.addLine(mx, my, rx2, ry2, 0xf2cf6c, 7 + mTier * 1.8, 0.28)
          this.addLine(mx, my, rx2, ry2, 0xfff8dc, 3 + mTier * 0.8, 0.16)
          this.addRing(mx, my, 20 + mTier * 5, 0xfff0c8, 0.16, 2.8)
          this.addRing(mx + Math.cos(fireAng) * s.range * 0.45, my + Math.sin(fireAng) * s.range * 0.45, 22 + mTier * 4, 0xf2cf6c, 0.18, 2.2)
          this.playAt('sniper', t.x)
        } else if (w.kind === 'acid') {
          this.spawnMuzzleFlash(t, mx, my, false)
          this.burst(mx, my, 0x9ce258, 4 + mTier * 2, 80)
          this.playAt('acid', t.x)
        } else if (w.kind === 'venom') {
          this.spawnMuzzleFlash(t, mx, my, false)
          this.burst(mx, my, 0x7ae054, 4 + mTier, 85)
          this.playAt('acid', t.x, { pitch: 1.32, volume: 0.68 })
        } else if (w.kind === 'harpoon') {
          this.spawnMuzzleFlash(t, mx, my, mTier >= 2)
          this.addRing(mx, my, 18 + mTier * 4, 0x8ad8d0, 0.14, 2.5)
          this.burst(mx, my, 0xa8d8d4, 5 + mTier * 2, 95)
          this.playAt('harpoon', t.x)
        } else if (w.kind === 'cryo') {
          this.spawnMuzzleFlash(t, mx, my, mTier >= 2)
          this.addRing(mx, my, 20 + mTier * 5, 0xa6e6f5, 0.16, 2.8)
          this.burst(mx, my, 0xcfeef8, 5 + mTier * 2, 110)
          this.playAt('frost', t.x, { pitch: 0.88 })
        } else if (w.kind === 'gatling') {
          this.spawnMuzzleFlash(t, mx, my, mTier >= 3)
          this.addLine(mx, my, mx + Math.cos(fireAng) * (s.range * 0.38), my + Math.sin(fireAng) * (s.range * 0.38), 0xf6d884, 2.4 + mTier * 0.5, 0.08)
          this.playAt('shoot', t.x, { pitch: 1.18, volume: 0.72 })
        } else {
          this.spawnMuzzleFlash(t, mx, my, mTier >= 3)
          if (w.id === 'crystal_ballista') this.burst(mx, my, 0x9cecff, 4 + mTier, 95)
          this.playAt('shoot', t.x)
        }
        return true
      }
      case 'scatter': {
        if (!t._target || t._target.dead) return false
        const pellets = (s.pellets || 5) + mTier * 2
        const span = Phaser.Math.DegToRad(40 + mTier * 6)
        const dmgScale = pellets > 5 ? (5 / pellets) * (1 + mTier * 0.25) : 1
        for (let i = 0; i < pellets; i++) {
          const frac = pellets > 1 ? i / (pellets - 1) - 0.5 : 0
          const ang = fireAng + frac * span
          this.spawnProjectile(t, mx, my, ang, dmg * dmgScale)
        }
        this.spawnMuzzleFlash(t, mx, my, true)
        this.addRing(mx, my, 24 + mTier * 5, 0xf2c87a, 0.16, 3)
        this.burst(mx, my, 0xd8c9a3, 6 + mTier * 2, 95)
        this.playAt('scatter', t.x)
        return true
      }
      case 'shell': case 'mortar': case 'magma': {
        if (w.goldBonus && !this.demoMode) {
          this.coins += 0.85
          this.coinsEarned += 0.85
        }
        if (w.kind === 'shell') {
          if (mTier === 1) {
            // Merge I Cannon: 3-shell spread salvo!
            for (const off of [-0.14, 0, 0.14]) {
              this.spawnProjectile(t, mx, my, fireAng + off, dmg * 0.38, { target: off === 0 ? t._target : null })
            }
          } else if (mTier === 2) {
            // Merge II Cannon: 3-shell Cluster Rain!
            for (const off of [-0.15, 0, 0.15]) {
              this.spawnProjectile(t, mx, my, fireAng + off, dmg * 0.34, { target: off === 0 ? t._target : null, clusterOverride: Math.max(3, s.cluster || 0) })
            }
          } else if (mTier >= 3) {
            // Merge III Cannon: Mega Shell (huge blast + heavy cluster ring!)
            this.spawnProjectile(t, mx, my, fireAng, dmg * 0.92, {
              target: t._target, scaleMul: 1.65, aoeMul: 1.24, clusterOverride: Math.max(6, s.cluster || 0), megaShell: true,
            })
          } else {
            this.spawnProjectile(t, mx, my, fireAng, dmg, { target: t._target })
          }
        } else {
          // Mortar & Magma: Tier 1 twin shells -> Tier 2 cluster mortar -> Tier 3 siege barrage (3 shells + clusters)
          if (mTier === 1) {
            for (const off of [-0.08, 0.08]) this.spawnProjectile(t, mx, my, fireAng + off, dmg * 0.54, { target: t._target, spreadOffset: off * 380 })
          } else if (mTier === 2) {
            this.spawnProjectile(t, mx, my, fireAng, dmg * 0.92, { target: t._target, scaleMul: 1.3, clusterOverride: Math.max(5, s.cluster || 0) })
          } else if (mTier >= 3) {
            for (const off of [-0.12, 0, 0.12]) {
              this.spawnProjectile(t, mx, my, fireAng + off, dmg * 0.40, {
                target: t._target, spreadOffset: off * 420, scaleMul: 1.35, clusterOverride: Math.max(5, s.cluster || 0),
              })
            }
          } else {
            this.spawnProjectile(t, mx, my, fireAng, dmg, { target: t._target })
          }
        }
        this.spawnMuzzleFlash(t, mx, my, true)
        const ringCol = w.kind === 'magma' ? 0xf08c48 : (mTier >= 3 ? 0xffe494 : 0xf2c87a)
        this.addRing(mx, my, 24 + mTier * 7, ringCol, 0.18, 3 + mTier * 0.7)
        this.burst(mx, my, w.kind === 'magma' ? 0xe07840 : 0xd8c9a3, 5 + mTier * 3, 85)
        this.playAt(w.kind === 'magma' ? 'magma' : 'cannon', t.x)
        return true
      }
      case 'torpedo': case 'flak': {
        const target = t._target && !t._target.dead ? t._target : this.nearestEnemy(t.x, t.y, s.range)
        if (!target) return false
        const pp = this.predictedPos(target, t.x, t.y, s.projSpeed || 700)
        const aim = Math.atan2(pp.y - t.y, pp.x - t.x)
        t.angle = aim
        t.sprite.setRotation(aim)
        const nx = t.x + Math.cos(aim) * muzzleDist, ny = t.y + Math.sin(aim) * muzzleDist
        const count = mTier >= 3 ? 3 : mTier >= 1 ? 2 : 1
        const mul = count === 3 ? 0.56 : count === 2 ? 0.68 : 1
        for (let i = 0; i < count; i++) {
          const off = count > 1 ? (i - (count - 1) / 2) * 0.14 : 0
          this.spawnProjectile(t, nx, ny, aim + off, dmg * mul, { target, clusterOverride: mTier >= 2 ? Math.max(3, s.cluster || 0) : undefined })
        }
        this.spawnMuzzleFlash(t, nx, ny, w.kind === 'flak' || mTier >= 2)
        if (w.kind === 'torpedo') {
          this.spawnPuff(nx, ny, 0.25, 0.55 + mTier * 0.14, 0.22, 0xd8f0f4, 0.72)
          this.playAt('torpedo', t.x)
        } else {
          this.addRing(nx, ny, 16 + mTier * 4, 0xf2c87a, 0.12, 2)
          this.playAt('cannon', t.x, { pitch: 1.38, volume: 0.72 })
        }
        return true
      }
      case 'frost': {
        const targets = this.enemiesNear(t.x, t.y, s.range)
        if (!targets.length) return false
        this.playFxSheet('fx_frost_nova', t.x, t.y, { size: s.range * (s.evolved || mTier >= 1 ? 2.2 : 1.9), tint: 0xb6e6ee, depth: 11 })
        this.burst(t.x, t.y, 0xcfeef8, (s.evolved ? 14 : 8) + mTier * 4, 210)
        this.addRing(t.x, t.y, s.range, 0x9cd8e8, 0.42, 4 + mTier)
        this.addRing(t.x, t.y, s.range * 0.52, 0xe8fbff, 0.30, 2.6 + mTier * 0.5)
        // Radial frost crystal shatter spokes
        const shards = 6 + mTier * 2
        for (let i = 0; i < shards; i++) {
          const sa = (i / shards) * Math.PI * 2 + (t.idleTime || 0)
          const r1 = s.range * 0.28, r2 = s.range * 0.78
          this.addLine(t.x + Math.cos(sa) * r1, t.y + Math.sin(sa) * r1, t.x + Math.cos(sa) * r2, t.y + Math.sin(sa) * r2, 0xd4f4ff, 2.2 + mTier * 0.5, 0.24)
        }
        for (const e of targets) {
          this.applySlow(e, Math.min(0.88, (s.slow || 0.45) + mTier * 0.05), (s.slowDur || 2.2) + mTier * 0.45)
          if (mTier >= 2) this.applyTurretStun(e, mTier >= 3 ? 0.45 : 0.24, 2.6)
          else if (s.empowered && s.stunDur) this.applyTurretStun(e, Math.min(0.45, s.stunDur), 2.6)
          this.damageEnemy(e, dmg, 'aoe')
        }
        this.playAt('frost', t.x)
        return true
      }
      case 'coral': {
        const targets = this.enemiesNear(t.x, t.y, s.range)
        if (!targets.length) return false
        let zapped = 0
        for (const e of targets) {
          if (zapped < 4 + mTier) {
            this.playFxSheet('fx_zap', e.x, e.y, { size: 54 + mTier * 8, tint: 0x7ae4d8, depth: 11 })
            zapped++
          }
          if (s.dot) {
            this.applyElementalDot(e, s.dot * buff, s.dotDur || 2.5, 'coral')
          }
          this.damageEnemy(e, dmg, 'aoe')
        }
        this.addRing(t.x, t.y, s.range, 0x5cc4b8, 0.36, 4.5 + mTier)
        this.addRing(t.x, t.y, s.range * 0.72, 0xb6f2e8, 0.28, 2.5)
        this.playAt('zap', t.x, { pitch: 1.15 })
        return true
      }
      case 'quake': {
        const targets = this.enemiesNear(t.x, t.y, s.range)
        if (!targets.length) return false
        if (this.scene.textures.exists('quake_ring')) {
          const qr = this.scene.add.image(t.x, t.y, 'quake_ring').setDepth(9.6).setScale(0.35).setAlpha(0.95)
          this.fxLayer.add(qr)
          const endSc = (s.range * 2.1) / 148
          this.effects.push({
            sprite: qr, life: 0.42, maxLife: 0.42,
            startScale: 0.35, endScale: endSc, baseAlpha: 0.95, fadeOnly: true,
          })
        }
        this.addRing(t.x, t.y, s.range, 0xc29864, 0.45, 5.5 + mTier)
        this.addRing(t.x, t.y, s.range * 0.58, 0xf2c878, 0.34, 3.8 + mTier * 0.6)
        // Radial seismic ground fracture cracks
        const cracks = 6 + mTier * 2
        for (let i = 0; i < cracks; i++) {
          const ca = (i / cracks) * Math.PI * 2 + Math.random() * 0.28
          const r1 = 22, r2 = s.range * (0.62 + Math.random() * 0.28)
          const mx1 = t.x + Math.cos(ca + 0.12) * (r2 * 0.52)
          const my1 = t.y + Math.sin(ca + 0.12) * (r2 * 0.52)
          this.addLine(t.x + Math.cos(ca) * r1, t.y + Math.sin(ca) * r1, mx1, my1, 0x3a2614, 3.2 + mTier * 0.5, 0.48)
          this.addLine(mx1, my1, t.x + Math.cos(ca) * r2, t.y + Math.sin(ca) * r2, 0xd8a868, 2.2 + mTier * 0.4, 0.38)
        }
        this.burst(t.x, t.y, 0x9b7e54, 14 + mTier * 4, 175)
        this.shake(150, 0.004)
        const kb = (s.knockback || 165) * (1 + mTier * 0.15)
        for (const e of targets) {
          const dx = e.x - t.x, dy = e.y - t.y
          const d = Math.hypot(dx, dy) || 1
          const wt = e.def.behavior === 'boss' ? 0.14 : e.def.behavior === 'brute' ? 0.4 : 1
          e.kbTargetS = clamp((e.kbTargetS || 0) - kb * wt * 0.3, -110, 40)
          e.kbTargetLat = clamp((e.kbTargetLat || 0) + ((dx * (e.nx || 1) + dy * (e.ny || 0)) / d) * kb * wt * 0.16, -42, 42)
          this.applyTurretStun(e, (s.stunDur || 0.9) + mTier * 0.15, 2.4)
          this.damageEnemy(e, dmg, 'aoe')
        }
        this.playAt('quake', t.x)
        return true
      }
      case 'zap': {
        const initPool = this.enemiesNear(t.x, t.y, s.range)
        if (!initPool.length) return false
        const branches = mTier >= 3 ? 3 : mTier >= 2 ? 2 : 1
        const hitSet = new Set()
        let totalHits = 0
        for (let b = 0; b < branches; b++) {
          let from = { x: t.x, y: t.y }
          let pool = initPool
          let hit = 0
          const maxHops = Math.max(3, (s.chain || 3) + (mTier === 1 ? 2 : 0))
          while (hit < maxHops && pool.length) {
            pool.sort((a, b2) => dist2(a.x, a.y, from.x, from.y) - dist2(b2.x, b2.y, from.x, from.y))
            const target = pool.find(e => !hitSet.has(e))
            if (!target) break
            hitSet.add(target)
            this.zapFx(from.x, from.y, target.x, target.y, w.id === 'obsidian_tesla' ? 0xf28c44 : 0x7cb8e8, mTier)
            if (totalHits < 5) {
              this.playFxSheet('fx_zap', target.x, target.y, { size: 58 + mTier * 8, tint: w.id === 'obsidian_tesla' ? 0xffb87c : 0xd4ecff, depth: 11 })
              this.burst(target.x, target.y, w.id === 'obsidian_tesla' ? 0xf29648 : 0xb8e6ff, 4 + mTier * 2, 130)
            }
            if (s.slow) this.applySlow(target, s.slow, s.slowDur || 0.6)
            if (s.dot) this.applyElementalDot(target, s.dot * buff, s.dotDur || 2.5, 'fire')
            if ((s.empowered || mTier >= 2) && (s.stunDur || mTier >= 2)) {
              this.applyTurretStun(target, s.stunDur || 0.32, 2.4)
            }
            this.damageEnemy(target, dmg * Math.pow(0.78, hit), 'zap')
            from = target
            pool = this.enemiesNear(from.x, from.y, 165)
            hit++
            totalHits++
          }
        }
        // Merge III Tesla: Storm Nova electric shockwave ring!
        if (mTier >= 3) {
          this.addRing(t.x, t.y, s.range * 0.92, 0x9ce2ff, 0.38, 5)
          this.addRing(t.x, t.y, s.range * 0.56, 0xffffff, 0.28, 3)
          for (const e of initPool) this.damageEnemy(e, dmg * 0.45, 'zap')
        }
        this.playAt('zap', t.x)
        return totalHits > 0
      }
      case 'cone': {
        const jetAngles = mTier >= 3 ? [-0.30, 0, 0.30] : mTier === 2 ? [-0.22, 0.22] : [0]
        const effRange = s.range * (mTier >= 1 ? 1.12 : 1)
        const arc = Phaser.Math.DegToRad((w.arc || 55) * (s.arcMul || 1) * (1 + mTier * 0.1))
        let any = false
        for (const e of this.enemiesNear(t.x, t.y, effRange)) {
          const a = Math.atan2(e.y - t.y, e.x - t.x)
          const hitJet = jetAngles.some(off => {
            let d = Math.abs((a - (fireAng + off)) % (Math.PI * 2))
            if (d > Math.PI) d = Math.PI * 2 - d
            return d < arc / 2 + 0.25
          })
          if (hitJet) {
            this.applyElementalDot(e, (s.dot || dmg) * buff, s.dotDur || 2.5, 'fire')
            this.damageEnemy(e, dmg * 0.35, 'dot')
            any = true
          }
        }
        if (any) {
          this.spawnMuzzleFlash(t, mx, my, mTier >= 2)
          for (const off of jetAngles) {
            this.coneFx(t.x, t.y, fireAng + off, effRange)
          }
          const ex = t.x + Math.cos(fireAng) * effRange * 0.7, ey = t.y + Math.sin(fireAng) * effRange * 0.7
          this.burst(ex, ey, 0xf07830, 7 + mTier * 2, 170)
          this.burst(ex, ey, 0xffc46a, 4 + mTier, 120)
          this.playAt('flame', t.x)
          if (this.time - (t._poolAt || 0) > (mTier >= 3 ? 0.85 : 1.1)) {
            t._poolAt = this.time
            const px = t.x + Math.cos(fireAng) * effRange * 0.62
            const py = t.y + Math.sin(fireAng) * effRange * 0.62
            this.addHazardPool(px, py, 86 + mTier * 10, s.dot || 8, s.dotDur || 3, 2.8)
          }
        }
        return any
      }
      case 'hydro': {
        const arc = Phaser.Math.DegToRad((w.arc || 68) * (1 + mTier * 0.14))
        let any = false
        const kb = (s.knockback || 115) * (1 + mTier * 0.18)
        for (const e of this.enemiesNear(t.x, t.y, s.range)) {
          const a = Math.atan2(e.y - t.y, e.x - t.x)
          let d = Math.abs((a - fireAng) % (Math.PI * 2))
          if (d > Math.PI) d = Math.PI * 2 - d
          if (d < arc / 2 + 0.25) {
            this.applySlow(e, s.slow || 0.35, s.slowDur || 1.6)
            this.pushEnemyBack(e, kb)
            this.damageEnemy(e, dmg, 'aoe')
            any = true
          }
        }
        if (any) {
          this.spawnMuzzleFlash(t, mx, my, mTier >= 2)
          if (this.scene.textures.exists('hydro_stream')) {
            const jets = mTier >= 2 ? [-0.16, 0.16] : [0]
            for (const off of jets) {
              const hs = this.scene.add.image(mx, my, 'hydro_stream')
                .setDepth(10.8).setOrigin(0.08, 0.5).setRotation(fireAng + off)
                .setDisplaySize(s.range * 1.02, s.range * (0.58 + mTier * 0.08)).setAlpha(0.9)
              this.fxLayer.add(hs)
              this.effects.push({ sprite: hs, life: 0.22, maxLife: 0.22, fadeOnly: true, baseAlpha: 0.9 })
            }
          } else {
            this.addRing(mx, my, s.range * 0.65, 0x7ecae0, 0.22, 4)
          }
          this.playAt('hydro', t.x)
        }
        return any
      }
      case 'beam': {
        const beamOffsets = mTier >= 2 ? [-0.07, 0.07] : [0]
        const widthTol = 26 + mTier * 8
        for (const e of this.enemiesNear(t.x, t.y, s.range)) {
          const a = Math.atan2(e.y - t.y, e.x - t.x)
          const dist = Math.hypot(e.x - t.x, e.y - t.y)
          if (beamOffsets.some(off => {
            let d = Math.abs((a - (fireAng + off)) % (Math.PI * 2))
            if (d > Math.PI) d = Math.PI * 2 - d
            return d * dist < widthTol
          })) {
            this.damageEnemy(e, dmg, 'beam')
          }
        }
        for (const off of beamOffsets) {
          this.beamFx(mx, my, fireAng + off, s.range)
          const bx2 = mx + Math.cos(fireAng + off) * s.range
          const by2 = my + Math.sin(fireAng + off) * s.range
          this.addLine(mx, my, bx2, by2, 0xf5d468, 5 + mTier * 1.4, 0.22)
        }
        this.addRing(mx, my, 18 + mTier * 5, 0xfff0c4, 0.16, 2.8)
        this.burst(mx, my, 0xffe488, 4 + mTier * 2, 90)
        this.playAt('laser', t.x)
        return true
      }
      case 'nova': case 'holy': {
        const targets = this.enemiesNear(t.x, t.y, s.range)
        if (!targets.length) return false
        if (w.kind === 'holy') {
          this.playFxSheet('fx_holy', t.x, t.y, { size: s.range * 1.6, tint: 0xfbe196, depth: 11 })
          this.addRing(t.x, t.y, s.range, 0xf3d478, 0.42, 4.5 + mTier)
          if (mTier >= 2) this.addRing(t.x, t.y, s.range * 0.62, 0xfff4d0, 0.3, 3.2)
          this.playAt('holyBell', t.x, { volume: 0.75 })
        } else {
          this.playFxSheet('fx_frost_nova', t.x, t.y, { size: s.range * 1.85, tint: 0xcab0e8, depth: 11 })
          this.addRing(t.x, t.y, s.range, 0xb89ad8, 0.4, 4 + mTier)
          if (mTier >= 2) this.addRing(t.x, t.y, s.range * 0.62, 0xe8d8ff, 0.3, 3.2)
          this.playAt('ability', t.x, { volume: 0.8 })
        }
        for (const e of targets) {
          this.damageEnemy(e, dmg, 'aoe')
          if (w.kind === 'holy') this.applyTurretStun(e, 0.7 + mTier * 0.15, 2.2)
          else if (s.slow) this.applySlow(e, s.slow, s.slowDur || 1.2)
        }
        return true
      }
      case 'shredder': {
        const targets = this.enemiesNear(t.x, t.y, s.range)
        if (!targets.length) return false
        for (const e of targets) this.damageEnemy(e, dmg, 'aoe')
        this.addRing(t.x, t.y, s.range * 0.9, 0xd8cfc0, 0.14, 3.5 + mTier)
        this.addRing(t.x, t.y, s.range * 0.58, 0xf2c878, 0.16, 2.5 + mTier * 0.4)
        for (let i = 0; i < 4 + mTier; i++) {
          const sa = (t.angle || 0) + (i / (4 + mTier)) * Math.PI * 2
          this.addLine(t.x + Math.cos(sa) * (s.range * 0.4), t.y + Math.sin(sa) * (s.range * 0.4), t.x + Math.cos(sa + 0.5) * (s.range * 0.85), t.y + Math.sin(sa + 0.5) * (s.range * 0.85), 0xf0e4d2, 2.2, 0.12)
        }
        this.burst(t.x, t.y, 0xd8c9a3, 7 + mTier * 2, 150)
        this.playAt('shredder', t.x)
        return true
      }
      default: return false
    }
  }

  spawnProjectile(t, x, y, angle, dmg, opts = {}) {
    const w = t.weapon, s = t.stats
    const prefTex = {
      stream: 'proj_stream',
      gatling: 'proj_stream',
      sniper: 'proj_stream',
      frost: 'proj_frost',
      acid: 'proj_frost',
      shell: 'proj_shell',
      mortar: 'proj_mortar',
      harpoon: 'proj_harpoon',
      torpedo: 'proj_torpedo',
      magma: 'proj_magma',
      venom: 'proj_venom',
      cryo: 'proj_cryo',
      scatter: 'proj_scatter',
      flak: 'proj_flak',
    }[w.kind] || 'proj_stream'
    const fallbackTex = (w.kind === 'magma' || w.kind === 'mortar')
      ? 'proj_mortar'
      : (w.kind === 'torpedo' || w.kind === 'flak' || w.kind === 'shell')
        ? 'proj_shell'
        : (w.kind === 'cryo' || w.kind === 'frost')
          ? 'proj_frost'
          : 'proj_stream'
    const tex = this.scene.textures.exists(prefTex) ? prefTex : fallbackTex
    this.shotsFired = (this.shotsFired || 0) + 1
    const mTier = clamp(Math.floor(Number(t.mergeTier) || 0), 0, MAX_MERGE_TIER)
    const sprite = this.acquireProjSprite(tex, x, y, angle)
    const scaleBoost = (opts.scaleMul || 1) * (1 + mTier * 0.14)
    const elSummary = this.turretElementSummary(w.id)
    const elemHex = elSummary.combos.length > 0
      ? (elSummary.combos[0].hex || elSummary.dominant?.hex || null)
      : (elSummary.dominant?.hex || null)
    if (elemHex) sprite.setTint(elemHex).setScale(scaleBoost)
    else if (w.kind === 'acid') sprite.setTint(0x9fd068).setScale(scaleBoost)
    else if (w.kind === 'venom' && tex !== 'proj_venom') sprite.setTint(0x78c858).setScale(scaleBoost)
    else if (w.kind === 'gatling') sprite.setTint(0xf5d482).setScale(1.05 * scaleBoost, 0.9 * scaleBoost)
    else if (w.kind === 'sniper' || opts.railLance) sprite.setTint(0xfff0c4).setScale(1.35 * scaleBoost, 0.9 * scaleBoost)
    else if (opts.megaShell) sprite.setTint(0xffe09c).setScale(scaleBoost * 1.15)
    else if (scaleBoost !== 1) sprite.setScale(scaleBoost)
    const speed = (s.projSpeed || w.projSpeed || 700) * (opts.speedMul || 1)
    const range = s.range || 320
    let tx, ty
    if (opts.target && !opts.target.dead) {
      const pp = this.predictedPos(opts.target, t.x, t.y, speed)
      tx = pp.x + (opts.spreadOffset ? -Math.sin(angle) * opts.spreadOffset * 0.3 : 0)
      ty = pp.y + (opts.spreadOffset ? Math.cos(angle) * opts.spreadOffset * 0.3 : 0)
      // Clamp impact point inside real range (ring == reach, exactly).
      const dd = Math.hypot(tx - t.x, ty - t.y)
      const maxD = range * 0.97
      if (dd > maxD) { tx = t.x + (tx - t.x) / dd * maxD; ty = t.y + (ty - t.y) / dd * maxD }
    } else {
      tx = t.x + Math.cos(angle) * range * 0.92
      ty = t.y + Math.sin(angle) * range * 0.92
    }
    const flyDist = Math.max(40, Math.hypot(tx - x, ty - y))
    const aoeVal = (s.aoe || 0) * (opts.aoeMul || 1)
    const pierceVal = (s.pierce || 0) + (opts.pierceAdd || 0)
    this.projectiles.push({
      sprite, x, y, prevX: x, prevY: y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      speed, dmg, kind: w.kind, weaponId: w.id, elemHex, aoe: aoeVal, pierce: pierceVal, initialPierce: pierceVal, hitsCount: 0,
      slow: s.slow || 0, slowDur: s.slowDur || 0, dot: s.dot || 0, dotDur: s.dotDur || 0,
      stunDur: s.stunDur || 0,
      knockback: w.kind === 'harpoon' ? 70 : (s.knockback || 0),
      cluster: opts.clusterOverride != null ? opts.clusterOverride : (s.cluster || 0),
      mergeTier: mTier,
      megaShell: !!opts.megaShell,
      railLance: !!opts.railLance,
      target: opts.target || null,
      life: Math.max(0.05, (range - 26) / speed), // muzzle offset 26: max reach == range ring
      hitSet: new Set(),
      tx, ty,
      t0: this.time,
      flight: flyDist / speed,
      sx: x, sy: y, ox: t.x, oy: t.y, range,
      trailTimer: 0,
      bounced: false,
    })
  }

  addHazardPool(x, y, radius, dot, dotDur, life = 4.4) {
    if (!this.scene) return
    if (this.hazardPools.length >= 12) {
      const old = this.hazardPools.shift()
      old.sprite?.destroy()
    }
    const g = this.scene.add.graphics().setDepth(1.6)
    g.fillStyle(0x3a1c10, 0.9)
    g.fillCircle(0, 0, radius * 0.9)
    g.fillStyle(0xc84a1e, 0.85)
    g.fillCircle(0, 0, radius * 0.72)
    g.fillStyle(0xf08c30, 0.8)
    g.fillCircle(-radius * 0.14, -radius * 0.1, radius * 0.36)
    g.fillCircle(radius * 0.22, radius * 0.16, radius * 0.26)
    g.setPosition(x, y)
    this.decalLayer.add(g)
    this.hazardPools.push({
      x, y, radius: radius * 0.9, dot, dotDur,
      sprite: g, life, maxLife: life, tickTimer: 0.1,
    })
  }

  updateProjectiles(dt) {
    for (const p of this.projectiles) {
      if (p.dead) continue
      p.life -= dt
      p.prevX = p.x
      p.prevY = p.y
      p.trailTimer = (p.trailTimer || 0) - dt
      if (p.kind === 'mortar' || p.kind === 'magma') {
        const k = clamp((this.time - p.t0) / Math.max(0.1, p.flight), 0, 1)
        p.x = (p.sx ?? p.x) + (p.tx - (p.sx ?? p.x)) * k
        p.y = (p.sy ?? p.y) + (p.ty - (p.sy ?? p.y)) * k
        p.sprite.setScale(1 + Math.sin(k * Math.PI) * 0.9)
        if (p.trailTimer <= 0 && this.effects.length < 180) {
          p.trailTimer = 0.055
          this.spawnPuff(p.x, p.y, 0.24, 0.34, 0.28, p.kind === 'magma' ? 0xf08c48 : 0xe8e0cf, 0.62)
        }
        if (k >= 1 || p.life <= 0) {
          const isMagma = p.kind === 'magma'
          const rad = p.aoe || (isMagma ? 105 : 110)
          this.explodeAt(p.tx, p.ty, rad, p.dmg, isMagma ? 0xf07838 : 0xe08a4c, true, null, p.cluster || 0)
          if (isMagma) {
            this.addHazardPool(p.tx, p.ty, rad * 0.72, p.dot || 13, p.dotDur || 4, 4.4)
            this.burst(p.tx, p.ty, 0xf48c34, 10 + (p.mergeTier || 0) * 3, 185)
            for (const e of this.enemiesNear(p.tx, p.ty, rad)) {
              this.applyElementalDot(e, p.dot || 13, p.dotDur || 4, 'fire')
            }
          } else {
            this.addDecal(p.tx, p.ty, rad * 0.45, 0x2a1c10, 0.36, 9)
            this.burst(p.tx, p.ty, 0x9b8668, 10 + (p.mergeTier || 0) * 3, 195)
            this.addRing(p.tx, p.ty, rad * 0.85, 0xd8c098, 0.32, 3.5 + (p.mergeTier || 0) * 0.6)
          }
          this.playAt('explosion', p.tx)
          p.dead = true
        }
      } else {
        if (p.kind === 'torpedo') {
          if (!p.target || p.target.dead) p.target = this.nearestEnemy(p.x, p.y, 340)
          if (p.target && !p.target.dead) {
            const curA = Math.atan2(p.vy, p.vx)
            const desA = Math.atan2(p.target.y - p.y, p.target.x - p.x)
            const nextA = angleLerp(curA, desA, Math.min(1, dt * 5.2))
            p.vx = Math.cos(nextA) * p.speed
            p.vy = Math.sin(nextA) * p.speed
            p.sprite.setRotation(nextA)
          }
        }
        p.x += p.vx * dt
        p.y += p.vy * dt
        if (
          !this.demoMode
          && p.kind !== 'torpedo'
          && !p.bounced
          && this.hasRelic('cliff_ricochet')
          && this.allCarveSplines?.length
        ) {
          const info = distToSplineSamples(this.allCarveSplines, p.x, p.y)
          if (info.signedClearance > 2 && info.sample) {
            const s = info.sample
            const dx = p.x - s.x, dy = p.y - s.y
            const d = Math.hypot(dx, dy)
            const nx = d > 1e-4 ? dx / d : (s.nx || 0)
            const ny = d > 1e-4 ? dy / d : (s.ny || 1)
            const dot = p.vx * nx + p.vy * ny
            // Only ricochet when moving outward into a cliff (avoids bouncing on launch from cliff edge)
            if (dot > 0) {
              p.vx -= 2 * dot * nx
              p.vy -= 2 * dot * ny
              const inner = Math.max(0, (s.halfW || 40) - 4)
              p.x = s.x + nx * inner
              p.y = s.y + ny * inner
              p.bounced = true
              p.dmg *= 1.2
              p.sprite.setRotation(Math.atan2(p.vy, p.vx))
              this.addRing(p.x, p.y, 18, 0xf2cf6c, 0.16, 2)
            }
          }
        }
        const mt = p.mergeTier || 0
        const trailCap = Math.round(180 * this.fxBudget())
        if ((p.kind === 'shell' || p.kind === 'torpedo' || p.kind === 'flak') && p.trailTimer <= 0 && this.effects.length < trailCap) {
          p.trailTimer = p.kind === 'torpedo' ? 0.04 : 0.048
          this.spawnPuff(
            p.x, p.y, 0.2 + mt * 0.05, 0.34 + mt * 0.09, 0.24,
            p.megaShell ? 0xffd284 : p.kind === 'torpedo' ? 0xd2eef5 : 0xeae2d2,
            p.kind === 'torpedo' ? 0.65 : 0.58
          )
        } else if ((p.kind === 'frost' || p.kind === 'cryo') && p.trailTimer <= 0 && this.effects.length < trailCap) {
          p.trailTimer = 0.05
          this.spawnPuff(p.x, p.y, 0.16 + mt * 0.04, 0.24 + mt * 0.06, 0.2, 0xc9eef8, 0.58)
        } else if ((p.kind === 'venom' || p.kind === 'acid') && p.trailTimer <= 0 && this.effects.length < trailCap) {
          p.trailTimer = 0.055
          this.spawnPuff(p.x, p.y, 0.14 + mt * 0.03, 0.22 + mt * 0.05, 0.18, 0x9ce264, 0.52)
        } else if ((p.kind === 'stream' || p.kind === 'sniper' || p.kind === 'gatling' || p.kind === 'harpoon' || p.kind === 'scatter') && this.arcLines.length < 130) {
          const hasPierce = (p.initialPierce || 0) > 0 && p.kind === 'stream'
          const tCol = p.elemHex ? p.elemHex
            : hasPierce ? 0xe8c456
            : p.railLance ? 0xfff09c
            : p.kind === 'sniper' ? 0xfff6d8
            : p.kind === 'gatling' ? 0xf5d482
            : p.kind === 'harpoon' ? 0x8ad8d0
            : p.kind === 'scatter' ? 0xf0b868
            : (mt >= 2 ? 0xffe49c : 0xf2e4be)
          this.addLine(
            p.prevX, p.prevY, p.x, p.y,
            tCol,
            (p.railLance ? 6 : p.kind === 'sniper' ? 4.5 : hasPierce ? 4.2 : 3) + mt * 0.85,
            p.railLance || p.kind === 'sniper' ? 0.15 : hasPierce ? 0.16 : 0.095
          )
        }

        if (p.kind === 'flak') {
          const hitNow = this.enemiesNear(p.x, p.y, 28).length > 0 || Math.hypot(p.tx - p.x, p.ty - p.y) < 22 || p.life <= 0
          if (hitNow) {
            const rad = p.aoe || 58
            this.spawnPuff(p.x, p.y, 0.32, 0.92, 0.24, 0xf2ead6, 0.88)
            this.addRing(p.x, p.y, rad, 0xe8b068, 0.22, 2.8)
            this.burst(p.x, p.y, 0xd8a862, 7, 130)
            for (const t of this.enemiesNear(p.x, p.y, rad)) {
              const bonus = (t.def.behavior === 'runner' || t.def.behavior === 'ghost') ? 1.4 : 1
              this.damageEnemy(t, p.dmg * bonus, 'aoe', p.weaponId)
            }
            this.playAt('explosion', p.x, { pitch: 1.4, volume: 0.65 })
            p.dead = true
          }
          p.sprite.setPosition(p.x, p.y)
          if (p.dead) this.releaseProjSprite(p.sprite)
          continue
        }

        // Segment collision: fast projectiles cannot tunnel through the river.
        const segLen = Math.hypot(p.x - p.prevX, p.y - p.prevY)
        const midX = (p.x + p.prevX) / 2, midY = (p.y + p.prevY) / 2
        const hits = this.enemiesNear(midX, midY, segLen / 2 + 30).filter((e) => {
          const vx = p.x - p.prevX, vy = p.y - p.prevY
          const L2 = vx * vx + vy * vy || 1
          const tt = clamp(((e.x - p.prevX) * vx + (e.y - p.prevY) * vy) / L2, 0, 1)
          const cx = p.prevX + vx * tt, cy = p.prevY + vy * tt
          return Math.hypot(e.x - cx, e.y - cy) <= 27
        })
        for (const e of hits) {
          if (p.hitSet.has(e)) continue
          if (p.hitSet.size === 0) this.shotsHit = (this.shotsHit || 0) + 1
          p.hitSet.add(e)
          if (p.aoe > 0) {
            for (const t of this.enemiesNear(p.x, p.y, p.aoe)) {
              if (p.slow) this.applySlow(t, p.slow, p.slowDur || 1.5)
              if (p.dot) {
                const dk = (p.kind === 'acid' || p.kind === 'venom') ? 'acid' : 'fire'
                this.applyElementalDot(t, p.dot, p.dotDur || 3, dk)
              }
            }
            if (p.kind === 'acid') {
              this.acidPuddle(p.x, p.y, p)
              this.playAt('acid', p.x)
            } else if (p.kind === 'torpedo') {
              this.explodeAt(p.x, p.y, p.aoe, p.dmg, 0x8ccad8, true, null, p.cluster || 0)
              this.spawnPuff(p.x, p.y, 0.45, 1.35, 0.34, 0xf2f8fa, 0.92)
              this.playAt('explosion', p.x)
            } else if (p.kind === 'frost') {
              this.playFxSheet('fx_frost_hit', p.x, p.y, { size: p.aoe * 1.45, tint: 0xb6e6ee, depth: 11 })
              this.addRing(p.x, p.y, p.aoe * 0.9, 0x9cd8e8, 0.24, 2.5)
              for (const t of this.enemiesNear(p.x, p.y, p.aoe)) this.damageEnemy(t, p.dmg, 'aoe', p.weaponId)
            } else {
              this.explodeAt(p.x, p.y, p.aoe, p.dmg, p.megaShell ? 0xffd278 : 0xe08a4c, p.kind === 'shell' || p.megaShell, p.megaShell ? 320 : null, p.cluster || 0)
              if (p.megaShell) this.addRing(p.x, p.y, p.aoe * 1.35, 0xffe8a0, 0.42, 5.5)
              this.playAt('explosion', p.x)
            }
            p.dead = true
            break
          }
          if (p.slow) this.applySlow(e, p.slow, p.slowDur || 1.5)
          if (p.kind === 'cryo' && p.hitSet.size === 1) {
            e.stunUntil = Math.max(e.stunUntil, this.time + (p.stunDur || 0.85))
            this.playFxSheet('fx_frost_hit', e.x, e.y, { size: 58 + (p.mergeTier || 0) * 10, tint: 0xb6e6ee, depth: 11 })
            this.addRing(e.x, e.y, 34 + (p.mergeTier || 0) * 6, 0xa8e8fa, 0.24, 2.8)
          }
          if (p.kind === 'harpoon' || p.kind === 'scatter') {
            this.pushEnemyBack(e, p.knockback || (p.kind === 'harpoon' ? 70 : 110))
            if (p.kind === 'harpoon') {
              if (p.stunDur) e.stunUntil = Math.max(e.stunUntil, this.time + p.stunDur)
              // Taut iron chain drag visual from turret origin to harpooned foe
              this.addLine(p.ox ?? p.prevX, p.oy ?? p.prevY, e.x, e.y, 0xa8d6d0, 2.4 + (p.mergeTier || 0) * 0.5, 0.18)
              this.addRing(e.x, e.y, 20 + (p.mergeTier || 0) * 4, 0x78dcd0, 0.18, 2.2)
            }
          }
          if (p.kind === 'venom') {
            this.addRing(e.x, e.y, 20 + (p.mergeTier || 0) * 4, 0x8ce258, 0.20, 2.4)
            this.spawnPuff(e.x, e.y - 4, 0.16, 0.34, 0.24, 0x9ce864, 0.62)
          }
          if (p.dot) {
            const dk = (p.kind === 'acid' || p.kind === 'venom') ? 'acid' : 'fire'
            this.applyElementalDot(e, p.dot, p.dotDur || 3, dk)
          }
          if (this.time - this.lastImpactFx > 0.06 || p.kind === 'sniper' || p.kind === 'harpoon' || p.kind === 'cryo' || p.railLance) {
            this.lastImpactFx = this.time
            const mtBoost = 1 + (p.mergeTier || 0) * 0.22
            const impCol = p.kind === 'cryo' || p.kind === 'frost' ? 0xcfeef8
              : (p.kind === 'venom' || p.kind === 'acid') ? 0x9ce264
              : p.kind === 'harpoon' ? 0x8ce8dc
              : 0xffe2a0
            this.playFxSheet('fx_impact', e.x, e.y, { size: ((p.kind === 'sniper' || p.kind === 'harpoon' || p.railLance) ? 78 : 52) * mtBoost, angle: Math.atan2(p.vy, p.vx), depth: 10.5 })
            this.burst(e.x, e.y, impCol, 4 + (p.mergeTier || 0) * 2, 150)
          }
          this.damageEnemy(e, p.dmg, p.kind, p.weaponId)
          p.hitsCount = (p.hitsCount || 0) + 1
          if (p.weaponId === 'ballista') {
            this._lastBallistaHits = p.hitsCount
            this._maxBallistaHits = Math.max(this._maxBallistaHits || 0, p.hitsCount)
          }
          if (p.initialPierce > 0 && p.kind === 'stream') {
            // Visible bolt pierce trail + impact pop when Pierce upgrade is unlocked
            const trailCol = p.elemHex || 0xe8c456
            this.addLine(p.prevX, p.prevY, e.x, e.y, trailCol, 2.8, 0.14)
            this.addRing(e.x, e.y, 16, trailCol, 0.15, 2.0)
          }
          // Ballista is strictly single-target by default (pierce only via upgrade cards).
          // Other non-AoE projectiles keep a modest micro-cleave in tight packs.
          if (p.weaponId !== 'ballista') {
            let cleaved = 0
            for (const t of this.enemiesNear(e.x, e.y, 14)) {
              if (t !== e && !t.dead) {
                this.damageEnemy(t, p.dmg * 0.2, 'aoe', p.weaponId)
                if (++cleaved >= 4) break
              }
            }
          }
          if (p.pierce > 0) { p.pierce-- } else { p.dead = true; break }
        }
        if (p.life <= 0 || Math.hypot(p.x - (p.ox ?? p.x), p.y - (p.oy ?? p.y)) > (p.range || 1e9)) {
          if (p.aoe > 0 && p.kind === 'shell') this.explodeAt(p.x, p.y, p.aoe, p.dmg, 0xe08a4c, true, null, p.cluster || 0)
          if (p.aoe > 0 && p.kind === 'torpedo') {
            this.explodeAt(p.x, p.y, p.aoe, p.dmg, 0x8ccad8, true, null, p.cluster || 0)
            this.spawnPuff(p.x, p.y, 0.45, 1.35, 0.34, 0xf2f8fa, 0.92)
            this.playAt('explosion', p.x)
          }
          if (p.kind === 'acid') this.acidPuddle(p.x, p.y, p)
          p.dead = true
        }
      }
      p.sprite.setPosition(p.x, p.y)
      if (p.dead) this.releaseProjSprite(p.sprite)
    }
    let pw = 0
    for (let i = 0; i < this.projectiles.length; i++) {
      if (!this.projectiles[i].dead) this.projectiles[pw++] = this.projectiles[i]
    }
    this.projectiles.length = pw
  }

  acidPuddle(x, y, p) {
    const mt = p?.mergeTier || 0
    this.playFxSheet('fx_acid', x, y, { size: 155 + mt * 18, depth: 10.5 })
    this.addDecal(x, y, 76 + mt * 8, 0x7da442, 0.34, 4.5)
    this.addRing(x, y, 68 + mt * 10, 0xa8e252, 0.30, 3.2)
    for (let i = 0; i < 3 + mt; i++) {
      const bx = x + (Math.random() - 0.5) * 48
      const by = y + (Math.random() - 0.5) * 48
      this.addRing(bx, by, 10 + Math.random() * 8, 0xc8f278, 0.35, 1.8)
    }
    for (const e of this.enemiesNear(x, y, 78 + mt * 8)) {
      this.applyElementalDot(e, p.dot || p.dmg, p.dotDur || 3, 'acid')
      this.applySlow(e, 0.25, 2)
      this.damageEnemy(e, p.dmg * 0.5, 'dot')
    }
  }

  // ---------- map mechanics ----------
  setupMechanic() {
    this.pits = []
    this.mechanicTimer = this.map.mechanic?.interval || 12
    // burrow/whirlpool/briar: synthetic hotbar entry handled in startRun via pits placement mode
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
    if (m.type === 'floodgate' || m.type === 'bell' || m.type === 'portal' || m.type === 'undertow' || m.type === 'geyser' || m.type === 'blizzard') {
      this.mechanicTimer -= dt
      // TELEGRAPH: 2.5s warning — shrinking rings on every affected zone,
      // name toast + warning cue, so the special is readable before it hits.
      if (this.mechanicTimer > 0 && this.mechanicTimer <= 2.5) {
        if (!this._mechWarned) {
          this._mechWarned = true
          this.ui.toast(`${m.name || 'Map special'} incoming…`)
          this.sound.play('warning', { volume: 0.7 })
        }
        this._mechRingT = (this._mechRingT || 0) - dt
        if (this._mechRingT <= 0) {
          this._mechRingT = 0.45
          const frac = Math.max(0.15, this.mechanicTimer / 2.5)
          const col = { bell: 0xf0d488, undertow: 0x6cd0d8, floodgate: 0x7fa8b8, geyser: 0xf07838, blizzard: 0xa8dce8, portal: 0xf0d488 }[m.type] || 0xf0d488
          const zones = (m.zones && m.zones.length) ? m.zones
            : [[m.x ?? this.worldW / 2, m.y ?? this.worldH / 2, m.radius || 320]]
          for (const [zx, zy, zr] of zones) {
            this.addRing(zx, zy, zr * (0.35 + 0.65 * frac), col, 0.5, 5)
            this.addRing(zx, zy, zr, col, 0.5, 2.5)
          }
          if (m.type === 'blizzard') {
            this.addRing(this.worldW * 0.5, this.worldH * 0.5, Math.max(this.worldW, this.worldH) * 0.3 * frac + 120, col, 0.5, 5)
          }
        }
        return
      }
      if (this.mechanicTimer > 0) return
      this._mechWarned = false
      this.mechanicTimer = m.interval || 14
      if (m.type === 'floodgate' || m.type === 'undertow') {
        this.sound.play(m.type === 'undertow' ? 'hydro' : 'ability')
        for (const [zx, zy, zr] of m.zones || []) {
          this.playFxSheet('fx_frost_nova', zx, zy, { size: zr * 2, tint: m.type === 'undertow' ? 0x5cc4d0 : 0x7fa8b8, depth: 11 })
          this.addRing(zx, zy, zr, m.type === 'undertow' ? 0x6cd0d8 : 0x7fa8b8, 0.45, 4.5)
          this.addRing(zx, zy, zr * 0.62, m.type === 'undertow' ? 0xbfeef2 : 0xc4d8e2, 0.6, 3.5)
          this.addRing(zx, zy, zr * 0.3, 0xffffff, 0.75, 3)
          this.spawnPuff(zx, zy, 0.5, 1.6, 0.4, m.type === 'undertow' ? 0x9fe0e8 : 0xb8ccd8, 0.6)
          for (const e of this.enemiesNear(zx, zy, zr)) {
            this.damageEnemy(e, (m.damage || (m.type === 'undertow' ? 36 : 8)) * (this.plan?.hpMul || 0.03) * 0.18, 'aoe')
            this.pushEnemyBack(e, (m.push || 155) * 2.2)
          }
        }
        this.ui.toast(m.type === 'undertow' ? 'Tidal undertow flushes the trenches!' : 'The floodgate flushes the lane!')
      } else if (m.type === 'geyser') {
        this.sound.play('magma', { volume: 1.05 })
        this.shake(175, 0.0042)
        for (const [zx, zy, zr] of m.zones || []) {
          this.playFxSheet('fx_explosion', zx, zy, { size: zr * 1.9, tint: 0xf08c48, depth: 11 })
          this.spawnPuff(zx, zy, 0.45, 1.4, 0.36, 0xf2b070, 0.78)
          this.spawnPuff(zx, zy - zr * 0.4, 0.7, 1.9, 0.3, 0xffd9a0, 0.7)
          this.addRing(zx, zy, zr, 0xf07838, 0.48, 5)
          this.addRing(zx, zy, zr * 0.55, 0xffc078, 0.65, 4)
          this.addHazardPool(zx, zy, zr * 0.55, m.dot || 14, m.dotDur || 3, 3.6)
          for (const e of this.enemiesNear(zx, zy, zr)) {
            e.dotDps = Math.max(e.dotDps, (m.dot || 14) * (this.plan?.hpMul || 0.03) * 0.18)
            e.dotUntil = Math.max(e.dotUntil, this.time + (m.dotDur || 3))
            e.dotKind = 'fire'
            this.damageEnemy(e, (m.damage || 45) * (this.plan?.hpMul || 0.03) * 0.18, 'aoe')
          }
        }
        this.ui.toast('Magma geysers erupt across the caldera!')
      } else if (m.type === 'blizzard') {
        this.sound.play('freeze', { volume: 1.0 })
        this.blizzardUntil = this.time + (m.dur || 5)
        for (const e of this.enemies) {
          if (e.dead) continue
          this.applySlow(e, m.slow || 0.45, m.dur || 5)
          this.damageEnemy(e, (m.damage || 18) * (this.plan?.hpMul || 0.03) * 0.18, 'aoe')
        }
        this.addRing(this.worldW * 0.5, this.worldH * 0.5, Math.max(this.worldW, this.worldH) * 0.6, 0xa8dce8, 0.75, 6)
        this.spawnPuff(this.worldW * 0.3, this.worldH * 0.4, 0.8, 2.2, 0.55, 0xe0f4fa, 0.45)
        this.spawnPuff(this.worldW * 0.7, this.worldH * 0.6, 0.8, 2.2, 0.55, 0xe0f4fa, 0.45)
        this.ui.toast('A blizzard sweeps the glacier!')
      } else if (m.type === 'bell') {
        this.sound.play('holyBell', { volume: 1.15 })
        const bx = m.x ?? this.worldW / 2, by = m.y ?? this.worldH / 2, r = m.radius || 520
        this.playFxSheet('fx_holy', bx, by, { size: 300, tint: 0xf0d488, depth: 11 })
        this.addRing(bx, by, r, 0xf0d488, 0.55, 6)
        this.addRing(bx, by, r * 0.66, 0xffe9b0, 0.8, 4.5)
        this.addRing(bx, by, r * 0.34, 0xffffff, 1.0, 3.5)
        this.floatText(bx, by - 60, m.name ? m.name.toUpperCase() : 'THE BELL TOLLS', '#ffe9b0')
        for (const e of this.enemiesNear(bx, by, r)) {
          e.stunUntil = Math.max(e.stunUntil, this.time + (m.stunDur || 1.6))
          e.turnUntil = this.time + (m.stunDur || 1.6) + 1.2
        }
        this.ui.toast('The haunted bell tolls — goblins turn back!')
      } else if (m.type === 'portal') {
        const golden = ENEMIES.find(e => e.id === 'golden_skeleton') || ENEMIES[0]
        for (let gi = 0; gi < Math.max(1, (m.zones || []).length); gi++) {
          const g = this.spawnEnemy(golden, 1, this.plan.speedMul)
          g.golden = true
          g.sprite.setTint(0xf5d674)
          g._tintKey = 'gold'
          this.playFxSheet('fx_spawn', g.x, g.y, { size: 90, tint: 0xf0d488, depth: 11 })
        }
        this.ui.toast('Golden goblins flee the grave portals — catch them!')
      }
    }
  }

  digPit(x, y) {
    const trapDef = this.trapConfigForMechanic()
    if (!trapDef) return false
    const cost = trapDef.cost || 35
    if (this.coins < cost) { this.sound.play('invalid'); this.ui.toast('Not enough coins'); return false }
    // traps go ON the path
    let onPath = false
    for (const route of this.map.routes) {
      for (let i = 0; i < route.length - 1; i++) {
        if (segDist(x, y, route[i], route[i + 1]).d < 70) onPath = true
      }
    }
    if (!onPath) { this.sound.play('invalid'); this.ui.toast(`Place ${trapDef.name} ON the path`); return false }
    if ((this.pits || []).some(p => dist2(x, y, p.x, p.y) < 110 ** 2)) {
      this.sound.play('invalid'); this.ui.toast('Too close to another trap'); return false
    }
    this.coins -= cost
    const radius = trapDef.radius || 52
    const capacity = (trapDef.capacity || 22) + (this.fx.trapCapBonus || 0)
    const tex0 = `${trapDef.texPrefix}_0`
    const hasSprite = this.scene.textures.exists(tex0)
    let sprite, barGfx = null, baseScaleX = 1, baseScaleY = 1
    if (hasSprite) {
      sprite = this.scene.add.image(x, y, tex0).setDepth(2.8)
      const dispW = radius * 2.35
      const dispH = dispW * (84 / 112)
      sprite.setDisplaySize(dispW, dispH)
      baseScaleX = sprite.scaleX
      baseScaleY = sprite.scaleY
      barGfx = this.scene.add.graphics().setDepth(3.0)
    } else {
      sprite = this.scene.add.graphics().setDepth(2.8)
    }
    const pit = {
      x, y, radius, capacity, filled: 0, sprite, barGfx, cost,
      isImage: hasSprite, texPrefix: trapDef.texPrefix, trapKind: trapDef.kind,
      baseScaleX, baseScaleY,
    }
    this.pits.push(pit)
    this.updatePitVisual(pit)
    this.sound.play('place')
    this.ui.updateHotbar(Math.floor(this.coins), this.selectedWeapon, this.weaponCounts(), this.weaponCapsMap())
    this.pushHUD()
    return true
  }

  updatePitVisual(pit) {
    const fill = clamp(pit.filled / Math.max(1, pit.capacity), 0, 1)
    if (pit.isImage) {
      const stage = pit.filled <= 0 ? 0 : fill >= 1 ? 3 : fill >= 0.55 ? 2 : 1
      const texKey = `${pit.texPrefix}_${stage}`
      if (this.scene?.textures.exists(texKey)) pit.sprite.setTexture(texKey)
      const g = pit.barGfx
      if (g) {
        g.clear()
        const w = 54, h = 6
        const bx = pit.x - w / 2
        const by = pit.y - pit.radius * 0.84
        const rem = clamp(1 - fill, 0, 1)
        g.fillStyle(0x18120c, 0.92)
        g.fillRect(bx - 1.5, by - 1.5, w + 3, h + 3)
        g.fillStyle(0x3a2c20, 1)
        g.fillRect(bx, by, w, h)
        if (rem > 0) {
          g.fillStyle(fill >= 0.75 ? 0xd9583a : pit.trapKind === 'whirlpool' ? 0x6cd0d8 : pit.trapKind === 'briar' ? 0x8cc256 : 0xe8c15a, 1)
          g.fillRect(bx, by, w * rem, h)
        }
      }
      return
    }
    // Fallback Graphics ellipse if texture missing
    const g = pit.sprite
    g.clear()
    g.fillStyle(pit.trapKind === 'whirlpool' ? 0x163842 : pit.trapKind === 'briar' ? 0x26321c : 0x3a2c1e, 1)
    g.fillEllipse(pit.x, pit.y, pit.radius * 2, pit.radius * 1.25)
    g.fillStyle(pit.trapKind === 'whirlpool' ? 0x3a7a88 : pit.trapKind === 'briar' ? 0x4c6238 : 0x6b5136, 1)
    g.fillEllipse(pit.x, pit.y + fill * pit.radius * 0.4, pit.radius * 1.7, pit.radius * (0.55 + fill * 0.6))
    g.lineStyle(4, 0x2c2014, 1)
    g.strokeEllipse(pit.x, pit.y, pit.radius * 2, pit.radius * 1.25)
    g.fillStyle(0xe8dcc0, 1)
    const marks = Math.ceil((1 - fill) * 5)
    for (let i = 0; i < marks; i++) g.fillCircle(pit.x - 24 + i * 12, pit.y - pit.radius * 0.62, 3.5)
  }

  // ---------- fx helpers ----------
  spawnExitGlow() {
    for (const g of this.exitGlows || []) g.sprite.destroy()
    this.exitGlows = []
    this.exitGlow = null
    if (this.baseMap?.mesaMode) {
      this.initMapEnvironment()
      return
    }
    this.initMapEnvironment()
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
    const mTier = clamp(Math.floor(Number(t.mergeTier) || 0), 0, MAX_MERGE_TIER)
    const tierMul = 1 + mTier * 0.24
    const wKind = t.weapon?.kind || 'stream'
    const flashTints = {
      shell: 0xffc66e, mortar: 0xffb85c, magma: 0xff7e38, cone: 0xff943c,
      stream: 0xfff0c4, gatling: 0xf5d472, sniper: 0xfff8d8, scatter: 0xf2ba68,
      cryo: 0xb8f0ff, frost: 0xb8f0ff, hydro: 0x9ce2f2, torpedo: 0x9ce2f2,
      harpoon: 0xb8ece4, venom: 0xa4e868, acid: 0xa4e868,
    }
    const fTint = flashTints[wKind] || 0xffe4a8
    if (this.scene.textures.exists('muzzle_cone') && this.effects.length < Math.round(180 * this.fxBudget())) {
      const cone = this.acquireFxImage('muzzle_cone', mx, my, 10.8)
        .setOrigin(0.1, 0.5).setRotation(t.angle).setTint(fTint)
        .setDisplaySize((isBig ? 128 : 84) * tierMul, (isBig ? 72 : 46) * tierMul)
      this.effects.push({ sprite: cone, life: 0.09, maxLife: 0.09, fadeOnly: true, baseAlpha: 0.96, pooled: true })
    }
    if (this.scene.textures.exists('torch_pool') && this.effects.length < Math.round(160 * this.fxBudget())) {
      const size = (isBig ? 150 : 120) * tierMul
      const glow = this.scene.add.image(mx, my, 'torch_pool').setDepth(1.9).setTint(fTint).setDisplaySize(size, size).setAlpha(0.32)
      this.effects.push({ sprite: glow, life: 0.1, maxLife: 0.1, fadeOnly: true, baseAlpha: 0.32 })
    }
    // Snappy barrel squash-stretch on fire (stronger when merged)
    if (t.sprite?.active) {
      const base = this.turretBaseScale(t)
      this.scene.tweens.killTweensOf(t.sprite)
      t.sprite.setScale(base * (0.88 - mTier * 0.02), base * (1.14 + mTier * 0.03))
      this.scene.tweens.add({ targets: t.sprite, scaleX: base, scaleY: base, duration: 115, ease: 'Quad.Out' })
    }
  }

  spawnPuff(x, y, startScale, endScale, life = 0.28, tint = null, baseAlpha = 0.92) {
    if (!this.scene || !this.scene.textures.exists('puff_white')) return null
    const s = this.acquireFxImage('puff_white', x, y, 10.6).setScale(startScale).setAlpha(baseAlpha)
    if (tint) s.setTint(tint)
    this.effects.push({
      sprite: s, life, maxLife: life, startScale, endScale, baseAlpha, fadeOnly: true, pooled: true,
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
    if (this.decals.length >= 6) {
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

  floatText(x, y, msg, color = '#f7efdb', size = 18) {
    if (this.demoMode || !this.scene || this.popups.length >= 24) return
    const text = this.scene.add.text(x, y, msg, {
      fontFamily: '"Trebuchet MS", "Segoe UI", sans-serif',
      fontSize: `${size}px`,
      fontStyle: 'bold',
      color,
      stroke: '#241a10',
      strokeThickness: 4,
    }).setOrigin(0.5).setDepth(14)
    this.popups.push({ text, life: 0.95, maxLife: 0.95, vy: -38 })
  }

  fxBudget() {
    // Graceful scale-down when the river approaches 5,000 alive or effects pile up.
    if (this.save.settings.quality === 'low') return 0.4
    if (this.effects.length > 240 || this.enemies.length > 3800) return 0.25
    if (this.effects.length > 150 || this.enemies.length > 2400) return 0.55
    return 1
  }

  initMapEnvironment() {
    for (const g of this.envGlows || []) g.sprite?.destroy?.()
    this.envGlows = []
    this.envGlowLayer?.removeAll(true)
    this.envShimmerGfx?.clear()
    this.envAnimGfx?.clear()
    this.envAnchors = null
    this.envConfig = null
    this.envDrawTimer = 0
    this.envGateDustTimer = 0.25

    if (!this.scene || !this.baseMap?.mesaMode) {
      for (const p of this.envAmbientPool || []) {
        if (p.sprite?.scene) p.sprite.setVisible(false)
      }
      return
    }

    const env = envConfigFor(this.baseMap)
    const anchors = getMapEnvAnchors(this.baseMap.id, this.isPortrait)
    this.envConfig = env
    this.envAnchors = anchors

    const hasGlow = this.scene.textures.exists('amb_glow')
    if (hasGlow && this.envGlowLayer) {
      const addGlow = (x, y, size, colorHex, baseAlpha, phase, amp = 0.14) => {
        const s = this.scene.add.image(x, y, 'amb_glow')
          .setDisplaySize(size, size)
          .setTint(hexToInt(colorHex, 0xf2b856))
          .setAlpha(baseAlpha)
        this.envGlowLayer.add(s)
        this.envGlows.push({ sprite: s, baseSize: size, baseAlpha, phase, amp })
      }
      for (const t of anchors.torches || []) {
        addGlow(t.x, t.y + 4, (t.r || 52) * 2.1, t.color, 0.58, t.phase || 0, 0.16)
      }
      for (const b of anchors.keepBraziers || []) {
        addGlow(b.x, b.y + 4, (b.r || 58) * 2.2, b.color, 0.66, b.phase || 0, 0.18)
      }
      for (const g of anchors.gates || []) {
        addGlow(g.x + g.tx * 8, g.y + g.ty * 8, Math.max(120, (g.halfW || 60) * 2.1), g.glow, 0.44, g.phase || 0, 0.10)
      }
    }

    // Pre-allocate pooled ambient sprites once per scene (zero per-frame GC)
    const amb = env.ambient || {}
    const colA = hexToInt(amb.color, 0xf4e8c8)
    const colB = hexToInt(amb.colorAlt, colA)
    const kind = amb.kind || 'fireflies_mist'
    if (this.envAmbientLayer && this.scene.textures.exists('amb_dot')) {
      while (this.envAmbientPool.length < ENV_AMBIENT_POOL_CAP) {
        const sp = this.scene.add.image(0, 0, 'amb_dot').setVisible(false)
        this.envAmbientLayer.add(sp)
        this.envAmbientPool.push({
          sprite: sp, x: 0, y: 0, vx: 0, vy: 0, baseAlpha: 0.35,
          scale: 1, phase: 0, spin: 0, role: 'mote',
        })
      }
      for (let i = 0; i < this.envAmbientPool.length; i++) {
        const p = this.envAmbientPool[i]
        p.x = Math.random() * this.worldW
        p.y = Math.random() * this.worldH
        p.phase = Math.random() * Math.PI * 2
        p.spin = 0
        p.role = 'mote'
        const isAlt = (i % 3 === 0)
        if (kind === 'fireflies_mist' || kind === 'wisps_mist') {
          if (i % 4 === 0 && this.scene.textures.exists('amb_mist')) {
            p.role = 'mist'
            p.sprite.setTexture('amb_mist').setTint(colB).setRotation(0)
            p.scale = 1.1 + Math.random() * 1.0
            p.vx = (10 + Math.random() * 12) * (Math.random() < 0.5 ? 1 : -1)
            p.vy = (Math.random() - 0.5) * 4
            p.baseAlpha = 0.13
          } else {
            p.role = 'firefly'
            p.sprite.setTexture('amb_dot').setTint(isAlt ? colB : colA).setRotation(0)
            p.scale = 0.42 + Math.random() * 0.42
            p.vx = (Math.random() - 0.5) * 18
            p.vy = -8 - Math.random() * 14
            p.baseAlpha = 0.58
          }
        } else if (kind === 'embers') {
          p.role = 'ember'
          p.sprite.setTexture(i % 4 === 0 && this.scene.textures.exists('amb_petal') ? 'amb_petal' : 'amb_dot')
            .setTint(isAlt ? colB : colA)
          p.scale = 0.36 + Math.random() * 0.44
          p.vx = (Math.random() - 0.5) * 20
          p.vy = -26 - Math.random() * 32
          p.spin = (Math.random() - 0.5) * 2.4
          p.baseAlpha = 0.65
        } else if (kind === 'snow') {
          p.role = 'snow'
          p.sprite.setTexture('amb_dot').setTint(isAlt ? colB : colA).setRotation(0)
          p.scale = 0.36 + Math.random() * 0.46
          p.vx = 14 + Math.random() * 18
          p.vy = 28 + Math.random() * 26
          p.baseAlpha = 0.62
        } else if (kind === 'petals') {
          p.role = 'petal'
          p.sprite.setTexture(this.scene.textures.exists('amb_petal') ? 'amb_petal' : 'amb_dot')
            .setTint(isAlt ? colB : colA)
          p.scale = 0.52 + Math.random() * 0.42
          p.vx = 16 + Math.random() * 20
          p.vy = 12 + Math.random() * 16
          p.spin = (Math.random() - 0.5) * 3.2
          p.baseAlpha = 0.56
        } else if (kind === 'bubbles') {
          p.role = 'bubble'
          p.sprite.setTexture('amb_dot').setTint(isAlt ? colB : colA).setRotation(0)
          p.scale = 0.35 + Math.random() * 0.50
          p.vx = (Math.random() - 0.5) * 10
          p.vy = -18 - Math.random() * 22
          p.baseAlpha = 0.44
        } else {
          // sand dust motes
          p.role = 'sand'
          p.sprite.setTexture('amb_dot').setTint(isAlt ? colB : colA).setRotation(0)
          p.scale = 0.34 + Math.random() * 0.38
          p.vx = 46 + Math.random() * 44
          p.vy = 8 + Math.random() * 14
          p.baseAlpha = 0.42
        }
        p.sprite.setPosition(p.x, p.y).setScale(p.scale)
      }
    }

    this.drawEnvAnimatedDetails()
  }

  drawEnvAnimatedDetails() {
    const anchors = this.envAnchors
    const env = this.envConfig
    if (!anchors || !env) return
    const t = this.time

    // 1. Flickering flames (torches, lanterns, keep braziers) & waving banners
    if (this.envAnimGfx) {
      const g = this.envAnimGfx
      g.clear()

      const drawFlame = (x, y, flameHex, phase, sc = 1) => {
        const sway = Math.sin(t * 11.5 + phase) * 2.2 * sc
        const tall = (10.5 + Math.sin(t * 16.2 + phase * 1.7) * 2.4) * sc
        const w = 4.6 * sc
        const cOuter = hexToInt(flameHex, 0xf0a842)
        g.fillStyle(cOuter, 0.94)
        g.fillPoints([
          { x: x - w, y: y + 1 },
          { x: x + sway, y: y - tall },
          { x: x + w, y: y + 1 },
          { x, y: y + 3.2 * sc },
        ], true)
        g.fillStyle(0xfff4d4, 0.92)
        g.fillPoints([
          { x: x - w * 0.48, y: y + 0.5 },
          { x: x + sway * 0.65, y: y - tall * 0.58 },
          { x: x + w * 0.48, y: y + 0.5 },
        ], true)
      }

      for (const tr of anchors.torches || []) {
        if (tr.kind === 'lantern') {
          const pulse = 0.78 + Math.sin(t * 9.5 + tr.phase) * 0.22
          g.fillStyle(hexToInt(tr.flameColor, 0xf2bc58), pulse)
          g.fillCircle(tr.x, tr.y, 3.2)
          g.fillStyle(0xfff8e0, pulse)
          g.fillCircle(tr.x, tr.y, 1.5)
        } else {
          drawFlame(tr.x, tr.y, tr.flameColor, tr.phase, tr.kind === 'brazier' ? 0.92 : 0.85)
        }
      }
      for (const kb of anchors.keepBraziers || []) {
        drawFlame(kb.x, kb.y, kb.flameColor, kb.phase, 1.05)
      }

      const drawBanner = (b) => {
        const wave1 = Math.sin(t * 5.2 + b.phase) * 3.4
        const wave2 = Math.cos(t * 6.4 + b.phase) * 2.2
        const bh = b.h || 14
        const bw = bh * 1.45
        const colFill = hexToInt(b.color, 0xb64432)
        const colTrim = hexToInt(b.trim, 0xf2cc4b)
        g.fillStyle(colFill, 0.96)
        g.fillPoints([
          { x: b.x + 1, y: b.y },
          { x: b.x + bw * 0.55, y: b.y + 1.5 + wave2 * 0.5 },
          { x: b.x + bw, y: b.y + bh * 0.44 + wave1 },
          { x: b.x + bw * 0.52, y: b.y + bh * 0.78 + wave2 * 0.4 },
          { x: b.x + 1, y: b.y + bh * 0.85 },
        ], true)
        g.lineStyle(1.6, colTrim, 0.9)
        g.beginPath()
        g.moveTo(b.x + 2, b.y + bh * 0.42)
        g.lineTo(b.x + bw * 0.72, b.y + bh * 0.44 + wave1 * 0.72)
        g.strokePath()
      }

      for (const bn of anchors.banners || []) drawBanner(bn)
      for (const kb of anchors.keepBanners || []) drawBanner(kb)
    }

    // 2. Subtle channel-edge shimmer along cliff-to-channel rim
    if (this.envShimmerGfx) {
      const sg = this.envShimmerGfx
      sg.clear()
      const shimCol = hexToInt(env.ambient?.shimmer, 0x7ea8b4)
      for (const sh of anchors.shimmers || []) {
        const wave = 0.5 + 0.5 * Math.sin(t * 2.4 + sh.phase)
        const a = 0.06 + wave * 0.16
        const half = (sh.len || 18) * (0.42 + wave * 0.16)
        const dx = Math.cos(sh.ang) * half
        const dy = Math.sin(sh.ang) * half
        sg.lineStyle(2.2, shimCol, a)
        sg.beginPath()
        sg.moveTo(sh.x - dx, sh.y - dy)
        sg.lineTo(sh.x + dx, sh.y + dy)
        sg.strokePath()
      }
    }
  }

  updateEnvironment(dt) {
    if (!this.envAnchors || !this.envConfig || !this.baseMap?.mesaMode) return
    const budget = this.fxBudget()
    const aliveScale = this.enemies.length > 2200 ? 0.35 : this.enemies.length > 1200 ? 0.6 : this.enemies.length > 500 ? 0.8 : 1
    const ambScale = clamp(budget * aliveScale, 0.2, 1)
    const t = this.time

    // 1. Torch / brazier / gate glow flicker
    for (const g of this.envGlows) {
      if (!g.sprite?.active) continue
      const f = Math.sin(t * 6.8 + g.phase) * 0.65 + Math.sin(t * 13.4 + g.phase * 1.9) * 0.35
      const sz = g.baseSize * (1 + f * 0.055)
      g.sprite.setDisplaySize(sz, sz)
      g.sprite.setAlpha(clamp(g.baseAlpha + f * g.amp, 0.18, 0.92))
    }

    // 2. Pooled ambient particles (mist/embers/snow/petals/fireflies/bubbles/sand)
    const amb = this.envConfig.ambient || {}
    const activeCap = Math.max(4, Math.min(ENV_AMBIENT_POOL_CAP, Math.round((amb.count || 18) * ambScale)))
    const w = this.worldW, h = this.worldH
    for (let i = 0; i < this.envAmbientPool.length; i++) {
      const p = this.envAmbientPool[i]
      if (!p.sprite?.scene) continue
      if (i >= activeCap) {
        if (p.sprite.visible) p.sprite.setVisible(false)
        continue
      }
      if (!p.sprite.visible) p.sprite.setVisible(true)
      const sway = Math.sin(t * (p.role === 'firefly' ? 2.6 : 1.7) + p.phase)
      p.x += (p.vx + (p.role === 'mist' ? 0 : sway * 14)) * dt
      p.y += (p.vy + (p.role === 'mist' ? sway * 3 : 0)) * dt
      if (p.x < -64) p.x = w + 60
      else if (p.x > w + 64) p.x = -60
      if (p.y < -48) p.y = h + 44
      else if (p.y > h + 48) p.y = -44
      p.sprite.setPosition(p.x, p.y)
      if (p.spin) p.sprite.rotation += p.spin * dt
      if (p.role === 'firefly' || p.role === 'ember') {
        const pulse = 0.45 + 0.55 * Math.sin(t * (p.role === 'ember' ? 7.5 : 3.2) + p.phase)
        p.sprite.setAlpha(p.baseAlpha * pulse)
      } else {
        p.sprite.setAlpha(p.baseAlpha)
      }
    }

    // 3. Throttled redraw of flames, waving banners, and channel-edge shimmer
    this.envDrawTimer -= dt
    if (this.envDrawTimer <= 0) {
      this.envDrawTimer = ambScale < 0.5 ? 0.085 : 0.042
      this.drawEnvAnimatedDetails()
    }

    // 4. Subtle gate portal spawn dust when enemies are actively pouring in
    const gates = this.envAnchors.gates || []
    if (gates.length && ((this.state === 'battle' && this.spawnLeft > 0) || this.demoMode)) {
      this.envGateDustTimer -= dt
      if (this.envGateDustTimer <= 0) {
        this.envGateDustTimer = 0.42 / Math.max(0.35, ambScale)
        if (this.effects.length < 180 && this.scene.textures.exists('puff_white')) {
          const g = gates[Math.floor(Math.random() * gates.length)]
          const off = (Math.random() - 0.5) * (g.halfW || 60) * 1.15
          const sx = g.x + g.nx * off + g.tx * 8
          const sy = g.y + g.ny * off + g.ty * 8
          const s = this.acquireFxImage('puff_white', sx, sy, 3.1)
            .setScale(0.18).setAlpha(0.38).setTint(hexToInt(g.dust, 0xc8c0a8))
          this.effects.push({
            sprite: s, life: 0.55, maxLife: 0.55,
            startScale: 0.18, endScale: 0.48, baseAlpha: 0.36,
            vx: g.tx * (42 + Math.random() * 28),
            vy: g.ty * (42 + Math.random() * 28) - 210, // counteracts gravity slightly
            fadeOnly: true, pooled: true,
          })
        }
      }
    }
  }

  burst(x, y, tint, count, speed) {
    count = Math.max(1, Math.round(count * this.fxBudget()))
    for (let i = 0; i < count; i++) {
      const s = this.acquireFxImage('puff_white', x, y, 10.4)
        .setScale(0.10 + Math.random() * 0.16).setTint(tint ?? 0xffffff)
      const a = Math.random() * Math.PI * 2
      const v = speed * (0.35 + Math.random() * 0.95)
      this.effects.push({
        sprite: s, life: 0.5, maxLife: 0.5,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v - 70, spin: (Math.random() - 0.5) * 10,
        shrink: true, baseAlpha: 0.95, pooled: true,
      })
    }
  }

  // Goblin pop: colored burst + flying patch, throttled at mass-kill scale.
  goblinPop(e) {
    const col = e._patchTint && e._patchTint !== 0xffffff ? e._patchTint : 0xf5f1e2
    const now = this.time
    if (now - (this._lastPopFx || 0) < 0.016 && this.enemies.length > 900) return
    this._lastPopFx = now
    this.burst(e.x, e.y, col, e.def.behavior === 'brute' || e.def.behavior === 'boss' ? 16 : 6, 150)
    if (Math.random() < 0.22) { // flying patch
      const s = this.acquireFxImage('enemy_patch', e.x, e.y, 10.6).setScale(0.8).setTint(col)
      const a = Math.random() * Math.PI * 2
      this.effects.push({
        sprite: s, life: 0.55, maxLife: 0.55,
        vx: Math.cos(a) * 190, vy: -230 - Math.random() * 120,
        spin: (Math.random() - 0.5) * 18, baseAlpha: 1, pooled: true,
      })
    }
    // squash ring
    this.addRing(e.x, e.y, 17, col, 0.18, 2.5)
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

  zapFx(x1, y1, x2, y2, arcColor = 0x7cb8e8, mTier = 0) {
    // Jagged multi-segment lightning arc connecting turret/chain points
    const pts = [{ x: x1, y: y1 }]
    const segs = 5 + Math.min(2, mTier)
    const dx = x2 - x1, dy = y2 - y1
    const len = Math.hypot(dx, dy) || 1
    const nx = -dy / len, ny = dx / len
    for (let i = 1; i < segs; i++) {
      const t = i / segs
      const off = (Math.random() - 0.5) * Math.min(26 + mTier * 4, len * 0.22)
      pts.push({ x: x1 + dx * t + nx * off, y: y1 + dy * t + ny * off })
    }
    pts.push({ x: x2, y: y2 })
    this.arcLines.push({ type: 'poly', pts, color: arcColor, width: 8 + mTier * 1.5, life: 0.15, maxLife: 0.15 })
    this.arcLines.push({ type: 'poly', pts, color: 0xffffff, width: 3.5 + mTier * 0.6, life: 0.17, maxLife: 0.17 })
    // forked branch arcs off the midpoint (more branches at higher merge tiers)
    const mid = pts[Math.floor(pts.length / 2)]
    const forks = 2 + Math.min(2, mTier)
    for (let b = 0; b < forks; b++) {
      const ba = Math.atan2(dy, dx) + (b % 2 ? 0.85 : -0.85) + (Math.random() - 0.5) * 0.55
      const bl = Math.min(90 + mTier * 16, len * 0.38)
      this.arcLines.push({
        type: 'poly',
        pts: [mid, { x: mid.x + Math.cos(ba) * bl * 0.5 + (Math.random() - 0.5) * 16, y: mid.y + Math.sin(ba) * bl * 0.5 + (Math.random() - 0.5) * 16 },
          { x: mid.x + Math.cos(ba) * bl, y: mid.y + Math.sin(ba) * bl }],
        color: arcColor === 0x7cb8e8 ? 0xbfe2ff : 0xffcfa0, width: 2.5 + mTier * 0.4, life: 0.13, maxLife: 0.13,
      })
    }
    this.burst(x2, y2, arcColor === 0x7cb8e8 ? 0xd4ecff : 0xffb87c, 5 + mTier * 2, 140)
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
      if (f.shrink) {
        const cur = f.sprite.scaleX
        f.sprite.setScale(Math.max(0.02, cur * (1 - dt * 2.6)))
      }
      const ba = f.baseAlpha ?? 1
      f.sprite.setAlpha(ba * (f.fadeOnly ? Math.min(1, k * 2.2) : Math.min(1, k * 1.6)))
      if (f.life <= 0) {
        if (f.pooled) this.releaseFxImage(f.sprite)
        else f.sprite.destroy()
      }
    }
    this.effects = this.effects.filter(f => f.life > 0)

    for (const d of this.decals) {
      d.life -= dt
      d.sprite.setAlpha(clamp(d.life / 2.0, 0, 1))
      if (d.life <= 0) d.sprite.destroy()
    }
    this.decals = this.decals.filter(d => d.life > 0)

    for (const pool of this.hazardPools) {
      pool.life -= dt
      pool.tickTimer -= dt
      if (pool.tickTimer <= 0 && !this.demoMode && this.state === 'battle') {
        pool.tickTimer = 0.25
        for (const e of this.enemiesNear(pool.x, pool.y, pool.radius)) {
          this.applyElementalDot(e, pool.dot || 12, pool.dotDur || 3, 'fire')
          this.damageEnemy(e, (pool.dot || 12) * 0.25, 'dot')
        }
      }
      const pulse = 0.88 + Math.sin(this.time * 9 + pool.x) * 0.1
      pool.sprite.setAlpha(clamp((pool.life / 1.4) * pulse, 0, 0.92))
      if (pool.life <= 0) pool.sprite.destroy()
    }
    this.hazardPools = this.hazardPools.filter(p => p.life > 0)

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
      if (c.life <= 0) this.releaseCorpseSprite(c.sprite)
    }
    this.corpses = this.corpses.filter(c => c.life > 0)
  }

  drawHpBars() {
    if (!this.hpGfx) return
    const g = this.hpGfx
    g.clear()
    let eliteTells = 0
    for (const e of this.enemies) {
      if (e.dead) continue
      const b = e.def.behavior
      const isBossKind = e.isBoss || e.isMiniBoss
      // Tiny visual tells for the 5 named elite variants (capped to protect 5k FPS)
      if (e.elite && !isBossKind && eliteTells < 160) {
        eliteTells++
        const rc = getEliteRingHex(e.elite)
        const eid = e.elite.id
        if (eid === 'swift') {
          g.lineStyle(2, rc, 0.9)
          g.strokeCircle(e.x, e.y, 11)
          g.fillStyle(rc, 0.95)
          g.fillTriangle(e.x - 4, e.y - 12, e.x + 4, e.y - 12, e.x, e.y - 18)
        } else if (eid === 'armored') {
          g.lineStyle(2.4, rc, 0.92)
          g.strokeCircle(e.x, e.y, 12.5)
        } else if (eid === 'regen') {
          const rPulse = 11.5 + Math.sin(this.time * 6 + (e.jostlePhase || 0)) * 1.8
          g.lineStyle(2.2, rc, 0.92)
          g.strokeCircle(e.x, e.y, rPulse)
        } else if (eid === 'splitting') {
          g.lineStyle(2, rc, 0.9)
          g.strokeCircle(e.x, e.y, 12)
          g.fillStyle(rc, 0.95)
          g.fillCircle(e.x - 9, e.y - 8, 2.4)
          g.fillCircle(e.x + 9, e.y - 8, 2.4)
        } else if (eid === 'shielded') {
          const activeShield = this.time < (e.shieldUntil || 0)
          g.lineStyle(activeShield ? 3 : 1.8, rc, activeShield ? 0.98 : 0.7)
          g.strokeCircle(e.x, e.y, activeShield ? 15 : 12)
        }
      }
      if (!isBossKind && !e.elite && e.hp >= e.maxHp) continue
      if (b !== 'boss' && !e.golden) continue
      if (isBossKind) {
        // Aura ring + crown marker so the boss reads inside the river.
        const pulse = 1 + Math.sin(this.time * 4) * 0.08
        g.lineStyle(3, e.isBoss ? 0xf2b81e : 0xe8e0c8, 0.9)
        g.strokeCircle(e.x, e.y, (e.isBoss ? 34 : 26) * pulse)
        g.fillStyle(0xf2b81e, 1)
        const cy = e.y - (e.isBoss ? 44 : 36)
        g.fillTriangle(e.x - 9, cy + 8, e.x + 9, cy + 8, e.x, cy - 6)
      }
      const w = e.isBoss ? 64 : e.isMiniBoss ? 50 : b === 'boss' ? 54 : (e.elite ? 34 : 30)
      const h = b === 'boss' ? 6 : 4
      const bx = e.x - w / 2
      const by = e.y - 24 * (e.def.scale || 1) * (e.elite ? e.elite.scaleMul : 1)
      const f = clamp(e.hp / e.maxHp, 0, 1)
      g.fillStyle(0x241a10, 0.9)
      g.fillRect(bx - 1, by - 1, w + 2, h + 2)
      const barCol = b === 'boss'
        ? 0xd94e38
        : e.golden
          ? 0xf5d674
          : e.elite
            ? getEliteRingHex(e.elite)
            : 0x7fae56
      g.fillStyle(barCol, 1)
      g.fillRect(bx, by, w * f, h)
    }
  }

  drawTurretMeta() {
    if (!this.turretMetaGfx) return
    const g = this.turretMetaGfx
    g.clear()
    const mesa = !!this.baseMap?.mesaMode
    const tierCols = [0xd9a441, 0xe8c15a, 0xff9a3c, 0x7ed8f2, 0xd48cf2, 0xffe578]
    for (const t of this.turrets) {
      const lv = this.weaponLevel(t.weapon.id)
      t.level = lv
      const mTier = clamp(Math.floor(Number(t.mergeTier) || 0), 0, MAX_MERGE_TIER)
      const mt = mergeTierInfo(mTier)
      const tier = Math.floor(lv / 5) // 0..5 mastery milestones (Lv5/10/15/20/25)
      const rBase = (mesa ? 21 : 29) * mt.scaleMul

      // Continuous per-weapon idle VFX (visible in BOTH build & battle, amplified by mergeTier)
      this.drawTurretIdleFx(g, t, rBase, mTier)

      // Element & Dual-Element Combo aura around turret
      const elSum = this.turretElementSummary(t.weapon.id)
      if (elSum.dominant) {
        const elCol = elSum.dominant.hex || 0xc45d3b
        g.lineStyle(2.2, elCol, 0.78)
        g.strokeCircle(t.x, t.y, rBase + 3.5)
        // Orbiting element pips (1 per active element, max 3)
        const nPips = Math.min(3, elSum.elements.length)
        for (let pi = 0; pi < nPips; pi++) {
          const ang = this.time * 1.9 + pi * ((Math.PI * 2) / nPips) + (t.x * 0.01)
          const px = t.x + Math.cos(ang) * (rBase + 6.5)
          const py = t.y + Math.sin(ang) * (rBase + 6.5)
          g.fillStyle(0x140f0a, 0.9)
          g.fillCircle(px, py, 3.8)
          g.fillStyle(elSum.elements[pi].el.hex || elCol, 0.95)
          g.fillCircle(px, py, 2.6)
        }
        // Combo aura ring when 2+ combining elements are active on this turret
        if (elSum.combos.length > 0) {
          const cCol = elSum.combos[0].hex || elCol
          const pulse = 1 + Math.sin(this.time * 5.2 + t.x * 0.02) * 0.06
          g.lineStyle(2.0, cCol, 0.72)
          g.strokeCircle(t.x, t.y, (rBase + 9.5) * pulse)
        }
      }

      if (tier >= 1 || mTier >= 1) {
        const ringCol = mTier >= 1 ? (mt.ringColor || 0xf2c84b) : tierCols[Math.min(tierCols.length - 1, tier)]
        g.fillStyle(ringCol, mTier >= 3 ? 0.18 : (tier >= 4 || mTier >= 2) ? 0.13 : 0.08)
        g.fillCircle(t.x, t.y, rBase + (tier >= 3 || mTier >= 2 ? 4 : 2))
        g.lineStyle(2.4, 0x1b140d, 0.88)
        g.strokeCircle(t.x, t.y, rBase + 2)
        g.lineStyle(2.3, ringCol, 0.96)
        g.strokeCircle(t.x, t.y, rBase)
        if (tier >= 3 || mTier >= 2) {
          g.lineStyle(1.6, ringCol, 0.65)
          g.strokeCircle(t.x, t.y, rBase + 5)
        }
      }

      // Charge glow before heavy shots
      if ((t.chargeFrac || 0) > 0.05 && this.state === 'battle') {
        const cf = t.chargeFrac
        const ang = t.angle || 0
        const mode = t.weapon.aimMode || 'fixed'
        const cx = (mode === 'aura' || mode === 'spin') ? t.x : t.x + Math.cos(ang) * (24 + mTier * 4)
        const cy = (mode === 'aura' || mode === 'spin') ? t.y : t.y + Math.sin(ang) * (24 + mTier * 4)
        const cCol = t.weapon.kind === 'cryo' ? 0x9eeeff : t.weapon.kind === 'magma' ? 0xff8c3c : 0xffe48c
        g.fillStyle(cCol, 0.35 + cf * 0.45)
        g.fillCircle(cx, cy, (4 + cf * 7) * (1 + mTier * 0.2))
        g.lineStyle(2, 0xffffff, 0.4 + cf * 0.5)
        g.strokeCircle(cx, cy, (14 - cf * 8) * (1 + mTier * 0.2))
      }

      // Mid-level Unique Attack (Lv13+) small cooldown indicator arc + pre-fire telegraph
      if (lv >= UNIQUE_ATTACK_LEVEL) {
        const u = weaponUniqueAttack(t.weapon)
        const uCol = hexToInt(u.color, 0xf2c84b)
        const arcR = rBase + 7.5
        if (this.state === 'battle') {
          const cd = Math.max(0, t.uniqueCd ?? 0)
          const prog = clamp(1 - cd / Math.max(1, u.cooldown), 0, 1)
          g.lineStyle(3, 0x120e0a, 0.85)
          g.beginPath(); g.arc(t.x, t.y, arcR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog, false); g.strokePath()
          g.lineStyle(2.2, prog >= 0.98 ? 0xfff8d0 : uCol, 0.95)
          g.beginPath(); g.arc(t.x, t.y, arcR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog, false); g.strokePath()
          if ((t.uniqueTelegraph || 0) > 0) {
            const tf = t.uniqueTelegraph
            g.lineStyle(3.5, uCol, 0.55 + tf * 0.45)
            g.strokeCircle(t.x, t.y, arcR + 4 + Math.sin(this.time * 24) * 2.5)
          }
        } else {
          // Build phase subtle unlocked pip on top-left
          g.fillStyle(0x120e0a, 1); g.fillCircle(t.x - rBase * 0.72, t.y - rBase * 0.72, 5.2)
          g.fillStyle(uCol, 1); g.fillCircle(t.x - rBase * 0.72, t.y - rBase * 0.72, 3.2)
        }
      }

      // Crisp non-rotating Merge Tier Roman numeral badge (I / II / III) at top-right!
      if (mTier >= 1) {
        const bx = t.x + rBase * 0.76
        const by = t.y - rBase * 0.76
        const bw = mTier === 3 ? 22 : mTier === 2 ? 18 : 14
        const bh = 13
        const bgCol = mTier === 3 ? 0xf2c84b : mTier === 2 ? 0x6ab8d8 : 0xc99742
        g.fillStyle(0x120e0a, 1)
        g.fillRoundedRect(bx - bw / 2 - 1.5, by - bh / 2 - 1.5, bw + 3, bh + 3, 4)
        g.fillStyle(bgCol, 1)
        g.fillRoundedRect(bx - bw / 2, by - bh / 2, bw, bh, 3)
        // Vector Roman strokes (I / II / III) in crisp dark ink
        g.lineStyle(2, 0x120e0a, 1)
        const spacing = 4.2
        const sx0 = bx - ((mTier - 1) * spacing) / 2
        for (let i = 0; i < mTier; i++) {
          const ix = sx0 + i * spacing
          g.beginPath(); g.moveTo(ix, by - 3.6); g.lineTo(ix, by + 3.6); g.strokePath()
        }
        // Top & bottom serifs
        g.lineStyle(1.4, 0x120e0a, 1)
        g.beginPath()
        g.moveTo(sx0 - 2.4, by - 3.6); g.lineTo(sx0 + (mTier - 1) * spacing + 2.4, by - 3.6)
        g.moveTo(sx0 - 2.4, by + 3.6); g.lineTo(sx0 + (mTier - 1) * spacing + 2.4, by + 3.6)
        g.strokePath()
      }

      if (lv <= 1 && mTier <= 0) continue
      // Compact 1..5 pips below turret
      const pips = Math.max(1, tier)
      const gap = mesa ? 6.5 : 8
      const startX = t.x - ((pips - 1) * gap) / 2
      const py = t.y + rBase - 1
      const col = tierCols[Math.min(tierCols.length - 1, tier)]
      for (let i = 0; i < pips; i++) {
        g.fillStyle(0x241a10, 1)
        g.fillCircle(startX + i * gap, py, 3.6)
        g.fillStyle(col, 1)
        g.fillCircle(startX + i * gap, py, 2.2)
      }
    }
  }

  /**
   * Lightweight continuous idle VFX per weapon type (all 23 + 3 shop weapons).
   * Visible in BOTH build and battle phases; scales with mergeTier and fxBudget.
   */
  drawTurretIdleFx(g, t, rBase, mTier = 0) {
    const w = t.weapon
    if (!w) return
    const tm = (t.idleTime || this.time || 0) + (t.phase || 0)
    const ang = (w.aimMode === 'aura' || w.aimMode === 'spin') ? 0 : (t.angle ?? t.baseAngle ?? 0)
    const ca = Math.cos(ang), sa = Math.sin(ang)
    const amp = 1 + mTier * 0.22
    const x = t.x, y = t.y

    switch (w.kind) {
      case 'stream': {
        const pulse = 0.5 + 0.5 * Math.sin(tm * 3.4)
        const bx = x + ca * (14 * amp), by = y + sa * (14 * amp)
        const col = w.id === 'crystal_ballista' ? 0x9cecff : 0xf2e4bc
        g.fillStyle(col, 0.35 + pulse * 0.4)
        g.fillCircle(bx, by, (2.2 + pulse * 1.4) * amp)
        if (w.id === 'crystal_ballista') {
          const oa = tm * 2.1
          g.fillStyle(0xc8f6ff, 0.72)
          g.fillCircle(x + Math.cos(oa) * (rBase * 0.72), y + Math.sin(oa) * (rBase * 0.72), 2.5 * amp)
        }
        break
      }
      case 'shell': {
        const fx = x - ca * (14 * amp) + Math.sin(tm * 9) * 1.6
        const fy = y - sa * (14 * amp) - 4 + Math.cos(tm * 7) * 1.4
        g.fillStyle(0xf08c34, 0.78); g.fillCircle(fx, fy, 3.0 * amp)
        g.fillStyle(0xfff0b0, 0.9); g.fillCircle(fx, fy, 1.5 * amp)
        if (w.id === 'golden_cannon') {
          const p = 0.5 + 0.5 * Math.sin(tm * 3.2)
          g.lineStyle(1.4, 0xf2d05c, 0.28 + p * 0.3)
          g.strokeCircle(x, y, rBase * 0.85)
        }
        break
      }
      case 'frost': {
        const p = 0.5 + 0.5 * Math.sin(tm * 2.8)
        g.lineStyle(1.6, 0x9cdcf0, 0.25 + p * 0.3)
        g.strokeCircle(x, y, rBase * (0.72 + p * 0.14))
        const cnt = 2 + mTier
        for (let i = 0; i < cnt; i++) {
          const a = tm * 1.6 + (i / cnt) * Math.PI * 2
          g.fillStyle(0xd8f6ff, 0.82)
          g.fillCircle(x + Math.cos(a) * (rBase * 0.78), y + Math.sin(a) * (rBase * 0.78), 2.4 * amp)
        }
        break
      }
      case 'gatling': {
        const p = 0.5 + 0.5 * Math.sin(tm * 8.5)
        const mx = x + ca * (17 * amp), my = y + sa * (17 * amp)
        g.fillStyle(0xf5d478, 0.42 + p * 0.45)
        g.fillCircle(mx - sa * 3.5, my + ca * 3.5, 2.0 * amp)
        g.fillCircle(mx + sa * 3.5, my - ca * 3.5, 2.0 * amp)
        break
      }
      case 'harpoon': {
        const p = 0.5 + 0.5 * Math.sin(tm * 3.0)
        g.lineStyle(1.5, 0x8ad8d0, 0.36 + p * 0.32)
        g.strokeCircle(x - ca * 8, y - sa * 8, 5.5 * amp)
        g.fillStyle(0xc8f4ee, 0.65); g.fillCircle(x + ca * (18 * amp), y + sa * (18 * amp), 2.2 * amp)
        break
      }
      case 'hydro': {
        const p = 0.5 + 0.5 * Math.sin(tm * 4.4)
        g.lineStyle(1.8, 0x6cc8e8, 0.32 + p * 0.35)
        g.beginPath(); g.arc(x, y, rBase * 0.74, ang - 0.55, ang + 0.55, false); g.strokePath()
        g.fillStyle(0xb8eeff, 0.68)
        g.fillCircle(x + ca * (17 * amp), y + sa * (17 * amp), (2.2 + p) * amp)
        break
      }
      case 'torpedo': {
        const sa1 = (tm * 2.2) % (Math.PI * 2)
        g.lineStyle(1.6, 0x72c8e8, 0.48)
        g.beginPath(); g.arc(x, y, rBase * 0.82, sa1, sa1 + 1.0, false); g.strokePath()
        g.fillStyle(0xc4eef8, 0.65)
        g.fillCircle(x + Math.cos(sa1 + 1.0) * (rBase * 0.82), y + Math.sin(sa1 + 1.0) * (rBase * 0.82), 2.1 * amp)
        break
      }
      case 'coral': {
        const cnt = 3 + mTier
        for (let i = 0; i < cnt; i++) {
          const a = tm * 1.9 + (i / cnt) * Math.PI * 2
          const r = rBase * (0.62 + 0.16 * Math.sin(tm * 4 + i))
          g.fillStyle(i % 2 ? 0xef88be : 0x78e6d4, 0.78)
          g.fillCircle(x + Math.cos(a) * r, y + Math.sin(a) * r, 2.3 * amp)
        }
        break
      }
      case 'cone': {
        const flick = 0.6 + 0.4 * Math.sin(tm * 13.5)
        const nx = x + ca * (18 * amp), ny = y + sa * (18 * amp)
        g.fillStyle(0xf06a24, 0.72); g.fillCircle(nx, ny, (3.2 + flick * 2.2) * amp)
        g.fillStyle(0xffe07c, 0.9); g.fillCircle(nx + ca * 2, ny + sa * 2, (1.8 + flick) * amp)
        break
      }
      case 'magma': {
        const p = 0.5 + 0.5 * Math.sin(tm * 3.5)
        g.fillStyle(0xf07824, 0.42 + p * 0.35); g.fillCircle(x, y, (6 + p * 2.5) * amp)
        g.fillStyle(0xffd274, 0.75); g.fillCircle(x, y, (2.6 + p) * amp)
        break
      }
      case 'mortar': {
        const p = 0.5 + 0.5 * Math.sin(tm * 6.0)
        g.fillStyle(0xe8a44c, 0.45 + p * 0.35); g.fillCircle(x + ca * 6, y + sa * 6 - 3, (3.2 + p * 1.4) * amp)
        break
      }
      case 'zap': {
        const zCol = w.id === 'obsidian_tesla' ? 0xf28c44 : 0x9cd8ff
        const a0 = tm * 3.6
        const r = rBase * 0.72
        g.lineStyle(1.7, zCol, 0.72)
        for (let i = 0; i < 2 + Math.min(2, mTier); i++) {
          const a = a0 + i * 2.1
          const x1 = x + Math.cos(a) * (r * 0.45), y1 = y + Math.sin(a) * (r * 0.45)
          const xm = x + Math.cos(a + 0.35) * (r * 0.85), ym = y + Math.sin(a + 0.35) * (r * 0.85)
          const x2 = x + Math.cos(a + 0.75) * r, y2 = y + Math.sin(a + 0.75) * r
          g.beginPath(); g.moveTo(x1, y1); g.lineTo(xm, ym); g.lineTo(x2, y2); g.strokePath()
        }
        break
      }
      case 'sniper': {
        const p = 0.5 + 0.5 * Math.sin(tm * 4.8)
        const bx = x + ca * (16 * amp), by = y + sa * (16 * amp)
        g.lineStyle(1.8, 0xf5d468, 0.45 + p * 0.42)
        g.beginPath(); g.moveTo(x, y); g.lineTo(bx, by); g.strokePath()
        g.fillStyle(0xfff4c2, 0.6 + p * 0.35); g.fillCircle(bx, by, (2.2 + p * 1.4) * amp)
        break
      }
      case 'flak': {
        const a = tm * 2.5
        g.lineStyle(1.5, 0x9cd684, 0.45)
        g.beginPath(); g.arc(x, y, rBase * 0.78, a, a + 0.7, false); g.strokePath()
        g.beginPath(); g.arc(x, y, rBase * 0.78, a + Math.PI, a + Math.PI + 0.7, false); g.strokePath()
        break
      }
      case 'venom': {
        const p = (tm * 1.8) % 1
        const nx = x + ca * (16 * amp), ny = y + sa * (16 * amp)
        g.fillStyle(0x7ae24c, 0.78); g.fillCircle(nx, ny, (2.2 + (1 - p) * 1.2) * amp)
        g.lineStyle(1.3, 0xb8f478, 0.6 * (1 - p)); g.strokeCircle(x + Math.sin(tm * 2) * 8, y - 5 - p * 9, 2.2 + p * 2.5)
        break
      }
      case 'acid': {
        for (let i = 0; i < 2 + mTier; i++) {
          const p = (tm * 1.4 + i * 0.37) % 1
          const bx = x + Math.cos(i * 2.4 + 0.5) * 9
          const by = y + Math.sin(i * 2.4 + 0.5) * 6 - p * 8
          g.lineStyle(1.4, 0xb8e654, 0.72 * (1 - p))
          g.strokeCircle(bx, by, (2.0 + p * 3.2) * amp)
        }
        break
      }
      case 'cryo': {
        const p = 0.5 + 0.5 * Math.sin(tm * 3.6)
        const nx = x + ca * (19 * amp), ny = y + sa * (19 * amp)
        g.fillStyle(0xa8ecff, 0.55 + p * 0.35); g.fillCircle(nx, ny, (2.6 + p * 1.3) * amp)
        g.lineStyle(1.4, 0xc8f4ff, 0.38 + p * 0.3); g.strokeCircle(nx, ny, (5.2 + p * 2) * amp)
        break
      }
      case 'scatter': {
        const p = 0.5 + 0.5 * Math.sin(tm * 4.2)
        const nx = x + ca * (16 * amp), ny = y + sa * (16 * amp)
        g.fillStyle(0xf0be60, 0.45 + p * 0.38); g.fillCircle(nx, ny, 2.5 * amp)
        break
      }
      case 'beam': {
        const cnt = 4 + mTier
        const r = rBase * 0.8
        g.lineStyle(1.4, 0xf2d45c, 0.42)
        g.strokeCircle(x, y, r)
        for (let i = 0; i < cnt; i++) {
          const a = tm * 1.5 + (i / cnt) * Math.PI * 2
          g.fillStyle(0xfff09c, 0.82)
          g.fillCircle(x + Math.cos(a) * r, y + Math.sin(a) * r, 2.2 * amp)
        }
        break
      }
      case 'shredder': {
        const a = t.angle || tm * 2.6
        g.lineStyle(1.8, 0xe8dfd0, 0.52)
        g.beginPath(); g.arc(x, y, rBase * 0.86, a, a + 0.85, false); g.strokePath()
        g.beginPath(); g.arc(x, y, rBase * 0.86, a + Math.PI, a + Math.PI + 0.85, false); g.strokePath()
        break
      }
      case 'quake': {
        const p = (tm * 1.15) % 1
        g.lineStyle(1.8, 0xc89a64, 0.55 * (1 - p))
        g.strokeCircle(x, y, rBase * (0.45 + p * 0.65))
        break
      }
      case 'nova': {
        const p = 0.5 + 0.5 * Math.sin(tm * 3.0)
        g.lineStyle(1.5, 0xb48ce8, 0.32 + p * 0.35)
        g.strokeCircle(x, y, rBase * (0.7 + p * 0.14))
        const cnt = 3 + mTier
        for (let i = 0; i < cnt; i++) {
          const a = -tm * 1.7 + (i / cnt) * Math.PI * 2
          g.fillStyle(0xdcc4ff, 0.82)
          g.fillCircle(x + Math.cos(a) * (rBase * 0.82), y + Math.sin(a) * (rBase * 0.82), 2.3 * amp)
        }
        break
      }
      case 'holy': {
        const p = 0.5 + 0.5 * Math.sin(tm * 2.6)
        g.lineStyle(1.7, 0xf2d470, 0.35 + p * 0.38)
        g.strokeCircle(x, y, rBase * (0.74 + p * 0.12))
        g.fillStyle(0xfff4c2, 0.78)
        g.fillCircle(x, y - rBase * 0.76 - p * 3, 2.4 * amp)
        break
      }
      default: break
    }
  }

  // ---------- HUD / minimap ----------
  pushHUD() {
    this.refreshKeepVisual?.()
    if (!this.ui || this.demoMode) return
    const waveProgress = this.state === 'battle'
      ? clamp(1 - (this.spawnLeft + this.enemies.length) / Math.max(1, this.waveTotal || 1), 0, 1)
      : 0
    const objHud = this.objectiveHudStatus()
    this.ui.updateHUD({
      coins: Math.floor(this.coins),
      health: Math.max(0, this.health),
      maxHealth: this.maxHealth,
      dualKeep: this.isDualKeep(),
      health2: this.isDualKeep() ? Math.max(0, this.health2 ?? 0) : null,
      maxHealth2: this.isDualKeep() ? (this.maxHealth2 || this.maxHealth) : null,
      objectiveText: objHud.text,
      objectiveDone: objHud.done,
      mercyLabel: this.mercyBonus ? this.mercyBonus.label : '',
      overdriveSec: this.state === 'battle' && (this.overdriveTimer || 0) > 0 ? Math.ceil(this.overdriveTimer) : 0,
      weatherLabel: this.state === 'battle' && this.weatherActive ? this.weatherActive.short : '',
      raid: Math.max(1, this.wave),
      nextRaid: this.wave + 1,
      wave: Math.max(1, this.wave),
      wavesTotal: '∞',
      usedSpots: this.turrets.length,
      maxSpots: this.maxSpots,
      relics: [
        ...(this.runRelics || []).map(r => ({ id: r.id, name: r.name, icon: r.icon, desc: r.desc })),
        ...(this.runCurses || []).map(c => ({ id: c.id, name: c.name, icon: c.icon, desc: `CURSED: ${c.desc}`, cursed: true })),
      ],
      coming: this.spawnLeft,
      alive: this.enemies.length,
      remaining: this.spawnLeft + this.enemies.length,
      kills: this.kills,
      state: this.state,
      mode: 'run',
      speed: this.speed,
      metaEarned: this.metaEarned,
      mapName: this.map.name,
      biome: this.baseMap?.biome,
      mechanic: this.map?.mechanic && !['burrow', 'whirlpool', 'briar'].includes(this.map.mechanic.type)
        ? `${this.map.mechanic.name}: ${this.map.mechanic.desc}`
        : '',
      waveProgress,
      streak: this.streak,
      nearBreach: !!this.nearBreachActive && this.save?.settings?.adrenalineFx !== false,
      phaseLabel: this.state === 'battle' ? (this.raidPhase?.label || '') : '',
      phaseTone: this.raidPhase?.tone || 'calm',
      supplyLeft: this.supplyUsesLeft,
      supplyAmount: this.supplyAmount(),
      nextWaveThreat: this.state === 'build' ? this.nextWaveThreatText() : '',
      nextRewardPreview: this.state === 'build' && !this.funMode ? nextRewardPreview(this.wave + 1) : null,
      runPatron: this.runPatron ? patronById(this.runPatron) : null,
      runKeepsake: this.runKeepsake ? KEEPSAKES.find(k => k.id === this.runKeepsake) || null : null,
      runHeat: this.runHeat || 0,
      heatCfg: heatConfig(this.runHeat || 0),
      runElements: { ...(this.runElements || {}) },
      runPierceBonus: this.runPierceBonus || 0,
      hero: this.hero ? {
        x: Math.round(this.hero.x),
        y: Math.round(this.hero.y),
        hp: Math.round(this.hero.hp),
        maxHp: Math.round(this.hero.maxHp),
        alive: !!this.hero.alive,
        dashing: (this.hero.dashTimer || 0) > 0,
        attacking: (this.hero.slashes?.length || 0) > 0,
        respawnTimer: Math.round((this.hero.respawnTimer || 0) * 10) / 10,
        attackCount: this.hero.attackCount || 0,
        dashCount: this.hero.dashCount || 0,
        heroKills: this.hero.heroKills || 0,
      } : null,
      ballistaPierce: (() => {
        const b = (this.turrets || []).find(t => t.weapon?.id === 'ballista')
        return b ? (b.stats?.pierce || 0) : 0
      })(),
      lastBallistaHits: this._lastBallistaHits || 0,
      maxBallistaHits: this._maxBallistaHits || 0,
      weaponElements: this.weaponElements || {},
      activeCombos: activeElementCombos(this.runElements, this.weaponElements),
      runDuos: (this.runDuos || []).map(id => DUO_BOONS.find(d => d.id === id)).filter(Boolean),
      perksCount: (this.runRelics || []).length,
    })
  }

  drawMinimap() {
    const show = this.minimapOpen && (this.state === 'build' || this.state === 'battle')
    this.ui.setMinimapOpen?.(show)
    const canvas = this.ui.el?.minimapCanvas
    if (!show || !canvas || !this.scene) return
    const targetW = this.isPortrait ? 108 : 192
    const targetH = this.isPortrait ? Math.round(108 * (this.worldH / this.worldW)) : 108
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
    for (const a of this.activeAbilityDefs()) {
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

  // ---------- Hero Warden (Hades-style controllable hero) ----------
  destroyHero() {
    if (this.hero?.sprite) this.hero.sprite.destroy()
    this.hero = null
    this.heroGfx?.clear()
    this.heroInput = { vx: 0, vy: 0 }
    this.heroAttackHeld = false
  }

  heroMaxHp() {
    return 100 + Math.round((this.fx?.health || 0) * 1.5)
  }

  spawnHero() {
    if (!this.scene || this.demoMode) return null
    this.destroyHero()
    const keep = this.map?.keepPos || [this.worldW / 2, this.worldH - 150]
    const sx = clamp(keep[0] - 92, 50, this.worldW - 50)
    const sy = clamp(keep[1] - 70, 50, this.worldH - 50)
    const maxHp = this.heroMaxHp()
    const sprite = this.scene.add.image(sx, sy, 'hero_warden').setDepth(10.5).setScale(1.05)
    this.hero = {
      x: sx, y: sy,
      angle: -Math.PI / 2,
      hp: maxHp, maxHp,
      alive: true,
      respawnTimer: 0,
      invulnUntil: this.time + 0.8,
      contactCd: 0,
      attackCd: 0,
      dashCd: 0,
      dashMaxCd: 1.05,
      dashTimer: 0,
      dashVx: 0, dashVy: 0,
      walkPhase: 0,
      lunge: 0,
      sprite,
      slashes: [],
      trails: [],
      attackCount: 0,
      dashCount: 0,
      heroKills: 0,
    }
    sprite.setRotation(this.hero.angle)
    return this.hero
  }

  heroCanStandAt(x, y) {
    if (x < 36 || y < 36 || x > this.worldW - 36 || y > this.worldH - 36) return false
    const keep = this.map?.keepPos || [this.worldW / 2, this.worldH - 150]
    if (Math.hypot(x - keep[0], y - keep[1]) < 118) return true
    if (this.isDualKeep() && this.map?.keepPos2 && Math.hypot(x - this.map.keepPos2[0], y - this.map.keepPos2[1]) < 118) return true
    const c = this.mesaClearanceAt(x, y)
    // Walkable on channel floor (c <= -4) OR mesa top (c >= 18), not sheer cliff walls
    return c <= -4 || c >= 18
  }

  setHeroInput(vx, vy) {
    const m = Math.hypot(vx || 0, vy || 0)
    if (m > 1) {
      this.heroInput = { vx: vx / m, vy: vy / m }
    } else {
      this.heroInput = { vx: vx || 0, vy: vy || 0 }
    }
  }

  setHeroAttackHeld(down) {
    this.heroAttackHeld = !!down
    if (down) this.triggerHeroAttack()
  }

  heroMove(vx, vy) {
    this.setHeroInput(vx, vy)
  }

  heroAttack() {
    return this.triggerHeroAttack()
  }

  heroDash() {
    return this.triggerHeroDash()
  }

  heroDamage(amt) {
    return this.damageHero(amt)
  }

  _heroElementAccent() {
    const els = this.runElements || {}
    if ((els.flame || 0) > 0) return { id: 'flame', hex: 0xe6843c }
    if ((els.frost || 0) > 0) return { id: 'frost', hex: 0x8ad4e6 }
    if ((els.storm || 0) > 0) return { id: 'storm', hex: 0xe8d068 }
    if ((els.venom || 0) > 0) return { id: 'venom', hex: 0x8cc854 }
    if ((els.stone || 0) > 0) return { id: 'stone', hex: 0xc2a878 }
    if ((els.shadow || 0) > 0) return { id: 'shadow', hex: 0xa688c8 }
    return { id: null, hex: 0xefe3c2 }
  }

  triggerHeroDash() {
    if (!this.hero || !this.hero.alive || this.paused) return false
    if (this.state !== 'battle' && this.state !== 'build') return false
    if (this.hero.dashCd > 0 || this.hero.dashTimer > 0) return false
    const h = this.hero
    let dx = (this.heroInput?.vx || 0) + (this.heroKeys.right ? 1 : 0) - (this.heroKeys.left ? 1 : 0)
    let dy = (this.heroInput?.vy || 0) + (this.heroKeys.down ? 1 : 0) - (this.heroKeys.up ? 1 : 0)
    const mag = Math.hypot(dx, dy)
    if (mag > 0.1) { dx /= mag; dy /= mag; h.angle = Math.atan2(dy, dx) }
    else { dx = Math.cos(h.angle); dy = Math.sin(h.angle) }
    const speed = 1120
    h.dashVx = dx * speed
    h.dashVy = dy * speed
    h.dashTimer = 0.15
    h.dashCd = h.dashMaxCd
    h.invulnUntil = Math.max(h.invulnUntil || 0, this.time + 0.24)
    h.dashCount = (h.dashCount || 0) + 1
    this.addRing(h.x, h.y, 34, 0xdfd3b4, 0.22, 2.6)
    this.burst(h.x, h.y, 0xcab892, 6, 110)
    this.sound.play('click')
    return true
  }

  triggerHeroAttack() {
    if (!this.hero || !this.hero.alive || this.paused) return false
    if (this.state !== 'battle' && this.state !== 'build') return false
    const h = this.hero
    if (h.attackCd > 0) return false
    const range = 122 * (1 + Math.min(0.35, (this.fx?.rangePct || 0) * 0.5))
    const rateBoost = 1 + Math.min(0.65, (this.fx?.ratePct || 0) * 0.6)
    h.attackCd = 0.34 / rateBoost
    h.attackCount = (h.attackCount || 0) + 1
    // Snap facing to nearest living enemy in range (Hades-style assist)
    let nearest = null
    let bestD2 = (range * 1.45) ** 2
    for (const e of this.enemies) {
      if (e.dead) continue
      const d2 = dist2(h.x, h.y, e.x, e.y)
      if (d2 < bestD2) { bestD2 = d2; nearest = e }
    }
    if (nearest) {
      h.angle = Math.atan2(nearest.y - h.y, nearest.x - h.x)
    }
    h.lunge = 10
    const elem = this._heroElementAccent()
    const halfArc = 1.20 // ~138 degree wide melee cleave
    h.slashes.push({
      x: h.x, y: h.y,
      angle: h.angle,
      radius: range,
      halfArc,
      color: elem.hex,
      t: 0,
      dur: 0.26,
      dir: (h.attackCount % 2 === 0) ? 1 : -1,
    })
    // Compute boon/element-scaled melee damage
    const elTotal = Object.values(this.runElements || {}).reduce((a, b) => a + (Number(b) || 0), 0)
    let dmg = (17 + Math.max(0, (this.wave || 1) - 1) * 3.5)
      * (1 + (this.fx?.damagePct || 0))
      * (1 + elTotal * 0.10)
    const els = this.runElements || {}
    const critChance = (this.fx?.critChancePct || 0) + ((els.shadow || 0) > 0 ? 0.20 : 0)
    const isCrit = critChance > 0 && Math.random() < critChance
    if (isCrit) dmg *= 1.85
    let hits = 0
    for (const e of this.enemiesNear(h.x, h.y, range + 14)) {
      if (e.dead) continue
      const angTo = Math.atan2(e.y - h.y, e.x - h.x)
      let diff = angTo - h.angle
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      if (Math.abs(diff) > halfArc && dist2(h.x, h.y, e.x, e.y) > 36 * 36) continue
      const wasAlive = !e.dead
      this.damageEnemy(e, dmg, 'melee', 'hero')
      if (wasAlive && e.dead) h.heroKills = (h.heroKills || 0) + 1
      hits++
      // Knockback + Elemental procs from run boons
      this.pushEnemyBack(e, (els.stone || 0) > 0 ? 68 : 34)
      if ((els.stone || 0) > 0) e.stunUntil = Math.max(e.stunUntil || 0, this.time + 0.35)
      if ((els.flame || 0) > 0) this.applyElementalDot(e, dmg * 0.35, 2.5, 'fire')
      if ((els.venom || 0) > 0) this.applyElementalDot(e, dmg * 0.35, 3.0, 'acid')
      if ((els.frost || 0) > 0) this.applySlow(e, 0.42, 2.0)
      if ((els.storm || 0) > 0 && hits <= 3) {
        for (const nb of this.enemiesNear(e.x, e.y, 110)) {
          if (nb !== e && !nb.dead) {
            this.addLine(e.x, e.y, nb.x, nb.y, 0xe8d068, 2.2, 0.12)
            this.damageEnemy(nb, dmg * 0.45, 'zap', 'hero')
            break
          }
        }
      }
      if (hits <= 6) this.burst(e.x, e.y, elem.hex, 3, 120)
    }
    this.playAt(hits > 0 ? 'hit' : 'click', h.x)
    return true
  }

  damageHero(amount) {
    const h = this.hero
    if (!h || !h.alive) return false
    if (this.time < (h.invulnUntil || 0) || h.dashTimer > 0) return false
    h.hp = Math.max(0, h.hp - Math.max(1, Number(amount) || 0))
    h.invulnUntil = this.time + 0.48
    this.burst(h.x, h.y, 0xd85a4a, 6, 130)
    if (h.hp <= 0) {
      h.alive = false
      h.respawnTimer = 4.5
      if (h.sprite) h.sprite.setVisible(false)
      this.addRing(h.x, h.y, 52, 0xd85a4a, 0.38, 3.5)
      this.burst(h.x, h.y, 0xe8c456, 12, 160)
      this.sound.play('leak')
    }
    return true
  }

  updateHero(dt) {
    if (this.demoMode || (this.state !== 'battle' && this.state !== 'build')) {
      this.heroGfx?.clear()
      return
    }
    if (!this.hero) this.spawnHero()
    const h = this.hero
    if (!h) return
    h.maxHp = this.heroMaxHp()
    if (h.hp > h.maxHp) h.hp = h.maxHp

    // Decay slashes and dash trails
    for (let i = h.slashes.length - 1; i >= 0; i--) {
      h.slashes[i].t += dt
      if (h.slashes[i].t >= h.slashes[i].dur) h.slashes.splice(i, 1)
    }
    for (let i = h.trails.length - 1; i >= 0; i--) {
      h.trails[i].t += dt
      if (h.trails[i].t >= h.trails[i].dur) h.trails.splice(i, 1)
    }

    if (!h.alive) {
      h.respawnTimer = Math.max(0, (h.respawnTimer || 0) - dt)
      if (h.respawnTimer <= 0) {
        const keep = this.map?.keepPos || [this.worldW / 2, this.worldH - 150]
        h.x = clamp(keep[0], 50, this.worldW - 50)
        h.y = clamp(keep[1] - 84, 50, this.worldH - 50)
        h.hp = h.maxHp
        h.alive = true
        h.invulnUntil = this.time + 1.8
        if (h.sprite) h.sprite.setVisible(true).setAlpha(1)
        this.addRing(h.x, h.y, 48, 0xe8c456, 0.35, 3.2)
      }
      this.drawHeroFx()
      this.ui.updateHeroControls?.(this.hero)
      return
    }

    h.attackCd = Math.max(0, (h.attackCd || 0) - dt)
    h.dashCd = Math.max(0, (h.dashCd || 0) - dt)
    h.lunge = Math.max(0, (h.lunge || 0) - dt * 55)

    // Continuous attack if button/key held
    if (this.heroAttackHeld && h.attackCd <= 0) {
      this.triggerHeroAttack()
    }

    let moving = false
    if (h.dashTimer > 0) {
      h.dashTimer = Math.max(0, h.dashTimer - dt)
      const nx = clamp(h.x + h.dashVx * dt, 36, this.worldW - 36)
      const ny = clamp(h.y + h.dashVy * dt, 36, this.worldH - 36)
      h.trails.push({ x: h.x, y: h.y, angle: h.angle, t: 0, dur: 0.22 })
      h.x = nx
      h.y = ny
      moving = true
      // If dash finishes on a sheer cliff band, gently nudge onto nearest walkable ground
      if (h.dashTimer <= 0 && !this.heroCanStandAt(h.x, h.y)) {
        for (let r = 10; r <= 36; r += 8) {
          let nudged = false
          for (let a = 0; a < 8; a++) {
            const ang = (a / 8) * Math.PI * 2
            const tx = h.x + Math.cos(ang) * r
            const ty = h.y + Math.sin(ang) * r
            if (this.heroCanStandAt(tx, ty)) { h.x = tx; h.y = ty; nudged = true; break }
          }
          if (nudged) break
        }
      }
    } else {
      let ix = (this.heroInput?.vx || 0) + (this.heroKeys.right ? 1 : 0) - (this.heroKeys.left ? 1 : 0)
      let iy = (this.heroInput?.vy || 0) + (this.heroKeys.down ? 1 : 0) - (this.heroKeys.up ? 1 : 0)
      const mag = Math.hypot(ix, iy)
      if (mag > 0.08) {
        const capMag = Math.min(1, mag)
        ix = (ix / mag) * capMag
        iy = (iy / mag) * capMag
        const moveSpd = 245 * (1 + Math.min(0.4, (this.fx?.ratePct || 0) * 0.3))
        const nx = h.x + ix * moveSpd * dt
        const ny = h.y + iy * moveSpd * dt
        if (this.heroCanStandAt(nx, ny)) {
          h.x = nx; h.y = ny
        } else if (this.heroCanStandAt(nx, h.y)) {
          h.x = nx
        } else if (this.heroCanStandAt(h.x, ny)) {
          h.y = ny
        }
        h.angle = Math.atan2(iy, ix)
        h.walkPhase = (h.walkPhase || 0) + dt * 14 * capMag
        moving = true
      }
    }

    // Contact damage from enemies during battle
    if (this.state === 'battle' && this.time >= (h.invulnUntil || 0) && h.dashTimer <= 0) {
      for (const e of this.enemiesNear(h.x, h.y, 26)) {
        if (!e.dead && !e.burrowed) {
          this.damageHero(6 + Math.max(0, (this.wave || 1) - 1) * 1.4)
          break
        }
      }
    }

    // Update hero sprite position with bob + lunge + lean + invuln blink
    if (h.sprite) {
      const bob = moving ? Math.sin(h.walkPhase || 0) * 3.2 : Math.sin(this.time * 3.2) * 1.1
      const lean = moving ? Math.sin(h.walkPhase || 0) * 0.09 : 0
      const lx = Math.cos(h.angle) * (h.lunge || 0)
      const ly = Math.sin(h.angle) * (h.lunge || 0)
      h.sprite.setPosition(h.x + lx, h.y + ly + bob)
      h.sprite.setRotation(h.angle + lean)
      const invuln = this.time < (h.invulnUntil || 0)
      h.sprite.setAlpha(invuln ? (Math.sin(this.time * 34) > 0 ? 0.55 : 0.95) : 1)
    }

    this.drawHeroFx()
    this.ui.updateHeroControls?.(h)
  }

  drawHeroFx() {
    const g = this.heroGfx
    if (!g) return
    g.clear()
    const h = this.hero
    if (!h) return
    // Dash afterimage trail
    for (const tr of h.trails || []) {
      const a = (1 - tr.t / tr.dur) * 0.38
      g.fillStyle(0xdfd3b4, a)
      g.fillCircle(tr.x, tr.y, 14 * (1 - tr.t / tr.dur * 0.4))
    }
    // Melee cleave arc VFX
    for (const sl of h.slashes || []) {
      const p = clamp(sl.t / sl.dur, 0, 1)
      const alpha = (1 - p) * 0.85
      const rOuter = sl.radius * (0.86 + p * 0.16)
      const rInner = rOuter * 0.44
      const startA = sl.angle - sl.halfArc
      const endA = sl.angle + sl.halfArc
      // Outer earthy-bone crescent fill
      g.fillStyle(sl.color || 0xefe3c2, alpha * 0.32)
      g.beginPath()
      g.arc(sl.x, sl.y, rOuter, startA, endA, false)
      g.arc(sl.x, sl.y, rInner, endA, startA, true)
      g.closePath()
      g.fillPath()
      // Crisp bright outer edge sweep
      g.lineStyle(5.5 * (1 - p * 0.45), sl.color || 0xefe3c2, alpha)
      g.beginPath()
      g.arc(sl.x, sl.y, rOuter, startA, endA, false)
      g.strokePath()
    }
    if (h.alive) {
      // Subtle grounded ring under hero so hero reads instantly in dense hordes
      g.lineStyle(2.2, 0xe8c456, 0.55)
      g.strokeCircle(h.x, h.y + 4, 22)
      // Small Hero HP bar above hero ONLY
      const bw = 42, bh = 5.5
      const bx = h.x - bw / 2
      const by = h.y - 34
      const frac = clamp(h.hp / Math.max(1, h.maxHp), 0, 1)
      g.fillStyle(0x14181e, 0.82)
      g.fillRoundedRect(bx - 1, by - 1, bw + 2, bh + 2, 2.5)
      g.fillStyle(frac > 0.35 ? 0x82b868 : 0xd85a4a, 0.96)
      if (frac > 0) g.fillRoundedRect(bx, by, bw * frac, bh, 2)
    } else if (h.respawnTimer > 0) {
      // Respawn radial ring at Keep
      const keep = this.map?.keepPos || [this.worldW / 2, this.worldH - 150]
      const rx = keep[0], ry = keep[1] - 84
      const prog = 1 - clamp(h.respawnTimer / 4.5, 0, 1)
      g.lineStyle(3.5, 0x1a2028, 0.75)
      g.strokeCircle(rx, ry, 20)
      g.lineStyle(3.5, 0xe8c456, 0.95)
      g.beginPath()
      g.arc(rx, ry, 20, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2, false)
      g.strokePath()
    }
  }

  // ---------- main loop ----------
  onUpdate(rawDt) {
    if (!this.scene) return
    if (this.state === 'escape') {
      if (!this.paused) this.escape.update(Math.min(rawDt, 0.05))
      return
    }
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
    let timeScale = 1
    if (this.slowMoCd > 0) this.slowMoCd = Math.max(0, this.slowMoCd - rawDt)
    if (this.slowMoTimer > 0 && this.state === 'battle') {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - rawDt)
      timeScale = 0.42
    }
    const totalDt = Math.min(rawDt, 0.05) * this.speed * timeScale
    const steps = Math.min(12, Math.max(1, Math.ceil(totalDt / (1 / 60))))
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
    this.updateEnvironment(dt)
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
      this._cdShaveResetTimer = (this._cdShaveResetTimer || 0) + dt
      if (this._cdShaveResetTimer >= 1) {
        this._cdShaveResetTimer = 0
        this._cdShavedThisSec = 0
      }
      if (this.recentLeakTimer > 0) {
        this.recentLeakTimer -= dt
        if (this.recentLeakTimer <= 0) { this.recentLeakTimer = 0; this.recentLeakCount = 0 }
      }
      const isBreach = !this.demoMode && this.health > 0
        && (this.health <= this.maxHealth * 0.25 || (this.recentLeakCount || 0) >= 5)
      this.nearBreachActive = isBreach
      if (isBreach) {
        this.heartbeatTimer -= dt
        if (this.heartbeatTimer <= 0) {
          const critical = this.health <= this.maxHealth * 0.12
          this.heartbeatTimer = critical ? 0.56 : 0.78
          this.sound.play('heartbeat', { volume: critical ? 0.85 : 0.65 })
        }
      } else {
        this.heartbeatTimer = 0
      }
      this.updateSpawning(dt)
      this._hordeSndT = (this._hordeSndT || 0) - dt
      if (this._hordeSndT <= 0) { this._hordeSndT = 0.4; this.sound.setHordeIntensity?.(this.enemies.length, this.state === 'battle') }
      this.updateMechanic(dt)
      for (const id of this.runAbilities) {
        const prev = this.abilityCd[id] || 0
        if (prev > 0) {
          this.abilityCd[id] = Math.max(0, prev - dt)
          if (this.abilityCd[id] === 0) this.sound.play('ready')
        }
      }
      // B3: Last-Stand Overdrive timer
      if ((this.overdriveTimer || 0) > 0) {
        this.overdriveTimer = Math.max(0, this.overdriveTimer - dt)
        if (this.overdriveTimer === 0) {
          for (const t of this.turrets || []) t.stats = this.computeStats(t)
        }
      }
      // B3: Per-map mid-raid Weather Event (Raid 2+, once per raid for 7s)
      const wpNow = clamp(1 - (this.spawnLeft + this.enemies.length) / Math.max(1, this.waveTotal || 1), 0, 1)
      if (!this.weatherTriggeredThisWave && this.wave >= 2 && wpNow >= 0.45 && this.enemies.length > 0) {
        this.weatherTriggeredThisWave = true
        this.weatherActive = weatherForMap(this.baseMap || this.map)
        this.weatherTimer = this.weatherActive.dur || 7.0
        for (const t of this.turrets || []) t.stats = this.computeStats(t)
        this.ui.toast(`WEATHER: ${this.weatherActive.name} (${this.weatherActive.short})`)
      }
      if (this.weatherActive && (this.weatherTimer || 0) > 0) {
        this.weatherTimer = Math.max(0, this.weatherTimer - dt)
        if (this.weatherActive.enemySpeedMul < 1) {
          for (let i = 0; i < this.enemies.length; i++) {
            const foe = this.enemies[i]
            if (!foe.dead) foe.slowUntil = Math.max(foe.slowUntil || 0, this.time + 0.25)
          }
        }
        if ((this.weatherActive.burnDps || 0) > 0) {
          this._weatherTick = (this._weatherTick || 0) - dt
          if (this._weatherTick <= 0) {
            this._weatherTick = 0.5
            for (let i = 0; i < this.enemies.length; i += 2) {
              const foe = this.enemies[i]
              if (!foe.dead) this.damageEnemy(foe, this.weatherActive.burnDps * 0.5, 'cone')
            }
          }
        }
        if (this.weatherTimer <= 0) {
          this.weatherActive = null
          for (const t of this.turrets || []) t.stats = this.computeStats(t)
        }
      }
      this.updateAutoAbilities()
      const anyKeepAlive = this.health > 0 && (!this.isDualKeep() || (this.health2 ?? 1) > 0)
      if (this.spawnLeft <= 0 && this.enemies.length === 0 && anyKeepAlive) {
        this.waveCleared()
      }
    }
    this.updateEnemies(dt)
    this.updateAllies(dt)
    this.updateHero(dt)
    this.updateTurrets(dt)
    this.updateProjectiles(dt)
    this.updateEffects(dt)
    this.updateEnvironment(dt)
    this._metaFxTimer = (this._metaFxTimer || 0) - dt
    if (this._metaFxTimer <= 0) {
      this._metaFxTimer = 0.05
      this.drawTurretMeta()
    }
    this.hudTimer -= dt
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.12
      this.pushHUD()
      if (this.state === 'battle') this.refreshAbilities()
      this.drawHpBars()
      this.drawMinimap()
    }
  }

  // QA / debug hooks (headless verification)
  snapshot() {
    return {
      state: this.state,
      raid: this.wave,
      wave: this.wave,
      coins: Math.floor(this.coins),
      health: this.health,
      maxHealth: this.maxHealth,
      dualKeep: this.isDualKeep(),
      health2: this.isDualKeep() ? (this.health2 ?? 0) : null,
      maxHealth2: this.isDualKeep() ? (this.maxHealth2 || this.maxHealth) : null,
      mercyBonus: this.mercyBonus ? { ...this.mercyBonus } : null,
      activeObjective: this.activeObjective ? { ...this.activeObjective } : null,
      overdriveTimer: Math.round((this.overdriveTimer || 0) * 10) / 10,
      weatherActive: this.weatherActive?.id || null,
      kills: this.kills,
      enemies: this.enemies.length,
      turrets: this.turrets.length,
      usedSpots: this.turrets.length,
      maxSpots: this.maxSpots,
      spawnLeft: this.spawnLeft,
      map: this.baseMap.id,
      biome: this.baseMap?.biome,
      mode: this.mode,
      isPortrait: this.isPortrait,
      worldW: this.worldW,
      worldH: this.worldH,
      demoMode: this.demoMode,
      streak: this.streak,
      streakTier: streakTierFor(this.streak),
      runWeapons: [...this.runWeapons],
      weaponLevels: { ...(this.weaponLevels || {}) },
      maxWeaponLevel: MAX_WEAPON_LEVEL,
      nextWaveUnlock: nextWaveUnlockHint(this.wave, this.save, this.baseMap)?.text || null,
      runRelics: this.runRelics.map(r => r.id),
      runCurses: (this.runCurses || []).map(c => c.id),
      runPatron: this.runPatron || null,
      runKeepsake: this.runKeepsake || null,
      runHeat: this.runHeat || 0,
      heatCfg: heatConfig(this.runHeat || 0),
      runElements: { ...(this.runElements || {}) },
      runPierceBonus: this.runPierceBonus || 0,
      hero: this.hero ? {
        x: Math.round(this.hero.x),
        y: Math.round(this.hero.y),
        hp: Math.round(this.hero.hp),
        maxHp: Math.round(this.hero.maxHp),
        alive: !!this.hero.alive,
        dashing: (this.hero.dashTimer || 0) > 0,
        attacking: (this.hero.slashes?.length || 0) > 0,
        respawnTimer: Math.round((this.hero.respawnTimer || 0) * 10) / 10,
        attackCount: this.hero.attackCount || 0,
        dashCount: this.hero.dashCount || 0,
        heroKills: this.hero.heroKills || 0,
      } : null,
      ballistaPierce: (() => {
        const b = (this.turrets || []).find(t => t.weapon?.id === 'ballista')
        return b ? (b.stats?.pierce || 0) : 0
      })(),
      lastBallistaHits: this._lastBallistaHits || 0,
      maxBallistaHits: this._maxBallistaHits || 0,
      weaponElements: JSON.parse(JSON.stringify(this.weaponElements || {})),
      runDuos: [...(this.runDuos || [])],
      activeCombos: activeElementCombos(this.runElements, this.weaponElements).map(c => c.id),
      runAbilities: [...this.runAbilities],
      maxAliveCap: RUN_CONFIG.maxAliveEnemies,
      startBoonOpen: !!this.awaitingStartBoon,
      keepsakeOpen: !!this.awaitingKeepsake,
      doorsOpen: !!this.awaitingDoors,
      pendingRewardType: this.pendingRewardType || null,
      rewardPicksRemaining: Math.max(0, Number(this.rewardPicksRemaining) || 0),
      rewardPicksTotal: Math.max(0, Number(this.rewardPicksTotal) || 0),
      lastClearPerfect: !!this.lastClearPerfect,
      leaksThisRaid: Math.max(0, Number(this.waveLeaks) || 0),
      draftOpen: !!this.awaitingDraft,
      draftChoices: this.currentDraft ? this.currentDraft.map(c => ({ id: c.id, category: c.category, title: c.title })) : [],
      eventOpen: !!this.awaitingEvent,
      currentEvent: this.currentEvent ? { id: this.currentEvent.id, title: this.currentEvent.title, options: this.currentEvent.options.map(o => o.id) } : null,
      rerollsLeft: this.draftRerollsLeft,
      allies: this.allies.length,
      ghostVisible: !!this.ghost?.visible,
      ghostPos: this.ghost?.visible ? { x: this.ghost.x, y: this.ghost.y } : null,
      selectedWeapon: this.selectedWeapon,
      pendingPlace: this.pendingPlace ? { x: this.pendingPlace.x, y: this.pendingPlace.y, weaponId: this.pendingPlace.weapon.id } : null,
      poolCounters: { ...this.poolCounters },
      branchCounts: { ...(this.branchCounts || {}) },
      spawnCounts: { ...(this.spawnCounts || {}) },
      edgeAlive: (() => { const o = {}; for (const e of this.enemies) o[e.edgeId] = (o[e.edgeId] || 0) + 1; return o })(),
      spawnEdges: [...(this.spawnEdgeIds || [])],
      graphEdges: (this.graphEdges || []).map(e => e.id),
      shotsFired: this.shotsFired || 0,
      shotsHit: this.shotsHit || 0,
      spotsAvailable: this.placementSpots().length,
      routeLength: Math.round((this.graphEdges || []).reduce((a, e) => a + (e.length || 0), 0)),
      layoutName: this.baseMap?.layoutName || '',
      planEvent: this.plan?.event || null,
      leaks: this.leaks || 0,
      combos: { ...(this.comboStats || { shatter: 0, toxic: 0 }) },
      comboDamage: { ...(this.comboDamage || {}) },
      reviveGemCost: this.reviveGemCost(),
      luckPct: Math.round(((this.fx?.luckPct || 0) + (heatConfig(this.runHeat || 0).luckPct || 0) / 100) * 100),
      fx: {
        damagePct: Math.round((this.fx?.damagePct || 0) * 100),
        health: Math.round(this.fx?.health || 0),
        luckPct: Math.round((this.fx?.luckPct || 0) * 100),
        reviveDiscount: Math.round(this.fx?.reviveDiscount || 0),
        overdrivePct: Math.round((this.fx?.overdrivePct || 0) * 100),
        missileDmgPct: Math.round((this.fx?.missileDmgPct || 0) * 100),
        elementPotencyPct: Math.round((this.fx?.elementPotencyPct || 0) * 100),
      },
      uniqueAttacksFired: this.uniqueAttacksFired || 0,
      abilityCharge: Math.round((this.abilityCharge || 0) * 100),
      missileKillReload: this.hasMissileKillReload(),
      missileCd: Math.round((this.abilityCd?.missile || 0) * 100) / 100,
      mergeHintShown: !!this._hintSeen?.merge,
      gems: Math.floor(Number(this.save?.gems) || 0),
      ownedShopWeapons: [...(this.save?.ownedShopWeapons || [])],
      ownedCosmetics: [...(this.save?.ownedCosmetics || [])],
      equippedKeepSkin: this.save?.equippedKeepSkin || null,
      equippedTurretSkin: this.save?.equippedTurretSkin || null,
      savedLayoutCount: (this.save?.mapLayouts?.[this.baseMap?.id] || []).length,
      unclaimedAchievements: this.unclaimedAchievementsCount(),
      tutorialStep: this.save?.tutorialStep || 0,
      speed: this.speed,
      canUndoRemove: !!(this.lastRemovedTurret && Date.now() <= this.lastRemovedTurret.expiresAt),
      escape: this.escape?.snapshot?.() || null,
      funMode: this.funMode || null,
      funScore: this.funScore || 0,
      funModesSave: this.save?.funModes ? JSON.parse(JSON.stringify(this.save.funModes)) : null,
      lastReport: this.lastReport ? { victory: !!this.lastReport.victory, funMode: this.lastReport.funMode || null } : null,
      turretDetails: (this.turrets || []).map(t => ({
        id: t.weapon.id,
        level: this.weaponLevel(t.weapon.id),
        mergeTier: t.mergeTier || 0,
        pattern: mergePatternFor(t.weapon, t.mergeTier || 0),
        texKey: t.sprite?.texture?.key || '',
        scale: Math.round((t.sprite?.scaleX || 1) * 100) / 100,
        uniqueUnlocked: this.weaponLevel(t.weapon.id) >= UNIQUE_ATTACK_LEVEL,
        x: Math.round(t.x),
        y: Math.round(t.y),
      })),
      sampleEnemy: this.enemies[0] ? { edgeId: this.enemies[0].edgeId, s: Math.round(this.enemies[0].s || 0), travelled: Math.round(this.enemies[0].travelled || 0), x: Math.round(this.enemies[0].x), y: Math.round(this.enemies[0].y) } : null,
    }
  }
}

export { GraveyardGame as HordeGame }
