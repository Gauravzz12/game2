import { useState } from 'react'
import { BUILDING_DEFS } from '../game/config.js'
import {
  getBuildingLevelCap,
  getBuildingUpgradeCost,
  getTownCaps,
  getTownStageInfo,
  recordDailyProgress,
  upgradeBuilding,
  upgradeTownStage,
} from '../game/meta.js'
import { playSfx } from '../game/audio.js'
import {
  BUILDING_FALLBACK_ICON,
  BUILDING_ORDER,
  formatBuildingBonus,
  getBuildingAssetUrl,
  getStatSummaryForBuilding,
} from './portraitUrls.js'

const BUILDING_SHORT_LABEL = {
  keep: 'Keep',
  portal: 'Portal',
  mill: 'Mill',
  barracks: 'Barracks',
  forge: 'Forge',
}

export default function TownBuildingPopover({
  save,
  initialBuildingId,
  onSaveChange,
  onStageUp,
  onClose,
}) {
  const [selectedId, setSelectedId] = useState(
    initialBuildingId && BUILDING_DEFS[initialBuildingId] ? initialBuildingId : 'keep',
  )
  const [feedback, setFeedback] = useState(null)

  const def = BUILDING_DEFS[selectedId] || BUILDING_DEFS.keep
  const level = Math.max(1, save.buildings?.[selectedId] || 1)
  const isMax = level >= def.maxLevel
  const stageCap = getBuildingLevelCap(save, selectedId)
  const stageCapped = !isMax && level >= stageCap
  const cost = getBuildingUpgradeCost(save, selectedId)
  const canAfford = cost !== null && save.gold >= cost
  const stageInfo = getTownStageInfo(save)

  const curCaps = getTownCaps(save)
  const nextCaps = isMax
    ? curCaps
    : getTownCaps(getStatSummaryForBuilding(selectedId, save, level + 1))

  const spriteUrl = getBuildingAssetUrl(def.icon)

  function handleStageUpgrade() {
    const res = upgradeTownStage(save)
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.reason })
      playSfx('click', save.settings)
      return
    }
    const nextSave = recordDailyProgress(res.save, { townAction: true })
    onSaveChange(nextSave)
    playSfx('upgrade', save.settings)
    if (onStageUp) {
      onStageUp(res.def)
      return
    }
    setFeedback({
      type: 'ok',
      text: `Town grew into a ${res.def.name}! ${res.def.unlockLabel} is open — defend it tonight!`,
    })
  }

  function handleUpgrade() {
    const res = upgradeBuilding(save, selectedId)
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.reason })
      playSfx('click', save.settings)
      return
    }
    const nextSave = recordDailyProgress(res.save, { townAction: true })
    onSaveChange(nextSave)
    playSfx('upgrade', save.settings)
    setFeedback({
      type: 'ok',
      text: `${def.name} upgraded to Lv ${res.level}!`,
    })
  }

  return (
    <div className="modal-backdrop" onClick={onClose} onPointerDown={(e) => e.stopPropagation()}>
      <div
        className="modal-frame"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Town Upgrades"
      >
        <div className="modal-parchment">
          <div className="modal-header">
            <h2 className="modal-title">🏰 Town Buildings</h2>
            <div className="modal-header-right">
              <span className="parch-pill">🪙 <strong>{save.gold}</strong></span>
              <button
                type="button"
                className="btn btn-red modal-close"
                onClick={onClose}
                aria-label="Close"
              >
                ✕
              </button>
            </div>
          </div>

          <div className="modal-body">
            <div className="town-stage-panel">
              <div className="town-stage-info">
                <strong>
                  🏡 Stage {stageInfo.stage} · {stageInfo.current.name}
                </strong>
                <span>
                  Gates open: {stageInfo.current.gates.join(' · ')} · Buildings to Lv{' '}
                  {stageInfo.current.buildingCap}
                </span>
                {stageInfo.next ? (
                  <span>
                    Next: <strong>{stageInfo.next.name}</strong> — opens the{' '}
                    {stageInfo.next.unlockLabel}, buildings to Lv {stageInfo.next.buildingCap},
                    bigger town.
                    {!stageInfo.milestoneMet &&
                      ` Survive Night ${stageInfo.next.requireBestNight} first (best: Night ${stageInfo.bestNight}).`}
                  </span>
                ) : (
                  <span>All four gates open — the full Four Gates! 🎉</span>
                )}
              </div>
              {stageInfo.next && (
                <button
                  type="button"
                  className="btn btn-gold"
                  disabled={!stageInfo.canUpgrade}
                  onClick={handleStageUpgrade}
                  title={
                    !stageInfo.milestoneMet
                      ? `Survive Night ${stageInfo.next.requireBestNight} first`
                      : !stageInfo.canAfford
                        ? 'Not enough gold'
                        : `Grow town to ${stageInfo.next.name}`
                  }
                >
                  ⬆ Grow Town (🪙 {stageInfo.next.cost})
                </button>
              )}
            </div>

            <div className="bldg-switcher" role="tablist" aria-label="Choose building">
              {BUILDING_ORDER.map((id) => {
                const b = BUILDING_DEFS[id]
                const lv = save.buildings?.[id] || 1
                const bCost = getBuildingUpgradeCost(save, id)
                const ready = bCost !== null && save.gold >= bCost
                const shortName = BUILDING_SHORT_LABEL[id] || b.name.split(' ')[0]
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={selectedId === id}
                    className={`tab-btn${selectedId === id ? ' active' : ''}`}
                    onClick={() => {
                      setSelectedId(id)
                      setFeedback(null)
                    }}
                  >
                    {BUILDING_FALLBACK_ICON[id]} {shortName} Lv{lv}
                    {ready && <span className="notif-dot" />}
                  </button>
                )
              })}
            </div>

            {feedback && (
              <div className={`modal-toast${feedback.type === 'error' ? ' error' : ''}`}>
                {feedback.text}
              </div>
            )}

            <div className="bldg-detail">
              <div className="bldg-sprite">
                {spriteUrl ? (
                  <img src={spriteUrl} alt={def.name} className="pixelated" />
                ) : (
                  <span aria-hidden="true">{BUILDING_FALLBACK_ICON[selectedId] || '🏰'}</span>
                )}
              </div>

              <div className="bldg-info">
                <h3>
                  {def.name}{' '}
                  <span className="rarity-pill rare" style={{ verticalAlign: 'middle' }}>
                    Lv {level}/{def.maxLevel}
                  </span>
                </h3>
                <p>{def.desc}</p>
                <div className="bldg-compare">
                  <span className="stat-chip">
                    Now: {formatBuildingBonus(selectedId, level, curCaps)}
                  </span>
                  {!isMax && (
                    <>
                      <span aria-hidden="true">→</span>
                      <span className="stat-chip" style={{ background: '#dff0d2', border: '1px solid #336e18' }}>
                        Next: {formatBuildingBonus(selectedId, level + 1, nextCaps)}
                      </span>
                    </>
                  )}
                </div>
                <p style={{ marginTop: 6, marginBottom: 0, fontSize: 11 }}>
                  Per upgrade: {def.effectLabel}
                </p>
              </div>

              <div>
                {isMax ? (
                  <span className="parch-pill pill-chapter">✨ Max Level</span>
                ) : stageCapped ? (
                  <span className="parch-pill" title="Grow your town stage to raise the building cap">
                    🔒 Lv {stageCap} cap — grow town
                  </span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-green"
                    disabled={!canAfford}
                    onClick={handleUpgrade}
                  >
                    ⬆ Upgrade (🪙 {cost})
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
