// Four Gates! — Central game data, roster, world geometry, economy & balance.
// Pure ESM module (React-free, Phaser-free). Components never hardcode stats.

export const GAME = {
  name: 'Four Gates!',
  subtitle: 'A living town. Four gates. Raids strike when the horn sounds.',
  version: '1.0.0',
  appId: 'com.game2.game',
  orientation: 'landscape',
}

export const WORLD = {
  W: 1440,
  H: 920,
  CX: 720,
  CY: 460,
  THW: 215, // half-width of walled town courtyard
  THH: 160, // half-height of walled town courtyard
}

export const GATE_KEYS = ['N', 'E', 'S', 'W']

export const GATES = {
  N: {
    key: 'N',
    label: 'North Gate',
    short: 'N',
    arrow: '▲',
    x: 720,
    y: 292,
    spawnX: 720,
    spawnY: 36,
    postX: 720,
    postY: 228,
    keepX: 720,
    keepY: 422,
    dx: 0,
    dy: 1, // inward travel direction (spawn -> keep)
    outX: 0,
    outY: -1, // outward direction (keep -> spawn)
    laneHalfWidth: 46,
    laneLength: 256,
    angle: -Math.PI / 2,
    waypoints: [
      { x: 720, y: 36 },
      { x: 720, y: 164 },
      { x: 720, y: 292 },
    ],
  },
  E: {
    key: 'E',
    label: 'East Gate',
    short: 'E',
    arrow: '►',
    x: 943,
    y: 460,
    spawnX: 1404,
    spawnY: 460,
    postX: 1024,
    postY: 460,
    keepX: 760,
    keepY: 460,
    dx: -1,
    dy: 0,
    outX: 1,
    outY: 0,
    laneHalfWidth: 46,
    laneLength: 461,
    angle: 0,
    waypoints: [
      { x: 1404, y: 460 },
      { x: 1172, y: 460 },
      { x: 943, y: 460 },
    ],
  },
  S: {
    key: 'S',
    label: 'South Gate',
    short: 'S',
    arrow: '▼',
    x: 720,
    y: 628,
    spawnX: 720,
    spawnY: 884,
    postX: 720,
    postY: 688,
    keepX: 720,
    keepY: 498,
    dx: 0,
    dy: -1,
    outX: 0,
    outY: 1,
    laneHalfWidth: 46,
    laneLength: 256,
    angle: Math.PI / 2,
    waypoints: [
      { x: 720, y: 884 },
      { x: 720, y: 756 },
      { x: 720, y: 628 },
    ],
  },
  W: {
    key: 'W',
    label: 'West Gate',
    short: 'W',
    arrow: '◄',
    x: 497,
    y: 460,
    spawnX: 36,
    spawnY: 460,
    postX: 416,
    postY: 460,
    keepX: 680,
    keepY: 460,
    dx: 1,
    dy: 0,
    outX: -1,
    outY: 0,
    laneHalfWidth: 46,
    laneLength: 461,
    angle: Math.PI,
    waypoints: [
      { x: 36, y: 460 },
      { x: 268, y: 460 },
      { x: 497, y: 460 },
    ],
  },
}

export const RARITY_ORDER = ['common', 'rare', 'mythic', 'legendary']

export const RARITIES = {
  common: {
    id: 'common',
    label: 'Common',
    color: '#6e8061',
    bg: '#eef2e8',
    border: '#546448',
    text: '#2e3826',
    odds: 0.60,
  },
  rare: {
    id: 'rare',
    label: 'Rare',
    color: '#4678ab',
    bg: '#e5eff8',
    border: '#315982',
    text: '#1b3552',
    odds: 0.28,
  },
  mythic: {
    id: 'mythic',
    label: 'Mythic',
    color: '#8f558e',
    bg: '#f4e8f3',
    border: '#6b3b6a',
    text: '#442043',
    odds: 0.10,
  },
  legendary: {
    id: 'legendary',
    label: 'Legendary',
    color: '#c98223',
    bg: '#fdf3dc',
    border: '#945b10',
    text: '#543207',
    odds: 0.02,
  },
}

export const HERO_IDS = [
  'militia',
  'slinger',
  'woodsman',
  'spearman',
  'pyro',
  'herbalist',
  'frost',
  'storm',
  'paladin',
  'sunknight',
  'dragon',
]

