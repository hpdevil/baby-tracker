<script setup>
import { ref, watch, computed, onUnmounted, nextTick } from 'vue'
import { showFailToast, showSuccessToast } from 'vant'
import { feedingApi } from '../api'
import { TYPE_LABELS } from '../composables/useFeedingStatus'
import RecordDateTimeField from './RecordDateTimeField.vue'
import RecordSheet from './RecordSheet.vue'
import { useAuthStore } from '../stores/auth'
import { estimateBreastMl } from '../lib/breastMilkEstimate'
import { saveSuccessMessage, toLocalDate, formatRecordTimestampForApi } from '../lib/recordTimestamp'
import { FORMULA_REGIONS, FORMULA_REGION_LABELS } from '../lib/feedingTypes'
import { useEditSession } from '../composables/useEditSession'

const FEED_DEFAULTS_KEY = 'baby_tracker_feeding_defaults'
const ML_PRESETS = [90, 100, 110, 120]

function readFeedDefaults() {
  try {
    const raw = localStorage.getItem(FEED_DEFAULTS_KEY)
    if (!raw) return null
    const d = JSON.parse(raw)
    if (!d || typeof d !== 'object') return null
    return d
  } catch {
    return null
  }
}

function writeFeedDefaults(partial) {
  try {
    const prev = readFeedDefaults() || {}
    localStorage.setItem(FEED_DEFAULTS_KEY, JSON.stringify({ ...prev, ...partial, savedAt: Date.now() }))
  } catch {
    /* ignore */
  }
}

const auth = useAuthStore()

const props = defineProps({
  show: Boolean,
  editId: { type: [Number, String], default: null },
  editRecord: { type: Object, default: null },
  /** 简易模式：大号用量；计时/改时间收进「更多」 */
  simple: { type: Boolean, default: false },
})
const emit = defineEmits(['update:show', 'saved'])

const showAdvanced = ref(false)

const form = ref({
  type: 'formula',
  amount: '',
  remark: '',
  formulaRegion: 'hk',
  formulaMixHkPct: 50,
  timestamp: new Date(),
})

const submitting = ref(false)

// 母乳计时器 + 手动分钟
const activeSide = ref('left')
const sideTimes = ref({ left: 0, right: 0 })
const manualMinutes = ref({ left: '', right: '' })
const timerRunning = ref(false)
let timerInterval = null

const isBreast = computed(() => form.value.type === 'breast_milk')
const isHydrolyzed = computed(() => form.value.type === 'hydrolyzed_formula')
const isMixRegion = computed(() => isHydrolyzed.value && form.value.formulaRegion === 'mix')
const showAmount = computed(() => !isBreast.value)
const { isEditSession, captureEditSession, resolveEditId } = useEditSession(props)
const isEdit = isEditSession
const mixCnPct = computed(() => 100 - (Number(form.value.formulaMixHkPct) || 0))
const showHydrolyzedType = computed(
  () =>
    auth.allergyBaby ||
    form.value.type === 'hydrolyzed_formula' ||
    props.editRecord?.type === 'hydrolyzed_formula'
)
const typeChoices = computed(() => {
  const core = ['breast_milk', 'formula', 'pumped_milk']
  if (!showHydrolyzedType.value) return core
  return [...core, 'hydrolyzed_formula']
})
const showHydroRegion = computed(
  () => isHydrolyzed.value && (!props.simple || showAdvanced.value || isEdit.value || auth.allergyBaby)
)
const showBreastTimer = computed(
  () => isBreast.value && (!props.simple || showAdvanced.value || isEdit.value)
)
const showDateTime = computed(() => !props.simple || showAdvanced.value || isEdit.value)

const leftMinutes = computed(() => {
  const manual = Number(manualMinutes.value.left)
  if (Number.isFinite(manual) && manual > 0) return Math.round(manual)
  return Math.ceil(sideTimes.value.left / 60)
})
const rightMinutes = computed(() => {
  const manual = Number(manualMinutes.value.right)
  if (Number.isFinite(manual) && manual > 0) return Math.round(manual)
  return Math.ceil(sideTimes.value.right / 60)
})
const totalBreastMinutes = computed(() => leftMinutes.value + rightMinutes.value)
/** 有手动指定 ml 时不再用估算展示 */
const measuredBreastMl = computed(() => {
  if (!isBreast.value) return null
  const n = Number(form.value.amount)
  return Number.isFinite(n) && n > 0 ? n : null
})
const breastEstimateMl = computed(() => {
  if (!isBreast.value || measuredBreastMl.value != null) return null
  if (totalBreastMinutes.value <= 0) return null
  return estimateBreastMl(totalBreastMinutes.value, auth.daysSinceBirth)
})

