import { getClaimableQuestCount } from '../game/meta.js'

export default function ResultModal({
  summary,
  save,
  onBackToTown,
  onRetryNight,
}) {
  if (!summary) return null

  const isDawn = summary.outcome === 'dawn'
  const claimable = getClaimableQuestCount(save)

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
          <div className="modal-header" style={{ justifyContent: 'center' }}>
            <h2 className="modal-title" style={{ fontSize: 22 }}>
              {isDawn
                ? `☀️ Dawn! Night ${summary.night} Cleared!`
                : `🌙 Breached on Night ${summary.night}`}
            </h2>
          </div>

          <div className="modal-body">
            <div className="result-banner">
              <p className="result-headline">{summary.headline}</p>
            </div>

            <div className="result-stats-grid">
              <div className="result-stat-tile">
                <div className="result-stat-val">🪙 +{summary.goldEarned}</div>
                <div className="result-stat-lbl">
                  {isDawn ? `Bounty ${summary.bountyGold} + Bonus ${summary.clearBonus}` : 'Loot Kept!'}
                </div>
              </div>
              <div className="result-stat-tile">
                <div className="result-stat-val">💎 +{summary.gemsEarned}</div>
                <div className="result-stat-lbl">Dawn Gems</div>
              </div>
              <div className="result-stat-tile">
                <div className="result-stat-val">⚔ {summary.enemiesKilled}</div>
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

            {!isDawn && (
              <p className="modal-note" style={{ textAlign: 'center' }}>
                Don’t worry — you kept <strong>🪙 {summary.goldEarned}</strong>! Summon or upgrade in town, or retry right away.
              </p>
            )}

            {isDawn && claimable > 0 && (
              <p className="modal-note" style={{ textAlign: 'center', background: '#fff3cc', borderColor: '#b8840d' }}>
                🎁 <strong>{claimable}</strong> quest reward{claimable > 1 ? 's' : ''} ready to claim in Town!
              </p>
            )}

            <div className="result-actions">
              {!isDawn && (
                <button type="button" className="btn btn-gold" onClick={onRetryNight}>
                  ↻ Retry Night {summary.night}
                </button>
              )}
              <button
                type="button"
                className={isDawn ? 'btn btn-green' : 'btn btn-blue'}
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
