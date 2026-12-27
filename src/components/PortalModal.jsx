import { useState } from 'react'
import { HERO_DEFS, PORTAL_CONFIG, RARITIES, RARITY_ORDER } from '../game/config.js'
import { getPortalOdds, rollPortal } from '../game/meta.js'
import { playSfx } from '../game/audio.js'
import {
  HERO_FALLBACK_ICON,
  formatOddsPct,
  getHeroPortraitUrl,
} from './portraitUrls.js'

export default function PortalModal({ save, onSaveChange, onClose }) {
  const [revealed, setRevealed] = useState([])
  const [feedback, setFeedback] = useState(null)

  const odds = getPortalOdds(save)
  const pityMax = PORTAL_CONFIG.mythicPity
  const pity = save.pity || 0
  const pityPct = Math.min(100, (pity / pityMax) * 100)

  function handleRoll(count, currency) {
    const res = rollPortal(save, count, Math.random, currency)
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.reason })
      playSfx('click', save.settings)
      return
    }
    onSaveChange(res.save)
    setRevealed(res.pulled)
    const gotHigh = res.pulled.some((p) => p.rarity === 'mythic' || p.rarity === 'legendary')
    playSfx(gotHigh ? 'summon_rare' : 'summon', save.settings)
    const spent = res.cost.currency === 'gems' ? `💎 ${res.cost.amount}` : `🪙 ${res.cost.amount}`
    setFeedback({
      type: 'ok',
      text: `Summoned ${res.pulled.length} hero${res.pulled.length > 1 ? 'es' : ''} for ${spent}!`,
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
        aria-label="Summon Portal"
      >
        <div className="modal-parchment">
          <div className="modal-header">
            <h2 className="modal-title">🌀 Summon Portal</h2>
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
            <div className="portal-layout">
              <div className="portal-top-strip">
                <div className="pity-box">
                  <div className="pity-label">
                    <span>Mythic+ Pity</span>
                    <span>{pity}/{pityMax}</span>
                  </div>
                  <div className="bar-track">
                    <div className="bar-fill-plum" style={{ width: `${pityPct}%` }} />
                  </div>
                </div>

                <div className="odds-pills" aria-label="Summon odds">
                  {RARITY_ORDER.map((r) => (
                    <span key={r} className={`rarity-pill ${r}`}>
                      {RARITIES[r].label} {formatOddsPct(odds[r])}
                    </span>
                  ))}
                </div>
              </div>

              <div className="portal-actions">
                <button
                  type="button"
                  className="btn btn-gold"
                  disabled={save.gold < PORTAL_CONFIG.roll1Gold}
                  onClick={() => handleRoll(1, 'gold')}
                >
                  🌀 1× Roll (🪙 {PORTAL_CONFIG.roll1Gold})
                </button>
                <button
                  type="button"
                  className="btn btn-plum"
                  disabled={save.gems < PORTAL_CONFIG.roll5Gems}
                  onClick={() => handleRoll(5, 'gems')}
                >
                  ✨ 5× Roll (💎 {PORTAL_CONFIG.roll5Gems})
                </button>
                <button
                  type="button"
                  className="btn btn-blue"
                  disabled={save.gold < PORTAL_CONFIG.roll5Gold}
                  onClick={() => handleRoll(5, 'gold')}
                >
                  🌀 5× Roll (🪙 {PORTAL_CONFIG.roll5Gold})
                </button>
              </div>

              {feedback && (
                <div className={`modal-toast${feedback.type === 'error' ? ' error' : ''}`}>
                  {feedback.text}
                </div>
              )}

              {revealed.length > 0 ? (
                <div className="portal-reveals">
                  {revealed.map((entry) => {
                    const def = HERO_DEFS[entry.hero.id]
                    const url = getHeroPortraitUrl(entry.hero.id)
                    return (
                      <div key={entry.hero.uid} className={`reveal-card ${entry.rarity}`}>
                        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                          <span className={`rarity-pill ${entry.rarity}`}>
                            {RARITIES[entry.rarity].label}
                          </span>
                          {entry.isNew && <span className="reveal-new">NEW</span>}
                        </div>
                        <div className="reveal-portrait">
                          {url ? (
                            <img src={url} alt={def.name} className="pixelated" />
                          ) : (
                            <span aria-hidden="true">{HERO_FALLBACK_ICON[def.id] || '🛡️'}</span>
                          )}
                        </div>
                        <strong style={{ fontSize: 13 }}>{def.name}</strong>
                        <span style={{ fontSize: 10, color: 'var(--ink-muted)', fontWeight: 800 }}>
                          {def.role} · ⚡{def.supply}
                        </span>
                        <span style={{ fontSize: 10, fontStyle: 'italic', color: 'var(--ink-muted)' }}>
                          “{def.tagline}”
                        </span>
                        <span style={{ fontSize: 10, color: 'var(--ink)', lineHeight: 1.2 }}>
                          {def.abilityDesc}
                        </span>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="modal-note" style={{ textAlign: 'center', margin: 0 }}>
                  Summon goofy villagers, mages, and legendary knights to guard all four gates! Every {pityMax}th pull guarantees Mythic or Legendary.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
