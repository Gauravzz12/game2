import { useCallback, useEffect, useState } from 'react'
import './App.css'
import TitleScreen from './screens/TitleScreen.jsx'
import HubScreen from './screens/HubScreen.jsx'
import RotatePrompt from './components/RotatePrompt.jsx'
import { loadSave, persistSave, resetSave } from './game/save.js'
import { setMusicState } from './game/audio.js'
import { EVENTS, eventBus } from './game/eventBus.js'
import { initNative } from './services/nativeBridge.js'

function isPortraitViewport() {
  if (typeof window === 'undefined') return false
  return window.innerHeight > window.innerWidth
}

export default function App() {
  const [screen, setScreen] = useState('title') // title | hub
  const [save, setSave] = useState(() => loadSave())
  const [isPortrait, setIsPortrait] = useState(() => isPortraitViewport())

  useEffect(() => {
    initNative()
  }, [])

  useEffect(() => {
    const handleResize = () => setIsPortrait(isPortraitViewport())
    window.addEventListener('resize', handleResize)
    window.addEventListener('orientationchange', handleResize)
    const mq = window.matchMedia?.('(orientation: portrait)')
    if (mq?.addEventListener) {
      mq.addEventListener('change', handleResize)
    }
    return () => {
      window.removeEventListener('resize', handleResize)
      window.removeEventListener('orientationchange', handleResize)
      if (mq?.removeEventListener) {
        mq.removeEventListener('change', handleResize)
      }
    }
  }, [])

  // Pause simulation/timers cleanly whenever portrait overlay is active without aborting runs
  useEffect(() => {
    eventBus.emit(EVENTS.CMD_PAUSE, { paused: isPortrait, source: 'orientation' })
  }, [isPortrait])

  useEffect(() => {
    persistSave(save)
  }, [save])

  useEffect(() => {
    if (isPortrait || screen === 'title') {
      setMusicState('off', save.settings)
    }
  }, [isPortrait, screen, save.settings])

  const handleSaveChange = useCallback((nextSave) => {
    setSave(nextSave)
  }, [])

  const handleResetSave = useCallback(() => {
    const fresh = resetSave()
    setSave(fresh)
    return fresh
  }, [])

  return (
    <div className="app-root">
      <div
        className="app-game-shell"
        aria-hidden={isPortrait || undefined}
        inert={isPortrait ? true : undefined}
      >
        {screen === 'title' ? (
          <TitleScreen save={save} onPlay={() => setScreen('hub')} />
        ) : (
          <HubScreen
            save={save}
            isPortrait={isPortrait}
            onSaveChange={handleSaveChange}
            onResetSave={handleResetSave}
          />
        )}
      </div>
      {isPortrait && <RotatePrompt />}
    </div>
  )
}
