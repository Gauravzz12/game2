import { DIFFICULTY_DEFS, DIFFICULTY_ORDER, ENEMY_TRAIT_DEFS, GATE_KEYS } from '../game/config.js'
import { getPreNightScout } from '../game/meta.js'
import { ENEMY_FALLBACK_ICON, getEnemyPortraitUrl } from './portraitUrls.js'
import TraitIcon from './TraitIcon.jsx'
import WeatherIcon from './WeatherIcon.jsx'

export default function ScoutModal({
  save,
  onSelectDifficulty,
  onStartNight,
  onPrepare,
  onToggleSkipScout,
  onClose,
}) {
  const scout = getPreNightScout(save)
  const unlockedSet = new Set(scout.unlockedGates)
  const attackedSet = new Set(scout.attackedGates)

  return (
    <div className="modal-backdrop" onClick={onClose} onPointerDown={(e) => e.stopPropagation()}>
      <div
        className={`modal-frame scout-modal-frame${scout.hasBoss ? ' has-boss' : ''}`}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Night ${scout.night} Scout Report`}
      >
        <div className="modal-parchment">
          <div className="modal-header">
            <div className="scout-title-wrap">
              <h2 className="modal-title">
                {scout.hasBoss ? '👑 ' : '🔭 '}Night {scout.night} · {scout.title}
              </h2>
              <span
                className={`weather-chip weather-${scout.weather.id}`}
                title={`${scout.weather.label}: ${scout.weather.effect}`}
              >
                <WeatherIcon icon={scout.weather.icon} size={13} />
                <span>{scout.weather.label}</span>
              </span>
            </div>
            <div className="modal-header-right">
              <span className="parch-pill scout-reward-pill" title="Clear bonus + estimated enemy bounty (after Mill & difficulty multipliers)">
                Win: 🪙<strong>{scout.rewardTotalGold}</strong> · 💎<strong>{scout.rewardGems}</strong>
              </span>
              <button type="button" className="btn btn-red modal-close" onClick={onClose} aria-label="Close">
                ✕
              </button>
            </div>
          </div>

          <div className="modal-body scout-body">
            {scout.bossEntry && (
              <div className="scout-boss-banner">
                <TraitIcon trait="boss" size={16} />
                <strong>
                  BOSS: {scout.bossEntry.name} arrives at {scout.bossEntry.gates.join('/')} Gate!
                </strong>
              </div>
            )}

            <div className="scout-grid">
              {/* Mini town diagram with exact cardinal gate anchors matching hub */}
              <div className="scout-map-card" aria-label="Attacked gates map">
                <div className="scout-map-title">Gates ({scout.totalEnemies} foes)</div>
                <div className="scout-mini-town">
                  <div className="scout-mini-keep">🏰</div>
                  {GATE_KEYS.map((gk) => {
                    const locked = !unlockedSet.has(gk)
                    const attacked = attackedSet.has(gk)
                    const count = scout.byGateCounts[gk] || 0
                    const hasBossAtGate = Boolean(scout.bossEntry?.gates.includes(gk))
                    return (
                      <div
                        key={gk}
                        className={`scout-gate-node pos-${gk.toLowerCase()}${locked ? ' locked' : attacked ? ' attacked' : ' quiet'}${hasBossAtGate ? ' boss' : ''}`}
                        title={locked ? `${gk} Gate locked` : attacked ? `${gk} Gate: ${count} foes` : `${gk} Gate quiet`}
                      >
                        <span className="sg-key">{gk}</span>
                        <span className="sg-val">
                          {locked ? '🔒' : attacked ? `${hasBossAtGate ? '👑' : '⚔'}${count}` : '✓'}
                        </span>
                      </div>
                    )
                  })}
                </div>
                <div className="scout-weather-rule">
                  <WeatherIcon icon={scout.weather.icon} size={12} />
                  <span>{scout.weather.effect}</span>
                </div>
              </div>

              {/* Right column: enemy types + trait glyphs + exact counts + 2-line readiness */}
              <div className="scout-details">
                <div className="scout-enemies-list">
                  {scout.enemies.map((e) => {
                    const portraitUrl = getEnemyPortraitUrl(e.enemyId)
                    return (
                      <div
                        key={e.enemyId}
                        className={`scout-enemy-row${e.isBoss ? ' boss' : ''}`}
                      >
                        <div className="scout-enemy-art">
                          {portraitUrl ? (
                            <img src={portraitUrl} alt={e.name} className="pixelated" />
                          ) : (
                            <span aria-hidden="true">{ENEMY_FALLBACK_ICON[e.enemyId] || '👺'}</span>
                          )}
                        </div>
                        <div className="scout-enemy-meta">
                          <strong>{e.name}</strong>
                          <div className="scout-traits-row">
                            {e.traits.map((tr) => (
                              <span key={tr} className={`scout-trait-chip trait-${tr}`}>
                                <TraitIcon trait={tr} size={11} />
                                <span>{ENEMY_TRAIT_DEFS[tr]?.label || tr}</span>
                              </span>
                            ))}
                            <span className="scout-gates-tag">{e.gates.join('/')}</span>
                          </div>
                        </div>
                        <div className="scout-enemy-count">×{e.count}</div>
                      </div>
                    )
                  })}
                </div>

                <div className="scout-readiness" aria-label="Readiness check">
                  {scout.readinessLines.map((line, i) => (
                    <p key={i} className="scout-readiness-line">
                      {line}
                    </p>
                  ))}
                </div>
              </div>
            </div>

            {scout.showDifficultyUi && (
              <div className="scout-diff-bar" role="radiogroup" aria-label="Night difficulty">
                <div className="scout-diff-pills">
                  {DIFFICULTY_ORDER.map((id) => {
                    const def = DIFFICULTY_DEFS[id]
                    const active = scout.difficulty === id
                    return (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={`scout-diff-pill diff-${id}${active ? ' active' : ''}`}
                        onClick={() => onSelectDifficulty?.(id)}
                      >
                        {def.label}
                      </button>
                    )
                  })}
                </div>
                <span className="scout-diff-summary">
                  {scout.difficultyDef.summary}
                </span>
              </div>
            )}

            <div className="scout-actions">
              <label className="scout-skip-toggle">
                <input
                  type="checkbox"
                  checked={Boolean(save.daily?.skipScout)}
                  onChange={(e) => onToggleSkipScout(e.target.checked)}
                />
                <span>Skip scout</span>
              </label>

              <div className="scout-btn-group">
                <button
                  type="button"
                  className="btn btn-gold"
                  onClick={() => onPrepare(scout.suggestedAction)}
                >
                  🛠 Prepare ({scout.suggestedAction.label})
                </button>
                <button
                  type="button"
                  className="btn btn-green scout-start-btn"
                  onClick={onStartNight}
                >
                  🔔 START NIGHT {scout.night}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
