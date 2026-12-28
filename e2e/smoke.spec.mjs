import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { chromium } from '@playwright/test'
import { PNG } from 'pngjs'

const HOST = '127.0.0.1'
const SHOTS_DIR =
  process.env.QA_SHOTS_DIR || path.join(os.tmpdir(), 'four-gates-qa-shots')

fs.mkdirSync(SHOTS_DIR, { recursive: true })

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function getFreePort() {
  if (process.env.QA_PORT) return Number(process.env.QA_PORT)
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.unref()
    srv.on('error', reject)
    srv.listen(0, HOST, () => {
      const addr = srv.address()
      srv.close(() => resolve(addr.port))
    })
  })
}

async function waitForServer(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs
  let lastErr = null
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url)
      if (res.ok) return
      lastErr = new Error(`HTTP ${res.status}`)
    } catch (err) {
      lastErr = err
    }
    await sleep(200)
  }
  throw new Error(`Preview server did not start in ${timeoutMs}ms: ${lastErr}`)
}

function startPreviewServer(port) {
  const viteBin = path.resolve(process.cwd(), 'node_modules/vite/bin/vite.js')
  const child = spawn(
    process.execPath,
    [viteBin, 'preview', '--port', String(port), '--host', HOST, '--strictPort', '--bypass-lock'],
    {
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    },
  )
  let output = ''
  child.stdout?.on('data', (d) => {
    output += d.toString()
  })
  child.stderr?.on('data', (d) => {
    output += d.toString()
  })
  child.getOutput = () => output
  return child
}

function stopPreviewServer(child) {
  if (!child || child.exitCode !== null) return
  try {
    process.kill(-child.pid, 'SIGTERM')
  } catch {
    try {
      child.kill('SIGTERM')
    } catch {
      // ignore already exited
    }
  }
}

function analyzePng(buffer) {
  const png = PNG.sync.read(buffer)
  const { width, height, data } = png
  const stride = Math.max(1, Math.floor((width * height) / 4000))
  const uniqueColors = new Set()
  let nonZeroAlpha = 0
  let totalLuminance = 0
  let samples = 0
  for (let i = 0; i < width * height; i += stride) {
    const idx = i * 4
    const r = data[idx]
    const g = data[idx + 1]
    const b = data[idx + 2]
    const a = data[idx + 3]
    if (a > 0) nonZeroAlpha++
    const q = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
    uniqueColors.add(q)
    totalLuminance += 0.2126 * r + 0.7152 * g + 0.0722 * b
    samples++
  }
  return {
    width,
    height,
    png,
    uniqueColors: uniqueColors.size,
    nonZeroAlphaRatio: samples ? nonZeroAlpha / samples : 0,
    meanLuminance: samples ? totalLuminance / samples : 0,
  }
}

function diffPngBuffers(bufA, bufB) {
  const a = PNG.sync.read(bufA)
  const b = PNG.sync.read(bufB)
  assert.equal(a.width, b.width, 'Canvas screenshot width changed')
  assert.equal(a.height, b.height, 'Canvas screenshot height changed')
  const totalPixels = a.width * a.height
  let changed = 0
  for (let i = 0; i < a.data.length; i += 4) {
    const dr = Math.abs(a.data[i] - b.data[i])
    const dg = Math.abs(a.data[i + 1] - b.data[i + 1])
    const db = Math.abs(a.data[i + 2] - b.data[i + 2])
    if (dr + dg + db > 12) changed++
  }
  return { changed, totalPixels, ratio: changed / totalPixels }
}

