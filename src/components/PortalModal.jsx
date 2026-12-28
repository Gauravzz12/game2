import { useState } from 'react'
import { HERO_DEFS, PORTAL_CONFIG, RARITIES, RARITY_ORDER } from '../game/config.js'
import { getPortalOdds, rollPortal } from '../game/meta.js'
import { playSfx } from '../game/audio.js'
import {
  HERO_FALLBACK_ICON,
  formatOddsPct,
  getBuildingAssetUrl,
  getHeroPortraitUrl,
  getHeroUnitUrl,
  getUiAssetUrl,
} from './portraitUrls.js'

// First-person summon screen: you stand in front of the portal, heroes
// emerge toward the camera. Full-screen scene, not a modal card.
export default function PortalModal({ save, onSaveChange, onClose }) {
  const [revealed, setRevealed] = useState([])
  const [feedback, setFeedback] = useState(null)
  const [rollSeq, setRollSeq] = useState(0)

  const odds = getPortalOdds(save)
  const pityMax = PORTAL_CONFIG.mythicPity
  const pity = save.pity || 0
  const pityPct = Math.min(100, (pity / pityMax) * 100)

  const bannerUrl = getUiAssetUrl('title_banner')
  const portalUrl = getBuildingAssetUrl('bldg_portal')
  const hero = revealed.length === 1 ? revealed[0] : null
  const heroDef = hero ? HERO_DEFS[hero.hero.id] : null

  function handleRoll(count, currency) {
    const res = rollPortal(save, count, Math.random, currency)
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.reason })
      playSfx('click', save.settings)
      return
    }
    onSaveChange(res.save)
    setRevealed(res.pulled)
    setRollSeq((n) => n + 1)
    const gotHigh = res.pulled.some((p) => p.rarity === 'mythic' || p.rarity === 'legendary')
    playSfx(gotHigh ? 'summon_rare' : 'summon', save.settings)
    const spent = res.cost.currency === 'gems' ? `💎 ${res.cost.amount}` : `🪙 ${res.cost.amount}`
    setFeedback({
      type: 'ok',
      text: `Summoned ${res.pulled.length} hero${res.pulled.length > 1 ? 'es' : ''} for ${spent}!`,
    })
  }

  return (
    <div
      className="summon-screen"
      role="dialog"
      aria-modal="true"
      aria-label="Summon Portal"
      style={bannerUrl ? { backgroundImage: `url(${bannerUrl})` } : undefined}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="summon-scrim" />

      <div className="summon-topbar">
        <button type="button" className="btn btn-cream summon-back" onClick={onClose}>
          ← Town
        </button>
        <h2 className="summon-title">🌀 Summon Portal</h2>
        <div className="summon-wallet">
          <span className="parch-pill">🪙 <strong>{save.gold}</strong></span>
          <span className="parch-pill">💎 <strong>{save.gems}</strong></span>
        </div>
      </div>

      <div className="summon-stage">
        <div className={`summon-portal${hero ? ` rarity-glow-${hero.rarity}` : ''}`}>
          {portalUrl ? (
            <img src={portalUrl} alt="" className="summon-portal-img pixelated" />
          ) : (
            <span className="summon-portal-fallback" aria-hidden="true">🌀</span>
          )}
          <div className="summon-portal-ring" aria-hidden="true" />
        </div>
        <div className="summon-ground" aria-hidden="true" />

        {hero && heroDef && (
          <div key={rollSeq} className="summon-hero-wrap">
            <div
              className="summon-hero-sprite pixelated"
              role="img"
              aria-label={heroDef.name}
              style={
                getHeroUnitUrl(heroDef.id)
                  ? { backgroundImage: `url(${getHeroUnitUrl(heroDef.id)})` }
                  : undefined
              }
            >
              {!getHeroUnitUrl(heroDef.id) && (
                <span aria-hidden="true">{HERO_FALLBACK_ICON[heroDef.id] || '🛡️'}</span>
              )}
            </div>
            <div className={`summon-hero-info rarity-${hero.rarity}`}>
              <span className={`rarity-pill ${hero.rarity}`}>
                {RARITIES[hero.rarity].label}
                {hero.isNew ? ' · NEW!' : ''}
              </span>
              <strong>{heroDef.name}</strong>
              <span>
                {heroDef.role} · ⚡{heroDef.supply} · ❤{heroDef.hp} · ⚔{heroDef.dmg}
              </span>
              <span className="summon-hero-ability">{heroDef.abilityDesc}</span>
            </div>
          </div>
        )}

        {revealed.length > 1 && (
          <div key={rollSeq} className="summon-multi">
            {revealed.map((entry, i) => {
              const def = HERO_DEFS[entry.hero.id]
              const url = getHeroPortraitUrl(entry.hero.id)
              return (
                <div
                  key={entry.hero.uid}
                  className={`summon-multi-card rarity-${entry.rarity}`}
                  style={{ animationDelay: `${i * 0.12}s` }}
                >
                  <div className="summon-multi-portrait">
                    {url ? (
                      <img src={url} alt={def.name} className="pixelated" />
                    ) : (
                      <span aria-hidden="true">{HERO_FALLBACK_ICON[def.id] || '🛡️'}</span>
                    )}
                  </div>
                  <strong>{def.name}</strong>
                  <span className={`rarity-pill ${entry.rarity}`}>
                    {RARITIES[entry.rarity].label}
                    {entry.isNew ? ' · NEW' : ''}
                  </span>
                  <span className="summon-multi-role">{def.role} · ⚡{def.supply}</span>
                </div>
              )
            })}
          </div>
        )}

        {revealed.length === 0 && (
          <p className="summon-hint">
            Step up to the portal — heroes are waiting on the other side!
          </p>
        )}
      </div>

      {feedback && (
        <div className={`summon-toast${feedback.type === 'error' ? ' error' : ''}`}>
          {feedback.text}
        </div>
      )}

      <div className="summon-bottombar">
        <div className="summon-meta">
          <div className="summon-pity">
            <span>Mythic+ pity {pity}/{pityMax}</span>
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

        <div className="summon-actions">
          <button
            type="button"
            className="btn btn-gold summon-btn"
            disabled={save.gold < PORTAL_CONFIG.roll1Gold}
            onClick={() => handleRoll(1, 'gold')}
          >
            🌀 Summon ×1 · 🪙 {PORTAL_CONFIG.roll1Gold}
          </button>
          <button
            type="button"
            className="btn btn-blue summon-btn"
            disabled={save.gold < PORTAL_CONFIG.roll5Gold}
            onClick={() => handleRoll(5, 'gold')}
          >
            🌀 Summon ×5 · 🪙 {PORTAL_CONFIG.roll5Gold}
          </button>
          <button
            type="button"
            className="btn btn-plum summon-btn"
            disabled={save.gems < PORTAL_CONFIG.roll5Gems}
            onClick={() => handleRoll(5, 'gems')}
          >
            ✨ Summon ×5 · 💎 {PORTAL_CONFIG.roll5Gems}
          </button>
        </div>
      </div>
    </div>
  )
}
