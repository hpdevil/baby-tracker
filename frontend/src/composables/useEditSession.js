import { ref, computed } from 'vue'

/**
 * 打开表单时固化编辑 id。
 * 优先使用父组件传入的 editId（关层前不会清），避免第一次保存变成新建。
 */
export function useEditSession(props) {
  const sessionId = ref(null)

  function captureEditSession(editRecord) {
    const fromProp = props?.editId
    if (fromProp != null && fromProp !== '') {
      sessionId.value = fromProp
      return
    }
    const id = editRecord?.id
    sessionId.value = id != null && id !== '' ? id : null
  }

  function clearEditSession() {
    sessionId.value = null
  }

  /** 提交时：父级 editId > 会话缓存 */
  function resolveEditId() {
    if (props?.editId != null && props.editId !== '') return props.editId
    return sessionId.value
  }

  const isEditSession = computed(
    () => (props?.editId != null && props.editId !== '') || sessionId.value != null
  )

  return { sessionId, isEditSession, captureEditSession, clearEditSession, resolveEditId }
}
