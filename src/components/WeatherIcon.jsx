// Shape-coded weather icons (readable in grayscale at phone size, dark-outlined storybook style).
export default function WeatherIcon({ icon = 'sun', size = 16 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`weather-svg weather-svg-${icon}`}
    >
      {icon === 'rain' && (
        <>
          <path
            d="M7 13.5h10.5a3.5 3.5 0 0 0 .4-6.97A5 5 0 0 0 8.2 5.6a3.8 3.8 0 0 0-1.2 7.9z"
            fill="#d9edf7"
            stroke="#2b1e16"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <line x1="8.5" y1="16.2" x2="6.8" y2="20.5" stroke="#2b1e16" strokeWidth="2.6" strokeLinecap="round" />
          <line x1="12.8" y1="16.2" x2="11.1" y2="20.5" stroke="#2b1e16" strokeWidth="2.6" strokeLinecap="round" />
          <line x1="17.1" y1="16.2" x2="15.4" y2="20.5" stroke="#2b1e16" strokeWidth="2.6" strokeLinecap="round" />
          <line x1="8.5" y1="16.2" x2="6.8" y2="20.5" stroke="#6cc2f5" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="12.8" y1="16.2" x2="11.1" y2="20.5" stroke="#6cc2f5" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="17.1" y1="16.2" x2="15.4" y2="20.5" stroke="#6cc2f5" strokeWidth="1.4" strokeLinecap="round" />
        </>
      )}
      {icon === 'fog' && (
        <>
          <rect x="3" y="5" width="15" height="3.8" rx="1.9" fill="#edf2ef" stroke="#2b1e16" strokeWidth="1.9" />
          <rect x="6" y="10.6" width="15" height="3.8" rx="1.9" fill="#cfd9d3" stroke="#2b1e16" strokeWidth="1.9" />
          <rect x="4" y="16.2" width="13" height="3.8" rx="1.9" fill="#e2e8e4" stroke="#2b1e16" strokeWidth="1.9" />
        </>
      )}
      {icon === 'ember' && (
        <>
          <path
            d="M12.2 2.8c.5 3.1 4.8 5.2 4.8 10.2a5.2 5.2 0 1 1-10.4 0c0-2.5 1.3-4.6 2.6-6.2.1 1.6.9 2.5 1.8 2.8-.3-2.6-.1-4.8 1.2-6.8z"
            fill="#f28c28"
            stroke="#2b1e16"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M12 11.2c.9 1.2 2 2.3 2 3.8a2.2 2.2 0 1 1-4.4 0c0-1.4 1.1-2.6 2.4-3.8z"
            fill="#ffe173"
          />
          <circle cx="19" cy="6.5" r="1.7" fill="#ffb84d" stroke="#2b1e16" strokeWidth="1.2" />
        </>
      )}
      {icon === 'sun' && (
        <>
          <circle cx="12" cy="12" r="5" fill="#f7c948" stroke="#2b1e16" strokeWidth="2" />
          <path
            d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.9 1.9M16.8 16.8l1.9 1.9M18.7 5.3l-1.9 1.9M7.2 16.8l-1.9 1.9"
            stroke="#2b1e16"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  )
}
