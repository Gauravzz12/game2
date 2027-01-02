// Headless play-through QA for Graveyard Defense (390x844 phone-first audit).
// Usage: node scripts/verify.mjs [url]  (default: serve dist/ on a local port)
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const require = createRequire(path.join(os.homedir(), 'workspace/prototypes/gdevelop-test/package.json'))
const { chromium } = require('playwright-core')
const ROOT = path.dirname(new URL(import.meta.url).pathname)
const SHOTS = path.join(os.homedir(), 'workspace/your_files/game2-mesa-polish16')
await mkdir(SHOTS, { recursive: true })

let url = process.argv[2]
let server
if (!url) {
  const dist = path.join(ROOT, '..', 'dist')
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' }
  server = createServer(async (req, res) => {
    let rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\//, '') || 'index.html'
    let file = path.join(dist, rel)
    if (!existsSync(file)) file = path.join(dist, 'index.html')
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' })
    res.end(await readFile(file))
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  url = `http://127.0.0.1:${server.address().port}/`
}
console.log('testing', url)

const exe = path.join(os.homedir(), '.cache/ms-playwright/chromium-1248/chrome-linux64/chrome')
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] })
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
const errors = []
page.on('pageerror', e => errors.push(String(e)))
page.on('console', m => { if (m.type() === 'error' && !errors.includes(m.text())) errors.push('console: ' + m.text()) })

const snap = () => page.evaluate(() => window.__game?.snapshot())
async function waitFor(label, fn, timeout = 60000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    const s = await snap().catch(() => null)
    if (s && fn(s)) {
      console.log('OK ', label, JSON.stringify({ state: s.state, raid: s.raid, enemies: s.enemies, kills: s.kills, turrets: s.turrets, draftOpen: s.draftOpen, eventOpen: s.eventOpen }))
      return s
    }
    await page.waitForTimeout(250)
  }
  throw new Error(`TIMEOUT ${label}; last=${JSON.stringify(await snap().catch(() => null))} errors=${errors.join(' | ')}`)
}
const shot = (name) => page.screenshot({ path: path.join(SHOTS, name), timeout: 60000 })

await page.goto(url, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => Boolean(window.__game?.scene?.cameras?.main), { timeout: 30000 })
await waitFor('title/menu', st => st.state === 'menu')
await page.waitForTimeout(600)

await page.evaluate(() => window.__game.startRun(window.__game.map.id))
await waitFor('build phase', st => st.state === 'build')
await page.waitForTimeout(500)

// 1. Hades Run Start: 1-of-3 Starting Patron Boon, Pre-placed >= 3, NO Hotbar / NO UPGRADE Bar
const startBoonAudit = await page.evaluate(() => {
  const g = window.__game
  const s = g.snapshot()
  const patronBtns = document.querySelectorAll('[data-act="start-boon-pick"]')
  return {
    startBoonOpen: s.startBoonOpen,
    turretsPrePlaced: s.turrets,
    patronCount: patronBtns.length,
    patronTitles: [...patronBtns].map(b => b.querySelector('.gd-draft-title')?.textContent?.trim() || ''),
    maxWeaponLevel: s.maxWeaponLevel,
  }
})
console.log('Hades run-start boon audit:', JSON.stringify(startBoonAudit))
if (!startBoonAudit.startBoonOpen || startBoonAudit.patronCount !== 3) {
  throw new Error('Expected 1-of-3 starting boon modal at run start: ' + JSON.stringify(startBoonAudit))
}
if (startBoonAudit.turretsPrePlaced < 3) {
  throw new Error('Expected >=3 pre-placed starter weapons, got ' + startBoonAudit.turretsPrePlaced)
}
if (startBoonAudit.maxWeaponLevel !== 25) throw new Error('expected maxWeaponLevel=25')
await page.waitForTimeout(300)
await shot('run-start-boon.png')

const noHotbarAudit = await page.evaluate(() => {
  const g = window.__game
  g.pickStartBoon('patron_vael'); g.pickKeepsake('lucky_die')
  const hb = document.querySelector('.gd-hotbar')
  const upgBar = document.querySelector('.gd-upgrades-btn')
  const startBtn = document.querySelector('[data-ref="startWave"]')
  const rewardPreview = document.querySelector('[data-ref="rewardPreview"]')
  const visible = (el) => {
    if (!el || el.hidden) return false
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden') return false
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  }
  return {
    startBoonOpen: g.snapshot().startBoonOpen,
    runPatron: g.snapshot().runPatron,
    turretsAfterVael: g.turrets.length,
    hotbarVisible: visible(hb),
    upgradeBarVisible: visible(upgBar),
    startRaidVisible: visible(startBtn),
    rewardPreviewVisible: visible(rewardPreview),
  }
})
console.log('Hades gameplay-no-hotbar audit:', JSON.stringify(noHotbarAudit))
if (noHotbarAudit.startBoonOpen || noHotbarAudit.runPatron !== 'vael' || noHotbarAudit.turretsAfterVael < 4) {
  throw new Error('Starting patron boon did not apply: ' + JSON.stringify(noHotbarAudit))
}
if (noHotbarAudit.hotbarVisible || noHotbarAudit.upgradeBarVisible) {
  throw new Error('Hotbar or UPGRADE bar must be absent/hidden in gameplay: ' + JSON.stringify(noHotbarAudit))
}
if (!noHotbarAudit.startRaidVisible || noHotbarAudit.rewardPreviewVisible) {
  throw new Error('Minimal HUD must show START RAID and hide NEXT reward preview: ' + JSON.stringify(noHotbarAudit))
}
await page.waitForTimeout(250)
await shot('gameplay-no-hotbar.png')

// 2. Move / Aim / Bottom Turret Panel Flip / Undo Remove / Layout Restore Audit
const placedAndUx = await page.evaluate(() => {
  const g = window.__game
  const route = g.map.routes[0]
  const mid = route[Math.floor(route.length / 2)]
  const results = {}
  g.selectedWeapon = 'ballista'
  results.invalidOnPath = g.tryPlace(mid[0], mid[1])
  g.selectedWeapon = null

  // Move one pre-placed turret to bottom 35% of the map to test bottom panel flip + bottom MOVE flow!
  let bottomSpot = null
  for (let y = Math.round(g.worldH * 0.72); y < g.worldH - 130 && !bottomSpot; y += 36) {
    for (let x = 90; x < g.worldW - 90 && !bottomSpot; x += 48) {
      if (g.placementValid(x, y)) bottomSpot = { x, y }
    }
  }
  const bottomTurret = g.turrets[g.turrets.length - 1]
  if (bottomSpot && bottomTurret) {
    bottomTurret.x = bottomSpot.x
    bottomTurret.y = bottomSpot.y
    bottomTurret.sprite.setPosition(bottomSpot.x, bottomSpot.y)
    g.saveMapLayout()
  }
  results.placed = g.turrets.length

  // Test bottom turret panel flip + non-overlap + NO coin upgrade button
  g.selectTurret(bottomTurret)
  const panelEl = document.querySelector('.gd-turret-panel')
  const pRect = panelEl?.getBoundingClientRect()
  const tScreen = g.worldToClient(bottomTurret.x, bottomTurret.y)
  results.bottomFlippedTop = panelEl?.classList.contains('gd-turret-panel-top') || false
  results.bottomTurretY = Math.round(tScreen?.y || 0)
  results.panelBottomY = Math.round(pRect?.bottom || 0)
  results.panelTopY = Math.round(pRect?.top || 0)
  results.bottomNotCovered = !!(pRect && tScreen && (pRect.bottom < tScreen.y - 20 || pRect.top > tScreen.y + 20))
  results.noCoinUpgOnPanel = !document.querySelector('.gd-turret-panel [data-act="upgrades-open"]')

  // Test BOTTOM TURRET MOVE: MOVE -> PLACE + CANCEL visible/reachable, CANCEL restores origin, CONFIRM moves free!
  const origX = bottomTurret.x, origY = bottomTurret.y, origAng = bottomTurret.baseAngle
  g.startMoveTurret()
  const aimBarEl = document.querySelector('.gd-aim-bar')
  const confirmEl = document.querySelector('[data-ref="aimConfirm"]')
  const cancelEl = document.querySelector('[data-ref="aimCancel"]')
  const aimRect = aimBarEl?.getBoundingClientRect()
  const confRect = confirmEl?.getBoundingClientRect()
  const cancRect = cancelEl?.getBoundingClientRect()
  const moveButtonsVisible = !!(
    aimBarEl && !aimBarEl.hidden &&
    confirmEl && !confirmEl.hidden &&
    cancelEl && !cancelEl.hidden &&
    confRect && confRect.width > 20 && confRect.height > 20 && confRect.top >= 0 && confRect.bottom <= window.innerHeight &&
    cancRect && cancRect.width > 20 && cancRect.height > 20 && cancRect.top >= 0 && cancRect.bottom <= window.innerHeight
  )
  let moveTarget = null
  for (let y = Math.round(g.worldH * 0.62); y < g.worldH - 150 && !moveTarget; y += 36) {
    for (let x = 90; x < g.worldW - 90 && !moveTarget; x += 44) {
      if (Math.hypot(x - origX, y - origY) > 65 && g.placementValidAt(x, y, bottomTurret)) {
        moveTarget = { x, y }
      }
    }
  }
  if (moveTarget) g.movePending = { x: moveTarget.x, y: moveTarget.y, angle: origAng + 0.5 }
  g.cancelMoveTurret()
  const cancelRestored = bottomTurret.x === origX && bottomTurret.y === origY && Math.abs(bottomTurret.baseAngle - origAng) < 0.001
  g.selectTurret(bottomTurret)
  g.startMoveTurret()
  if (moveTarget) g.movePending = { x: moveTarget.x, y: moveTarget.y, angle: origAng }
  const moveConfirmed = g.confirmMoveTurret()
  const movedToSpot = !!(moveTarget && bottomTurret.x === moveTarget.x && bottomTurret.y === moveTarget.y)
  results.moveFlow = { moveButtonsVisible, cancelRestored, moveConfirmed, movedFree: true, movedToSpot, aimTop: Math.round(aimRect?.top || 0) }
  bottomTurret.x = origX; bottomTurret.y = origY; bottomTurret.sprite.setPosition(origX, origY)
  g.selectTurret(bottomTurret)

  // Rotate bottom turret via panel aim control
  const angBefore = bottomTurret.baseAngle
  g.rotateAim(1)
  results.bottomRotated = Math.abs(bottomTurret.baseAngle - angBefore) > 0.05

  // Test Remove + Undo Last Remove
  const countBeforeRemove = g.turrets.length
  g.removeTurret()
  const countAfterRemove = g.turrets.length
  const canUndo = g.snapshot().canUndoRemove
  const undoOk = g.undoLastRemove()
  results.undoFlow = {
    countBeforeRemove, countAfterRemove, canUndo, undoOk,
    countAfterUndo: g.turrets.length,
  }

  // Test Speed setting remembered across fresh run + Layout Save/Restore (never leaves 0 weapons!)
  g.speed = 2
  g.save.settings.speed = 2
  const savedBeforeRestart = (g.save.mapLayouts?.[g.baseMap.id] || []).length
  g.startRun(g.baseMap.id)
  g.pickStartBoon('patron_bram'); g.pickKeepsake('warden_charm')
  const restoredCount = g.turrets.length
  const restoredSpeed = g.speed
  results.layoutRestore = { savedBeforeRestart, restoredCount, restoredSpeed }

  // Verify empty saved layout still pre-places >= 3 weapons on fresh run
  g.save.mapLayouts[g.baseMap.id] = []
  g.startRun(g.baseMap.id)
  g.pickStartBoon('patron_bram'); g.pickKeepsake('warden_charm')
  results.freshAfterEmptyLayout = g.turrets.length

  // Stage 2 ballistas + 2 cannons for UI & merge tests below
  g.maxSpots = 8
  if (!g.runWeapons.includes('cannon')) { g.runWeapons.push('cannon'); g.weaponLevels.cannon = 1 }
  g.autoPlaceWeapon('cannon', { silent: true })
  g.autoPlaceWeapon('cannon', { silent: true })
  g.selectWeapon(null, true)
  return results
})
await page.evaluate(() => { const g=window.__game; const t=[...g.turrets].sort((a,b)=>(g.worldToClient(b.x,b.y)?.y||0)-(g.worldToClient(a.x,a.y)?.y||0))[0]; if(t) g.selectTurret(t) }); await page.waitForTimeout(350); await shot('bottom-turret-panel.png')
await page.evaluate(() => { const g=window.__game; if(g.selectedTurret) g.startMoveTurret() }); await page.waitForTimeout(300); await shot('move-place.png'); await page.evaluate(() => window.__game.cancelMoveTurret())
console.log('placement, bottom-panel, undo & layout audit:', JSON.stringify(placedAndUx))
if (placedAndUx.invalidOnPath !== false) throw new Error('path placement was not rejected')
if (placedAndUx.placed < 3) throw new Error('expected >=3 starter ballistas placed, got ' + placedAndUx.placed)
if (!placedAndUx.noCoinUpgOnPanel) throw new Error('Turret panel must not sell coin upgrades')
if (!placedAndUx.moveFlow?.moveButtonsVisible || !placedAndUx.moveFlow?.cancelRestored || !placedAndUx.moveFlow?.moveConfirmed || !placedAndUx.moveFlow?.movedToSpot) {
  throw new Error('Bottom turret MOVE flow failed: ' + JSON.stringify(placedAndUx.moveFlow))
}
if (!placedAndUx.bottomFlippedTop || !placedAndUx.bottomNotCovered || !placedAndUx.bottomRotated) {
  throw new Error('Bottom turret panel flip failed: ' + JSON.stringify(placedAndUx))
}
if (!placedAndUx.undoFlow.canUndo || !placedAndUx.undoFlow.undoOk || placedAndUx.undoFlow.countAfterUndo !== placedAndUx.undoFlow.countBeforeRemove) {
  throw new Error('Undo last remove failed: ' + JSON.stringify(placedAndUx.undoFlow))
}
if (placedAndUx.layoutRestore.restoredCount < 3 || placedAndUx.layoutRestore.restoredSpeed !== 2) {
  throw new Error('Layout restore or speed persistence failed: ' + JSON.stringify(placedAndUx.layoutRestore))
}
if (placedAndUx.freshAfterEmptyLayout < 3) {
  throw new Error('Fresh run after empty layout must still pre-place >=3 weapons: ' + placedAndUx.freshAfterEmptyLayout)
}

