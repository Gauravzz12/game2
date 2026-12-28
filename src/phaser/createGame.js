// Four Gates! — Phaser 4.3 game factory with React StrictMode-safe teardown.

import Phaser from 'phaser'
import { unlockAudio } from '../game/audio.js'
import SmoothTownScene from './SmoothTownScene.js'

export function createFourGatesGame({ parent, initialSave } = {}) {
  if (!parent) {
    throw new Error('createFourGatesGame requires a DOM parent element')
  }

  // HD crisp: render at device-pixel resolution so retina phones never
  // upscale a CSS-size canvas (the blur Gaurav flagged). Cap DPR at 2.
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const width = Math.max(320, (parent.clientWidth || window.innerWidth || 1024) * dpr)
  const height = Math.max(240, (parent.clientHeight || window.innerHeight || 576) * dpr)

  const config = {
    type: Phaser.AUTO,
    parent,
    width,
    height,
    backgroundColor: '#79c25f',
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    render: {
      pixelArt: true,
      roundPixels: true,
      antialias: false,
      antialiasGL: false,
    },
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    input: {
      windowEvents: false,
    },
    scene: [SmoothTownScene],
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
