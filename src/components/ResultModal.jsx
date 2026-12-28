import { useEffect, useState } from 'react'
import {
  getClaimableQuestCount,
  getDawnStars,
  getDefeatUpgradeHint,
  getGateForecast,
  getNearestUnlockProgress,
  shouldOfferCozyRescue,
} from '../game/meta.js'
import WeatherIcon from './WeatherIcon.jsx'

export default function ResultModal({
  summary,
  save,
  onBackToTown,
  onRetryNight,
  onOpenHint,
  onAcceptCozyNight,
  onDismissCozyOffer,
}) {
  const isDawn = summary?.outcome === 'dawn'
  const reduceFlash = Boolean(save?.settings?.reduceFlash)
  const targetGold = summary?.goldEarned || 0
  const targetGems = summary?.gemsEarned || 0
  const targetKills = summary?.enemiesKilled || 0

  const [tallyPct, setTallyPct] = useState(() => (reduceFlash ? 1 : 0))

  useEffect(() => {
    if (!summary || reduceFlash) return undefined
    const start = performance.now()
    const duration = 620
    let raf = 0
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration)
      const ease = 1 - Math.pow(1 - t, 3)
      setTallyPct(ease)
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [summary, reduceFlash])

  const mult = reduceFlash ? 1 : tallyPct
  const displayGold = Math.round(targetGold * mult)
  const displayGems = Math.round(targetGems * mult)
  const displayKills = Math.round(targetKills * mult)

  if (!summary) return null

  const claimable = getClaimableQuestCount(save)
  const stars = isDawn ? getDawnStars(summary.keepHpLeft, summary.maxKeepHp) : 0
  const nextForecast = isDawn
    ? getGateForecast(save.night, save.chapter, save.townStage || 1)
    : null
  const unlockHook = isDawn ? getNearestUnlockProgress(save) : null
  const defeatHint = !isDawn ? getDefeatUpgradeHint(save) : null
  const showCozyRescue = !isDawn && shouldOfferCozyRescue(save, summary)

  return (
    <div className="modal-backdrop" onPointerDown={(e) => e.stopPropagation()}>
      <div
        className={`modal-frame modal-narrow result-card ${isDawn ? 'dawn' : 'defeat'}`}
        onPointerDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={isDawn ? 'Dawn Victory' : 'Defeat'}
      >
        <div className="modal-parchment">
          <div className="modal-header result-header">
            <h2 className="modal-title" style={{ fontSize: 20 }}>
              {isDawn
                ? `☀️ Dawn! Night ${summary.night} Cleared!`
                : `🌙 Breached on Night ${summary.night}`}
            </h2>
          </div>

          <div className="modal-body result-body">
            {isDawn && (
              <div className="result-stars-row" aria-label={`${stars} out of 3 stars by Keep HP`}>
                {[1, 2, 3].map((i) => (
                  <span
                    key={i}
                    className={`result-star${i <= stars ? ' earned' : ' empty'}${reduceFlash ? ' static' : ''}`}
                    style={!reduceFlash && i <= stars ? { animationDelay: `${(i - 1) * 110}ms` } : undefined}
                    aria-hidden="true"
                  >
                    ★
                  </span>
                ))}
                <span className="result-stars-lbl">
                  {Math.round((summary.keepHpLeft / Math.max(1, summary.maxKeepHp)) * 100)}% Keep HP
                </span>
              </div>
            )}

            <div className="result-banner">
              <p className="result-headline">{summary.headline}</p>
            </div>

            <div className="result-stats-grid">
              <div className="result-stat-tile">
                <div className="result-stat-val">🪙 +{displayGold}</div>
                <div className="result-stat-lbl">
                  {isDawn ? `Bounty ${summary.bountyGold} + Bonus ${summary.clearBonus}` : 'Loot Kept!'}
                </div>
              </div>
              <div className="result-stat-tile">
                <div className="result-stat-val">💎 +{displayGems}</div>
                <div className="result-stat-lbl">Dawn Gems</div>
              </div>
              <div className="result-stat-tile">
                <div className="result-stat-val">⚔ {displayKills}</div>
                <div className="result-stat-lbl">
                  {summary.bossesKilled > 0 ? `Incl. ${summary.bossesKilled} Boss!` : 'Foes Bonked'}
                </div>
              </div>
              <div className="result-stat-tile">
                <div className="result-stat-val">
                  ❤️ {summary.keepHpLeft}/{summary.maxKeepHp}
                </div>
                <div className="result-stat-lbl">Keep HP</div>
              </div>
            </div>

            {isDawn && nextForecast && unlockHook && (
              <div className="result-hook-box">
                <div className="result-next-row">
                  <span className="result-next-label">
                    <strong>Next: Night {nextForecast.night}</strong> · {nextForecast.gates.join('/')} Gate{nextForecast.gates.length > 1 ? 's' : ''}
                    {nextForecast.hasBoss ? ' · 👑 Boss!' : ''}
                  </span>
                  <span className={`weather-chip weather-${nextForecast.weather.id}`}>
                    <WeatherIcon icon={nextForecast.weather.icon} size={12} />
                    <span>{nextForecast.weather.shortLabel}</span>
                  </span>
                </div>
                <div className="result-unlock-row">
                  <span className="result-unlock-lbl">{unlockHook.label}</span>
                  <div className="bar-track result-unlock-bar">
                    <div
                      className={unlockHook.ready ? 'bar-fill-green' : 'bar-fill-gold'}
                      style={{ width: `${Math.min(100, Math.max(4, unlockHook.pct))}%` }}
                    />
                  </div>
                </div>
              </div>
            )}

            {!isDawn && defeatHint && (
              <div className="result-hint-box">
                <strong>💡 Next Upgrade:</strong> {defeatHint.text}
              </div>
            )}

            {showCozyRescue && (
              <div className="result-rescue-box" role="region" aria-label="Difficulty choice">
                <span>Try this night Cozy? Enemies 20% less HP, same unlocks.</span>
                <div className="result-rescue-btns">
                  <button
                    type="button"
                    className="btn btn-green btn-sm"
                    onClick={() => onAcceptCozyNight?.(summary)}
                  >
                    Cozy this night
                  </button>
                  <button
                    type="button"
                    className="btn btn-cream btn-sm"
                    onClick={() => onDismissCozyOffer?.(summary)}
                  >
                    Keep Standard
                  </button>
                </div>
              </div>
            )}

            {isDawn && claimable > 0 && (
              <p className="modal-note result-quest-note">
                🎁 <strong>{claimable}</strong> quest reward{claimable > 1 ? 's' : ''} ready to claim in Town!
              </p>
            )}

            <div className="result-actions">
              {!isDawn && (
                <button type="button" className="btn btn-gold" onClick={onRetryNight}>
                  ↻ Retry Night {summary.night}
                </button>
              )}
              {!isDawn && defeatHint && defeatHint.action !== 'retry' && onOpenHint && (
                <button
                  type="button"
                  className="btn btn-blue"
                  onClick={() => onOpenHint(defeatHint)}
                >
                  {defeatHint.action === 'squad'
                    ? '⚔ Open Squad'
                    : defeatHint.action === 'portal'
                      ? '🌀 Summon'
                      : '🏰 Upgrade Town'}
                </button>
              )}
              <button
                type="button"
                className={isDawn ? 'btn btn-green' : 'btn btn-cream'}
                onClick={onBackToTown}
              >
                🏰 Back to Town
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
