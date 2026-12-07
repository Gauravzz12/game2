import { useEffect, useState } from 'react'
import './App.css'
import TitleScreen from './screens/TitleScreen.jsx'
import HubScreen from './screens/HubScreen.jsx'
import { loadSave, persistSave } from './game/save.js'
import { initNative } from './services/nativeBridge.js'

export default function App() {
  const [screen, setScreen] = useState('title') // title | hub
  const [tab, setTab] = useState('Play')
  const [save] = useState(() => loadSave())

  useEffect(() => { initNative() }, [])
  useEffect(() => { persistSave(save) }, [save])

  if (screen === 'title') return <TitleScreen onPlay={() => setScreen('hub')} />
  return <HubScreen save={save} tab={tab} setTab={setTab} />
}
