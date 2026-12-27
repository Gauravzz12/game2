import { useCallback, useEffect, useState } from 'react'
import './App.css'
import TitleScreen from './screens/TitleScreen.jsx'
import HubScreen from './screens/HubScreen.jsx'
import { loadSave, persistSave, resetSave } from './game/save.js'
import { setMusicState } from './game/audio.js'
import { initNative } from './services/nativeBridge.js'

export default function App() {
  const [screen, setScreen] = useState('title') // title | hub
  const [save, setSave] = useState(() => loadSave())

  useEffect(() => {
    initNative()
  }, [])

  useEffect(() => {
    persistSave(save)
  }, [save])

  useEffect(() => {
    if (screen === 'title') {
      setMusicState('off', save.settings)
    }
  }, [screen, save.settings])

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
      {screen === 'title' ? (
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
