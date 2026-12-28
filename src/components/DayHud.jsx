import { getChapter, getTownStageDef } from '../game/config.js'
import {
  getClaimableQuestCount,
  getDailyStatus,
  getGateForecast,
  getTownStageInfo,
  hasAvailableMergeOrFusion,
} from '../game/meta.js'
import { GATE_EMOJI, getTownLevel } from './portraitUrls.js'
import WeatherIcon from './WeatherIcon.jsx'

export default function DayHud({
  save,
  highlightAction = null,
  onOpenDaily,
  onOpenPortal,
  onOpenSquad,
  onOpenChapters,
  onOpenQuests,
  onOpenTown,
  onOpenSettings,
  onStartNight,
}) {
  const chapter = getChapter(save.chapter)
  const townLv = getTownLevel(save)
  const claimable = getClaimableQuestCount(save)
  const dailyUnclaimed = getDailyStatus(save).unclaimedCount
  const squadBadge = hasAvailableMergeOrFusion(save)
  const forecast = getGateForecast(save.night, save.chapter, save.townStage || 1)
  const stageDef = getTownStageDef(save.townStage || 1)
  const stageInfo = getTownStageInfo(save)

  const gateSummaries = forecast.gates.map((gk) => {
    const entries = forecast.byGate[gk] || []
    const count = entries.reduce((sum, e) => sum + e.count, 0)
    const hasBoss = entries.some((e) => e.isBoss)
    return { key: gk, count, hasBoss }
  })

  const stopHudPointer = (e) => e.stopPropagation()

  return (
    <>
      <div className="day-top-wrap">
        <div className="day-top-row">
          <div className="day-top-left wood-bar hud-interactive" onPointerDown={stopHudPointer}>
            <span className="parch-pill pill-chapter">
              <span>{chapter.name}</span>
              <span>·</span>
              <strong>Night {save.night}</strong>
            </span>
            <span className="parch-pill" title="Gold">
              <span aria-hidden="true">🪙</span>
              <strong>{save.gold}</strong>
            </span>
            <span className="parch-pill" title="Gems">
              <span aria-hidden="true">💎</span>
              <strong>{save.gems}</strong>
            </span>
            <span className="parch-pill pill-lv" title="Town Level (1 + building upgrades)">
              <strong>Lv {townLv}</strong>
            </span>
            <span className="parch-pill pill-stage" title={`Town Stage ${stageDef.stage}: ${stageDef.name} — gates ${stageDef.gates.join('/')}`}>
              <span aria-hidden="true">🏡</span>
              <strong>Stage {stageDef.stage}</strong>
            </span>
            {forecast.weather && forecast.weather.id !== 'clear' && (
              <span
                className={`weather-chip weather-${forecast.weather.id}`}
                title={`${forecast.weather.label}: ${forecast.weather.effect}`}
                aria-label={`Tonight's weather: ${forecast.weather.label}. ${forecast.weather.effect}`}
              >
                <WeatherIcon icon={forecast.weather.icon} size={14} />
                <span>{forecast.weather.shortLabel}</span>
              </span>
            )}
          </div>

          <div className="day-top-right-col">
            <div className="day-top-right hud-interactive" onPointerDown={stopHudPointer}>
              <button
                type="button"
                className="btn btn-gold btn-touch-sm"
                onClick={onOpenDaily}
                aria-label="Open Daily Rewards"
              >
                <span aria-hidden="true">🎁</span>
                <span>Daily</span>
                {dailyUnclaimed > 0 && <span className="notif-badge">{dailyUnclaimed}</span>}
              </button>
              <button
                type="button"
                className="btn btn-cream btn-touch-sm"
                onClick={onOpenQuests}
                aria-label="Open Quests"
              >
                <span aria-hidden="true">📜</span>
                <span>Quests</span>
                {claimable > 0 && <span className="notif-badge">{claimable}</span>}
              </button>
              <button
                type="button"
                className={`btn btn-cream btn-touch-sm${highlightAction?.type === 'building' ? ' hud-suggest-pulse' : ''}`}
                onClick={onOpenTown}
                aria-label="Open Town Upgrades"
              >
                <span aria-hidden="true">🏰</span>
                <span>Town</span>
                {stageInfo.canUpgrade && <span className="notif-dot" aria-label="Town stage upgrade available" />}
              </button>
              <button
                type="button"
                className="btn btn-oak btn-touch-sm icon-btn"
                onClick={onOpenSettings}
                aria-label="Open Settings"
              >
                <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.1 7.1 0 0 0-1.63-.94l-.36-2.54a.5.5 0 0 0-.49-.42h-3.84a.5.5 0 0 0-.49.42l-.36 2.54c-.58.23-1.13.54-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.7 8.84a.5.5 0 0 0 .12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.13.22.39.3.6.22l2.39-.96c.5.4 1.05.71 1.63.94l.36 2.54c.04.24.25.42.49.42h3.84c.24 0 .45-.18.49-.42l.36-2.54c.58-.23 1.13-.54 1.63-.94l2.39.96c.22.08.47 0 .6-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z"
                    fill="#fff4d1"
                    stroke="#361f0e"
                    strokeWidth="1.4"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>

            <div className="day-scout-ribbon hud-interactive" title={forecast.tip} onPointerDown={stopHudPointer}>
              <span>Tonight{forecast.hasBoss ? ' ⚠️' : ''}:</span>
              {gateSummaries.map((g) => (
                <span
                  key={g.key}
                  className={g.hasBoss ? 'scout-gate-chip boss' : 'scout-gate-chip'}
                >
                  <span aria-hidden="true">{GATE_EMOJI[g.key]}</span>
                  <span>{g.key}:{g.count}</span>
                  {g.hasBoss && <span aria-hidden="true">👑</span>}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="day-bottom-dock wood-bar hud-interactive" onPointerDown={stopHudPointer}>
        <button
          type="button"
          className={`btn btn-plum${highlightAction?.type === 'portal' ? ' hud-suggest-pulse' : ''}`}
          onClick={onOpenPortal}
        >
          <span aria-hidden="true">🌀</span>
          <span>Summon</span>
        </button>
        <button type="button" className="btn btn-blue" onClick={onOpenSquad}>
          <span aria-hidden="true">⚔</span>
          <span>Squad</span>
          {squadBadge && <span className="notif-dot" aria-label="Merge or fusion available" />}
        </button>
        <button type="button" className="btn btn-gold" onClick={onOpenChapters}>
          <span aria-hidden="true">🗺</span>
          <span>Chapters</span>
        </button>
        <button
          type="button"
          className="btn btn-green day-cta-btn"
          onClick={onStartNight}
        >
          <span aria-hidden="true">🔔</span>
          <span>START NIGHT {save.night}</span>
        </button>
      </div>
    </>
  )
}