export const HERO_DEFS = {
  militia: {
    id: 'militia',
    name: 'Militia',
    rarity: 'common',
    role: 'Tank',
    supply: 18,
    hp: 240,
    dmg: 22,
    rate: 1.15,
    spd: 96,
    range: 44,
    splash: 0,
    cleaveCount: 1,
    slow: 0,
    slowDur: 0,
    freezeEvery: 0,
    freezeDur: 0,
    chain: 0,
    chainMult: 0,
    heal: 0,
    healRadius: 0,
    healCd: 0,
    shieldEvery: 3,
    shieldMult: 0.6, // -40% damage taken
    shieldDur: 2.0,
    critChance: 0,
    critMult: 1,
    burnDps: 0,
    burnDur: 0,
    meteorEvery: 0,
    meteorRadius: 0,
    meteorMult: 0,
    knockback: 0,
    selfHeal: 0,
    armorPierce: false,
    magic: false,
    tall: false,
    projectile: false,
    fxKey: 'sword_slash',
    hitFxKey: 'shield_block',
    sfxKey: 'sword',
    tagline: 'Polishes his bucket-helm twice daily.',
    abilityDesc: 'Every 3rd attack raises buckler guard (-40% dmg taken for 2s).',
  },
  slinger: {
    id: 'slinger',
    name: 'Archer',
    rarity: 'common',
    role: 'Sniper',
    supply: 16,
    hp: 115,
    dmg: 26,
    rate: 1.25,
    spd: 104,
    range: 235,
    splash: 0,
    cleaveCount: 1,
    slow: 0,
    slowDur: 0,
    freezeEvery: 0,
    freezeDur: 0,
    chain: 0,
    chainMult: 0,
    heal: 0,
    healRadius: 0,
    healCd: 0,
    shieldEvery: 0,
    shieldMult: 1,
    shieldDur: 0,
    critChance: 0.20,
    critMult: 1.8,
    burnDps: 0,
    burnDur: 0,
    meteorEvery: 0,
    meteorRadius: 0,
    meteorMult: 0,
    knockback: 0,
    selfHeal: 0,
    armorPierce: false,
    magic: false,
    tall: false,
    projectile: true,
    projectileSpeed: 460,
    projectileColor: '#e8c484',
    fxKey: 'hit_spark',
    hitFxKey: 'crit_hit',
    sfxKey: 'arrow',
    tagline: 'Never misses an apple. Goblins are bigger than apples.',
    abilityDesc: 'Long-range arrows with 20% chance to crit for 1.8× damage.',
  },
  woodsman: {
    id: 'woodsman',
    name: 'Woodsman',
    rarity: 'common',
    role: 'Cleave',
    supply: 20,
    hp: 195,
    dmg: 30,
    rate: 0.85,
    spd: 92,
    range: 54,
    splash: 58,
    cleaveCount: 4,
    slow: 0,
    slowDur: 0,
    freezeEvery: 0,
    freezeDur: 0,
    chain: 0,
    chainMult: 0,
    heal: 0,
    healRadius: 0,
    healCd: 0,
    shieldEvery: 0,
    shieldMult: 1,
    shieldDur: 0,
    critChance: 0,
    critMult: 1,
    burnDps: 0,
    burnDur: 0,
    meteorEvery: 0,
    meteorRadius: 0,
    meteorMult: 0,
    knockback: 28,
    selfHeal: 0,
    armorPierce: false,
    magic: false,
    tall: false,
    projectile: false,
    fxKey: 'heavy_cleave',
    hitFxKey: 'heavy_cleave',
    sfxKey: 'axe',
    tagline: 'Thought the horde was firewood. Honest mistake.',
    abilityDesc: 'Heavy axe cleave hits up to 4 foes and knocks them back.',
  },
  spearman: {
    id: 'spearman',
    name: 'Pike Guard',
    rarity: 'rare',
    role: 'Slow',
    supply: 24,
    hp: 210,
    dmg: 28,
    rate: 1.05,
    spd: 95,
    range: 92,
    splash: 38,
    cleaveCount: 2,
    slow: 0.40,
    slowDur: 2.5,
    freezeEvery: 0,
    freezeDur: 0,
    chain: 0,
    chainMult: 0,
    heal: 0,
    healRadius: 0,
    healCd: 0,
    shieldEvery: 0,
    shieldMult: 1,
    shieldDur: 0,
    critChance: 0,
    critMult: 1,
    burnDps: 0,
    burnDur: 0,
    meteorEvery: 0,
    meteorRadius: 0,
    meteorMult: 0,
    knockback: 0,
    selfHeal: 0,
    armorPierce: false,
    magic: false,
    tall: false,
    projectile: false,
    fxKey: 'spear_sweep',
    hitFxKey: 'spear_sweep',
    sfxKey: 'spear',
    tagline: 'Social distancing champion since the First Siege.',
    abilityDesc: 'Long reach pike sweep slows struck foes by 40% for 2.5s.',
  },
  pyro: {
    id: 'pyro',
    name: 'Pyromancer',
    rarity: 'rare',
    role: 'Fire AoE',
    supply: 28,
    hp: 130,
    dmg: 34,
    rate: 0.85,
    spd: 92,
    range: 215,
    splash: 62,
    cleaveCount: 8,
    slow: 0,
    slowDur: 0,
    freezeEvery: 0,
    freezeDur: 0,
    chain: 0,
    chainMult: 0,
    heal: 0,
    healRadius: 0,
    healCd: 0,
    shieldEvery: 0,
    shieldMult: 1,
    shieldDur: 0,
    critChance: 0,
    critMult: 1,
    burnDps: 12,
    burnDur: 3.0,
    meteorEvery: 0,
    meteorRadius: 0,
    meteorMult: 0,
    knockback: 0,
    selfHeal: 0,
    armorPierce: false,
    magic: true,
    tall: false,
    projectile: true,
    projectileSpeed: 340,
    projectileColor: '#e86f30',
    fxKey: 'fireball',
    hitFxKey: 'small_explosion',
    sfxKey: 'fire',
    tagline: 'Banned from baking bread. Great at baking goblins.',
    abilityDesc: '62px fireball AoE ignites foes for 3s burn DoT.',
  },
  herbalist: {
    id: 'herbalist',
    name: 'Cleric',
    rarity: 'rare',
    role: 'Healer',
    supply: 22,
    hp: 150,
    dmg: 18,
    rate: 1.0,
    spd: 98,
    range: 195,
    splash: 0,
    cleaveCount: 1,
    slow: 0,
    slowDur: 0,
    freezeEvery: 0,
    freezeDur: 0,
    chain: 0,
    chainMult: 0,
    heal: 34,
    healRadius: 140,
    healCd: 3.2,
    shieldEvery: 0,
    shieldMult: 1,
    shieldDur: 0,
    critChance: 0,
    critMult: 1,
    burnDps: 0,
    burnDur: 0,
    meteorEvery: 0,
    meteorRadius: 0,
    meteorMult: 0,
    knockback: 0,
    selfHeal: 0,
    armorPierce: false,
    magic: true,
    tall: false,
    projectile: true,
    projectileSpeed: 360,
    projectileColor: '#90c86d',
    fxKey: 'heal_aoe',
    hitFxKey: 'healing_bloom',
    sfxKey: 'heal',
    tagline: 'Chamomile tea cures bruises, hexes, and bad morale.',
    abilityDesc: 'Fires herb bolts and casts lane AoE heal on wounded allies.',
  },
  frost: {
    id: 'frost',
    name: 'Frost Mage',
    rarity: 'mythic',
    role: 'Freeze',
    supply: 34,
    hp: 155,
    dmg: 36,
    rate: 0.85,
    spd: 92,
    range: 220,
    splash: 68,
    cleaveCount: 10,
    slow: 0.55,
    slowDur: 2.8,
    freezeEvery: 3,
    freezeDur: 1.4,
    chain: 0,
    chainMult: 0,
    heal: 0,
    healRadius: 0,
    healCd: 0,
    shieldEvery: 0,
    shieldMult: 1,
    shieldDur: 0,
    critChance: 0,
    critMult: 1,
    burnDps: 0,
    burnDur: 0,
    meteorEvery: 0,
    meteorRadius: 0,
    meteorMult: 0,
    knockback: 0,
    selfHeal: 0,
    armorPierce: false,
    magic: true,
    tall: false,
    projectile: true,
    projectileSpeed: 350,
    projectileColor: '#7ebee8',
    fxKey: 'frost_nova',
    hitFxKey: 'ice_spikes',
    sfxKey: 'frost',
    tagline: 'Keeps his lemonade chilled and his goblins solid.',
    abilityDesc: '68px AoE chills foes by 55%; every 3rd cast freezes for 1.4s.',
  },
  storm: {
    id: 'storm',
    name: 'Storm Bow',
    rarity: 'mythic',
    role: 'Chain',
    supply: 34,
    hp: 140,
    dmg: 44,
    rate: 1.05,
    spd: 106,
    range: 245,
    splash: 0,
    cleaveCount: 1,
    slow: 0,
    slowDur: 0,
    freezeEvery: 0,
    freezeDur: 0,
    chain: 3,
    chainMult: 0.72,
    heal: 0,
    healRadius: 0,
    healCd: 0,
    shieldEvery: 0,
    shieldMult: 1,
    shieldDur: 0,
    critChance: 0,
    critMult: 1,
    burnDps: 0,
    burnDur: 0,
    meteorEvery: 0,
    meteorRadius: 0,
    meteorMult: 0,
    knockback: 0,
    selfHeal: 0,
    armorPierce: true,
    magic: true,
    tall: false,
    projectile: true,
    projectileSpeed: 560,
    projectileColor: '#f2d36b',
    fxKey: 'chain_lightning',
    hitFxKey: 'zap_hit',
    sfxKey: 'lightning',
    tagline: 'Shot a thundercloud once. It never forgave her.',
    abilityDesc: 'Armor-piercing chain lightning jumps across 3 targets.',
  },
  paladin: {
    id: 'paladin',
    name: 'Paladin',
    rarity: 'mythic',
    role: 'Holy Tank',
    supply: 38,
    hp: 380,
    dmg: 46,
    rate: 0.90,
    spd: 90,
    range: 64,
    splash: 66,
    cleaveCount: 5,
    slow: 0,
    slowDur: 0,
    freezeEvery: 0,
    freezeDur: 0,
    chain: 0,
    chainMult: 0,
    heal: 0,
    healRadius: 0,
    healCd: 0,
    shieldEvery: 0,
    shieldMult: 1,
    shieldDur: 0,
    critChance: 0,
    critMult: 1,
    burnDps: 0,
    burnDur: 0,
    meteorEvery: 0,
    meteorRadius: 0,
    meteorMult: 0,
    knockback: 18,
    selfHeal: 22,
    armorPierce: false,
    magic: true,
    tall: false,
    projectile: false,
    fxKey: 'holy_smite',
    hitFxKey: 'hammer_smash',
    sfxKey: 'holy',
    tagline: 'Sworn to defend the keep, and also the bakery.',
    abilityDesc: 'Hammer cleave triggers 66px holy smite and self-heals each swing.',
  },
  sunknight: {
    id: 'sunknight',
    name: 'Sun Knight',
    rarity: 'legendary',
    role: 'Sun Wave',
    supply: 48,
    hp: 480,
    dmg: 66,
    rate: 0.95,
    spd: 94,
    range: 76,
    splash: 86,
    cleaveCount: 6,
    slow: 0,
    slowDur: 0,
    freezeEvery: 0,
    freezeDur: 0,
    chain: 0,
    chainMult: 0,
    heal: 0,
    healRadius: 0,
    healCd: 0,
    shieldEvery: 0,
    shieldMult: 1,
    shieldDur: 0,
    critChance: 0,
    critMult: 1,
    burnDps: 0,
    burnDur: 0,
    meteorEvery: 0,
    meteorRadius: 0,
    meteorMult: 0,
    knockback: 40,
    selfHeal: 18,
    armorPierce: false,
    magic: true,
    tall: true,
    projectile: false,
    fxKey: 'holy_pillar',
    hitFxKey: 'spin_slash',
    sfxKey: 'holy',
    tagline: 'Blinds goblins with both righteousness and spotless polish.',
    abilityDesc: '86px solar spin-slash knocks foes back and drops a sun pillar.',
  },
  dragon: {
    id: 'dragon',
    name: 'Dragon Tamer',
    rarity: 'legendary',
    role: 'Inferno',
    supply: 48,
    hp: 310,
    dmg: 58,
    rate: 0.92,
    spd: 100,
    range: 215,
    splash: 98,
    cleaveCount: 12,
    slow: 0,
    slowDur: 0,
    freezeEvery: 0,
    freezeDur: 0,
    chain: 0,
    chainMult: 0,
    heal: 0,
    healRadius: 0,
    healCd: 0,
    shieldEvery: 0,
    shieldMult: 1,
    shieldDur: 0,
    critChance: 0,
    critMult: 1,
    burnDps: 18,
    burnDur: 3.0,
    meteorEvery: 3,
    meteorRadius: 112,
    meteorMult: 1.85,
    knockback: 0,
    selfHeal: 0,
    armorPierce: false,
    magic: true,
    tall: true,
    projectile: true,
    projectileSpeed: 380,
    projectileColor: '#e0532c',
    fxKey: 'fire_breath',
    hitFxKey: 'meteor',
    sfxKey: 'dragon',
    tagline: 'Barnaby is totally house-trained. Mostly.',
    abilityDesc: '98px fire breath burns foes; every 3rd cast calls a meteor.',
  },
}

