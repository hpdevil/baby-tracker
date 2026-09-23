import { ref, onBeforeUnmount } from 'vue'
import { showSuccessToast, showFailToast } from 'vant'
import { sleepApi } from '../api'

/**
 * 睡觉一键开 / 醒了一键关（只选手记 sleep_records），误触可短时撤销。
 */
export function useSleepQuick({ getActiveSleep, reload }) {
  const busy = ref(false)
  /** @type {import('vue').Ref<null | { kind: string, sleepId?: number, expires: number }>} */
  const pendingUndo = ref(null)
  let undoTimer = null

  function clearPendingUndo() {
    if (undoTimer) {
      clearTimeout(undoTimer)
      undoTimer = null
    }
    pendingUndo.value = null
  }

  function armUndo(payload, ms = 5000) {
    clearPendingUndo()
    const expires = Date.now() + ms
    pendingUndo.value = { ...payload, expires }
    undoTimer = setTimeout(() => {
      if (pendingUndo.value?.expires === expires) pendingUndo.value = null
      undoTimer = null
    }, ms)
  }

  async function startSleep() {
    if (busy.value) return
    if (getActiveSleep()?.id) {
      showSuccessToast('已经在睡觉了')
      return
    }
    busy.value = true
    try {
      const { data } = await sleepApi.start()
      showSuccessToast('开始睡觉')
      await reload()
      return data
    } catch (err) {
      showFailToast(err.message || '开始失败')
    } finally {
      busy.value = false
    }
  }

  async function endSleep() {
    if (busy.value) return
    const active = getActiveSleep()
    if (!active?.id) {
      showFailToast('当前没有在计时的睡眠')
      return
    }
    busy.value = true
    try {
      const { data: ended } = await sleepApi.end(active.id, { position: 'supine' })
      const mins = ended?.duration != null ? Number(ended.duration) : null
      if (mins != null && mins >= 16 * 60) {
        showSuccessToast(`醒了 · 计时约 ${Math.round(mins / 60)} 小时（跨夜已按天拆分统计）`)
      } else {
        showSuccessToast(mins != null && mins >= 0 ? `醒了 · 睡了约 ${mins} 分钟` : '已结束睡眠')
      }
      armUndo({ kind: 'end-sleep', sleepId: ended.id })
      await reload()
      return ended
    } catch (err) {
      showFailToast(err.message || '结束失败')
    } finally {
      busy.value = false
    }
  }

  /** 快捷钮：没在睡 → 开睡；在睡 → 醒了结束 */
  async function onSleepOrAwake() {
    if (pendingUndo.value && Date.now() < pendingUndo.value.expires) {
      return undoLast()
    }
    if (getActiveSleep()?.id) return endSleep()
    return startSleep()
  }

  async function undoLast() {
    const u = pendingUndo.value
    if (!u || busy.value) return
    busy.value = true
    clearPendingUndo()
    try {
      if (u.kind === 'end-sleep' && u.sleepId) {
        await sleepApi.reopen(u.sleepId)
        showSuccessToast('已撤销，继续计时')
      }
      await reload()
    } catch (err) {
      showFailToast(err.message || '撤销失败')
    } finally {
      busy.value = false
    }
  }

  onBeforeUnmount(clearPendingUndo)

  return {
    busy,
    pendingUndo,
    startSleep,
    endSleep,
    endSleepAndAwake: endSleep,
    onSleepOrAwake,
    undoLast,
    clearPendingUndo,
  }
}
