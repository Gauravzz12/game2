// Horde Escape — standalone fun minigame mode where you control ONE highlighted
// goblin inside the horde river, steering through dark channels, dodging
// telegraphed turret blasts & bolts, and racing to reach the Keep.
import { MAPS, WEAPONS } from '../data/gameData.js'
import { storeSave } from './save.js'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

const ESCAPE_TURRET_KINDS = ['ballista', 'cannon', 'frost', 'cannon', 'mortar', 'tesla']

export class HordeEscapeMode {
  constructor(game) {
    this.game = game
    this.active = false
    this.ended = false
    this.won = false
    this.mapId = 'boot-hill'
    this.player = null
    this.playerSprite = null
    this.crowd = []
    this.turrets = []
    this.hazards = []
    this.bolts = []
    this.gfx = null
    this.steerX = 0
    this.steerY = 0
    this.joy = null // { ox, oy, cx, cy, pointerId }
    this.keys = { up: false, down: false, left: false, right: false }
    this.hudTimer = 0
    this.time = 0
    this.score = 0
    this.distancePct = 0
    this.nearMisses = 0
    this.rewards = null
    this.startDist = 1600
    this.keepPos = [540, 1820]
  }

  start(mapId = 'boot-hill') {
    const g = this.game
    const baseMap = MAPS.find(m => m.id === mapId) || MAPS[0]
    this.cleanup()
    g.clearBattlefield()
    g.demoMode = false
    g.ensureMapTexture(baseMap, g.detectPortrait())
    g.rebuildSplines()

    this.active = true
    this.ended = false
    this.won = false
    this.mapId = baseMap.id
    this.time = 0
    this.score = 0
    this.distancePct = 0
    this.nearMisses = 0
    this.rewards = null
    this.steerX = 0
    this.steerY = 0
    this.joy = null
    this.keys = { up: false, down: false, left: false, right: false }
    this.hazards = []
    this.bolts = []
    this.crowd = []
    this.turrets = []

    g.state = 'escape'
    g.paused = false
    g.speed = 1

    const keep = g.map?.keepPos || [g.worldW * 0.5, g.worldH - 120]
    this.keepPos = [keep[0], keep[1]]

    // Pick a spawn gate far from the Keep as start point
    let startEdge = g.graphEdges?.[0]
    let bestStartDist = -1
    for (const sid of g.spawnEdgeIds || []) {
      const ed = g.edgeById?.get(sid)
      if (!ed || !ed.spline?.length) continue
      const p0 = ed.spline[Math.min(ed.spline.length - 1, 6)]
      const d = Math.hypot(p0.x - keep[0], p0.y - keep[1])
      if (d > bestStartDist) { bestStartDist = d; startEdge = ed }
    }
    const startSample = startEdge?.spline?.[Math.min((startEdge.spline.length || 1) - 1, 10)] || { x: g.worldW * 0.2, y: 160 }
    const sx = clamp(startSample.x, 70, g.worldW - 70)
    const sy = clamp(startSample.y, 110, g.worldH - 160)
    this.startDist = Math.max(300, Math.hypot(sx - keep[0], sy - keep[1]))

    this.player = {
      x: sx,
      y: sy,
      vx: 0,
      vy: 0,
      hp: 3,
      maxHp: 3,
      invuln: 1.2,
      slowUntil: 0,
      angle: Math.atan2(keep[1] - sy, keep[0] - sx),
    }

    const scene = g.scene
    if (scene) {
      this.gfx = scene.add.graphics().setDepth(11)
      const texKey = scene.textures.exists(`enemy_patch_${baseMap.id}`) ? `enemy_patch_${baseMap.id}` : 'enemy_patch'
      this.playerSprite = scene.add.image(sx, sy, texKey, 0)
        .setDepth(11.2)
        .setScale(0.46)
        .setTint(0xffe066)
      this._placeDefenseTurrets()
      this._spawnCrowd()
      const cam = scene.cameras.main
      const z = clamp(g.idealStartZoom() * 1.15, g.minZoom(), 1.35)
      cam.setZoom(z)
      cam.centerOn(sx, sy + 120)
      g.clampCamera()
      g.spawnExitGlow()
    }

    g.ui.hideScreens()
    g.ui.hidePause()
    g.ui.showEscapeHUD?.(this.snapshot())
    g.sound.startMusic('battle')
    g.sound.play('horn', { volume: 0.9 })
  }