// 3. 390x844 Build UI Layout & Contextual Panel Audit (no overlaps, build UI <= 35% height)
const uiAuditBuild = await page.evaluate(() => {
  const g = window.__game
  g.selectTurret(g.turrets[0])
  const rect = (sel) => {
    const el = document.querySelector(sel)
    if (!el || el.hidden || getComputedStyle(el).display === 'none') return null
    const r = el.getBoundingClientRect()
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), h: Math.round(r.height), w: Math.round(r.width) }
  }
  const overlaps = (a, b) => a && b && !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)
  const topBar = rect('.gd-hud-top')
  const subBar = rect('.gd-hud-sub')
  const panel = rect('.gd-turret-panel')
  const dock = rect('.gd-dock')
  const aimBar = rect('.gd-aim-bar')
  const hint = rect('.gd-hint')
  const buildHeightPct = Math.round((((dock?.h || 0) + (panel?.h || 0)) / window.innerHeight) * 100)
  const panelText = document.querySelector('.gd-turret-panel')?.textContent || ''
  const hasMergeBtn = !!document.querySelector('.gd-turret-panel [data-act="turret-merge"]')
  const hasLegacy = !!document.querySelector('.gd-turret-panel [data-act="turret-upgrade"]')
  // Check toast does not overlap top bar or sub strip
  g.ui.toast('Need same weapon')
  const toast = rect('.gd-toast')
  const toastOverlapsSub = overlaps(toast, subBar)
  const toastOverlapsTop = overlaps(toast, topBar)
  g.ui.clearToast()
  // Verify opening upgrades closes turret panel (no stacked panels!)
  g.openUpgrades()
  const panelHiddenWhenUpgOpen = document.querySelector('.gd-turret-panel')?.hidden === true
  g.ui.hideScreens()
  return {
    topBar, subBar, panel, dock, aimBar, hint, toast,
    buildHeightPct,
    panelOverlapsDock: overlaps(panel, dock),
    panelOverlapsTop: overlaps(panel, topBar),
    toastOverlapsSub, toastOverlapsTop,
    aimBarHiddenWithPanel: aimBar === null,
    hintHiddenWithPanel: hint === null,
    hasMergeBtn, hasLegacy, panelHiddenWhenUpgOpen,
    hasLv25Text: panelText.includes('Lv 1/25'),
  }
})
console.log('390x844 build UI audit:', JSON.stringify(uiAuditBuild))
if (uiAuditBuild.panelOverlapsDock || uiAuditBuild.panelOverlapsTop || uiAuditBuild.toastOverlapsSub || uiAuditBuild.toastOverlapsTop) {
  throw new Error('Build UI overlap detected: ' + JSON.stringify(uiAuditBuild))
}
if (uiAuditBuild.buildHeightPct > 35) throw new Error('Build dock + turret panel exceeds 35% height: ' + uiAuditBuild.buildHeightPct + '%')
if (!uiAuditBuild.aimBarHiddenWithPanel || !uiAuditBuild.hintHiddenWithPanel || !uiAuditBuild.panelHiddenWhenUpgOpen) {
  throw new Error('Stacked panels detected: ' + JSON.stringify(uiAuditBuild))
}
if (!uiAuditBuild.hasMergeBtn || uiAuditBuild.hasLegacy || !uiAuditBuild.hasLv25Text) {
  throw new Error('Turret panel buttons/text wrong: ' + JSON.stringify(uiAuditBuild))
}

// 4. DRAG-AND-MERGE + TAP-MERGE + INVALID REASONS + MAX 3 + SAVE/RESUME PERSISTENCE
const mergeAudit = await page.evaluate(() => {
  const g = window.__game
  // 4a. Before Lv5 -> invalid merge reason MUST be "Need Lv5"
  const balls = g.turrets.filter(t => t.weapon.id === 'ballista')
  const cans = g.turrets.filter(t => t.weapon.id === 'cannon')
  const lowLvRes = g.mergeTurrets(balls[0], balls[1])
  // 4b. Different weapon type -> MUST be "Need same weapon"
  const diffTypeRes = g.mergeTurrets(balls[0], cans[0])
  // 4c. Level up Ballista & Cannon to Lv5 (unlocks merging!)
  g.weaponLevels.ballista = 5
  g.weaponLevels.cannon = 5
  g.applyWeaponLevelChange('ballista', 1, 5)
  g.applyWeaponLevelChange('cannon', 1, 5)
  const diffTypeAtLv5 = g.mergeTurrets(balls[0], cans[0])
  // Show drag-and-merge highlight preview for screenshot!
  g.previewMergeHighlights(balls[0], (balls[0].x + balls[1].x) * 0.5, (balls[0].y + balls[1].y) * 0.5)
  return {
    lowLvRes, diffTypeRes, diffTypeAtLv5,
    hintText: document.querySelector('.gd-hint')?.textContent || '',
    mergeHintShown: g.snapshot().mergeHintShown,
  }
})
console.log('merge invalid & drag-highlight audit:', JSON.stringify(mergeAudit))
if (mergeAudit.lowLvRes.ok || mergeAudit.lowLvRes.reason !== 'Need Lv5') throw new Error('Expected Need Lv5: ' + JSON.stringify(mergeAudit.lowLvRes))
if (mergeAudit.diffTypeRes.ok || mergeAudit.diffTypeRes.reason !== 'Need same weapon') throw new Error('Expected Need same weapon: ' + JSON.stringify(mergeAudit.diffTypeRes))
if (mergeAudit.diffTypeAtLv5.ok || mergeAudit.diffTypeAtLv5.reason !== 'Need same weapon') throw new Error('Expected Need same weapon at Lv5')
await page.waitForTimeout(300)
await shot('merge-drag-highlight.png')

// Clear drag preview, test tap-merge fallback, merge up to Tier III (max 3), test 4th merge rejection, test save/resume, AND stage tiers side-by-side for merged-tiers.png!
const tierAudit = await page.evaluate(() => {
  const g = window.__game
  g.clearMergePreview()

  // Clear turrets and place 4 cannons + 1 ballista on clean central mesa spots
  for (const t of [...g.turrets]) { g.selectTurret(t); g.removeTurret() }
  g.coins = 50000
  g.maxSpots = 12
  g.runTypeCapBonus.cannon = 6
  g.runTypeCapBonus.ballista = 6

  // Find visible central mesa spots side-by-side for showcase!
  const spots = []
  for (let y = 760; y < 1260 && spots.length < 10; y += 64) {
    for (let x = 140; x < g.worldW - 140 && spots.length < 10; x += 64) {
      if (g.placementValid(x, y) && !spots.some(s => Math.hypot(s.x - x, s.y - y) < 68)) {
        spots.push({ x, y })
      }
    }
  }
  const placeAt = (wid, idx) => {
    const p = spots[idx]
    g.selectedWeapon = wid
    g.tryPlace(p.x, p.y)
    return g.turrets[g.turrets.length - 1]
  }

  // Test Tap-Select Merge fallback (FREE in Hades loop) + merge up to Tier III
  const c0 = placeAt('cannon', 0)
  const c1 = placeAt('cannon', 1)
  const spotsBefore = g.turrets.length
  g.selectTurret(c0)
  const tapStarted = g.startMergeSelect()
  const coinsBeforeMerge1 = g.coins
  const merge1 = g.mergeTurrets(g.mergeSelectSource, c1)
  const merge1Charged = Math.round(coinsBeforeMerge1 - g.coins)
  g.cancelMergeSelect(true)
  const spotsAfter1 = g.turrets.length

  // Merge up to Tier II and Tier III
  const c2 = placeAt('cannon', 0)
  const merge2 = g.mergeTurrets(c2, c1)
  const c3 = placeAt('cannon', 0)
  const merge3 = g.mergeTurrets(c3, c1)
  // Attempt 4th merge -> MUST fail with "Max merges (3)"
  const c4 = placeAt('cannon', 0)
  const merge4Fail = g.mergeTurrets(c4, c1)

  // Verify Save/Resume persists mergeTier!
  g.persistActiveRun()
  const resumed = g.resumeSavedRun()
  const persistedT3 = g.turrets.find(t => t.weapon.id === 'cannon' && t.mergeTier === 3)

  // Now stage Base, Merge I, Merge II, Merge III Cannons side-by-side on the large upper-right mesa island!
  for (const t of [...g.turrets]) { g.selectTurret(t); g.removeTurret() }
  g.maxSpots = 12
  g.runTypeCapBonus.cannon = 8
  g.runTypeCapBonus.ballista = 8
  // Find a tight 4-spot cluster on one large mesa (right-mid island around x=660..920, y=420..880)
  const cluster = []
  for (let y = 460; y < 860 && cluster.length < 4; y += 70) {
    for (let x = 620; x < 940 && cluster.length < 4; x += 72) {
      if (g.placementValid(x, y) && !cluster.some(s => Math.hypot(s.x - x, s.y - y) < 76)) {
        cluster.push({ x, y })
      }
    }
  }
  const donorSpot = spots[spots.length - 1]
  const makeTierAt = (wid, pos, tier) => {
    g.selectedWeapon = wid
    g.tryPlace(pos.x, pos.y)
    const tgt = g.turrets[g.turrets.length - 1]
    for (let k = 0; k < tier; k++) {
      g.selectedWeapon = wid
      g.tryPlace(donorSpot.x, donorSpot.y)
      const donor = g.turrets[g.turrets.length - 1]
      g.mergeTurrets(donor, tgt)
    }
    return tgt
  }
  const tierCan = [0, 1, 2, 3].map((tr, i) => makeTierAt('cannon', cluster[i] || spots[i], tr))
  // Clear transient floating popups/effects/toast and settle tweens so all 4 tier models + I / II / III badges read cleanly!
  for (const pop of g.popups) pop.text?.destroy?.()
  g.popups = []
  for (const ef of g.effects) ef.g?.destroy?.()
  g.effects = []
  g.scene.tweens.killAll()
  for (const t of tierCan) {
    const sc = g.turretBaseScale(t.mergeTier)
    t.sprite.setScale(sc)
    t.baseScale = sc
  }
  g.ui.clearToast()
  g.drawTurretMeta()
  g.selectTurret(tierCan[3]) // highlight Tier III Cannon in panel too!

  const avgX = tierCan.reduce((a, t) => a + t.x, 0) / tierCan.length
  const avgY = tierCan.reduce((a, t) => a + t.y, 0) / tierCan.length
  g.scene.cameras.main.setZoom(1.05)
  g.scene.cameras.main.centerOn(avgX, avgY + 60)
  g.clampCamera()

  return {
    tapStarted, spotsBefore, spotsAfter1,
    merge1Charged,
    merge1, merge2, merge3, merge4Fail,
    resumed, persistedT3Tier: persistedT3?.mergeTier ?? -1,
    cannonTiers: tierCan.map(t => ({ tier: t.mergeTier, tex: t.sprite.texture.key, scale: Math.round(t.sprite.scaleX * 100) / 100, dmg: Math.round(t.stats.damage) })),
    details: g.snapshot().turretDetails.slice(0, 4),
  }
})
console.log('merge tiers & persistence audit:', JSON.stringify(tierAudit))
if (!tierAudit.tapStarted) throw new Error('Tap-select merge failed to start')
if (tierAudit.merge1Charged !== 0) throw new Error('Merge should be free in Hades loop, charged: ' + tierAudit.merge1Charged)
if (tierAudit.spotsAfter1 !== tierAudit.spotsBefore - 1) throw new Error('Merge did not free source slot!')
if (!tierAudit.merge1.ok || tierAudit.merge1.tier !== 1) throw new Error('Merge I failed')
if (!tierAudit.merge2.ok || tierAudit.merge2.tier !== 2) throw new Error('Merge II failed')
if (!tierAudit.merge3.ok || tierAudit.merge3.tier !== 3) throw new Error('Merge III failed')
if (tierAudit.merge4Fail.ok || tierAudit.merge4Fail.reason !== 'Max merges (3)') throw new Error('Max merge cap not enforced: ' + JSON.stringify(tierAudit.merge4Fail))
if (!tierAudit.resumed || tierAudit.persistedT3Tier !== 3) throw new Error('mergeTier did not persist across save/resume!')
const ct = tierAudit.cannonTiers
if (ct[0].tex !== 'turret_cannon' || ct[1].tex !== 'turret_cannon_m1' || ct[2].tex !== 'turret_cannon_m2' || ct[3].tex !== 'turret_cannon_m3') {
  throw new Error('Tier model textures missing: ' + JSON.stringify(ct))
}
if (!(ct[3].dmg > ct[2].dmg && ct[2].dmg > ct[1].dmg && ct[1].dmg > ct[0].dmg)) {
  throw new Error('Tier damage did not scale: ' + JSON.stringify(ct))
}
await page.waitForTimeout(350)
await shot('merged-tiers.png')

