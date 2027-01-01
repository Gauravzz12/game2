// Headless play-through QA for Graveyard Defense.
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
const SHOTS = path.join(os.homedir(), 'workspace/your_files/graveyard-defense')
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
const page = await browser.newPage({ viewport: { width: 412, height: 915 } })
const errors = []
page.on('pageerror', e => errors.push(String(e)))
page.on('console', m => { if (m.type() === 'error' && !errors.includes(m.text())) errors.push('console: ' + m.text()) })

const snap = () => page.evaluate(() => window.__game?.snapshot())
async function waitFor(label, fn, timeout = 60000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    const s = await snap().catch(() => null)
    if (s && fn(s)) { console.log('OK ', label, JSON.stringify({ state: s.state, raid: s.raid, enemies: s.enemies, kills: s.kills, turrets: s.turrets, draftOpen: s.draftOpen, eventOpen: s.eventOpen, weaponLevels: s.weaponLevels })); return s }
    await page.waitForTimeout(300)
  }
  throw new Error(`TIMEOUT ${label}; last=${JSON.stringify(await snap().catch(() => null))} errors=${errors.join(' | ')}`)
}
const shot = (name) => page.screenshot({ path: path.join(SHOTS, name), timeout: 60000 })

await page.goto(url, { waitUntil: 'domcontentloaded' })
let s = await waitFor('title/menu', st => st.state === 'menu')
await page.waitForTimeout(800)
await shot('1-title.png')

await page.evaluate(() => { window.__game.ui.showMapSelect(window.__game.save, window.__game.MAPS) }).catch(() => {})
await page.waitForTimeout(500)
await shot('2-map-select.png')

await page.evaluate(() => window.__game.startRun(window.__game.map.id))
s = await waitFor('build phase', st => st.state === 'build')
await page.waitForTimeout(700)
await shot('3-build.png')

