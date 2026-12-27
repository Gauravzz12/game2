import { useState } from 'react'
import { CHAPTERS } from '../game/config.js'
import {
  canUnlockChapter,
  selectChapter,
  unlockChapter,
} from '../game/meta.js'
import { playSfx } from '../game/audio.js'

export default function ChaptersModal({ save, onSaveChange, onClose }) {
  const [feedback, setFeedback] = useState(null)

  function handleUnlock(chapterId) {
    const res = unlockChapter(save, chapterId)
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.reason })
      playSfx('click', save.settings)
      return
    }
    onSaveChange(res.save)
    playSfx('quest', save.settings)
    setFeedback({ type: 'ok', text: `Unlocked & traveled to ${res.chapter.name}!` })
  }

  function handleTravel(chapterId) {
    const res = selectChapter(save, chapterId)
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.reason })
      return
    }
    onSaveChange(res.save)
    playSfx('click', save.settings)
    setFeedback({ type: 'ok', text: `Now defending ${res.chapter.name}!` })
  }

  return (
    <div className="modal-backdrop" onClick={onClose} onPointerDown={(e) => e.stopPropagation()}>
      <div
        className="modal-frame"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Chapters"
      >
        <div className="modal-parchment">
          <div className="modal-header">
            <h2 className="modal-title">🗺 Chapters</h2>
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
            {feedback && (
              <div className={`modal-toast${feedback.type === 'error' ? ' error' : ''}`}>
                {feedback.text}
              </div>
            )}

            <div className="chapter-list">
              {CHAPTERS.map((ch) => {
                const isCurrent = save.chapter === ch.id
                const isUnlocked = (save.unlockedChapters || [1]).includes(ch.id)
                const unlockCheck = canUnlockChapter(save, ch.id)
                const best = save.bestNightByChapter?.[ch.id] || 0
                const nextNight = isCurrent ? save.night : (save.chapterNights?.[ch.id] || 1)

                return (
                  <div
                    key={ch.id}
                    className={`row-card${isCurrent ? ' highlight' : ''}`}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 200 }}>
                      <div
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 12,
                          border: '2.5px solid var(--oak-border)',
                          background: `linear-gradient(180deg, ${ch.dayPalette.skyTop} 0%, ${ch.dayPalette.skyTop} 48%, ${ch.dayPalette.grass} 49%, ${ch.dayPalette.grassAlt} 100%)`,
                          flexShrink: 0,
                        }}
                        aria-hidden="true"
                      />
                      <div>
                        <strong style={{ fontSize: 15, display: 'block' }}>
                          Ch. {ch.id}: {ch.name}{' '}
                          {isCurrent && <span className="rarity-pill legendary">Active</span>}
                        </strong>
                        <span style={{ fontSize: 12, color: 'var(--ink-muted)', fontWeight: 700, display: 'block' }}>
                          {ch.subtitle}
                        </span>
                        <div className="stat-row" style={{ marginTop: 4 }}>
                          <span className="stat-chip">🪙 ×{ch.goldMult.toFixed(2)} Gold</span>
                          <span className="stat-chip">🌀 +{Math.round(ch.oddsBoost * 100)}% Rare+ Odds</span>
                          <span className="stat-chip">⚔ ×{ch.hpMult.toFixed(2)} Foe HP</span>
                          {isUnlocked && (
                            <span className="stat-chip">Night {nextNight} · Best {best}</span>
                          )}
                        </div>
                        {!isUnlocked && (
                          <span style={{ fontSize: 11, color: '#8a3918', fontWeight: 800, display: 'block', marginTop: 3 }}>
                            Requires Night {ch.requiredNight} & 🪙 {ch.unlockCost}
                            {!unlockCheck.ok && unlockCheck.reason ? ` (${unlockCheck.reason})` : ''}
                          </span>
                        )}
                      </div>
                    </div>

                    <div>
                      {isCurrent ? (
                        <span className="parch-pill pill-chapter">📍 Here</span>
                      ) : isUnlocked ? (
                        <button
                          type="button"
                          className="btn btn-blue"
                          onClick={() => handleTravel(ch.id)}
                        >
                          Travel
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-gold"
                          disabled={!unlockCheck.ok}
                          onClick={() => handleUnlock(ch.id)}
                        >
                          🔓 Unlock (🪙 {ch.unlockCost})
                        </button>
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
