import { ref, onBeforeUnmount } from 'vue'
import { showSuccessToast, showFailToast } from 'vant'
import { sleepApi, awakeApi } from '../api'

/**
 * 睡觉一键开 / 醒了一键关（结束手记 + 记清醒），误触可用短时撤销。
 */
export function useSleepQuick({ getActiveSleep, reload }) {
  const busy = ref(false)
  /** @type {import('vue').Ref<null | { kind: string, sleepId?: number, awakeId?: number, expires: number }>} */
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

  async function endSleepAndAwake() {
    if (busy.value) return
    const active = getActiveSleep()
    if (!active?.id) {
      return markAwakeOnly()
    }
    busy.value = true
    try {
      const { data: ended } = await sleepApi.end(active.id, { position: 'supine' })
      let awakeId = null
      try {
        const { data: awake } = await awakeApi.create()
        awakeId = awake?.id ?? null
      } catch {
        /* 清醒标记失败仍保留已结束的睡眠 */
      }
      const mins = ended?.duration != null ? Number(ended.duration) : null
      showSuccessToast(mins != null && mins >= 0 ? `醒了 · 睡了约 ${mins} 分钟` : '已结束睡眠')
      armUndo({ kind: 'end-sleep', sleepId: ended.id, awakeId })
      await reload()
      return ended
    } catch (err) {
      showFailToast(err.message || '结束失败')
    } finally {
      busy.value = false
    }
  }

  async function markAwakeOnly() {
    if (busy.value) return
    busy.value = true
    try {
      const { data } = await awakeApi.create()
      showSuccessToast('已标记醒了')
      armUndo({ kind: 'awake', awakeId: data?.id })
      await reload()
      return data
    } catch (err) {
      showFailToast(err.message || '记录失败')
    } finally {
      busy.value = false
    }
  }

  /** 快捷钮：没在睡 → 开睡；在睡 → 醒了结束 */
  async function onSleepOrAwake() {
    if (pendingUndo.value && Date.now() < pendingUndo.value.expires) {
      return undoLast()
    }
    if (getActiveSleep()?.id) return endSleepAndAwake()
    return startSleep()
  }

  async function undoLast() {
    const u = pendingUndo.value
    if (!u || busy.value) return
    busy.value = true
    clearPendingUndo()
    try {
      if (u.kind === 'end-sleep' && u.sleepId) {
        if (u.awakeId) {
          try {
            await awakeApi.remove(u.awakeId)
          } catch {
            /* ignore */
          }
        }
        await sleepApi.reopen(u.sleepId)
        showSuccessToast('已撤销，继续计时')
      } else if (u.kind === 'awake' && u.awakeId) {
        await awakeApi.remove(u.awakeId)
        showSuccessToast('已撤销醒了')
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
    endSleepAndAwake,
    markAwakeOnly,
    onSleepOrAwake,
    undoLast,
    clearPendingUndo,
  }
}
