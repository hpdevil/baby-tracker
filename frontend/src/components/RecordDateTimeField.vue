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
/** Vant DatePicker: ['YYYY','MM','DD'] */
const dateValue = ref([])
/** Vant TimePicker: ['HH','mm'] */
const timeValue = ref([])

const bounds = computed(() => recordTimestampBounds(auth.birthDate))

const display = computed(() => formatRecordTimestamp(props.modelValue))

function syncFromModel(value) {
  const t = dayjs(clampRecordTimestamp(value, auth.birthDate))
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
