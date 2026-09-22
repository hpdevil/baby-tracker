import { onMounted, onUnmounted, unref } from 'vue'

/**
 * 家人多端共用时：前台轮询 + 切回页面时刷新。
 * @param {() => void | Promise<void>} refresh
 * @param {{ intervalMs?: number, paused?: import('vue').Ref<boolean> | (() => boolean), focusDebounceMs?: number }} [options]
 */
export function useFamilySync(refresh, options = {}) {
  const intervalMs = options.intervalMs ?? 15000
  const focusDebounceMs = options.focusDebounceMs ?? 4000
  let timer = null
  let inFlight = false
  let lastRunAt = 0

  function isPaused() {
    const p = options.paused
    if (p == null) return false
    if (typeof p === 'function') return !!p()
    return !!unref(p)
  }

  async function run(force = false) {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    if (isPaused()) return
    if (inFlight) return
    const now = Date.now()
    if (!force && now - lastRunAt < Math.min(2000, intervalMs / 4)) return
    inFlight = true
    lastRunAt = now
    try {
      await refresh()
    } catch (err) {
      console.error(err)
    } finally {
      inFlight = false
    }
  }

  function onVisible() {
    if (document.visibilityState === 'visible') run(true)
  }

  function onFocus() {
    if (Date.now() - lastRunAt < focusDebounceMs) return
    run()
  }

  onMounted(() => {
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pageshow', onVisible)
    window.addEventListener('focus', onFocus)
    timer = setInterval(() => run(), intervalMs)
  })

  onUnmounted(() => {
    if (timer) clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('pageshow', onVisible)
    window.removeEventListener('focus', onFocus)
  })

  return { syncNow: () => run(true) }
}
