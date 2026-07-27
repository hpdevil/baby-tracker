<script setup>
import { ref, watch, computed } from 'vue'
import dayjs from 'dayjs'
import { showSuccessToast, showFailToast } from 'vant'
import { temperatureApi } from '../api'
import { getTempGuidance, tempStatus } from '../data/guidance'
import GuidanceHint from './GuidanceHint.vue'

const props = defineProps({
  show: Boolean,
  editRecord: { type: Object, default: null },
})
const emit = defineEmits(['update:show', 'saved'])

const form = ref({ value: '36.5', method: 'armpit', remark: '', timestamp: new Date() })
const showTimePicker = ref(false)
const pickerValue = ref(['08', '00'])
const submitting = ref(false)
const isEdit = computed(() => !!props.editRecord?.id)

const methods = [
  { key: 'armpit', label: '腋下' },
  { key: 'ear', label: '耳温' },
  { key: 'forehead', label: '额温' },
]

const tempGuide = getTempGuidance()

watch(() => props.show, (v) => {
  if (!v) return
  if (props.editRecord) {
    const r = props.editRecord
    const ts = dayjs(r.timestamp)
    form.value = {
      value: r.value != null ? String(r.value) : '36.5',
      method: r.method || 'armpit',
      remark: r.remark || '',
      timestamp: ts.toDate(),
    }
    pickerValue.value = [ts.format('HH'), ts.format('mm')]
  } else {
    const now = new Date()
    form.value = { value: '36.5', method: 'armpit', remark: '', timestamp: now }
    pickerValue.value = [String(now.getHours()).padStart(2, '0'), String(now.getMinutes()).padStart(2, '0')]
  }
})

function onTimeConfirm({ selectedValues }) {
  const [h, m] = selectedValues
  form.value.timestamp = dayjs(form.value.timestamp).hour(+h).minute(+m).second(0).toDate()
  showTimePicker.value = false
}

const previewStatus = () => tempStatus(Number(form.value.value))

async function submit() {
  const v = Number(form.value.value)
  if (Number.isNaN(v) || v < 34 || v > 42) {
    showFailToast('请输入有效体温 34-42°C')
    return
  }
  submitting.value = true
  try {
    const { data } = isEdit.value
      ? await temperatureApi.update(props.editRecord.id, {
          value: v,
          method: form.value.method,
          timestamp: dayjs(form.value.timestamp).format('YYYY-MM-DD HH:mm:ss'),
          remark: form.value.remark || null,
        })
      : await temperatureApi.create({
          value: v,
          method: form.value.method,
          timestamp: dayjs(form.value.timestamp).format('YYYY-MM-DD HH:mm:ss'),
          remark: form.value.remark || null,
        })
    showSuccessToast(isEdit.value ? '已更新' : '记录成功')
    emit('update:show', false)
    emit('saved', data)
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <van-popup :show="show" position="bottom" round :style="{ maxHeight: '85vh' }" @update:show="emit('update:show', $event)">
    <div class="p-5 pb-8 safe-bottom bg-warm">
      <h2 class="text-lg font-bold text-center mb-2 text-cocoa">{{ isEdit ? '编辑体温' : '体温记录' }}</h2>
      <GuidanceHint :text="tempGuide.hint" source="参考标准" class="mb-4" />

      <div class="mb-4">
        <label class="label-text mb-2 block">体温 °C</label>
        <div class="flex items-center gap-3">
          <button type="button" class="w-12 h-12 rounded-xl btn-chip text-xl font-bold" @click="form.value = String(Math.max(34, Number(form.value) - 0.1).toFixed(1))">−</button>
          <input
            v-model="form.value"
            type="number"
            step="0.1"
            class="flex-1 text-center text-3xl font-bold py-4 rounded-2xl border-2 border-border-soft bg-surface text-cocoa tabular-nums"
          />
          <button type="button" class="w-12 h-12 rounded-xl btn-chip text-xl font-bold" @click="form.value = String(Math.min(42, Number(form.value) + 0.1).toFixed(1))">+</button>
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

      <div class="mb-4">
        <label class="label-text mb-2 block">测量方式</label>
        <div class="grid grid-cols-3 gap-2">
          <button
            v-for="m in methods"
            :key="m.key"
            type="button"
            class="py-3 rounded-xl text-sm font-bold btn-chip"
            :class="{ 'btn-chip--active': form.method === m.key }"
            @click="form.method = m.key"
          >
            {{ m.label }}
          </button>
        </div>
      </div>

      <div class="mb-4">
        <label class="label-text mb-2 block">时间</label>
        <button type="button" class="w-full py-3 btn-chip rounded-xl text-lg font-bold text-cocoa" @click="showTimePicker = true">
          {{ dayjs(form.timestamp).format('HH:mm') }}
        </button>
      </div>

      <van-button type="primary" block round size="large" :loading="submitting" class="!h-13 !font-bold" @click="submit">
        {{ isEdit ? '保存修改' : '保存记录' }}
      </van-button>
    </div>

    <van-popup v-model:show="showTimePicker" position="bottom" round>
      <van-time-picker v-model="pickerValue" title="选择时间" @confirm="onTimeConfirm" @cancel="showTimePicker = false" />
    </van-popup>
  </van-popup>
</template>
