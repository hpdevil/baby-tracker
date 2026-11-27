/**
 * Capacitor APK：避免内容画进系统状态栏（并保证顶栏按钮可点）。
 * 新版安卓 edge-to-edge 下 setOverlaysWebView(false) 常常无效，
 * 因此原生环境一律用 CSS 强制顶部留白。
 */

function nativePlatform() {
  const Cap = typeof window !== 'undefined' ? window.Capacitor : null
  if (!Cap?.isNativePlatform?.()) return null
  return Cap.getPlatform?.() || 'native'
}

/** 同步写入留白，尽量赶在首屏前 */
export function applyNativeSafePad() {
  const platform = nativePlatform()
  if (!platform) return

  const root = document.documentElement
  root.classList.add('is-native')

  // 状态栏高度因机型差异大，安卓取偏大值，避免按钮落在不可点区域
  const padPx = platform === 'android' ? 40 : platform === 'ios' ? 0 : 28
  if (padPx > 0) {
    root.style.setProperty('--safe-top-pad', `${padPx}px`)
  }
}

export async function setupNativeChrome() {
  applyNativeSafePad()

  const Cap = typeof window !== 'undefined' ? window.Capacitor : null
  if (!Cap?.isNativePlatform?.()) return

  const root = document.documentElement
  try {
    const StatusBar = Cap.Plugins?.StatusBar
    // 保持 overlay，靠 --safe-top 把可点内容顶下去
    if (StatusBar?.setOverlaysWebView) {
      await StatusBar.setOverlaysWebView({ overlay: true })
    }
    if (StatusBar?.setBackgroundColor) {
      const bg =
        getComputedStyle(root).getPropertyValue('--app-bg').trim() || '#FDFBF7'
      await StatusBar.setBackgroundColor({ color: bg })
    }
    if (StatusBar?.setStyle) {
      const dark =
        root.classList.contains('dark') || root.classList.contains('theme-black')
      await StatusBar.setStyle({ style: dark ? 'LIGHT' : 'DARK' })
    }
  } catch (err) {
    console.warn('[nativeChrome] StatusBar', err)
  }
}
