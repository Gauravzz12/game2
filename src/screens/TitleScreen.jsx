export default function TitleScreen({ onPlay }) {
  return (
    <div className="screen title-screen">
      <div className="title-art">
        <div className="title-badge">NO TERRA</div>
        <h1>HUMANS<br /><span>vs</span> ALIENS</h1>
        <p className="tagline">Spin the Rift. Summon humanity. Hold the line.</p>
      </div>
      <button className="cta" onClick={onPlay}>▶ &nbsp;PLAY</button>
      <p className="hint">Landscape • Android-ready • v0.1.0 setup build</p>
    </div>
  )
}
