// Four Gates! — Vite asset glob resolver for Phaser sprites, world art, portraits & FX.
// Missing assets resolve safely to null so generation-in-progress never breaks boot.

import { FX_MANIFEST } from '../assets/sprites/fx/manifest.js'

const spritePngModules = import.meta.glob(
  ['../assets/sprites/**/*.png', '!../assets/sprites/style_anchor.png'],
  {
    query: '?url',
    import: 'default',
    eager: true,
  },
)

const spriteJsonModules = import.meta.glob('../assets/sprites/**/*.json', {
  import: 'default',
  eager: true,
})

const SPRITE_ROOT = '../assets/sprites/'

function normalizePath(relPath) {
  return `${SPRITE_ROOT}${relPath}`
}

function getPngUrl(relPath) {
  const full = normalizePath(relPath)
  return spritePngModules[full] || null
}

function getJsonData(relPath) {
  const full = normalizePath(relPath)
  return spriteJsonModules[full] || null
}

export function getUnitTextureKey(kind, id) {
  return `${kind}_${id}`
}

export function getWorldTextureKey(name) {
  return `world_${name}`
}

export function getFxTextureKey(fxKey) {
  return `fx_${fxKey}`
}

export function getUnitAsset(kind, id) {
  const safeKind = kind === 'enemy' ? 'enemy' : 'hero'
  const key = getUnitTextureKey(safeKind, id)
  const pngUrl = getPngUrl(`units/${key}.png`)
  const json = getJsonData(`units/${key}.json`)
  return {
    key,
    kind: safeKind,
    id,
    pngUrl,
    json,
    available: Boolean(pngUrl && json),
  }
}

export function getWorldAsset(name) {
  const key = getWorldTextureKey(name)
  const url = getPngUrl(`world/${name}.png`)
  return {
    key,
    name,
    url,
    available: Boolean(url),
  }
}

export function getFxAsset(fxKey) {
  const manifest = FX_MANIFEST[fxKey] || null
  const fileName = manifest?.file || `${fxKey}.png`
  const url = getPngUrl(`fx/${fileName}`)
  return {
    key: getFxTextureKey(fxKey),
    fxKey,
    url,
    manifest,
    available: Boolean(url && manifest),
  }
}

export function getPortraitUrl(kind, id) {
  const safeKind = kind === 'enemy' ? 'enemy' : 'hero'
  return getPngUrl(`portraits/${safeKind}_${id}.png`)
}

export function getUiAssetUrl(name) {
  return getPngUrl(`ui/${name}.png`)
}

export { FX_MANIFEST }
