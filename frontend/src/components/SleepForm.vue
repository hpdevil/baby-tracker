<script setup>
import { ref, watch, computed, onUnmounted } from 'vue'
import dayjs from 'dayjs'
import { showSuccessToast, showFailToast } from 'vant'
import { sleepApi } from '../api'
import GuidanceHint from './GuidanceHint.vue'
import { getSleepGuidance } from '../data/guidance'
import { useAuthStore } from '../stores/auth'
import { recordTimestampBounds, saveSuccessMessage } from '../lib/recordTimestamp'

const auth = useAuthStore()
const sleepGuide = computed(() => getSleepGuidance(auth.daysSinceBirth))
const datetimeBounds = computed(() => {
  const { minDayjs, maxDayjs } = recordTimestampBounds(auth.birthDate)
  return {
    min: minDayjs.format('YYYY-MM-DDTHH:mm'),
    max: maxDayjs.format('YYYY-MM-DDTHH:mm'),
  }
})

const props = defineProps({ show: Boolean, activeSleep: { type: Object, default: null } })
const emit = defineEmits(['update:show', 'saved', 'ended'])

const endPosition = ref('supine')
const mode = ref('timer')
const submitting = ref(false)
const elapsed = ref(0)
let tickInterval = null

const manual = ref({
  startTime: dayjs().subtract(1, 'hour').format('YYYY-MM-DDTHH:mm'),
  endTime: dayjs().format('YYYY-MM-DDTHH:mm'),
  position: 'supine',
})

const positions = [
  { key: 'supine', label: '仰卧' },
  { key: 'side', label: '侧卧' },
  { key: 'prone', label: '俯卧' },
]

watch(() => props.show, (v) => {
  if (v) {
    mode.value = props.activeSleep ? 'timer' : 'timer'
    if (props.activeSleep) startElapsedTick()
  } else {
    stopElapsedTick()
  }
})

watch(() => props.activeSleep, (v) => {
  if (v && props.show) startElapsedTick()
  else stopElapsedTick()
})

function startElapsedTick() {
  stopElapsedTick()
  if (!props.activeSleep) return
  updateElapsed()
  tickInterval = setInterval(updateElapsed, 1000)
}

function stopElapsedTick() {
  clearInterval(tickInterval)
  tickInterval = null
}

function updateElapsed() {
  if (!props.activeSleep) return
  elapsed.value = dayjs().diff(dayjs(props.activeSleep.start_time), 'second')
}

const elapsedDisplay = computed(() => {
  const s = props.activeSleep ? elapsed.value : 0
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
})

async function startSleep() {
  submitting.value = true
  try {
    const { data } = await sleepApi.start()
    showSuccessToast('开始计时')
    emit('saved', data)
    startElapsedTick()
  } catch (err) {
    showFailToast(err.message || '启动失败')
  } finally {
    submitting.value = false
  }
}

async function endSleep() {
  if (!props.activeSleep) return
  submitting.value = true
  try {
    const { data } = await sleepApi.end(props.activeSleep.id, { position: endPosition.value })
    showSuccessToast('睡眠记录已保存')
    emit('update:show', false)
    emit('ended', data)
  } catch (err) {
    showFailToast(err.message || '结束失败')
  } finally {
    submitting.value = false
  }
}

async function submitManual() {
  const start = dayjs(manual.value.startTime)
  const end = dayjs(manual.value.endTime)
  const { minDayjs, maxDayjs } = recordTimestampBounds(auth.birthDate)
  if (!start.isValid() || !end.isValid()) {
    showFailToast('请填写有效时间')
    return
  }
  if (end.isBefore(start)) {
    showFailToast('结束时间须晚于开始时间')
    return
  }
  if (start.isBefore(minDayjs) || end.isAfter(maxDayjs)) {
    showFailToast('请在生日或近90天内补录，不可选未来')
    return
  }
  submitting.value = true
  try {
    const { data } = await sleepApi.create({
      startTime: start.format('YYYY-MM-DD HH:mm:ss'),
      endTime: end.format('YYYY-MM-DD HH:mm:ss'),
      position: manual.value.position,
    })
    showSuccessToast(saveSuccessMessage(start.toDate()))
    emit('update:show', false)
    emit('saved', data)
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    submitting.value = false
  }
}

