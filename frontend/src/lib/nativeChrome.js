/**
 * Capacitor APK：避免 WebView 内容画进系统状态栏。
 * 优先关掉 overlay；失败则用 CSS 变量兜底顶部留白。
 */
export async function setupNativeChrome() {
  const Cap = typeof window !== 'undefined' ? window.Capacitor : null
  if (!Cap?.isNativePlatform?.()) return

  document.documentElement.classList.add('is-native')

  try {
    const StatusBar = Cap.Plugins?.StatusBar
    if (StatusBar?.setOverlaysWebView) {
      await StatusBar.setOverlaysWebView({ overlay: false })
    }
    if (StatusBar?.setBackgroundColor) {
      const bg =
        getComputedStyle(document.documentElement).getPropertyValue('--app-bg').trim() || '#FDFBF7'
      await StatusBar.setBackgroundColor({ color: bg })
    }
    if (StatusBar?.setStyle) {
      const dark =
        document.documentElement.classList.contains('dark') ||
        document.documentElement.classList.contains('theme-black')
      await StatusBar.setStyle({ style: dark ? 'LIGHT' : 'DARK' })
    }
    return
  } catch (err) {
    console.warn('[nativeChrome] StatusBar', err)
  }

  // overlay 关不掉（或插件不可用）时，强制给顶栏留出约状态栏高度
  document.documentElement.style.setProperty('--safe-top-pad', '28px')
}
