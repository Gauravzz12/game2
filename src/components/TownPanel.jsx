import { useState } from 'react'
import { TOWN_LIFE, getTownStageDef } from '../game/config.js'
import { getTownStageInfo, upgradeTownStage } from '../game/meta.js'
import {
  costLabel, expandTown, expansionLevel, foodUsePerMin, happinessLabel, happinessTarget, holdFestival, incomePerMin, isTownFull, populationCap, townsfolkCount, upgradeTown, workerCount, workerRoles, adjustWorkerRole,
} from '../game/town.js'

// Living town: population, happiness, passive income, resources, upgrades.
export default function TownPanel({ save, onSaveChange, onClose, onOpenBuildings }) {
  const [msg, setMsg] = useState(null)
  const stage = getTownStageDef(save.townStage || 1)
  const stageInfo = getTownStageInfo(save)
  const happy = Math.round(save.happiness)
  const act = (result, okText) => {
    if (result.ok) { onSaveChange(result.save); setMsg(okText || null) } else setMsg(result.reason)
  }
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card town-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>🏡 {stage.name} — Stage {stage.stage}</h2>
          <button type="button" className="btn btn-cream btn-sm" onClick={onClose}>✕</button>
        </div>
        <div className="town-stats">
          <div className="town-stat"><span>👥 Population</span><strong>{save.population} / {populationCap(save)} people{isTownFull(save) ? ' · FULL' : ''}</strong></div>
          <div className="town-stat">
            <span>{happy >= 65 ? '😊' : happy >= 50 ? '🙂' : happy >= 35 ? '😟' : '😡'} Happiness</span>
            <strong>{happy}% · {happinessLabel(happy)}</strong>
            <div className="meter"><div className="meter-fill happy" style={{ width: `${happy}%` }} /></div>
            <small>Heading to {happinessTarget(save)}% · {happy >= 65 ? 'newcomers arriving' : happy < 35 ? 'people are leaving!' : 'stable'}</small>
          </div>
          <div className="town-stat"><span>🪙 Town income</span><strong>+{incomePerMin(save).toFixed(1)} gold/min</strong><small>from townsfolk (happiness × market)</small></div>
          <div className="town-stat"><span>🌾 Food</span><strong>{save.resources.food} · eats {foodUsePerMin(save).toFixed(1)}/min</strong><small>{save.resources.food <= 0 ? '⚠️ Hungry! Workers must gather food.' : `${workerCount(save)} workers gather after raids`}</small></div>
          <div className="town-stat"><span>🪵 Wood · 🪨 Stone</span><strong>{save.resources.wood} wood · {save.resources.stone} stone</strong><small>from forest & quarry workers</small></div>
          <div className="town-stat"><span>🪙 Gold · 💎 Gems</span><strong>{save.gold} gold · {save.gems} gems</strong><small>raid loot + town income</small></div>
        </div>
        {msg && <div className="modal-toast">{msg}</div>}
        <div className="expand-card">
          <div className="expand-info">
            <strong>🏘️ Expand Town · Lv {expansionLevel(save)}/{TOWN_LIFE.expansionMax}</strong>
            <small>{expansionLevel(save) >= TOWN_LIFE.expansionMax
              ? 'Max size — the whole valley is yours.'
              : `+${TOWN_LIFE.housingPerLevel} people (cap ${populationCap(save)} → ${populationCap(save) + TOWN_LIFE.housingPerLevel}), new houses, bigger walls. ${isTownFull(save) ? 'Town is full — expand so newcomers can move in!' : 'Expand before the town fills up.'}`}</small>
            <div className="meter"><div className="meter-fill happy" style={{ width: `${Math.min(100, (save.population / populationCap(save)) * 100)}%` }} /></div>
            <small>People {save.population}/{populationCap(save)} · Gates open by Stage below, people cap grows only here.</small>
          </div>
          {expansionLevel(save) < TOWN_LIFE.expansionMax && (
            <button type="button" className="btn btn-green expand-btn"
              onClick={() => act(expandTown(save), `🏘️ Town expanded! People cap now ${populationCap(save) + TOWN_LIFE.housingPerLevel}.`)}>
              Expand · {costLabel(TOWN_LIFE.expansionCosts[expansionLevel(save)])}
            </button>
          )}
        </div>
        <h3 className="panel-h3">Gatherers — each job only does its own work</h3>
        <div className="role-list">
          {Object.values(TOWN_LIFE.workerRoles).map((def) => {
            const roles = workerRoles(save)
            return (
              <div key={def.id} className="role-row">
                <span className="role-icon">{def.icon}</span>
                <div className="role-info">
                  <strong>{def.label} × {roles[def.id]}</strong>
                  <small>{def.id === 'wood' ? 'Chop at the Forest, carry logs home' : def.id === 'food' ? 'Harvest the Fields, carry baskets home' : 'Mine the Quarry, carry stone home'}</small>
                </div>
                <button type="button" className="btn btn-cream role-btn" aria-label={`Fewer ${def.label}`}
                  onClick={() => act(adjustWorkerRole(save, def.id, -1))}>−</button>
                <button type="button" className="btn btn-green role-btn" aria-label={`More ${def.label}`}
                  onClick={() => act(adjustWorkerRole(save, def.id, 1))}>+</button>
              </div>
            )
          })}
          <div className="role-row townsfolk">
            <span className="role-icon">🏡</span>
            <div className="role-info">
              <strong>Townsfolk × {townsfolkCount(save)}</strong>
              <small>Market, park & home — they pay town income</small>
            </div>
          </div>
          <small className="role-note">{workerCount(save)} of {save.population} people gather. Tap + to give a townsfolk a job.</small>
        </div>
        <h3 className="panel-h3">Town upgrades</h3>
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
                  <button type="button" className="btn btn-gold btn-sm" onClick={() => act(upgradeTown(save, def.id), `${def.label} upgraded!`)}>
                    Upgrade · {costLabel(cost)}
                  </button>
                ) : <span className="stat-chip">MAX</span>}
              </div>
            )
          })}
          <div className="upgrade-row">
            <span className="upgrade-icon">🎉</span>
            <div className="upgrade-info">
              <strong>Hold a Festival</strong>
              <small>+{TOWN_LIFE.festivalHappiness} happiness right now</small>
            </div>
            <button type="button" className="btn btn-green btn-sm" onClick={() => act(holdFestival(save), '🎉 The town celebrates!')}>
              Festival · {costLabel(TOWN_LIFE.festivalCost)}
            </button>
          </div>
          {stageInfo.next && (
            <div className="upgrade-row stage-row">
              <span className="upgrade-icon">🏰</span>
              <div className="upgrade-info">
                <strong>Grow to {stageInfo.next.name} (Stage {stageInfo.next.stage})</strong>
                <small>{stageInfo.next.desc} Needs {stageInfo.next.requireBestNight} raids survived · you: {stageInfo.bestNight}</small>
              </div>
              <button
                type="button" className="btn btn-gold btn-sm" disabled={!stageInfo.canUpgrade}
                onClick={() => {
                  const r = upgradeTownStage(save)
                  if (r.ok) { onSaveChange(r.save); setMsg(`🏰 Welcome to ${stageInfo.next.name}! New gate open — assign guards!`) } else setMsg(r.reason)
                }}
              >
                Grow · 🪙{stageInfo.next.cost}
              </button>
            </div>
          )}
        </div>
        <div className="modal-foot">
          <button type="button" className="btn btn-cream" onClick={onOpenBuildings}>🏗️ Hero buildings (forge, portal…)</button>
          <button type="button" className="btn btn-green" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  )
}
