import { useState } from 'react'
import { ARTIFACT_DEFS } from '../game/config.js'
import { claimQuest, getQuestProgress } from '../game/meta.js'
import { playSfx } from '../game/audio.js'
import { ARTIFACT_FALLBACK_ICON } from './portraitUrls.js'

export default function QuestsModal({ save, onSaveChange, onRewardFly, onClose }) {
  const [feedback, setFeedback] = useState(null)

  const quests = getQuestProgress(save)
  const ordered = [...quests].sort((a, b) => {
    if (a.claimable !== b.claimable) return a.claimable ? -1 : 1
    if (a.claimed !== b.claimed) return a.claimed ? 1 : -1
    return 0
  })

  function handleClaim(questId) {
    const res = claimQuest(save, questId)
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.reason })
      return
    }
    onSaveChange(res.save)
    playSfx('quest', save.settings)
    const parts = []
    if (res.reward.gold > 0) parts.push(`🪙 ${res.reward.gold}`)
    if (res.reward.gems > 0) parts.push(`💎 ${res.reward.gems}`)
    if (res.reward.artifactId && ARTIFACT_DEFS[res.reward.artifactId]) {
      parts.push(`${ARTIFACT_FALLBACK_ICON[res.reward.artifactId] || '✨'} ${ARTIFACT_DEFS[res.reward.artifactId].name}`)
    }
    setFeedback({ type: 'ok', text: `Claimed: ${parts.join(' · ')}!` })
    onRewardFly?.(res.reward)
  }

  return (
    <div className="modal-backdrop" onClick={onClose} onPointerDown={(e) => e.stopPropagation()}>
      <div
        className="modal-frame"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Quests"
      >
        <div className="modal-parchment">
          <div className="modal-header">
            <h2 className="modal-title">📜 Town Quests</h2>
            <div className="modal-header-right">
              <span className="parch-pill">🪙 <strong>{save.gold}</strong></span>
              <span className="parch-pill">💎 <strong>{save.gems}</strong></span>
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
            {feedback && (
              <div className={`modal-toast${feedback.type === 'error' ? ' error' : ''}`}>
                {feedback.text}
              </div>
            )}

            <div className="quest-list">
              {ordered.map((q) => {
                const artDef = q.reward.artifactId ? ARTIFACT_DEFS[q.reward.artifactId] : null
                const pct = Math.min(100, Math.round(q.progress * 100))

                return (
                  <div
                    key={q.id}
                    className={`row-card${q.claimable ? ' highlight' : q.claimed ? ' claimed' : ''}`}
                  >
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <strong style={{ fontSize: 14, display: 'block' }}>{q.title}</strong>
                      <span style={{ fontSize: 12, color: 'var(--ink-muted)', fontWeight: 700, display: 'block' }}>
                        {q.desc}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 5 }}>
                        <div className="bar-track" style={{ flex: 1, maxWidth: 180 }}>
                          <div
                            className={q.claimable || q.claimed ? 'bar-fill-green' : 'bar-fill-gold'}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span style={{ fontSize: 11, fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>
                          {Math.min(q.current, q.target)}/{q.target}
                        </span>
                      </div>
                      <div className="stat-row" style={{ marginTop: 5 }}>
                        {q.reward.gold > 0 && <span className="stat-chip">🪙 {q.reward.gold}</span>}
                        {q.reward.gems > 0 && <span className="stat-chip">💎 {q.reward.gems}</span>}
                        {artDef && (
                          <span className="stat-chip">
                            {ARTIFACT_FALLBACK_ICON[artDef.id] || '✨'} {artDef.name}
                          </span>
                        )}
                      </div>
                    </div>

                    <div>
                      {q.claimed ? (
                        <span className="parch-pill">✅ Claimed</span>
                      ) : q.claimable ? (
                        <button
                          type="button"
                          className="btn btn-green"
                          onClick={() => handleClaim(q.id)}
                        >
                          🎁 Claim!
                        </button>
                      ) : (
                        <span className="parch-pill" style={{ opacity: 0.72 }}>{pct}%</span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
