import { GAME } from '../game/config.js'
import { getUiAssetUrl } from './portraitUrls.js'

export default function RotatePrompt() {
  const bannerUrl = getUiAssetUrl('title_banner')

  return (
    <div
      className="rotate-screen"
      role="dialog"
      aria-modal="true"
      aria-label="Rotate your device to portrait"
    >
      {bannerUrl && (
        <img
          src={bannerUrl}
          alt=""
          className="rotate-backdrop-img"
          aria-hidden="true"
        />
      )}
      <div className="rotate-scrim" aria-hidden="true" />

      <div className="rotate-card">
        <span className="title-rivet tl" aria-hidden="true" />
        <span className="title-rivet tr" aria-hidden="true" />
        <span className="title-rivet bl" aria-hidden="true" />
        <span className="title-rivet br" aria-hidden="true" />

        <div className="rotate-crest-ribbon">{GAME.name.toUpperCase()}</div>

        <div className="rotate-icon-stage" aria-hidden="true">
          {/* Subtle landscape ghost target outline */}
          <svg
            className="rotate-ghost-svg"
            width="116"
            height="116"
            viewBox="0 0 116 116"
          >
            <rect
              x="34"
              y="16"
              width="48"
              height="84"
              rx="10"
              fill="rgba(242, 190, 34, 0.14)"
              stroke="#b8840d"
              strokeWidth="3"
              strokeDasharray="6 5"
            />
            {/* Curved rotation arrows */}
            <path
              d="M27 25 A38 38 0 0 1 88 26"
              fill="none"
              stroke="#55a630"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <polygon points="94,30 82,30 89,18" fill="#55a630" stroke="#361f0e" strokeWidth="1.5" strokeLinejoin="round" />
            <path
              d="M89 91 A38 38 0 0 1 28 90"
              fill="none"
              stroke="#f2be22"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <polygon points="22,86 34,86 27,98" fill="#f2be22" stroke="#361f0e" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>

          {/* Animated phone tilting from portrait to landscape */}
          <svg
            className="rotate-phone-svg"
            width="64"
            height="86"
            viewBox="0 0 64 86"
          >
            <rect
              x="6"
              y="5"
              width="52"
              height="76"
              rx="11"
              fill="#6b4426"
              stroke="#361f0e"
              strokeWidth="5"
            />
            <rect
              x="13"
              y="14"
              width="38"
              height="54"
              rx="5"
              fill="#fcf6e8"
              stroke="#361f0e"
              strokeWidth="2.5"
            />
            {/* Mini green town emblem on phone screen */}
            <rect x="16" y="39" width="32" height="26" rx="2" fill="#68be41" />
            <rect x="16" y="17" width="32" height="24" rx="2" fill="#9fd3f0" />
            <circle cx="32" cy="40" r="7" fill="#f2be22" stroke="#361f0e" strokeWidth="2" />
            <rect x="27" y="73" width="10" height="3.5" rx="1.75" fill="#e5d2a7" />
          </svg>
        </div>

        <h1 className="rotate-title">Rotate Your Device</h1>
        <p className="rotate-copy">
          Turn your phone upright — Four Gates! is portrait only, one thumb, whole town in view.
        </p>

        <div className="rotate-pill">Portrait Mode Only</div>
      </div>
    </div>
  )
}