export const ENEMY_IDS = [
  'goblin_moss',
  'goblin_ember',
  'goblin_ash',
  'slime_green',
  'boss_warchief',
  'boss_kingslime',
]

export const ENEMY_DEFS = {
  goblin_moss: {
    id: 'goblin_moss',
    name: 'Moss Goblin',
    hp: 104,
    dmg: 12,
    rate: 1.0,
    spd: 36,
    range: 34,
    armor: 0,
    bounty: 4,
    splash: 0,
    ranged: false,
    isSlime: false,
    isBoss: false,
    tall: false,
    splitAt: 0,
    splitEnemyId: null,
    splitCount: 0,
    fxKey: 'blunt_hit',
    hitFxKey: 'hit_spark',
    sfxKey: 'goblin_hit',
    tagline: 'Armed with a stolen wooden soup ladle.',
  },
  goblin_ember: {
    id: 'goblin_ember',
    name: 'Goblin Bomber',
    hp: 84,
    dmg: 18,
    rate: 0.72,
    spd: 34,
    range: 145,
    armor: 0,
    bounty: 6,
    splash: 38,
    ranged: true,
    projectileSpeed: 250,
    projectileColor: '#e87835',
    isSlime: false,
    isBoss: false,
    tall: false,
    splitAt: 0,
    splitEnemyId: null,
    splitCount: 0,
    fxKey: 'small_explosion',
    hitFxKey: 'fireball',
    sfxKey: 'fire',
    tagline: 'Forgot which end of the firecracker to throw.',
  },
  goblin_ash: {
    id: 'goblin_ash',
    name: 'Ash Raider',
    hp: 155,
    dmg: 17,
    rate: 0.88,
    spd: 30,
    range: 36,
    armor: 0.30, // 30% physical damage resistance
    bounty: 7,
    splash: 0,
    ranged: false,
    isSlime: false,
    isBoss: false,
    tall: false,
    splitAt: 0,
    splitEnemyId: null,
    splitCount: 0,
    fxKey: 'blunt_hit',
    hitFxKey: 'shield_block',
    sfxKey: 'goblin_hit',
    tagline: 'Wears a cast-iron stew pot. Surprisingly effective.',
  },
  slime_green: {
    id: 'slime_green',
    name: 'Meadow Slime',
    hp: 132,
    dmg: 11,
    rate: 0.90,
    spd: 28,
    range: 32,
    armor: 0,
    bounty: 5,
    splash: 0,
    ranged: false,
    isSlime: true,
    isBoss: false,
    tall: false,
    splitAt: 0,
    splitEnemyId: null,
    splitCount: 0,
    fxKey: 'acid_splash',
    hitFxKey: 'acid_splash',
    sfxKey: 'slime',
    tagline: 'Bouncy, jiggly, smells faintly of pickles.',
  },
  boss_warchief: {
    id: 'boss_warchief',
    name: 'Goblin War Chief',
    hp: 720,
    dmg: 34,
    rate: 0.65,
    spd: 24,
    range: 52,
    armor: 0.20,
    bounty: 30,
    splash: 74,
    ranged: false,
    isSlime: false,
    isBoss: true,
    tall: true,
    splitAt: 0,
    splitEnemyId: null,
    splitCount: 0,
    fxKey: 'ground_slam',
    hitFxKey: 'quake',
    sfxKey: 'boss_slam',
    tagline: 'Yells very loud and swings an entire pine tree.',
  },
  boss_kingslime: {
    id: 'boss_kingslime',
    name: 'King Slime',
    hp: 880,
    dmg: 28,
    rate: 0.72,
    spd: 22,
    range: 48,
    armor: 0.05,
    bounty: 40,
    splash: 46,
    ranged: false,
    isSlime: true,
    isBoss: true,
    tall: true,
    splitAt: 0.5, // splits into 2 slimes at 50% HP
    splitEnemyId: 'slime_green',
    splitCount: 2,
    fxKey: 'acid_splash',
    hitFxKey: 'quake',
    sfxKey: 'slime',
    tagline: 'Crowned himself in the town pond. Splits when poked.',
  },
}

export const FUSION_RECIPES = [
  {
    id: 'paladin',
    name: 'Oath of Light',
    ingredients: ['militia', 'herbalist'],
    result: 'paladin',
    cost: 140,
    desc: 'Combine Militia + Cleric to forge a Paladin.',
  },
  {
    id: 'storm',
    name: 'Thunderfletch',
    ingredients: ['slinger', 'pyro'],
    result: 'storm',
    cost: 140,
    desc: 'Combine Archer + Pyromancer to forge a Storm Bow.',
  },
  {
    id: 'frost',
    name: 'Winterwatch',
    ingredients: ['spearman', 'woodsman'],
    result: 'frost',
    cost: 140,
    desc: 'Combine Pike Guard + Woodsman to forge a Frost Mage.',
  },
  {
    id: 'sunknight',
    name: 'Solar Coronation',
    ingredients: ['paladin', 'pyro'],
    result: 'sunknight',
    cost: 320,
    desc: 'Crown Paladin + Pyromancer into a Sun Knight.',
  },
  {
    id: 'dragon',
    name: 'Tempest Hatchling',
    ingredients: ['storm', 'frost'],
    result: 'dragon',
    cost: 320,
    desc: 'Unite Storm Bow + Frost Mage into a Dragon Tamer.',
  },
]

export const RANK_MERGE_COSTS = {
  1: 65,
  2: 160,
  3: 320,
}

export const MAX_RANK = 4

export const RANK_SCALING = {
  hpPerRank: 0.45,
  dmgPerRank: 0.42,
}

// All 5 buildings positioned comfortably inside the courtyard [505..935, 300..620]
export const BUILDING_DEFS = {
  keep: {
    id: 'keep',
    name: 'Town Keep',
    x: 720,
    y: 452,
    maxLevel: 5,
    baseCost: 90,
    costGrowth: 1.55,
    icon: 'bldg_keep',
    desc: 'Reinforces Keep HP and all four Gate Barricades.',
    effectLabel: '+120 Keep HP & +50 Gate HP / lv',
    keepHpPerLevel: 120,
    gateHpPerLevel: 50,
  },
  portal: {
    id: 'portal',
    name: 'Summon Portal',
    x: 605,
    y: 392,
    maxLevel: 5,
    baseCost: 80,
    costGrowth: 1.55,
    icon: 'bldg_portal',
    desc: 'Improves Rare, Mythic, and Legendary summon odds.',
    effectLabel: '+2.5% Rare+ odds / lv',
    oddsBoostPerLevel: 0.025,
  },
  mill: {
    id: 'mill',
    name: 'Grain Mill',
    x: 835,
    y: 392,
    maxLevel: 5,
    baseCost: 75,
    costGrowth: 1.5,
    icon: 'bldg_mill',
    desc: 'Multiplies Dawn Gold bonus and accelerates Supply regen.',
    effectLabel: '+18% Dawn Gold & +0.7 Supply/s / lv',
    goldMultPerLevel: 0.18,
    supplyRegenPerLevel: 0.7,
  },
  barracks: {
    id: 'barracks',
    name: 'Barracks',
    x: 605,
    y: 528,
    maxLevel: 5,
    baseCost: 85,
    costGrowth: 1.55,
    icon: 'bldg_barracks',
    desc: 'Raises Max Supply and speeds up wounded retreat recovery.',
    effectLabel: '+14 Max Supply & -0.8s recovery / lv',
    maxSupplyPerLevel: 14,
    recoveryCutPerLevel: 0.8,
  },
  forge: {
    id: 'forge',
    name: 'Blacksmith Forge',
    x: 835,
    y: 528,
    maxLevel: 5,
    baseCost: 95,
    costGrowth: 1.6,
    icon: 'bldg_forge',
    desc: 'Sharpens blades and rivets armor across the whole roster.',
    effectLabel: '+8% Hero ATK & +8% HP / lv',
    dmgMultPerLevel: 0.08,
    hpMultPerLevel: 0.08,
  },
}

