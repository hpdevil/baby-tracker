<script setup>
import { ref, watch, computed } from 'vue'
import dayjs from 'dayjs'
import { useAuthStore } from '../stores/auth'
import {
  recordTimestampBounds,
  clampRecordTimestamp,
  formatRecordTimestamp,
} from '../lib/recordTimestamp'

const props = defineProps({
  modelValue: { type: [Date, String, Number], required: true },
  label: { type: String, default: '时间' },
})
const emit = defineEmits(['update:modelValue'])

const auth = useAuthStore()
const showPicker = ref(false)
const pickerValue = ref([])

const bounds = computed(() => recordTimestampBounds(auth.birthDate))

const display = computed(() => formatRecordTimestamp(props.modelValue))

function toPickerColumns(value) {
  const t = dayjs(clampRecordTimestamp(value, auth.birthDate))
  return [
    t.format('YYYY'),
    t.format('MM'),
    t.format('DD'),
    t.format('HH'),
    t.format('mm'),
  ]
}

watch(showPicker, (open) => {
  if (open) pickerValue.value = toPickerColumns(props.modelValue)
})

function onConfirm({ selectedValues }) {
  const [y, mo, d, h, mi] = selectedValues
  const next = dayjs(`${y}-${mo}-${d} ${h}:${mi}:00`)
  emit('update:modelValue', clampRecordTimestamp(next.toDate(), auth.birthDate))
  showPicker.value = false
}
</script>

<template>
  <div>
    <label class="label-text mb-2 block">
      {{ label }}
      <span class="text-muted font-semibold ml-1">· 可补录历史</span>
    </label>
    <button
      type="button"
      class="w-full py-3 px-4 btn-chip rounded-xl text-lg font-bold text-cocoa"
      @click="showPicker = true"
    >
      {{ display }}
    </button>

    <van-popup v-model:show="showPicker" position="bottom" round>
      <van-date-picker
        v-model="pickerValue"
        title="选择日期时间"
        :min-date="bounds.min"
        :max-date="bounds.max"
        :columns-type="['year', 'month', 'day', 'hour', 'minute']"
        @confirm="onConfirm"
        @cancel="showPicker = false"
      />
    </van-popup>
  </div>
</template>
