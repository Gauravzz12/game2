import { useState } from 'react'
import { DIFFICULTY_DEFS, DIFFICULTY_ORDER, GAME } from '../game/config.js'
import { playSfx } from '../game/audio.js'

export default function SettingsModal({
  save,
  inNight = false,
  onSelectDifficulty,
  onUpdateSettings,
  onResetSave,
  onClose,
}) {
  const [confirmReset, setConfirmReset] = useState(false)
  const settings = save.settings || {}
  const activeDiff = save.difficulty || 'standard'

  function toggle(key) {
    const next = { ...settings, [key]: !settings[key] }
    onUpdateSettings(next)
    if (key !== 'sfx' || next.sfx) {
      playSfx('click', next)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose} onPointerDown={(e) => e.stopPropagation()}>
      <div
        className="modal-frame modal-narrow"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
      >
        <div className="modal-parchment">
          <div className="modal-header">
            <h2 className="modal-title">⚙️ Settings</h2>
            <button
              type="button"
              className="btn btn-red modal-close"
              onClick={onClose}
              aria-label="Close"
            >
              ✕
            </button>
          </div>

          <div className="modal-body">
            <div className="settings-grid">
              <div className="setting-row">
                <div className="setting-meta">
                  <strong>Music</strong>
                  <span>Cozy lute by day, war-drum by night</span>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${settings.music !== false ? 'btn-green' : 'btn-cream'}`}
                  onClick={() => toggle('music')}
                  style={{ minHeight: 40, minWidth: 74 }}
                >
                  {settings.music !== false ? 'On' : 'Off'}
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-meta">
                  <strong>Sound Effects</strong>
                  <span>Swords, horns, coins, and slime pops</span>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${settings.sfx !== false ? 'btn-green' : 'btn-cream'}`}
                  onClick={() => toggle('sfx')}
                  style={{ minHeight: 40, minWidth: 74 }}
                >
                  {settings.sfx !== false ? 'On' : 'Off'}
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-meta">
                  <strong>Screen Shake</strong>
                  <span>Boss slam & horn camera punch</span>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${settings.reduceShake ? 'btn-cream' : 'btn-green'}`}
                  onClick={() => toggle('reduceShake')}
                  style={{ minHeight: 40, minWidth: 88 }}
                >
                  {settings.reduceShake ? 'Reduced' : 'Full'}
                </button>
              </div>

              <div className="setting-row">
                <div className="setting-meta">
                  <strong>Reduce Flashes</strong>
                  <span>Soften bright impact & hit flashes</span>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${settings.reduceFlash ? 'btn-gold' : 'btn-cream'}`}
                  onClick={() => toggle('reduceFlash')}
                  style={{ minHeight: 40, minWidth: 74 }}
                >
                  {settings.reduceFlash ? 'On' : 'Off'}
                </button>
              </div>

              <div className="setting-row setting-row-diff">
                <div className="setting-meta">
                  <strong>Night Difficulty</strong>
                  <span>{inNight ? 'Change between nights' : DIFFICULTY_DEFS[activeDiff]?.summary}</span>
                </div>
                <div className="settings-diff-pills">
                  {DIFFICULTY_ORDER.map((id) => (
                    <button
                      key={id}
                      type="button"
                      disabled={inNight}
                      className={`btn btn-sm ${activeDiff === id ? 'btn-gold' : 'btn-cream'}`}
                      onClick={() => {
                        playSfx('click', settings)
                        onSelectDifficulty?.(id)
                      }}
                    >
                      {DIFFICULTY_DEFS[id].shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              <div className="controls-sheet">
                Controls: <strong>W / D / S / A</strong> Gates · <strong>1–9</strong> Send Hero · <strong>Space</strong> Rally · <strong>Esc</strong> Close
              </div>

              <div className="reset-box">
                <div className="setting-meta">
                  <strong>Reset Save</strong>
                  <span>v{GAME.version} · Clears all heroes & gold</span>
                </div>
                {confirmReset ? (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-cream btn-sm"
                      onClick={() => setConfirmReset(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn btn-red btn-sm"
                      onClick={() => {
                        setConfirmReset(false)
                        onResetSave()
                      }}
                    >
                      Confirm Reset
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn btn-red btn-sm"
                    onClick={() => setConfirmReset(true)}
                  >
                    Reset…
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
