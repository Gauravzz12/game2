// Save / load — localStorage now, Firebase-ready shape later (same pattern as Idle Slapper)
const KEY = 'hva_save_v1'

export const defaultSave = () => ({
  version: 1,
  gold: 450,
  gems: 0,
  playerLevel: 1,
  xp: 0,
  unlockedSector: 1,
  clearedWaves: {}, // { "1": 3 } = sector 1 cleared up to wave 3
  roster: [],       // discovered fighter ids
  squad: [],        // deployed instances
  upgrades: {},
  settings: { music: true, sfx: true, muted: false },
  stats: { spins: 0, battlesWon: 0, absorbs: 0, jackpots: 0 },
})

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return defaultSave()
    const parsed = JSON.parse(raw)
    return { ...defaultSave(), ...parsed }
  } catch {
    return defaultSave()
  }
}

export function persistSave(save) {
  try { localStorage.setItem(KEY, JSON.stringify(save)) } catch {}
}

export function resetSave() {
  try { localStorage.removeItem(KEY) } catch {}
  return defaultSave()
}
