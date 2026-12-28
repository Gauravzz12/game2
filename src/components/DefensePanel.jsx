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
          <h2>🛡️ Gate Defense{setup ? ' — Raid!' : ''}</h2>
          <button type="button" className="btn btn-red modal-close" aria-label="Close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-scroll-body">
          <p className="panel-sub">
            Assign heroes to gates <strong>before</strong> the raid — they rush out and fight automatically.
            {readiness.empty.length > 0
              ? ` ⚠️ No guards at ${readiness.empty.join(', ')} gate!`
              : ` ✅ Ready · Total power ${readiness.totalPower}`}
          </p>
          <div className="gate-tabs">
            <div className="gate-tabs-list">
              {unlocked.map((g) => (
                <button
                  key={g} type="button"
                  className={`gate-tab ${g === gate ? 'active' : ''} ${(save.assignments[g] || []).length === 0 ? 'empty' : ''}`}
                  onClick={() => setGate(g)}
                >
                  <strong>{GATES[g].label}</strong>
                  <span>{(save.assignments[g] || []).length}/{save.gateCapacity[g]} · ⚔{gatePower(save, g)}</span>
                </button>
              ))}
            </div>
            <button type="button" className="btn btn-blue btn-sm gate-auto-btn" onClick={() => { onSaveChange(autoAssign(save)); setMsg('Auto-assigned strongest heroes evenly.') }}>
              ✨ Auto
            </button>
          </div>
          <div className="capacity-row">
            <div className="capacity-meta">
              <strong>{GATES[gate].label}: {cap} slots</strong>
              <span>max {TOWN_LIFE.gateCapacityMax} guards</span>
            </div>
            {nextCost ? (
              <button type="button" className="btn btn-gold btn-sm capacity-buy-btn" onClick={() => act(upgradeGateCapacity(save, gate))}>
                +1 Slot · {costLabel(nextCost)}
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
                    {at === gate ? `✅ Guarding ${gate}` : at ? `At ${at} — move` : 'Bench — assign'}
                  </span>
                  {hero.shards > 0 && <span className="defense-hero-sub">🔷 {hero.shards}/{TOWN_LIFE.dupShardsPerRank} shards</span>}
                </button>
              )
            })}
          </div>
        </div>
        <div className="modal-foot">
          {!setup && onRaidNow && (
            <button type="button" className="btn btn-red foot-btn" onClick={onRaidNow}>📯 Raid Now</button>
          )}
          <button type="button" className="btn btn-green foot-btn" onClick={onClose}>{setup ? 'Back to Timer' : 'Done'}</button>
        </div>
      </div>
    </div>
  )
}
