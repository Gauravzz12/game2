import { useCallback, useEffect, useState } from 'react'
import './App.css'
import TitleScreen from './screens/TitleScreen.jsx'
import HubScreen from './screens/HubScreen.jsx'
import RotatePrompt from './components/RotatePrompt.jsx'
import { loadSave, persistSave, resetSave } from './game/save.js'
import { setMusicState } from './game/audio.js'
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
      {isPortrait ? (
        <RotatePrompt />
      ) : screen === 'title' ? (
        <TitleScreen save={save} onPlay={() => setScreen('hub')} />
      ) : (
        <HubScreen
          save={save}
          onSaveChange={handleSaveChange}
          onResetSave={handleResetSave}
        />
      )}
    </div>
  )
}