export const ARTIFACT_DEFS = {
  sunblade: {
    id: 'sunblade',
    name: 'Sunblade Charm',
    rarity: 'rare',
    desc: '+18% ATK damage.',
    dmgMult: 0.18,
    hpMult: 0,
    slimeDmgMult: 0,
    attackSpeedMult: 0,
    moveSpeedMult: 0,
    recoveryCutMult: 0,
  },
  feather: {
    id: 'feather',
    name: 'Hawk Feather',
    rarity: 'common',
    desc: '+16% Attack Speed.',
    dmgMult: 0,
    hpMult: 0,
    slimeDmgMult: 0,
    attackSpeedMult: 0.16,
    moveSpeedMult: 0,
    recoveryCutMult: 0,
  },
  vitality: {
    id: 'vitality',
    name: 'Oakheart Amulet',
    rarity: 'rare',
    desc: '+25% Max HP.',
    dmgMult: 0,
    hpMult: 0.25,
    slimeDmgMult: 0,
    attackSpeedMult: 0,
    moveSpeedMult: 0,
    recoveryCutMult: 0,
  },
  slimebane: {
    id: 'slimebane',
    name: 'Pickle-Slayer Pin',
    rarity: 'mythic',
    desc: '+45% Damage vs Slimes.',
    dmgMult: 0,
    hpMult: 0,
    slimeDmgMult: 0.45,
    attackSpeedMult: 0,
    moveSpeedMult: 0,
    recoveryCutMult: 0,
  },
  swift: {
    id: 'swift',
    name: 'Wind Boots',
    rarity: 'mythic',
    desc: '+22% Move Speed & -30% wounded recovery.',
    dmgMult: 0,
    hpMult: 0,
    slimeDmgMult: 0,
    attackSpeedMult: 0,
    moveSpeedMult: 0.22,
    recoveryCutMult: 0.30,
  },
}

export const CHAPTERS = [
  {
    id: 1,
    name: 'Emerald March',
    subtitle: 'Sunlit meadows & cheerful chaos',
    unlockCost: 0,
    requiredNight: 1,
    requiredChapter: null,
    goldMult: 1.0,
    hpMult: 1.0,
    oddsBoost: 0,
    dayPalette: {
      grass: '#73ab50',
      grassAlt: '#669b45',
      road: '#d9be8f',
      roadEdge: '#b69764',
      wall: '#c9bfa8',
      wallTop: '#dfd7c3',
      water: '#68a9c9',
      foliage: '#4f8636',
      ambientTint: '#fff5df',
      skyTop: '#a8dcf5',
      skyBottom: '#f2e8cf',
      fogColor: 'rgba(255, 244, 214, 0.08)',
      lanternColor: '#f5cb6c',
    },
    nightPalette: {
      grass: '#385745',
      grassAlt: '#2f4b3b',
      road: '#6b6557',
      roadEdge: '#4d483f',
      wall: '#6e7278',
      wallTop: '#8f9396',
      water: '#2e5170',
      foliage: '#284536',
      ambientTint: '#2b4263',
      skyTop: '#21334d',
      skyBottom: '#4e4866',
      fogColor: 'rgba(32, 48, 76, 0.28)',
      lanternColor: '#ffb74d',
    },
  },
  {
    id: 2,
    name: 'Mossfen Bridge',
    subtitle: 'River reeds & bouncy slime kings',
    unlockCost: 240,
    requiredNight: 4,
    requiredChapter: 1,
    goldMult: 1.35,
    hpMult: 1.35,
    oddsBoost: 0.03,
    dayPalette: {
      grass: '#689c68',
      grassAlt: '#5a8c5a',
      road: '#c9be9e',
      roadEdge: '#9e9170',
      wall: '#b8bda9',
      wallTop: '#d3d7c6',
      water: '#5697a8',
      foliage: '#3d704a',
      ambientTint: '#edf6ee',
      skyTop: '#9fcdd6',
      skyBottom: '#e5efe1',
      fogColor: 'rgba(220, 240, 228, 0.12)',
      lanternColor: '#f3d27a',
    },
    nightPalette: {
      grass: '#2d4d47',
      grassAlt: '#25423d',
      road: '#5c665f',
      roadEdge: '#3e4741',
      wall: '#647373',
      wallTop: '#849492',
      water: '#274d59',
      foliage: '#1f3a36',
      ambientTint: '#23404f',
      skyTop: '#1b3140',
      skyBottom: '#3e545e',
      fogColor: 'rgba(26, 56, 60, 0.30)',
      lanternColor: '#ffca6b',
    },
  },
  {
    id: 3,
    name: 'Ashen Frontier',
    subtitle: 'Autumn ridges & big boss energy',
    unlockCost: 520,
    requiredNight: 7,
    requiredChapter: 2,
    goldMult: 1.75,
    hpMult: 1.75,
    oddsBoost: 0.06,
    dayPalette: {
      grass: '#b59a5e',
      grassAlt: '#a2874d',
      road: '#d4b28a',
      roadEdge: '#a8835c',
      wall: '#bfa99b',
      wallTop: '#d9c5b8',
      water: '#6e96a8',
      foliage: '#b8683c',
      ambientTint: '#fff0db',
      skyTop: '#f0b886',
      skyBottom: '#f7e1c1',
      fogColor: 'rgba(244, 198, 148, 0.12)',
      lanternColor: '#ffb357',
    },
    nightPalette: {
      grass: '#4c3e3a',
      grassAlt: '#403431',
      road: '#69554a',
      roadEdge: '#4a3b34',
      wall: '#706262',
      wallTop: '#91807f',
      water: '#34495e',
      foliage: '#57362b',
      ambientTint: '#3d3042',
      skyTop: '#2c2336',
      skyBottom: '#664147',
      fogColor: 'rgba(66, 38, 44, 0.30)',
      lanternColor: '#ff9d47',
    },
  },
]

export const PORTAL_CONFIG = {
  roll1Gold: 60,
  roll5Gold: 270,
  roll5Gems: 15,
  mythicPity: 10,
  newHeroPity: 10,
  firstSummonGuaranteedNew: true,
  maxRankDupGold: 40,
  odds: {
    common: 0.60,
    rare: 0.28,
    mythic: 0.10,
    legendary: 0.02,
  },
  minCommonOdds: 0.25,
  duplicateGemsFallback: 0,
}

export const QUEST_DEFS = [
  {
    id: 'q_first_night',
    title: 'Hold the Dawn',
    desc: 'Survive 1 Night.',
    stat: 'nightsSurvived',
    target: 1,
    reward: { gold: 75, gems: 5, artifactId: null },
  },
  {
    id: 'q_summon_3',
    title: 'Portal Regular',
    desc: 'Summon 3 heroes from the Portal.',
    stat: 'summons',
    target: 3,
    reward: { gold: 80, gems: 5, artifactId: 'feather' },
  },
  {
    id: 'q_dispatch_10',
    title: 'Gate Captain',
    desc: 'Dispatch heroes to the gates 10 times.',
    stat: 'dispatches',
    target: 10,
    reward: { gold: 65, gems: 4, artifactId: null },
  },
  {
    id: 'q_rally_3',
    title: 'Toot the Horn',
    desc: 'Sound the Rally Horn 3 times.',
    stat: 'rallyUses',
    target: 3,
    reward: { gold: 70, gems: 5, artifactId: null },
  },
  {
    id: 'q_upgrade_2',
    title: 'Village Planner',
    desc: 'Upgrade any town building 2 times.',
    stat: 'upgrades',
    target: 2,
    reward: { gold: 90, gems: 5, artifactId: 'vitality' },
  },
  {
    id: 'q_merge_1',
    title: 'Double Trouble',
    desc: 'Merge duplicate heroes to rank up.',
    stat: 'merges',
    target: 1,
    reward: { gold: 100, gems: 8, artifactId: null },
  },
  {
    id: 'q_slay_40',
    title: 'Goblin Sweeper',
    desc: 'Defeat 40 enemies across Nights.',
    stat: 'enemiesDefeated',
    target: 40,
    reward: { gold: 110, gems: 8, artifactId: 'slimebane' },
  },
  {
    id: 'q_fuse_1',
    title: 'Master Recipe',
    desc: 'Craft 1 Fusion Recipe hero.',
    stat: 'fusions',
    target: 1,
    reward: { gold: 150, gems: 10, artifactId: null },
  },
  {
    id: 'q_boss_1',
    title: 'Crown Cracker',
    desc: 'Defeat a Boss enemy.',
    stat: 'bossesDefeated',
    target: 1,
    reward: { gold: 160, gems: 12, artifactId: 'swift' },
  },
  {
    id: 'q_night_5',
    title: 'Five-Night Mayor',
    desc: 'Survive 5 Nights.',
    stat: 'nightsSurvived',
    target: 5,
    reward: { gold: 240, gems: 20, artifactId: null },
  },
]

