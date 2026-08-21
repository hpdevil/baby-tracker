<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import dayjs from 'dayjs'
import { useAuthStore } from '../stores/auth'
import { getSleepGuidance } from '../data/guidance'
import { resolveMomentSleepState } from '../lib/momentSleepState'

const props = defineProps({
  status: { type: Object, required: true },
  activeSleep: { type: Object, default: null },
  overview: {
    type: Object,
    default: () => ({
      feedingTotalMl: 0,
      poopCount: 0,
      sleepMinutes: 0,
      estimatedSleepMinutes: null,
      sleepSoFarMinutes: null,
      recommendedSleepMin: null,
      recommendedSleepMax: null,
      recommendedSleepHours: null,
      recommendedSleepLabel: null,
      recommendedSleepSource: null,
      sleepTip: null,
      currentState: null,
      currentStateSince: null,
      currentAwakeMinutes: null,
      currentSleepStreakMinutes: null,
      lastTemp: null,
      lastFeedingAt: null,
      lastDiaperAt: null,
      lastAwakeAt: null,
      latestWeight: null,
      latestHeight: null,
    }),
  },
  feedingHint: { type: String, default: '' },
})

const emit = defineEmits(['end-sleep'])

const auth = useAuthStore()
const nowTick = ref(Date.now())
let timer = null

function startTick() {
  timer = setInterval(() => {
    nowTick.value = Date.now()
  }, 30000)
}

onMounted(startTick)
onUnmounted(() => clearInterval(timer))

watch(
  () => props.activeSleep?.id,
  () => {
    nowTick.value = Date.now()
  }
)

function formatDuration(minutes) {
  if (minutes == null || minutes < 0) return ''
  const total = Math.floor(minutes)
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h && m) return `${h}小时${m}分`
  if (h) return `${h}小时`
  return `${m}分`
}

function formatClock(ts) {
  if (!ts) return null
  const t = dayjs(ts)
  if (!t.isValid()) return null
  const today = dayjs().format('YYYY-MM-DD')
  if (t.format('YYYY-MM-DD') === today) return t.format('HH:mm')
  return t.format('M/D HH:mm')
}

const sleepElapsedMinutes = computed(() => {
  void nowTick.value
  if (!props.activeSleep?.start_time) return null
  return Math.max(0, dayjs().diff(dayjs(props.activeSleep.start_time), 'minute'))
})

const primaryLine = computed(() => {
  void nowTick.value
  if (props.activeSleep) {
    const elapsed = formatDuration(sleepElapsedMinutes.value)
    return elapsed ? `正在睡觉 · 已睡 ${elapsed}` : '正在睡觉'
  }

  const soFar = props.overview.sleepSoFarMinutes ?? props.overview.estimatedSleepMinutes
  const soFarLabel = formatDuration(soFar)
  // Prefer API currentState; if missing (main / older backend), derive from last signals (+60/+25).
  const resolved = resolveMomentSleepState(props.overview, nowTick.value)
  const isAwake = resolved.state === 'awake'

  if (isAwake) {
    const awake = formatDuration(resolved.awakeMinutes)
    if (awake && soFarLabel) return `清醒中 · 已醒 ${awake} · 今日已睡约 ${soFarLabel}（估算）`
    if (awake) return `清醒中 · 已醒 ${awake}`
    return soFarLabel ? `清醒中 · 今日已睡约 ${soFarLabel}（估算）` : '清醒中'
  }

  // estimated sleep (not manually timing) — never force 清醒中 when state is sleep/unknown-derived-asleep
  if (soFarLabel) return `估算睡眠中 · 今日已睡约 ${soFarLabel}`
  const manual = props.overview.sleepMinutes || 0
  if (manual > 0) return `估算睡眠中 · 今日睡眠 ${formatDuration(manual)}`
  return '估算睡眠中'
})

const recommendLine = computed(() => {
  const label = props.overview.recommendedSleepLabel || '按日龄'
  const source = props.overview.recommendedSleepSource || 'AAP/NSF'
  if (props.overview.recommendedSleepHours) {
    return `建议全天睡眠 ${props.overview.recommendedSleepHours}（${label} · ${source}）`
  }
  if (props.overview.recommendedSleepMin != null) {
    const a = Math.round(props.overview.recommendedSleepMin / 60)
    const b = Math.round(props.overview.recommendedSleepMax / 60)
    return `建议全天睡眠 ${a}–${b} 小时（${label} · ${source}）`
  }
  const g = getSleepGuidance(auth.daysSinceBirth)
  return `建议全天睡眠 ${g.totalHours}（按日龄 · AAP/NSF）`
})