onUnmounted(stopElapsedTick)
</script>

<template>
  <van-popup :show="show" position="bottom" round :style="{ maxHeight: '80vh' }" @update:show="emit('update:show', $event)">
    <div class="p-5 pb-8 safe-bottom bg-warm">
      <h2 class="text-lg font-bold text-center mb-2 text-cocoa">记录睡眠</h2>
      <GuidanceHint :text="sleepGuide.hint" source="AAP 安全睡眠" class="mb-4" />

      <div class="flex gap-2 mb-5">
        <button
          type="button"
          class="flex-1 py-2.5 rounded-xl text-sm font-bold btn-chip text-btn-sleep-text"
          :class="{ 'btn-chip--active': mode === 'timer' }"
          @click="mode = 'timer'"
        >
          计时器
        </button>
        <button
          type="button"
          class="flex-1 py-2.5 rounded-xl text-sm font-bold btn-chip text-btn-sleep-text"
          :class="{ 'btn-chip--active': mode === 'manual' }"
          @click="mode = 'manual'"
        >
          手动输入
        </button>
      </div>

      <div v-if="mode === 'timer'" class="card p-6 text-center">
        <div v-if="activeSleep" class="text-5xl font-bold text-btn-sleep-text tracking-wider mb-2 tabular-nums">
          {{ elapsedDisplay }}
        </div>
        <div v-else class="text-cocoa-secondary text-sm font-semibold mb-4 py-8">点击下方开始睡眠计时</div>

        <p v-if="activeSleep" class="text-xs font-semibold text-cocoa-secondary mb-3">
          开始于 {{ dayjs(activeSleep.start_time).format('HH:mm') }}
        </p>

        <div v-if="activeSleep" class="mb-4">
          <label class="label-text mb-2 block">睡姿</label>
          <div class="flex gap-2">
            <button
              v-for="p in positions"
              :key="p.key"
              type="button"
              class="flex-1 py-2 rounded-xl text-xs font-bold btn-chip"
              :class="{ 'btn-chip--active': endPosition === p.key }"
              @click="endPosition = p.key"
            >
              {{ p.label }}
            </button>
          </div>
        </div>

        <van-button
          v-if="!activeSleep"
          type="primary"
          block
          round
          size="large"
          :loading="submitting"
          class="!h-13"
          @click="startSleep"
        >
          开始睡觉
        </van-button>
        <van-button
          v-else
          block
          round
          size="large"
          :loading="submitting"
          class="!h-13 !font-bold"
          @click="endSleep"
        >
          醒了，结束计时
        </van-button>
      </div>

      <div v-else class="space-y-4">
        <p class="text-xs font-semibold text-muted -mt-1">可补录历史睡眠（生日或近90天内，不可未来）</p>
        <div>
          <label class="label-text mb-1 block">开始时间</label>
          <input
            v-model="manual.startTime"
            type="datetime-local"
            :min="datetimeBounds.min"
            :max="datetimeBounds.max"
            class="w-full py-3 px-3 rounded-xl border border-border-soft bg-surface text-sm font-semibold text-cocoa"
          />
        </div>
        <div>
          <label class="label-text mb-1 block">结束时间</label>
          <input
            v-model="manual.endTime"
            type="datetime-local"
            :min="datetimeBounds.min"
            :max="datetimeBounds.max"
            class="w-full py-3 px-3 rounded-xl border border-border-soft bg-surface text-sm font-semibold text-cocoa"
          />
        </div>
        <div>
          <label class="label-text mb-2 block">睡姿</label>
          <div class="flex gap-2">
            <button
              v-for="p in positions"
              :key="p.key"
              type="button"
              class="flex-1 py-2 rounded-xl text-xs font-bold btn-chip"
              :class="{ 'btn-chip--active': manual.position === p.key }"
              @click="manual.position = p.key"
            >
              {{ p.label }}
            </button>
          </div>
        </div>
        <van-button type="primary" block round size="large" :loading="submitting" class="!h-13 !font-bold" @click="submitManual">
          保存记录
        </van-button>
      </div>
    </div>
  </van-popup>
</template>