export const BALANCE = {
  baseKeepHp: 350,
  baseGateHp: 180,
  baseSupplyMax: 100,
  baseSupplyRegen: 4.8,
  startSupplyRatio: 0.72,
  woundedCooldown: 11.0, // seconds; reduced by Barracks and Wind Boots
  minWoundedCooldown: 3.0,
  rallyDuration: 4.5, // seconds
  rallyAtkMult: 1.35,
  rallySpeedMult: 1.30,
  rallyChargePerKill: 8,
  rallyChargePerSec: 2.2,
  rallyChargeMax: 100,
  rallyStartCharge: 40,
  hitStopKill: 0.046,
  hitStopBoss: 0.068,
  hitStopCrit: 0.025,
  hitStopMax: 0.07,
  hitStopCooldown: 0.16, // prevents back-to-back AoE kills from chain-stuttering
  defeatConsolationGoldRatio: 0.5,
  dawnBaseGems: 3,
  dawnBossBonusGems: 4,
  speedOptions: [1, 2],
}

// Pooled combat juice visual parameters for T4 (respects reduceShake / reduceFlash).
export const COMBAT_JUICE = {
  maxParticles: 120,
  maxRings: 24,
  maxPopups: 28,
  coinTargetScreenX: 112, // top-left wave/gold pill area
  coinTargetScreenY: 26,
  killPoofCount: 7,
  bossPoofCount: 16,
  killCoinCount: 3,
  bossCoinCount: 8,
  bossGemCount: 2,
  deployDustCount: 7,
  gateDustCount: 8,
  gateBreachDustCount: 22,
  gateHitTrauma: 0.14,
  critPopupSize: 22,
  normalPopupSize: 14,
  healPopupSize: 15,
  resistPopupSize: 12,
  hitRecoilPx: 7,
  critRecoilPx: 11,
  rallyBannerText: `⚔ RALLY! +${Math.round((BALANCE.rallyAtkMult - 1) * 100)}% ATK`,
  rallyBannerMs: 1450,
}

// Shared hero job tags (coordinates with T12 — single vocabulary across cards, squad & tray).
// Derived strictly from actual hero kits in HERO_DEFS.
export const HERO_JOB_DEFS = {
  blocker: { id: 'blocker', label: 'Blocker', icon: 'shield' },
  splash: { id: 'splash', label: 'Splash', icon: 'splash' },
  ranged: { id: 'ranged', label: 'Ranged', icon: 'ranged' },
  support: { id: 'support', label: 'Support', icon: 'support' },
}

export const HERO_JOB_MAP = {
  militia: 'blocker',
  paladin: 'blocker',
  sunknight: 'blocker',
  woodsman: 'splash',
  spearman: 'splash',
  pyro: 'splash',
  frost: 'splash',
  dragon: 'splash',
  slinger: 'ranged',
  storm: 'ranged',
  herbalist: 'support',
}

export function getHeroJob(heroId) {
  const jobId = HERO_JOB_MAP[heroId] || 'blocker'
  return HERO_JOB_DEFS[jobId] || HERO_JOB_DEFS.blocker
}

// Visual readability settings for T2/T2b (Clash Royale-grade silhouettes, scale & team rings).
export const UNIT_VISUALS = {
  heroScale: 1.22,
  heroTallScale: 1.16,
  enemyScale: 1.22,
  enemyTallScale: 1.16,
  enemySlimeScale: 1.30,
  bossScale: 1.38,
  outlineColor: '#1b0f08',
  outlineRadius: 2,
  outlinePad: 4,
  shadowColor: '#17100a',
  heroRingColor: '#f5b832',
  heroRingDark: '#2b1608',
  enemyRingColor: '#e03a6a',
  enemyRingDark: '#2a0916',
  bossRingOuter: '#ff3b5c',
  bossRingInner: '#f7c948',
  // Distinct sprite-matched dominant hues for arm's-length unit recognition (zero pair collisions).
  heroAccent: {
    militia: '#c9303e',   // crimson plume & tunic
    slinger: '#48962c',   // forest olive hood
    woodsman: '#9c562c',  // chestnut bark plaid
    spearman: '#3078cf',  // steel cobalt blue
    pyro: '#f26d1d',      // flame orange
    herbalist: '#15b09a', // healing teal-mint
    frost: '#38c4f4',     // glacier ice cyan
    storm: '#8d48d9',     // storm violet
    paladin: '#eef3fa',   // holy ivory-silver
    sunknight: '#ffbe14', // blazing solar gold
    dragon: '#ff3b6b',    // ruby dragon crimson
  },
  enemyAccent: {
    goblin_moss: '#7db838',
    goblin_ember: '#e85626',
    goblin_ash: '#7b6b94',
    slime_green: '#2cc269',
    boss_warchief: '#b82c3e',
    boss_kingslime: '#0ea89a',
  },
}

// Clear plaza & wall-side meadow spots for Day heroes (strictly off building & gatehouse footprints).
export const DAY_HERO_SPOTS = [
  { x: 720, y: 550 }, // front center of Keep plaza (clears Keep Lv badge)
  { x: 676, y: 558 }, // south-west plaza
  { x: 764, y: 558 }, // south-east plaza
  { x: 584, y: 676 }, // south-west garden lawn outside wall
  { x: 856, y: 676 }, // south-east garden lawn outside wall
  { x: 446, y: 566 }, // west meadow south of W gate
  { x: 994, y: 566 }, // east meadow south of E gate
  { x: 446, y: 368 }, // west meadow north of W gate
  { x: 994, y: 368 }, // east meadow north of E gate
  { x: 584, y: 268 }, // north-west meadow outside wall
  { x: 856, y: 268 }, // north-east meadow outside wall
  { x: 720, y: 722 }, // south gate road approach
]

// Visual depth & grounding settings for T3/T3b (Clash-style buildings & defensive gate towers).
export const BUILDING_VISUALS = {
  keepSize: 120,
  buildingSize: 100,
  gateSize: 110,
  visualCenterY: 434, // true vertical midpoint between N tower HP bar (196) and S badge (672)
  outlineColor: '#1b0f08',
  outlinePad: 3,
  saturationBoost: 1.22,
  shadowColor: '#21140a',
  shadowOffsetX: 20,
  shadowOffsetY: 14,
  shadowAlpha: 0.42,
  penumbraAlpha: 0.22,
  aoAlpha: 0.54,
  lockedGateScale: 0.78,
  lockedGateAlpha: 0.40,
  lockedGateTint: '#8d9996',
  plinthTop: '#a89f8d',
  plinthFront: '#6f6556',
  plinthTrim: '#1b0f08',
  // Night window/hearth/lantern glow points relative to building bottom-center anchor.
  glows: {
    keep: [
      { x: -17, y: -44, r: 22, color: '#ffbe4d', power: 0.72 },
      { x: 17, y: -44, r: 22, color: '#ffbe4d', power: 0.72 },
      { x: 0, y: -74, r: 28, color: '#ffd966', power: 0.42 },
      { x: -16, y: -22, r: 16, color: '#ffa834', power: 0.58 },
      { x: 16, y: -22, r: 16, color: '#ffa834', power: 0.58 },
    ],
    portal: [
      { x: 0, y: -38, r: 44, color: '#6fd0ff', power: 0.55 },
      { x: -24, y: -28, r: 18, color: '#ffb845', power: 0.65 },
      { x: 24, y: -28, r: 18, color: '#ffb845', power: 0.65 },
    ],
    mill: [
      { x: -2, y: -38, r: 22, color: '#ffc252', power: 0.66 },
    ],
    barracks: [
      { x: 0, y: -62, r: 20, color: '#ffc252', power: 0.68 },
      { x: -16, y: -22, r: 18, color: '#ffab38', power: 0.62 },
    ],
    forge: [
      { x: -10, y: -18, r: 34, color: '#ff8a2b', power: 0.85 },
      { x: 18, y: -36, r: 20, color: '#ffc454', power: 0.68 },
      { x: 28, y: -32, r: 16, color: '#ffae3b', power: 0.55 },
    ],
    gate: [
      { x: -24, y: -26, r: 20, color: '#ffb842', power: 0.75 },
      { x: 24, y: -26, r: 20, color: '#ffb842', power: 0.75 },
      { x: -30, y: -48, r: 14, color: '#ffd26b', power: 0.48 },
      { x: 30, y: -48, r: 14, color: '#ffd26b', power: 0.48 },
    ],
  },
}

