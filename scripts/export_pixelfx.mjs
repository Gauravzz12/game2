#!/usr/bin/env node
/**
 * Exports and mobile-optimizes all 27 signature pixelfx VFX spritesheets
 * for Four Gates! into src/assets/sprites/fx/ plus manifest.js.
 *
 * Usage:
 *   node scripts/export_pixelfx.mjs [--keep-tmp] [--max-dim 128] [--max-frames 16]
 */

import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import sharp from 'sharp'

const execFileAsync = promisify(execFile)

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..')
const OUT_DIR = path.join(REPO_ROOT, 'src', 'assets', 'sprites', 'fx')
const PIXELFX_RENDER = '/home/antigravity/tools/pixelfx/tools/render.mjs'

const args = process.argv.slice(2)
const KEEP_TMP = args.includes('--keep-tmp')
const getArgNum = (flag, fallback) => {
  const idx = args.indexOf(flag)
  if (idx !== -1 && args[idx + 1]) {
    const n = Number(args[idx + 1])
    if (Number.isFinite(n) && n > 0) return Math.floor(n)
  }
  return fallback
}

const MAX_DIM = getArgNum('--max-dim', 128)
const MAX_FRAMES = getArgNum('--max-frames', 16)
const MAX_ATLAS_SIDE = 1024
const CONCURRENCY = 4

/** Semantic key -> pixelfx effect ID (27 total) */
export const FX_EFFECT_MAP = {
  sword_slash: 'melee/sword-slash',
  shield_block: 'impacts/shield-block',
  hit_spark: 'impacts/hit-spark',
  crit_hit: 'impacts/crit-hit',
  heavy_cleave: 'melee/heavy-cleave',
  spear_sweep: 'melee/spear-sweep',
  fireball: 'fire/fireball',
  small_explosion: 'explosions/small-explosion',
  heal_aoe: 'holy/heal-aoe',
  healing_bloom: 'nature/healing-bloom',
  frost_nova: 'ice/frost-nova',
  ice_spikes: 'ice/ice-spikes',
  chain_lightning: 'lightning/chain-lightning',
  zap_hit: 'lightning/zap-hit',
  holy_smite: 'holy/smite',
  hammer_smash: 'melee/hammer-smash',
  holy_pillar: 'holy/holy-pillar',
  spin_slash: 'melee/spin-slash',
  fire_breath: 'fire/fire-breath',
  meteor: 'fire/meteor',
  ground_slam: 'impacts/ground-slam',
  quake: 'nature/quake',
  acid_splash: 'nature/acid-splash',
  blunt_hit: 'impacts/blunt-hit',
  summon_rise: 'spawn/summon-rise',
  poof: 'spawn/poof',
  collect_burst: 'pickups/collect-burst',
}

/**
 * Computes average and max pixel visibility stats for an RGBA frame buffer.
 * Returns { nonZeroPixels, alphaSum, maxAlpha }.
 */
function measureFrameAlpha(buf) {
  let nonZeroPixels = 0
  let alphaSum = 0
  let maxAlpha = 0
  for (let i = 3; i < buf.length; i += 4) {
    const a = buf[i]
    if (a > 0) {
      nonZeroPixels++
      alphaSum += a
      if (a > maxAlpha) maxAlpha = a
    }
  }
  return { nonZeroPixels, alphaSum, maxAlpha }
}

/**
 * Chooses a clean grid (cols x rows) fitting within MAX_ATLAS_SIDE
 * with minimal wasted trailing slots and compact aspect ratio.
 */
function chooseGrid(count, fw, fh) {
  let best = null
  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols)
    const w = cols * fw
    const h = rows * fh
    if (w > MAX_ATLAS_SIDE || h > MAX_ATLAS_SIDE) continue
    const waste = cols * rows - count
    const ratio = Math.max(w / h, h / w)
    const area = w * h
    const score = waste * 200000 + area + Math.abs(Math.log(ratio)) * 100000
    if (!best || score < best.score) {
      best = { cols, rows, score }
    }
  }
  if (!best) {
    const cols = Math.min(count, Math.max(1, Math.floor(2048 / fw)))
    const rows = Math.ceil(count / cols)
    return { cols, rows }
  }
  return { cols: best.cols, rows: best.rows }
}

/**
 * Evenly selects `targetCount` frame indices from `[startIdx .. endIdx]`,
 * preserving both endpoints for one-shots and wrapping cleanly for loops.
 * When `frontLoadExp > 1`, spends more samples on the punchy initial burst.
 */
function pickIndices(startIdx, endIdx, targetCount, loop, frontLoadExp = 1) {
  const span = endIdx - startIdx + 1
  if (span <= targetCount) {
    return Array.from({ length: span }, (_, i) => startIdx + i)
  }
  if (loop) {
    return Array.from({ length: targetCount }, (_, i) =>
      startIdx + Math.floor((i * span) / targetCount)
    )
  }
  const picked = []
  for (let i = 0; i < targetCount; i++) {
    const u = Math.pow(i / (targetCount - 1), frontLoadExp)
    const idx = startIdx + Math.round(u * (span - 1))
    // Keep strictly monotonic when span allows
    const minNext = picked.length > 0 ? picked[picked.length - 1] + 1 : startIdx
    const maxAllowed = endIdx - (targetCount - 1 - i)
    picked.push(Math.min(maxAllowed, Math.max(minNext, idx)))
  }
  return picked
}