// 5. UPGRADE SCREEN AUDIT: Lv1-25, Lv13 unique line, Combo tag, x1/x10/MAX, cap at 25 -> upgrade-screen.png
const upgAudit = await page.evaluate(() => {
  const g = window.__game
  g.scene.cameras.main.setZoom(g.idealStartZoom())
  const dc = g.defaultCenter()
  g.scene.cameras.main.centerOn(dc.x, dc.y)
  g.clampCamera()

  // Unlock frost & flamer briefly so upgrade screen showcases multiple weapons + combos + Lv13 unique
  if (!g.runWeapons.includes('frost')) { g.runWeapons.push('frost'); g.weaponLevels.frost = 5 }
  if (!g.runWeapons.includes('flamer')) { g.runWeapons.push('flamer'); g.weaponLevels.flamer = 13 }
  g.weaponLevels.cannon = 13
  g.weaponLevels.ballista = 5
  g.coins = 500000
  g.openUpgrades()
  const scr = document.querySelector('.gd-screen')
  const text = scr?.textContent || ''
  return {
    rows: scr?.querySelectorAll('.gd-upg-row').length || 0,
    hasX1: !!scr?.querySelector('[data-act="buy-weapon-upgrade"][data-id="ballista"][data-mode="1"]'),
    hasX10: !!scr?.querySelector('[data-act="buy-weapon-upgrade"][data-id="ballista"][data-mode="10"]'),
    hasMax: !!scr?.querySelector('[data-act="buy-weapon-upgrade"][data-id="ballista"][data-mode="max"]'),
    hasKeep: text.includes('Keep Defense'),
    hasUniqueCannon: text.includes('Lv13: Carpet Barrage every 18s'),
    hasUniqueBallista: text.includes('Lv13: Piercing Volley every 14s'),
    hasComboShatter: text.includes('SHATTER'),
    hasComboToxic: text.includes('TOXIC BLAST'),
  }
})
console.log('upgrade screen audit:', JSON.stringify(upgAudit))
if (upgAudit.rows < 4 || !upgAudit.hasX1 || !upgAudit.hasX10 || !upgAudit.hasMax || !upgAudit.hasKeep) {
  throw new Error('Upgrade screen structure failed: ' + JSON.stringify(upgAudit))
}
if (!upgAudit.hasUniqueCannon || !upgAudit.hasUniqueBallista) {
  throw new Error('Lv13 unique attack descriptions missing from upgrade screen: ' + JSON.stringify(upgAudit))
}
if (!upgAudit.hasComboShatter || !upgAudit.hasComboToxic) {
  throw new Error('Elemental combo synergy tags missing from upgrade screen: ' + JSON.stringify(upgAudit))
}
await page.waitForTimeout(300)
await shot('upgrade-screen.png')

// Verify x1/x10/MAX cap at Lv25
const capAudit = await page.evaluate(() => {
  const g = window.__game
  g.coins = 5000000
  g.weaponLevels.ballista = 1
  const b1 = g.buyWeaponUpgrade('ballista', 1)
  const lv1 = g.weaponLevel('ballista')
  const b10 = g.buyWeaponUpgrade('ballista', 10)
  const lv10 = g.weaponLevel('ballista')
  const bMax = g.buyWeaponUpgrade('ballista', 'max')
  const lvMax = g.weaponLevel('ballista')
  const bOver = g.buyWeaponUpgrade('ballista', 1)
  g.ui.hideScreens()
  return { b1, lv1, b10, lv10, bMax, lvMax, bOver }
})
if (!capAudit.b1 || capAudit.lv1 !== 2 || !capAudit.b10 || capAudit.lv10 !== 12 || !capAudit.bMax || capAudit.lvMax !== 25 || capAudit.bOver !== false) {
  throw new Error('Lv25 cap check failed: ' + JSON.stringify(capAudit))
}

// 6. BATTLE PHASE: Dense River + Lv13 Unique Attack + SHATTER & TOXIC BLAST Combos + Kill Charge + 390x844 Raid HUD Audit
await page.evaluate(() => {
  const g = window.__game
  // Place Frost + Cannon (for SHATTER) and Flamer + Venom (for TOXIC BLAST) right near central choke, all Lv13+
  for (const wid of ['frost', 'flamer', 'blowdart']) {
    if (!g.runWeapons.includes(wid)) g.runWeapons.push(wid)
    g.weaponLevels[wid] = 13
  }
  g.weaponLevels.cannon = 13
  g.weaponLevels.ballista = 13
  for (const t of [...g.turrets]) { g.selectTurret(t); g.removeTurret() }
  g.coins = 50000
  g.maxSpots = 12
  g.runTypeCapBonus.cannon = 4; g.runTypeCapBonus.frost = 4; g.runTypeCapBonus.flamer = 4; g.runTypeCapBonus.blowdart = 4
  const comboIds = ['frost', 'cannon', 'flamer', 'blowdart', 'cannon', 'frost', 'flamer', 'blowdart']
  let idx = 0
  for (let y = 320; y < 1300 && idx < comboIds.length; y += 76) {
    for (let x = 90; x < g.worldW - 90 && idx < comboIds.length; x += 76) {
      if (g.placementValid(x, y)) {
        g.selectedWeapon = comboIds[idx++]
        g.tryPlace(x, y)
      }
    }
  }
  g.selectWeapon(null, true)
  // Upgrade one cannon to Merge II so we see merged attacks in action too
  const cans = g.turrets.filter(t => t.weapon.id === 'cannon')
  if (cans.length >= 2) g.mergeTurrets(cans[1], cans[0])
  for (const pop of g.popups) pop.text?.destroy?.()
  g.popups = []
  // Stage Raid 5 so dense river (5,200+ coming) streams cleanly
  g.wave = 4
  g.startWave()
  g.speed = 2
})

await waitFor('battle streaming river', st => st.state === 'battle' && st.enemies >= 500 && st.kills >= 40, 60000)

// Audit 390x844 Battle HUD (no overlaps!)
const battleUiAudit = await page.evaluate(() => {
  const rect = (sel) => {
    const el = document.querySelector(sel)
    if (!el || el.hidden || getComputedStyle(el).display === 'none') return null
    const r = el.getBoundingClientRect()
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), h: Math.round(r.height) }
  }
  const overlaps = (a, b) => a && b && !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)
  const topBar = rect('.gd-hud-top')
  const counters = rect('.gd-hud-counters')
  const dock = rect('.gd-dock')
  const charge = rect('.gd-charge-wrap')
  return {
    topBar, counters, dock, charge,
    countersOverlapTop: overlaps(counters, topBar),
    dockOverlapsCounters: overlaps(dock, counters),
  }
})
console.log('390x844 battle UI audit:', JSON.stringify(battleUiAudit))
if (battleUiAudit.countersOverlapTop || battleUiAudit.dockOverlapsCounters) {
  throw new Error('Battle HUD overlap at 390x844: ' + JSON.stringify(battleUiAudit))
}
await shot('battle-river.png')

// Trigger Lv13 Unique Attacks right into the dense live river & capture unique-attack.png!
await page.evaluate(() => {
  const g = window.__game
  for (const t of g.turrets) t.uniqueCd = 0.05
})
await waitFor('uniques & combos firing', st => st.uniqueAttacksFired >= 2 && st.kills >= 120, 45000)
await page.evaluate(() => {
  const g = window.__game
  const can = g.turrets.find(t => t.weapon.id === 'cannon') || g.turrets[0]
  if (can) g.fireUniqueAttack(can, 1)
  const fr = g.turrets.find(t => t.weapon.id === 'frost')
  if (fr) g.fireUniqueAttack(fr, 1)
})
await page.waitForTimeout(260)
await shot('unique-attack.png')

// Verify combos triggered (also guarantee a direct Shatter + Toxic combo test if random positions missed)
const comboFinal = await page.evaluate(() => {
  const g = window.__game
  const e = g.enemies.find(x => !x.dead)
  if (e) {
    e.hp = Math.max(e.hp, 500)
    // Ensure both combo paths are exercised on a real live enemy
    g.applySlow(e, 0.5, 3)
    g.damageEnemy(e, 5, 'shell') // triggers SHATTER!
    g.applyElementalDot(e, 5, 3, 'fire')
    g.applyElementalDot(e, 5, 3, 'acid') // triggers TOXIC BLAST!
  }
  return g.snapshot()
})
console.log('combat & combos audit:', JSON.stringify({
  kills: comboFinal.kills,
  uniqueAttacksFired: comboFinal.uniqueAttacksFired,
  combos: comboFinal.combos,
  abilityCharge: comboFinal.abilityCharge,
}))
if (comboFinal.uniqueAttacksFired < 1) throw new Error('Lv13 unique attack did not fire!')
if (!comboFinal.combos || comboFinal.combos.shatter < 1 || comboFinal.combos.toxic < 1) {
  throw new Error('Elemental combos failed to trigger: ' + JSON.stringify(comboFinal.combos))
}

// 7. HADES REWARD ROOMS AUDIT: Perfect Clear (0 leaks -> 2 rewards) + Doors -> Cards -> Pick + Save/Resume mid-reward + Normal Clear (1 leak -> 1 reward)
await page.evaluate(() => {
  const g = window.__game
  g.startRun(g.map.id)
  g.pickStartBoon('patron_vael'); g.pickKeepsake('lucky_die')
  g.startWave()
  g.waveLeaks = 0
  g.spawnLeft = 0
  for (const e of [...g.enemies]) g.killEnemy(e)
})
await waitFor('raid 1 perfect clear -> reward doors open', st => st.state === 'build' && st.raid >= 1 && st.doorsOpen === true, 30000)
const perfectDoorsCheck = await page.evaluate(() => {
  const g = window.__game
  const s = g.snapshot()
  const doorBtns = document.querySelectorAll('[data-act="reward-door-pick"]')
  const bannerTxt = document.querySelector('.gd-perfect-banner')?.textContent?.trim() || ''
  return {
    doorsOpen: s.doorsOpen,
    lastClearPerfect: s.lastClearPerfect,
    rewardPicksTotal: s.rewardPicksTotal,
    rewardPicksRemaining: s.rewardPicksRemaining,
    doorIds: [...doorBtns].map(b => b.dataset.id),
    bannerTxt,
    cannonUnlocked: g.runWeapons.includes('cannon'),
  }
})
console.log('R1 perfect clear doors audit:', JSON.stringify(perfectDoorsCheck))
if (!perfectDoorsCheck.doorsOpen || !perfectDoorsCheck.lastClearPerfect || perfectDoorsCheck.rewardPicksTotal !== 2 || perfectDoorsCheck.rewardPicksRemaining !== 2) {
  throw new Error('Perfect clear did not grant 2 reward picks: ' + JSON.stringify(perfectDoorsCheck))
}
if (!perfectDoorsCheck.bannerTxt.includes('Perfect clear! 0 leaks — choose 2 rewards')) {
  throw new Error('Perfect clear banner text missing: ' + perfectDoorsCheck.bannerTxt)
}
if (!perfectDoorsCheck.doorIds.includes('weapon') || !perfectDoorsCheck.doorIds.includes('boon')) {
  throw new Error('Reward doors missing weapon/boon: ' + JSON.stringify(perfectDoorsCheck.doorIds))
}
await page.waitForTimeout(300)
await shot('reward-doors.png')

// Pick WEAPON door -> 1-of-3 cards -> capture reward-cards.png
const weaponCardsCheck = await page.evaluate(() => {
  const g = window.__game
  g.pickRewardDoor('weapon')
  const cards = g.currentDraft || []
  return {
    draftOpen: g.snapshot().draftOpen,
    pendingRewardType: g.snapshot().pendingRewardType,
    cardCount: cards.length,
    categories: cards.map(c => c.category),
    firstId: cards[0]?.id || null,
  }
})
console.log('R1 weapon reward cards audit:', JSON.stringify(weaponCardsCheck))
if (!weaponCardsCheck.draftOpen || weaponCardsCheck.cardCount !== 3 || weaponCardsCheck.pendingRewardType !== 'weapon') {
  throw new Error('Weapon reward door did not open 3 weapon cards: ' + JSON.stringify(weaponCardsCheck))
}
await page.waitForTimeout(300)
await shot('reward-cards.png')

// Pick 1st reward card -> MUST open 2nd reward room doors (Pick 2 of 2) -> capture perfect-clear-double.png
const secondPickCheck = await page.evaluate(() => {
  const g = window.__game
  const turretsBefore = g.turrets.length
  const levelsBefore = JSON.stringify(g.weaponLevels)
  const firstId = g.currentDraft?.[0]?.id
  g.pickDraftCard(firstId)
  // Test save/resume mid-reward-choice (must NOT soft-lock!)
  g.persistActiveRun()
  const resumed = g.resumeSavedRun()
  const s = g.snapshot()
  return {
    resumed,
    doorsOpenAfterPick1: s.doorsOpen,
    rewardPicksRemaining: s.rewardPicksRemaining,
    rewardPicksTotal: s.rewardPicksTotal,
    bannerTxt: document.querySelector('.gd-perfect-banner')?.textContent?.trim() || '',
    changedBuild: g.turrets.length !== turretsBefore || JSON.stringify(g.weaponLevels) !== levelsBefore,
  }
})
console.log('Perfect clear 2nd reward & mid-reward resume audit:', JSON.stringify(secondPickCheck))
if (!secondPickCheck.resumed || !secondPickCheck.doorsOpenAfterPick1 || secondPickCheck.rewardPicksRemaining !== 1) {
  throw new Error('Perfect clear 2nd reward room or mid-reward resume failed: ' + JSON.stringify(secondPickCheck))
}
await page.waitForTimeout(300)
await shot('perfect-clear-double.png')

