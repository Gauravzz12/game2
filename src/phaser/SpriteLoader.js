// Four Gates! — True lazy-loading Phaser 4.3 spritesheet & animation pipeline.
// Deduplicates in-flight requests and degrades cleanly when textures are missing.

import { BUILDING_VISUALS, UNIT_VISUALS } from '../game/config.js'
import {
  getFxAsset,
  getFxTextureKey,
  getUnitAsset,
  getUnitTextureKey,
} from './assetUrls.js'

const DEFAULT_ANIMS = {
  idle: { start: 0, end: 1, frameRate: 4, repeat: -1 },
  walk: { start: 2, end: 5, frameRate: 9, repeat: -1 },
  attack: { start: 6, end: 9, frameRate: 12, repeat: 0 },
  death: { start: 10, end: 11, frameRate: 6, repeat: 0 },
}

export function getUnitDisplayTextureKey(scene, baseKey) {
  const outlinedKey = `${baseKey}:cr`
  if (scene?.textures?.exists(outlinedKey)) return outlinedKey
  return baseKey
}

export function getWorldDisplayTextureKey(scene, baseKey) {
  const outlinedKey = `${baseKey}:cr`
  if (scene?.textures?.exists(outlinedKey)) return outlinedKey
  return baseKey
}

// One-time bake adding a bold dark outer silhouette + warm roof saturation pop to static world structures.
export function bakeOutlinedWorldTexture(scene, textureKey) {
  if (!scene?.textures?.exists(textureKey) || typeof document === 'undefined') return textureKey
  const outlinedKey = `${textureKey}:cr`
  if (scene.textures.exists(outlinedKey)) return outlinedKey

  try {
    const tex = scene.textures.get(textureKey)
    const src = tex?.getSourceImage?.()
    if (!src || !src.width || !src.height) return textureKey

    const w = src.width
    const h = src.height
    const pad = BUILDING_VISUALS.outlinePad || 3
    const radius = 2
    const satBoost = BUILDING_VISUALS.saturationBoost || 1.2

    const outCanvas = document.createElement('canvas')
    outCanvas.width = w + pad * 2
    outCanvas.height = h + pad * 2
    const outCtx = outCanvas.getContext('2d')
    if (!outCtx) return textureKey
    outCtx.imageSmoothingEnabled = false

    const maskCanvas = document.createElement('canvas')
    maskCanvas.width = w
    maskCanvas.height = h
    const maskCtx = maskCanvas.getContext('2d')
    if (!maskCtx) return textureKey
    maskCtx.drawImage(src, 0, 0)
    maskCtx.globalCompositeOperation = 'source-in'
    maskCtx.fillStyle = BUILDING_VISUALS.outlineColor || '#1b0f08'
    maskCtx.fillRect(0, 0, w, h)

    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx === 0 && dy === 0) continue
        if (dx * dx + dy * dy <= radius * radius + 1) {
          outCtx.drawImage(maskCanvas, pad + dx, pad + dy)
        }
      }
    }

    // Subtle saturation & warmth lift on building colors (preserves dark outlines & alpha).
    const fgCanvas = document.createElement('canvas')
    fgCanvas.width = w
    fgCanvas.height = h
    const fgCtx = fgCanvas.getContext('2d')
    if (!fgCtx) return textureKey
    fgCtx.drawImage(src, 0, 0)
    const img = fgCtx.getImageData(0, 0, w, h)
    const d = img.data
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 20) continue
      const r = d[i]
      const g = d[i + 1]
      const b = d[i + 2]
      const luma = 0.299 * r + 0.587 * g + 0.114 * b
      // Leave very dark outlines crisp and untouched.
      if (luma < 45) continue
      const nr = luma + (r - luma) * satBoost
      const ng = luma + (g - luma) * satBoost
      const nb = luma + (b - luma) * satBoost
      d[i] = Math.max(0, Math.min(255, Math.round(nr)))
      d[i + 1] = Math.max(0, Math.min(255, Math.round(ng)))
      d[i + 2] = Math.max(0, Math.min(255, Math.round(nb)))
    }
    fgCtx.putImageData(img, 0, 0)
    outCtx.drawImage(fgCanvas, pad, pad)

    scene.textures.addCanvas(outlinedKey, outCanvas)
    return outlinedKey
  } catch {
    return textureKey
  }
}

