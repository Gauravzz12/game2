// Four Gates! — True lazy-loading Phaser 4.3 spritesheet & animation pipeline.
// Deduplicates in-flight requests and degrades cleanly when textures are missing.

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

export function registerUnitAnims(scene, textureKey, descriptor) {
  if (!scene?.anims || !scene.textures?.exists(textureKey)) return false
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
      frames: scene.anims.generateFrameNumbers(textureKey, { start, end }),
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
