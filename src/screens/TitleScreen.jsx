import { useEffect, useState } from 'react'
import { GAME, TITLE_TAGLINES, getChapter } from '../game/config.js'
import { playSfx, unlockAudio } from '../game/audio.js'
import { lockPortraitOrientation } from '../services/nativeBridge.js'
import { getUiAssetUrl } from '../components/portraitUrls.js'

export default function TitleScreen({ save, onPlay }) {
  const [taglineIdx, setTaglineIdx] = useState(0)
  const bannerUrl = getUiAssetUrl('title_banner')
  const chapter = getChapter(save?.chapter || 1)

  useEffect(() => {
    if (TITLE_TAGLINES.length <= 1) return undefined
    const timer = window.setInterval(() => {
      setTaglineIdx((i) => (i + 1) % TITLE_TAGLINES.length)
    }, 4500)
    return () => window.clearInterval(timer)
  }, [])

  function handlePlay() {
    unlockAudio()
    lockPortraitOrientation()
    playSfx('click', save?.settings)
    onPlay()
  }

  return (
    <div className="title-screen">
      <div className="title-meadow-deco" aria-hidden="true" />
      <div className="title-town-deco" aria-hidden="true">🌳 🏠 🏰 🏠 🌳</div>
      {bannerUrl && (
        <img
          src={bannerUrl}
          alt=""
          className="title-banner-img"
          aria-hidden="true"
        />
      )}
      <div className="title-scrim" aria-hidden="true" />

      <div className="title-top-group">
        <div className="title-crest">
          <span className="title-rivet tl" aria-hidden="true" />
          <span className="title-rivet tr" aria-hidden="true" />
          <span className="title-rivet bl" aria-hidden="true" />
          <span className="title-rivet br" aria-hidden="true" />
          <span className="title-crest-ribbon">Living Town · Gate Defense</span>
          <h1 className="title-wordmark">{GAME.name.toUpperCase()}</h1>
        </div>

        <p className="title-tagline" key={taglineIdx}>
          {TITLE_TAGLINES[taglineIdx]}
        </p>
      </div>

      <div className="title-bottom-group">
        <button
          type="button"
          className="btn btn-green title-play-btn"
          onClick={handlePlay}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 4.5v15l12-7.5z" fill="#fffdf5" stroke="#265311" strokeWidth="2" strokeLinejoin="round" />
          </svg>
          <span>PLAY</span>
        </button>

        <div className="title-footer-badge">
          v{GAME.version} · Raid #{save?.night || 1} · {chapter.name} ·{' '}
          <a href="/rig.html" style={{ color: 'inherit', textDecoration: 'underline' }}>🎞 Rig viewer</a>
        </div>
      </div>
    </div>
  )
}
