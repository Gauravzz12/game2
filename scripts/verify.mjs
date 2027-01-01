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
    if (s && fn(s)) { console.log('OK ', label, JSON.stringify({ state: s.state, raid: s.raid, enemies: s.enemies, kills: s.kills, turrets: s.turrets, draftOpen: s.draftOpen, weaponLevels: s.weaponLevels })); return s }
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

// Verify turret panel: Lv 1/10, NO coin UPGRADE / overclock buttons, draft-only hint
const panelAudit = await page.evaluate(() => {
  const g = window.__game
  g.selectTurret(g.turrets[0])
  const panel = document.querySelector('.gd-turret-panel')
  return {
    visible: panel && !panel.hidden,
    text: panel?.textContent || '',
    hasCoinUpgrade: !!panel?.querySelector('[data-act="turret-upgrade"]'),
    hasOverclock: !!panel?.querySelector('[data-act="turret-overclock"]'),
  }
})
if (!panelAudit.visible || !panelAudit.text.includes('Lv 1/10')) throw new Error('turret panel missing Lv 1/10: ' + JSON.stringify(panelAudit))
if (panelAudit.hasCoinUpgrade || panelAudit.hasOverclock) throw new Error('legacy turret coin upgrade/overclock still present!')
await shot('4b-turret-panel.png')
await page.evaluate(() => window.__game.selectTurret(null))

// Verify KEEP menu: repair & fortify only, zero weapon rows
const keepAudit = await page.evaluate(() => {
  const g = window.__game
  g.openUpgrades()
  const scr = document.querySelector('.gd-screen')
  const weaponBtns = scr?.querySelectorAll('[data-kind="weapon"], [data-kind="ability"]').length || 0
  const text = scr?.textContent || ''
  g.ui.hideScreens()
  return { weaponBtns, text }
})
if (keepAudit.weaponBtns !== 0 || !keepAudit.text.includes('Keep Defense')) throw new Error('Keep menu still has weapon/ability upgrades: ' + JSON.stringify(keepAudit))

// Start wave and verify dense horde streaming
await page.evaluate(() => window.__game.startWave())
s = await waitFor('battle streaming', st => st.state === 'battle' && st.enemies >= 250, 90000)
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

// Force wave clear -> opens 1-of-3 Draft modal
await page.evaluate(() => {
  const g = window.__game
  g.spawnLeft = 0
  for (const e of [...g.enemies]) g.killEnemy(e)
})
s = await waitFor('wave cleared -> draft open', st => st.state === 'build' && st.raid >= 1 && st.draftOpen === true, 30000)
await page.waitForTimeout(450)
await shot('8-draft.png')

// Verify draft has a weapon_upgrade card showing Lv 1 -> Lv 2 (or Lv 3) and picking it upgrades weapon type without maxing
const draftAudit = await page.evaluate(() => {
  const g = window.__game
  const cards = g.currentDraft || []
  const upg = cards.find(c => c.category === 'weapon_upgrade')
  if (!upg) return { ok: false, cards: cards.map(c => ({ id: c.id, cat: c.category, sub: c.subtitle })) }
  const wid = upg.payload.weaponId
  const before = g.weaponLevel(wid)
  g.pickDraftCard(upg.id)
  const after = g.weaponLevel(wid)
  const turretLevels = g.turrets.filter(t => t.weapon.id === wid).map(t => t.level)
  return { ok: true, wid, subtitle: upg.subtitle, desc: upg.desc, before, after, turretLevels }
})
console.log('draft audit:', JSON.stringify(draftAudit))
if (!draftAudit.ok || draftAudit.after <= draftAudit.before || draftAudit.after >= 10) {
  throw new Error('draft weapon upgrade check failed: ' + JSON.stringify(draftAudit))
}
await page.waitForTimeout(400)
await shot('8b-post-draft-build.png')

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
