import { ref, computed } from 'vue'

/**
 * 打开表单时固化编辑 id。
 * 提交时不要再读 props.editRecord：父级关弹层时可能先清空它，
 * 导致第一次「保存修改」变成新建或请求失败。
 */
export function useEditSession() {
  const sessionId = ref(null)

  function captureEditSession(editRecord) {
    const id = editRecord?.id
    sessionId.value = id != null && id !== '' ? id : null
  }

  function clearEditSession() {
    sessionId.value = null
  }

  const isEditSession = computed(() => sessionId.value != null)

  return { sessionId, isEditSession, captureEditSession, clearEditSession }
}
