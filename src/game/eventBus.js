// Four Gates! — Lightweight pure pub/sub event bus bridging simulation, Phaser & React.
// Pure ESM module (React-free, Phaser-free).
//
// Documented events:
//   'hud:update'      -> throttled Night HUD snapshot (HP, gates, supply, rally, wave, counts)
//   'phase:change'    -> { phase: 'day' | 'night' | 'dawn' | 'defeat', ... }
//   'gate:select'     -> { gateKey: 'N' | 'E' | 'S' | 'W' | null }
//   'building:select' -> { buildingId: 'portal' | 'mill' | 'barracks' | 'forge' | 'keep' | null }
//   'combat:events'   -> array of transient combat events (vfx, sfx, hitstop, shake, text, etc.)
//   'cmd:dispatch'    -> { heroUid, gateKey }
//   'cmd:startNight'  -> { chapterId?, night? }
//   'cmd:rallyHorn'   -> {}
//   'cmd:speed'       -> { speed: 1 | 2 }
//   'cmd:pause'       -> { paused: boolean, source?: 'user' | 'orientation' }
//   'cmd:returnDay'   -> {}
//   'cmd:syncSave'    -> { save }
//   'cmd:recenter'    -> {} (camera back to town framing)

export const EVENTS = {
  HUD_UPDATE: 'hud:update',
  PHASE_CHANGE: 'phase:change',
  GATE_SELECT: 'gate:select',
  BUILDING_SELECT: 'building:select',
  COMBAT_EVENTS: 'combat:events',
  CMD_DISPATCH: 'cmd:dispatch',
  CMD_START_NIGHT: 'cmd:startNight',
  CMD_RALLY_HORN: 'cmd:rallyHorn',
  CMD_SPEED: 'cmd:speed',
  CMD_PAUSE: 'cmd:pause',
  CMD_RETURN_DAY: 'cmd:returnDay',
  CMD_SYNC_SAVE: 'cmd:syncSave',
  CMD_RECENTER: 'cmd:recenter',
  CMD_SET_PHASE: 'cmd:setPhase',
  CMD_START_RAID: 'cmd:startRaid',
  CMD_ABILITY: 'cmd:ability',
  CMD_FOCUS: 'cmd:focus',
}

export function createEventBus() {
  const listeners = new Map()

  function on(event, handler) {
    if (typeof handler !== 'function') return () => {}
    let set = listeners.get(event)
    if (!set) {
      set = new Set()
      listeners.set(event, set)
    }
    set.add(handler)
    return () => off(event, handler)
  }

  function off(event, handler) {
    const set = listeners.get(event)
    if (!set) return
    set.delete(handler)
    if (set.size === 0) listeners.delete(event)
  }

  function emit(event, payload) {
    const set = listeners.get(event)
    if (!set || set.size === 0) return 0
    const snapshot = [...set]
    for (const handler of snapshot) {
      handler(payload)
    }
    return snapshot.length
  }

  function clear(event) {
    if (event === undefined) {
      listeners.clear()
    } else {
      listeners.delete(event)
    }
  }

  return { on, off, emit, clear }
}

export const eventBus = createEventBus()
export default eventBus
