// Vite-hashed asset URL lookups for portraits, UI banners & world buildings.
// Missing PNGs gracefully degrade to null so UI renders crisp storybook badges.

const portraitModules = import.meta.glob('../assets/sprites/portraits/*.png', {
  query: '?url',
  import: 'default',
  eager: true,
})

const uiModules = import.meta.glob('../assets/sprites/ui/*.png', {
  query: '?url',
  import: 'default',
  eager: true,
})

const worldModules = import.meta.glob('../assets/sprites/world/*.png', {
  query: '?url',
  import: 'default',
  eager: true,
})

const unitModules = import.meta.glob('../assets/sprites/units/*.png', {
  query: '?url',
  import: 'default',
  eager: true,
})

function buildLookup(modules) {
  const map = {}
  for (const [path, url] of Object.entries(modules)) {
    const file = path.split('/').pop()
    if (file) map[file] = url
  }
  return map
}

const PORTRAIT_MAP = buildLookup(portraitModules)
const UI_MAP = buildLookup(uiModules)
const WORLD_MAP = buildLookup(worldModules)
const UNIT_MAP = buildLookup(unitModules)

export function getHeroPortraitUrl(heroId) {
  if (!heroId) return null
  return PORTRAIT_MAP[`hero_${heroId}.png`] || null
}

// Full unit sprite strip (12 frames); UI shows frame 1 via background-size.
export function getHeroUnitUrl(heroId) {
  if (!heroId) return null
  return UNIT_MAP[`hero_${heroId}.png`] || null
}

export function getEnemyPortraitUrl(enemyId) {
  if (!enemyId) return null
  return PORTRAIT_MAP[`enemy_${enemyId}.png`] || null
}

export function getUiAssetUrl(name) {
  if (!name) return null
  const file = name.endsWith('.png') ? name : `${name}.png`
  return UI_MAP[file] || null
}

export function getBuildingAssetUrl(iconKey) {
  if (!iconKey) return null
  const file = iconKey.endsWith('.png') ? iconKey : `${iconKey}.png`
  return WORLD_MAP[file] || null
}

export const HERO_FALLBACK_ICON = {
  militia: '🛡️',
  slinger: '🏹',
  woodsman: '🪓',
  spearman: '🗡️',
  pyro: '🔥',
  herbalist: '🍵',
  frost: '❄️',
  storm: '⚡',
  paladin: '🔨',
  sunknight: '☀️',
  dragon: '🐉',
}

export const ENEMY_FALLBACK_ICON = {
  goblin_moss: '👺',
  goblin_ember: '💣',
  goblin_ash: '🪖',
  slime_green: '🟢',
  boss_warchief: '👑',
  boss_kingslime: '🫧',
}

export const BUILDING_FALLBACK_ICON = {
  keep: '🏰',
  portal: '🌀',
  mill: '🌾',
  barracks: '⛺',
  forge: '⚒️',
}

export const ARTIFACT_FALLBACK_ICON = {
  sunblade: '⚔️',
  feather: '🪶',
  vitality: '💚',
  slimebane: '📌',
  swift: '💨',
}

export const GATE_EMOJI = {
  N: '⬆',
  E: '➡',
  S: '⬇',
  W: '⬅',
}

export const BUILDING_ORDER = ['keep', 'portal', 'mill', 'barracks', 'forge']

export function getTownLevel(save) {
  const b = save?.buildings || {}
  const extra = Object.values(b).reduce((sum, lv) => sum + Math.max(0, (Number(lv) || 1) - 1), 0)
  return 1 + extra
}

export function formatPct(val) {
  return `${Math.round((Number(val) || 0) * 100)}%`
}

export function formatOddsPct(val) {
  const pct = (Number(val) || 0) * 100
  return pct >= 10 || Number.isInteger(Number(pct.toFixed(1))) ? `${Math.round(pct)}%` : `${pct.toFixed(1)}%`
}

export function formatBuildingBonus(buildingId, level, caps) {
  const lv = Math.max(1, Number(level) || 1)
  switch (buildingId) {
    case 'keep':
      return `Keep ${caps.maxKeepHp} HP · Gates ${caps.maxGateHp} HP`
    case 'portal':
      return `Rare+ odds +${(caps.portalOddsBoost * 100).toFixed(1).replace(/\.0$/, '')}%`
    case 'mill':
      return `Dawn Gold ×${caps.dawnGoldMult.toFixed(2)} · +${caps.supplyRegen.toFixed(1)}⚡/s`
    case 'barracks':
      return `Max ${caps.maxSupply}⚡ · -${caps.recoveryCutSec.toFixed(1)}s rec.`
    case 'forge':
      return `ATK +${Math.round((caps.forgeDmgMult - 1) * 100)}% · HP +${Math.round((caps.forgeHpMult - 1) * 100)}%`
    default:
      return `Level ${lv}`
  }
}

export function getStatSummaryForBuilding(buildingId, save, levelOverride) {
  const testSave = {
    ...save,
    buildings: { ...(save?.buildings || {}), [buildingId]: levelOverride },
  }
  return testSave
}

export function getRoleShort(role) {
  if (!role) return 'Hero'
  return role
}