/**
 * Processes one rendered pixelfx spritesheet into an optimized PNG + manifest entry.
 */
async function processEffect(key, effectId, tmpRoot) {
  const name = effectId.split('/')[1]
  await execFileAsync(
    process.execPath,
    [PIXELFX_RENDER, effectId, '--sheet', '--no-actor', '--out', tmpRoot],
    { maxBuffer: 8 * 1024 * 1024 }
  )

  const srcDir = path.join(tmpRoot, effectId)
  const rawJson = JSON.parse(await readFile(path.join(srcDir, `${name}.json`), 'utf8'))
  const rawPngPath = path.join(srcDir, `${name}.png`)

  const fxMeta = rawJson.meta.pixelfx
  const [srcFW, srcFH] = fxMeta.frameSize
  const origFps = fxMeta.fps || 30
  const loop = Boolean(fxMeta.loop)
  const [origPivotX, origPivotY] = fxMeta.pivot || [srcFW / 2, srcFH / 2]

  const { data: sheetBuf, info: sheetInfo } = await sharp(rawPngPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  const srcW = sheetInfo.width
  const frameEntries = rawJson.frames
  const totalSrcFrames = frameEntries.length

  // Extract each frame buffer cleanly from the raw pixelfx atlas
  const rawFrames = []
  let peakAlphaSum = 0
  for (let i = 0; i < totalSrcFrames; i++) {
    const f = frameEntries[i].frame
    const buf = Buffer.alloc(srcFW * srcFH * 4)
    for (let y = 0; y < srcFH; y++) {
      const srcOff = ((f.y + y) * srcW + f.x) * 4
      const dstOff = y * srcFW * 4
      sheetBuf.copy(buf, dstOff, srcOff, srcOff + srcFW * 4)
    }
    const stats = measureFrameAlpha(buf)
    if (stats.alphaSum > peakAlphaSum) peakAlphaSum = stats.alphaSum
    rawFrames.push({ buf, stats })
  }

  // Trim completely empty / invisible leading frames and lingering dim scorch-mark tails on one-shots
  let startIdx = 0
  let endIdx = totalSrcFrames - 1
  if (!loop && totalSrcFrames > 1) {
    while (
      startIdx < endIdx &&
      (rawFrames[startIdx].stats.nonZeroPixels === 0 ||
        (peakAlphaSum > 0 && rawFrames[startIdx].stats.alphaSum < peakAlphaSum * 0.005))
    ) {
      startIdx++
    }
    while (
      endIdx > startIdx &&
      (rawFrames[endIdx].stats.nonZeroPixels === 0 ||
        (peakAlphaSum > 0 && rawFrames[endIdx].stats.alphaSum < peakAlphaSum * 0.08))
    ) {
      endIdx--
    }
  }

  const keptSpan = endIdx - startIdx + 1
  const cap =
    keptSpan > 80 ? Math.min(20, Math.max(MAX_FRAMES, 16)) : MAX_FRAMES
  // Front-load long burst animations (e.g. explosions, meteor, smite) so peak action frames aren't skipped
  const frontLoadExp = !loop && keptSpan > 48 ? 1.35 : 1
  const indices = pickIndices(startIdx, endIdx, cap, loop, frontLoadExp)
  const frameCount = indices.length

  // Scale down proportionally so max frame dimension <= MAX_DIM
  const maxSrcDim = Math.max(srcFW, srcFH)
  const scale = maxSrcDim > MAX_DIM ? MAX_DIM / maxSrcDim : 1
  const frameWidth = Math.max(1, Math.min(MAX_DIM, Math.round(srcFW * scale)))
  const frameHeight = Math.max(1, Math.min(MAX_DIM, Math.round(srcFH * scale)))

  const pivotX = Math.min(frameWidth, Math.max(0, Math.round(origPivotX * (frameWidth / srcFW))))
  const pivotY = Math.min(frameHeight, Math.max(0, Math.round(origPivotY * (frameHeight / srcFH))))

  // Choose FPS so combat FX feel crisp and responsive (not 5s lingering trails)
  const keptDurationSec = Math.max(1 / origFps, keptSpan / origFps)
  let fps
  if (loop) {
    fps = Math.max(8, Math.min(24, Math.round(frameCount / keptDurationSec)))
  } else {
    // Cap long one-shot playback around ~1.35s so battles stay punchy
    const targetDur = Math.min(keptDurationSec, 1.35)
    fps = Math.max(10, Math.min(24, Math.round(frameCount / targetDur)))
  }

  const { cols, rows } = chooseGrid(frameCount, frameWidth, frameHeight)
  const outW = cols * frameWidth
  const outH = rows * frameHeight

  // Assemble repacked sheet buffer directly with zero rounding drift
  const outBuf = Buffer.alloc(outW * outH * 4)
  for (let i = 0; i < frameCount; i++) {
    const srcBuf = rawFrames[indices[i]].buf
    const frameBuf =
      frameWidth === srcFW && frameHeight === srcFH
        ? srcBuf
        : await sharp(srcBuf, { raw: { width: srcFW, height: srcFH, channels: 4 } })
            .resize(frameWidth, frameHeight, { kernel: 'nearest', fit: 'fill' })
            .raw()
            .toBuffer()

    const col = i % cols
    const row = Math.floor(i / cols)
    const dstX = col * frameWidth
    const dstY = row * frameHeight
    for (let y = 0; y < frameHeight; y++) {
      const sOff = y * frameWidth * 4
      const dOff = ((dstY + y) * outW + dstX) * 4
      frameBuf.copy(outBuf, dOff, sOff, sOff + frameWidth * 4)
    }
  }

  const outFile = `${key}.png`
  const outPath = path.join(OUT_DIR, outFile)

  await sharp(outBuf, { raw: { width: outW, height: outH, channels: 4 } })
    .png({ compressionLevel: 9, effort: 10, adaptiveFiltering: true })
    .toFile(outPath)

  // Strict dimension verification directly against the written PNG file
  const verifyMeta = await sharp(outPath).metadata()
  if (verifyMeta.width !== frameWidth * cols || verifyMeta.height !== frameHeight * rows) {
    throw new Error(
      `Dimension mismatch for ${key}: got ${verifyMeta.width}x${verifyMeta.height}, expected ${frameWidth * cols}x${frameHeight * rows}`
    )
  }

  const { size } = await stat(outPath)
  const entry = {
    key,
    file: outFile,
    frameWidth,
    frameHeight,
    frameCount,
    cols,
    rows,
    fps,
    pivot: [pivotX, pivotY],
    loop,
  }

  return {
    entry,
    bytes: size,
    debug: {
      effectId,
      srcSize: `${srcFW}x${srcFH}`,
      srcFrames: totalSrcFrames,
      keptRange: `${startIdx}-${endIdx}`,
      outSheet: `${outW}x${outH}`,
    },
  }
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length)
  let nextIdx = 0
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIdx < items.length) {
      const i = nextIdx++
      results[i] = await worker(items[i], i)
    }
  })
  await Promise.all(runners)
  return results
}

