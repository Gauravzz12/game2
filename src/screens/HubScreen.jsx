import { useCallback, useEffect, useRef, useState } from 'react'
import { TOWN_LIFE, generateWaveSpec, getTownStageDef, getUnlockedGates } from '../game/config.js'
import {
  getDailyStatus, getDifficultyLootMult, getQuestProgress, isRepeatNight, recordDailyProgress,
  setCozyForThisNight, setDifficulty, syncDailyClock,
} from '../game/meta.js'
import { applyRaidTownEffects, defenseReadiness, gatherSurge, happinessLabel, incomePerMin, tickTown } from '../game/town.js'
import { playSfx, setMusicState, unlockAudio } from '../game/audio.js'
import { EVENTS, eventBus } from '../game/eventBus.js'
import { createFourGatesGame } from '../phaser/createGame.js'
import DefensePanel from '../components/DefensePanel.jsx'
import TownPanel from '../components/TownPanel.jsx'
import PortalModal from '../components/PortalModal.jsx'
import SquadModal from '../components/SquadModal.jsx'
import TownBuildingPopover from '../components/TownBuildingPopover.jsx'
import ChaptersModal from '../components/ChaptersModal.jsx'
import QuestsModal from '../components/QuestsModal.jsx'
import SettingsModal from '../components/SettingsModal.jsx'
import DailyPanelModal from '../components/DailyPanelModal.jsx'

