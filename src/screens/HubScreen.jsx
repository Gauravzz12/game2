const TABS = ['Play', 'Squad', 'Upgrades', 'Quests', 'Shop', 'Config']

export default function HubScreen({ save, tab, setTab }) {
  return (
    <div className="screen hub-screen">
      <aside className="sidebar">
        <div className="logo">G<span>2</span></div>
        {TABS.map((t) => (
          <button key={t} className={tab === t ? 'nav active' : 'nav'} onClick={() => setTab(t)}>{t}</button>
        ))}
      </aside>

      <main className="hub-main">
        <header className="topbar">
          <div className="pill">Lv {save.playerLevel}</div>
          <div className="pill gold">🪙 {save.gold}</div>
          <div className="pill gem">💎 {save.gems}</div>
        </header>

        <div className="cards">
          <div className="card">
            <h3>{tab}</h3>
            <p>Blank foundation — the game design is not decided yet. This shell (hub, save, native bridge) is ready for whatever we design next.</p>
          </div>
        </div>
      </main>
    </div>
  )
}
