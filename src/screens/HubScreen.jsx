import { SECTORS } from '../game/config.js'

const TABS = ['Stages', 'Squad', 'Upgrades', 'Quests', 'Shop', 'Config']

export default function HubScreen({ save, tab, setTab, onBattle }) {
  return (
    <div className="screen hub-screen">
      <aside className="sidebar">
        <div className="logo">H<span>v</span>A</div>
        {TABS.map((t) => (
          <button key={t} className={tab === t ? 'nav active' : 'nav'} onClick={() => setTab(t)}>{t}</button>
        ))}
      </aside>

      <main className="hub-main">
        <header className="topbar">
          <div className="pill">Lv {save.playerLevel}</div>
          <div className="pill gold">🪙 {save.gold}</div>
          <div className="pill gem">💎 {save.gems}</div>
          <div className="pill">Fighters discovered: {save.roster.length}/35</div>
        </header>

        {tab === 'Stages' && (
          <div className="cards">
            {SECTORS.map((s) => {
              const locked = s.id > save.unlockedSector
              return (
                <div key={s.id} className={locked ? 'card locked' : 'card'}>
                  <h3>{s.name}</h3>
                  <p>{s.waves} waves • Boss: {s.boss}</p>
                  <button className="cta small" disabled={locked} onClick={() => onBattle(s)}>
                    {locked ? '🔒 Locked' : 'Fight →'}
                  </button>
                </div>
              )
            })}
          </div>
        )}
        {tab !== 'Stages' && (
          <div className="cards"><div className="card"><h3>{tab}</h3><p>Setup build — this screen is wired and ready. Content lands in the next milestone.</p></div></div>
        )}
      </main>
    </div>
  )
}
