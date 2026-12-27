import { GATE_KEYS } from '../game/config.js'

export default function CoachOverlay({
  selectedGate,
  gatePicked,
  dispatchedCount,
  rallyReady,
  onDismiss,
}) {
  const step = dispatchedCount > 0 ? (rallyReady ? 3 : 2) : gatePicked ? 2 : 1

  return (
    <div style={{ display: 'flex', justifyContent: 'center' }}>
      <div className="coach-banner hud-interactive" role="status" aria-live="polite">
        <span className={step === 1 ? 'coach-step active' : 'coach-step'}>
          1. Pick a Gate ({GATE_KEYS.includes(selectedGate) ? selectedGate : 'W/E'})
        </span>
        <span aria-hidden="true">→</span>
        <span className={step === 2 ? 'coach-step active' : 'coach-step'}>
          2. Tap a Hero!
        </span>
        <span aria-hidden="true">→</span>
        <span className={step === 3 ? 'coach-step active' : 'coach-step'}>
          3. Blow Rally Horn!
        </span>
        <button
          type="button"
          className="btn btn-oak btn-sm"
          onClick={onDismiss}
          style={{ minHeight: 30, padding: '2px 9px', fontSize: 11 }}
        >
          Got it!
        </button>
      </div>
    </div>
  )
}
