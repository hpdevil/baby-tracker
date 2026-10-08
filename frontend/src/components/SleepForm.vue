<script setup>
import { ref, watch, computed, onUnmounted, nextTick } from 'vue'
import dayjs from 'dayjs'
import { showSuccessToast, showFailToast } from 'vant'
import { sleepApi } from '../api'
import { useAuthStore } from '../stores/auth'
import { recordTimestampBounds, saveSuccessMessage, parseLocalDateTime } from '../lib/recordTimestamp'
import { useEditSession } from '../composables/useEditSession'
import RecordSheet from './RecordSheet.vue'

const auth = useAuthStore()
const datetimeBounds = computed(() => {
  const { minDayjs, maxDayjs } = recordTimestampBounds(auth.birthDate)
  return {
    min: minDayjs.format('YYYY-MM-DDTHH:mm'),
    max: maxDayjs.format('YYYY-MM-DDTHH:mm'),
  }
})

const props = defineProps({
  show: Boolean,
  activeSleep: { type: Object, default: null },
  /** timer | manual — 打开时默认页 */
  initialMode: { type: String, default: 'timer' },
  editId: { type: [Number, String], default: null },
  /** 时间线点进来的已结束睡眠 */
  editRecord: { type: Object, default: null },
})
const emit = defineEmits(['update:show', 'saved', 'ended'])

const endPosition = ref('supine')
const mode = ref('timer')
const submitting = ref(false)
const elapsed = ref(0)
let tickInterval = null

const { captureEditSession, resolveEditId, isEditSession } = useEditSession(props)
const isEdit = isEditSession

const DURATION_PRESETS = [15, 20, 30, 45, 60]
const durationMins = ref(30)
const endTimeLocal = ref(dayjs().format('YYYY-MM-DDTHH:mm'))
const manualPosition = ref('supine')
const showExactTimes = ref(false)

const manual = ref({
  startTime: dayjs().subtract(30, 'minute').format('YYYY-MM-DDTHH:mm'),
  endTime: dayjs().format('YYYY-MM-DDTHH:mm'),
  position: 'supine',
})

const positions = [
  { key: 'supine', label: '仰卧' },
  { key: 'side', label: '侧卧' },
  { key: 'prone', label: '俯卧' },
]

const sheetTitle = computed(() => (isEdit.value ? '编辑睡眠' : '记录睡眠'))

const durationLabel = computed(() => {
  const m = Number(durationMins.value) || 0
  if (m < 60) return `${m} 分钟`
  const h = Math.floor(m / 60)
  const rest = m % 60
  return rest ? `${h} 小时 ${rest} 分` : `${h} 小时`
})

const inferredStart = computed(() => {
  const end = parseLocalDateTime(endTimeLocal.value)
  if (!end.isValid()) return null
  return end.subtract(Number(durationMins.value) || 0, 'minute')
})

function loadEditRecord(r) {
  captureEditSession(r?.end_time ? r : null)
  const start = parseLocalDateTime(r.start_time || r.timestamp)
  const end = parseLocalDateTime(r.end_time)
  mode.value = 'manual'
  showExactTimes.value = true
  manualPosition.value = r.position || 'supine'
  if (start.isValid() && end.isValid()) {
    durationMins.value = Math.max(10, Math.min(120, end.diff(start, 'minute') || 30))
    endTimeLocal.value = end.format('YYYY-MM-DDTHH:mm')
    manual.value = {
      startTime: start.format('YYYY-MM-DDTHH:mm'),
      endTime: end.format('YYYY-MM-DDTHH:mm'),
      position: manualPosition.value,
    }
  }
}

watch(
  () => [props.show, props.editRecord?.id ?? null],
  ([show]) => {
    if (show) {
      const canEdit = !!(props.editRecord?.id && props.editRecord?.end_time)
      if (canEdit) {
        loadEditRecord(props.editRecord)
      } else {
        captureEditSession(null)
        const prefer =
          props.activeSleep?.id
            ? 'timer'
            : props.initialMode === 'manual'
              ? 'manual'
              : 'timer'
        mode.value = prefer
        durationMins.value = 30
        endTimeLocal.value = dayjs().format('YYYY-MM-DDTHH:mm')
        manualPosition.value = 'supine'
        showExactTimes.value = false
        syncExactFromDuration()
      }
      if (!isEdit.value && props.activeSleep) startElapsedTick()
    } else {
      stopElapsedTick()
    }
  }
)