  _placeDefenseTurrets() {
    const g = this.game
    const scene = g.scene
    if (!scene) return
    const spots = []
    for (let y = 300; y < g.worldH - 260 && spots.length < 36; y += 84) {
      for (let x = 90; x < g.worldW - 90 && spots.length < 36; x += 84) {
        if (g.mesaClearanceAt(x, y) < 24) continue
        if (Math.hypot(x - this.keepPos[0], y - this.keepPos[1]) < 130) continue
        const near = g.nearestRoutePoint(x, y)
        if (near.d > 220) continue
        if (spots.some(s => Math.hypot(s.x - x, s.y - y) < 185)) continue
        spots.push({ x, y, near })
      }
    }
    // Spread turrets evenly from upper to lower map
    spots.sort((a, b) => a.y - b.y)
    const count = Math.min(ESCAPE_TURRET_KINDS.length, spots.length)
    for (let i = 0; i < count; i++) {
      const pickIdx = Math.floor((i + 0.5) * (spots.length / count))
      const sp = spots[clamp(pickIdx, 0, spots.length - 1)]
      const wid = ESCAPE_TURRET_KINDS[i % ESCAPE_TURRET_KINDS.length]
      const w = WEAPONS.find(x => x.id === wid) || WEAPONS[0]
      const ang = Math.atan2(sp.near.y - sp.y, sp.near.x - sp.x)
      const sprite = scene.add.image(sp.x, sp.y, `turret_${w.id}`)
        .setDepth(6)
        .setRotation((w.aimMode === 'aura') ? 0 : ang)
        .setScale(0.76)
      g.turretLayer.add(sprite)
      this.turrets.push({
        weapon: w,
        x: sp.x,
        y: sp.y,
        angle: ang,
        sprite,
        range: Math.min(360, (w.range || 320) * 0.92),
        cd: 1.0 + i * 0.35,
        interval: w.kind === 'shell' || w.kind === 'mortar' ? 2.25 : w.kind === 'frost' ? 2.8 : w.kind === 'zap' ? 2.5 : 1.55,
      })
    }
  }

  _spawnCrowd() {
    const g = this.game
    const scene = g.scene
    if (!scene || !g.graphEdges?.length) return
    const texKey = scene.textures.exists(`enemy_patch_${this.mapId}`) ? `enemy_patch_${this.mapId}` : 'enemy_patch'
    for (let i = 0; i < 120; i++) {
      const edge = g.graphEdges[i % g.graphEdges.length]
      if (!edge || !edge.spline?.length) continue
      const s = Math.random() * (edge.length || 100)
      const lane = (Math.random() - 0.5) * 0.72
      const pos = this._sampleEdge(edge, s, lane)
      const sprite = g.acquireEnemySprite(texKey, pos.x, pos.y)
      sprite.setScale(0.27).setAlpha(0.78).setTint(0xffffff)
      this.crowd.push({ edge, s, lane, speed: 95 + Math.random() * 45, sprite })
    }
  }

  _sampleEdge(edge, s, lane = 0) {
    const sp = edge.spline
    if (!sp || !sp.length) return { x: 540, y: 200 }
    const idx = clamp(Math.floor((s / Math.max(1, edge.length)) * (sp.length - 1)), 0, sp.length - 1)
    const pt = sp[idx]
    const off = lane * ((pt.halfW || 52) - 10)
    return { x: pt.x + (pt.nx || 0) * off, y: pt.y + (pt.ny || 0) * off }
  }

  setSteer(dx, dy) {
    const mag = Math.hypot(dx, dy)
    if (mag < 0.05) {
      this.steerX = 0
      this.steerY = 0
    } else {
      const cap = Math.min(1, mag)
      this.steerX = (dx / mag) * cap
      this.steerY = (dy / mag) * cap
    }
  }