watch(
  () => [props.show, props.editRecord?.id ?? null],
  ([show]) => {
    if (show) {
      showAdvanced.value = false
      resetForm()
    }
  }
)

function resetForm() {
  stopTimer()
  captureEditSession(props.editRecord)
  if (props.editRecord) {
    const r = props.editRecord
    form.value = {
      type: r.type || 'formula',
      amount: r.amount != null ? String(r.amount) : '',
      remark: r.remark || '',
      formulaRegion: r.formulaRegion || r.formula_region || 'hk',
      formulaMixHkPct: Number.isFinite(Number(r.formulaMixHkPct ?? r.formula_mix_hk_pct))
        ? Number(r.formulaMixHkPct ?? r.formula_mix_hk_pct)
        : 50,
      timestamp: toLocalDate(r.timestamp),
    }
    activeSide.value = 'left'
    sideTimes.value = { left: 0, right: 0 }
    // 从备注或总时长还原手动分钟
    const remark = r.remark || ''
    const leftMatch = remark.match(/左侧\s*(\d+)\s*分钟/)
    const rightMatch = remark.match(/右侧\s*(\d+)\s*分钟/)
    if (leftMatch || rightMatch) {
      manualMinutes.value = {
        left: leftMatch ? leftMatch[1] : '',
        right: rightMatch ? rightMatch[1] : '',
      }
    } else if (r.duration) {
      manualMinutes.value = { left: String(r.duration), right: '' }
    } else {
      manualMinutes.value = { left: '', right: '' }
    }
    return
  }
  const now = new Date()
  const d = readFeedDefaults() || {}
  let type = d.type || 'formula'
  if (type === 'hydrolyzed_formula' && !auth.allergyBaby) type = 'formula'
  const amount =
    type === 'breast_milk'
      ? d.amount != null && d.amount !== ''
        ? String(d.amount)
        : ''
      : d.amount != null && d.amount !== ''
        ? String(d.amount)
        : '110'
  form.value = {
    type,
    amount,
    remark: '',
    formulaRegion: d.formulaRegion || 'hk',
    formulaMixHkPct: Number.isFinite(Number(d.formulaMixHkPct)) ? Number(d.formulaMixHkPct) : 50,
    timestamp: now,
  }
  activeSide.value = 'left'
  sideTimes.value = { left: 0, right: 0 }
  manualMinutes.value = { left: '', right: '' }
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
  manualMinutes.value[activeSide.value] = ''
}

function setManualPreset(side, mins) {
  pauseTimer()
  manualMinutes.value[side] = String(mins)
  sideTimes.value[side] = mins * 60
}

function onPickType(t) {
  form.value.type = t
  if (t === 'breast_milk') {
    stopTimer()
    // 亲喂默认空量（可用计时）；若上次亲喂有指定 ml 则带上
    const d = readFeedDefaults()
    if (d?.type === 'breast_milk' && d.amount) form.value.amount = String(d.amount)
    else form.value.amount = ''
  } else {
    const d = readFeedDefaults()
    if (!form.value.amount) {
      form.value.amount = d?.amount ? String(d.amount) : '110'
    }
  }
  if (t === 'hydrolyzed_formula') {
    if (!form.value.formulaRegion) form.value.formulaRegion = 'hk'
    if (!Number.isFinite(Number(form.value.formulaMixHkPct))) form.value.formulaMixHkPct = 50
  }
}

function onPickRegion(r) {
  form.value.formulaRegion = r
  if (r === 'mix' && !Number.isFinite(Number(form.value.formulaMixHkPct))) {
    form.value.formulaMixHkPct = 50
  }
}

function buildBreastRemark() {
  const parts = []
  if (leftMinutes.value > 0) parts.push(`左侧${leftMinutes.value}分钟`)
  if (rightMinutes.value > 0) parts.push(`右侧${rightMinutes.value}分钟`)
  return parts.join('/') || null
}

