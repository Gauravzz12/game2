import { useState } from 'react'
import { TOWN_LIFE, getTownStageDef } from '../game/config.js'
import { getTownStageInfo, upgradeTownStage } from '../game/meta.js'
import {
  adjustWorkerRole, costLabel, expandTown, expansionLevel, foodUsePerMin, happinessLabel,
  happinessTarget, holdFestival, incomePerMin, isTownFull, populationCap, townsfolkCount,
  upgradeTown, workerCount, workerRoles,
} from '../game/town.js'

// Living town bottom sheet with 3 tabs so every button stays visible with zero clipping/scrolling.
export default function TownPanel({ save, onSaveChange, onClose, onOpenBuildings }) {
  const [tab, setTab] = useState('overview') // overview | workers | upgrades
  const [msg, setMsg] = useState(null)
  const stage = getTownStageDef(save.townStage || 1)
  const stageInfo = getTownStageInfo(save)
  const happy = Math.round(save.happiness)
  const popCap = populationCap(save)
  const expLv = expansionLevel(save)
  const roles = workerRoles(save)

  const act = (result, okText) => {
    if (result.ok) {
      onSaveChange(result.save)
      setMsg(okText || null)
    } else {
      setMsg(result.reason)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card town-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>🏡 {stage.name} · Stage {stage.stage}</h2>
          <button type="button" className="btn btn-red modal-close" aria-label="Close" onClick={onClose}>✕</button>
        </div>

        <div className="town-tab-bar" role="tablist" aria-label="Town sections">
          <button
            type="button" role="tab" aria-selected={tab === 'overview'}
            className={`tab-btn${tab === 'overview' ? ' active' : ''}`}
            onClick={() => { setTab('overview'); setMsg(null) }}
          >
            📊 Overview
          </button>
          <button
            type="button" role="tab" aria-selected={tab === 'workers'}
            className={`tab-btn${tab === 'workers' ? ' active' : ''}`}
            onClick={() => { setTab('workers'); setMsg(null) }}
          >
            👥 Workers ({workerCount(save)})
          </button>
          <button
            type="button" role="tab" aria-selected={tab === 'upgrades'}
            className={`tab-btn${tab === 'upgrades' ? ' active' : ''}`}
            onClick={() => { setTab('upgrades'); setMsg(null) }}
          >
            ⬆ Upgrades
          </button>
        </div>

        {msg && <div className="modal-toast">{msg}</div>}

        <div className="modal-scroll-body town-tab-body">
          {tab === 'overview' && (
            <>
              <div className="town-stats">
                <div className="town-stat">
                  <span>👥 Population</span>
                  <strong>{save.population} / {popCap}{isTownFull(save) ? ' · FULL' : ''}</strong>
                  <div className="meter"><div className="meter-fill happy" style={{ width: `${Math.min(100, (save.population / popCap) * 100)}%` }} /></div>
                </div>
                <div className="town-stat">
                  <span>{happy >= 65 ? '😊' : happy >= 50 ? '🙂' : happy >= 35 ? '😟' : '😡'} Happiness</span>
                  <strong>{happy}% · {happinessLabel(happy)}</strong>
                  <div className="meter"><div className="meter-fill happy" style={{ width: `${happy}%` }} /></div>
                  <small>→ {happinessTarget(save)}% · {happy >= 65 ? 'growing' : happy < 35 ? 'leaving!' : 'stable'}</small>
                </div>
                <div className="town-stat">
                  <span>🪙 Income</span>
                  <strong>+{incomePerMin(save).toFixed(1)} g/min</strong>
                  <small>from {townsfolkCount(save)} townsfolk</small>
                </div>
                <div className="town-stat">
                  <span>🌾 Food</span>
                  <strong>{save.resources.food}</strong>
                  <small>{save.resources.food <= 0 ? '⚠️ Hungry!' : `uses ${foodUsePerMin(save).toFixed(1)}/min`}</small>
                </div>
                <div className="town-stat">
                  <span>🪵 Wood · 🪨 Stone</span>
                  <strong>{save.resources.wood} · {save.resources.stone}</strong>
                  <small>gathered after raids</small>
                </div>
                <div className="town-stat">
                  <span>🪙 Gold · 💎 Gems</span>
                  <strong>{save.gold} · {save.gems}</strong>
                  <small>loot + town income</small>
                </div>
              </div>

              <div className="expand-card">
                <div className="expand-info">
                  <strong>🏘️ Expand Town · Lv {expLv}/{TOWN_LIFE.expansionMax}</strong>
                  <small>{expLv >= TOWN_LIFE.expansionMax
                    ? 'Max size — the whole valley is yours.'
                    : `+${TOWN_LIFE.housingPerLevel} people cap (${popCap} → ${popCap + TOWN_LIFE.housingPerLevel}), bigger walls & new houses.`}</small>
                </div>
                {expLv < TOWN_LIFE.expansionMax && (
                  <button
                    type="button" className="btn btn-green expand-btn"
                    onClick={() => act(expandTown(save), `🏘️ Expanded! Cap now ${popCap + TOWN_LIFE.housingPerLevel}.`)}
                  >
                    Expand · {costLabel(TOWN_LIFE.expansionCosts[expLv])}
                  </button>
                )}
              </div>
            </>
          )}

          {tab === 'workers' && (
            <div className="role-list">
              {Object.values(TOWN_LIFE.workerRoles).map((def) => (
                <div key={def.id} className="role-row">
                  <span className="role-icon">{def.icon}</span>
                  <div className="role-info">
                    <strong>{def.label} × {roles[def.id]}</strong>
                    <small>{def.id === 'wood' ? 'Forest → logs' : def.id === 'food' ? 'Fields → grain' : 'Quarry → stone'}</small>
                  </div>
                  <button
                    type="button" className="btn btn-cream role-btn" aria-label={`Fewer ${def.label}`}
                    onClick={() => act(adjustWorkerRole(save, def.id, -1))}
                  >−</button>
                  <button
                    type="button" className="btn btn-green role-btn" aria-label={`More ${def.label}`}
                    onClick={() => act(adjustWorkerRole(save, def.id, 1))}
                  >+</button>
                </div>
              ))}
              <div className="role-row townsfolk">
                <span className="role-icon">🏡</span>
                <div className="role-info">
                  <strong>Townsfolk × {townsfolkCount(save)}</strong>
                  <small>Pay town income (+{incomePerMin(save).toFixed(1)} g/min)</small>
                </div>
              </div>
              <small className="role-note">{workerCount(save)} of {save.population} citizens gather after raids.</small>
            </div>
          )}

          {tab === 'upgrades' && (
            <div className="upgrade-list">
              {Object.values(TOWN_LIFE.townUpgrades).map((def) => {
                const level = save.townUpgrades?.[def.id] || 0
                const cost = level < def.max ? def.costs[level] : null
                return (
                  <div key={def.id} className="upgrade-row">
                    <span className="upgrade-icon">{def.icon}</span>
                    <div className="upgrade-info">
                      <strong>{def.label} Lv {level}/{def.max}</strong>
                      <small>{def.desc}</small>
                    </div>
                    {cost ? (
                      <button type="button" className="btn btn-gold btn-sm upgrade-buy-btn" onClick={() => act(upgradeTown(save, def.id), `${def.label} upgraded!`)}>
                        {costLabel(cost)}
                      </button>
                    ) : <span className="stat-chip">MAX</span>}
                  </div>
                )
              })}
              <div className="upgrade-row">
                <span className="upgrade-icon">🎉</span>
                <div className="upgrade-info">
                  <strong>Hold Festival</strong>
                  <small>+{TOWN_LIFE.festivalHappiness} happiness now</small>
                </div>
                <button type="button" className="btn btn-green btn-sm upgrade-buy-btn" onClick={() => act(holdFestival(save), '🎉 Town celebrates!')}>
                  {costLabel(TOWN_LIFE.festivalCost)}
                </button>
              </div>
              {stageInfo.next && (
                <div className="upgrade-row stage-row">
                  <span className="upgrade-icon">🏰</span>
                  <div className="upgrade-info">
                    <strong>{stageInfo.next.name} (Stage {stageInfo.next.stage})</strong>
                    <small>Needs {stageInfo.next.requireBestNight} raids ({stageInfo.bestNight} done)</small>
                  </div>
                  <button
                    type="button" className="btn btn-gold btn-sm upgrade-buy-btn" disabled={!stageInfo.canUpgrade}
                    onClick={() => {
                      const r = upgradeTownStage(save)
                      if (r.ok) { onSaveChange(r.save); setMsg(`🏰 Welcome to ${stageInfo.next.name}!`) } else setMsg(r.reason)
                    }}
                  >
                    🪙{stageInfo.next.cost}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="modal-foot">
          <button type="button" className="btn btn-cream foot-btn" onClick={onOpenBuildings}>🏗️ Buildings</button>
          <button type="button" className="btn btn-green foot-btn" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  )
}
