<script setup>
import { ref, watch, computed, onUnmounted } from 'vue'
import dayjs from 'dayjs'
import { showToast, showSuccessToast, showFailToast } from 'vant'
import { feedingApi } from '../api'
import { TYPE_LABELS } from '../composables/useFeedingStatus'
import GuidanceHint from './GuidanceHint.vue'
import { getFeedingGuidance } from '../data/guidance'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()
const feedingGuide = computed(() => getFeedingGuidance(auth.daysSinceBirth))

const props = defineProps({
  show: Boolean,
  editRecord: { type: Object, default: null },
})
const emit = defineEmits(['update:show', 'saved'])

const form = ref({
  type: 'formula',
  amount: '',
  remark: '',
  timestamp: new Date(),
})

const showTimePicker = ref(false)
const pickerValue = ref(['08', '00'])
const submitting = ref(false)

// 母乳计时器
const activeSide = ref('left')
const sideTimes = ref({ left: 0, right: 0 })
const timerRunning = ref(false)
let timerInterval = null

const isBreast = computed(() => form.value.type === 'breast_milk')
const showAmount = computed(() => !isBreast.value)
const isEdit = computed(() => !!props.editRecord?.id)

const totalBreastSeconds = computed(() => sideTimes.value.left + sideTimes.value.right)
const totalBreastMinutes = computed(() => Math.max(1, Math.ceil(totalBreastSeconds.value / 60)))

watch(() => props.show, (v) => { if (v) resetForm() })

function resetForm() {
  stopTimer()
  if (props.editRecord) {
    const r = props.editRecord
    const ts = dayjs(r.timestamp)
    form.value = {
      type: r.type || 'formula',
      amount: r.amount != null ? String(r.amount) : '',
      remark: r.remark || '',
      timestamp: ts.toDate(),
    }
    pickerValue.value = [ts.format('HH'), ts.format('mm')]
    activeSide.value = 'left'
    sideTimes.value = { left: 0, right: 0 }
    return
  }
  const now = new Date()
  form.value = { type: 'formula', amount: '', remark: '', timestamp: now }
  pickerValue.value = [
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
  ]
  activeSide.value = 'left'
  sideTimes.value = { left: 0, right: 0 }
}