// Town Stages: the town grows gate by gate. Stage 1 defends West only;
// each stage unlocks one more gate, raises the building level cap, and
// visibly expands the town. Upgrading costs gold + a survived-night milestone.
export const TOWN_STAGES = [
  {
    stage: 1,
    name: 'Hamlet',
    gates: ['W'],
    cost: 0,
    requireBestNight: 0,
    buildingCap: 2,
    unlockLabel: 'West Gate',
    desc: 'A cozy hamlet with one gate to guard.',
  },
  {
    stage: 2,
    name: 'Village',
    gates: ['W', 'E'],
    cost: 120,
    requireBestNight: 1,
    buildingCap: 3,
    unlockLabel: 'East Gate',
    desc: 'Opens the East Gate, new houses, buildings to Lv 3.',
  },
  {
    stage: 3,
    name: 'Town',
    gates: ['W', 'E', 'N'],
    cost: 320,
    requireBestNight: 3,
    buildingCap: 4,
    unlockLabel: 'North Gate',
    desc: 'Opens the North Gate, market plots, buildings to Lv 4.',
  },
  {
    stage: 4,
    name: 'Gatehold',
    gates: ['W', 'E', 'N', 'S'],
    cost: 650,
    requireBestNight: 5,
    buildingCap: 5,
    unlockLabel: 'South Gate',
    desc: 'All four gates open. Buildings to Lv 5. The full Four Gates!',
  },
]

export const MAX_TOWN_STAGE = TOWN_STAGES.length

export function getTownStageDef(stage) {
  const s = Math.max(1, Math.min(MAX_TOWN_STAGE, Math.floor(Number(stage) || 1)))
  return TOWN_STAGES[s - 1]
}

export function getUnlockedGates(stage) {
  return [...getTownStageDef(stage).gates]
}

// Minimum stage implied by past progress, so existing saves never lose
// gates they have already defended (migration + safety net).
export function deriveTownStageFromProgress(bestNight) {
  const n = Math.max(0, Math.floor(Number(bestNight) || 0))
  // A player who survived Night 1 already played the old 2-gate Night 1,
  // Night 3+ the 3/4-gate nights — grant those stages for free.
  if (n >= 5) return 4
  if (n >= 3) return 3
  if (n >= 1) return 2
  return 1
}

// Gates a night can actually use: the wave's gates, limited to unlocked ones.
// townStage defaults to max so pure wave queries keep legacy behaviour;
// save-driven callers always pass the real stage.
export function getActiveGatesForNight(night, townStage = MAX_TOWN_STAGE) {
  const legacy = night <= 1 ? ['W', 'E'] : night === 2 ? ['W', 'E', 'N'] : ['N', 'E', 'S', 'W']
  const legacySet = new Set(legacy)
  const active = getUnlockedGates(townStage).filter((g) => legacySet.has(g))
  return active.length > 0 ? active : ['W']
}

// spawnAdvance (Nights 1–3 only): enemies start that many px down the road so
// first contact lands in seconds on onboarding nights; tapers to 0 by Night 4.
// Explicit Waves 1–9 tuned for td_curve_check.py --strict (0 errors, 0 warnings).
// Early mean pressure ~0.74, late mean pressure ~0.82.
export const WAVE_DEFS = [
  {
    night: 1,
    title: 'Two-Gate Warmup',
    gates: ['W', 'E'],
    clearBonus: 32,
    groups: [
      { enemyId: 'goblin_moss', count: 10, spacing: 1.2, delay: 0.2, hpScale: 1.0, gates: ['W', 'E'], spawnAdvance: 240 },
    ],
  },
  {
    night: 2,
    title: 'North Watch',
    gates: ['W', 'E', 'N'],
    clearBonus: 40,
    groups: [
      { enemyId: 'goblin_moss', count: 10, spacing: 1.15, delay: 0.2, hpScale: 1.1, gates: ['W', 'E', 'N'], spawnAdvance: 170 },
      { enemyId: 'slime_green', count: 4, spacing: 1.3, delay: 4.0, hpScale: 1.05, gates: ['N', 'E'], spawnAdvance: 120 },
    ],
  },
  {
    night: 3,
    title: 'All Four Gates!',
    gates: ['N', 'E', 'S', 'W'],
    clearBonus: 48,
    groups: [
      { enemyId: 'goblin_moss', count: 12, spacing: 1.0, delay: 0.2, hpScale: 1.25, gates: ['N', 'E', 'S', 'W'], spawnAdvance: 110 },
      { enemyId: 'goblin_ember', count: 5, spacing: 1.1, delay: 3.5, hpScale: 1.15, gates: ['S', 'W', 'E'], spawnAdvance: 80 },
    ],
  },
  {
    night: 4,
    title: 'Stew-Pot Shield Wall',
    gates: ['N', 'E', 'S', 'W'],
    clearBonus: 56,
    groups: [
      { enemyId: 'goblin_moss', count: 10, spacing: 0.95, delay: 0.2, hpScale: 1.32, gates: ['N', 'E', 'S', 'W'] },
      { enemyId: 'goblin_ash', count: 5, spacing: 1.05, delay: 2.5, hpScale: 1.15, gates: ['W', 'E'] },
      { enemyId: 'slime_green', count: 5, spacing: 1.1, delay: 5.0, hpScale: 1.18, gates: ['N', 'S'] },
    ],
  },
  {
    night: 5,
    title: 'War Chief at the Gates',
    gates: ['N', 'E', 'S', 'W'],
    clearBonus: 72,
    groups: [
      { enemyId: 'goblin_moss', count: 11, spacing: 0.85, delay: 0.2, hpScale: 1.72, gates: ['N', 'E', 'S', 'W'] },
      { enemyId: 'goblin_ember', count: 7, spacing: 0.95, delay: 3.0, hpScale: 1.55, gates: ['E', 'S', 'W'] },
      { enemyId: 'boss_warchief', count: 1, spacing: 2.0, delay: 6.5, hpScale: 1.7, gates: ['W'] },
    ],
  },
  {
    night: 6,
    title: 'Slime Parade',
    gates: ['N', 'E', 'S', 'W'],
    clearBonus: 78,
    groups: [
      { enemyId: 'goblin_ash', count: 10, spacing: 0.85, delay: 0.2, hpScale: 1.58, gates: ['N', 'E', 'S', 'W'] },
      { enemyId: 'slime_green', count: 9, spacing: 0.9, delay: 2.5, hpScale: 1.7, gates: ['E', 'W', 'S'] },
      { enemyId: 'goblin_ember', count: 7, spacing: 0.95, delay: 5.0, hpScale: 1.65, gates: ['N', 'S', 'E'] },
    ],
  },
  {
    night: 7,
    title: 'Four-Way Ruckus',
    gates: ['N', 'E', 'S', 'W'],
    clearBonus: 88,
    groups: [
      { enemyId: 'goblin_moss', count: 14, spacing: 0.72, delay: 0.2, hpScale: 2.15, gates: ['N', 'E', 'S', 'W'] },
      { enemyId: 'goblin_ash', count: 11, spacing: 0.8, delay: 2.0, hpScale: 1.9, gates: ['W', 'E', 'N', 'S'] },
      { enemyId: 'goblin_ember', count: 9, spacing: 0.85, delay: 4.5, hpScale: 1.9, gates: ['N', 'S', 'E', 'W'] },
    ],
  },
  {
    night: 8,
    title: 'Ember & Iron',
    gates: ['N', 'E', 'S', 'W'],
    clearBonus: 100,
    groups: [
      { enemyId: 'slime_green', count: 13, spacing: 0.72, delay: 0.2, hpScale: 2.35, gates: ['N', 'E', 'S', 'W'] },
      { enemyId: 'goblin_ash', count: 12, spacing: 0.75, delay: 2.2, hpScale: 2.1, gates: ['E', 'W', 'N', 'S'] },
      { enemyId: 'goblin_ember', count: 10, spacing: 0.78, delay: 4.2, hpScale: 2.1, gates: ['S', 'N', 'W', 'E'] },
    ],
  },
  {
    night: 9,
    title: 'Court of King Slime',
    gates: ['N', 'E', 'S', 'W'],
    clearBonus: 130,
    groups: [
      { enemyId: 'goblin_ash', count: 13, spacing: 0.72, delay: 0.2, hpScale: 2.5, gates: ['N', 'E', 'S', 'W'] },
      { enemyId: 'goblin_ember', count: 11, spacing: 0.75, delay: 2.4, hpScale: 2.4, gates: ['E', 'S', 'W', 'N'] },
      { enemyId: 'boss_kingslime', count: 1, spacing: 2.0, delay: 5.5, hpScale: 2.75, gates: ['E'] },
      { enemyId: 'slime_green', count: 11, spacing: 0.75, delay: 6.5, hpScale: 2.35, gates: ['N', 'S', 'W'] },
    ],
  },
]

