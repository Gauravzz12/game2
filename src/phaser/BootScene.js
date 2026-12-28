// Four Gates! — Minimal BootScene preloading only town structures, starter units, and core FX.
// Remaining heroes, enemies, and FX lazy-load smoothly via SpriteLoader.

import Phaser from 'phaser'
import { getFxAsset, getUnitAsset, getWorldAsset } from './assetUrls.js'
import { bakeOutlinedWorldTexture, registerFxAnim, registerUnitAnims } from './SpriteLoader.js'

const WORLD_ASSETS = [
  'bldg_portal',
  'bldg_mill',
  'bldg_barracks',
  'bldg_forge',
  'bldg_keep',
  'gatehouse',
]

const STARTER_HEROES = ['militia', 'slinger', 'woodsman']
const STARTER_ENEMIES = ['goblin_moss', 'slime_green']
const STARTER_FX = [
  'sword_slash',
  'hit_spark',
  'heavy_cleave',
  'blunt_hit',
  'poof',
  'collect_burst',
]

export default class BootScene extends Phaser.Scene {
  constructor() {
    super('boot')
    this._loadedUnits = []
    this._loadedFx = []
  }

  init() {
    this._loadedUnits = []
    this._loadedFx = []
  }

  preload() {
    const { width, height } = this.scale
    const cx = width * 0.5
    const cy = height * 0.5

    // Cozy sunlit meadow loading indicator
    this.cameras.main.setBackgroundColor('#639e43')
    const barW = Math.min(260, width * 0.6)
    const barH = 18

    const frame = this.add.rectangle(cx, cy + 16, barW + 8, barH + 8, 0x361f0e)
    const bg = this.add.rectangle(cx, cy + 16, barW, barH, 0xe5d2a7)
    const fill = this.add.rectangle(cx - barW / 2, cy + 16, 4, barH - 4, 0xf2be22)
    fill.setOrigin(0, 0.5)

    const label = this.add
      .text(cx, cy - 16, 'Opening the Four Gates…', {
        fontFamily: '"Trebuchet MS", system-ui, sans-serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#fff7e2',
        stroke: '#361f0e',
        strokeThickness: 4,
      })
      .setOrigin(0.5)

    this.load.on('progress', (ratio) => {
      fill.width = Math.max(4, (barW - 4) * ratio)
    })

    // Ignore missing optional assets during load without failing boot
    this.load.once('complete', () => {
      frame.destroy()
      bg.destroy()
      fill.destroy()
      label.destroy()
    })

    for (const name of WORLD_ASSETS) {
      const asset = getWorldAsset(name)
      if (asset.available && !this.textures.exists(asset.key)) {
        this.load.image(asset.key, asset.url)
      }
    }

    for (const id of STARTER_HEROES) {
      const asset = getUnitAsset('hero', id)
      if (asset.available && !this.textures.exists(asset.key)) {
        this.load.spritesheet(asset.key, asset.pngUrl, {
          frameWidth: asset.json.frameWidth || 64,
          frameHeight: asset.json.frameHeight || 64,
        })
        this._loadedUnits.push(asset)
      }
    }

    for (const id of STARTER_ENEMIES) {
      const asset = getUnitAsset('enemy', id)
      if (asset.available && !this.textures.exists(asset.key)) {
        this.load.spritesheet(asset.key, asset.pngUrl, {
          frameWidth: asset.json.frameWidth || 64,
          frameHeight: asset.json.frameHeight || 64,
        })
        this._loadedUnits.push(asset)
      }
    }

    for (const fxKey of STARTER_FX) {
      const asset = getFxAsset(fxKey)
      if (asset.available && !this.textures.exists(asset.key)) {
        this.load.spritesheet(asset.key, asset.url, {
          frameWidth: asset.manifest.frameWidth,
          frameHeight: asset.manifest.frameHeight,
        })
        this._loadedFx.push(asset)
      }
    }
  }

  create() {
    for (const name of WORLD_ASSETS) {
      const asset = getWorldAsset(name)
      if (this.textures.exists(asset.key)) {
        bakeOutlinedWorldTexture(this, asset.key)
      }
    }
    for (const asset of this._loadedUnits) {
      registerUnitAnims(this, asset.key, asset.json)
    }
    for (const asset of this._loadedFx) {
      registerFxAnim(this, asset.fxKey, asset.manifest)
    }

    this.scene.start('town-battle')
  }
}
