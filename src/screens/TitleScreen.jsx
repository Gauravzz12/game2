export default function TitleScreen({ onPlay }) {
  return (
    <div className="screen title-screen">
      <div className="title-art">
        <div className="title-badge">PLACEHOLDER NAME</div>
        <h1>GAME<span>2</span></h1>
        <p className="tagline">Fresh project. Design starts from a blank page.</p>
      </div>
      <button className="cta" onClick={onPlay}>▶ &nbsp;ENTER</button>
      <p className="hint">Landscape • Android-ready • v0.2.0 blank foundation</p>
    </div>
  )
}
