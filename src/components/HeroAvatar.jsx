import { UNIT_VISUALS } from '../game/config.js'
import { HERO_FALLBACK_ICON } from './portraitUrls.js'

// Smooth vector hero badge (replaces pixel portraits everywhere).
export default function HeroAvatar({ heroId, size = 44 }) {
  const color = UNIT_VISUALS.heroAccent[heroId] || '#4a90d9'
  return (
    <span
      className="hero-avatar"
      style={{
        width: size, height: size, background: `radial-gradient(circle at 32% 28%, #ffffffcc, transparent 42%), linear-gradient(160deg, ${color}, ${color}bb)`,
      }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 48 48" width={size * 0.92} height={size * 0.92}>
        <ellipse cx="24" cy="42" rx="13" ry="4" fill="#00000033" />
        <path d="M12 42 Q12 28 24 28 Q36 28 36 42 Z" fill={color} stroke="#3a2415" strokeWidth="2" />
        <circle cx="24" cy="19" r="10" fill="#ffd9b3" stroke="#3a2415" strokeWidth="2" />
        <path d="M13 17 Q24 4 35 17 L35 13 Q24 8 13 13 Z" fill="#c9d4e0" stroke="#3a2415" strokeWidth="1.6" />
        <circle cx="20.5" cy="20" r="1.7" fill="#2b2118" />
        <circle cx="27.5" cy="20" r="1.7" fill="#2b2118" />
        <path d="M20 25 Q24 28 28 25" fill="none" stroke="#2b2118" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      <span className="hero-avatar-icon">{HERO_FALLBACK_ICON[heroId] || '🛡️'}</span>
    </span>
  )
}