// Bake a bold outer cartoon silhouette outline (#1b0f08) once per loaded unit sheet.
// Uses a padded offscreen canvas so zero outline pixels clip, with zero per-frame shader cost.
export function bakeOutlinedUnitSheet(scene, textureKey, descriptor) {
  if (!scene?.textures?.exists(textureKey) || typeof document === 'undefined') return textureKey
  const outlinedKey = `${textureKey}:cr`
  if (scene.textures.exists(outlinedKey)) return outlinedKey

  try {
    const tex = scene.textures.get(textureKey)
    const src = tex?.getSourceImage?.()
    if (!src || !src.width || !src.height) return textureKey

    const fw = descriptor?.frameWidth || 64
    const fh = descriptor?.frameHeight || 64
    const cols = Math.max(1, Math.floor(src.width / fw))
    const rows = Math.max(1, Math.floor(src.height / fh))
    const frameCount = Math.min(cols * rows, descriptor?.frameCount || cols * rows)
    const pad = UNIT_VISUALS.outlinePad || 4
    const radius = Math.max(2, UNIT_VISUALS.outlineRadius || 2)
    const outFw = fw + pad * 2
    const outFh = fh + pad * 2

    const outCanvas = document.createElement('canvas')
    outCanvas.width = outFw * cols
    outCanvas.height = outFh * rows
    const outCtx = outCanvas.getContext('2d')
    if (!outCtx) return textureKey
    outCtx.imageSmoothingEnabled = false

    const maskCanvas = document.createElement('canvas')
    maskCanvas.width = fw
    maskCanvas.height = fh
    const maskCtx = maskCanvas.getContext('2d')
    if (!maskCtx) return textureKey
    maskCtx.imageSmoothingEnabled = false

    const offsets = []
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx === 0 && dy === 0) continue
        if (dx * dx + dy * dy <= radius * radius + 1) offsets.push([dx, dy])
      }
    }

    for (let i = 0; i < frameCount; i++) {
      const col = i % cols
      const row = Math.floor(i / cols)
      const sx = col * fw
      const sy = row * fh
      const ox = col * outFw + pad
      const oy = row * outFh + pad

      // Build solid dark silhouette mask for this frame
      maskCtx.globalCompositeOperation = 'source-over'
      maskCtx.clearRect(0, 0, fw, fh)
      maskCtx.drawImage(src, sx, sy, fw, fh, 0, 0, fw, fh)
      maskCtx.globalCompositeOperation = 'source-in'
      maskCtx.fillStyle = UNIT_VISUALS.outlineColor || '#1b0f08'
      maskCtx.fillRect(0, 0, fw, fh)

      // Stamp bold silhouette rim behind the crisp original pixels
      for (const [dx, dy] of offsets) {
        outCtx.drawImage(maskCanvas, ox + dx, oy + dy)
      }
      outCtx.drawImage(src, sx, sy, fw, fh, ox, oy, fw, fh)
    }

    scene.textures.addSpriteSheet(outlinedKey, outCanvas, {
      frameWidth: outFw,
      frameHeight: outFh,
    })
    return outlinedKey
  } catch {
    return textureKey
  }
}

export function registerUnitAnims(scene, textureKey, descriptor) {
  if (!scene?.anims || !scene.textures?.exists(textureKey)) return false
  const displayKey = bakeOutlinedUnitSheet(scene, textureKey, descriptor)
  const anims = descriptor?.anims || DEFAULT_ANIMS
  const maxFrame = Math.max(0, (descriptor?.frameCount || 12) - 1)

  for (const name of ['idle', 'walk', 'attack', 'death']) {
    const spec = anims[name] || DEFAULT_ANIMS[name]
    const animKey = `${textureKey}:${name}`
    if (!spec || scene.anims.exists(animKey)) continue

    const start = Math.max(0, Math.min(maxFrame, spec.start ?? 0))
    const end = Math.max(start, Math.min(maxFrame, spec.end ?? start))
    scene.anims.create({
      key: animKey,
      frames: scene.anims.generateFrameNumbers(displayKey, { start, end }),
      frameRate: spec.frameRate || (name === 'walk' ? 9 : name === 'attack' ? 12 : 5),
      repeat: spec.repeat ?? (name === 'idle' || name === 'walk' ? -1 : 0),
    })
  }
  return true
}