async function submit() {
  if (submitting.value) return
  if (showAmount.value && !form.value.amount) {
    showFailToast('请填写毫升数')
    return
  }
  if (
    isBreast.value &&
    totalBreastMinutes.value === 0 &&
    !measuredBreastMl.value &&
    !form.value.remark
  ) {
    showFailToast('请计时、填分钟、指定 ml，或填写备注')
    return
  }

  stopTimer()
  submitting.value = true
  const editId = resolveEditId()
  try {
    const breastAmount = measuredBreastMl.value
    const payload = {
      type: form.value.type,
      timestamp: formatRecordTimestampForApi(form.value.timestamp),
      amount: showAmount.value
        ? Number(form.value.amount)
        : breastAmount != null
          ? breastAmount
          : null,
      duration:
        isBreast.value && totalBreastMinutes.value > 0
          ? totalBreastMinutes.value
          : null,
      remark: isBreast.value
        ? buildBreastRemark() || form.value.remark || null
        : form.value.remark || null,
      formulaRegion: isHydrolyzed.value ? form.value.formulaRegion || 'hk' : null,
      formulaMixHkPct:
        isHydrolyzed.value && form.value.formulaRegion === 'mix'
          ? Number(form.value.formulaMixHkPct) || 50
          : null,
    }
    const { data } = editId
      ? await feedingApi.update(editId, payload)
      : await feedingApi.create(payload)
    if (!editId) {
      writeFeedDefaults({
        type: payload.type,
        amount: payload.amount != null ? payload.amount : '',
        formulaRegion: form.value.formulaRegion || 'hk',
        formulaMixHkPct: Number(form.value.formulaMixHkPct) || 50,
      })
    }
    showSuccessToast(saveSuccessMessage(form.value.timestamp, !!editId))
    emit('saved', data)
    await nextTick()
    emit('update:show', false)
  } catch (err) {
    showFailToast(err.message || err.response?.data?.error || '保存失败')
  } finally {
    submitting.value = false
  }
}

onUnmounted(stopTimer)
</script>

