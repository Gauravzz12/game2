import { useEffect, useMemo, useRef, useState } from 'react'
import { BALANCE, GATES, GATE_KEYS } from '../game/config.js'
import { HERO_FALLBACK_ICON, getHeroPortraitUrl } from './portraitUrls.js'
import CoachOverlay from './CoachOverlay.jsx'
import JobIcon from './JobIcon.jsx'
import WeatherIcon from './WeatherIcon.jsx'

export default function NightHud({
  snapshot,
  selectedGate,
  showCoach,
  gatePicked,
  onSelectGate,
  onDispatch,
  onRally,
  onToggleSpeed,
  onTogglePause,
  onRetreat,
  onRestartNight,
  onOpenSettings,
  onDismissCoach,
}) {
  const [supplyPulse, setSupplyPulse] = useState(false)
  const [newlyAffordable, setNewlyAffordable] = useState(() => new Set())
  const [dismissedBannerKey, setDismissedBannerKey] = useState(null)
  const prevAffordableRef = useRef(null)
  const pulseTimerRef = useRef(null)

  const waveNightKey = snapshot?.phase === 'night' ? `${snapshot.chapterId || 1}:${snapshot.night}` : null
  const showWaveBanner = Boolean(waveNightKey && dismissedBannerKey !== waveNightKey)
  const activeGatesKey = GATE_KEYS.filter((k) => snapshot?.gates?.[k]?.active).join(',')
  const waveGateText = useMemo(() => {
    if (!activeGatesKey) return 'All gates'
    const names = activeGatesKey.split(',').map((k) => GATES[k].label.replace(' Gate', ''))
    if (names.length === 1) return `${names[0]} gate!`
    if (names.length === 2) return `${names[0]} & ${names[1]} gates!`
    return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}!`
  }, [activeGatesKey])

  // Auto-hide the slide-in Wave Banner after its 2.65s animation completes
  useEffect(() => {
    if (!waveNightKey) return undefined
    const t = setTimeout(() => setDismissedBannerKey(waveNightKey), 2650)
    return () => clearTimeout(t)
  }, [waveNightKey])

  // Track affordability transitions so the elixir Supply bar & newly unlocked card pulse!
  useEffect(() => {
    if (!snapshot || snapshot.phase !== 'night') {
      prevAffordableRef.current = null
      return undefined
    }
    const curr = new Set()
    const fresh = []
    for (const h of snapshot.roster) {
      if (h.state === 'ready' && snapshot.supply >= h.supply) {
        curr.add(h.uid)
        if (prevAffordableRef.current && !prevAffordableRef.current.has(h.uid)) {
          fresh.push(h.uid)
        }
      }
    }
    prevAffordableRef.current = curr
    if (fresh.length === 0) return undefined
    const startTimer = setTimeout(() => {
      setSupplyPulse(true)
      setNewlyAffordable(new Set(fresh))
      if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current)
      pulseTimerRef.current = setTimeout(() => {
        setSupplyPulse(false)
        setNewlyAffordable(new Set())
        pulseTimerRef.current = null
      }, 620)
    }, 0)
    return () => clearTimeout(startTimer)
  }, [snapshot])

  useEffect(() => () => {
    if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current)
  }, [])

  if (!snapshot) return null

  const keepPct = snapshot.maxKeepHp > 0
    ? Math.max(0, Math.min(100, (snapshot.keepHp / snapshot.maxKeepHp) * 100))
    : 0
  const supplyPct = snapshot.maxSupply > 0
    ? Math.max(0, Math.min(100, (snapshot.supply / snapshot.maxSupply) * 100))
    : 0
  const rallyMax = snapshot.rallyMax || BALANCE.rallyChargeMax
  const rallyPct = rallyMax > 0
    ? Math.max(0, Math.min(100, (snapshot.rallyCharge / rallyMax) * 100))
    : 0
  const rallyReady = snapshot.rallyCharge >= rallyMax && snapshot.phase === 'night'
  const speedOptions = BALANCE.speedOptions || [1, 2]
  const nextSpeed = speedOptions.find((s) => s !== snapshot.speed) || 1

  const stopHudPointer = (e) => e.stopPropagation()

  return (
    <>
      <div>
        <div className="night-top-bar night-wood-bar hud-interactive" onPointerDown={stopHudPointer}>
          <div className="night-top-group">
            <span className="wave-pill">
              Night {snapshot.night} · {snapshot.enemiesRemaining} left
            </span>
            <div className="keep-hp-wrap" title={`Keep HP ${snapshot.keepHp}/${snapshot.maxKeepHp}`}>
              <span aria-hidden="true">❤️</span>
              <div className="keep-hp-track">
                <div className="keep-hp-fill" style={{ width: `${keepPct}%` }} />
              </div>
              <span className="keep-hp-num">{snapshot.keepHp}</span>
            </div>
          </div>

          <div className="gate-strip" role="group" aria-label="Select Gate">
            {GATE_KEYS.map((key) => {
              const gate = snapshot.gates?.[key]
              const count = gate?.enemyCount || 0
              const active = Boolean(gate?.active)
              const damaged = gate && gate.maxHp > 0 && gate.hp < gate.maxHp
              const alert = active && (count > 0 || damaged || gate?.bossPresent)
              const isSelected = selectedGate === key
              const locked = Boolean(gate?.locked)
              const cls = [
                'gate-btn',
                isSelected ? 'selected' : '',
                locked ? 'locked' : '',
                !active && count === 0 ? 'inactive' : '',
                alert ? 'alert' : '',
              ].filter(Boolean).join(' ')

              return (
                <button
                  key={key}
                  type="button"
                  className={cls}
                  disabled={locked}
                  onClick={() => onSelectGate(key)}
                  aria-label={locked ? `${GATES[key].label} locked` : `${GATES[key].label}: ${count} ${count === 1 ? 'enemy' : 'enemies'}${gate?.bossPresent ? ', boss present' : ''}`}
                  title={locked ? `${GATES[key].label} — locked, upgrade your town stage` : `${GATES[key].label}: ${count} ${count === 1 ? 'enemy' : 'enemies'}${gate ? ` · Gate ${gate.hp}/${gate.maxHp} HP` : ''}`}
                >
                  <span>{key}</span>
                  <span className="gate-btn-count">{locked ? '🔒' : gate?.bossPresent ? `👑${count}` : `⚔${count}`}</span>
                </button>
              )
            })}
          </div>

          <div className="night-top-group">
            {snapshot.weather && snapshot.weather.id !== 'clear' && (
              <span
                className={`weather-pill weather-${snapshot.weather.id}`}
                title={`${snapshot.weather.label}: ${snapshot.weather.effect}`}
                aria-label={`${snapshot.weather.label}: ${snapshot.weather.effect}`}
              >
                <WeatherIcon icon={snapshot.weather.icon} size={15} />
                <span>{snapshot.weather.shortLabel}</span>
              </span>
            )}
            <button
              type="button"
              className="btn btn-cream btn-touch-sm"
              onClick={() => onToggleSpeed(nextSpeed)}
              aria-label={`Set speed ${nextSpeed}x`}
            >
              {snapshot.speed}×
            </button>
            <button
              type="button"
              className="btn btn-oak btn-touch-sm icon-btn"
              onClick={() => onTogglePause(!snapshot.paused)}
              aria-label={snapshot.paused ? 'Resume' : 'Pause'}
            >
              {snapshot.paused ? (
                <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M7 4.5v15l12-7.5z" fill="#fff4d1" stroke="#361f0e" strokeWidth="1.6" strokeLinejoin="round" />
                </svg>
              ) : (
                <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="6" y="4.5" width="4.5" height="15" rx="1.4" fill="#fff4d1" stroke="#361f0e" strokeWidth="1.5" />
                  <rect x="13.5" y="4.5" width="4.5" height="15" rx="1.4" fill="#fff4d1" stroke="#361f0e" strokeWidth="1.5" />
                </svg>
              )}
            </button>
          </div>
        </div>

        {showWaveBanner && !snapshot.paused && (
          <div className="wave-banner-wrap" aria-live="polite">
            <div className={`wave-banner${snapshot.hasBoss ? ' boss' : ''}`}>
              <span className="wave-banner-title">
                {snapshot.hasBoss ? '👑 ' : '⚔ '}NIGHT {snapshot.night} — {waveGateText}
              </span>
              {snapshot.weather && snapshot.weather.id !== 'clear' && (
                <span className="wave-banner-weather">
                  <WeatherIcon icon={snapshot.weather.icon} size={14} />
                  <span>{snapshot.weather.label}: {snapshot.weather.effect}</span>
                </span>
              )}
            </div>
          </div>
        )}

        {showCoach && (
          <CoachOverlay
            selectedGate={selectedGate}
            gatePicked={gatePicked}
            dispatchedCount={snapshot.roster.filter((h) => h.state === 'deployed').length}
            rallyReady={rallyReady}
            onDismiss={onDismissCoach}
          />
        )}
      </div>

      <div className="night-bottom-dock night-wood-bar hud-interactive" onPointerDown={stopHudPointer}>
        <div className="night-dock-left">
          <div className={`supply-tank${supplyPulse ? ' pulsing' : ''}`}>
            <div className="supply-tank-label">
              <span className="supply-drop-icon" aria-hidden="true">⚡</span>
              <span>Supply</span>
              <strong className="supply-num">{snapshot.supply}/{snapshot.maxSupply}</strong>
            </div>
            <div className="supply-tank-track">
              <div className="supply-tank-fill" style={{ width: `${supplyPct}%` }} />
              <div className="supply-tank-ticks" aria-hidden="true" />
              <div className="supply-tank-gloss" aria-hidden="true" />
            </div>
          </div>
          <button
            type="button"
            className={`btn rally-btn${rallyReady ? ' ready' : ''}`}
            disabled={!rallyReady}
            onClick={onRally}
          >
            {!rallyReady && (
              <span className="rally-btn-fill" style={{ width: `${rallyPct}%` }} />
            )}
            <span className="rally-btn-label">
              <span aria-hidden="true">📯</span>
              <span>{snapshot.rallyActive ? `RALLY ${snapshot.rallyTimer.toFixed(1)}s` : rallyReady ? 'RALLY!' : `RALLY ${Math.round(rallyPct)}%`}</span>
            </span>
          </button>
        </div>

        <div className="hero-dock-scroll" role="group" aria-label="Dispatch Heroes">
          {snapshot.roster.map((hero) => {
            const portraitUrl = getHeroPortraitUrl(hero.id)
            const isWounded = hero.state === 'wounded'
            const isDeployed = hero.state === 'deployed'
            const canAfford = snapshot.supply >= hero.supply
            const disabled = !hero.canDeploy || isWounded || isDeployed || !canAfford
            const isUnaffordable = !isWounded && !isDeployed && !canAfford
            const affordPct = hero.supply > 0 ? Math.min(100, (snapshot.supply / hero.supply) * 100) : 100
            const cdMax = hero.woundedCooldown || 11
            const cdPct = cdMax > 0 ? Math.min(100, Math.max(0, (hero.cooldown / cdMax) * 100)) : 0
            const stars = '★'.repeat(Math.max(1, hero.rank || 1))
            const cardCls = [
              'hero-card',
              `rarity-${hero.rarity}`,
              !disabled ? 'affordable' : '',
              isUnaffordable ? 'unaffordable' : '',
              newlyAffordable.has(hero.uid) ? 'just-affordable' : '',
            ].filter(Boolean).join(' ')

            return (
              <button
                key={hero.uid}
                type="button"
                className={cardCls}
                disabled={disabled}
                onClick={() => onDispatch(hero.uid, selectedGate)}
                title={`${hero.name} (${hero.job?.label || hero.role}) — Send to ${GATES[selectedGate]?.label || selectedGate}`}
              >
                {/* Clash-style top-left glossy cost badge + top-right stars */}
                <span className={`hero-cost-badge${isUnaffordable ? ' short' : ''}`} aria-label={`Cost ${hero.supply} Supply`}>
                  {hero.supply}
                </span>
                <span className="hero-rank-stars" aria-label={`Rank ${hero.rank || 1}`}>{stars}</span>

                <div className="hero-portrait-box">
                  {portraitUrl ? (
                    <img src={portraitUrl} alt={hero.name} className="pixelated" />
                  ) : (
                    <span aria-hidden="true">{HERO_FALLBACK_ICON[hero.id] || '🛡️'}</span>
                  )}
                </div>
                <span className="hero-card-name">{hero.name}</span>
                <span className="hero-card-role">
                  <JobIcon icon={hero.job?.icon || 'shield'} size={10} />
                  <span>{hero.job?.label || hero.role}</span>
                </span>

                {isUnaffordable && (
                  <span
                    className="hero-sweep-curtain"
                    style={{ height: `${Math.max(0, 100 - affordPct)}%` }}
                    aria-hidden="true"
                  />
                )}
                {isWounded && (
                  <>
                    <span
                      className="hero-cooldown-curtain"
                      style={{ height: `${cdPct}%` }}
                      aria-hidden="true"
                    />
                    <span className="hero-card-overlay">
                      🩹 {hero.cooldown.toFixed(1)}s
                    </span>
                  </>
                )}
                {isDeployed && (
                  <span className="hero-card-overlay deployed">
                    At {hero.gateKey}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        {/* Desktop-only battle info: fills the dock's empty right side.
            Hidden on short/narrow screens where declutter wins. */}
        <div className="night-battle-info" aria-label="Battle status">
          <div className="battle-info-row">
            <span>👹 {snapshot.enemiesRemaining} left</span>
            <span>⚔ {snapshot.enemiesKilled} felled</span>
            <span>🪙 +{snapshot.bountyGold} bounty</span>
          </div>
          <div className="battle-info-row battle-info-gate">
            <span>
              {GATES[selectedGate]?.label || selectedGate}
              {snapshot.gates?.[selectedGate]
                ? ` · ${snapshot.gates[selectedGate].hp}/${snapshot.gates[selectedGate].maxHp} HP`
                : ''}
              {snapshot.gates?.[selectedGate]?.breached ? ' · BREACHED!' : ''}
            </span>
            <span>
              🛡 {snapshot.gates?.[selectedGate]?.heroCount || 0} heroes · 👹{' '}
              {snapshot.gates?.[selectedGate]?.enemyCount || 0} incoming
            </span>
          </div>
        </div>
      </div>

      {snapshot.paused && (
        <div className="pause-backdrop" onPointerDown={stopHudPointer}>
          <div className="pause-card" role="dialog" aria-modal="true" aria-label="Paused" onPointerDown={stopHudPointer}>
            <h2>⏸ Paused</h2>
            <button type="button" className="btn btn-green" onClick={() => onTogglePause(false)}>
              ▶ Resume Battle
            </button>
            <button type="button" className="btn btn-gold" onClick={onRestartNight}>
              ↻ Restart Night
            </button>
            <button type="button" className="btn btn-cream" onClick={onOpenSettings}>
              ⚙️ Settings
            </button>
            <button type="button" className="btn btn-red" onClick={onRetreat}>
              🏳 Retreat to Town
            </button>
          </div>
        </div>
      )}
    </>
  )
}