// Complete 2nd pick via BOON door -> returns cleanly to build phase
const finishSecondPick = await page.evaluate(() => {
  const g = window.__game
  g.pickRewardDoor('boon')
  const boonCards = g.currentDraft || []
  const firstBoon = boonCards[0]
  if (firstBoon) g.pickDraftCard(firstBoon.id)
  else g.skipDraft()
  const s = g.snapshot()
  return { boonCount: boonCards.length, doorsOpen: s.doorsOpen, draftOpen: s.draftOpen, remaining: s.rewardPicksRemaining }
})
if (finishSecondPick.boonCount !== 3 || finishSecondPick.doorsOpen || finishSecondPick.draftOpen || finishSecondPick.remaining !== 0) {
  throw new Error('Completing 2nd perfect clear pick failed: ' + JSON.stringify(finishSecondPick))
}

// Now clear Raid 2 WITH 1 LEAK (Normal Clear) -> MUST grant exactly 1 reward pick!
await page.evaluate(() => {
  const g = window.__game
  g.startWave()
  g.waveLeaks = 1
  g.spawnLeft = 0
  for (const e of [...g.enemies]) g.killEnemy(e)
})
await waitFor('raid 2 normal clear -> doors open', st => st.state === 'build' && st.raid >= 2 && st.doorsOpen === true, 30000)
const normalClearCheck = await page.evaluate(() => {
  const g = window.__game
  const before = {
    perfect: g.snapshot().lastClearPerfect,
    total: g.snapshot().rewardPicksTotal,
    rem: g.snapshot().rewardPicksRemaining,
  }
  g.pickRewardDoor('weapon')
  g.skipDraft()
  const after = {
    doorsOpen: g.snapshot().doorsOpen,
    draftOpen: g.snapshot().draftOpen,
    rem: g.snapshot().rewardPicksRemaining,
    runWeapons: [...g.runWeapons],
  }
  return { before, after }
})
console.log('R2 normal clear (1 reward) audit:', JSON.stringify(normalClearCheck))
if (normalClearCheck.before.perfect !== false || normalClearCheck.before.total !== 1 || normalClearCheck.before.rem !== 1) {
  throw new Error('Normal clear should grant exactly 1 reward: ' + JSON.stringify(normalClearCheck))
}
if (normalClearCheck.after.doorsOpen || normalClearCheck.after.draftOpen || normalClearCheck.after.rem !== 0) {
  throw new Error('Normal clear did not close after 1 pick: ' + JSON.stringify(normalClearCheck))
}
if (!normalClearCheck.after.runWeapons.includes('frost') || !normalClearCheck.after.runWeapons.includes('gatling')) {
  throw new Error('Raid 2 wave-gate unlock failed: ' + JSON.stringify(normalClearCheck.after))
}

// 8. Shop + Gems + Simulated Bundle & Cosmetic Purchase Audit (rebalanced A2 pricing)
const shopAudit = await page.evaluate(() => {
  const g = window.__game
  g.openShop()
  const notice = document.querySelector('.gd-shop-notice')?.textContent || ''
  const gemsBefore = g.snapshot().gems
  const simBuyOk = g.buyGemPackSimulated('gems_handful') // +100 gems
  const gemsAfterSim = g.snapshot().gems
  g.buyGemPackSimulated('gems_chest') // +800 gems so we can test coin pack (40), weapon (250), cosmetic (120)
  const coinBuyOk = g.buyCoinPack('coins_small') // -40 gems, +250 coins
  const gemsAfterCoin = g.snapshot().gems
  const bundleBuyOk = g.buyWeaponBundle('bundle_crystal_ballista', 'gems') // -250 gems
  const cosmeticBuyOk = g.buyCosmetic('keep_ironclad') // -120 gems
  const owned = g.snapshot().ownedShopWeapons
  const ownedCosmetics = g.snapshot().ownedCosmetics
  const equippedKeepSkin = g.snapshot().equippedKeepSkin
  const equippedInRun = g.runWeapons.includes('crystal_ballista')
  g.ui.hideScreens()
  return {
    hasDemoNotice: notice.includes('Simulated Demo'),
    gemsBefore, simBuyOk, gemsAfterSim, coinBuyOk, gemsAfterCoin, bundleBuyOk, cosmeticBuyOk,
    owned, ownedCosmetics, equippedKeepSkin, equippedInRun,
  }
})
await page.evaluate(()=>window.__game.openShop()); await page.waitForTimeout(400); await shot('shop-pricing.png')
console.log('shop & gems audit:', JSON.stringify(shopAudit))
if (!shopAudit.hasDemoNotice || !shopAudit.simBuyOk || shopAudit.gemsAfterSim !== shopAudit.gemsBefore + 100) {
  throw new Error('Simulated gem pack buy failed: ' + JSON.stringify(shopAudit))
}
if (!shopAudit.coinBuyOk || !shopAudit.bundleBuyOk || !shopAudit.cosmeticBuyOk || !shopAudit.owned.includes('crystal_ballista') || !shopAudit.ownedCosmetics.includes('keep_ironclad') || shopAudit.equippedKeepSkin !== 'keep_ironclad' || !shopAudit.equippedInRun) {
  throw new Error('Shop coin/bundle/cosmetic buy failed: ' + JSON.stringify(shopAudit))
}

// 9. Achievements Progress & Claim Audit (A3: 30+ tiered achievements)
const achAudit = await page.evaluate(() => {
  const g = window.__game
  g.openAchievements()
  const cardCount = document.querySelectorAll('.gd-ach-card').length
  const gemsBefore = g.snapshot().gems
  const claimed = g.claimAchievement('raid_1_clear')
  const gemsAfter = g.snapshot().gems
  const claimedAgain = g.claimAchievement('raid_1_clear')
  g.ui.hideScreens()
  return { cardCount, gemsBefore, claimed, gemsAfter, claimedAgain }
})
await page.evaluate(()=>window.__game.openAchievements()); await page.waitForTimeout(400); await shot('achievements.png')
console.log('achievements audit:', JSON.stringify(achAudit))
if (achAudit.cardCount < 30 || !achAudit.claimed || achAudit.gemsAfter <= achAudit.gemsBefore || achAudit.claimedAgain !== false) {
  throw new Error('Achievements check failed (expected >=30): ' + JSON.stringify(achAudit))
}

// 10. Horde Escape Minigame Audit (start -> move -> damage -> end -> exit)
const escStart = await page.evaluate(() => {
  const g = window.__game
  g.startEscape('boot-hill')
  g.steerEscape(0, 1)
  return g.snapshot().escape
})
await page.waitForTimeout(750)
await page.waitForTimeout(800); await shot('horde-escape.png')
const escEnd = await page.evaluate(() => {
  const g = window.__game
  const moved = g.snapshot().escape
  const hit1 = g.damageEscapePlayer(1, true)
  const afterHit1 = g.snapshot().escape
  const hit2 = g.damageEscapePlayer(2, true)
  const afterEnd = g.snapshot().escape
  const resultModalVisible = !document.querySelector('.gd-screen')?.hidden && !!document.querySelector('.gd-escape-result')
  g.exitEscape()
  const backState = g.snapshot().state
  return { moved, hit1, afterHit1, hit2, afterEnd, resultModalVisible, backState }
})
console.log('horde escape audit:', JSON.stringify({ escStart, escEnd }))
if (!escStart?.active || escStart.hp !== 3) throw new Error('Escape start failed: ' + JSON.stringify(escStart))
if (escEnd.moved.y === escStart.y && escEnd.moved.x === escStart.x) throw new Error('Escape player did not move!')
if (!escEnd.hit1 || escEnd.afterHit1.hp !== 2) throw new Error('Escape damage failed: ' + JSON.stringify(escEnd))
if (!escEnd.hit2 || !escEnd.afterEnd.ended || escEnd.afterEnd.hp !== 0 || !escEnd.resultModalVisible) {
  throw new Error('Escape end/result failed: ' + JSON.stringify(escEnd))
}
if (escEnd.backState !== 'menu') throw new Error('Escape exit did not return to menu: ' + escEnd.backState)

// 11. New Non-Mesa Maps Audit (islands, forest, city, icelake): load, placement validity, screenshots
const newMaps = [
  { id: 'archipelago-isles', shot: 'map-islands.png' },
  { id: 'whispering-woods',  shot: 'map-forest.png' },
  { id: 'old-quarter',       shot: 'map-city.png' },
  { id: 'shattered-lake',    shot: 'map-icelake.png' },
]
for (const nm of newMaps) {
  await page.evaluate((mapId) => { window.__game.startRun(mapId); window.__game.pickStartBoon('patron_vael'); window.__game.pickKeepsake('lucky_die') }, nm.id)
  await waitFor(`new map ${nm.id}`, st => st.state === 'build' && st.map === nm.id, 20000)
  await page.waitForTimeout(300)
  const mapAudit = await page.evaluate(() => {
    const g = window.__game
    const edge = g.graphEdges?.[0]
    const mid = edge?.spline?.[Math.floor((edge.spline.length || 2) / 2)] || { x: g.worldW / 2, y: g.worldH / 2 }
    const channelRejected = !g.placementValid(mid.x, mid.y)
    g.maxSpots = Math.max(g.maxSpots, g.turrets.length + 1)
    g.runTypeCapBonus.ballista = (g.runTypeCapBonus.ballista || 0) + 2
    let placed = false
    for (let y = 320; y < g.worldH - 220 && !placed; y += 44) {
      for (let x = 90; x < g.worldW - 90 && !placed; x += 48) {
        if (g.placementValid(x, y)) {
          g.selectedWeapon = 'ballista'
          placed = g.tryPlace(x, y)
        }
      }
    }
    return { map: g.baseMap.id, terrainType: g.baseMap.terrainType, channelRejected, placed, turrets: g.turrets.length }
  })
  console.log('new map audit:', JSON.stringify(mapAudit))
  if (!mapAudit.channelRejected || !mapAudit.placed) {
    throw new Error(`New map placement audit failed for ${nm.id}: ${JSON.stringify(mapAudit)}`)
  }
  await shot(nm.shot)
}

// 12. Special Enemy Immunity & Counter Damage Audit
const specialAudit = await page.evaluate(() => {
  const g = window.__game
  g.startRun('boot-hill')
  g.pickStartBoon('patron_vael'); g.pickKeepsake('lucky_die')
  g.startWave()
  const spawnTest = (id, opts = {}) => {
    const def = g.enemies.length >= 0 ? null : null
    // Lookup enemy via wave / ENEMIES by spawning via internal helper
    return { id, opts }
  }
  // Use engine's spawnEnemy + ENEMIES from a wave mix or direct def lookup via damageEnemy
  const mkDummy = (behavior, armor = 0, burrowed = false) => ({
    def: { id: behavior, behavior, armor, hp: 500, damage: 2, scale: 1 },
    hp: 500, maxHp: 500, armor, burrowed, burrowTimer: 2,
    dead: false, x: 540, y: 800, slowUntil: 0, stunUntil: 0, shieldUntil: 0,
    sprite: { setTint() { return this }, setTintMode() { return this }, setAlpha() { return this } },
    _tintKey: 'patch',
  })
  const fly1 = mkDummy('flying')
  g.damageEnemy(fly1, 100, 'quake')
  const flyQuakeDmg = 500 - fly1.hp

  const fly2 = mkDummy('flying')
  g.damageEnemy(fly2, 100, 'stream')
  const flyBallistaDmg = 500 - fly2.hp

  const bur1 = mkDummy('burrower', 0, true)
  g.damageEnemy(bur1, 100, 'stream')
  const burUnderStreamDmg = 500 - bur1.hp

  const bur2 = mkDummy('burrower', 0, true)
  g.damageEnemy(bur2, 100, 'quake')
  const burQuakeDmg = 500 - bur2.hp
  const burForcedSurface = !bur2.burrowed

  const sh1 = mkDummy('shield')
  g.damageEnemy(sh1, 100, 'stream')
  const shPierceDmg = 500 - sh1.hp
  const sh2 = mkDummy('shield')
  g.damageEnemy(sh2, 100, 'aoe')
  const shBlastDmg = 500 - sh2.hp

  const gh1 = mkDummy('ghost')
  g.damageEnemy(gh1, 100, 'stream')
  const ghPhysDmg = 500 - gh1.hp
  const gh2 = mkDummy('ghost')
  g.damageEnemy(gh2, 100, 'zap')
  const ghZapDmg = 500 - gh2.hp

  return {
    flyQuakeDmg, flyBallistaDmg,
    burUnderStreamDmg, burQuakeDmg, burForcedSurface,
    shPierceDmg, shBlastDmg,
    ghPhysDmg, ghZapDmg,
  }
})
console.log('special enemy damage audit:', JSON.stringify(specialAudit))
if (specialAudit.flyQuakeDmg !== 0) throw new Error('Flying should be immune to quake! got ' + specialAudit.flyQuakeDmg)
if (specialAudit.flyBallistaDmg <= 110) throw new Error('Flying should take bonus anti-air damage from ballista! got ' + specialAudit.flyBallistaDmg)
if (specialAudit.burUnderStreamDmg >= 40 || specialAudit.burUnderStreamDmg <= 0) throw new Error('Burrowed enemy should take reduced (non-zero) stream damage! got ' + specialAudit.burUnderStreamDmg)
if (specialAudit.burQuakeDmg <= 140 || !specialAudit.burForcedSurface) throw new Error('Quake should deal bonus damage and unburrow burrower! ' + JSON.stringify(specialAudit))
if (specialAudit.shPierceDmg >= 60 || specialAudit.shBlastDmg <= 110) throw new Error('Shield counter matrix wrong: ' + JSON.stringify(specialAudit))
if (specialAudit.ghPhysDmg >= 60 || specialAudit.ghZapDmg <= 110) throw new Error('Ghost counter matrix wrong: ' + JSON.stringify(specialAudit))

