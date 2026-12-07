// Save / load — localStorage now, Firebase-ready shape later (same pattern as Idle Slapper)
const KEY = 'game2_save_v1'

export const defaultSave = () => ({
  version: 1,
  gold: 0,
  gems: 0,
  playerLevel: 1,
  xp: 0,
  progress: {}, // filled in once the game design exists
  upgrades: {},
  settings: { music: true, sfx: true, muted: false },
  stats: {},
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
