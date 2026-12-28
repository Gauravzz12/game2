// Native bridge — Capacitor when on Android, no-op on web.
// Keeps native calls out of game components (same pattern as Idle Slapper).
import { Capacitor } from '@capacitor/core'

export const isNative = () => Capacitor.isNativePlatform()
export const platform = () => Capacitor.getPlatform()

export async function lockLandscapeOrientation() {
  try {
    if (isNative() && Capacitor.isPluginAvailable?.('ScreenOrientation')) {
      const plugin = Capacitor.Plugins?.ScreenOrientation
      if (plugin?.lock) {
        await plugin.lock({ orientation: 'landscape' })
        return true
      }
    }
  } catch {}
  try {
    const orientation = window.screen?.orientation
    if (orientation && typeof orientation.lock === 'function') {
      await orientation.lock('landscape')
      return true
    }
  } catch {}
  return false
}

export async function initNative() {
  await lockLandscapeOrientation()
  if (!isNative()) return
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar')
    await StatusBar.setStyle({ style: Style.Dark })
    await StatusBar.setOverlaysWebView({ overlay: true })
  } catch {}
  try {
    const { SplashScreen } = await import('@capacitor/splash-screen')
    await SplashScreen.hide()
  } catch {}
  try {
    const { App } = await import('@capacitor/app')
    App.addListener('backButton', () => {
      window.dispatchEvent(new CustomEvent('game2:back'))
    })
  } catch {}
}