export function registerFxAnim(scene, fxKey, manifest) {
  if (!scene?.anims || !manifest) return false
  const textureKey = getFxTextureKey(fxKey)
  if (!scene.textures?.exists(textureKey)) return false

  const animKey = `fx:${fxKey}`
  if (scene.anims.exists(animKey)) return true

  const end = Math.max(0, (manifest.frameCount || 1) - 1)
  scene.anims.create({
    key: animKey,
    frames: scene.anims.generateFrameNumbers(textureKey, { start: 0, end }),
    frameRate: manifest.fps || 14,
    repeat: manifest.loop ? -1 : 0,
  })
  return true
}

export class SpriteLoader {
  constructor(scene) {
    this.scene = scene
    this.pending = new Map()
    this.failed = new Set()
    this.destroyed = false
  }

  hasUnit(id, kind = 'hero') {
    const key = getUnitTextureKey(kind, id)
    return Boolean(this.scene?.textures?.exists(key))
  }

  hasFx(fxKey) {
    const key = getFxTextureKey(fxKey)
    return Boolean(this.scene?.textures?.exists(key))
  }

  ensureUnit(id, kind = 'hero') {
    if (this.destroyed || !this.scene || !id) return Promise.resolve(false)
    const safeKind = kind === 'enemy' ? 'enemy' : 'hero'
    const asset = getUnitAsset(safeKind, id)
    const { key, pngUrl, json, available } = asset

    if (this.scene.textures.exists(key)) {
      registerUnitAnims(this.scene, key, json)
      return Promise.resolve(true)
    }
    if (this.failed.has(key) || !available) {
      this.failed.add(key)
      return Promise.resolve(false)
    }
    if (this.pending.has(key)) {
      return this.pending.get(key)
    }

    const promise = this._loadSpritesheet({
      key,
      url: pngUrl,
      frameWidth: json.frameWidth || 64,
      frameHeight: json.frameHeight || 64,
      onComplete: () => registerUnitAnims(this.scene, key, json),
    })

    this.pending.set(key, promise)
    return promise
  }

  ensureFx(fxKey) {
    if (this.destroyed || !this.scene || !fxKey) return Promise.resolve(false)
    const asset = getFxAsset(fxKey)
    const { key, url, manifest, available } = asset

    if (this.scene.textures.exists(key)) {
      registerFxAnim(this.scene, fxKey, manifest)
      return Promise.resolve(true)
    }
    if (this.failed.has(key) || !available) {
      this.failed.add(key)
      return Promise.resolve(false)
    }
    if (this.pending.has(key)) {
      return this.pending.get(key)
    }

    const promise = this._loadSpritesheet({
      key,
      url,
      frameWidth: manifest.frameWidth,
      frameHeight: manifest.frameHeight,
      onComplete: () => registerFxAnim(this.scene, fxKey, manifest),
    })

    this.pending.set(key, promise)
    return promise
  }

  _loadSpritesheet({ key, url, frameWidth, frameHeight, onComplete }) {
    return new Promise((resolve) => {
      if (this.destroyed || !this.scene?.load) {
        resolve(false)
        return
      }
      const loader = this.scene.load
      let settled = false

      const cleanup = () => {
        loader.off(`filecomplete-spritesheet-${key}`, handleComplete)
        loader.off('loaderror', handleError)
      }

      const finish = (ok) => {
        if (settled) return
        settled = true
        cleanup()
        this.pending.delete(key)
        if (ok && !this.destroyed) {
          onComplete?.()
          resolve(true)
        } else {
          this.failed.add(key)
          resolve(false)
        }
      }

      const handleComplete = () => finish(true)
      const handleError = (file) => {
        if (file?.key === key) finish(false)
      }

      loader.once(`filecomplete-spritesheet-${key}`, handleComplete)
      loader.on('loaderror', handleError)

      try {
        loader.spritesheet(key, url, { frameWidth, frameHeight })
        if (!loader.isLoading()) {
          loader.start()
        }
      } catch {
        finish(false)
      }
    })
  }

  destroy() {
    this.destroyed = true
    this.pending.clear()
  }
}

export default SpriteLoader