export const CURVE_REFERENCE = {
  startGold: 240, // 3 starter heroes (~180g) + 1 summon from 110g starting gold
  towerCost: PORTAL_CONFIG.roll1Gold,
  towerDps: 28,
  killZone: 360, // mean approach distance across N/S (256px) and E/W (461px)
  efficiency: 0.6,
}

export function getChapter(chapterId) {
  return CHAPTERS.find((c) => c.id === chapterId) || CHAPTERS[0]
}

export function generateWaveSpec(night, chapterId = 1, townStage = MAX_TOWN_STAGE) {
  const safeNight = Math.max(1, Math.floor(Number(night) || 1))
  const chapter = getChapter(chapterId)
  const hpMult = chapter.hpMult
  const goldMult = chapter.goldMult
  const unlocked = getUnlockedGates(townStage)
  const unlockedSet = new Set(unlocked)
  // Only unlocked gates are attacked. Groups aimed at locked gates remap to
  // unlocked ones (counts preserved, so a 1-gate night stays a real fight).
  const filterGates = (gates) => {
    const kept = gates.filter((g) => unlockedSet.has(g))
    return kept.length > 0 ? kept : [...unlocked]
  }
  const applyStage = (spec) => ({
    ...spec,
    gates: filterGates(spec.gates),
    groups: spec.groups.map((g) => ({ ...g, gates: filterGates(g.gates) })),
  })

  if (safeNight <= WAVE_DEFS.length) {
    const base = WAVE_DEFS[safeNight - 1]
    return applyStage({
      night: safeNight,
      chapterId: chapter.id,
      title: base.title,
      gates: [...base.gates],
      clearBonus: Math.round(base.clearBonus * goldMult),
      hasBoss: base.groups.some((g) => ENEMY_DEFS[g.enemyId]?.isBoss),
      groups: base.groups.map((g) => ({
        ...g,
        gates: [...g.gates],
        hpScale: Number((g.hpScale * hpMult).toFixed(3)),
        bountyMult: goldMult,
      })),
    })
  }

  // Endless scaling (Night 10+)
  const extra = safeNight - WAVE_DEFS.length
  const scale = Number((2.55 * Math.pow(1.18, extra) * hpMult).toFixed(3))
  const gates = ['N', 'E', 'S', 'W']
  const groups = [
    {
      enemyId: 'goblin_ash',
      count: 10 + Math.min(14, extra * 2),
      spacing: Math.max(0.48, 0.72 - extra * 0.02),
      delay: 0.2,
      hpScale: scale,
      gates: ['N', 'E', 'S', 'W'],
      bountyMult: goldMult,
    },
    {
      enemyId: 'goblin_ember',
      count: 9 + Math.min(12, extra),
      spacing: Math.max(0.52, 0.76 - extra * 0.02),
      delay: 2.0,
      hpScale: Number((scale * 0.96).toFixed(3)),
      gates: ['E', 'S', 'W', 'N'],
      bountyMult: goldMult,
    },
    {
      enemyId: 'slime_green',
      count: 10 + Math.min(12, extra),
      spacing: Math.max(0.5, 0.75 - extra * 0.02),
      delay: 4.0,
      hpScale: Number((scale * 0.98).toFixed(3)),
      gates: ['S', 'W', 'N', 'E'],
      bountyMult: goldMult,
    },
  ]

  if (safeNight % 2 === 0) {
    groups.push({
      enemyId: 'boss_warchief',
      count: 1 + (extra >= 6 ? 1 : 0),
      spacing: 3.0,
      delay: 5.5,
      hpScale: Number((scale * 1.05).toFixed(3)),
      gates: ['W', 'N'],
      bountyMult: goldMult,
    })
  } else {
    groups.push({
      enemyId: 'boss_kingslime',
      count: 1 + (extra >= 7 ? 1 : 0),
      spacing: 3.5,
      delay: 5.5,
      hpScale: Number((scale * 1.1).toFixed(3)),
      gates: ['E', 'S'],
      bountyMult: goldMult,
    })
  }

  return applyStage({
    night: safeNight,
    chapterId: chapter.id,
    title: `Endless Horde #${safeNight}`,
    gates,
    clearBonus: Math.round((130 + extra * 22) * goldMult),
    hasBoss: true,
    groups,
  })
}

export const WEATHER_RANGED_THRESHOLD = 100

export const WEATHER_DEFS = {
  clear: {
    id: 'clear',
    label: 'Clear Sky',
    shortLabel: 'Clear',
    icon: 'sun',
    effect: 'Standard visibility and footing',
    moveSpeedMult: 1,
    rangedRangeMult: 1,
    frostDurationMult: 1,
    tint: '#fff7e8',
  },
  rain: {
    id: 'rain',
    label: 'Rain',
    shortLabel: 'Rain',
    icon: 'rain',
    effect: 'All units 15% slower',
    moveSpeedMult: 0.85,
    rangedRangeMult: 1,
    frostDurationMult: 1,
    tint: '#bfe6ff',
  },
  fog: {
    id: 'fog',
    label: 'Fog',
    shortLabel: 'Fog',
    icon: 'fog',
    effect: 'Ranged range -20%, melee unchanged',
    moveSpeedMult: 1,
    rangedRangeMult: 0.8,
    frostDurationMult: 1,
    tint: '#dce6e0',
  },
  ember: {
    id: 'ember',
    label: 'Ember Wind',
    shortLabel: 'Ember',
    icon: 'ember',
    effect: 'Chill & freeze 50% shorter',
    moveSpeedMult: 1,
    rangedRangeMult: 1,
    frostDurationMult: 0.5,
    tint: '#ffcf91',
  },
}

export const WEATHER_ROTATION = ['rain', 'fog', 'ember']

// Deterministic night weather (zero hidden RNG rolls).
// FTUE / pacing rule: never stacks with Nights 1-2, first new-gate unlock (N3),
// or first boss encounters (Ch.1 N5 War Chief & N9 King Slime).
// First weather night is scripted gentle Rain on Ch.1 Night 4.
export function getNightWeather(chapterId = 1, night = 1, waveSpec = null) {
  const ch = Number(chapterId) || 1
  const n = Math.max(1, Math.floor(Number(night) || 1))
  if (n <= 2) return WEATHER_DEFS.clear
  if (ch === 1) {
    if (n === 3 || n === 5 || n === 9) return WEATHER_DEFS.clear
    if (n === 4) return WEATHER_DEFS.rain
    if (n === 6) return WEATHER_DEFS.fog
    if (n === 7) return WEATHER_DEFS.ember
    if (n === 8) return WEATHER_DEFS.rain
    // Endless (N10+): every 3rd night rotates weather so endless waves keep variety
    if (n % 3 === 1) {
      return WEATHER_DEFS[WEATHER_ROTATION[Math.floor((n - 10) / 3) % WEATHER_ROTATION.length]]
    }
    return WEATHER_DEFS.clear
  }
  if (waveSpec?.hasBoss && n <= 9) return WEATHER_DEFS.clear
  return WEATHER_DEFS[WEATHER_ROTATION[(n + ch) % WEATHER_ROTATION.length]]
}

export const TITLE_TAGLINES = [
  'A living town. Four gates. When the horn sounds, heroes rush out!',
  'Assign your guards, grow your town, keep your people happy.',
  'Workers gather by day — raiders test your gates by surprise.',
]

export const DAWN_HEADLINES = [
  'The bakery survived. The mayor awards everyone a warm bun.',
  'Goblins retreated complaining the tea was "too polite."',
  'Four gates standing. Zero soup ladles stolen.',
  'Dawn breaks! Birds chirp, shields clink, slimes mop themselves up.',
  'Another quiet morning in town — ignoring the scorch marks.',
]

