// Four Gates! — Rig / Animation Viewer (/rig.html)
// See every shipped animation in one place and spot the bug: same-leg walks,
// baseline jumps, duplicate/empty frames. Reads the actual game sprite
// sheets + config (single source of truth — no duplicated frame data for
// heroes/enemies; civilian layout mirrors PrototypeScene.makeAnims).
import './rig.css'
import { HERO_DEFS, ENEMY_DEFS } from '../game/config.js'

const UNIT_PNG = import.meta.glob('../assets/sprites/units/*.png', { eager: true, query: '?url', import: 'default' })
const UNIT_JSON = import.meta.glob('../assets/sprites/units/*.json', { eager: true, import: 'default' })
const CIV_PNG = import.meta.glob('../assets/sprites/civilians/*.png', { eager: true, query: '?url', import: 'default' })
const byName = (mods, ext) => {
  const m = {}
  for (const [p, v] of Object.entries(mods)) m[p.split('/').pop().replace(ext, '')] = v
  return m
}
const unitPng = byName(UNIT_PNG, '.png')
const unitJson = byName(UNIT_JSON, '.json')
const civPng = byName(CIV_PNG, '.png')

// Civilian sheet layout — chunky 32-row cast, 48px frames, 4-direction.
const CIV_ANIMS = {}
for (const [i, d] of ['down', 'up', 'right', 'left'].entries()) {
  CIV_ANIMS[`idle_${d}`] = { start: i * 2, end: i * 2 + 1, frameRate: 3 }
  CIV_ANIMS[`walk_${d}`] = { start: 8 + i * 4, end: 11 + i * 4, frameRate: 9 }
  CIV_ANIMS[`work_${d}`] = { start: 24 + i * 4, end: 27 + i * 4, frameRate: 8 }
}
CIV_ANIMS.hurt = { start: 40, end: 41, frameRate: 10 }
CIV_ANIMS.death = { start: 42, end: 43, frameRate: 5 }
CIV_ANIMS.carry = { start: 46, end: 49, frameRate: 8 }
const GATHERERS = [
  ['gatherer_wood', 'Wood Gatherer'],
  ['gatherer_food', 'Food Gatherer'],
  ['gatherer_stone', 'Stone Gatherer'],
]
const CIVILIANS = [
  ['villager_man', 'Villager Man'],
  ['villager_woman', 'Villager Woman'],
  ['villager_elder', 'Elder'],
  ['villager_baker', 'Baker'],
  ['villager_girl', 'Girl'],
  ['villager_kid', 'Kid'],
]

function unitChar(group, id, name) {
  const key = `${group === 'heroes' ? 'hero' : 'enemy'}_${id}`
  const spec = unitJson[key]
  if (!unitPng[key] || !spec) return null
  return {
    group, id, name, url: unitPng[key],
    frameWidth: spec.frameWidth, frameHeight: spec.frameHeight,
    anims: spec.anims,
  }
}
function civChar(group, key, name) {
  if (!civPng[key]) return null
  return { group, id: key, name, url: civPng[key], frameWidth: 48, frameHeight: 48, anims: CIV_ANIMS }
}

const CHARACTERS = [
  ...Object.values(HERO_DEFS).map((h) => unitChar('heroes', h.id, h.name)),
  ...Object.values(ENEMY_DEFS).map((e) => unitChar('enemies', e.id, e.name)),
  ...GATHERERS.map(([k, n]) => civChar('gatherers', k, n)),
  ...CIVILIANS.map(([k, n]) => civChar('civilians', k, n)),
].filter(Boolean)

const state = {
  playing: true, speed: 1, zoom: 1.6, bg: 'grass', group: 'all',
  search: '', onion: false, step: 0, t: 0,
}
const images = new Map()
function loadImage(url) {
  if (!images.has(url)) {
    const img = new Image()
    img.src = url
    images.set(url, img)
  }
  return images.get(url)
}
CHARACTERS.forEach((c) => loadImage(c.url))

const root = document.getElementById('rig-root')
root.innerHTML = `
<div class="rig-wrap">
  <header class="rig-head">
    <h1>🎞 Four Gates! Rig Viewer</h1>
    <p>Every shipped animation in one place — spot the bug. <a href="/">← Back to game</a></p>
    <p id="rig-counts"></p>
  </header>
  <div class="rig-controls" id="rig-controls"></div>
  <section class="rig-qa" id="rig-qa"><h2>🔍 Spot-the-bug QA</h2><p>Analysing sheets…</p></section>
  <main class="rig-grid" id="rig-grid"></main>
</div>`

const controlsEl = document.getElementById('rig-controls')
const gridEl = document.getElementById('rig-grid')

function btn(label, on, fn, title = '') {
  const b = document.createElement('button')
  b.className = `rig-btn${on ? ' on' : ''}`
  b.textContent = label
  b.title = title
  b.onclick = fn
  return b
}
function group(label, kids) {
  const g = document.createElement('div')
  g.className = 'grp'
  const l = document.createElement('span')
  l.className = 'lbl'; l.textContent = label
  g.append(l, ...kids)
  return g
}