  onPointerDown(p) {
    if (!this.active || this.ended) return
    this.joy = { ox: p.x, oy: p.y, cx: p.x, cy: p.y, pointerId: p.id }
    // Also steer immediately toward tapped world point for intuitive 1-finger drag
    if (this.player) {
      const dx = p.worldX - this.player.x
      const dy = p.worldY - this.player.y
      if (Math.hypot(dx, dy) > 22) this.setSteer(dx, dy)
    }
  }

  onPointerMove(p) {
    if (!this.active || this.ended || !this.joy || p.id !== this.joy.pointerId) return
    this.joy.cx = p.x
    this.joy.cy = p.y
    const dx = p.x - this.joy.ox
    const dy = p.y - this.joy.oy
    const dist = Math.hypot(dx, dy)
    if (dist > 10) {
      const norm = Math.min(1, dist / 52)
      this.steerX = (dx / dist) * norm
      this.steerY = (dy / dist) * norm
    } else {
      this.steerX = 0
      this.steerY = 0
    }
  }

  onPointerUp(p) {
    if (this.joy && p.id === this.joy.pointerId) {
      this.joy = null
      this.steerX = 0
      this.steerY = 0
    }
  }

  onKey(key, down) {
    if (!this.active) return
    const k = String(key || '').toLowerCase()
    if (k === 'w' || k === 'arrowup') this.keys.up = down
    else if (k === 's' || k === 'arrowdown') this.keys.down = down
    else if (k === 'a' || k === 'arrowleft') this.keys.left = down
    else if (k === 'd' || k === 'arrowright') this.keys.right = down
  }

  _tryMovePlayer(nx, ny) {
    const g = this.game
    const bx = clamp(nx, 36, g.worldW - 36)
    const by = clamp(ny, 48, g.worldH - 48)
    // Inside dark channel floor (or Keep apron)
    const nearKeep = Math.hypot(bx - this.keepPos[0], by - this.keepPos[1]) < 115
    if (nearKeep || g.mesaClearanceAt(bx, by) <= 8) {
      this.player.x = bx
      this.player.y = by
      return true
    }
    return false
  }

  update(dt) {
    if (!this.active || this.ended || !this.player) return
    const g = this.game
    this.time += dt
    const p = this.player
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt)

