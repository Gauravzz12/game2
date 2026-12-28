import { useState } from 'react'
import { GATES, TOWN_LIFE, getHeroJob, getUnlockedGates } from '../game/config.js'
import { getHeroStats } from '../game/meta.js'
import {
  assignHero, assignedGateOf, autoAssign, costLabel, defenseReadiness, gatePower, upgradeGateCapacity,
} from '../game/town.js'
import HeroAvatar from './HeroAvatar.jsx'

// Pre-arrange gate defense: who guards which gate, per-gate guard capacity.
export default function DefensePanel({ save, initialGate = 'W', setup = false, onSaveChange, onClose, onRaidNow }) {
  const unlocked = getUnlockedGates(save.townStage || 1)
  const [gate, setGate] = useState(unlocked.includes(initialGate) ? initialGate : unlocked[0])
  const [msg, setMsg] = useState(null)
  const readiness = defenseReadiness(save)
  const cap = save.gateCapacity[gate]
  const nextCost = cap < TOWN_LIFE.gateCapacityMax ? TOWN_LIFE.gateCapacityCosts[cap + 1] : null

  const act = (result) => {
    if (result.ok) { onSaveChange(result.save); setMsg(null) } else setMsg(result.reason)
  }
  const tapHero = (hero) => {
    const current = assignedGateOf(save, hero.uid)
    act(assignHero(save, hero.uid, current === gate ? null : gate))
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card defense-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>🛡️ Gate Defense {setup ? '— raid incoming!' : ''}</h2>
          <button type="button" className="btn btn-cream btn-sm" onClick={onClose}>✕</button>
        </div>
        <p className="panel-sub">
          Assign heroes to gates <strong>before</strong> the raid. When the horn sounds they rush out and fight on their own.
          {readiness.empty.length > 0
            ? ` ⚠️ No guards at ${readiness.empty.join(', ')} gate!`
            : ` ✅ Every gate guarded · Total power ${readiness.totalPower}`}
        </p>
        <div className="gate-tabs">
          {unlocked.map((g) => (
            <button
              key={g} type="button"
              className={`gate-tab ${g === gate ? 'active' : ''} ${(save.assignments[g] || []).length === 0 ? 'empty' : ''}`}
              onClick={() => setGate(g)}
            >
              <strong>{GATES[g].label}</strong>
              <span>{(save.assignments[g] || []).length}/{save.gateCapacity[g]} guards · ⚔{gatePower(save, g)}</span>
            </button>
          ))}
          <button type="button" className="btn btn-blue btn-sm" onClick={() => { onSaveChange(autoAssign(save)); setMsg('Auto-assigned strongest heroes evenly.') }}>
            ✨ Auto-assign
          </button>
        </div>
        <div className="capacity-row">
          <span><strong>{GATES[gate].label} capacity: {cap} guards</strong> (max {TOWN_LIFE.gateCapacityMax})</span>
          {nextCost ? (
            <button type="button" className="btn btn-gold btn-sm" onClick={() => act(upgradeGateCapacity(save, gate))}>
              +1 guard slot · {costLabel(nextCost)}
            </button>
          ) : <span className="stat-chip">MAX</span>}
        </div>
        {msg && <div className="modal-toast">{msg}</div>}
        <div className="defense-grid">
          {save.roster.map((hero) => {
            const st = getHeroStats(save, hero)
            const at = assignedGateOf(save, hero.uid)
            const job = getHeroJob(hero.id)
            return (
              <button
                key={hero.uid} type="button"
                className={`defense-hero ${at === gate ? 'assigned' : ''} ${at && at !== gate ? 'elsewhere' : ''}`}
                onClick={() => tapHero(hero)}
              >
                <HeroAvatar heroId={hero.id} size={46} />
                <span className="defense-hero-name">{st.name} {'★'.repeat(hero.rank)}</span>
                <span className="defense-hero-sub">{job.label} · ❤{st.maxHp} ⚔{st.dmg}</span>
                <span className={`defense-hero-at ${at ? '' : 'bench'}`}>
                  {at === gate ? `✅ Guarding ${gate} — tap to remove` : at ? `At ${at} gate — tap to move` : 'Bench — tap to assign'}
                </span>
                {hero.shards > 0 && <span className="defense-hero-sub">🔷 {hero.shards}/{TOWN_LIFE.dupShardsPerRank} shards to rank up</span>}
              </button>
            )
          })}
        </div>
        <div className="modal-foot">
          {!setup && onRaidNow && (
            <button type="button" className="btn btn-red" onClick={onRaidNow}>📯 Sound the horn (raid now)</button>
          )}
          <button type="button" className="btn btn-green" onClick={onClose}>{setup ? 'Done — back to countdown' : 'Done'}</button>
        </div>
      </div>
    </div>
  )
}