// Overhaul loop: Peace (living town, raid risk rises) -> horn + setup
// countdown (adjust pre-assigned defense) -> auto-battle (heroes rush out)
// -> result -> workers gather -> peace. No on-the-go deployment.
export default function HubScreen({ save, isPortrait = false, onSaveChange, onResetSave }) {
  const hostRef = useRef(null)
  const saveRef = useRef(save)
  const phaseRef = useRef('peace')
  const timerRef = useRef(null)
  const toastTimerRef = useRef(null)
  const dailyOpenedRef = useRef(false)

  const [phase, setPhase] = useState('peace') // peace | setup | battle | result | gather
  const [modal, setModal] = useState(null) // {type, gate?}
  const [risk, setRisk] = useState(0) // 0..1 raid risk meter
  const [countdown, setCountdown] = useState(0)
  const [snapshot, setSnapshot] = useState(null)
  const [result, setResult] = useState(null)
  const [toast, setToast] = useState(null)
  const [gatherInfo, setGatherInfo] = useState(null)

  const riskRef = useRef({ elapsed: 0, total: 90 })
  const countdownRef = useRef(0)

  const showToast = useCallback((text) => {
    setToast({ id: Date.now() + Math.random(), text })
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(null), 3600)
  }, [])

  const commitSave = useCallback((nextSave) => {
    saveRef.current = nextSave
    onSaveChange(nextSave)
    eventBus.emit(EVENTS.CMD_SYNC_SAVE, { save: nextSave })
  }, [onSaveChange])

  const setPhaseBoth = useCallback((next) => {
    phaseRef.current = next
    setPhase(next)
  }, [])

  const startPeace = useCallback((first = false) => {
    const s = saveRef.current
    const fresh = (s.stats?.nightsSurvived || 0) === 0 && s.night === 1
    const total = first && fresh
      ? 50
      : TOWN_LIFE.raidPeaceMinSec + Math.random() * (TOWN_LIFE.raidPeaceMaxSec - TOWN_LIFE.raidPeaceMinSec)
    riskRef.current = { elapsed: 0, total }
    setRisk(0)
    setResult(null)
    setGatherInfo(null)
    setPhaseBoth('peace')
    eventBus.emit(EVENTS.CMD_SET_PHASE, { phase: 'peace' })
  }, [setPhaseBoth])

  const startSetup = useCallback(() => {
    unlockAudio()
    playSfx('horn', saveRef.current.settings)
    countdownRef.current = TOWN_LIFE.setupCountdownSec
    setCountdown(TOWN_LIFE.setupCountdownSec)
    setPhaseBoth('setup')
    eventBus.emit(EVENTS.CMD_SET_PHASE, { phase: 'setup' })
    const spec = generateWaveSpec(saveRef.current.night, saveRef.current.chapter, saveRef.current.townStage)
    const gates = [...new Set(spec.groups.flatMap((g) => g.gates))]
    const total = spec.groups.reduce((sum, g) => sum + g.count, 0)
    showToast(`📯 Raid #${saveRef.current.night}: ${total} enemies from ${gates.join(' + ')} gate${gates.length > 1 ? 's' : ''}${spec.hasBoss ? ' · 👑 BOSS!' : ''}`)
  }, [setPhaseBoth, showToast])

  const startBattle = useCallback(() => {
    setModal(null)
    setPhaseBoth('battle')
    setSnapshot(null)
    eventBus.emit(EVENTS.CMD_START_RAID, { save: saveRef.current })
  }, [setPhaseBoth])

  const settleRaid = useCallback((summary) => {
    const s = saveRef.current
    const victory = summary.outcome === 'victory'
    const repeat = isRepeatNight(s, summary.chapterId, summary.raidNo)
    const lootMult = getDifficultyLootMult(summary.difficulty, repeat)
    const gold = Math.round((summary.bounty + summary.clearBonus) * lootMult)
    const gems = victory && summary.hasBoss ? 3 : 0
    let next = { ...s, gold: s.gold + gold, gems: s.gems + gems }
    next.stats = {
      ...s.stats,
      enemiesDefeated: (s.stats.enemiesDefeated || 0) + summary.kills,
      bossesDefeated: (s.stats.bossesDefeated || 0) + (victory && summary.hasBoss ? 1 : 0),
      totalGoldEarned: (s.stats.totalGoldEarned || 0) + gold,
      nightsSurvived: (s.stats.nightsSurvived || 0) + (victory ? 1 : 0),
      nightsLost: (s.stats.nightsLost || 0) + (victory ? 0 : 1),
      bestNight: Math.max(s.stats.bestNight || 0, victory ? summary.raidNo : 0),
    }
    if (victory) {
      next.night = summary.raidNo + 1
      next.chapterNights = { ...s.chapterNights, [summary.chapterId]: summary.raidNo + 1 }
      next.bestNightByChapter = {
        ...s.bestNightByChapter,
        [summary.chapterId]: Math.max(s.bestNightByChapter?.[summary.chapterId] || 0, summary.raidNo),
      }
      next.nightDefeats = { ...s.nightDefeats }
      delete next.nightDefeats[`${summary.chapterId}:${summary.raidNo}`]
    } else {
      const key = `${summary.chapterId}:${summary.raidNo}`
      next.nightDefeats = { ...s.nightDefeats, [key]: (s.nightDefeats?.[key] || 0) + 1 }
    }
    next = applyRaidTownEffects(next, {
      victory,
      keepDamageFrac: summary.keepMaxHp ? 1 - summary.keepHp / summary.keepMaxHp : 0,
    })
    next = recordDailyProgress(next, { winNight: victory })
    commitSave(next)
    setResult({ ...summary, gold, gems, repeat, defeats: next.nightDefeats[`${summary.chapterId}:${summary.raidNo}`] || 0 })
    setPhaseBoth('result')
    playSfx(victory ? 'victory' : 'defeat', s.settings)
  }, [commitSave, setPhaseBoth])

  const startGather = useCallback(() => {
    const { save: next, gained, workers } = gatherSurge(saveRef.current)
    commitSave(next)
    setGatherInfo({ gained, workers })
    setResult(null)
    setPhaseBoth('gather')
    eventBus.emit(EVENTS.CMD_SET_PHASE, { phase: 'gather' })
    countdownRef.current = TOWN_LIFE.gatherPhaseSec
    setCountdown(TOWN_LIFE.gatherPhaseSec)
  }, [commitSave, setPhaseBoth])

  // Mount Phaser once
  useEffect(() => {
    if (!hostRef.current) return undefined
    const instance = createFourGatesGame({ parent: hostRef.current, initialSave: saveRef.current })
    const t = setTimeout(() => startPeace(true), 60)
    return () => { clearTimeout(t); instance?.destroy?.() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Daily sync (never auto-open on a fresh save — FTUE first)
  useEffect(() => {
    if (dailyOpenedRef.current) return
    dailyOpenedRef.current = true
    const synced = syncDailyClock(saveRef.current)
    if (synced.changed) commitSave(synced.save)
    const played = (synced.save.stats?.nightsSurvived || 0) > 0
    if (played && getDailyStatus(synced.save).hasUnclaimed) setModal({ type: 'daily' })
  }, [commitSave])

  useEffect(() => {
    const offHud = eventBus.on(EVENTS.HUD_UPDATE, (snap) => setSnapshot(snap))
    const offPhase = eventBus.on(EVENTS.PHASE_CHANGE, (payload) => {
      if (payload?.phase === 'raidEnd' && payload.summary) settleRaid(payload.summary)
    })
    const offGate = eventBus.on(EVENTS.GATE_SELECT, ({ gateKey }) => {
      if (phaseRef.current === 'peace' || phaseRef.current === 'setup') {
        playSfx('click', saveRef.current.settings)
        setModal({ type: 'defense', gate: gateKey })
      }
    })
    return () => { offHud(); offPhase(); offGate() }
  }, [settleRaid])

  useEffect(() => {
    setMusicState(isPortrait ? 'off' : phase === 'battle' ? 'night' : 'day', save.settings)
  }, [isPortrait, phase, save.settings])

  // Master 1s ticker: town economy in peace/gather, risk, countdowns.
  useEffect(() => {
    timerRef.current = setInterval(() => {
      if (isPortrait) return
      const currentPhase = phaseRef.current
      if (currentPhase === 'peace' || currentPhase === 'gather') {
        const { save: next, events } = tickTown(saveRef.current, 1)
        commitSave(next)
        for (const ev of events) {
          showToast(ev.type === 'arrive'
            ? `👋 A newcomer moved in! Population ${ev.population}`
            : `😟 A townsfolk left${ev.reason ? ' (overcrowded)' : ' (unhappy)'}. Population ${ev.population}`)
        }
      }
      if (currentPhase === 'peace' && !modal) {
        riskRef.current.elapsed += 1
        const frac = Math.min(1, riskRef.current.elapsed / riskRef.current.total)
        setRisk(frac)
        if (frac >= 1) startSetup()
      }
      if (currentPhase === 'setup' && !modal) {
        countdownRef.current -= 1
        setCountdown(Math.max(0, countdownRef.current))
        if (countdownRef.current <= 0) startBattle()
      }
      if (currentPhase === 'gather') {
        countdownRef.current -= 1
        setCountdown(Math.max(0, countdownRef.current))
        if (countdownRef.current <= 0) startPeace()
      }
    }, 1000)
    return () => clearInterval(timerRef.current)
  }, [isPortrait, modal, commitSave, showToast, startSetup, startBattle, startPeace])

  const openModal = (entry) => {
    unlockAudio()
    playSfx('click', saveRef.current.settings)
    setModal(entry)
  }

  const handleReset = () => {
    const fresh = onResetSave()
    saveRef.current = fresh
    setModal(null)
    commitSave(fresh)
    startPeace(true)
  }

  const stage = getTownStageDef(save.townStage || 1)
  const readiness = defenseReadiness(save)
  const happy = Math.round(save.happiness)
  const claimable = getQuestProgress(save).filter((q) => q.claimable).length
  const dailyUnclaimed = getDailyStatus(save).unclaimedCount
  const spec = generateWaveSpec(save.night, save.chapter, save.townStage)
  const raidGates = [...new Set(spec.groups.flatMap((g) => g.gates))]
  const raidTotal = spec.groups.reduce((sum, g) => sum + g.count, 0)

  return (
    <div className="hub-root">
      <div ref={hostRef} className="hub-canvas-host" />
      <div className="hub-hud-layer">
        {/* Top resource bar */}
        <div className="overhaul-top hud-interactive" onPointerDown={(e) => e.stopPropagation()}>
          <span className="parch-pill pill-chapter"><strong>Raid #{save.night}</strong><span>{stage.name}</span></span>
          <span className="parch-pill" title="Gold">🪙<strong>{save.gold}</strong></span>
          <span className="parch-pill" title="Gems">💎<strong>{save.gems}</strong></span>
          <span className="parch-pill" title="Wood">🪵<strong>{save.resources.wood}</strong></span>
          <span className="parch-pill" title="Food">🌾<strong>{save.resources.food}</strong></span>
          <span className="parch-pill" title="Stone">🪨<strong>{save.resources.stone}</strong></span>
          <span className="parch-pill" title="Population">👥<strong>{save.population}</strong></span>
          <span className="parch-pill" title={`Happiness — ${happinessLabel(happy)}`}>
            {happy >= 65 ? '😊' : happy >= 50 ? '🙂' : happy >= 35 ? '😟' : '😡'}<strong>{happy}%</strong>
          </span>
          <span className="parch-pill" title="Town income">📈<strong>+{incomePerMin(save).toFixed(1)}/min</strong></span>
          <span className="overhaul-top-spacer" />
          <button type="button" className="btn btn-gold btn-sm" onClick={() => openModal({ type: 'daily' })}>
            🎁 Daily{dailyUnclaimed > 0 ? ` (${dailyUnclaimed})` : ''}
          </button>
          <button type="button" className="btn btn-cream btn-sm" onClick={() => openModal({ type: 'quests' })}>
            📜 Quests{claimable > 0 ? ` (${claimable})` : ''}
          </button>
          <button type="button" className="btn btn-cream btn-sm" aria-label="Settings" onClick={() => openModal({ type: 'settings' })}>⚙️</button>
        </div>

        {/* Phase banner */}
        {phase === 'peace' && (
          <div className="phase-banner hud-interactive">
            <div className="phase-banner-text">
              <strong>☀️ Peaceful town</strong>
              <span>
                Raid #{save.night}: {raidTotal} foes from {raidGates.join('+')}{spec.hasBoss ? ' · 👑 boss' : ''}
                {readiness.empty.length > 0 ? ` · ⚠️ ${readiness.empty.join(', ')} gate unguarded!` : ' · ✅ defense ready'}
              </span>
            </div>
            <div className="risk-meter" title="Raid risk — the horn sounds when full">
              <span>📯 Raid risk</span>
              <div className="meter risk"><div className="meter-fill risk-fill" style={{ width: `${Math.round(risk * 100)}%` }} /></div>
              <strong>{Math.round(risk * 100)}%</strong>
            </div>
          </div>
        )}
        {phase === 'setup' && (
          <div className="phase-banner setup hud-interactive">
            <div className="phase-banner-text">
              <strong>📯 RAID INCOMING — {countdown}s</strong>
              <span>Civilians indoors! Adjust gate guards, then heroes rush out.</span>
            </div>
            <button type="button" className="btn btn-blue btn-sm" onClick={() => openModal({ type: 'defense', gate: raidGates[0] })}>🛡️ Adjust defense</button>
            <button type="button" className="btn btn-red btn-sm" onClick={startBattle}>⚔️ Fight now</button>
          </div>
        )}
        {phase === 'battle' && snapshot && (
          <div className="phase-banner battle hud-interactive">
            <div className="phase-banner-text">
              <strong>⚔️ Raid #{snapshot.raidNo}</strong>
              <span>Foes {snapshot.enemiesLeft}/{snapshot.totalEnemies} · Heroes {snapshot.heroesAlive}/{snapshot.heroesTotal} · 🪙{snapshot.bounty}</span>
            </div>
            <div className="keep-meter">
              <span>🏰 Keep</span>
              <div className="meter"><div className="meter-fill keep-fill" style={{ width: `${Math.max(0, (snapshot.keepHp / snapshot.keepMaxHp) * 100)}%` }} /></div>
              <strong>{snapshot.keepHp}</strong>
            </div>
            <button
              type="button" className="btn btn-gold btn-sm" disabled={snapshot.rallyCd > 0}
              onClick={() => { unlockAudio(); eventBus.emit(EVENTS.CMD_RALLY_HORN, {}) }}
            >
              📯 Rally{snapshot.rallyLeft > 0 ? '!' : snapshot.rallyCd > 0 ? ` ${Math.ceil(snapshot.rallyCd)}s` : ' (+35% dmg)'}
            </button>
          </div>
        )}
        {phase === 'gather' && gatherInfo && (
          <div className="phase-banner gather hud-interactive">
            <div className="phase-banner-text">
              <strong>🧺 {gatherInfo.workers} workers gathering supplies</strong>
              <span>Brought back 🪵{gatherInfo.gained.wood} 🌾{gatherInfo.gained.food} 🪨{gatherInfo.gained.stone} · peace resumes in {countdown}s</span>
            </div>
          </div>
        )}

        <button
          type="button" className="btn btn-cream recenter-btn hud-interactive" aria-label="Recenter camera"
          onClick={() => eventBus.emit(EVENTS.CMD_RECENTER, {})}
        >⌂</button>

        {/* Bottom actions */}
        {(phase === 'peace' || phase === 'gather') && (
          <div className="overhaul-bottom hud-interactive" onPointerDown={(e) => e.stopPropagation()}>
            <button type="button" className="btn btn-red overhaul-main-btn" onClick={() => openModal({ type: 'defense', gate: getUnlockedGates(save.townStage)[0] })}>
              🛡️ Defense{readiness.empty.length > 0 ? ' ⚠️' : ''}
            </button>
            <button type="button" className="btn btn-purple overhaul-main-btn" onClick={() => openModal({ type: 'portal' })}>🌀 Summon</button>
            <button type="button" className="btn btn-blue overhaul-main-btn" onClick={() => openModal({ type: 'squad' })}>⚔️ Heroes</button>
            <button type="button" className="btn btn-gold overhaul-main-btn" onClick={() => openModal({ type: 'town' })}>🏡 Town</button>
            <button type="button" className="btn btn-cream overhaul-main-btn" onClick={() => openModal({ type: 'chapters' })}>🗺️ Chapters</button>
          </div>
        )}

        {toast && <div key={toast.id} className="meta-toast-banner" role="status">{toast.text}</div>}
      </div>

      {/* Result */}
      {phase === 'result' && result && (
        <div className="modal-backdrop">
          <div className="modal-card result-card">
            <h2>{result.outcome === 'victory' ? '🏆 Raid repelled!' : '💥 The town was raided…'}</h2>
            <p className="panel-sub">
              {result.outcome === 'victory'
                ? `Heroes held the gates. Townsfolk cheer (+happiness). Next: Raid #${save.night}.`
                : 'Raiders looted food & wood, some townsfolk fled. Strengthen gate guards and try again.'}
            </p>
            <div className="result-stats">
              <span>⚔️ Defeated <strong>{result.kills}/{result.totalEnemies}</strong></span>
              <span>🦸 Heroes standing <strong>{result.heroesAlive}/{result.heroesTotal}</strong></span>
              <span>🏰 Keep HP <strong>{result.keepHp}/{result.keepMaxHp}</strong></span>
              <span>🪙 Loot <strong>+{result.gold} gold</strong>{result.gems ? ` · +${result.gems} 💎` : ''}</span>
              <span>👥 Population <strong>{save.population}</strong> · 😊 {Math.round(save.happiness)}%</span>
            </div>
            {result.outcome === 'defeat' && result.defeats >= 2 && save.difficulty !== 'cozy' && (
              <button
                type="button" className="btn btn-blue"
                onClick={() => {
                  commitSave(setCozyForThisNight(saveRef.current, result.chapterId, result.raidNo))
                  setResult(null)
                  startSetup()
                }}
              >
                🌿 Retry this raid Cozy (enemy HP 80%, same unlocks)
              </button>
            )}
            <div className="modal-foot">
              {result.outcome === 'defeat' && (
                <button type="button" className="btn btn-red" onClick={() => { setResult(null); openModal({ type: 'defense', gate: raidGates[0] }); startPeace() }}>
                  🛡️ Fix defense
                </button>
              )}
              <button type="button" className="btn btn-green overhaul-main-btn" onClick={startGather}>
                🧺 Send workers to gather
              </button>
            </div>
          </div>
        </div>
      )}

      {modal?.type === 'defense' && (
        <DefensePanel
          save={save} initialGate={modal.gate} setup={phase === 'setup'}
          onSaveChange={commitSave} onClose={() => setModal(null)}
          onRaidNow={phase === 'peace' ? () => { setModal(null); startSetup() } : null}
        />
      )}
      {modal?.type === 'town' && (
        <TownPanel
          save={save} onSaveChange={commitSave} onClose={() => setModal(null)}
          onOpenBuildings={() => setModal({ type: 'building', buildingId: 'keep' })}
        />
      )}
      {modal?.type === 'portal' && <PortalModal save={save} onSaveChange={commitSave} onClose={() => setModal(null)} />}
      {modal?.type === 'squad' && <SquadModal save={save} onSaveChange={commitSave} onClose={() => setModal(null)} />}
      {modal?.type === 'building' && (
        <TownBuildingPopover save={save} initialBuildingId={modal.buildingId} onSaveChange={commitSave} onStageUp={() => {}} onClose={() => setModal(null)} />
      )}
      {modal?.type === 'chapters' && <ChaptersModal save={save} onSaveChange={commitSave} onClose={() => setModal(null)} />}
      {modal?.type === 'quests' && <QuestsModal save={save} onSaveChange={commitSave} onRewardFly={() => {}} onClose={() => setModal(null)} />}
      {modal?.type === 'daily' && (
        <DailyPanelModal save={save} onSaveChange={commitSave} onRewardToast={showToast} onClose={() => setModal(null)} />
      )}
      {modal?.type === 'settings' && (
        <SettingsModal
          save={save} inNight={phase === 'battle'}
          onSelectDifficulty={(diffId) => { if (phase !== 'battle') commitSave(setDifficulty(saveRef.current, diffId)) }}
          onUpdateSettings={(settings) => commitSave({ ...saveRef.current, settings })}
          onResetSave={handleReset}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  )
}
