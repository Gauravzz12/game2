import { useCallback, useEffect, useRef, useState } from 'react'
import { getActiveGatesForNight } from '../game/config.js'
import { applyNightResult } from '../game/simulation.js'
import { playSfx, setMusicState, unlockAudio } from '../game/audio.js'
import { EVENTS, eventBus } from '../game/eventBus.js'
import { createFourGatesGame } from '../phaser/createGame.js'
import DayHud from '../components/DayHud.jsx'
import NightHud from '../components/NightHud.jsx'
import PortalModal from '../components/PortalModal.jsx'
import SquadModal from '../components/SquadModal.jsx'
import TownBuildingPopover from '../components/TownBuildingPopover.jsx'
import ChaptersModal from '../components/ChaptersModal.jsx'
import QuestsModal from '../components/QuestsModal.jsx'
import ResultModal from '../components/ResultModal.jsx'
import SettingsModal from '../components/SettingsModal.jsx'

export default function HubScreen({ save, isPortrait = false, onSaveChange, onResetSave }) {
  const hostRef = useRef(null)
  const saveRef = useRef(save)
  const portraitRef = useRef(isPortrait)
  const modalStackRef = useRef([])
  const phaseRef = useRef('day')
  const pausedRef = useRef(false)
  const [phase, setPhase] = useState('day') // day | night | dawn | defeat
  const [hudSnapshot, setHudSnapshot] = useState(null)
  const [selectedGate, setSelectedGate] = useState(() => getActiveGatesForNight(save.night, save.townStage || 1)[0] || 'W')
  const [modalStack, setModalStack] = useState([])
  const [resultSummary, setResultSummary] = useState(null)
  const [gatePicked, setGatePicked] = useState(false)
  const [coachDismissed, setCoachDismissed] = useState(false)

  useEffect(() => {
    saveRef.current = save
  }, [save])

  useEffect(() => {
    portraitRef.current = isPortrait
  }, [isPortrait])

  useEffect(() => {
    modalStackRef.current = modalStack
  }, [modalStack])

  useEffect(() => {
    phaseRef.current = phase
  }, [phase])

  useEffect(() => {
    pausedRef.current = Boolean(hudSnapshot?.paused)
  }, [hudSnapshot])

  // Sync music cleanly with current phase, orientation overlay, and user audio settings
  useEffect(() => {
    if (isPortrait) {
      setMusicState('off', save.settings)
      return
    }
    const mode = phase === 'night' ? 'night' : 'day'
    setMusicState(mode, save.settings)
  }, [isPortrait, phase, save.settings])

  const commitSave = useCallback((nextSave) => {
    saveRef.current = nextSave
    onSaveChange(nextSave)
    eventBus.emit(EVENTS.CMD_SYNC_SAVE, { save: nextSave })
  }, [onSaveChange])

  const pushModal = useCallback((entry) => {
    setModalStack((prev) => {
      const filtered = prev.filter((item) => item.type !== entry.type)
      return [...filtered, entry]
    })
  }, [])

  const popModal = useCallback(() => {
    setModalStack((prev) => (prev.length > 0 ? prev.slice(0, -1) : prev))
  }, [])

  const handleBackToTown = useCallback(() => {
    playSfx('click', saveRef.current.settings)
    setResultSummary(null)
    setModalStack([])
    setPhase('day')
    setHudSnapshot(null)
    eventBus.emit(EVENTS.CMD_RETURN_DAY, {})
  }, [])

  // Mount Phaser 4 canvas strictly once behind pointer-events: none HUD
  useEffect(() => {
    if (!hostRef.current) return undefined
    const instance = createFourGatesGame({
      parent: hostRef.current,
      initialSave: saveRef.current,
    })
    return () => {
      instance?.destroy?.()
    }
  }, [])

  // Subscribe to pure eventBus updates (zero polling!)
  useEffect(() => {
    const offHud = eventBus.on(EVENTS.HUD_UPDATE, (snap) => {
      setHudSnapshot(snap)
      if (snap && snap.roster?.some((h) => h.state !== 'ready')) {
        setCoachDismissed(true)
      }
    })

    const offPhase = eventBus.on(EVENTS.PHASE_CHANGE, (payload) => {
      const nextPhase = payload?.phase
      if (!nextPhase) return

      if (nextPhase === 'night') {
        const active = getActiveGatesForNight(payload.night ?? saveRef.current.night, saveRef.current.townStage || 1)
        setPhase('night')
        setResultSummary(null)
        setModalStack([])
        setGatePicked(false)
        setCoachDismissed(Boolean(saveRef.current.tutorialSeen))
        if (active.length > 0) setSelectedGate(active[0])
        return
      }

      if (nextPhase === 'day') {
        setPhase('day')
        setHudSnapshot(null)
        setResultSummary(null)
        setModalStack((prev) => prev.filter((m) => m.type !== 'result'))
        return
      }

      if (nextPhase === 'dawn' || nextPhase === 'defeat') {
        let settledSummary = payload.summary || null
        if (payload.run && !payload.run.settled) {
          const settled = applyNightResult(saveRef.current, payload.run)
          settledSummary = settled.summary || settledSummary
          commitSave(settled.save)
        } else if (payload.save) {
          commitSave(payload.save)
        }
        setPhase(nextPhase)
        setResultSummary(settledSummary)
        setModalStack([{ type: 'result' }])
      }
    })

    const offGate = eventBus.on(EVENTS.GATE_SELECT, (payload) => {
      if (payload?.gateKey) {
        setSelectedGate(payload.gateKey)
        setGatePicked(true)
      }
    })

    const offBuilding = eventBus.on(EVENTS.BUILDING_SELECT, (payload) => {
      const buildingId = payload?.buildingId || payload?.id
      if (buildingId) {
        playSfx('click', saveRef.current.settings)
        pushModal({ type: 'building', buildingId })
      }
    })

    return () => {
      offHud()
      offPhase()
      offGate()
      offBuilding()
    }
  }, [commitSave, pushModal])

  // Escape key & Android hardware back button (game2:back) pop modal stack
  useEffect(() => {
    const handleBack = () => {
      if (portraitRef.current) return
      const stack = modalStackRef.current
      if (stack.length === 0) {
        if (phaseRef.current === 'night' && pausedRef.current) {
          eventBus.emit(EVENTS.CMD_PAUSE, { paused: false })
        }
        return
      }
      const top = stack[stack.length - 1]
      if (top.type === 'result') {
        handleBackToTown()
        return
      }
      popModal()
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleBack()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('game2:back', handleBack)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('game2:back', handleBack)
    }
  }, [handleBackToTown, popModal])

  const openModalWithClick = (entry) => {
    unlockAudio()
    playSfx('click', saveRef.current.settings)
    pushModal(entry)
  }

  const handleStartNight = () => {
    unlockAudio()
    playSfx('horn', saveRef.current.settings)
    setModalStack([])
    setResultSummary(null)
    eventBus.emit(EVENTS.CMD_START_NIGHT, {
      chapterId: saveRef.current.chapter,
      night: saveRef.current.night,
    })
  }

  const handleRetryNight = () => {
    unlockAudio()
    playSfx('horn', saveRef.current.settings)
    setModalStack([])
    setResultSummary(null)
    eventBus.emit(EVENTS.CMD_START_NIGHT, {
      chapterId: saveRef.current.chapter,
      night: saveRef.current.night,
    })
  }

  const handleSelectGate = (gateKey) => {
    unlockAudio()
    playSfx('click', saveRef.current.settings)
    setSelectedGate(gateKey)
    setGatePicked(true)
    eventBus.emit(EVENTS.GATE_SELECT, { gateKey })
  }

  const handleDispatch = (heroUid, gateKey) => {
    unlockAudio()
    setCoachDismissed(true)
    eventBus.emit(EVENTS.CMD_DISPATCH, { heroUid, gateKey })
  }

  const handleRally = () => {
    unlockAudio()
    eventBus.emit(EVENTS.CMD_RALLY_HORN, {})
  }

  const handleToggleSpeed = (speed) => {
    playSfx('click', saveRef.current.settings)
    eventBus.emit(EVENTS.CMD_SPEED, { speed })
  }

  const handleTogglePause = (paused) => {
    playSfx('click', saveRef.current.settings)
    eventBus.emit(EVENTS.CMD_PAUSE, { paused })
  }

  const handleRecenter = () => {
    playSfx('click', saveRef.current.settings)
    eventBus.emit(EVENTS.CMD_RECENTER, {})
  }

  const handleDismissCoach = () => {
    setCoachDismissed(true)
    if (!saveRef.current.tutorialSeen) {
      commitSave({ ...saveRef.current, tutorialSeen: true })
    }
  }

  const handleUpdateSettings = (nextSettings) => {
    commitSave({ ...saveRef.current, settings: nextSettings })
  }

  const handleReset = () => {
    const fresh = onResetSave()
    saveRef.current = fresh
    setModalStack([])
    setResultSummary(null)
    setPhase('day')
    setHudSnapshot(null)
    eventBus.emit(EVENTS.CMD_SYNC_SAVE, { save: fresh })
    eventBus.emit(EVENTS.CMD_RETURN_DAY, {})
  }

  const topModal = modalStack.length > 0 ? modalStack[modalStack.length - 1] : null
  const showCoach = phase === 'night' && save.night === 1 && !coachDismissed && !save.tutorialSeen && !hudSnapshot?.paused

  return (
    <div className="hub-root">
      <div ref={hostRef} className="hub-canvas-host" />

      <div className="hub-hud-layer">
        {phase === 'day' && (
          <DayHud
            save={save}
            onOpenPortal={() => openModalWithClick({ type: 'portal' })}
            onOpenSquad={() => openModalWithClick({ type: 'squad' })}
            onOpenChapters={() => openModalWithClick({ type: 'chapters' })}
            onOpenQuests={() => openModalWithClick({ type: 'quests' })}
            onOpenTown={() => openModalWithClick({ type: 'building', buildingId: 'keep' })}
            onOpenSettings={() => openModalWithClick({ type: 'settings' })}
            onStartNight={handleStartNight}
          />
        )}

        {(phase === 'day' || phase === 'night') && (
          <button
            type="button"
            className="btn btn-cream recenter-btn hud-interactive"
            onClick={handleRecenter}
            aria-label="Recenter camera on town"
            title="Recenter camera (drag map to pan, pinch/scroll to zoom)"
          >
            ⌂
          </button>
        )}

        {phase === 'night' && (
          <NightHud
            snapshot={hudSnapshot}
            selectedGate={selectedGate}
            showCoach={showCoach}
            gatePicked={gatePicked}
            onSelectGate={handleSelectGate}
            onDispatch={handleDispatch}
            onRally={handleRally}
            onToggleSpeed={handleToggleSpeed}
            onTogglePause={handleTogglePause}
            onRetreat={handleBackToTown}
            onRestartNight={handleRetryNight}
            onOpenSettings={() => openModalWithClick({ type: 'settings' })}
            onDismissCoach={handleDismissCoach}
          />
        )}
      </div>

      {topModal?.type === 'portal' && (
        <PortalModal save={save} onSaveChange={commitSave} onClose={popModal} />
      )}
      {topModal?.type === 'squad' && (
        <SquadModal save={save} onSaveChange={commitSave} onClose={popModal} />
      )}
      {topModal?.type === 'building' && (
        <TownBuildingPopover
          save={save}
          initialBuildingId={topModal.buildingId}
          onSaveChange={commitSave}
          onClose={popModal}
        />
      )}
      {topModal?.type === 'chapters' && (
        <ChaptersModal save={save} onSaveChange={commitSave} onClose={popModal} />
      )}
      {topModal?.type === 'quests' && (
        <QuestsModal save={save} onSaveChange={commitSave} onClose={popModal} />
      )}
      {topModal?.type === 'settings' && (
        <SettingsModal
          save={save}
          onUpdateSettings={handleUpdateSettings}
          onResetSave={handleReset}
          onClose={popModal}
        />
      )}
      {topModal?.type === 'result' && (
        <ResultModal
          summary={resultSummary}
          save={save}
          onBackToTown={handleBackToTown}
          onRetryNight={handleRetryNight}
        />
      )}
    </div>
  )
}
