// Rift Spin engine — pure logic, no React. Unit-testable.
import { FIGHTERS, RARITIES } from './config.js'

const TRAITS = ['brawler', 'gunner', 'tank', 'support', 'runner']
const SYMBOLS = [...TRAITS, 'eye', 'wild']

export function rollRarity(rng = Math.random) {
  const total = RARITIES.reduce((s, r) => s + r.weight, 0)
  let roll = rng() * total
  for (const r of RARITIES) {
    roll -= r.weight
    if (roll <= 0) return r
  }
  return RARITIES[0]
}

// Returns a 3x3 grid of symbols
export function spinGrid(rng = Math.random) {
  return Array.from({ length: 9 }, () => SYMBOLS[Math.floor(rng() * SYMBOLS.length)])
}

const PAYLINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], // rows
  [0, 3, 6], [1, 4, 7], [2, 5, 8], // cols
  [0, 4, 8], [2, 4, 6],            // diagonals
]

// Evaluate grid -> summons, contamination gain, jackpot flag
export function evaluateGrid(grid, rng = Math.random) {
  const summons = []
  let contamination = 0
  let jackpot = false

  // Jackpot: all 9 same trait (wild counts as that trait)
  const firstTrait = grid.find((s) => TRAITS.includes(s))
  if (firstTrait && grid.every((s) => s === firstTrait || s === 'wild')) jackpot = true

  for (const line of PAYLINES) {
    const cells = line.map((i) => grid[i])
    contamination += cells.filter((c) => c === 'eye').length * 12

    const trait = cells.find((c) => TRAITS.includes(c))
    if (!trait) continue
    const matchesTrait = cells.every((c) => c === trait || c === 'wild')
    const hasEye = cells.filter((c) => c === 'eye').length === 1
    const sameCount = cells.filter((c) => c === trait || c === 'wild').length

    if (matchesTrait) {
      summons.push({ trait, rarity: jackpot ? RARITIES.at(-1) : rollRarity(rng), riftTouched: false })
    } else if (sameCount === 2 && hasEye) {
      summons.push({ trait, rarity: rollRarity(rng), riftTouched: true })
    }
  }
  return { summons, contamination, jackpot }
}

export function fighterForSummon(summon, rng = Math.random) {
  const pool = FIGHTERS.filter((f) => f.trait === summon.trait)
  const base = pool[Math.floor(rng() * pool.length)] || FIGHTERS[0]
  const mult = summon.rarity.statMult * (summon.riftTouched ? 1.3 : 1)
  return {
    instanceId: `${base.id}-${Date.now()}-${Math.floor(rng() * 1e6)}`,
    fighterId: base.id,
    name: base.name,
    trait: base.trait,
    rarity: summon.rarity.id,
    riftTouched: !!summon.riftTouched,
    level: 1,
    hp: Math.round(base.hp * mult),
    maxHp: Math.round(base.hp * mult),
    atk: Math.round(base.atk * mult),
  }
}

export { TRAITS, SYMBOLS, PAYLINES }