watch(() => props.activeSleep, (v) => {
  if (v && props.show) startElapsedTick()
  else stopElapsedTick()
})

watch([durationMins, endTimeLocal], () => {
  if (!showExactTimes.value) syncExactFromDuration()
})

function syncExactFromDuration() {
  const end = parseLocalDateTime(endTimeLocal.value)
  if (!end.isValid()) return
  const start = end.subtract(Number(durationMins.value) || 0, 'minute')
  manual.value = {
    ...manual.value,
    startTime: start.format('YYYY-MM-DDTHH:mm'),
    endTime: end.format('YYYY-MM-DDTHH:mm'),
    position: manualPosition.value,
  }
}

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
  elapsed.value = dayjs().diff(parseLocalDateTime(props.activeSleep.start_time), 'second')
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
  if (submitting.value) return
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
  if (submitting.value || !props.activeSleep) return
  submitting.value = true
  try {
    const { data } = await sleepApi.end(props.activeSleep.id, { position: endPosition.value })
    showSuccessToast('睡眠记录已保存')
    emit('ended', data)
    await nextTick()
    emit('update:show', false)
  } catch (err) {
    showFailToast(err.message || '结束失败')
  } finally {
    submitting.value = false
  }
}

async function submitManual() {
  if (submitting.value) return
  if (!showExactTimes.value) {
    syncExactFromDuration()
  } else {
    manual.value = { ...manual.value, position: manualPosition.value }
  }
  let start = parseLocalDateTime(manual.value.startTime)
  let end = parseLocalDateTime(manual.value.endTime)
  const { minDayjs, maxDayjs } = recordTimestampBounds(auth.birthDate)
  if (!start.isValid() || !end.isValid()) {
    showFailToast('请填写有效时间')
    return
  }
  if (end.isBefore(start) || end.isSame(start)) {
    showFailToast('结束时间须晚于开始时间')
    return
  }
  // 滑块补记：开始被推到生日前时，夹到可补录起点，而不是误报「未来」
  if (!showExactTimes.value && start.isBefore(minDayjs, 'minute')) {
    start = minDayjs
    if (!end.isAfter(start)) {
      showFailToast('这段时长会早于生日，请缩短或改结束时间')
      return
    }
  }
  if (start.isBefore(minDayjs, 'minute')) {
    showFailToast('开始时间过早，请从生日或近90天内补录')
    return
  }
  if (end.isAfter(maxDayjs, 'minute')) {
    showFailToast('不能选择未来时间')
    return
  }
  submitting.value = true
  const editId = resolveEditId()
  try {
    const payload = {
      startTime: start.format('YYYY-MM-DD HH:mm:ss'),
      endTime: end.format('YYYY-MM-DD HH:mm:ss'),
      position: manualPosition.value,
      duration: Math.max(1, end.diff(start, 'minute')),
    }
    const { data } = editId
      ? await sleepApi.update(editId, payload)
      : await sleepApi.create(payload)
    const absorbed = Number(data?.absorbedCount) || 0
    const base = saveSuccessMessage(start.toDate(), !!editId)
    showSuccessToast(
      absorbed > 0 ? `${base} · 已覆盖 ${absorbed} 段重叠记录` : base
    )
    emit('saved', data)
    await nextTick()
    emit('update:show', false)
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    submitting.value = false
  }
}

onUnmounted(stopElapsedTick)
</script>