<template>
  <RecordSheet
    :show="show"
    :title="isEdit ? '编辑喂奶' : '记录喂奶'"
    :submitting="submitting"
    :submit-label="isEdit ? '保存修改' : '保存记录'"
    @update:show="emit('update:show', $event)"
    @submit="submit"
  >
    <div class="record-sheet__section">
      <label class="label-text record-sheet__label">喂奶类型</label>
      <div class="grid grid-cols-2 gap-2">
        <button
          v-for="t in typeChoices"
          :key="t"
          type="button"
          class="py-4 rounded-xl text-sm font-bold btn-chip min-h-14"
          :class="{ 'btn-chip--active': form.type === t }"
          @click="onPickType(t)"
        >
          {{ TYPE_LABELS[t] }}
        </button>
      </div>
      <button
        v-if="simple && !showAdvanced && !isEdit"
        type="button"
        class="mt-2 text-xs font-bold text-btn-milk-text underline"
        @click="showAdvanced = true"
      >
        更多选项（计时 / 改时间）
      </button>
    </div>

    <div v-if="showHydroRegion" class="record-sheet__section">
      <label class="label-text record-sheet__label">奶粉地区</label>
      <div class="flex gap-2">
        <button
          v-for="r in FORMULA_REGIONS"
          :key="r"
          type="button"
          class="flex-1 py-3 rounded-xl text-sm font-bold btn-chip min-h-12"
          :class="{ 'btn-chip--active': form.formulaRegion === r }"
          @click="onPickRegion(r)"
        >
          {{ FORMULA_REGION_LABELS[r] }}
        </button>
      </div>
      <div v-if="isMixRegion" class="mt-4 px-1">
        <div class="flex justify-between text-xs font-bold text-cocoa mb-3">
          <span>港 {{ form.formulaMixHkPct }}%</span>
          <span>国 {{ mixCnPct }}%</span>
        </div>
        <van-slider
          v-model="form.formulaMixHkPct"
          :min="0"
          :max="100"
          :step="10"
          bar-height="6px"
          :button-size="24"
          active-color="var(--app-btn-milk-text)"
          inactive-color="var(--app-border)"
        />
      </div>
    </div>

    <div v-if="showBreastTimer" class="record-sheet__section">
      <div class="flex gap-2 mb-3">
        <button
          type="button"
          class="flex-1 py-3 rounded-xl text-sm font-bold btn-chip text-btn-milk-text"
          :class="{ 'btn-chip--active': activeSide === 'left' }"
          @click="switchSide('left')"
        >
          左侧 {{ leftMinutes > 0 ? leftMinutes + '分' : '' }}
        </button>
        <button
          type="button"
          class="flex-1 py-3 rounded-xl text-sm font-bold btn-chip text-btn-milk-text"
          :class="{ 'btn-chip--active': activeSide === 'right' }"
          @click="switchSide('right')"
        >
          右侧 {{ rightMinutes > 0 ? rightMinutes + '分' : '' }}
        </button>
      </div>

      <div class="card p-5 text-center mb-3">
        <div class="text-5xl font-bold text-btn-milk-text tracking-wider mb-1 tabular-nums">
          {{ formatTimer(sideTimes[activeSide]) }}
        </div>
        <div class="text-xs font-semibold text-cocoa-secondary mb-4">
          当前 {{ activeSide === 'left' ? '左' : '右' }}侧 · 合计 {{ totalBreastMinutes }} 分钟
          <span v-if="measuredBreastMl != null"> · {{ measuredBreastMl }}ml（指定）</span>
          <span v-else-if="breastEstimateMl != null"> · 约 {{ breastEstimateMl }}ml（估算）</span>
        </div>
        <div class="flex gap-3 justify-center">
          <button
            type="button"
            class="px-8 py-3 rounded-xl font-bold btn-action"
            :class="timerRunning ? 'btn-chip--active btn-chip' : 'btn-action--milk'"
            @click="toggleTimer"
          >
            {{ timerRunning ? '暂停' : '开始' }}
          </button>
          <button type="button" class="px-6 py-3 rounded-xl btn-chip font-bold text-sm" @click="resetSideTimer">
            重置
          </button>
        </div>
      </div>

      <label class="label-text record-sheet__label">手动设定分钟（{{ activeSide === 'left' ? '左' : '右' }}侧）</label>
      <div class="flex gap-2 mb-2 flex-wrap">
        <button
          v-for="m in [5, 10, 15, 20, 30]"
          :key="m"
          type="button"
          class="flex-1 min-w-[18%] py-3 rounded-xl text-sm font-bold btn-action btn-action--milk min-h-12"
          @click="setManualPreset(activeSide, m)"
        >
          {{ m }}分
        </button>
      </div>
      <van-field
        v-model="manualMinutes[activeSide]"
        type="digit"
        :placeholder="`自定义${activeSide === 'left' ? '左' : '右'}侧分钟`"
        class="record-sheet__field"
        input-align="center"
      />

      <label class="label-text record-sheet__label mt-4">手动指定奶量 (ml)</label>
      <van-field
        v-model="form.amount"
        type="number"
        placeholder="例如 90（可选）"
        class="record-sheet__field"
        input-align="center"
      />
      <div class="grid grid-cols-4 gap-2 mt-2">
        <button
          v-for="ml in ML_PRESETS"
          :key="'breast-ml-' + ml"
          type="button"
          class="py-3 btn-action btn-action--milk rounded-xl text-sm font-bold min-h-11"
          :class="{ 'btn-chip--active btn-chip': measuredBreastMl === ml }"
          @click="form.amount = String(ml)"
        >
          {{ ml }}
        </button>
      </div>
      <button
        v-if="measuredBreastMl != null"
        type="button"
        class="mt-2 w-full py-2 text-xs font-bold text-muted"
        @click="form.amount = ''"
      >
        清除指定，改用时长估算
      </button>
    </div>

    <div v-else-if="isBreast && simple" class="record-sheet__section">
      <label class="label-text record-sheet__label">亲喂大约几分钟</label>
      <div class="flex gap-2 flex-wrap mb-2">
        <button
          v-for="m in [5, 10, 15, 20]"
          :key="'simple-m-' + m"
          type="button"
          class="px-4 py-3 rounded-xl text-sm font-bold btn-chip min-h-12"
          @click="setManualPreset('left', m)"
        >
          {{ m }} 分
        </button>
      </div>
      <p v-if="totalBreastMinutes > 0" class="text-xs font-semibold text-btn-milk-text">
        已记 {{ totalBreastMinutes }} 分钟
        <span v-if="breastEstimateMl != null"> · 约 {{ breastEstimateMl }}ml</span>
      </p>
    </div>

    <div v-if="showDateTime" class="record-sheet__section">
      <RecordDateTimeField v-model="form.timestamp" label="喂奶时间" />
    </div>

    <div v-if="showAmount" class="record-sheet__section">
      <label class="label-text record-sheet__label">毫升数 (ml)</label>
      <van-field
        v-model="form.amount"
        type="number"
        placeholder="例如 120"
        class="record-sheet__field"
        input-align="center"
      />
      <div class="grid grid-cols-4 gap-2 mt-2">
        <button
          v-for="ml in ML_PRESETS"
          :key="ml"
          type="button"
          class="py-3 btn-action btn-action--milk rounded-xl text-sm font-bold min-h-11"
          :class="{ 'btn-chip--active btn-chip': Number(form.amount) === ml }"
          @click="form.amount = String(ml)"
        >
          {{ ml }}
        </button>
      </div>
    </div>

    <div v-if="!isBreast" class="record-sheet__section">
      <label class="label-text record-sheet__label">备注</label>
      <van-field v-model="form.remark" placeholder="可选" class="record-sheet__field" />
    </div>
  </RecordSheet>
</template>
