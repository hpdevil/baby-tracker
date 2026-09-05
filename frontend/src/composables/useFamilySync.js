import { onMounted, onUnmounted, unref } from 'vue'

/**
 * 家人多端共用时：前台轮询 + 切回页面时刷新。
 * @param {() => void | Promise<void>} refresh
 * @param {{ intervalMs?: number, paused?: import('vue').Ref<boolean> | (() => boolean) }} [options]
 */
export function useFamilySync(refresh, options = {}) {
  const intervalMs = options.intervalMs ?? 15000
  let timer = null
  let inFlight = false

  function isPaused() {
    const p = options.paused
    if (p == null) return false
    if (typeof p === 'function') return !!p()
    return !!unref(p)
  }

  async function run() {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    if (isPaused()) return
    if (inFlight) return
    inFlight = true
    try {
      await refresh()
    } catch (err) {
      console.error(err)
    } finally {
      inFlight = false
    }
  }

  function onVisible() {
    if (document.visibilityState === 'visible') run()
  }

  function onFocus() {
    run()
  }

  onMounted(() => {
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pageshow', onVisible)
    window.addEventListener('focus', onFocus)
    timer = setInterval(run, intervalMs)
  })

  onUnmounted(() => {
    if (timer) clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('pageshow', onVisible)
    window.removeEventListener('focus', onFocus)
  })

  return { syncNow: run }
}