const progressLine = computed(() => {
  if (props.activeSleep) return null
  const soFar = props.overview.sleepSoFarMinutes ?? props.overview.estimatedSleepMinutes
  if (soFar == null || props.overview.recommendedSleepMin == null) return null
  const minH = Math.round(props.overview.recommendedSleepMin / 60)
  const maxH = Math.round(props.overview.recommendedSleepMax / 60)
  return `已睡约 ${formatDuration(soFar)}，对照建议全天 ${minH}–${maxH} 小时`
})

const sleepTip = computed(() => {
  if (props.activeSleep) return null
  return props.overview.sleepTip || null
})

const feedLine = computed(() => {
  void nowTick.value
  const clock = formatClock(props.overview.lastFeedingAt) || props.status.lastTime
  if (props.status.deltaHours == null && !clock) {
    return '还没有喂奶记录'
  }
  const parts = []
  if (clock) parts.push(`上次喂奶 ${clock}`)
  if (props.status.deltaHours != null) {
    const mins = Math.round(props.status.deltaHours * 60)
    parts.push(`距上次 ${formatDuration(mins)}`)
  }
  return parts.join(' · ')
})

const diaperLine = computed(() => {
  const clock = formatClock(props.overview.lastDiaperAt)
  return clock ? `上次尿布 ${clock}` : '还没有尿布记录'
})

const growthLine = computed(() => {
  const w = props.overview.latestWeight
  const h = props.overview.latestHeight
  if (w == null && h == null) return null
  const bits = []
  if (w != null) bits.push(`${w}kg`)
  if (h != null) bits.push(`${h}cm`)
  return `最新身高体重 ${bits.join(' / ')}`
})

const statusLine = computed(() => {
  if (props.activeSleep) {
    const g = getSleepGuidance(auth.daysSinceBirth)
    return `状态平稳 · 参考清醒间隔 ${g.wakeWindow}`
  }
  if (props.status.level === 'green') return '状态平稳，可留意饥饿信号'
  if (props.status.level === 'yellow') return props.status.message?.split('。')[0] || '进入喂养窗口期'
  if (props.status.level === 'red') return props.status.message?.split('。')[0] || '建议尽快喂养'
  if (props.feedingHint) return props.feedingHint
  return props.status.message?.split('。')[0] || ''
})

const overviewBits = computed(() => {
  const bits = [`喂奶 ${props.overview.feedingTotalMl || 0}ml`, `臭臭 ${props.overview.poopCount || 0}次`]
  if (props.overview.feedingEstimatedMl > 0) bits[0] = `喂奶 ${props.overview.feedingTotalMl || 0}ml（含估算）`
  bits.push(`吐奶 ${props.overview.spitCount || 0}次 · ${props.overview.spitTotalMl || 0}ml`)
  if (props.overview.lastTemp != null) bits.push(`体温 ${props.overview.lastTemp}°`)
  return bits.join(' · ')
})
</script>

<template>
  <div
    class="moment-card"
    :class="{
      'moment-card--sleep': activeSleep,
      'moment-card--warn': !activeSleep && (status.level === 'yellow' || !!sleepTip),
      'moment-card--alert': !activeSleep && status.level === 'red',
      'moment-card--clickable': activeSleep,
    }"
    @click="activeSleep && emit('end-sleep')"
  >
    <div class="moment-card__label">此刻</div>
    <div class="moment-card__primary">{{ primaryLine }}</div>
    <div class="moment-card__feed moment-card__meta">{{ recommendLine }}</div>
    <div v-if="progressLine" class="moment-card__feed moment-card__meta">{{ progressLine }}</div>
    <div class="moment-card__feed">{{ feedLine }}</div>
    <div class="moment-card__feed moment-card__meta">{{ diaperLine }}</div>
    <div v-if="growthLine" class="moment-card__feed moment-card__meta">{{ growthLine }}</div>
    <p v-if="sleepTip" class="moment-card__tip">{{ sleepTip }}</p>
    <p v-if="statusLine" class="moment-card__status">{{ statusLine }}</p>
    <div class="moment-card__stats">今日 · {{ overviewBits }}</div>
    <div v-if="activeSleep" class="moment-card__action">点击结束睡眠</div>
  </div>
</template>
