<script setup>
import { ref, watch, nextTick } from 'vue'
import { showSuccessToast, showFailToast } from 'vant'
import { diaperApi } from '../api'
import RecordDateTimeField from './RecordDateTimeField.vue'
import RecordSheet from './RecordSheet.vue'
import { saveSuccessMessage, toLocalDate, formatRecordTimestampForApi } from '../lib/recordTimestamp'
import { useEditSession } from '../composables/useEditSession'

const props = defineProps({
  show: Boolean,
  editId: { type: [Number, String], default: null },
  editRecord: { type: Object, default: null },
})
const emit = defineEmits(['update:show', 'saved'])

const form = ref({ type: 'pee', color: '', texture: '', remark: '', timestamp: new Date() })
const submitting = ref(false)
const { isEditSession, captureEditSession, resolveEditId } = useEditSession(props)
const isEdit = isEditSession

const types = [
  { key: 'pee', label: '小便' },
  { key: 'poop', label: '大便' },
  { key: 'both', label: '都有' },
]

const colorHints = ['黄色', '绿色', '棕色', '黑色', '带血']
const textureHints = ['稀', '糊状', '正常', '偏硬', '水样']

function resetForm() {
  captureEditSession(props.editRecord)
  if (props.editRecord) {
    const r = props.editRecord
    form.value = {
      type: r.type || 'pee',
      color: r.color || '',
      texture: r.texture || '',
      remark: r.remark || '',
      timestamp: toLocalDate(r.timestamp),
    }
  } else {
    form.value = { type: 'pee', color: '', texture: '', remark: '', timestamp: new Date() }
  }
}

watch(
  () => [props.show, props.editRecord?.id ?? null],
  ([show]) => {
    if (show) resetForm()
  }
)

async function submit() {
  if (submitting.value) return
  submitting.value = true
  const editId = resolveEditId()
  try {
    const payload = {
      type: form.value.type,
      timestamp: formatRecordTimestampForApi(form.value.timestamp),
      color: form.value.color || null,
      texture: form.value.texture || null,
      remark: form.value.remark || null,
    }
    const { data } = editId
      ? await diaperApi.update(editId, payload)
      : await diaperApi.create(payload)
    showSuccessToast(saveSuccessMessage(form.value.timestamp, !!editId))
    emit('saved', data)
    await nextTick()
    emit('update:show', false)
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <RecordSheet
    :show="show"
    :title="isEdit ? '编辑尿布' : '换尿布'"
    :submitting="submitting"
    :submit-label="isEdit ? '保存修改' : '保存记录'"
    @update:show="emit('update:show', $event)"
    @submit="submit"
  >
    <div class="record-sheet__section">
      <label class="label-text record-sheet__label">类型</label>
      <div class="grid grid-cols-3 gap-2">
        <button
          v-for="t in types"
          :key="t.key"
          type="button"
          class="py-4 rounded-xl text-base font-bold btn-chip text-btn-diaper-text min-h-14"
          :class="{ 'btn-chip--active': form.type === t.key }"
          @click="form.type = t.key"
        >
          {{ t.label }}
        </button>
      </div>
    </div>

    <div class="record-sheet__section">
      <RecordDateTimeField v-model="form.timestamp" />
    </div>

    <div v-if="form.type !== 'pee'" class="record-sheet__section">
      <label class="label-text record-sheet__label">颜色</label>
      <div class="record-sheet__chips">
        <button
          v-for="c in colorHints"
          :key="c"
          type="button"
          class="px-4 py-2.5 rounded-xl text-sm font-bold btn-chip min-h-10"
          :class="{ 'btn-chip--active': form.color === c }"
          @click="form.color = c"
        >
          {{ c }}
        </button>
      </div>
    </div>

    <div v-if="form.type !== 'pee'" class="record-sheet__section">
      <label class="label-text record-sheet__label">性状</label>
      <div class="record-sheet__chips">
        <button
          v-for="t in textureHints"
          :key="t"
          type="button"
          class="px-4 py-2.5 rounded-xl text-sm font-bold btn-chip min-h-10"
          :class="{ 'btn-chip--active': form.texture === t }"
          @click="form.texture = t"
        >
          {{ t }}
        </button>
      </div>
    </div>
  </RecordSheet>
</template>
