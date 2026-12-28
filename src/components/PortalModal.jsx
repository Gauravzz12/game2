import { useEffect, useRef, useState } from 'react'
import {
  HERO_DEFS,
  PORTAL_CONFIG,
  RARITIES,
  RARITY_ORDER,
  getHeroJob,
} from '../game/config.js'
import { getPortalFairness, recordDailyProgress, rollPortal } from '../game/meta.js'
import { playSfx } from '../game/audio.js'
import JobIcon from './JobIcon.jsx'
import {
  HERO_FALLBACK_ICON,
  formatOddsPct,
  getBuildingAssetUrl,
  getHeroPortraitUrl,
  getHeroUnitUrl,
  getUiAssetUrl,
} from './portraitUrls.js'

const RARITY_RANK = { common: 0, rare: 1, mythic: 2, legendary: 3 }
const CHARGE_MS = 850

function getPeakRarity(pulled) {
  if (!pulled || pulled.length === 0) return 'common'
  let best = pulled[0].rarity || 'common'
  for (const p of pulled) {
    if ((RARITY_RANK[p.rarity] ?? 0) > (RARITY_RANK[best] ?? 0)) {
      best = p.rarity
    }
  }
  return best
}

// First-person summon screen: Clash chest-opening anticipation + sunburst reveal + honest fairness info.
export default function PortalModal({ save, onSaveChange, onClose }) {
  const [revealed, setRevealed] = useState([])
  const [phase, setPhase] = useState('idle') // idle | charging | revealed
  const [feedback, setFeedback] = useState(null)
  const [rollSeq, setRollSeq] = useState(0)
  const chargeTimerRef = useRef(null)

  const reduceShake = Boolean(save?.settings?.reduceShake)
  const reduceFlash = Boolean(save?.settings?.reduceFlash)

  const fairness = getPortalFairness(save)
  const {
    odds,
    ownedCount,
    totalHeroes,
    unownedCount,
    mythicPity,
    mythicPityMax,
    newHeroPity,
    newHeroPityMax,
    firstNewReady,
    remainingToNew,
    worstCaseGems,
    worstCaseGold,
    maxRankDupGold,
  } = fairness

  const mythicPct = Math.min(100, (mythicPity / Math.max(1, mythicPityMax)) * 100)
  const newPityPct = unownedCount === 0 ? 100 : firstNewReady ? 100 : Math.min(100, (newHeroPity / Math.max(1, newHeroPityMax)) * 100)

  const bannerUrl = getUiAssetUrl('title_banner')
  const portalUrl = getBuildingAssetUrl('bldg_portal')
  const peakRarity = getPeakRarity(revealed)
  const hero = revealed.length === 1 ? revealed[0] : null
  const heroDef = hero ? HERO_DEFS[hero.hero.id] : null
  const heroJob = heroDef ? getHeroJob(heroDef.id) : null

  useEffect(() => () => {
    if (chargeTimerRef.current) clearTimeout(chargeTimerRef.current)
  }, [])

  function finishReveal(pulledList) {
    if (chargeTimerRef.current) {
      clearTimeout(chargeTimerRef.current)
      chargeTimerRef.current = null
    }
    setPhase('revealed')
    const gotHigh = pulledList.some((p) => p.rarity === 'mythic' || p.rarity === 'legendary')
    playSfx(gotHigh ? 'summon_rare' : 'summon', save.settings)
  }

  function handleSkip() {
    if (phase !== 'charging') return
    finishReveal(revealed)
  }

  function handleRoll(count, currency) {
    if (phase === 'charging') return
    const res = rollPortal(save, count, Math.random, currency)
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.reason })
      playSfx('click', save.settings)
      return
    }
    onSaveChange(recordDailyProgress(res.save, { townAction: true }))
    setRevealed(res.pulled)
    setRollSeq((n) => n + 1)
    setPhase('charging')
    playSfx('click', save.settings)

    const spent = res.cost.currency === 'gems' ? `💎 ${res.cost.amount}` : `🪙 ${res.cost.amount}`
    const refundTotal = res.pulled.reduce((sum, p) => sum + (p.dupRefundGold || 0), 0)
    setFeedback({
      type: 'ok',
      text: `Summoned ${res.pulled.length} for ${spent}${refundTotal > 0 ? ` · Max-rank dup +🪙${refundTotal}` : ''}`,
    })

    if (chargeTimerRef.current) clearTimeout(chargeTimerRef.current)
    chargeTimerRef.current = setTimeout(() => {
      finishReveal(res.pulled)
    }, reduceFlash ? 420 : CHARGE_MS)
  }

  const portalClasses = [
    'summon-portal',
    phase === 'charging' ? 'charging' : '',
    phase === 'charging' && reduceShake ? 'calm' : '',
    phase !== 'idle' ? `rarity-glow-${peakRarity}` : '',
  ].filter(Boolean).join(' ')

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
        {/* Sunburst rays escalate on reveal (hidden under reduceFlash) */}
        {phase === 'revealed' && !reduceFlash && (
          <div key={`rays-${rollSeq}`} className={`summon-rays rarity-${peakRarity}`} aria-hidden="true" />
        )}
        {phase === 'revealed' && !reduceFlash && (
          <div key={`burst-${rollSeq}`} className={`summon-burst rarity-${peakRarity}`} aria-hidden="true" />
        )}

        <div className={portalClasses}>
          {portalUrl ? (
            <img src={portalUrl} alt="" className="summon-portal-img pixelated" />
          ) : (
            <span className="summon-portal-fallback" aria-hidden="true">🌀</span>
          )}
          <div className="summon-portal-ring" aria-hidden="true" />
          <div className="summon-portal-ring outer" aria-hidden="true" />
        </div>
        <div className="summon-ground" aria-hidden="true" />

        {phase === 'charging' && (
          <div className="summon-charge-overlay">
            <span className={`summon-charge-label rarity-${peakRarity}`}>
              {peakRarity === 'legendary'
                ? '✦ LEGENDARY STIRRING…'
                : peakRarity === 'mythic'
                  ? '✦ MYTHIC ENERGY…'
                  : 'Opening portal…'}
            </span>
            <button type="button" className="btn btn-cream summon-skip-btn" onClick={handleSkip}>
              Skip ▸▸
            </button>
          </div>
        )}

        {phase === 'revealed' && hero && heroDef && (
          <div key={rollSeq} className="summon-hero-wrap">
            <div className="summon-hero-stage-col">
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
              {hero.isNew ? (
                <span className="summon-new-stamp">NEW!</span>
              ) : hero.dupRefundGold > 0 ? (
                <span className="summon-dup-stamp refund">MAX DUP · +🪙{hero.dupRefundGold}</span>
              ) : (
                <span className="summon-dup-stamp">DUPLICATE · Merge in Squad</span>
              )}
            </div>

            <div className={`summon-hero-info rarity-${hero.rarity}`}>
              <div className="summon-info-pills">
                <span className={`rarity-pill ${hero.rarity}`}>
                  {RARITIES[hero.rarity].label}
                </span>
                {heroJob && (
                  <span className="summon-job-pill">
                    <JobIcon icon={heroJob.icon} size={11} />
                    <span>{heroJob.label}</span>
                  </span>
                )}
              </div>
              <strong>{heroDef.name}</strong>
              <span className="summon-hero-stats">
                ⚡{heroDef.supply} · ❤{heroDef.hp} · ⚔{heroDef.dmg}
              </span>
              <span className="summon-hero-ability">{heroDef.abilityDesc}</span>
            </div>
          </div>
        )}

        {phase === 'revealed' && revealed.length > 1 && (
          <div key={rollSeq} className="summon-multi">
            {revealed.map((entry, i) => {
              const def = HERO_DEFS[entry.hero.id]
              const job = getHeroJob(def.id)
              const url = getHeroPortraitUrl(entry.hero.id)
              return (
                <div
                  key={entry.hero.uid}
                  className={`summon-multi-card rarity-${entry.rarity}`}
                  style={{ animationDelay: `${i * 0.09}s` }}
                >
                  {entry.isNew ? (
                    <span className="summon-mini-stamp new">NEW!</span>
                  ) : entry.dupRefundGold > 0 ? (
                    <span className="summon-mini-stamp refund">+🪙{entry.dupRefundGold}</span>
                  ) : (
                    <span className="summon-mini-stamp dup">DUP</span>
                  )}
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
                  </span>
                  <span className="summon-multi-role">
                    <JobIcon icon={job.icon} size={10} />
                    <span>{job.label} · ⚡{def.supply}</span>
                  </span>
                </div>
              )
            })}
          </div>
        )}

        {phase === 'idle' && (
          <p className="summon-hint">
            {firstNewReady
              ? 'First summon guaranteed NEW hero!'
              : 'Step up to the portal — heroes are waiting on the other side!'}
          </p>
        )}
      </div>

      {feedback && phase === 'revealed' && (
        <div className={`summon-toast${feedback.type === 'error' ? ' error' : ''}`}>
          {feedback.text}
        </div>
      )}

      <div className="summon-bottombar">
        <div className="summon-meta">
          <div className="summon-pity-row">
            <div className="summon-pity" title="Resets only when you summon a NEW unowned hero">
              <span>
                {unownedCount === 0
                  ? `Roster ${ownedCount}/${totalHeroes}`
                  : firstNewReady
                    ? 'New hero: 1st GUARANTEED'
                    : `New hero ${newHeroPity}/${newHeroPityMax}`}
              </span>
              <div className="bar-track">
                <div className="bar-fill-gold" style={{ width: `${newPityPct}%` }} />
              </div>
            </div>
            <div className="summon-pity" title="Guaranteed Mythic or Legendary every 10 pulls">
              <span>Mythic+ {mythicPity}/{mythicPityMax}</span>
              <div className="bar-track">
                <div className="bar-fill-plum" style={{ width: `${mythicPct}%` }} />
              </div>
            </div>
          </div>

          <div className="summon-fairness-line">
            {unownedCount === 0
              ? `All ${totalHeroes} heroes owned · dupes merge (max-rank → +${maxRankDupGold}g)`
              : `Worst case: new hero in ${remainingToNew} summon${remainingToNew === 1 ? '' : 's'} = ${worstCaseGems}💎 (${worstCaseGold}g) · max-rank dup +${maxRankDupGold}g`}
          </div>

          <div className="odds-pills" aria-label="Published summon odds">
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
            disabled={phase === 'charging' || save.gold < PORTAL_CONFIG.roll1Gold}
            onClick={() => handleRoll(1, 'gold')}
          >
            🌀 ×1 · 🪙{PORTAL_CONFIG.roll1Gold}
          </button>
          <button
            type="button"
            className="btn btn-blue summon-btn"
            disabled={phase === 'charging' || save.gold < PORTAL_CONFIG.roll5Gold}
            onClick={() => handleRoll(5, 'gold')}
          >
            🌀 ×5 · 🪙{PORTAL_CONFIG.roll5Gold}
          </button>
          <button
            type="button"
            className="btn btn-plum summon-btn"
            disabled={phase === 'charging' || save.gems < PORTAL_CONFIG.roll5Gems}
            onClick={() => handleRoll(5, 'gems')}
          >
            ✨ ×5 · 💎{PORTAL_CONFIG.roll5Gems}
          </button>
        </div>
      </div>
    </div>
  )
}
