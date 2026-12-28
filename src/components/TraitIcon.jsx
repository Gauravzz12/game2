// Shape-coded enemy trait SVG glyphs (grayscale-readable, T10/T18 compliant).
export default function TraitIcon({ trait, size = 13, className = '' }) {
  const s = Number(size) || 13
  const common = {
    width: s,
    height: s,
    viewBox: '0 0 20 20',
    'aria-hidden': 'true',
    className: `trait-icon trait-${trait} ${className}`.trim(),
  }

  switch (trait) {
    case 'armour':
      return (
        <svg {...common}>
          <path
            d="M10 2 L17 5 V10.5 C17 14.5 13.8 17.2 10 18.5 C6.2 17.2 3 14.5 3 10.5 V5 Z"
            fill="#8ea4b8"
            stroke="#1b0f08"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M10 4.5 V16" stroke="#e9f2f7" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      )
    case 'ranged':
      return (
        <svg {...common}>
          <path
            d="M12.5 3 A7.5 7.5 0 0 0 12.5 17"
            fill="none"
            stroke="#c96f2e"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <line x1="12.5" y1="3" x2="12.5" y2="17" stroke="#1b0f08" strokeWidth="1.4" />
          <line x1="3" y1="10" x2="17" y2="10" stroke="#1b0f08" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M14.5 7 L18 10 L14.5 13" fill="none" stroke="#1b0f08" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    case 'boss':
      return (
        <svg {...common}>
          <path
            d="M2.5 15.5 L4 6 L8 10.2 L10 4 L12 10.2 L16 6 L17.5 15.5 Z"
            fill="#ffd54a"
            stroke="#1b0f08"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <rect x="3" y="15.2" width="14" height="2.4" rx="1" fill="#c77a14" stroke="#1b0f08" strokeWidth="1.4" />
        </svg>
      )
    case 'slime':
      return (
        <svg {...common}>
          <path
            d="M10 2.5 C10 2.5 16.5 9.2 16.5 13 A6.5 6.5 0 1 1 3.5 13 C3.5 9.2 10 2.5 10 2.5 Z"
            fill="#5cc441"
            stroke="#1b0f08"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <ellipse cx="7.5" cy="12.2" rx="1.6" ry="2.2" fill="#dcffcf" opacity="0.85" />
        </svg>
      )
    case 'swarm':
    default:
      return (
        <svg {...common}>
          <circle cx="6.2" cy="13.2" r="3" fill="#b86b42" stroke="#1b0f08" strokeWidth="1.8" />
          <circle cx="13.8" cy="13.2" r="3" fill="#b86b42" stroke="#1b0f08" strokeWidth="1.8" />
          <circle cx="10" cy="6.8" r="3" fill="#d98c5f" stroke="#1b0f08" strokeWidth="1.8" />
        </svg>
      )
  }
}