<template>
  <RecordSheet
    :show="show"
    :title="sheetTitle"
    :show-submit="false"
    @update:show="emit('update:show', $event)"
  >
    <div v-if="!isEdit" class="record-sheet__section">
      <div class="grid grid-cols-2 gap-2">
        <button
          type="button"
          class="py-2.5 rounded-xl text-sm font-bold btn-chip text-btn-sleep-text min-h-11"
          :class="{ 'btn-chip--active': mode === 'timer' }"
          @click="mode = 'timer'"
        >
          计时
        </button>
        <button
          type="button"
          class="py-2.5 rounded-xl text-sm font-bold btn-chip text-btn-sleep-text min-h-11"
          :class="{ 'btn-chip--active': mode === 'manual' }"
          @click="mode = 'manual'"
        >
          补记碎觉
        </button>
      </div>
    </div>

    <div v-if="!isEdit && mode === 'timer'" class="card p-6 text-center record-sheet__section">
      <div v-if="activeSleep" class="text-5xl font-bold text-btn-sleep-text tracking-wider mb-2 tabular-nums">
        {{ elapsedDisplay }}
      </div>
      <div v-else class="text-cocoa-secondary text-sm font-semibold mb-4 py-8">
        首页点「睡觉」可直接开计时；也可在这里开始
      </div>

      <p v-if="activeSleep" class="text-xs font-semibold text-cocoa-secondary mb-3">
        开始于 {{ parseLocalDateTime(activeSleep.start_time).format('HH:mm') }}
      </p>

      <div v-if="activeSleep" class="mb-4">
        <label class="label-text record-sheet__label">睡姿</label>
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
        class="record-sheet__submit"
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
        class="record-sheet__submit"
        @click="endSleep"
      >
        醒了，结束计时
      </van-button>
    </div>

    <div v-else class="record-sheet__section space-y-4">
      <div>
        <div class="flex items-baseline justify-between gap-2 mb-1">
          <label class="label-text record-sheet__label !mb-0">大约睡了多久</label>
          <span class="text-sm font-extrabold text-btn-sleep-text tabular-nums">{{ durationLabel }}</span>
        </div>
        <van-slider
          v-model="durationMins"
          :min="10"
          :max="120"
          :step="5"
          bar-height="6px"
          :button-size="24"
          active-color="var(--app-btn-sleep-text)"
          inactive-color="var(--app-border)"
        />
        <div class="flex gap-2 flex-wrap mt-3">
          <button
            v-for="m in DURATION_PRESETS"
            :key="m"
            type="button"
            class="px-3 py-2 rounded-xl text-xs font-bold btn-chip min-h-10"
            :class="{ 'btn-chip--active': durationMins === m }"
            @click="durationMins = m"
          >
            {{ m }}分
          </button>
        </div>
      </div>

      <div>
        <label class="label-text record-sheet__label">大概几点结束</label>
        <input
          v-model="endTimeLocal"
          type="datetime-local"
          :min="datetimeBounds.min"
          :max="datetimeBounds.max"
          class="w-full py-3 px-3 rounded-xl border border-border-soft bg-surface text-sm font-semibold text-cocoa"
        />
        <p v-if="inferredStart" class="text-[11px] font-semibold text-muted mt-1.5">
          将记为 {{ inferredStart.format('HH:mm') }} → {{ parseLocalDateTime(endTimeLocal).format('HH:mm') }}
        </p>
      </div>

      <div>
        <label class="label-text record-sheet__label">睡姿（可选）</label>
        <div class="flex gap-2">
          <button
            v-for="p in positions"
            :key="p.key"
            type="button"
            class="flex-1 py-2 rounded-xl text-xs font-bold btn-chip"
            :class="{ 'btn-chip--active': manualPosition === p.key }"
            @click="manualPosition = p.key"
          >
            {{ p.label }}
          </button>
        </div>
      </div>

      <button
        type="button"
        class="text-xs font-bold text-muted underline"
        @click="showExactTimes = !showExactTimes"
      >
        {{ showExactTimes ? '收起精确时间' : '改精确起止时间' }}
      </button>

      <div v-if="showExactTimes" class="space-y-3">
        <div>
          <label class="label-text record-sheet__label">开始时间</label>
          <input
            v-model="manual.startTime"
            type="datetime-local"
            :min="datetimeBounds.min"
            :max="datetimeBounds.max"
            class="w-full py-3 px-3 rounded-xl border border-border-soft bg-surface text-sm font-semibold text-cocoa"
            @change="showExactTimes = true"
          />
        </div>
        <div>
          <label class="label-text record-sheet__label">结束时间</label>
          <input
            v-model="manual.endTime"
            type="datetime-local"
            :min="datetimeBounds.min"
            :max="datetimeBounds.max"
            class="w-full py-3 px-3 rounded-xl border border-border-soft bg-surface text-sm font-semibold text-cocoa"
          />
        </div>
      </div>

      <p class="text-[11px] font-semibold text-muted leading-snug">
        若与已有短片段或计时重叠，会自动覆盖那些时段，只保留这段。
      </p>

      <van-button type="primary" block round size="large" :loading="submitting" class="record-sheet__submit" @click="submitManual">
        {{ isEdit ? '保存修改' : '保存这段睡眠' }}
      </van-button>
    </div>
  </RecordSheet>
</template>