function formatTimer(secs) {
  const m = Math.floor(secs / 60)
  const s = secs % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function startTimer() {
  if (timerRunning.value) return
  timerRunning.value = true
  timerInterval = setInterval(() => {
    sideTimes.value[activeSide.value]++
  }, 1000)
}

function pauseTimer() {
  timerRunning.value = false
  clearInterval(timerInterval)
  timerInterval = null
}

function stopTimer() {
  pauseTimer()
}

function toggleTimer() {
  timerRunning.value ? pauseTimer() : startTimer()
}

function switchSide(side) {
  if (activeSide.value === side) return
  pauseTimer()
  activeSide.value = side
}

function resetSideTimer() {
  pauseTimer()
  sideTimes.value[activeSide.value] = 0
}

function buildBreastRemark() {
  const parts = []
  if (sideTimes.value.left > 0) parts.push(`左侧${Math.ceil(sideTimes.value.left / 60)}分钟`)
  if (sideTimes.value.right > 0) parts.push(`右侧${Math.ceil(sideTimes.value.right / 60)}分钟`)
  return parts.join('/') || null
}

function onTimeConfirm({ selectedValues }) {
  const [h, m] = selectedValues
  form.value.timestamp = dayjs(form.value.timestamp).hour(+h).minute(+m).second(0).toDate()
  showTimePicker.value = false
}

const timeDisplay = computed(() => dayjs(form.value.timestamp).format('HH:mm'))

async function submit() {
  if (showAmount.value && !form.value.amount) {
    showFailToast('请填写毫升数')
    return
  }
  if (isBreast.value && totalBreastSeconds.value === 0 && !form.value.remark) {
    showFailToast('请使用计时器或填写备注')
    return
  }

  stopTimer()
  submitting.value = true
  try {
    const payload = {
      type: form.value.type,
      timestamp: dayjs(form.value.timestamp).format('YYYY-MM-DD HH:mm:ss'),
      amount: showAmount.value ? Number(form.value.amount) : null,
      duration: isBreast.value ? totalBreastMinutes.value : null,
      remark: isBreast.value ? (buildBreastRemark() || form.value.remark || null) : (form.value.remark || null),
    }
    const { data } = isEdit.value
      ? await feedingApi.update(props.editRecord.id, payload)
      : await feedingApi.create(payload)
    showSuccessToast(isEdit.value ? '已更新' : '记录成功')
    emit('update:show', false)
    emit('saved', data)
  } catch (err) {
    showFailToast(err.message || err.response?.data?.error || '保存失败')
  } finally {
    submitting.value = false
  }
}

onUnmounted(stopTimer)
</script>

<template>
  <van-popup
    :show="show"
    position="bottom"
    round
    :style="{ maxHeight: '90vh' }"
    @update:show="emit('update:show', $event)"
  >
    <div class="p-5 pb-8 safe-bottom bg-warm">
      <h2 class="text-lg font-bold text-center mb-2 text-cocoa">{{ isEdit ? '编辑喂奶' : '记录喂奶' }}</h2>
      <GuidanceHint :text="feedingGuide.hint" source="按需喂养" class="mb-4" />

      <!-- 类型选择 -->
      <div class="mb-4">
        <label class="label-text mb-2 block">喂奶类型</label>
        <div class="flex gap-2">
          <button
            v-for="t in ['breast_milk', 'formula', 'pumped_milk']"
            :key="t"
            type="button"
            class="flex-1 py-4 rounded-xl text-base font-bold btn-chip min-h-14"
            :class="{ 'btn-chip--active': form.type === t }"
            @click="form.type = t; stopTimer()"
          >
            {{ TYPE_LABELS[t] }}
          </button>
        </div>
      </div>

      <!-- 母乳：左右侧 + 计时器 -->
      <div v-if="isBreast" class="mb-4">
        <div class="flex gap-2 mb-3">
          <button
            type="button"
            class="flex-1 py-3 rounded-xl text-sm font-bold btn-chip text-btn-milk-text"
            :class="{ 'btn-chip--active': activeSide === 'left' }"
            @click="switchSide('left')"
          >
            左侧 {{ sideTimes.left > 0 ? formatTimer(sideTimes.left) : '' }}
          </button>
          <button
            type="button"
            class="flex-1 py-3 rounded-xl text-sm font-bold btn-chip text-btn-milk-text"
            :class="{ 'btn-chip--active': activeSide === 'right' }"
            @click="switchSide('right')"
          >
            右侧 {{ sideTimes.right > 0 ? formatTimer(sideTimes.right) : '' }}
          </button>
        </div>

        <div class="card p-5 text-center">
          <div class="text-5xl font-bold text-btn-milk-text tracking-wider mb-1 tabular-nums">
            {{ formatTimer(sideTimes[activeSide]) }}
          </div>
          <div class="text-xs font-semibold text-cocoa-secondary mb-4">
            当前 {{ activeSide === 'left' ? '左' : '右' }}侧 · 总计 {{ formatTimer(totalBreastSeconds) }}
          </div>
          <div class="flex gap-3 justify-center">
            <button
              type="button"
              class="px-8 py-3 rounded-2xl font-bold btn-action"
              :class="timerRunning ? 'btn-chip--active btn-chip' : 'btn-action--milk'"
              @click="toggleTimer"
            >
              {{ timerRunning ? '暂停' : '开始' }}
            </button>
            <button type="button" class="px-6 py-3 rounded-2xl btn-chip font-bold text-sm" @click="resetSideTimer">
              重置
            </button>
          </div>
        </div>
      </div>

      <!-- 时间 -->
      <div class="mb-4">
        <label class="label-text mb-2 block">喂奶时间</label>
        <button
          type="button"
          class="w-full py-3 px-4 btn-chip rounded-xl text-lg font-bold text-cocoa"
          @click="showTimePicker = true"
        >
          {{ timeDisplay }}
        </button>
      </div>

      <!-- 奶粉/瓶喂 ml -->
      <div v-if="showAmount" class="mb-4">
        <label class="label-text mb-2 block">毫升数 (ml)</label>
        <van-field
          v-model="form.amount"
          type="number"
          placeholder="例如 120"
          class="!rounded-xl !bg-surface !border !border-border-soft"
          input-align="center"
          :style="{ fontSize: '22px' }"
        />
        <div class="flex gap-2 mt-2 flex-wrap">
          <button
            v-for="ml in [60, 90, 120, 150, 180]"
            :key="ml"
            type="button"
            class="flex-1 min-w-[28%] px-3 py-3.5 btn-action btn-action--milk rounded-2xl text-sm font-bold min-h-12"
            @click="form.amount = String(ml)"
          >
            {{ ml }}ml
          </button>
        </div>
      </div>

      <div v-if="!isBreast" class="mb-6">
        <label class="label-text mb-2 block">备注</label>
        <van-field v-model="form.remark" placeholder="可选" class="!rounded-xl !bg-surface !border !border-border-soft" />
      </div>

      <van-button
        type="primary"
        block
        round
        size="large"
        :loading="submitting"
        class="!h-13 !text-base"
        @click="submit"
      >
        {{ isEdit ? '保存修改' : '保存记录' }}
      </van-button>
    </div>

    <van-popup v-model:show="showTimePicker" position="bottom" round>
      <van-time-picker v-model="pickerValue" title="选择时间" @confirm="onTimeConfirm" @cancel="showTimePicker = false" />
    </van-popup>
  </van-popup>
</template>
