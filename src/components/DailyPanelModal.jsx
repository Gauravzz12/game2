import { claimAllDaily, claimDailyGift, claimDailyTask, getDailyStatus } from '../game/meta.js'
import { playSfx } from '../game/audio.js'

export default function DailyPanelModal({ save, onSaveChange, onRewardToast, onClose }) {
  const status = getDailyStatus(save)

  function handleClaimGift() {
    const res = claimDailyGift(save)
    if (!res.ok) return
    onSaveChange(res.save)
    playSfx('quest', save.settings)
    const catchUpNote = res.reward.catchUpGold > 0
      ? ` (incl. +${res.reward.catchUpGold}g catch-up)`
      : ''
    onRewardToast?.(`Daily gift: +🪙${res.reward.gold} · +💎${res.reward.gems}${catchUpNote}`)
  }

  function handleClaimTask(taskId) {
    const res = claimDailyTask(save, taskId)
    if (!res.ok) return
    onSaveChange(res.save)
    playSfx('quest', save.settings)
    const parts = []
    if (res.reward.gold > 0) parts.push(`+🪙${res.reward.gold}`)
    if (res.reward.gems > 0) parts.push(`+💎${res.reward.gems}`)
    onRewardToast?.(`${res.task.title}: ${parts.join(' · ')}`)
  }

  function handleClaimAll() {
    const res = claimAllDaily(save)
    if (!res.ok) return
    onSaveChange(res.save)
    playSfx('quest', save.settings)
    const parts = []
    if (res.reward.gold > 0) parts.push(`+🪙${res.reward.gold}`)
    if (res.reward.gems > 0) parts.push(`+💎${res.reward.gems}`)
    onRewardToast?.(`Claimed all daily rewards: ${parts.join(' · ')}!`)
  }

  return (
    <div className="modal-backdrop" onClick={onClose} onPointerDown={(e) => e.stopPropagation()}>
      <div
        className="modal-frame daily-modal-frame"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Daily Rewards and Tasks"
      >
        <div className="modal-parchment">
          <div className="modal-header">
            <h2 className="modal-title">🎁 Daily Town Board</h2>
            <div className="modal-header-right">
              <span className="parch-pill daily-reset-pill" title="Daily reset time (UTC midnight)">
                ⏱ Resets in {status.resetLabel}
              </span>
              {status.unclaimedCount > 1 && (
                <button type="button" className="btn btn-gold btn-touch-sm" onClick={handleClaimAll}>
                  Claim All ({status.unclaimedCount})
                </button>
              )}
              <button type="button" className="btn btn-red modal-close" onClick={onClose} aria-label="Close">
                ✕
              </button>
            </div>
          </div>

          <div className="modal-body daily-modal-body">
            {/* Single Daily Gift card — honest catch-up math, zero streak punishment */}
            <div className={`daily-gift-row${status.giftClaimed ? ' claimed' : ''}`}>
              <div className="daily-gift-info">
                <strong>
                  {status.giftClaimed
                    ? '✅ Today’s Gift Claimed'
                    : status.missedDays > 0
                      ? `Welcome Back Gift (+${status.missedDays}d catch-up!)`
                      : 'Today’s Town Gift'}
                </strong>
                <span className="daily-gift-sub">
                  {status.missedDays > 0 && !status.giftClaimed
                    ? `${status.baseGold}g base + ${status.catchUpGold}g catch-up (${status.missedDays} missed day${status.missedDays > 1 ? 's' : ''}) = ${status.giftGold}g · No streaks reset!`
                    : `Missing a day never resets progress — return anytime for a catch-up bonus.`}
                </span>
              </div>
              <div className="daily-gift-action">
                <div className="daily-reward-chips">
                  <span className="stat-chip">🪙 {status.giftGold}</span>
                  <span className="stat-chip">💎 {status.giftGems}</span>
                </div>
                {status.giftClaimed ? (
                  <span className="parch-pill">Done</span>
                ) : (
                  <button type="button" className="btn btn-green btn-touch-sm" onClick={handleClaimGift}>
                    Claim Gift
                  </button>
                )}
              </div>
            </div>

            {/* 3 Daily Tasks max — plain progress, visible reward */}
            <div className="daily-tasks-grid">
              {status.tasks.map((t) => {
                const pct = Math.round(t.progress * 100)
                return (
                  <div
                    key={t.id}
                    className={`daily-task-card${t.claimable ? ' ready' : t.claimed ? ' claimed' : ''}`}
                  >
                    <div className="daily-task-top">
                      <strong>{t.title}</strong>
                      <span className="daily-task-count">{t.current}/{t.target}</span>
                    </div>
                    <span className="daily-task-desc">{t.desc}</span>
                    <div className="bar-track daily-task-bar">
                      <div
                        className={t.claimable || t.claimed ? 'bar-fill-green' : 'bar-fill-gold'}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="daily-task-foot">
                      <div className="daily-reward-chips">
                        {t.reward.gold > 0 && <span className="stat-chip">🪙 {t.reward.gold}</span>}
                        {t.reward.gems > 0 && <span className="stat-chip">💎 {t.reward.gems}</span>}
                      </div>
                      {t.claimed ? (
                        <span className="daily-done-tag">✅ Done</span>
                      ) : t.claimable ? (
                        <button
                          type="button"
                          className="btn btn-green btn-touch-sm"
                          onClick={() => handleClaimTask(t.id)}
                        >
                          Claim
                        </button>
                      ) : (
                        <span className="daily-pct-tag">{pct}%</span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="daily-footer-row">
              <span className="daily-footer-note">
                Tip: Complete tasks in normal play — claim everything in one spot.
              </span>
              <button type="button" className="btn btn-blue btn-touch-sm" onClick={onClose}>
                Play Now
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
