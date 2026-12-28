import { UNIT_VISUALS } from '../game/config.js'
import { getHeroPortraitUrl } from './portraitUrls.js'

// Original pre-overhaul hero portrait.
export default function HeroAvatar({ heroId, size = 44 }) {
  const color = UNIT_VISUALS.heroAccent[heroId] || '#4a90d9'
  const url = getHeroPortraitUrl(heroId)
  return (
    <span className="hero-avatar" style={{ width: size, height: size, background: `radial-gradient(circle at 32% 28%, #ffffff, ${color}55 70%)`, overflow: 'hidden' }} aria-hidden="true">
      {url ? <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', objectPosition: 'bottom' }} /> : null}
    </span>
  )
}
