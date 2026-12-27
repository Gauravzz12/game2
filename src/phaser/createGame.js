// Four Gates! — Phaser 4.3 game factory with React StrictMode-safe teardown.

import Phaser from 'phaser'
import { unlockAudio } from '../game/audio.js'
import BootScene from './BootScene.js'
import TownBattleScene from './TownBattleScene.js'

export function createFourGatesGame({ parent, initialSave } = {}) {
  if (!parent) {
    throw new Error('createFourGatesGame requires a DOM parent element')
  }

  const width = Math.max(320, parent.clientWidth || window.innerWidth || 1024)
  const height = Math.max(240, parent.clientHeight || window.innerHeight || 576)

  const config = {
    type: Phaser.AUTO,
    parent,
    width,
    height,
    backgroundColor: '#5d9b44',
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    render: {
      pixelArt: true,
      roundPixels: true,
      antialias: false,
    },
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    input: {
      windowEvents: false,
    },
    scene: [BootScene, TownBattleScene],
  }

  const game = new Phaser.Game(config)
  if (initialSave) {
    game.registry.set('save', initialSave)
  }

  // Unlock WebAudio cleanly on first user gesture anywhere in the game window
  let unlocked = false
  let destroyed = false

  const removeUnlockListeners = () => {
    window.removeEventListener('pointerdown', handleFirstGesture)
    window.removeEventListener('keydown', handleFirstGesture)
  }

  const handleFirstGesture = () => {
    if (unlocked || destroyed) return
    unlocked = true
    unlockAudio()
    removeUnlockListeners()
  }

  window.addEventListener('pointerdown', handleFirstGesture, { passive: true })
  window.addEventListener('keydown', handleFirstGesture, { passive: true })

  const destroy = () => {
    if (destroyed) return
    destroyed = true
    removeUnlockListeners()
    try {
      game.destroy(true)
    } catch {
      // Ignore teardown races during hot-reload or rapid unmount
    }
  }

  return { game, destroy }
}

export default createFourGatesGame
