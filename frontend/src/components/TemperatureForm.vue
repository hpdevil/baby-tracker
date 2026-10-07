<script setup>
import { ref, watch, nextTick } from 'vue'
import { showSuccessToast, showFailToast } from 'vant'
import { temperatureApi } from '../api'
import { tempStatus } from '../data/guidance'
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

const form = ref({ value: '36.5', ambient: '', method: 'armpit', remark: '', timestamp: new Date() })
const submitting = ref(false)
const { isEditSession, captureEditSession, resolveEditId } = useEditSession(props)
const isEdit = isEditSession

const methods = [
  { key: 'armpit', label: '腋下' },
  { key: 'ear', label: '耳温' },
  { key: 'forehead', label: '额温' },
]

function resetForm() {
  captureEditSession(props.editRecord)
  if (props.editRecord) {
    const r = props.editRecord
    form.value = {
      value: r.value != null ? String(r.value) : '36.5',
      ambient: r.ambient != null ? String(r.ambient) : '',
      method: r.method || 'armpit',
      remark: r.remark || '',
      timestamp: toLocalDate(r.timestamp),
    }
  } else {
    form.value = { value: '36.5', ambient: '', method: 'armpit', remark: '', timestamp: new Date() }
  }
}

watch(
  () => [props.show, props.editRecord?.id ?? null],
  ([show]) => {
    if (show) resetForm()
  }
)

const previewStatus = () => tempStatus(Number(form.value.value))

function bumpTemp(delta) {
  const cur = Number(form.value.value)
  const base = Number.isFinite(cur) ? cur : 36.5
  form.value.value = String(Math.min(42, Math.max(34, base + delta)).toFixed(1))
}

function bumpAmbient(delta) {
  const cur = form.value.ambient === '' ? 26 : Number(form.value.ambient)
  const next = Math.min(45, Math.max(5, (Number.isFinite(cur) ? cur : 26) + delta))
  form.value.ambient = next.toFixed(1)
}

async function submit() {
  if (submitting.value) return
  const v = Number(form.value.value)
  if (Number.isNaN(v) || v < 34 || v > 42) {
    showFailToast('请输入有效体温 34-42°C')
    return
  }
  let ambient = null
  if (String(form.value.ambient).trim() !== '') {
    ambient = Number(form.value.ambient)
    if (Number.isNaN(ambient) || ambient < 5 || ambient > 45) {
      showFailToast('环境温度请填 5-45°C，或不填')
      return
    }
  }
  submitting.value = true
  const editId = resolveEditId()
  try {
    const payload = {
      value: v,
      ambient,
      method: form.value.method,
      timestamp: formatRecordTimestampForApi(form.value.timestamp),
      remark: form.value.remark || null,
    }
    const { data } = editId
      ? await temperatureApi.update(editId, payload)
      : await temperatureApi.create(payload)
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
    :title="isEdit ? '编辑体温' : '体温记录'"
    :submitting="submitting"
    :submit-label="isEdit ? '保存修改' : '保存记录'"
    @update:show="emit('update:show', $event)"
    @submit="submit"
  >
    <div class="record-sheet__section">
      <label class="label-text record-sheet__label">体温 °C</label>
      <div class="flex items-center gap-3">
        <button type="button" class="record-sheet__step btn-chip" @click="bumpTemp(-0.1)">−</button>
        <input v-model="form.value" type="number" step="0.1" class="record-sheet__num flex-1" />
        <button type="button" class="record-sheet__step btn-chip" @click="bumpTemp(0.1)">+</button>
      </div>
      <p
        v-if="previewStatus()"
        class="text-center text-xs font-bold mt-2"
        :class="{
          'text-status-safe': previewStatus()?.color === 'safe',
          'text-status-warn': previewStatus()?.color === 'warn',
          'text-status-alert': previewStatus()?.color === 'alert',
        }"
      >
        {{ previewStatus()?.label }}
      </p>
    </div>

    <div class="record-sheet__section">
      <label class="label-text record-sheet__label">环境温度 °C（可选）</label>
      <div class="flex items-center gap-3">
        <button type="button" class="record-sheet__step btn-chip" @click="bumpAmbient(-0.5)">−</button>
        <input
          v-model="form.ambient"
          type="number"
          step="0.5"
          placeholder="不填"
          class="record-sheet__num flex-1"
        />
        <button type="button" class="record-sheet__step btn-chip" @click="bumpAmbient(0.5)">+</button>
      </div>
    </div>

    <div class="record-sheet__section">
      <label class="label-text record-sheet__label">测量方式</label>
      <div class="grid grid-cols-3 gap-2">
        <button
          v-for="m in methods"
          :key="m.key"
          type="button"
          class="py-3 rounded-xl text-sm font-bold btn-chip min-h-12"
          :class="{ 'btn-chip--active': form.method === m.key }"
          @click="form.method = m.key"
        >
          {{ m.label }}
        </button>
      </div>
    </div>

    <div class="record-sheet__section">
      <RecordDateTimeField v-model="form.timestamp" />
    </div>
  </RecordSheet>
</template>
