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
const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
const errors = []
page.on('pageerror', e => errors.push(String(e)))
page.on('console', m => { if (m.type() === 'error' && !errors.includes(m.text())) errors.push('console: ' + m.text()) })

const snap = () => page.evaluate(() => window.__game?.snapshot())
async function waitFor(label, fn, timeout = 60000) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    const s = await snap().catch(() => null)
    if (s && fn(s)) { console.log('OK ', label, JSON.stringify(s)); return s }
    await page.waitForTimeout(300)
  }
  throw new Error(`TIMEOUT ${label}; last=${JSON.stringify(await snap().catch(() => null))} errors=${errors.join(' | ')}`)
}
const shot = (name) => page.screenshot({ path: path.join(SHOTS, name) })

await page.goto(url)
await page.waitForTimeout(2500)
await shot('1-title.png')
let s = await waitFor('title/menu', st => st.state === 'menu')

// Drive via QA hooks + real DOM clicks where possible
await page.evaluate(() => { window.__game.ui.showMapSelect(window.__game.save, window.__game.MAPS) }).catch(() => {})
await page.waitForTimeout(600)
await shot('2-map-select.png')

await page.evaluate(() => window.__game.startRun(window.__game.map.id, 'campaign'))
s = await waitFor('build phase', st => st.state === 'build')
await page.waitForTimeout(800)
await shot('3-build.png')

// Place turrets programmatically through the real placement path, plus one invalid
const placed = await page.evaluate(() => {
  const g = window.__game
  const route = g.map.routes[0]
  const mid = route[Math.floor(route.length / 2)]
  g.coins = 5000
  const results = {}
  g.selectWeapon(g.hotbarWeapons[0].id)
  results.invalidOnPath = g.tryPlace(mid[0], mid[1])
  // find valid wall spots near the route
  let placedCount = 0
  for (let x = 160; x < 1800 && placedCount < 8; x += 90) {
    for (let y = 120; y < 980 && placedCount < 8; y += 90) {
      if (g.placementValid(x, y)) {
        const pool = g.hotbarWeapons.filter(w => w.id !== 'burrow-pit')
        const w = pool[placedCount % Math.min(4, pool.length)]
        if (w.id !== 'burrow-pit') { g.selectedWeapon = w.id; if (g.tryPlace(x, y)) placedCount++ }
      }
    }
  }
  results.placed = placedCount
  if (g.map.mechanic?.type === 'burrow') {
    results.pit = g.digPit(mid[0], mid[1])
  }
  g.selectWeapon(null, true)
  return results
})
console.log('placement:', JSON.stringify(placed))
if (placed.invalidOnPath !== false) throw new Error('path placement was not rejected')
if (placed.placed < 4) throw new Error('too few turrets placed: ' + placed.placed)
await page.waitForTimeout(600)
await shot('4-build-placed.png')

await page.evaluate(() => window.__game.startWave())
s = await waitFor('battle streaming', st => st.state === 'battle' && (st.enemies >= 15 || st.kills >= 10), 90000)
const fps = await page.evaluate(() => new Promise(res => {
  let frames = 0; const t0 = performance.now()
  const tick = () => { frames++; if (performance.now() - t0 < 3000) requestAnimationFrame(tick); else res(Math.round(frames / ((performance.now() - t0) / 1000))) }
  requestAnimationFrame(tick)
}))
console.log(`FPS with ${s.enemies} enemies: ~${fps} (headless software render)`)
await shot('5-battle.png')
s = await waitFor('kills flowing', st => st.kills >= 20, 90000)
await shot('6-killzone.png')

// ability
await page.evaluate(() => { const g = window.__game; g.armAbility('missile'); const e = g.enemies[0]; if (e) g.fireAbility('missile', e.x, e.y) })
await page.waitForTimeout(700)
await shot('7-ability.png')

// force wave end through real death path
await page.evaluate(() => {
  const g = window.__game
  g.spawnLeft = 0
  for (const e of [...g.enemies]) g.killEnemy(e)
})
s = await waitFor('wave cleared -> build', st => st.state === 'build' && st.wave >= 1, 30000)
await shot('8-wave-clear-build.png')

// meta shop screenshot
await page.evaluate(() => { const g = window.__game; g.save.meta += 500; g.ui.showMeta(g.save, g.META_UPGRADES) }).catch(() => {})
await page.waitForTimeout(600)
await shot('9-meta-shop.png')

console.log('page errors:', errors.length ? errors : 'none')
await browser.close()
if (server) server.close()
if (errors.length) process.exit(2)
console.log('ALL CHECKS PASSED')