function renderControls() {
  controlsEl.innerHTML = ''
  const search = document.createElement('input')
  search.className = 'rig-search'; search.placeholder = 'Search…'; search.value = state.search
  search.oninput = () => { state.search = search.value.toLowerCase(); renderGrid() }
  controlsEl.append(
    group('', [btn(state.playing ? '⏸ Pause' : '▶ Play', false, () => { state.playing = !state.playing; renderControls() }),
      btn('⏮ −1f', false, () => { state.playing = false; state.step -= 1; renderControls() }),
      btn('+1f ⏭', false, () => { state.playing = false; state.step += 1; renderControls() })]),
    group('Speed', [0.25, 0.5, 1, 2].map((s) => btn(`${s}×`, state.speed === s, () => { state.speed = s; renderControls() }))),
    group('Zoom', [1, 1.6, 2.4].map((z) => btn(`${z}×`, state.zoom === z, () => { state.zoom = z; renderControls(); renderGrid() }))),
    group('BG', ['grass', 'checker', 'dark'].map((b) => btn(b, state.bg === b, () => { state.bg = b; renderControls() }))),
    group('Show', ['all', 'heroes', 'enemies', 'gatherers', 'civilians'].map((g) =>
      btn(g, state.group === g, () => { state.group = g; renderControls(); renderGrid() }))),
    group('', [btn('🧅 Onion', state.onion, () => { state.onion = !state.onion; renderControls() }, 'Ghost of previous frame'), search]),
  )
}

let cells = []
const visible = new Set()
const io = new IntersectionObserver((es) => es.forEach((e) => {
  if (e.isIntersecting) visible.add(e.target); else visible.delete(e.target)
}), { rootMargin: '200px' })

function renderGrid() {
  cells = []
  visible.clear()
  gridEl.innerHTML = ''
  const list = CHARACTERS.filter((c) =>
    (state.group === 'all' || c.group === state.group) &&
    c.name.toLowerCase().includes(state.search))
  if (!list.length) {
    gridEl.innerHTML = '<div class="rig-empty">No characters match.</div>'
    return
  }
  for (const c of list) {
    const card = document.createElement('article')
    card.className = 'rig-card'
    const animNames = Object.keys(c.anims)
    card.innerHTML = `<h2>${c.name}</h2><div class="meta">${c.group} · ${c.id} · frame ${c.frameWidth}×${c.frameHeight} · ${animNames.length} animations</div>`
    const row = document.createElement('div')
    row.className = 'rig-anims'
    for (const name of animNames) {
      const a = c.anims[name]
      const wrap = document.createElement('div')
      wrap.className = 'rig-anim'
      const canvas = document.createElement('canvas')
      canvas.width = c.frameWidth; canvas.height = c.frameHeight
      canvas.style.width = `${Math.round(c.frameWidth * state.zoom)}px`
      canvas.style.height = `${Math.round(c.frameHeight * state.zoom)}px`
      canvas.dataset.char = c.id; canvas.dataset.anim = name
      const label = document.createElement('div')
      label.className = 'aname'; label.textContent = name
      const counter = document.createElement('div')
      counter.className = 'aframe'
      wrap.append(canvas, label, counter)
      row.append(wrap)
      io.observe(canvas)
      cells.push({ c, name, a, canvas, ctx: canvas.getContext('2d'), counter, lastFrame: -1 })
    }
    card.append(row)
    gridEl.append(card)
  }
}

function drawBg(ctx, w, h) {
  if (state.bg === 'dark') { ctx.fillStyle = '#23202b'; ctx.fillRect(0, 0, w, h) }
  else if (state.bg === 'checker') {
    const s = 8
    for (let y = 0; y < h / s; y++) for (let x = 0; x < w / s; x++) {
      ctx.fillStyle = (x + y) % 2 ? '#c9b992' : '#e8dcc0'
      ctx.fillRect(x * s, y * s, s, s)
    }
  } else {
    ctx.fillStyle = '#79b657'; ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#6da653'
    for (let y = 0; y < h; y += 16) ctx.fillRect(0, y, w, 8)
  }
  // Baseline grid + ground line
  ctx.strokeStyle = state.bg === 'dark' ? 'rgba(255,255,255,.14)' : 'rgba(58,42,24,.18)'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let x = 0; x <= w; x += 16) { ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, h) }
  for (let y = 0; y <= h; y += 16) { ctx.moveTo(0, y + .5); ctx.lineTo(w, y + .5) }
  ctx.stroke()
  ctx.strokeStyle = '#a33d00'; ctx.lineWidth = 2
  ctx.beginPath(); ctx.moveTo(0, h - 3.5); ctx.lineTo(w, h - 3.5); ctx.stroke()
}