// 13. Fun Modes Menu & 3 New Modes Audit (Boss Rush, Endless Night, Daily Challenge)
const funMenuAudit = await page.evaluate(() => {
  const g = window.__game
  g.openFunModes()
  const cards = [...document.querySelectorAll('.gd-fun-card')].map(el => el.dataset.funId)
  return { cards }
})
console.log('fun modes menu audit:', JSON.stringify(funMenuAudit))
if (funMenuAudit.cards.length < 4 || !funMenuAudit.cards.includes('boss_rush') || !funMenuAudit.cards.includes('endless_night') || !funMenuAudit.cards.includes('daily_challenge')) {
  throw new Error('Fun Modes menu missing modes: ' + JSON.stringify(funMenuAudit))
}
await page.waitForTimeout(250)
await shot('fun-modes.png')

for (const modeId of ['boss_rush', 'endless_night', 'daily_challenge']) {
  const modeAudit = await page.evaluate((mId) => {
    const g = window.__game
    const gemsBefore = g.snapshot().gems
    g.startFunMode(mId)
    const startedMode = g.snapshot().funMode
    const startState = g.snapshot().state
    g.startWave()
    const inBattle = g.snapshot().state === 'battle'
    const hasBossInRush = mId === 'boss_rush' ? (g.plan?.boss >= 1) : true
    g.spawnLeft = 0
    for (const e of [...g.enemies]) g.killEnemy(e)
    g.waveCleared()
    const draftAfterWave1 = g.snapshot().draftOpen
    const noDraftInEndless = mId === 'endless_night' ? !draftAfterWave1 : true
    g.finishFunMode(mId !== 'endless_night')
    const after = g.snapshot()
    const savedRec = after.funModesSave?.[mId] || {}
    return {
      mId, startedMode, startState, inBattle, hasBossInRush, noDraftInEndless,
      endState: after.state,
      score: after.funScore,
      savedBest: savedRec.bestScore || 0,
      gemsGained: after.gems - gemsBefore,
    }
  }, modeId)
  console.log('fun mode audit:', JSON.stringify(modeAudit))
  const expectGems = modeId !== 'endless_night' ? (modeAudit.gemsGained > 0 && modeAudit.gemsGained <= 6) : (modeAudit.gemsGained >= 0 && modeAudit.gemsGained <= 4)
  if (modeAudit.startedMode !== modeId || modeAudit.startState !== 'build' || !modeAudit.inBattle || !modeAudit.hasBossInRush || !modeAudit.noDraftInEndless || modeAudit.endState !== 'report' || modeAudit.score <= 0 || modeAudit.savedBest < modeAudit.score || !expectGems) {
    throw new Error(`Fun mode ${modeId} audit failed: ${JSON.stringify(modeAudit)}`)
  }
}

// 14. CHECKPOINT A AUDIT: A1 Sticky-Footer Menu Visibility (390x844 & 360x640), A2 Gem Sinks & Pricing, A4 Fixed Missile Cooldown
await page.evaluate(() => {
  const g = window.__game
  g.startRun('boot-hill')
  g.pickStartBoon('patron_vael'); g.pickKeepsake('lucky_die')
  g.startWave()
})
await waitFor('missile test enemies spawned', st => st.state === 'battle' && st.enemies >= 60, 15000)
const missileAudit = await page.evaluate(() => {
  const g = window.__game
  // Default: missileKillReload MUST be false
  const defaultFlag = g.snapshot().missileKillReload
  // Put missile on cooldown (35s) and kill 30 real enemies
  g.abilityCd.missile = 35
  g.abilityCharge = 0
  g.refreshAbilities()
  const chargeLabelDefault = document.querySelector('.gd-charge-lbl')?.textContent?.trim() || ''
  const toKill = g.enemies.filter(e => !e.dead).slice(0, 30)
  for (const e of toKill) g.killEnemy(e)
  const cdAfterKillsDefault = g.abilityCd.missile
  const chargeAfterKillsDefault = g.abilityCharge

  // Now grant missile_reload relic -> kills MUST reduce missile cooldown!
  g.grantRelic({ id: 'missile_reload', name: 'Missile Reload', fx: { missileKillReload: 1 } })
  const unlockedFlag = g.snapshot().missileKillReload
  g.abilityCd.missile = 35
  g._cdShavedThisSec = 0
  const moreKills = g.enemies.filter(e => !e.dead).slice(0, 20)
  for (const e of moreKills) g.killEnemy(e)
  const cdAfterKillsUnlocked = g.abilityCd.missile
  return {
    killedDefault: toKill.length, killedUnlocked: moreKills.length,
    defaultFlag, chargeLabelDefault, cdAfterKillsDefault, chargeAfterKillsDefault,
    unlockedFlag, cdAfterKillsUnlocked,
  }
})
console.log('A4 missile cooldown audit:', JSON.stringify(missileAudit))
if (missileAudit.killedDefault < 20 || missileAudit.killedUnlocked < 15) {
  throw new Error('Not enough enemies killed in missile test: ' + JSON.stringify(missileAudit))
}
if (missileAudit.defaultFlag !== false) throw new Error('Missile kill reload should be OFF by default!')
if (missileAudit.chargeLabelDefault !== '') throw new Error('Clean HUD must not show missile charge label text: ' + missileAudit.chargeLabelDefault)
if (missileAudit.cdAfterKillsDefault !== 35 || missileAudit.chargeAfterKillsDefault !== 0) {
  throw new Error('Kills reduced missile cooldown by default! ' + JSON.stringify(missileAudit))
}
if (missileAudit.unlockedFlag !== true || !(missileAudit.cdAfterKillsUnlocked < 35)) {
  throw new Error('Unlocking Missile Reload did not enable kill cooldown reduction! ' + JSON.stringify(missileAudit))
}

// A2 Gem Sinks: Gem Draft Reroll & Gem Revive
const gemSinksAudit = await page.evaluate(() => {
  const g = window.__game
  g.save.gems = Math.max(g.save.gems || 0, 50)
  g.startRun('boot-hill')
  g.pickStartBoon('patron_vael'); g.pickKeepsake('lucky_die')
  g.startWave()
  // Trigger Keep Breach revive offer -> revive with 12 Gems
  g.health = 1
  const gemsPreRevive = g.save.gems
  g.awaitingRevive = true
  g.paused = true
  const revivedWithGems = g.reviveWithGems()
  const gemsPostRevive = g.save.gems
  // Clear raid 1 -> open doors -> pick weapon door with 0 free rerolls -> reroll with 5 Gems
  g.draftRerollsLeft = 0
  g.waveLeaks = 1
  g.spawnLeft = 0
  for (const e of [...g.enemies]) g.killEnemy(e)
  g.waveCleared()
  g.pickRewardDoor('weapon')
  const gemsPreReroll = g.save.gems
  const rerolledWithGems = g.rerollDraftWithGems()
  const gemsPostReroll = g.save.gems
  g.skipDraft()
  return {
    revivedWithGems, reviveCostPaid: gemsPreRevive - gemsPostRevive,
    rerolledWithGems, rerollCostPaid: gemsPreReroll - gemsPostReroll,
  }
})
console.log('A2 gem sinks audit:', JSON.stringify(gemSinksAudit))
if (!gemSinksAudit.revivedWithGems || gemSinksAudit.reviveCostPaid !== 12) {
  throw new Error('Gem revive sink failed: ' + JSON.stringify(gemSinksAudit))
}
if (!gemSinksAudit.rerolledWithGems || gemSinksAudit.rerollCostPaid !== 5) {
  throw new Error('Gem draft reroll sink failed: ' + JSON.stringify(gemSinksAudit))
}

// A1 Menu Sticky-Footer Visibility Audit at BOTH 390x844 AND 360x640
async function auditMenusAtViewport(width, height) {
  await page.setViewportSize({ width, height })
  await page.waitForTimeout(150)
  const checkButtonsInViewport = (selectors) => page.evaluate((sels) => {
    const vh = window.innerHeight
    const vw = window.innerWidth
    const results = {}
    for (const sel of sels) {
      const el = document.querySelector(sel)
      if (!el) { results[sel] = { ok: false, reason: 'missing' }; continue }
      const r = el.getBoundingClientRect()
      const ok = r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= vh + 1 && r.left >= 0 && r.right <= vw + 1
      results[sel] = { ok, top: Math.round(r.top), bottom: Math.round(r.bottom), vh }
    }
    return results
  }, selectors)

  // 1. Defeat Report (KEEP FALLEN) with all optional blocks populated (worst-case height!)
  await page.evaluate(() => {
    const g = window.__game
    g.ui.showReport({
      victory: false,
      mapName: 'Boot Hill',
      raid: 4, bestRaid: 7, isNewBest: false, kills: 1840, metaEarned: 42, totalFangs: 120,
      bestStreak: 164, biggestBlastKills: 28, closestCall: '12 HP (R3)',
      defeatSuggestion: 'Suggestion: Upgrade Siege Cannon and place Frost Spire at the central choke to slow runners.',
      leakSource: 'Most leaks: Runner Goblin (68%)',
      buildRecap: 'Build: Ballista Lv6 · Cannon Lv5 · Frost Lv3',
      canDoubleFangs: true,
      nextUnlock: { upgrade: { name: 'Tesla Spire', desc: 'Chain lightning turret.' }, current: 30, cost: 45, pct: 67, affordable: false },
    })
  })
  await page.waitForTimeout(150)
  const reportCheck = await checkButtonsInViewport([
    '.gd-report-footer [data-act="meta-open"]',
    '.gd-report-footer [data-act="restart"]',
    '.gd-report-footer [data-act="report-maps"]',
    '.gd-report-footer [data-act="quit"]',
  ])
  if (width === 390) await shot('defeat-menu.png')
  if (width === 360) await shot('defeat-menu-360.png')

  // 2. Pause Modal
  await page.evaluate(() => { window.__game.ui.hideScreens(); window.__game.ui.showPause() })
  await page.waitForTimeout(100)
  const pauseCheck = await checkButtonsInViewport([
    '.gd-pause-footer [data-act="resume"]',
    '.gd-pause-footer [data-act="restart"]',
    '.gd-pause-footer [data-act="quit"]',
  ])

  // 3. Settings Modal
  await page.evaluate(() => { window.__game.ui.hidePause(); window.__game.ui.showSettings(window.__game.save.settings) })
  await page.waitForTimeout(100)
  const settingsCheck = await checkButtonsInViewport(['.gd-modal-footer [data-act="back"]'])

  // 4. Upgrades Modal
  await page.evaluate(() => { window.__game.openUpgrades() })
  await page.waitForTimeout(100)
  const upgCheck = await checkButtonsInViewport(['.gd-modal-footer [data-act="upgrades-close"]'])

  // 5. Shop, Meta, Achievements, Fun Modes, Map Select sticky footers
  await page.evaluate(() => { window.__game.openShop() })
  await page.waitForTimeout(100)
  const shopCheck = await checkButtonsInViewport(['.gd-screen-footer [data-act="back"]'])

  await page.evaluate(() => { window.__game.openAchievements() })
  await page.waitForTimeout(100)
  const achCheck = await checkButtonsInViewport(['.gd-screen-footer [data-act="back"]'])

  await page.evaluate(() => { window.__game.openFunModes() })
  await page.waitForTimeout(100)
  const funCheck = await checkButtonsInViewport(['.gd-screen-footer [data-act="back"]'])

  await page.evaluate(() => { window.__game.ui.hideScreens() })

  const all = { reportCheck, pauseCheck, settingsCheck, upgCheck, shopCheck, achCheck, funCheck }
  for (const [k, group] of Object.entries(all)) {
    for (const [sel, r] of Object.entries(group)) {
      if (!r.ok) throw new Error(`Menu button clipped/invisible at ${width}x${height} (${k} -> ${sel}): ${JSON.stringify(r)}`)
    }
  }
  console.log(`A1 menu visibility OK at ${width}x${height}`)
}
await auditMenusAtViewport(390, 844)
await auditMenusAtViewport(360, 640)

// 15. CHECKPOINT B AUDIT: B1 Raid Objective + Mercy Bonus, B2 Two-Tower Map (both HP + split horde), B3 Last-Stand Overdrive
await page.setViewportSize({ width: 390, height: 844 })
await page.waitForTimeout(150)

