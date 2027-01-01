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
const SHOTS = path.join(os.homedir(), 'workspace/your_files/game2-mesa-polish12')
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
await waitFor('title/menu', st => st.state === 'menu')
await page.waitForTimeout(600)

await page.evaluate(() => window.__game.startRun(window.__game.map.id))
await waitFor('build phase', st => st.state === 'build')
await page.waitForTimeout(500)

// 1. Verify wave-gated hotbar on Raid 1 + screenshot locked-weapon.png
const gateAudit = await page.evaluate(() => {
  const g = window.__game
  const btnOf = (id) => document.querySelector(`.gd-weapon[data-id="${id}"]`)
  const frostBtn = btnOf('frost')
  const gatBtn = btnOf('gatling')
  const teslaBtn = btnOf('tesla')
  const balBtn = btnOf('ballista')
  g.selectWeapon('frost')
  const armedFrost = g.selectedWeapon
  // Scroll hotbar slightly so locked weapons are clearly visible in locked-weapon.png
  const hb = document.querySelector('.gd-hotbar')
  if (hb) hb.scrollLeft = 90
  return {
    balLocked: balBtn?.dataset.locked,
    frostLocked: frostBtn?.dataset.locked,
    frostText: frostBtn?.textContent?.trim() || '',
    gatLocked: gatBtn?.dataset.locked,
    gatText: gatBtn?.textContent?.trim() || '',
    teslaLocked: teslaBtn?.dataset.locked,
    teslaText: teslaBtn?.textContent?.trim() || '',
    armedFrost,
    nextUnlock: g.snapshot().nextWaveUnlock,
    maxWeaponLevel: g.snapshot().maxWeaponLevel,
  }
})
console.log('wave-gate audit (R1):', JSON.stringify(gateAudit))
if (gateAudit.maxWeaponLevel !== 25) throw new Error('expected maxWeaponLevel=25')
if (gateAudit.balLocked !== '0') throw new Error('ballista should be unlocked at R1')
if (gateAudit.frostLocked !== '1' || !gateAudit.frostText.includes('Clear Raid 2')) throw new Error('frost lock text wrong: ' + JSON.stringify(gateAudit))
if (gateAudit.gatLocked !== '1' || !gateAudit.gatText.includes('Clear Raid 2')) throw new Error('repeater lock text wrong: ' + JSON.stringify(gateAudit))
if (gateAudit.teslaLocked !== '1' || !gateAudit.teslaText.includes('Meta') || !gateAudit.teslaText.includes('Raid 3')) throw new Error('tesla lock text wrong: ' + JSON.stringify(gateAudit))
if (gateAudit.armedFrost !== null) throw new Error('locked weapon should not arm')
await page.waitForTimeout(250)
await shot('locked-weapon.png')

// Reset hotbar scroll
await page.evaluate(() => { const hb = document.querySelector('.gd-hotbar'); if (hb) hb.scrollLeft = 0 })

// 2. Place turrets + invalid path rejection
const placed = await page.evaluate(() => {
  const g = window.__game
  const route = g.map.routes[0]
  const mid = route[Math.floor(route.length / 2)]
  const results = {}
  g.selectWeapon(g.hotbarWeapons[0].id)
  results.invalidOnPath = g.tryPlace(mid[0], mid[1])
  let placedCount = 0
  for (let y = 320; y < g.worldH - 320 && placedCount < 5; y += 72) {
    for (let x = 80; x < g.worldW - 80 && placedCount < 5; x += 72) {
      if (g.placementValid(x, y)) {
        const w = g.hotbarWeapons[placedCount % 2]
        g.selectedWeapon = w.id
        if (g.tryPlace(x, y)) placedCount++
      }
    }
  }
  results.placed = placedCount
  g.selectWeapon(null, true)
  return results
})
console.log('placement:', JSON.stringify(placed))
if (placed.invalidOnPath !== false) throw new Error('path placement was not rejected')
if (placed.placed < 4) throw new Error('too few turrets placed: ' + placed.placed)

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

  // Test Tap-Select Merge fallback: select t0 -> startMergeSelect() -> merge into t1
  const c0 = placeAt('cannon', 0)
  const c1 = placeAt('cannon', 1)
  const spotsBefore = g.turrets.length
  g.selectTurret(c0)
  const tapStarted = g.startMergeSelect()
  const merge1 = g.mergeTurrets(g.mergeSelectSource, c1)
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
    merge1, merge2, merge3, merge4Fail,
    resumed, persistedT3Tier: persistedT3?.mergeTier ?? -1,
    cannonTiers: tierCan.map(t => ({ tier: t.mergeTier, tex: t.sprite.texture.key, scale: Math.round(t.sprite.scaleX * 100) / 100, dmg: Math.round(t.stats.damage) })),
    details: g.snapshot().turretDetails.slice(0, 4),
  }
})
console.log('merge tiers & persistence audit:', JSON.stringify(tierAudit))
if (!tierAudit.tapStarted) throw new Error('Tap-select merge failed to start')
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
  g.startWave()
  g.speed = 2
})

await waitFor('battle streaming river', st => st.state === 'battle' && st.enemies >= 950 && st.kills >= 40, 60000)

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

// 7. Quick regression check: Raid 1 clear -> Draft -> Raid 2 unlock -> Raid 3 event
await page.evaluate(() => {
  const g = window.__game
  g.startRun(g.map.id)
  g.startWave()
  g.spawnLeft = 0
  for (const e of [...g.enemies]) g.killEnemy(e)
})
await waitFor('raid 1 cleared -> draft open', st => st.state === 'build' && st.raid >= 1 && st.draftOpen === true, 30000)
const draftCheck = await page.evaluate(() => {
  const g = window.__game
  const cards = g.currentDraft || []
  const upg = cards.find(c => c.category === 'weapon_upgrade')
  if (upg) g.pickDraftCard(upg.id)
  else g.skipDraft()
  return { hadUpgradeCard: !!upg }
})
if (!draftCheck.hadUpgradeCard) throw new Error('Raid 1 draft missing FREE weapon upgrade card')

await page.evaluate(() => {
  const g = window.__game
  g.startWave()
  g.spawnLeft = 0
  for (const e of [...g.enemies]) g.killEnemy(e)
})
await waitFor('raid 2 cleared -> draft open', st => st.state === 'build' && st.raid >= 2 && st.draftOpen === true, 30000)
const r2Unlock = await page.evaluate(() => {
  const g = window.__game
  g.skipDraft()
  return { runWeapons: [...g.runWeapons] }
})
if (!r2Unlock.runWeapons.includes('frost') || !r2Unlock.runWeapons.includes('gatling')) {
  throw new Error('Raid 2 wave-gate unlock failed: ' + JSON.stringify(r2Unlock))
}

console.log('page errors:', errors.length ? errors : 'none')
await browser.close()
if (server) server.close()
if (errors.length) process.exit(2)
console.log('ALL CHECKS PASSED')
