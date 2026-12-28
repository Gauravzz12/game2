import { useCallback, useEffect, useRef, useState } from 'react'
import { STAGE_UP_CELEBRATION, getActiveGatesForNight } from '../game/config.js'
import {
  dismissCozyRescueOffer,
  getDailyStatus,
  getQuestProgress,
  recordDailyProgress,
  setCozyForThisNight,
  setDifficulty,
  setSkipScout,
  syncDailyClock,
} from '../game/meta.js'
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
import DailyPanelModal from '../components/DailyPanelModal.jsx'
import ScoutModal from '../components/ScoutModal.jsx'

export default function HubScreen({ save, isPortrait = false, onSaveChange, onResetSave }) {
  const hostRef = useRef(null)
  const saveRef = useRef(save)
  const portraitRef = useRef(isPortrait)
  const modalStackRef = useRef([])
  const phaseRef = useRef('day')
  const pausedRef = useRef(false)
  const dailyOpenedRef = useRef(false)
  const prevClaimableRef = useRef(null)
  const toastTimerRef = useRef(null)
  const stageBannerTimerRef = useRef(null)
  const highlightTimerRef = useRef(null)

  const [phase, setPhase] = useState('day') // day | night | dawn | defeat
  const [hudSnapshot, setHudSnapshot] = useState(null)
  const [selectedGate, setSelectedGate] = useState(() => getActiveGatesForNight(save.night, save.townStage || 1)[0] || 'W')
  const [modalStack, setModalStack] = useState([])
  const [resultSummary, setResultSummary] = useState(null)
  const [gatePicked, setGatePicked] = useState(false)
  const [coachDismissed, setCoachDismissed] = useState(false)
  const [metaToast, setMetaToast] = useState(null)
  const [stageBanner, setStageBanner] = useState(null)
  const [flyChips, setFlyChips] = useState([])
  const [highlightAction, setHighlightAction] = useState(null)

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

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    if (stageBannerTimerRef.current) clearTimeout(stageBannerTimerRef.current)
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current)
  }, [])

  const showToast = useCallback((text, tone = 'gold') => {
    setMetaToast({ id: Date.now() + Math.random(), text, tone })
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setMetaToast(null), 3200)
  }, [])

  const spawnFlyReward = useCallback((reward) => {
    if (saveRef.current?.settings?.reduceFlash) return
    const items = []
    if (reward?.gold > 0) items.push({ id: `g_${Date.now()}_${Math.random()}`, icon: '🪙', text: `+${reward.gold}`, kind: 'gold' })
    if (reward?.gems > 0) items.push({ id: `d_${Date.now()}_${Math.random()}`, icon: '💎', text: `+${reward.gems}`, kind: 'gem' })
    if (items.length === 0) return
    setFlyChips((prev) => [...prev, ...items])
    setTimeout(() => {
      const ids = new Set(items.map((x) => x.id))
      setFlyChips((prev) => prev.filter((x) => !ids.has(x.id)))
    }, 950)
  }, [])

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
    const prevSet = prevClaimableRef.current instanceof Set ? prevClaimableRef.current : new Set()
    const nextClaimable = getQuestProgress(nextSave).filter((q) => q.claimable)
    const newlyDone = nextClaimable.find((q) => !prevSet.has(q.id))
    prevClaimableRef.current = new Set(nextClaimable.map((q) => q.id))

    saveRef.current = nextSave
    onSaveChange(nextSave)
    eventBus.emit(EVENTS.CMD_SYNC_SAVE, { save: nextSave })

    if (newlyDone) {
      showToast(`📜 Quest Complete: ${newlyDone.title}! Claim in Quests.`, 'quest')
    }
  }, [onSaveChange, showToast])

  // Sync daily clock once on mount and open ONE Daily Claim panel if unclaimed rewards wait
  useEffect(() => {
    if (dailyOpenedRef.current) return
    dailyOpenedRef.current = true
    prevClaimableRef.current = new Set(getQuestProgress(saveRef.current).filter((q) => q.claimable).map((q) => q.id))
    const synced = syncDailyClock(saveRef.current)
    if (synced.changed) {
      saveRef.current = synced.save
      onSaveChange(synced.save)
      eventBus.emit(EVENTS.CMD_SYNC_SAVE, { save: synced.save })
    }
    const st = getDailyStatus(synced.save)
    if (st.hasUnclaimed) {
      setModalStack((prev) => (prev.length === 0 ? [{ type: 'daily' }] : prev))
    }
  }, [onSaveChange])

  const pushModal = useCallback((entry) => {
    setModalStack((prev) => {
      const filtered = prev.filter((item) => item.type !== entry.type)
      return [...filtered, entry]
    })
  }, [setModalStack])

  const popModal = useCallback(() => {
    setModalStack((prev) => (prev.length > 0 ? prev.slice(0, -1) : prev))
  }, [setModalStack])

  const handleBackToTown = useCallback(() => {
    playSfx('click', saveRef.current.settings)
    setResultSummary(null)
    setModalStack([])
    setPhase('day')
    setHudSnapshot(null)
    eventBus.emit(EVENTS.CMD_RETURN_DAY, {})
  }, [setResultSummary, setModalStack, setPhase, setHudSnapshot])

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
        setHighlightAction(null)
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
          const withDaily = recordDailyProgress(settled.save, {
            winNight: settledSummary?.outcome === 'dawn',
            deployedHeroIds: settledSummary?.deployedHeroIds || [],
          })
          commitSave(withDaily)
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
    setHighlightAction(null)
    pushModal(entry)
  }

  const launchNightNow = () => {
    unlockAudio()
    playSfx('horn', saveRef.current.settings)
    setModalStack([])
    setResultSummary(null)
    setHighlightAction(null)
    eventBus.emit(EVENTS.CMD_START_NIGHT, {
      chapterId: saveRef.current.chapter,
      night: saveRef.current.night,
    })
  }

  const handleRequestStartNight = () => {
    if (saveRef.current.daily?.skipScout) {
      launchNightNow()
      return
    }
    unlockAudio()
    playSfx('click', saveRef.current.settings)
    pushModal({ type: 'scout' })
  }

  const handleRetryNight = () => {
    launchNightNow()
  }

  const handleScoutPrepare = (suggested) => {
    playSfx('click', saveRef.current.settings)
    setModalStack([])
    if (suggested) {
      setHighlightAction(suggested)
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current)
      highlightTimerRef.current = setTimeout(() => setHighlightAction(null), 6000)
    }
  }

  const handleToggleSkipScout = (skip) => {
    commitSave(setSkipScout(saveRef.current, skip))
  }

  const handleSelectDifficulty = (diffId) => {
    if (phaseRef.current === 'night') return
    playSfx('click', saveRef.current.settings)
    commitSave(setDifficulty(saveRef.current, diffId))
  }

  const handleAcceptCozyNight = (summary) => {
    unlockAudio()
    playSfx('horn', saveRef.current.settings)
    const next = setCozyForThisNight(saveRef.current, summary.chapterId, summary.night)
    commitSave(next)
    setModalStack([])
    setResultSummary(null)
    setHighlightAction(null)
    eventBus.emit(EVENTS.CMD_START_NIGHT, {
      chapterId: summary.chapterId,
      night: summary.night,
    })
  }

  const handleDismissCozyOffer = (summary) => {
    playSfx('click', saveRef.current.settings)
    commitSave(dismissCozyRescueOffer(saveRef.current, summary.chapterId, summary.night))
  }

  const handleStageUp = (def) => {
    setModalStack([])
    setStageBanner({
      stage: def.stage,
      name: def.name,
      unlockLabel: def.unlockLabel,
      buildingCap: def.buildingCap,
    })
    if (stageBannerTimerRef.current) clearTimeout(stageBannerTimerRef.current)
    stageBannerTimerRef.current = setTimeout(() => setStageBanner(null), STAGE_UP_CELEBRATION.bannerMs)
  }

  const handleResultHint = (hint) => {
    playSfx('click', saveRef.current.settings)
    setResultSummary(null)
    setPhase('day')
    setHudSnapshot(null)
    eventBus.emit(EVENTS.CMD_RETURN_DAY, {})
    if (hint?.action === 'squad') setModalStack([{ type: 'squad' }])
    else if (hint?.action === 'portal') setModalStack([{ type: 'portal' }])
    else if (hint?.action === 'building') setModalStack([{ type: 'building', buildingId: hint.buildingId || 'keep' }])
    else setModalStack([])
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
    prevClaimableRef.current = new Set()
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
            highlightAction={highlightAction}
            onOpenDaily={() => openModalWithClick({ type: 'daily' })}
            onOpenPortal={() => openModalWithClick({ type: 'portal' })}
            onOpenSquad={() => openModalWithClick({ type: 'squad' })}
            onOpenChapters={() => openModalWithClick({ type: 'chapters' })}
            onOpenQuests={() => openModalWithClick({ type: 'quests' })}
            onOpenTown={() => openModalWithClick({ type: 'building', buildingId: 'keep' })}
            onOpenSettings={() => openModalWithClick({ type: 'settings' })}
            onStartNight={handleRequestStartNight}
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

        {stageBanner && (
          <div
            className={`stage-up-banner${stageBanner.stage === 4 ? ' place-top' : ''}`}
            role="status"
            aria-live="polite"
          >
            <span className="stage-up-crown" aria-hidden="true">🏰</span>
            <div>
              <strong>STAGE {stageBanner.stage} · {stageBanner.name.toUpperCase()}!</strong>
              <span>{stageBanner.unlockLabel} Open · Buildings to Lv {stageBanner.buildingCap}</span>
            </div>
          </div>
        )}

        {metaToast && (
          <div key={metaToast.id} className={`meta-toast-banner tone-${metaToast.tone}`} role="status" aria-live="polite">
            {metaToast.text}
          </div>
        )}

        {flyChips.length > 0 && (
          <div className="hud-fly-layer" aria-hidden="true">
            {flyChips.map((chip, idx) => (
              <span
                key={chip.id}
                className={`hud-fly-chip kind-${chip.kind}`}
                style={{ animationDelay: `${idx * 90}ms` }}
              >
                {chip.icon} {chip.text}
              </span>
            ))}
          </div>
        )}
      </div>

      {topModal?.type === 'daily' && (
        <DailyPanelModal
          save={save}
          onSaveChange={commitSave}
          onRewardToast={(txt) => showToast(txt, 'gold')}
          onClose={popModal}
        />
      )}
      {topModal?.type === 'scout' && (
        <ScoutModal
          save={save}
          onSelectDifficulty={handleSelectDifficulty}
          onStartNight={launchNightNow}
          onPrepare={handleScoutPrepare}
          onToggleSkipScout={handleToggleSkipScout}
          onClose={popModal}
        />
      )}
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
          onStageUp={handleStageUp}
          onClose={popModal}
        />
      )}
      {topModal?.type === 'chapters' && (
        <ChaptersModal save={save} onSaveChange={commitSave} onClose={popModal} />
      )}
      {topModal?.type === 'quests' && (
        <QuestsModal
          save={save}
          onSaveChange={commitSave}
          onRewardFly={spawnFlyReward}
          onClose={popModal}
        />
      )}
      {topModal?.type === 'settings' && (
        <SettingsModal
          save={save}
          inNight={phase === 'night'}
          onSelectDifficulty={handleSelectDifficulty}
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
          onOpenHint={handleResultHint}
          onAcceptCozyNight={handleAcceptCozyNight}
          onDismissCozyOffer={handleDismissCozyOffer}
        />
      )}
    </div>
  )
}