let lastTs = performance.now()
function tick(ts) {
  const dt = Math.min(0.1, (ts - lastTs) / 1000)
  lastTs = ts
  if (state.playing) state.t += dt * state.speed
  for (const cell of cells) {
    if (!visible.has(cell.canvas)) continue
    const img = loadImage(cell.c.url)
    if (!img.complete || !img.naturalWidth) continue
    const { a, c } = cell
    const count = a.end - a.start + 1
    const idx = ((Math.floor(state.t * a.frameRate) + state.step) % count + count) % count
    const frame = a.start + idx
    const { ctx } = cell
    drawBg(ctx, c.frameWidth, c.frameHeight)
    ctx.imageSmoothingEnabled = false
    if (state.onion && count > 1) {
      const prev = a.start + ((idx - 1 + count) % count)
      ctx.globalAlpha = 0.35
      ctx.drawImage(img, prev * c.frameWidth, 0, c.frameWidth, c.frameHeight, 0, 0, c.frameWidth, c.frameHeight)
      ctx.globalAlpha = 1
    }
    ctx.drawImage(img, frame * c.frameWidth, 0, c.frameWidth, c.frameHeight, 0, 0, c.frameWidth, c.frameHeight)
    if (cell.lastFrame !== idx) {
      cell.lastFrame = idx
      cell.counter.textContent = `f ${idx + 1}/${count} · ${a.frameRate}fps`
    }
  }
  requestAnimationFrame(tick)
}

// ---- Spot-the-bug QA: baseline variance, duplicates, empty frames ----
async function analyse(c) {
  const img = loadImage(c.url)
  await img.decode().catch(() => {})
  const cv = document.createElement('canvas')
  cv.width = img.naturalWidth; cv.height = img.naturalHeight
  const ctx = cv.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(img, 0, 0)
  const data = ctx.getImageData(0, 0, cv.width, cv.height).data
  const frames = []
  const total = Math.floor(cv.width / c.frameWidth)
  for (let f = 0; f < total; f++) {
    let bottom = -1, opaque = 0, hash = 0
    for (let y = 0; y < c.frameHeight; y++) {
      for (let x = 0; x < c.frameWidth; x++) {
        const i = (y * cv.width + f * c.frameWidth + x) * 4
        if (data[i + 3] > 16) { opaque++; if (y > bottom) bottom = y }
        if ((x + y) % 3 === 0) hash = (hash * 31 + data[i] + data[i + 1] * 3 + data[i + 3] * 7) >>> 0
      }
    }
    frames.push({ bottom, opaque, hash })
  }
  const rows = []
  for (const [name, a] of Object.entries(c.anims)) {
    const fs = frames.slice(a.start, a.end + 1)
    const bottoms = fs.filter((f) => f.opaque > 0).map((f) => f.bottom)
    const variance = bottoms.length ? Math.max(...bottoms) - Math.min(...bottoms) : 0
    const empty = fs.filter((f) => f.opaque === 0).length
    const dup = fs.length - new Set(fs.map((f) => f.hash)).size
    const warns = []
    if (variance > 3) warns.push(`baseline jumps ${variance}px`)
    if (empty) warns.push(`${empty} empty frame(s)`)
    if (dup) warns.push(`${dup} duplicate frame(s)`)
    rows.push({ char: c.name, anim: name, frames: fs.length, variance, empty, dup, warns })
  }
  return rows
}

async function runQa() {
  const all = []
  for (const c of CHARACTERS) all.push(...await analyse(c))
  const warned = all.filter((r) => r.warns.length)
  const totalAnims = all.length
  document.getElementById('rig-counts').textContent =
    `${CHARACTERS.length} characters · ${totalAnims} animations · ` +
    `${CHARACTERS.filter((c) => c.group === 'heroes').length} heroes, ` +
    `${CHARACTERS.filter((c) => c.group === 'enemies').length} enemies, ` +
    `${CHARACTERS.filter((c) => c.group === 'gatherers').length} gatherers, ` +
    `${CHARACTERS.filter((c) => c.group === 'civilians').length} civilians`
  const qa = document.getElementById('rig-qa')
  qa.innerHTML = `<h2>🔍 Spot-the-bug QA</h2>
    <p><span class="rig-pass">${totalAnims - warned.length} pass</span> · <span class="rig-warn">${warned.length} warn</span> of ${totalAnims} animations
    (checks: baseline variance &gt;3px, empty frames, duplicate frames)</p>` +
    (warned.length
      ? `<table><tr><th>Character</th><th>Anim</th><th>Frames</th><th>Baseline Δ</th><th>Issue</th></tr>${
          warned.map((r) => `<tr><td>${r.char}</td><td>${r.anim}</td><td>${r.frames}</td><td>${r.variance}px</td><td class="rig-warn">${r.warns.join(', ')}</td></tr>`).join('')
        }</table>`
      : '<p class="rig-pass">No warnings. Clean sheets.</p>')
  window.__rigQa = { characters: CHARACTERS.length, animations: totalAnims, warned }
}

renderControls()
renderGrid()
requestAnimationFrame(tick)
runQa()