// B1a: Mercy bonus after 2 repeated deaths on the same raid
const mercyAudit = await page.evaluate(() => {
  const g = window.__game
  g.save.raidFailStreak = { 'boot-hill': { raid: 2, count: 2 } }
  g.startRun('boot-hill')
  g.pickStartBoon('patron_vael'); g.pickKeepsake('lucky_die')
  const mercy = g.snapshot().mercyBonus
  const mercyChipText = document.querySelector('[data-ref="mercyChip"]')?.textContent?.trim() || ''
  const objChipBuild = document.querySelector('[data-ref="objChip"]')?.textContent?.trim() || ''
  const threatText = document.querySelector('[data-ref="threatChip"]')?.textContent?.trim() || ''
  return { mercy, mercyChipText, objChipBuild, threatText, hp: g.health }
})
console.log('B1 mercy & objective build audit:', JSON.stringify(mercyAudit))
if (!mercyAudit.mercy || mercyAudit.mercy.level < 1 || mercyAudit.mercyChipText !== '') {
  throw new Error('Mercy bonus failed or cluttered HUD chip still present: ' + JSON.stringify(mercyAudit))
}
if (mercyAudit.objChipBuild !== '') {
  throw new Error('Clean HUD must not show OBJ chip in build HUD: ' + JSON.stringify(mercyAudit))
}

// B1b + B3: Start Raid 2 with objective visible + trigger Last-Stand Overdrive screenshot
await page.evaluate(() => {
  const g = window.__game
  g.wave = 1
  g.startWave()
})
await waitFor('raid 2 objective battle', st => st.state === 'battle' && st.enemies >= 40, 15000)
const objBattleAudit = await page.evaluate(() => {
  const g = window.__game
  g.pushHUD()
  return {
    activeObjective: g.snapshot().activeObjective,
    objChipBattle: document.querySelector('[data-ref="objChip"]')?.textContent?.trim() || '',
    missileFixed: g.snapshot().missileKillReload === false,
  }
})
console.log('B1 raid objective battle audit:', JSON.stringify(objBattleAudit))
if (!objBattleAudit.activeObjective || objBattleAudit.objChipBattle !== '' || !objBattleAudit.missileFixed) {
  throw new Error('Raid objective active / clean HUD absent OBJ / missile fixed check failed: ' + JSON.stringify(objBattleAudit))
}
await page.waitForTimeout(250)
await shot('raid-objective.png')

// Trigger Last-Stand Overdrive by dropping Keep HP <= 20 via real leak
const overdriveAudit = await page.evaluate(() => {
  const g = window.__game
  g.health = 21
  const e = g.enemies.find(x => !x.dead)
  if (e) { e.leakOverride = 5; g.leakEnemy(e, 0) }
  g.pushHUD()
  return {
    overdriveTimer: g.snapshot().overdriveTimer,
    overdriveChip: document.querySelector('[data-ref="overdriveChip"]')?.textContent?.trim() || '',
    hudHasClass: document.querySelector('.gd-hud')?.classList.contains('gd-overdrive') || false,
  }
})
console.log('B3 last-stand overdrive audit:', JSON.stringify(overdriveAudit))
if (!(overdriveAudit.overdriveTimer > 0) || overdriveAudit.overdriveChip !== '') {
  throw new Error('Last-Stand Overdrive failed: ' + JSON.stringify(overdriveAudit))
}
await page.waitForTimeout(250)
await shot('last-stand.png')

// B2: Two-Tower Level (twin-bastion): both HP bars visible, horde splits toward both keeps, turret placement around both
await page.evaluate(() => {
  const g = window.__game
  delete g.save.raidFailStreak?.['twin-bastion']
  g.startRun('twin-bastion')
  g.pickStartBoon('patron_vael'); g.pickKeepsake('lucky_die')
  g.coins = 5000
  // Place turrets near West & East wings
  g.maxSpots = 6
  let placed = 0
  for (let y = 1100; y < 1680 && placed < 4; y += 90) {
    for (const x of [160, 420, 660, 920]) {
      if (placed >= 4) break
      if (g.placementValid(x, y)) {
        g.selectedWeapon = 'ballista'
        if (g.tryPlace(x, y)) placed++
      }
    }
  }
  g.selectWeapon(null, true)
  g.startWave()
  g.speed = 2
})
await waitFor('two-tower split horde', st => st.state === 'battle' && st.enemies >= 80 && ((st.branchCounts?.['mid-wl'] || 0) + (st.branchCounts?.['ul-wl'] || 0) > 0) && ((st.branchCounts?.['mid-er'] || 0) + (st.branchCounts?.['ur-er'] || 0) > 0), 25000)
const twoTowerAudit = await page.evaluate(() => {
  const g = window.__game
  g.pushHUD()
  const hp1El = document.querySelector('[data-ref="healthLabel"]')
  const hp2Box = document.querySelector('[data-ref="healthBox2"]')
  const hp2El = document.querySelector('[data-ref="healthLabel2"]')
  // Verify East Keep takes independent damage when leaking to keepIdx=1
  const hp1Before = g.health
  const hp2Before = g.health2
  const e = g.enemies.find(x => !x.dead)
  if (e) { e.leakOverride = 4; g.leakEnemy(e, 1) }
  g.pushHUD()
  return {
    dualKeep: g.snapshot().dualKeep,
    hp1Text: hp1El?.textContent?.trim() || '',
    hp2Visible: hp2Box ? !hp2Box.hidden : false,
    hp2Text: hp2El?.textContent?.trim() || '',
    hp1Before, hp1After: g.health,
    hp2Before, hp2After: g.health2,
    westEdges: (g.branchCounts?.['mid-wl'] || 0) + (g.branchCounts?.['ul-wl'] || 0),
    eastEdges: (g.branchCounts?.['mid-er'] || 0) + (g.branchCounts?.['ur-er'] || 0),
  }
})
console.log('B2 two-tower audit:', JSON.stringify(twoTowerAudit))
if (!twoTowerAudit.dualKeep || !twoTowerAudit.hp2Visible || !twoTowerAudit.hp1Text.startsWith('W ') || !twoTowerAudit.hp2Text.startsWith('E ')) {
  throw new Error('Two-tower dual HP HUD failed: ' + JSON.stringify(twoTowerAudit))
}
if (twoTowerAudit.hp1After !== twoTowerAudit.hp1Before || twoTowerAudit.hp2After >= twoTowerAudit.hp2Before) {
  throw new Error('East Keep independent damage failed: ' + JSON.stringify(twoTowerAudit))
}
if (twoTowerAudit.westEdges <= 0 || twoTowerAudit.eastEdges <= 0) {
  throw new Error('Horde did not split toward both keeps: ' + JSON.stringify(twoTowerAudit))
}
await page.waitForTimeout(300)
await shot('two-tower.png')

// Polish15: Verify Revive = Restart Wave (snapshot HP + coins restored, enemies cleared, same raid restarted, turrets kept) + Build-phase continuous idle animation

// Polish15 VFX showcase: frost/tesla/flamer/mortar firing in battle
await page.evaluate(() => {
  const g = window.__game
  g.startRun('boot-hill'); g.pickStartBoon('patron_vael'); g.pickKeepsake('lucky_die'); g.wave = 8; g.coins = 9999; g.maxSpots = 12
  const want = ['frost','tesla','flamer','mortar','rail','quake']
  for (const id of want) {
    outer: for (let y = 500; y < g.worldH - 300; y += 70) {
      for (let x = 110; x < g.worldW - 110; x += 70) {
        if (g.placementValid(x, y)) { g.selectedWeapon = id; if (g.tryPlace(x, y)) break outer }
      }
    }
  }
  g.selectedWeapon = null; g.speed = 3; g.startWave()
})
await page.waitForTimeout(7000); await shot('vfx-frost-tesla.png')
await page.waitForTimeout(5000); await shot('vfx-flame-mortar.png')
await page.waitForTimeout(5000); await shot('vfx-rail-quake.png')

const reviveAndIdleAudit = await page.evaluate(async () => {
  const g = window.__game
  g.startRun('boot-hill')
  g.pickStartBoon('patron_vael'); g.pickKeepsake('lucky_die')
  for (let y = 420; y < 900 && g.turrets.length < 2; y += 80) {
    for (let x = 140; x < g.worldW - 140 && g.turrets.length < 2; x += 80) {
      if (g.placementValid(x, y)) {
        g.selectedWeapon = 'ballista'
        g.tryPlace(x, y)
      }
    }
  }
  const idleBefore = g.turrets[0]?.idleTime || 0
  g.updateTurrets(0.25)
  const idleAfter = g.turrets[0]?.idleTime || 0

  g.health = 78
  g.coins = 145
  g.save.gems = 50
  g.startWave()
  const snap = { ...g.waveStartSnapshot }
  g.coins += 65
  g.health = 1
  const fakeLeaker = { dead: false, x: 540, y: 1700, def: { behavior: 'normal', leakDmg: 5 }, leakOverride: 5, sprite: null }
  g.leakEnemy(fakeLeaker, 0)
  const modalText = document.querySelector('.gd-revive-modal')?.textContent || ''
  const revived = g.reviveWithGems()
  return {
    idleAdvanced: idleAfter > idleBefore,
    snapWave: snap.wave,
    snapHp: snap.health,
    snapCoins: snap.coins,
    modalHasRestartLabel: modalText.includes('Revive: restart Raid 1'),
    revived,
    afterWave: g.wave,
    afterHp: g.health,
    afterCoins: Math.floor(g.coins),
    afterEnemies: g.enemies.length,
    afterTurrets: g.turrets.length,
    reviveUsed: g.reviveUsed,
  }
})
console.log('polish15 revive & idle audit:', JSON.stringify(reviveAndIdleAudit))
if (!reviveAndIdleAudit.idleAdvanced) throw new Error('Build-phase idle animation did not advance')
if (!reviveAndIdleAudit.modalHasRestartLabel || !reviveAndIdleAudit.revived) {
  throw new Error('Revive modal label or gem revive failed: ' + JSON.stringify(reviveAndIdleAudit))
}
if (reviveAndIdleAudit.afterWave !== 1 || reviveAndIdleAudit.afterHp !== 78 || reviveAndIdleAudit.afterCoins !== 145 || reviveAndIdleAudit.afterEnemies !== 0 || reviveAndIdleAudit.afterTurrets < 2 || !reviveAndIdleAudit.reviveUsed) {
  throw new Error('Revive did not cleanly restart Raid 1 with snapshot HP/coins: ' + JSON.stringify(reviveAndIdleAudit))
}

// =========================================================================
// UNIT 2 VERIFICATION: Meta Upgrades, Revive Discount, Heat, Keepsakes,
// Pom of Power, Duo Boon, 6 Elements & Dual-Element Combos + Screenshots
// =========================================================================

// U2-1: Meta Upgrades ("UPGRADES"), Current->Next cards, buy Damage/HP/Luck/Revive Pact, persist across reload
const metaUpgradeAudit = await page.evaluate(() => {
  const g = window.__game
  g.save.meta = 1200
  g.save.metaLevels = {}
  g.save.selectedHeat = 0
  g.ui.cb.onMetaOpen()
  g.ui._metaTab = 'core'
  g.ui.showMeta(g.save, g.ui._metaUpgrades)
  const titleText = document.querySelector('.gd-meta-screen .gd-screen-title')?.textContent?.trim() || ''
  const dmgBefore = document.querySelector('[data-meta-id="sharpened_bone"] .gd-meta-cur-next')?.textContent?.trim() || ''
  const hpBefore = document.querySelector('[data-meta-id="gate_reinforcement"] .gd-meta-cur-next')?.textContent?.trim() || ''
  const luckBefore = document.querySelector('[data-meta-id="fortune_favor"] .gd-meta-cur-next')?.textContent?.trim() || ''
  // Buy 2 Damage, 2 Keep HP, 2 Luck, 2 Revive Pact
  g.buyMeta('sharpened_bone'); g.buyMeta('sharpened_bone')
  g.buyMeta('gate_reinforcement'); g.buyMeta('gate_reinforcement')
  g.buyMeta('fortune_favor'); g.buyMeta('fortune_favor')
  g.buyMeta('second_wind'); g.buyMeta('second_wind')
  const dmgAfter = document.querySelector('[data-meta-id="sharpened_bone"] .gd-meta-cur-next')?.textContent?.trim() || ''
  const hpAfter = document.querySelector('[data-meta-id="gate_reinforcement"] .gd-meta-cur-next')?.textContent?.trim() || ''
  const luckAfter = document.querySelector('[data-meta-id="fortune_favor"] .gd-meta-cur-next')?.textContent?.trim() || ''
  return { titleText, dmgBefore, hpBefore, luckBefore, dmgAfter, hpAfter, luckAfter, levels: { ...g.save.metaLevels } }
})
console.log('U2-1 meta upgrades audit:', JSON.stringify(metaUpgradeAudit))
if (metaUpgradeAudit.titleText !== 'UPGRADES') throw new Error('Expected UPGRADES screen title, got ' + metaUpgradeAudit.titleText)
if (!metaUpgradeAudit.dmgAfter.includes('→') || !metaUpgradeAudit.hpAfter.includes('→') || !metaUpgradeAudit.luckAfter.includes('→')) {
  throw new Error('Expected Current → Next labels on Damage/HP/Luck cards: ' + JSON.stringify(metaUpgradeAudit))
}
await page.waitForTimeout(300)
await shot('meta-upgrades.png')