async function assertNoHorizontalOverflow(page, label) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }))
  assert.ok(
    metrics.scrollWidth <= metrics.innerWidth + 1,
    `[${label}] Horizontal overflow: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
  )
}

async function assertCanvasLiveAndAnimating(page, label, delayMs = 600) {
  const canvas = page.locator('canvas').first()
  await canvas.waitFor({ state: 'visible', timeout: 10000 })
  const box = await canvas.boundingBox()
  assert.ok(box && box.width > 100 && box.height > 100, `[${label}] Canvas box invalid: ${JSON.stringify(box)}`)
  const snapA = await canvas.screenshot()
  await sleep(delayMs)
  const snapB = await canvas.screenshot()
  const statsA = analyzePng(snapA)
  assert.ok(
    statsA.uniqueColors >= 12 && statsA.nonZeroAlphaRatio > 0.95,
    `[${label}] Canvas appears blank/flat: uniqueColors=${statsA.uniqueColors}, alpha=${statsA.nonZeroAlphaRatio.toFixed(2)}`,
  )
  const diff = diffPngBuffers(snapA, snapB)
  assert.ok(
    diff.changed > 20,
    `[${label}] Canvas did not animate over ${delayMs}ms (changed=${diff.changed} px)`,
  )
  return { meanLuminance: statsA.meanLuminance, uniqueColors: statsA.uniqueColors, diff }
}

async function assertNoButtonOverlap(page, selector, label) {
  const issues = await page.evaluate((sel) => {
    const els = Array.from(document.querySelectorAll(sel)).filter((el) => {
      const style = window.getComputedStyle(el)
      const r = el.getBoundingClientRect()
      return style.visibility !== 'hidden' && style.display !== 'none' && r.width > 0 && r.height > 0
    })
    const problems = []
    for (let i = 0; i < els.length; i++) {
      const a = els[i].getBoundingClientRect()
      for (let j = i + 1; j < els.length; j++) {
        const b = els[j].getBoundingClientRect()
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left)
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
        if (ox > 2 && oy > 2) {
          problems.push({
            a: els[i].textContent?.trim() || els[i].getAttribute('aria-label'),
            b: els[j].textContent?.trim() || els[j].getAttribute('aria-label'),
            overlapX: Math.round(ox),
            overlapY: Math.round(oy),
          })
        }
      }
    }
    return problems
  }, selector)
  assert.equal(issues.length, 0, `[${label}] Overlapping buttons: ${JSON.stringify(issues)}`)
}

function attachErrorListeners(page, label, errors) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const line = `[${label}] console.error: ${msg.text()}`
      errors.push(line)
      console.error(line)
    }
  })
  page.on('pageerror', (err) => {
    const line = `[${label}] pageerror: ${err.message}`
    errors.push(line)
    console.error(line)
  })
  page.on('response', (res) => {
    if (res.status() >= 400) {
      const line = `[${label}] HTTP ${res.status()} ${res.url()}`
      errors.push(line)
      console.error(line)
    }
  })
}

async function runDesktopFlow(browser, baseUrl) {
  const label = 'desktop-1024x576'
  const errors = []
  const context = await browser.newContext({ viewport: { width: 1024, height: 576 } })
  const page = await context.newPage()
  attachErrorListeners(page, label, errors)

  try {
    await page.goto(baseUrl, { waitUntil: 'networkidle' })
    await page.evaluate(() => localStorage.clear())
    await page.reload({ waitUntil: 'networkidle' })

    // 1. Title screen + title_banner.png verification
    const bannerInfo = await page.evaluate(async () => {
      const img = document.querySelector('img.title-banner-img')
      if (!img) return null
      if (!img.complete) {
        await new Promise((resolve) => {
          img.addEventListener('load', resolve, { once: true })
          img.addEventListener('error', resolve, { once: true })
        })
      }
      return {
        src: img.currentSrc || img.src,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
      }
    })
    assert.ok(bannerInfo && bannerInfo.naturalWidth > 0, `[${label}] title_banner.png failed to load: ${JSON.stringify(bannerInfo)}`)
    await assertNoHorizontalOverflow(page, `${label}/title`)
    const titleShot = await page.screenshot({ path: path.join(SHOTS_DIR, 'title.png') })
    const titleStats = analyzePng(titleShot)
    assert.ok(titleStats.uniqueColors >= 20, `[${label}] Title screenshot appears blank`)

    // 2. Enter Hub Town Day
    await page.getByRole('button', { name: /PLAY/i }).click()
    await page.waitForFunction(() => Boolean(window.__FOUR_GATES__) && window.__FOUR_GATES__.phase === 'day', { timeout: 10000 })
    await sleep(400)
    const dayAnim = await assertCanvasLiveAndAnimating(page, `${label}/day`, 600)
    await assertNoHorizontalOverflow(page, `${label}/day`)
    await page.screenshot({ path: path.join(SHOTS_DIR, 'day_desktop.png') })

    // 3. Summon / Portal modal — roll 1× hero + 5× gems to unlock quest and grow roster
    await page.getByRole('button', { name: /Summon/i }).click()
    await page.getByRole('dialog', { name: 'Summon Portal' }).waitFor({ state: 'visible' })
    await page.getByRole('button', { name: /Summon ×1/i }).click()
    await page.locator('.summon-hero-info').first().waitFor({ state: 'visible' })
    await assertNoHorizontalOverflow(page, `${label}/portal`)
    await page.screenshot({ path: path.join(SHOTS_DIR, 'portal.png') })

    // Also roll 5× with starting 15 gems so q_summon_3 becomes claimable (+80 gold) and dock is richly populated
    const roll5Gems = page.getByRole('button', { name: /Summon ×5.*15/i })
    if (await roll5Gems.isEnabled()) {
      await roll5Gems.click()
      await page.waitForFunction(
        () => document.querySelectorAll('.summon-multi-card').length === 5,
        { timeout: 5000 },
      )
      const revealsCount = await page.locator('.summon-multi-card').count()
      assert.equal(revealsCount, 5, `[${label}] Expected 5 reveals from 5× gem roll`)
    }
    await page.getByRole('button', { name: '← Town' }).click()

    // 4. Squad modal — Heroes, Merge ★, Fusions tabs
    await page.getByRole('button', { name: /Squad/i }).click()
    const squadDialog = page.getByRole('dialog', { name: 'Squad, Merge and Fusions' })
    await squadDialog.waitFor({ state: 'visible' })
    await assertNoHorizontalOverflow(page, `${label}/squad-heroes`)
    await page.screenshot({ path: path.join(SHOTS_DIR, 'squad.png') })

    await squadDialog.getByRole('tab', { name: /Merge ★/i }).click()
    await assertNoHorizontalOverflow(page, `${label}/squad-merge`)
    await squadDialog.getByRole('tab', { name: /Fusions/i }).click()
    await assertNoHorizontalOverflow(page, `${label}/squad-fusions`)
    await squadDialog.getByRole('tab', { name: /Heroes/i }).click()
    await page.getByRole('button', { name: 'Close' }).click()

    // 5. Quests modal — claim quest if ready
    await page.getByRole('button', { name: 'Open Quests' }).click()
    const questsDialog = page.getByRole('dialog', { name: 'Quests' })
    await questsDialog.waitFor({ state: 'visible' })
    await assertNoHorizontalOverflow(page, `${label}/quests`)
    const claimBtn = questsDialog.getByRole('button', { name: /Claim!/i }).first()
    let questClaimed = false
    if (await claimBtn.isVisible().catch(() => false)) {
      await claimBtn.click()
      questClaimed = true
      await sleep(150)
      await questsDialog.locator('.modal-toast').waitFor({ state: 'visible' })
    }
    await page.screenshot({ path: path.join(SHOTS_DIR, 'quests.png') })
    await page.getByRole('button', { name: 'Close' }).click()

    // 6. Town modal (🏰 Town) — upgrade Mill (or first affordable building)
    await page.getByRole('button', { name: 'Open Town Upgrades' }).click()
    const townDialog = page.getByRole('dialog', { name: 'Town Upgrades' })
    await townDialog.waitFor({ state: 'visible' })
    await assertNoHorizontalOverflow(page, `${label}/town`)
    await townDialog.getByRole('tab', { name: /Mill/i }).click()
    const upgradeBtn = townDialog.getByRole('button', { name: /Upgrade/i })
    assert.ok(await upgradeBtn.isEnabled(), `[${label}] Expected Mill upgrade button to be enabled`)
    await upgradeBtn.click()
    await townDialog.locator('.modal-toast').waitFor({ state: 'visible' })
    const toastText = await townDialog.locator('.modal-toast').innerText()
    assert.match(toastText, /Lv 2/, `[${label}] Expected upgrade toast to mention Lv 2, got: ${toastText}`)
    await page.screenshot({ path: path.join(SHOTS_DIR, 'town.png') })
    await page.getByRole('button', { name: 'Close' }).click()

    // Also smoke-open Chapters & Settings for overflow / zero errors
    await page.getByRole('button', { name: /Chapters/i }).click()
    await page.getByRole('dialog').waitFor({ state: 'visible' })
    await assertNoHorizontalOverflow(page, `${label}/chapters`)
    await page.getByRole('button', { name: 'Close' }).click()

    await page.getByRole('button', { name: 'Open Settings' }).click()
    await page.getByRole('dialog').waitFor({ state: 'visible' })
    await assertNoHorizontalOverflow(page, `${label}/settings`)
    await page.getByRole('button', { name: 'Close' }).click()

    // 7. Start Night & combat loop
    await page.getByRole('button', { name: /START NIGHT/i }).click()
    await page.waitForFunction(() => window.__FOUR_GATES__?.phase === 'night', { timeout: 10000 })
    // Wait for twilight mood transition (~1.1s)
    await sleep(1300)

    const initialNightSnap = await page.evaluate(() => window.__FOUR_GATES__)
    const activeGates = Object.values(initialNightSnap.gates).filter((g) => g.active)
    assert.ok(activeGates.length > 0, `[${label}] Expected at least one active gate at Night`)
    const preferredGate = activeGates.find((g) => g.key === 'W' || g.key === 'E') || activeGates[0]
    await page.locator('.gate-strip button', { hasText: new RegExp(`^${preferredGate.key}`) }).click()
    await sleep(150)

    // Dispatch heroes via UI Hero Cards
    const enabledCards = page.locator('.hero-dock-scroll .hero-card:not([disabled])')
    let dispatched = 0
    for (let i = 0; i < 4; i++) {
      const count = await enabledCards.count()
      if (count === 0) break
      await enabledCards.first().click()
      dispatched++
      await sleep(180)
    }
    assert.ok(dispatched > 0, `[${label}] Expected to dispatch at least 1 hero via UI card`)

    // Wait ~2.5s for enemies & heroes to fight
    await sleep(2500)
    const midNightSnap = await page.evaluate(() => window.__FOUR_GATES__)
    assert.ok(midNightSnap.activeHeroes > 0, `[${label}] Expected activeHeroes > 0, got ${midNightSnap.activeHeroes}`)
    const nightAnim = await assertCanvasLiveAndAnimating(page, `${label}/night`, 600)

    // Verify 2× speed toggle
    const speedBtn = page.getByRole('button', { name: /Set speed 2x/i })
    await speedBtn.click()
    await page.waitForFunction(() => window.__FOUR_GATES__?.speed === 2, { timeout: 5000 })
    const fastSnap = await page.evaluate(() => window.__FOUR_GATES__)
    assert.equal(fastSnap.speed, 2, `[${label}] Expected speed === 2`)

    await assertNoHorizontalOverflow(page, `${label}/night`)
    await assertNoButtonOverlap(page, '.night-top-bar button', `${label}/night-top-bar`)
    await page.screenshot({ path: path.join(SHOTS_DIR, 'night_desktop.png') })

    // Brief Pause modal check
    await page.getByRole('button', { name: 'Pause' }).click()
    await page.getByRole('dialog', { name: 'Paused' }).waitFor({ state: 'visible' })
    await assertNoHorizontalOverflow(page, `${label}/pause`)
    await page.getByRole('button', { name: /Resume Battle/i }).click()
    await sleep(150)

    // 8. Save & reload persistence check
    const rawSave = await page.evaluate(() => localStorage.getItem('game2_save_v2'))
    assert.ok(rawSave, `[${label}] localStorage.getItem('game2_save_v2') missing`)
    const parsedSave = JSON.parse(rawSave)
    assert.equal(parsedSave.version, 3, `[${label}] Save version mismatch`)
    assert.ok(parsedSave.roster.length >= 4, `[${label}] Expected roster growth persisted, got ${parsedSave.roster.length}`)
    assert.ok(parsedSave.buildings.mill >= 2, `[${label}] Expected Mill upgrade persisted`)

    await page.reload({ waitUntil: 'networkidle' })
    await page.getByRole('button', { name: /PLAY/i }).click()
    await page.waitForFunction(() => window.__FOUR_GATES__?.phase === 'day', { timeout: 10000 })
    const restoredGold = await page.locator('.day-top-left .parch-pill[title="Gold"] strong').innerText()
    assert.equal(Number(restoredGold), parsedSave.gold, `[${label}] Gold mismatch after reload`)

    const restoredSaveAfter = await page.evaluate(() => JSON.parse(localStorage.getItem('game2_save_v2') || '{}'))
    assert.equal(restoredSaveAfter.roster?.length, parsedSave.roster.length, `[${label}] Roster mismatch after reload`)

    assert.equal(errors.length, 0, `${label} runtime errors:\n${errors.join('\n')}`)

    return {
      label,
      bannerInfo,
      dayLuminance: Number(dayAnim.meanLuminance.toFixed(1)),
      nightLuminance: Number(nightAnim.meanLuminance.toFixed(1)),
      dayDiffPx: dayAnim.diff.changed,
      nightDiffPx: nightAnim.diff.changed,
      questClaimed,
      dispatched,
      activeHeroes: midNightSnap.activeHeroes,
      activeEnemies: midNightSnap.activeEnemies,
      remainingEnemies: midNightSnap.remainingEnemies,
      rosterCount: parsedSave.roster.length,
      millLevel: parsedSave.buildings.mill,
      selectedGate: fastSnap.selectedGate,
    }
  } finally {
    await context.close()
  }
}

async function runMobileFlow(browser, baseUrl) {
  const label = 'mobile-844x390'
  const errors = []
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
  })
  const page = await context.newPage()
  attachErrorListeners(page, label, errors)

  try {
    await page.goto(baseUrl, { waitUntil: 'networkidle' })
    await page.evaluate(() => localStorage.clear())
    await page.reload({ waitUntil: 'networkidle' })

    await assertNoHorizontalOverflow(page, `${label}/title`)
    await page.screenshot({ path: path.join(SHOTS_DIR, 'title_mobile.png') })
    await page.getByRole('button', { name: /PLAY/i }).click()
    await page.waitForFunction(() => Boolean(window.__FOUR_GATES__) && window.__FOUR_GATES__.phase === 'day', { timeout: 10000 })
    await sleep(400)
    const dayAnim = await assertCanvasLiveAndAnimating(page, `${label}/day`, 600)
    await assertNoHorizontalOverflow(page, `${label}/day`)
    await assertNoButtonOverlap(page, '.day-top-right button', `${label}/day-top-right`)
    await assertNoButtonOverlap(page, '.day-bottom-dock button', `${label}/day-bottom-dock`)
    await page.screenshot({ path: path.join(SHOTS_DIR, 'day_mobile.png') })

    // Populate roster so we verify full-width scrollable Hero Dock at 844x390
    await page.getByRole('button', { name: /Summon/i }).click()
    await page.getByRole('dialog', { name: 'Summon Portal' }).waitFor({ state: 'visible' })
    await assertNoHorizontalOverflow(page, `${label}/portal`)
    await page.getByRole('button', { name: /Summon ×1/i }).click()
    const roll5Gems = page.getByRole('button', { name: /Summon ×5.*15/i })
    if (await roll5Gems.isEnabled()) await roll5Gems.click()
    await page.getByRole('button', { name: '← Town' }).click()

    await page.getByRole('button', { name: /Squad/i }).click()
    await page.getByRole('dialog', { name: 'Squad, Merge and Fusions' }).waitFor({ state: 'visible' })
    await assertNoHorizontalOverflow(page, `${label}/squad`)
    await page.getByRole('button', { name: 'Close' }).click()

    // Start Night on mobile
    await page.getByRole('button', { name: /START NIGHT/i }).click()
    await page.waitForFunction(() => window.__FOUR_GATES__?.phase === 'night', { timeout: 10000 })
    await sleep(1300)

    const nightSnap0 = await page.evaluate(() => window.__FOUR_GATES__)
    const activeGates = Object.values(nightSnap0.gates).filter((g) => g.active)
    const preferredGate = activeGates.find((g) => g.key === 'W' || g.key === 'E') || activeGates[0]
    await page.locator('.gate-strip button', { hasText: new RegExp(`^${preferredGate.key}`) }).click()
    await sleep(150)

    const enabledCards = page.locator('.hero-dock-scroll .hero-card:not([disabled])')
    let dispatched = 0
    for (let i = 0; i < 3; i++) {
      if ((await enabledCards.count()) === 0) break
      await enabledCards.first().click()
      dispatched++
      await sleep(180)
    }
    assert.ok(dispatched > 0, `[${label}] Expected mobile dispatch > 0`)

    await sleep(2500)
    const midNightSnap = await page.evaluate(() => window.__FOUR_GATES__)
    assert.ok(midNightSnap.activeHeroes > 0, `[${label}] Expected mobile activeHeroes > 0`)
    const nightAnim = await assertCanvasLiveAndAnimating(page, `${label}/night`, 600)

    await page.getByRole('button', { name: /Set speed 2x/i }).click()
    await page.waitForFunction(() => window.__FOUR_GATES__?.speed === 2, { timeout: 5000 })

    await assertNoHorizontalOverflow(page, `${label}/night`)
    await assertNoButtonOverlap(page, '.night-top-bar button', `${label}/night-top-bar`)
    await page.screenshot({ path: path.join(SHOTS_DIR, 'night_mobile.png') })

    // Verify localStorage saved
    const rawSave = await page.evaluate(() => localStorage.getItem('game2_save_v2'))
    assert.ok(rawSave, `[${label}] localStorage missing game2_save_v2`)

    assert.equal(errors.length, 0, `${label} runtime errors:\n${errors.join('\n')}`)

    return {
      label,
      dayLuminance: Number(dayAnim.meanLuminance.toFixed(1)),
      nightLuminance: Number(nightAnim.meanLuminance.toFixed(1)),
      dayDiffPx: dayAnim.diff.changed,
      nightDiffPx: nightAnim.diff.changed,
      dispatched,
      activeHeroes: midNightSnap.activeHeroes,
      activeEnemies: midNightSnap.activeEnemies,
    }
  } finally {
    await context.close()
  }
}

async function main() {
  const port = await getFreePort()
  const baseUrl = `http://${HOST}:${port}/`
  const server = startPreviewServer(port)
  let browser = null
  try {
    await waitForServer(baseUrl)
    browser = await chromium.launch({ headless: true, executablePath: process.env.QA_CHROMIUM || undefined })
    const desktop = await runDesktopFlow(browser, baseUrl)
    const mobile = await runMobileFlow(browser, baseUrl)
    console.log(JSON.stringify({ ok: true, shotsDir: SHOTS_DIR, desktop, mobile }, null, 2))
  } catch (err) {
    console.error('E2E SMOKE FAILED:', err)
    console.error('Preview server output:\n', server.getOutput())
    process.exitCode = 1
  } finally {
    if (browser) await browser.close()
    stopPreviewServer(server)
  }
}

main()