    // Combine keyboard & touch/headless steering
    let sx = this.steerX
    let sy = this.steerY
    const kx = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0)
    const ky = (this.keys.down ? 1 : 0) - (this.keys.up ? 1 : 0)
    if (kx !== 0 || ky !== 0) {
      const km = Math.hypot(kx, ky)
      sx = kx / km
      sy = ky / km
    }

    const baseSpd = this.time < p.slowUntil ? 122 : 196
    const mvx = sx * baseSpd * dt
    const mvy = sy * baseSpd * dt
    if (Math.abs(mvx) > 0.01 || Math.abs(mvy) > 0.01) {
      p.angle = Math.atan2(mvy, mvx)
      if (!this._tryMovePlayer(p.x + mvx, p.y + mvy)) {
        // Wall-slide along channel walls cleanly
        const okX = this._tryMovePlayer(p.x + mvx, p.y)
        const okY = !okX && this._tryMovePlayer(p.x, p.y + mvy)
        if (!okX && !okY) {
          // Pull gently toward nearest spline centerline so player never gets wedged
          const near = g.nearestRoutePoint(p.x, p.y)
          const dx = near.x - p.x
          const dy = near.y - p.y
          const d = Math.hypot(dx, dy)
          if (d > 2) {
            p.x += (dx / d) * Math.min(d, 75 * dt)
            p.y += (dy / d) * Math.min(d, 75 * dt)
          }
        }
      }
    }

    if (this.playerSprite?.active) {
      this.playerSprite.setPosition(p.x, p.y)
      const blink = p.invuln > 0 ? (Math.sin(this.time * 28) > 0 ? 0.45 : 1) : 1
      this.playerSprite.setAlpha(blink)
      this.playerSprite.setTint(this.time < p.slowUntil ? 0x8ce8ff : 0xffe066)
    }

    // Smooth camera tracking
    const cam = g.scene?.cameras?.main
    if (cam) {
      const targetY = clamp(p.y + 80, 0, g.worldH)
      const targetX = clamp(p.x, 0, g.worldW)
      cam.centerOn(
        cam.midPoint.x + (targetX - cam.midPoint.x) * Math.min(1, dt * 5),
        cam.midPoint.y + (targetY - cam.midPoint.y) * Math.min(1, dt * 5),
      )
      g.clampCamera()
    }

    // Move fellow horde goblins down the river
    for (const c of this.crowd) {
      c.s += c.speed * dt
      if (c.s >= (c.edge.length || 100)) {
        const outs = g.outgoingEdges?.get(c.edge.to) || []
        if (outs.length && c.edge.to !== 'keep') {
          c.edge = outs[Math.floor(Math.random() * outs.length)]
          c.s = 0
        } else {
          const sid = (g.spawnEdgeIds || [])[Math.floor(Math.random() * Math.max(1, (g.spawnEdgeIds || []).length))]
          c.edge = g.edgeById?.get(sid) || g.graphEdges[0]
          c.s = 0
        }
      }
      const pos = this._sampleEdge(c.edge, c.s, c.lane)
      c.sprite.setPosition(pos.x, pos.y)
    }

    // Defense turret AI targeting player/channel with fair readable telegraphs
    for (const t of this.turrets) {
      t.cd -= dt
      const dp = Math.hypot(p.x - t.x, p.y - t.y)
      if (dp <= t.range && (t.weapon.aimMode !== 'aura')) {
        t.angle = Math.atan2(p.y - t.y, p.x - t.x)
        t.sprite.setRotation(t.angle)
      }
      if (t.cd > 0) continue
      if (dp > t.range * 1.08) { t.cd = 0.25; continue }
      t.cd = t.interval * (0.88 + Math.random() * 0.24)
      const kind = t.weapon.kind
      if (kind === 'shell' || kind === 'mortar') {
        const tx = clamp(p.x + sx * 48 + (Math.random() - 0.5) * 32, 48, g.worldW - 48)
        const ty = clamp(p.y + sy * 48 + (Math.random() - 0.5) * 32, 48, g.worldH - 48)
        this.hazards.push({
          kind: 'blast', x: tx, y: ty,
          radius: kind === 'mortar' ? 84 : 70,
          timer: 0.95, maxTimer: 0.95, color: 0xe85a38,
        })
      } else if (kind === 'frost') {
        this.hazards.push({
          kind: 'frost', x: t.x, y: t.y,
          radius: Math.min(185, t.range * 0.72),
          timer: 0.80, maxTimer: 0.80, color: 0x62d2f0,
        })
      } else if (kind === 'zap') {
        this.hazards.push({
          kind: 'zap', x: p.x, y: p.y,
          radius: 60,
          timer: 0.85, maxTimer: 0.85, color: 0xb886f2,
        })
      } else {
        // Ballista bolt
        const ang = Math.atan2(p.y - t.y, p.x - t.x)
        const spd = 390
        this.bolts.push({
          x: t.x + Math.cos(ang) * 18,
          y: t.y + Math.sin(ang) * 18,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          ang,
          life: 1.5,
          nearMissed: false,
        })
        g.playAt('arrow', t.x, { volume: 0.35 })
      }
    }

    // Update telegraphed hazards
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i]
      h.timer -= dt
      if (h.timer <= 0) {
        const d = Math.hypot(p.x - h.x, p.y - h.y)
        if (h.kind === 'frost') {
          g.addRing(h.x, h.y, h.radius, 0x80e0ff, 0.35, 3.5)
          if (d <= h.radius) {
            p.slowUntil = Math.max(p.slowUntil, this.time + 1.8)
            g.floatText(p.x, p.y - 22, 'CHILLED!', '#8ce8ff')
          }
        } else {
          g.addRing(h.x, h.y, h.radius, h.color, 0.38, 4)
          g.burst(h.x, h.y, h.color, 10, 120)
          g.playAt(h.kind === 'zap' ? 'zap' : 'explosion', h.x, { volume: 0.5 })
          if (d <= h.radius) {
            this.hitPlayer(1)
          } else if (d <= h.radius + 48) {
            this._awardNearMiss()
          }
        }
        this.hazards.splice(i, 1)
      }
    }

    // Update flying bolts
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i]
      b.x += b.vx * dt
      b.y += b.vy * dt
      b.life -= dt
      const d = Math.hypot(p.x - b.x, p.y - b.y)
      if (d < 20) {
        this.bolts.splice(i, 1)
        this.hitPlayer(1)
        continue
      }
      if (!b.nearMissed && d < 46) {
        b.nearMissed = true
        this._awardNearMiss()
      }
      if (b.life <= 0 || b.x < 0 || b.y < 0 || b.x > g.worldW || b.y > g.worldH) {
        this.bolts.splice(i, 1)
      }
    }

    // Progress & score
    const curDist = Math.hypot(p.x - this.keepPos[0], p.y - this.keepPos[1])
    const pct = clamp(Math.round((1 - curDist / this.startDist) * 100), 0, 100)
    if (pct > this.distancePct) this.distancePct = pct
    this.score = Math.round(this.distancePct * 5 + this.time * 4 + this.nearMisses * 25)

    // Check victory (reached Keep!)
    if (curDist <= 84) {
      this.distancePct = 100
      this.finish(true)
      return
    }

    this._drawOverlay()
    g.updateEffects(dt)
    g.updateEnvironment(dt)

    this.hudTimer -= dt
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.1
      g.ui.updateEscapeHUD?.(this.snapshot())
    }
  }

  _awardNearMiss() {
    if (this.ended || !this.player) return
    this.nearMisses++
    this.game.floatText(this.player.x, this.player.y - 26, 'NEAR MISS! +25', '#8fe87a')
    this.game.sound.play('coin', { volume: 0.45 })
  }

  hitPlayer(dmg = 1, force = false) {
    if (!this.active || this.ended || !this.player) return false
    if (!force && this.player.invuln > 0) return false
    const g = this.game
    this.player.hp = Math.max(0, this.player.hp - Math.max(1, Math.round(dmg)))
    this.player.invuln = 1.15
    g.shake(150, 0.005)
    g.vibrateKeepHit?.()
    g.burst(this.player.x, this.player.y, 0xef5842, 12, 140)
    g.floatText(this.player.x, this.player.y - 28, '-1 HEART!', '#ff7660')
    g.sound.play('leak')
    g.ui.updateEscapeHUD?.(this.snapshot())
    if (this.player.hp <= 0) {
      this.finish(false)
    }
    return true
  }

  finish(won) {
    if (this.ended) return
    const g = this.game
    this.ended = true
    this.won = !!won
    this.steerX = 0
    this.steerY = 0
    this.joy = null
    const winBonus = this.won ? 200 : 0
    this.score = Math.round(this.distancePct * 5 + this.time * 4 + this.nearMisses * 25 + winBonus)
    const gems = this.won ? 8 : Math.min(4, Math.max(1, Math.floor(this.score / 110)))
    const fangs = Math.max(6, Math.round(this.score / 22))
    const bonusCoins = Math.max(15, Math.round(this.score / 8))
    this.rewards = { gems, fangs, bonusCoins }

    g.save.gems = (g.save.gems || 0) + gems
    g.save.meta = (g.save.meta || 0) + fangs
    g.save.bonusRunCoins = (g.save.bonusRunCoins || 0) + bonusCoins
    g.save.achStats = g.save.achStats || {}
    if (this.won) g.save.achStats.escapeWins = (g.save.achStats.escapeWins || 0) + 1
    if (this.score > (g.save.achStats.escapeBestScore || 0)) {
      g.save.achStats.escapeBestScore = this.score
    }
    g.save.funModes = g.save.funModes || {}
    const fe = g.save.funModes.escape || { bestScore: 0, wins: 0 }
    if (this.won) fe.wins = (fe.wins || 0) + 1
    if (this.score > (fe.bestScore || 0)) fe.bestScore = this.score
    g.save.funModes.escape = fe
    storeSave(g.save)
    g.checkAchievements?.()
    g.sound.play(this.won ? 'victory' : 'defeat')
    g.sound.startMusic('menu')
    g.ui.showEscapeResult?.(this.snapshot())
  }

  _drawOverlay() {
    const gr = this.gfx
    if (!gr || !this.player) return
    gr.clear()

    // Goal beacon ring around Keep
    const pulse = 1 + Math.sin(this.time * 5) * 0.1
    gr.lineStyle(4, 0x7ee06a, 0.85)
    gr.strokeCircle(this.keepPos[0], this.keepPos[1], 76 * pulse)
    gr.lineStyle(2, 0xf2e4a8, 0.65)
    gr.strokeCircle(this.keepPos[0], this.keepPos[1], 54)

    // Telegraphed hazard zones
    for (const h of this.hazards) {
      const prog = clamp(1 - h.timer / Math.max(0.05, h.maxTimer), 0, 1)
      gr.fillStyle(h.color, 0.14 + prog * 0.22)
      gr.fillCircle(h.x, h.y, h.radius)
      gr.lineStyle(3, h.color, 0.92)
      gr.strokeCircle(h.x, h.y, h.radius)
      gr.lineStyle(2, 0xfff0d0, 0.78)
      gr.strokeCircle(h.x, h.y, Math.max(6, h.radius * prog))
    }

    // Flying bolts
    for (const b of this.bolts) {
      const tx = b.x - Math.cos(b.ang) * 18
      const ty = b.y - Math.sin(b.ang) * 18
      gr.lineStyle(5, 0x120e0a, 0.9)
      gr.beginPath(); gr.moveTo(tx, ty); gr.lineTo(b.x, b.y); gr.strokePath()
      gr.lineStyle(2.6, 0xffe48c, 1)
      gr.beginPath(); gr.moveTo(tx, ty); gr.lineTo(b.x, b.y); gr.strokePath()
    }

    // Highlighted Player Goblin halo + heading arrow
    const p = this.player
    const haloR = 22 + Math.sin(this.time * 8) * 2.5
    gr.fillStyle(0xf2c84b, 0.22)
    gr.fillCircle(p.x, p.y, haloR)
    gr.lineStyle(3.2, 0x120e0a, 0.95)
    gr.strokeCircle(p.x, p.y, haloR + 1.5)
    gr.lineStyle(2.6, 0xffdf5c, 1)
    gr.strokeCircle(p.x, p.y, haloR)
    // Heading arrow pointing direction of movement
    const ax = p.x + Math.cos(p.angle) * (haloR + 11)
    const ay = p.y + Math.sin(p.angle) * (haloR + 11)
    const lx = p.x + Math.cos(p.angle + 0.45) * (haloR + 2)
    const ly = p.y + Math.sin(p.angle + 0.45) * (haloR + 2)
    const rx = p.x + Math.cos(p.angle - 0.45) * (haloR + 2)
    const ry = p.y + Math.sin(p.angle - 0.45) * (haloR + 2)
    gr.fillStyle(0xffdf5c, 1)
    gr.fillTriangle(ax, ay, lx, ly, rx, ry)
  }

  cleanup() {
    this.active = false
    this.ended = false
    this.won = false
    this.joy = null
    this.steerX = 0
    this.steerY = 0
    this.hazards = []
    this.bolts = []
    if (this.gfx) { this.gfx.destroy(); this.gfx = null }
    if (this.playerSprite) { this.playerSprite.destroy(); this.playerSprite = null }
    for (const c of this.crowd) this.game.releaseEnemySprite?.(c.sprite)
    this.crowd = []
    for (const t of this.turrets) t.sprite?.destroy?.()
    this.turrets = []
    this.player = null
  }

  snapshot() {
    return {
      active: this.active,
      ended: this.ended,
      won: this.won,
      mapId: this.mapId,
      hp: this.player?.hp ?? 0,
      maxHp: this.player?.maxHp ?? 3,
      x: Math.round(this.player?.x ?? 0),
      y: Math.round(this.player?.y ?? 0),
      progressPct: this.distancePct,
      score: this.score,
      nearMisses: this.nearMisses,
      survivalSec: Math.round(this.time * 10) / 10,
      hazards: this.hazards.length + this.bolts.length,
      rewards: this.rewards ? { ...this.rewards } : null,
    }
  }
}