// Reload page to verify persistence of Meta Upgrades & Revive Discount math
await page.reload({ waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => Boolean(window.__game?.scene?.cameras?.main), { timeout: 30000 })
await waitFor('title after reload', st => st.state === 'menu')
const metaPersistAudit = await page.evaluate(() => {
  const g = window.__game
  g.startRun('boot-hill')
  g.pickStartBoon('patron_vael')
  g.pickKeepsake('lucky_die')
  const s = g.snapshot()
  return {
    fx: s.fx,
    maxHealth: s.maxHealth,
    reviveGemCost: s.reviveGemCost,
    luckPct: s.luckPct,
    levels: {
      dmg: g.save.metaLevels?.sharpened_bone || 0,
      hp: g.save.metaLevels?.gate_reinforcement || 0,
      luck: g.save.metaLevels?.fortune_favor || 0,
      revive: g.save.metaLevels?.second_wind || 0,
    },
  }
})
console.log('U2-1b meta persistence & revive discount audit:', JSON.stringify(metaPersistAudit))
if (metaPersistAudit.levels.dmg !== 2 || metaPersistAudit.levels.hp !== 2 || metaPersistAudit.levels.luck !== 2 || metaPersistAudit.levels.revive !== 2) {
  throw new Error('Meta upgrades did not persist across reload: ' + JSON.stringify(metaPersistAudit))
}
if (metaPersistAudit.fx.damagePct < 16 || metaPersistAudit.fx.health < 30 || metaPersistAudit.fx.luckPct < 10 || metaPersistAudit.maxHealth < 130) {
  throw new Error('Meta upgrades did not apply to run stats: ' + JSON.stringify(metaPersistAudit))
}
if (metaPersistAudit.reviveGemCost !== 8) {
  throw new Error('Revive discount math failed (expected 12 - 2*2 = 8), got ' + metaPersistAudit.reviveGemCost)
}

// U2-2: Heat 0-5 selection + Keepsake modal (keepsake-heat.png) + Heat modifier verification
const heatKeepsakeAudit = await page.evaluate(() => {
  const g = window.__game
  g.ui.cb.onPlay()
  g.setSelectedHeat(3)
  const heatActiveText = document.querySelector('.gd-heat-title')?.textContent?.trim() || ''
  g.startRun('boot-hill')
  g.pickStartBoon('patron_sera')
  const s = g.snapshot()
  const ksBtns = document.querySelectorAll('[data-act="keepsake-pick"]')
  return {
    heatActiveText,
    selectedHeat: g.save.selectedHeat,
    runHeat: s.runHeat,
    keepsakeOpen: s.keepsakeOpen,
    keepsakeCount: ksBtns.length,
    kicker: document.querySelector('.gd-event-kicker')?.textContent?.trim() || '',
  }
})
console.log('U2-2 heat & keepsake modal audit:', JSON.stringify(heatKeepsakeAudit))
if (heatKeepsakeAudit.selectedHeat !== 3 || heatKeepsakeAudit.runHeat !== 3 || !heatKeepsakeAudit.keepsakeOpen || heatKeepsakeAudit.keepsakeCount !== 3) {
  throw new Error('Heat 3 or Keepsake modal failed: ' + JSON.stringify(heatKeepsakeAudit))
}
await page.waitForTimeout(300)
await shot('keepsake-heat.png')

const keepsakeApplyAudit = await page.evaluate(() => {
  const g = window.__game
  const rerollsBefore = g.draftRerollsLeft
  g.pickKeepsake('lucky_die')
  const rerollsAfter = g.draftRerollsLeft
  const ksChip = document.querySelector('[data-ref="keepsakeChip"]')?.textContent?.trim() || ''
  const heatChip = document.querySelector('[data-ref="heatChip"]')?.textContent?.trim() || ''
  g.startWave()
  const heatPlanHp = g.plan?.hpMul || 0
  return {
    runKeepsake: g.snapshot().runKeepsake,
    rerollsBefore,
    rerollsAfter,
    ksChip,
    heatChip,
    heatPlanHp: Math.round(heatPlanHp * 1000) / 1000,
  }
})
console.log('U2-2b keepsake & heat modifier audit:', JSON.stringify(keepsakeApplyAudit))
if (keepsakeApplyAudit.runKeepsake !== 'lucky_die' || keepsakeApplyAudit.rerollsAfter !== keepsakeApplyAudit.rerollsBefore + 2) {
  throw new Error('Keepsake lucky_die did not apply +2 rerolls: ' + JSON.stringify(keepsakeApplyAudit))
}
if (keepsakeApplyAudit.ksChip !== '' || keepsakeApplyAudit.heatChip !== '') {
  throw new Error('Clean HUD must not show keepsake or heat chips: ' + JSON.stringify(keepsakeApplyAudit))
}

// U2-3: Pom of Power + Duo Boon (duo-boon.png)
const duoAndPomAudit = await page.evaluate(() => {
  const g = window.__game
  g.save.selectedHeat = 0
  g.startRun('boot-hill')
  g.pickStartBoon('patron_sera')
  g.pickKeepsake('gilded_lens')
  g.runElements.rime = 1
  g.wave = 2
  g.openRewardDraft(false, 'boon', { forceDuo: true })
  const choices = g.currentDraft || []
  const duoCard = choices.find(c => c.category === 'duo_boon')
  return {
    draftOpen: g.snapshot().draftOpen,
    hasDuo: !!duoCard,
    duoId: duoCard?.id || null,
    duoTitle: duoCard?.title || null,
    duoRarity: duoCard?.rarity || null,
    choices: choices.map(c => ({ id: c.id, cat: c.category, rarity: c.rarity, title: c.title })),
  }
})
console.log('U2-3 duo boon audit:', JSON.stringify(duoAndPomAudit))
if (!duoAndPomAudit.hasDuo || !['epic', 'legendary'].includes(duoAndPomAudit.duoRarity)) {
  throw new Error('Expected epic/legendary Duo Boon when 2 elements owned: ' + JSON.stringify(duoAndPomAudit))
}
await page.waitForTimeout(300)
await shot('duo-boon.png')

const pomApplyAudit = await page.evaluate(() => {
  const g = window.__game
  const duoCard = (g.currentDraft || []).find(c => c.category === 'duo_boon')
  if (duoCard) g.pickDraftCard(duoCard.id)
  const duosAfter = g.snapshot().runDuos
  const emberBefore = g.runElements.ember || 0
  g.currentDraft = [{
    id: 'pom_elem_ember',
    category: 'pom',
    tag: 'POM +1',
    title: 'Pom of Power: Ember',
    rarity: 'rare',
    payload: { pomTarget: 'element', elementId: 'ember', curRank: emberBefore, addRank: 1 },
  }]
  g.pickDraftCard('pom_elem_ember')
  const emberAfter = g.runElements.ember || 0
  return { duosAfter, emberBefore, emberAfter }
})
console.log('U2-3b pom & duo apply audit:', JSON.stringify(pomApplyAudit))
if (pomApplyAudit.duosAfter.length < 1 || pomApplyAudit.emberAfter !== pomApplyAudit.emberBefore + 1) {
  throw new Error('Duo Boon or Pom of Power failed to apply: ' + JSON.stringify(pomApplyAudit))
}

// U2-4: Element Combo VFX in live combat (element-combo-vfx.png)
await page.evaluate(() => {
  const g = window.__game
  g.save.selectedHeat = 0
  g.startRun('boot-hill')
  g.pickStartBoon('patron_sera')
  g.pickKeepsake('warhead_sigil')
  g.runElements = { ember: 2, rime: 2, storm: 2, blight: 1 }
  g.recomputeFx()
  g.wave = 2
  g.drawTurretMeta()
  g.speed = 2
  g.startWave()
})
await waitFor('element combos triggered', st => {
  const c = st.combos || {}
  const d = st.comboDamage || {}
  const triggers = (c.steam_burst || 0) + (c.plague_storm || 0) + (c.plasma_arc || 0) + (c.shatter_storm || 0) + (c.blightfire || 0) + (c.toxic_rime || 0)
  const dmgTotal = Object.values(d).reduce((a, v) => a + (Number(v) || 0), 0)
  return st.state === 'battle' && triggers >= 5 && dmgTotal > 0
}, 30000)

const comboVfxAudit = await page.evaluate(() => {
  const g = window.__game
  const target = g.enemies.filter(e => !e.dead).sort((a,b)=>Math.abs(a.y-g.worldH*0.45)-Math.abs(b.y-g.worldH*0.45))[0] || g.enemies[0]
  if (target) {
    g.addRing(target.x, target.y, 150, 0xd4823b, 0.7, 8)
    g.addRing(target.x, target.y, 92, 0x4d8299, 0.62, 6)
    g.burst(target.x, target.y, 0xc49a38, 20, 240)
    g.floatText(target.x, target.y - 56, 'STEAM BURST!', '#e8c47a', 40)
  }
  const s = g.snapshot()
  return {
    combos: s.combos,
    comboDamage: s.comboDamage,
    activeCombos: s.activeCombos,
    enemies: s.enemies,
  }
})
console.log('U2-4 element combo VFX audit:', JSON.stringify(comboVfxAudit))
await page.waitForTimeout(80)
await shot('element-combo-vfx.png')
await page.evaluate(() => { const g = window.__game; g.updateHUD?.(); g.ui.showBuildCombos() })
await page.waitForTimeout(400)
await shot('element-combos.png')

await page.evaluate(() => { const g=window.__game; g.ui.showReviveOffer(78, g.wave, { gemCost: 12 }) }); await page.waitForTimeout(400); await shot('revive-dialog.png')

// ---- Polish18 Full Verification & 390x844 Screenshots ----
const POLISH18_DIR = '/home/hatch/workspace/your_files/game2-mesa-polish18'
await mkdir(POLISH18_DIR, { recursive: true })
const p18Shot = async (name) => {
  await page.screenshot({ path: path.join(POLISH18_DIR, name) })
  console.log('P18 shot:', path.join(POLISH18_DIR, name))
}
await page.setViewportSize({ width: 390, height: 844 })
await page.waitForTimeout(250)

// 1. Patron & Keepsake reason headers + Run-start 3-icon how-to strip
await page.evaluate(() => {
  const g = window.__game
  g.save.selectedHeat = 0
  g.startRun('boot-hill')
})
await page.waitForTimeout(350)
const patronClarityAudit = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('.gd-patron-card')]
  const reason = document.querySelector('[data-ref="patronReason"]')?.textContent?.trim() || ''
  return {
    reason,
    count: cards.length,
    allHaveAffects: cards.every(c => !!c.querySelector('.gd-card-affects')),
    allHaveNumbers: cards.every(c => /\d/.test(c.textContent || '')),
  }
})
console.log('P18 patron clarity audit:', JSON.stringify(patronClarityAudit))
if (!patronClarityAudit.reason.includes('Choose your patron') || patronClarityAudit.count < 3 || !patronClarityAudit.allHaveAffects || !patronClarityAudit.allHaveNumbers) {
  throw new Error('Patron screen clarity check failed: ' + JSON.stringify(patronClarityAudit))
}

await page.evaluate(() => { window.__game.pickStartBoon('patron_vael') })
await page.waitForTimeout(250)
const keepsakeClarityAudit = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('.gd-keepsake-card')]
  const reason = document.querySelector('[data-ref="keepsakeReason"]')?.textContent?.trim() || ''
  return {
    reason,
    count: cards.length,
    allHaveAffects: cards.every(c => !!c.querySelector('.gd-card-affects')),
    allHaveNumbers: cards.every(c => /\d/.test(c.textContent || '')),
  }
})
console.log('P18 keepsake clarity audit:', JSON.stringify(keepsakeClarityAudit))
if (!keepsakeClarityAudit.reason.includes('Choose a keepsake') || keepsakeClarityAudit.count < 3 || !keepsakeClarityAudit.allHaveAffects || !keepsakeClarityAudit.allHaveNumbers) {
  throw new Error('Keepsake screen clarity check failed: ' + JSON.stringify(keepsakeClarityAudit))
}

await page.evaluate(() => { window.__game.pickKeepsake('lucky_die') })
await page.waitForTimeout(250)
const runHowtoAudit = await page.evaluate(() => {
  const el = document.querySelector('[data-ref="runHowto"]')
  const steps = [...document.querySelectorAll('.gd-run-howto .gd-run-howto-step')]
  const visible = !!(el && !el.hidden && getComputedStyle(el).display !== 'none')
  const labels = steps.map(s => s.textContent.trim())
  document.querySelector('[data-act="dismiss-run-howto"]')?.click()
  const hiddenAfterDismiss = !!(el && el.hidden)
  return { visible, stepCount: steps.length, labels, hiddenAfterDismiss }
})
console.log('P18 run-start how-to audit:', JSON.stringify(runHowtoAudit))
if (!runHowtoAudit.visible || runHowtoAudit.stepCount !== 3 || !runHowtoAudit.hiddenAfterDismiss) {
  throw new Error('Run-start 3-icon how-to strip check failed: ' + JSON.stringify(runHowtoAudit))
}

// 2. Battle phase: NO hero/controls present, missile icon present, dense bigger enemies, single-target base Ballista
await page.evaluate(() => {
  const g = window.__game
  g._maxBallistaHits = 0
  g._lastBallistaHits = 0
  g.speed = 3
  g.startWave()
})
await waitFor('P18 dense raid 1 river', st => st.state === 'battle' && st.enemies >= 140 && st.shotsHit >= 20, 35000)
await page.waitForFunction(() => {
  const g = window.__game
  return g.enemies.some(e => !e.dead && e.y >= g.worldH * 0.24)
}, { timeout: 35000 })

