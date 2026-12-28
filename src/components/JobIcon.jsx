// Shape-coded hero job glyphs (T5b/T12 shared vocabulary, readable in grayscale at phone size).
export default function JobIcon({ icon = 'shield', size = 10 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="job-svg">
      {icon === 'shield' && (
        <path
          d="M12 2.5 4.5 5.6v6.1c0 4.6 3.2 8.7 7.5 10 4.3-1.3 7.5-5.4 7.5-10V5.6L12 2.5z"
          fill="#6eb4f0"
          stroke="#1b0f08"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
      )}
      {icon === 'splash' && (
        <path
          d="M12 2l2.6 5.6L20.5 6l-3.4 5.2L22 14.5l-6.1.9L14.5 21 11 16.2 5.5 18.8l1.7-5.8L2.5 9.2l5.9-1.1L12 2z"
          fill="#f59a38"
          stroke="#1b0f08"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      )}
      {icon === 'ranged' && (
        <>
          <circle cx="12" cy="12" r="8" fill="#f7e6bd" stroke="#1b0f08" strokeWidth="2.4" />
          <circle cx="12" cy="12" r="4" fill="#d94a3c" stroke="#1b0f08" strokeWidth="1.8" />
          <circle cx="12" cy="12" r="1.4" fill="#fffdf2" />
        </>
      )}
      {icon === 'support' && (
        <path
          d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3z"
          fill="#5ec975"
          stroke="#1b0f08"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      )}
    </svg>
  )
}
