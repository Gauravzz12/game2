import { useMemo, useState } from 'react'
import { spinGrid, evaluateGrid, fighterForSummon } from '../game/engine.js'

const ICON = { brawler: '👊', gunner: '🔫', tank: '🛡️', support: '✚', runner: '👟', eye: '👁️', wild: '⭐' }

export default function BattleScreen({ sector, save, setSave, onExit }) {
  const [grid, setGrid] = useState(null)
  const [squad, setSquad] = useState([])
  const [spinsLeft, setSpinsLeft] = useState(4)
  const [contamination, setContamination] = useState(0)
  const [log, setLog] = useState([`Sector ${sector.id} — Wave 1. Spin to summon your squad.`])
  const wave = useMemo(() => 1, [])

  const spin = () => {
    if (spinsLeft <= 0) return
    const g = spinGrid()
    const { summons, contamination: gain, jackpot } = evaluateGrid(g)
    setGrid(g)
    setContamination((c) => Math.min(100, c + gain))
    setSpinsLeft((s) => s - 1)
    const newFighters = summons.map((s) => fighterForSummon(s))
    if (newFighters.length) setSquad((sq) => [...sq, ...newFighters].slice(0, 6))
    setLog((l) => [
      jackpot ? '🎰 JACKPOT! Guaranteed Unique summoned!' : summons.length ? `Summoned: ${newFighters.map((f) => f.name).join(', ')}` : 'No payline hit — spin again.',
      ...l,
    ].slice(0, 5))
    setSave({ ...save, stats: { ...save.stats, spins: save.stats.spins + 1, jackpots: save.stats.jackpots + (jackpot ? 1 : 0) } })
  }

  return (
    <div className="screen battle-screen">
      <header className="topbar">
        <button className="nav" onClick={onExit}>← Hub</button>
        <div className="pill">{sector.name} • Wave {wave}/10</div>
        <div className="pill gold">🪙 {save.gold}</div>
        <div className="pill">Contamination {contamination}%</div>
      </header>

      <div className="battle-layout">
        <section className="battlefield">
          <div className="lane-label">BATTLEFIELD — squad ({squad.length}/6)</div>
          <div className="squad-row">
            {squad.length === 0 && <p className="dim">No fighters yet. Spin the Rift →</p>}
            {squad.map((f) => (
              <div key={f.instanceId} className={`fighter rarity-${f.rarity}`}>
                <div className="f-icon">{ICON[f.trait]}</div>
                <div className="f-name">{f.name}</div>
                <div className="f-stats">Lv{f.level} • HP {f.hp} • ATK {f.atk}{f.riftTouched ? ' • Rift-Touched' : ''}</div>
              </div>
            ))}
          </div>
          <div className="log">{log.map((line, i) => <p key={i}>{line}</p>)}</div>
        </section>

        <section className="slot-panel">
          <div className="lane-label">RIFT SPIN — 3×3</div>
          <div className="grid">
            {(grid || Array(9).fill('wild')).map((s, i) => <div key={i} className="cell">{ICON[s]}</div>)}
          </div>
          <button className="cta" onClick={spin} disabled={spinsLeft <= 0}>SPIN ({spinsLeft} left)</button>
          <p className="hint">Trait line = summon • 2 same + Eye = Rift-Touched • All 9 = Unique jackpot</p>
        </section>
      </div>
    </div>
  )
}