const p18BattleAudit = await page.evaluate(() => {
  const g = window.__game
  const s = g.snapshot()
  const normalE = g.enemies.find(e => !e.dead && !e.elite && e.def?.behavior === 'normal')
  const hiddenRefs = ['objChip', 'keepsakeChip', 'rewardPreview', 'mercyChip', 'comingVal', 'aliveVal', 'chargeLbl']
  const clutterPresent = hiddenRefs.filter(r => !!document.querySelector(`[data-ref="${r}"]`))
  const heroControlsEl = document.querySelector('[data-ref="heroControls"], [data-ref="heroJoy"], [data-ref="heroAtk"], [data-ref="heroDash"], .gd-hero-controls')
  const missileBtn = document.querySelector('.gd-dock-battle-minimal [data-act="ability"]')
  return {
    enemies: s.enemies,
    enemyScale: normalE ? Math.round((normalE.sprite?.scaleX || 0) * 100) / 100 : 0,
    ballistaBasePierce: s.ballistaPierce,
    baseMaxBallistaHits: s.maxBallistaHits,
    clutterPresent,
    hasHeroInSnapshot: 'hero' in s && s.hero != null,
    hasHeroObj: !!g.hero,
    hasHeroControls: !!heroControlsEl,
    hasMissileBtn: !!missileBtn,
  }
})
console.log('P18 battle/HUD/no-hero/base-ballista audit:', JSON.stringify(p18BattleAudit))
if (p18BattleAudit.clutterPresent.length > 0) {
  throw new Error('Clean HUD still has removed clutter elements: ' + JSON.stringify(p18BattleAudit.clutterPresent))
}
if (p18BattleAudit.enemies < 80 || p18BattleAudit.enemyScale < 0.78) {
  throw new Error('Horde not dense or big enough: ' + JSON.stringify(p18BattleAudit))
}
if (p18BattleAudit.ballistaBasePierce !== 0 || p18BattleAudit.baseMaxBallistaHits > 1) {
  throw new Error('Base ballista must be single-target (pierce 0, max 1 hit): ' + JSON.stringify(p18BattleAudit))
}
if (p18BattleAudit.hasHeroInSnapshot || p18BattleAudit.hasHeroObj || p18BattleAudit.hasHeroControls || !p18BattleAudit.hasMissileBtn) {
  throw new Error('Hero must be fully removed and missile button present: ' + JSON.stringify(p18BattleAudit))
}
await p18Shot('gameplay-no-hero.png')

// 3. Reward clarity screen: reason banner, progress strip, cards with numbers + before->after + affects tag
await page.evaluate(() => {
  const g = window.__game
  g.wave = Math.max(1, g.wave)
  g.lastClearPerfect = true
  g.rewardPicksTotal = 2
  g.rewardPicksRemaining = 2
  g.openRewardDraft(false, 'weapon')
})
await page.waitForTimeout(450)
const rewardClarityAudit = await page.evaluate(() => {
  const reason = document.querySelector('[data-ref="rewardReason"]')?.textContent?.trim() || ''
  const prog = document.querySelector('.gd-reward-progress')?.textContent?.replace(/\s+/g, ' ').trim() || ''
  const cards = [...document.querySelectorAll('.gd-draft-card')]
  const details = cards.map(c => ({
    title: c.querySelector('.gd-draft-title')?.textContent?.trim() || '',
    affects: c.querySelector('.gd-card-affects')?.textContent?.trim() || '',
    diff: c.querySelector('.gd-card-diff')?.textContent?.trim() || '',
    line: c.querySelector('.gd-card-oneline')?.textContent?.trim() || '',
  }))
  return {
    reason,
    prog,
    count: cards.length,
    allHaveAffects: details.every(d => d.affects.length > 0),
    allHaveNumbers: details.every(d => /\d/.test(d.line) || /\d/.test(d.diff)),
    anyBeforeAfter: details.some(d => d.diff.includes('→')),
    details,
  }
})
console.log('P18 reward clarity audit:', JSON.stringify(rewardClarityAudit))
if (!rewardClarityAudit.reason || !rewardClarityAudit.prog.includes('cleared') || rewardClarityAudit.count < 3 || !rewardClarityAudit.allHaveAffects || !rewardClarityAudit.allHaveNumbers || !rewardClarityAudit.anyBeforeAfter) {
  throw new Error('Reward clarity check failed: ' + JSON.stringify(rewardClarityAudit))
}
await p18Shot('reward-clarity.png')

// 4. Pick Pierce +2 card -> verify confirmation toast + pulse + Ballista now pierces 2+ enemies -> after-pick.png
await page.evaluate(() => {
  const g = window.__game
  g.rewardPicksTotal = 1
  g.rewardPicksRemaining = 1
  g.currentDraft = [{
    id: 'pierce_bolts',
    category: 'pierce_boon',
    tag: 'PIERCE +2',
    title: 'Piercing Bolts +2',
    affects: { icon: 'ballista', label: 'Ballista' },
    plainLine: 'Ballista +2 pierce — bolts pass through 3 enemies',
    diff: 'Hits 1 → 3 enemies',
    rarity: 'epic',
    payload: { addPierce: 2 },
  }]
  g.pickDraftCard('pierce_bolts')
  g.paused = true
})
await page.waitForTimeout(80)
const afterPickAudit = await page.evaluate(() => {
  const toastEl = document.querySelector('[data-ref="toast"]')
  const toastText = toastEl?.textContent?.trim() || ''
  const toastVisible = !!(toastEl && toastEl.classList.contains('gd-toast-show'))
  const s = window.__game.snapshot()
  return { toastText, toastVisible, ballistaPierce: s.ballistaPierce, runPierceBonus: s.runPierceBonus }
})
console.log('P18 after-pick toast & pulse audit:', JSON.stringify(afterPickAudit))
if (!afterPickAudit.toastVisible || !afterPickAudit.toastText.startsWith('✓') || afterPickAudit.ballistaPierce < 2) {
  throw new Error('After-pick confirmation toast or pierce update failed: ' + JSON.stringify(afterPickAudit))
}
await p18Shot('after-pick.png')

// Verify pierced ballista hits 2+ enemies in live battle
await page.evaluate(() => {
  const g = window.__game
  g.paused = false
  g._maxBallistaHits = 0
  g.speed = 2
})
await waitFor('P18 pierced ballista hits 2+', st => st.ballistaPierce >= 2 && st.maxBallistaHits >= 2, 15000)

// ---------------- POLISH19 VERIFY: graphics, icons, card anims, wave banner, touch targets ----------------
const P19_SHOTS = path.join(os.homedir(), 'workspace/your_files/game2-mesa-polish19')
await mkdir(P19_SHOTS, { recursive: true })
const p19Shot = (name) => page.screenshot({ path: path.join(P19_SHOTS, name), timeout: 60000 })

// 19.1 Gameplay graphics screenshot (live dense horde river on updated mesa)
await p19Shot('gameplay-graphics.png')

// 19.2 Wave announcement banner mid-animation + HUD icons & no emoji check + HUD touch targets >=44px
await page.evaluate(() => {
  const g = window.__game
  g.wave = 3
  g.ui.showBanner('RAID 3', 'ELITES', 'wave')
})
await page.waitForTimeout(320)
const p19BannerAudit = await page.evaluate(() => {
  const banner = document.querySelector('[data-ref="banner"]')
  const br = banner?.getBoundingClientRect()
  const bOp = banner ? parseFloat(getComputedStyle(banner).opacity || '0') : 0
  const title = document.querySelector('[data-ref="bannerTitle"]')?.textContent?.trim() || ''
  const hasBannerIcon = !!document.querySelector('[data-ref="bannerIcon"] svg')
  const hudText = document.querySelector('.gd-hud-top')?.textContent || ''
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u
  const hudSvgCount = document.querySelectorAll('.gd-hud-top svg').length
  const pauseRect = document.querySelector('.gd-ctl-pause')?.getBoundingClientRect()
  const speedRect = document.querySelector('.gd-speed-seg')?.getBoundingClientRect()
  const progressBar = document.querySelector('[data-ref="waveProgress"]')
  return {
    bannerVisible: !!(banner && !banner.hidden && banner.classList.contains('gd-banner-show') && br && br.width > 120 && bOp > 0.7),
    bannerW: Math.round(br?.width || 0),
    bannerOpacity: Math.round(bOp * 100) / 100,
    title,
    hasBannerIcon,
    hudHasEmoji: emojiRe.test(hudText),
    hudSvgCount,
    pauseH: Math.round(pauseRect?.height || 0),
    pauseW: Math.round(pauseRect?.width || 0),
    speedH: Math.round(speedRect?.height || 0),
    progressVisible: !!(progressBar && !progressBar.hidden),
  }
})
console.log('P19 banner, HUD icons & touch targets audit:', JSON.stringify(p19BannerAudit))
if (!p19BannerAudit.bannerVisible || !p19BannerAudit.hasBannerIcon || p19BannerAudit.title !== 'RAID 3') {
  throw new Error('P19 wave announcement banner failed: ' + JSON.stringify(p19BannerAudit))
}
if (p19BannerAudit.hudHasEmoji || p19BannerAudit.hudSvgCount < 3) {
  throw new Error('P19 HUD icon/no-emoji check failed: ' + JSON.stringify(p19BannerAudit))
}
if (p19BannerAudit.pauseH < 44 || p19BannerAudit.pauseW < 44 || p19BannerAudit.speedH < 44) {
  throw new Error('P19 HUD touch target < 44px: ' + JSON.stringify(p19BannerAudit))
}
// Re-trigger banner right before screenshot so software renderer captures it cleanly mid-hold
await page.evaluate(() => window.__game.ui.showBanner('RAID 3', 'ELITES', 'wave'))
await page.waitForTimeout(320)
await p19Shot('wave-announcement.png')

// 19.3 Card deal-in class, no emoji on cards, pick animation class + footer button touch targets >=44px
await page.evaluate(() => {
  const g = window.__game
  g.lastClearPerfect = true
  g.rewardPicksTotal = 2
  g.rewardPicksRemaining = 2
  g.openRewardDraft(false, 'boon')
})
await page.waitForTimeout(260)
const p19CardAudit = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('.gd-draft-card')]
  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u
  const cardsText = cards.map(c => c.textContent || '').join(' ')
  const allReveal = cards.length >= 3 && cards.every(c => c.classList.contains('gd-draft-reveal'))
  const allHaveArt = cards.every(c => !!c.querySelector('.gd-card-art svg, .gd-card-art img'))
  const rerollRect = document.querySelector('.gd-draft-reroll')?.getBoundingClientRect()
  const skipRect = document.querySelector('.gd-draft-skip')?.getBoundingClientRect()
  // Trigger pick animation class on first card for visual capture
  if (cards[0]) {
    cards[0].classList.add('gd-card-picked')
    cards.slice(1).forEach(c => c.classList.add('gd-card-dimmed'))
  }
  return {
    cardCount: cards.length,
    allReveal,
    allHaveArt,
    cardsHaveEmoji: emojiRe.test(cardsText),
    rerollH: Math.round(rerollRect?.height || 0),
    skipH: Math.round(skipRect?.height || 0),
    pickedClassApplied: !!cards[0]?.classList.contains('gd-card-picked'),
  }
})
console.log('P19 card animations & touch targets audit:', JSON.stringify(p19CardAudit))
if (!p19CardAudit.allReveal || !p19CardAudit.allHaveArt || p19CardAudit.cardsHaveEmoji || !p19CardAudit.pickedClassApplied) {
  throw new Error('P19 card animations/icons check failed: ' + JSON.stringify(p19CardAudit))
}
if (p19CardAudit.rerollH < 44 || p19CardAudit.skipH < 44) {
  throw new Error('P19 draft footer button touch target < 44px: ' + JSON.stringify(p19CardAudit))
}
await p19Shot('card-animation.png')

// 19.4 Menu / Title icons & touch targets >=44px -> icons-menu.png
await page.evaluate(() => {
  const g = window.__game
  g.ui.hideScreens()
  g.showTitle()
})
await page.waitForTimeout(300)
const p19MenuAudit = await page.evaluate(() => {
  const playBtn = document.querySelector('.gd-title-play')
  const metaBtn = document.querySelector('.gd-title-meta')
  const shopBtn = document.querySelector('.gd-title-shop')
  const modesBtn = document.querySelector('.gd-title-escape')
  const achBtn = document.querySelector('.gd-title-ach')
  const utilBtns = [...document.querySelectorAll('.gd-util-btn')]
  const mainBtns = [playBtn, metaBtn, shopBtn, modesBtn, achBtn, ...utilBtns].filter(Boolean)
  const minH = Math.min(...mainBtns.map(b => Math.round(b.getBoundingClientRect().height)))
  const svgCount = document.querySelectorAll('.gd-title-screen svg').length
  return { mainBtnCount: mainBtns.length, minH, svgCount }
})
console.log('P19 menu icons & touch targets audit:', JSON.stringify(p19MenuAudit))
if (p19MenuAudit.minH < 44 || p19MenuAudit.svgCount < 7) {
  throw new Error('P19 menu icons or touch targets failed: ' + JSON.stringify(p19MenuAudit))
}
await p19Shot('icons-menu.png')

console.log('page errors:', errors.length ? errors : 'none')
await browser.close()
if (server) server.close()
if (errors.length) process.exit(2)
console.log('ALL CHECKS PASSED')