// Verify wave-gated hotbar on Raid 1: ballista/cannon unlocked, frost/gatling locked with "Clear Raid 2", tesla with "Meta · Raid 3"
const gateAudit = await page.evaluate(() => {
  const g = window.__game
  const btnOf = (id) => document.querySelector(`.gd-weapon[data-id="${id}"]`)
  const frostBtn = btnOf('frost')
  const gatBtn = btnOf('gatling')
  const teslaBtn = btnOf('tesla')
  const balBtn = btnOf('ballista')
  g.selectWeapon('frost')
  const armedFrost = g.selectedWeapon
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
if (gateAudit.maxWeaponLevel !== 25) throw new Error('expected maxWeaponLevel=25: ' + JSON.stringify(gateAudit))
if (gateAudit.balLocked !== '0') throw new Error('ballista should be unlocked at R1')
if (gateAudit.frostLocked !== '1' || !gateAudit.frostText.includes('Clear Raid 2')) throw new Error('frost should be locked with Clear Raid 2: ' + JSON.stringify(gateAudit))
if (gateAudit.gatLocked !== '1' || !gateAudit.gatText.includes('Clear Raid 2')) throw new Error('repeater should be locked with Clear Raid 2: ' + JSON.stringify(gateAudit))
if (gateAudit.teslaLocked !== '1' || !gateAudit.teslaText.includes('Meta') || !gateAudit.teslaText.includes('Raid 3')) throw new Error('tesla should label both Meta and Raid 3: ' + JSON.stringify(gateAudit))
if (gateAudit.armedFrost !== null) throw new Error('locked weapon should not arm when selected')
if (!gateAudit.nextUnlock || !gateAudit.nextUnlock.includes('Clear Raid 2')) throw new Error('missing nextWaveUnlock hint: ' + JSON.stringify(gateAudit))

// Place turrets programmatically through the real placement path, plus one invalid
const placed = await page.evaluate(() => {
  const g = window.__game
  const route = g.map.routes[0]
  const mid = route[Math.floor(route.length / 2)]
  const results = {}
  g.selectWeapon(g.hotbarWeapons[0].id)
  results.invalidOnPath = g.tryPlace(mid[0], mid[1])
  let placedCount = 0
  for (let x = 80; x < g.worldW - 80 && placedCount < g.maxSpots; x += 72) {
    for (let y = 160; y < g.worldH - 160 && placedCount < g.maxSpots; y += 72) {
      if (g.placementValid(x, y)) {
        const w = g.hotbarWeapons[placedCount % g.hotbarWeapons.length]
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
await page.waitForTimeout(500)
await shot('4-build-placed.png')

// Verify turret panel: Lv 1/25, points to UPGRADE screen, NO legacy per-turret coin upgrade/overclock
const panelAudit = await page.evaluate(() => {
  const g = window.__game
  g.selectTurret(g.turrets[0])
  const panel = document.querySelector('.gd-turret-panel')
  return {
    visible: panel && !panel.hidden,
    text: panel?.textContent || '',
    hasLegacyUpgrade: !!panel?.querySelector('[data-act="turret-upgrade"]'),
    hasOverclock: !!panel?.querySelector('[data-act="turret-overclock"]'),
    hasUpgradeScreenLink: !!panel?.querySelector('[data-act="upgrades-open"]'),
  }
})
if (!panelAudit.visible || !panelAudit.text.includes('Lv 1/25')) throw new Error('turret panel missing Lv 1/25: ' + JSON.stringify(panelAudit))
if (panelAudit.hasLegacyUpgrade || panelAudit.hasOverclock) throw new Error('legacy turret coin upgrade/overclock still present!')
if (!panelAudit.hasUpgradeScreenLink) throw new Error('turret panel missing UPGRADE screen shortcut')
await shot('4b-turret-panel.png')
await page.evaluate(() => window.__game.selectTurret(null))

// Verify between-wave UPGRADE screen: unlocked weapon rows (Lv X/25, DMG now->next, x1/x10/MAX) + Keep repair/fortify + Lv25 cap
const upgAudit = await page.evaluate(() => {
  const g = window.__game
  const origCoins = g.coins
  const origLv = { ...g.weaponLevels }
  g.coins = 500000
  g.openUpgrades()
  const scr = document.querySelector('.gd-screen')
  const rowsBefore = scr?.querySelectorAll('.gd-upg-row').length || 0
  const hasX1 = !!scr?.querySelector('[data-act="buy-weapon-upgrade"][data-id="ballista"][data-mode="1"]')
  const hasX10 = !!scr?.querySelector('[data-act="buy-weapon-upgrade"][data-id="ballista"][data-mode="10"]')
  const hasMax = !!scr?.querySelector('[data-act="buy-weapon-upgrade"][data-id="ballista"][data-mode="max"]')
  const hasKeep = (scr?.textContent || '').includes('Keep Defense')
  const dmgArrow = (scr?.textContent || '').includes('→')

  // Buy x1, then x10, then MAX -> must cap cleanly at Lv 25!
  const bought1 = g.buyWeaponUpgrade('ballista', 1)
  const lvAfter1 = g.weaponLevel('ballista')
  const bought10 = g.buyWeaponUpgrade('ballista', 10)
  const lvAfter10 = g.weaponLevel('ballista')
  const boughtMax = g.buyWeaponUpgrade('ballista', 'max')
  const lvAfterMax = g.weaponLevel('ballista')
  const boughtOverCap = g.buyWeaponUpgrade('ballista', 1)
  const scrAfterMax = document.querySelector('.gd-screen')?.textContent || ''
  return {
    rowsBefore, hasX1, hasX10, hasMax, hasKeep, dmgArrow,
    bought1, lvAfter1, bought10, lvAfter10, boughtMax, lvAfterMax, boughtOverCap,
    shows25: scrAfterMax.includes('Lv 25/25'),
    showsGrandmaster: scrAfterMax.includes('Grandmaster'),
    origCoins, origLv,
  }
})
console.log('upgrade screen audit:', JSON.stringify(upgAudit))
if (upgAudit.rowsBefore < 2 || !upgAudit.hasX1 || !upgAudit.hasX10 || !upgAudit.hasMax || !upgAudit.hasKeep || !upgAudit.dmgArrow) {
  throw new Error('upgrade screen missing required weapon/keep rows: ' + JSON.stringify(upgAudit))
}
if (!upgAudit.bought1 || upgAudit.lvAfter1 !== 2 || !upgAudit.bought10 || upgAudit.lvAfter10 !== 12 || !upgAudit.boughtMax || upgAudit.lvAfterMax !== 25 || upgAudit.boughtOverCap !== false) {
  throw new Error('coin upgrade x1/x10/MAX or Lv25 cap failed: ' + JSON.stringify(upgAudit))
}
if (!upgAudit.shows25 || !upgAudit.showsGrandmaster) {
  throw new Error('Lv 25/25 or Grandmaster milestone text missing: ' + JSON.stringify(upgAudit))
}
await shot('4c-upgrade-screen.png')

// Restore fresh starting levels/coins (plus buy 1 real x1 upgrade for clean play-through)
await page.evaluate(({ origCoins, origLv }) => {
  const g = window.__game
  g.coins = origCoins
  g.weaponLevels = { ...origLv }
  for (const t of g.turrets) {
    t.level = g.weaponLevel(t.weapon.id)
    t.stats = g.computeStats(t)
    g.applyTurretMilestoneTint(t)
  }
  g.drawTurretMeta()
  g.ui.hideScreens()
  g.refreshHotbar()
  g.pushHUD()
}, { origCoins: upgAudit.origCoins, origLv: upgAudit.origLv })

// Start wave and verify dense horde streaming + upgrade screen blocked during battle
await page.evaluate(() => window.__game.startWave())
s = await waitFor('battle streaming', st => st.state === 'battle' && st.enemies >= 250, 90000)
const battleUpgBlocked = await page.evaluate(() => {
  const g = window.__game
  g.openUpgrades()
  const scrHidden = document.querySelector('.gd-screen')?.hidden
  const buyRes = g.buyWeaponUpgrade('ballista', 1)
  return { scrHidden, buyRes }
})
if (!battleUpgBlocked.scrHidden || battleUpgBlocked.buyRes !== false) {
  throw new Error('upgrades should be blocked during battle: ' + JSON.stringify(battleUpgBlocked))
}
const fps = await page.evaluate(() => new Promise(res => {
  let frames = 0; const t0 = performance.now()
  const tick = () => { frames++; if (performance.now() - t0 < 2500) requestAnimationFrame(tick); else res(Math.round(frames / ((performance.now() - t0) / 1000))) }
  requestAnimationFrame(tick)
}))
console.log(`FPS with ${s.enemies} enemies: ~${fps} (headless software render)`)
await shot('5-battle.png')
s = await waitFor('kills flowing', st => st.kills >= 20, 90000)
await shot('6-killzone.png')

// Fire active ability
await page.evaluate(() => { const g = window.__game; g.armAbility('missile'); const e = g.enemies[0]; if (e) g.fireAbility('missile', e.x, e.y) })
await page.waitForTimeout(600)
await shot('7-ability.png')

// Force Raid 1 clear -> opens 1-of-3 Draft modal
await page.evaluate(() => {
  const g = window.__game
  g.spawnLeft = 0
  for (const e of [...g.enemies]) g.killEnemy(e)
})
s = await waitFor('raid 1 cleared -> draft open', st => st.state === 'build' && st.raid >= 1 && st.draftOpen === true, 30000)
await page.waitForTimeout(450)
await shot('8-draft.png')

// Verify Raid 1 draft respects wave gates (no gated weapons!) and FREE weapon level card works
const draftAudit = await page.evaluate(() => {
  const g = window.__game
  const cards = g.currentDraft || []
  const gatedOffered = cards.filter(c => {
    const wid = c.payload?.weaponId
    if (!wid) return false
    return wid !== 'ballista' && wid !== 'cannon'
  })
  const upg = cards.find(c => c.category === 'weapon_upgrade')
  if (!upg) return { ok: false, gatedCount: gatedOffered.length, cards: cards.map(c => ({ id: c.id, cat: c.category, tag: c.tag, sub: c.subtitle })) }
  const wid = upg.payload.weaponId
  const before = g.weaponLevel(wid)
  const isFree = (upg.tag || '').includes('FREE') && (upg.subtitle || '').includes('FREE')
  g.pickDraftCard(upg.id)
  const after = g.weaponLevel(wid)
  const turretLevels = g.turrets.filter(t => t.weapon.id === wid).map(t => t.level)
  return { ok: true, gatedCount: gatedOffered.length, wid, tag: upg.tag, subtitle: upg.subtitle, isFree, before, after, turretLevels }
})
console.log('draft R1 audit:', JSON.stringify(draftAudit))
if (draftAudit.gatedCount > 0) throw new Error('Raid 1 draft offered wave-gated weapons: ' + JSON.stringify(draftAudit))
if (!draftAudit.ok || !draftAudit.isFree || draftAudit.after <= draftAudit.before) {
  throw new Error('draft FREE weapon upgrade check failed: ' + JSON.stringify(draftAudit))
}
await page.waitForTimeout(350)
await shot('8b-post-draft-build.png')

// Clear Raid 2 -> verify Frost & Repeater wave gate UNLOCKS!
await page.evaluate(() => {
  const g = window.__game
  g.startWave()
  g.spawnLeft = 0
  for (const e of [...g.enemies]) g.killEnemy(e)
})
s = await waitFor('raid 2 cleared -> draft open', st => st.state === 'build' && st.raid >= 2 && st.draftOpen === true, 30000)
const gateR2Audit = await page.evaluate(() => {
  const g = window.__game
  const banner = document.querySelector('.gd-draft-unlock-banner')?.textContent?.trim() || ''
  g.skipDraft()
  const frostBtn = document.querySelector('.gd-weapon[data-id="frost"]')
  const gatBtn = document.querySelector('.gd-weapon[data-id="gatling"]')
  return {
    runWeapons: [...g.runWeapons],
    banner,
    frostLocked: frostBtn?.dataset.locked,
    gatLocked: gatBtn?.dataset.locked,
    nextUnlock: g.snapshot().nextWaveUnlock,
  }
})
console.log('wave-gate R2 unlock audit:', JSON.stringify(gateR2Audit))
if (!gateR2Audit.runWeapons.includes('frost') || !gateR2Audit.runWeapons.includes('gatling')) {
  throw new Error('Frost/Repeater did not unlock after Raid 2 clear: ' + JSON.stringify(gateR2Audit))
}
if (gateR2Audit.frostLocked !== '0' || gateR2Audit.gatLocked !== '0') {
  throw new Error('Frost/Repeater still locked in hotbar after Raid 2 clear: ' + JSON.stringify(gateR2Audit))
}
if (!gateR2Audit.banner.includes('New weapon unlocked')) {
  throw new Error('Missing New weapon unlocked banner after Raid 2 clear: ' + JSON.stringify(gateR2Audit))
}

// Clear Raid 3 -> verify Between-Wave Event opens after Draft and is skippable
await page.evaluate(() => {
  const g = window.__game
  g.startWave()
  g.spawnLeft = 0
  for (const e of [...g.enemies]) g.killEnemy(e)
})
s = await waitFor('raid 3 cleared -> draft open', st => st.state === 'build' && st.raid >= 3 && st.draftOpen === true, 30000)
await page.evaluate(() => window.__game.skipDraft())
s = await waitFor('raid 3 event open', st => st.eventOpen === true, 15000)
await page.waitForTimeout(300)
await shot('8c-between-wave-event.png')
const eventAudit = await page.evaluate(() => {
  const g = window.__game
  const ev = g.currentEvent
  const opts = document.querySelectorAll('.gd-event-card').length
  g.skipBetweenWaveEvent()
  return { id: ev?.id, title: ev?.title, opts, stillOpen: g.awaitingEvent }
})
console.log('between-wave event audit:', JSON.stringify(eventAudit))
if (eventAudit.opts !== 2 || eventAudit.stillOpen !== false) {
  throw new Error('Between-wave event check failed: ' + JSON.stringify(eventAudit))
}

// Meta shop screenshot + Next Unlock banner check
const metaAudit = await page.evaluate(() => {
  const g = window.__game
  g.save.meta = 24
  g.ui.showMeta(g.save, g.META_UPGRADES)
  const nextEl = document.querySelector('.gd-meta-next')
  return { hasNextBanner: !!nextEl, text: nextEl?.textContent?.trim() || '' }
})
console.log('meta audit:', JSON.stringify(metaAudit))
if (!metaAudit.hasNextBanner) throw new Error('Meta shop missing NEXT UNLOCK banner')
await page.waitForTimeout(500)
await shot('9-meta-shop.png')

console.log('page errors:', errors.length ? errors : 'none')
await browser.close()
if (server) server.close()
if (errors.length) process.exit(2)
console.log('ALL CHECKS PASSED')
