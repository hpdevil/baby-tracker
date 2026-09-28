<script setup>
import { ref, watch, computed } from 'vue'
import dayjs from 'dayjs'
import { useAuthStore } from '../stores/auth'
import {
  recordTimestampBounds,
  clampRecordTimestamp,
  formatRecordTimestamp,
  toLocalDate,
  parseLocalDateTime,
} from '../lib/recordTimestamp'

const props = defineProps({
  modelValue: { type: [Date, String, Number], required: true },
  label: { type: String, default: '时间' },
})
const emit = defineEmits(['update:modelValue'])

const auth = useAuthStore()
const showPicker = ref(false)
/** Vant DatePicker: ['YYYY','MM','DD'] */
const dateValue = ref([])
/** Vant TimePicker: ['HH','mm'] */
const timeValue = ref([])

const bounds = computed(() => recordTimestampBounds(auth.birthDate))

const display = computed(() => formatRecordTimestamp(props.modelValue))

function syncFromModel(value) {
  const t = dayjs(clampRecordTimestamp(toLocalDate(value), auth.birthDate))
  dateValue.value = [t.format('YYYY'), t.format('MM'), t.format('DD')]
  timeValue.value = [t.format('HH'), t.format('mm')]
}

watch(showPicker, (open) => {
  if (open) syncFromModel(props.modelValue)
})

function onConfirm() {
  const [y, mo, d] = dateValue.value
  const [h, mi] = timeValue.value
  if (!y || !mo || !d || h == null || mi == null) {
    showPicker.value = false
    return
  }
  // 用本地墙钟构造，避免无时区字符串在 WebView 被当成 UTC
  const next = parseLocalDateTime(
    `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')} ${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:00`
  )
  if (!next.isValid()) {
    showPicker.value = false
    return
  }
  emit('update:modelValue', clampRecordTimestamp(next.toDate(), auth.birthDate))
  showPicker.value = false
}
</script>

<template>
  <div>
    <label class="label-text record-sheet__label mb-0 block">{{ label }}</label>
    <button
      type="button"
      class="record-datetime-btn w-full btn-chip rounded-xl font-bold text-cocoa"
      @click="showPicker = true"
    >
      {{ display }}
    </button>

    <van-popup
      v-model:show="showPicker"
      position="bottom"
      round
      teleport="body"
      :z-index="3200"
      :lock-scroll="true"
    >
      <van-picker-group
        title="选择日期时间"
        :tabs="['日期', '时间']"
        next-step-text="选择时间"
        @confirm="onConfirm"
        @cancel="showPicker = false"
      >
        <van-date-picker
          v-model="dateValue"
          :min-date="bounds.min"
          :max-date="bounds.max"
        />
        <van-time-picker v-model="timeValue" />
      </van-picker-group>
    </van-popup>
  </div>
</template>

<style scoped>
.record-datetime-btn {
  padding: 0.55rem 0.75rem;
  font-size: 0.875rem;
  min-height: 2.35rem;
}
</style>