function formatManifest(entries) {
  const lines = [
    '// Auto-generated by scripts/export_pixelfx.mjs — do not edit by hand.',
    '// pivot is [px, py] in pixels within each frameWidth x frameHeight cell.',
    'export const FX_MANIFEST = {',
  ]
  for (const e of entries) {
    lines.push(
      `  ${e.key}: {`,
      `    key: '${e.key}',`,
      `    file: '${e.file}',`,
      `    frameWidth: ${e.frameWidth},`,
      `    frameHeight: ${e.frameHeight},`,
      `    frameCount: ${e.frameCount},`,
      `    cols: ${e.cols},`,
      `    rows: ${e.rows},`,
      `    fps: ${e.fps},`,
      `    pivot: [${e.pivot[0]}, ${e.pivot[1]}],`,
      `    loop: ${e.loop},`,
      `  },`
    )
  }
  lines.push('}', '')
  return lines.join('\n')
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true })
  const tmpRoot = await mkdtemp(path.join(tmpdir(), 'pixelfx-export-'))
  const pairs = Object.entries(FX_EFFECT_MAP)
  console.log(`Exporting ${pairs.length} pixelfx sheets -> ${OUT_DIR} (maxDim=${MAX_DIM}, maxFrames=${MAX_FRAMES})`)

  try {
    const results = await runPool(pairs, CONCURRENCY, ([key, id]) => processEffect(key, id, tmpRoot))
    const entries = results.map((r) => r.entry)
    await writeFile(path.join(OUT_DIR, 'manifest.js'), formatManifest(entries), 'utf8')

    let totalBytes = 0
    for (const r of results) {
      const e = r.entry
      totalBytes += r.bytes
      console.log(
        `${e.key.padEnd(16)} ${r.debug.srcSize.padEnd(8)} ${String(r.debug.srcFrames).padStart(3)}f(${r.debug.keptRange.padEnd(7)}) -> ` +
          `${`${e.frameWidth}x${e.frameHeight}`.padEnd(7)} ${String(e.frameCount).padStart(2)}f ${e.cols}x${e.rows} ` +
          `(${r.debug.outSheet.padEnd(8)}) @${String(e.fps).padStart(2)}fps loop=${String(e.loop).padEnd(5)} ` +
          `pivot=[${e.pivot[0]},${e.pivot[1]}]  ${(r.bytes / 1024).toFixed(1).padStart(6)} KB`
      )
    }
    console.log(`\nTotal: ${entries.length} sheets, ${(totalBytes / (1024 * 1024)).toFixed(2)} MB (${totalBytes} bytes)`)
    if (KEEP_TMP) console.log(`Kept temp dir: ${tmpRoot}`)
  } finally {
    if (!KEEP_TMP) {
      await rm(tmpRoot, { recursive: true, force: true })
    }
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
