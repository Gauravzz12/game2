// Native bridge — Capacitor when on Android, no-op on web.
// Keeps native calls out of game components (same pattern as Idle Slapper).
import { Capacitor } from '@capacitor/core'

export const isNative = () => Capacitor.isNativePlatform()
export const platform = () => Capacitor.getPlatform()

// Native Android portrait locking is enforced by android:screenOrientation="sensorPortrait"
// in android/app/src/main/AndroidManifest.xml. On the web, Screen Orientation API lock()
// only succeeds in supported contexts (e.g. fullscreen / installed PWA) and rejects elsewhere.
export async function lockPortraitOrientation() {
  try {
    const orientation = window.screen?.orientation
    if (orientation && typeof orientation.lock === 'function') {
      await orientation.lock('portrait')
      return true
    }
  } catch {
    // Expected on non-fullscreen browser tabs; RotatePrompt handles landscape viewports.
  }
  return false
}

export async function initNative() {
  await lockPortraitOrientation()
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
