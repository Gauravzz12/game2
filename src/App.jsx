import { useEffect, useState } from 'react'
import './App.css'
import TitleScreen from './screens/TitleScreen.jsx'
import HubScreen from './screens/HubScreen.jsx'
import BattleScreen from './screens/BattleScreen.jsx'
import { loadSave, persistSave } from './game/save.js'
import { initNative } from './services/nativeBridge.js'

export default function App() {
  const [screen, setScreen] = useState('title') // title | hub | battle
  const [tab, setTab] = useState('Stages')
  const [sector, setSector] = useState(null)
  const [save, setSave] = useState(() => loadSave())

  useEffect(() => { initNative() }, [])
  useEffect(() => { persistSave(save) }, [save])

  if (screen === 'title') return <TitleScreen onPlay={() => setScreen('hub')} />
  if (screen === 'battle' && sector) {
    return <BattleScreen sector={sector} save={save} setSave={setSave} onExit={() => setScreen('hub')} />
  }
  return (
    <HubScreen
      save={save}
      tab={tab}
      setTab={setTab}
      onBattle={(s) => { setSector(s); setScreen('battle') }}
    />
  )
}