export const RALLY_QUIPS = [
  'TOOT! Nobody touch the pie shop!',
  'HORN SOUNDED! Double-time, sleepyheads!',
  'Charge! Extra jam for the MVP!',
  'Loud brass noises! Goblins hate music!',
]

export const DAY_CHATTER = [
  'Militia is sharpening his wooden buckler. Somehow.',
  'Pyromancer promises today’s muffins will only lightly smolder.',
  'Cleric recommends chamomile before every siege.',
  'Woodsman found a suspiciously bouncy green log.',
  'Archer bet three coins she can hit the East Gate bell.',
  'Dragon Tamer swears Barnaby only ate one fence post.',
]

export const SCOUT_TIPS = {
  early: 'Tip: Click or tap a Gate to focus it, then deploy a hero to intercept.',
  mid: 'Tip: Ash Raiders resist physical blows — send mages or Storm Bow!',
  boss: 'Tip: Boss inbound! Save your Rally Horn for when they hit the gate.',
  slime: 'Tip: King Slime splits into two slimes at half HP. Keep splash ready!',
  allGates: 'Tip: All four gates open tonight. Watch the warning banners!',
}

// --- T8: Enemy trait glyphs (shape-coded, T10/T18 grayscale-safe), Dawn Stars & Daily Return Loop ---

export const ENEMY_TRAIT_DEFS = {
  swarm: { id: 'swarm', label: 'Swarm', desc: 'Attacks in groups' },
  ranged: { id: 'ranged', label: 'Ranged', desc: 'Throws splash bombs from afar' },
  armour: { id: 'armour', label: 'Armoured', desc: 'Reduces physical damage' },
  slime: { id: 'slime', label: 'Slime', desc: 'Weak to Pickle-Slayer Pin' },
  boss: { id: 'boss', label: 'Boss', desc: 'Heavy AoE special attack' },
}

export const ENEMY_TRAITS_MAP = {
  goblin_moss: ['swarm'],
  goblin_ember: ['ranged'],
  goblin_ash: ['armour'],
  slime_green: ['slime'],
  boss_warchief: ['boss', 'armour'],
  boss_kingslime: ['boss', 'slime'],
}

export function getEnemyTraits(enemyId) {
  return ENEMY_TRAITS_MAP[enemyId] || ['swarm']
}

// 1–3 Dawn Stars strictly by remaining Keep HP ratio
export const DAWN_STAR_THRESHOLDS = {
  threeStar: 0.8,
  twoStar: 0.4,
}

// Daily return loop: ONE claim point, NO punishment streaks, honest catch-up bonus
export const DAILY_CONFIG = {
  baseGold: 45,
  baseGems: 2,
  catchUpGoldPerMissedDay: 22, // ~+50% per missed day
  maxCatchUpDays: 3, // capped at 3 missed days (+66g max catch-up)
  tasks: [
    {
      id: 'win_night',
      title: 'Hold the Dawn',
      desc: 'Win 1 night',
      target: 1,
      reward: { gold: 40, gems: 3 },
    },
    {
      id: 'deploy_heroes',
      title: 'Full Watch',
      desc: 'Deploy 3 different heroes',
      target: 3,
      reward: { gold: 35, gems: 0 },
    },
    {
      id: 'town_action',
      title: 'Busy Day',
      desc: 'Upgrade a building or summon',
      target: 1,
      reward: { gold: 30, gems: 2 },
    },
  ],
}

export const STAGE_UP_CELEBRATION = {
  confettiCount: 44,
  confettiColors: [0xffd54a, 0x58a82e, 0x4ea3eb, 0xe86b5f, 0xf7e7be, 0x9b6ae8],
  bannerMs: 3600,
}

// --- T8 Difficulty Refinement: Explicit, reversible, judgment-free player choice ---
// Enemy damage, speed, and count NEVER change across difficulties so traits & telegraphs teach identically.
export const DIFFICULTY_ORDER = ['cozy', 'standard', 'brave']

export const DIFFICULTY_DEFS = {
  cozy: {
    id: 'cozy',
    label: 'Cozy night',
    shortLabel: 'Cozy',
    enemyHpMult: 0.8,
    firstClearLootMult: 1.0,
    repeatLootMult: 0.8,
    summary: 'Enemy HP 80% · First clear 100% loot (repeat 80%)',
  },
  standard: {
    id: 'standard',
    label: 'Standard night',
    shortLabel: 'Standard',
    enemyHpMult: 1.0,
    firstClearLootMult: 1.0,
    repeatLootMult: 1.0,
    summary: 'Enemy HP 100% · Loot 100%',
  },
  brave: {
    id: 'brave',
    label: 'Brave night',
    shortLabel: 'Brave',
    enemyHpMult: 1.2,
    firstClearLootMult: 1.25,
    repeatLootMult: 1.25,
    summary: 'Enemy HP 120% · Loot +25%',
  },
}

export const STUCK_RESCUE_DEFEATS = 2

export function getDifficultyDef(diffId) {
  return DIFFICULTY_DEFS[diffId] || DIFFICULTY_DEFS.standard
}

// ─── OVERHAUL 2026-12-28: smooth town life, pre-arranged gate defense,
// random raids, workers/resources, happiness economy ─────────────────────
export const TOWN_LIFE = {
  // Peace phase: raid risk fills over a random window (fair, visible meter).
  raidPeaceMinSec: 75,
  raidPeaceMaxSec: 150,
  setupCountdownSec: 20,
  gatherPhaseSec: 14,
  // Gate guard capacity: start 2 per gate, upgrade per gate to 5.
  gateCapacityStart: 2,
  gateCapacityMax: 5,
  gateCapacityCosts: { 3: { gold: 120, wood: 20 }, 4: { gold: 260, wood: 45, stone: 25 }, 5: { gold: 520, wood: 80, stone: 60 } },
  // Resources (kept to 3 + gold/gems)
  resources: {
    wood: { id: 'wood', label: 'Wood', icon: '🪵', node: 'Forest', color: '#8a5a33' },
    food: { id: 'food', label: 'Food', icon: '🌾', node: 'Fields', color: '#e8b93e' },
    stone: { id: 'stone', label: 'Stone', icon: '🪨', node: 'Quarry', color: '#9aa3ad' },
  },
  startResources: { wood: 40, food: 60, stone: 25 },
  workerCarry: 4, // resource units per trip
  gatherBonusPerWorker: 6, // post-raid surge, per worker sent out
  // Population & happiness
  startPopulation: 24,
  housingBase: 30,
  housingPerLevel: 14,
  incomePerPersonPerMin: 0.55, // gold, scaled by happiness/100
  foodPerPersonPerMin: 0.22,
  happinessStart: 72,
  // Town upgrades (levels in save.townUpgrades)
  townUpgrades: {
    houses: { id: 'houses', label: 'Houses', icon: '🏠', max: 5, desc: '+14 housing each level', costs: [{ gold: 80, wood: 30 }, { gold: 160, wood: 55 }, { gold: 300, wood: 90, stone: 30 }, { gold: 520, wood: 140, stone: 70 }, { gold: 850, wood: 200, stone: 120 }] },
    market: { id: 'market', label: 'Market', icon: '🏪', max: 5, desc: '+25% town income each level', costs: [{ gold: 100, wood: 25 }, { gold: 200, wood: 50, stone: 20 }, { gold: 360, wood: 80, stone: 45 }, { gold: 600, wood: 120, stone: 80 }, { gold: 950, wood: 180, stone: 130 }] },
    park: { id: 'park', label: 'Park & Playground', icon: '🌳', max: 5, desc: '+6 happiness each level', costs: [{ gold: 60, wood: 35 }, { gold: 130, wood: 60 }, { gold: 240, wood: 95, stone: 25 }, { gold: 420, wood: 140, stone: 55 }, { gold: 700, wood: 200, stone: 95 }] },
    walls: { id: 'walls', label: 'Gate Walls', icon: '🧱', max: 5, desc: '+35% gate & keep HP each level', costs: [{ gold: 90, stone: 35 }, { gold: 190, stone: 65 }, { gold: 340, stone: 105, wood: 40 }, { gold: 580, stone: 160, wood: 70 }, { gold: 920, stone: 240, wood: 110 }] },
  },
  festivalCost: { gold: 60, food: 30 },
  festivalHappiness: 18,
  gateHp: 650,
  keepHp: 1400,
  rallyCooldownSec: 25,
  rallyDurationSec: 5,
  rallyDmgMult: 1.35,
  heroHpMult: 1.6, // gate guards fight from prepared positions
  heroDmgMult: 1.7,
  dupShardsPerRank: 2, // duplicate summon = 1 shard; 2 shards = rank up
}
