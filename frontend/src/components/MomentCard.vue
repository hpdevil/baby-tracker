<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import dayjs from 'dayjs'
import { useAuthStore } from '../stores/auth'
import { getSleepGuidance, resolveDailyFeedTarget } from '../data/guidance'

const props = defineProps({
  status: { type: Object, required: true },
  activeSleep: { type: Object, default: null },
  overview: {
    type: Object,
    default: () => ({
      feedingTotalMl: 0,
      feedingEstimatedMl: 0,
      poopCount: 0,
      peeCount: 0,
      spitCount: 0,
      spitTotalMl: 0,
      solidCount: 0,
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
      latestGrowthDate: null,
    }),
  },
  feedingHint: { type: String, default: '' },
  alerts: { type: Array, default: () => [] },
  /** 接种后观察窗列表（可多支重叠） */
  vaccineWatches: { type: Array, default: () => [] },
  /** @deprecated 单条兼容；优先 vaccineWatches */
  vaccineWatch: { type: Object, default: null },
  /** default | simple — 简易模式只展示喂奶核心信息 */
  variant: { type: String, default: 'default' },
})

const emit = defineEmits(['end-sleep', 'open-sleep', 'open-sleep-manual'])

const auth = useAuthStore()
const nowTick = ref(Date.now())
const vaxOpen = ref(false)
let timer = null

const activeVaxWatches = computed(() => {
  if (props.vaccineWatches?.length) return props.vaccineWatches
  return props.vaccineWatch ? [props.vaccineWatch] : []
})

const vaxSummary = computed(() => {
  const list = activeVaxWatches.value
  if (!list.length) return ''
  if (list.length === 1) return list[0].name
  const names = list.map((v) => v.name.replace(/\s*第\d+剂$/, '') || v.name)
  const uniq = [...new Set(names)]
  if (uniq.length <= 2) return uniq.join('、')
  return `${uniq.slice(0, 2).join('、')}等${list.length}针`
})

const vaxSignature = computed(() =>
  activeVaxWatches.value.map((v) => `${v.key}:${v.givenDate}`).join('|')
)

watch(vaxSignature, () => {
  vaxOpen.value = false
})

function toggleVax(e) {
  e?.stopPropagation?.()
  vaxOpen.value = !vaxOpen.value
}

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
  if (h && m) return `${h}h${m}m`
  if (h) return `${h}h`
  return `${m}m`
}

function formatDurationLong(minutes) {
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

const sleepSoFarMinutes = computed(
  () => props.overview.sleepSoFarMinutes ?? props.overview.estimatedSleepMinutes
)

/** 顶部角标已并入 signal，紧跟「此刻」 */
const lastFeed = computed(() => {
  void nowTick.value
  const clock = formatClock(props.overview.lastFeedingAt) || props.status.lastTime
  const mins =
    props.status.deltaMinutes != null
      ? props.status.deltaMinutes
      : props.status.deltaHours != null
        ? Math.round(props.status.deltaHours * 60)
        : null
  const ago = mins != null ? formatDuration(mins) : null
  return { clock, ago }
})

const lastDiaper = computed(() => ({
  clock: formatClock(props.overview.lastDiaperAt),
}))

const signal = computed(() => {
  if (props.activeSleep) {
    const g = getSleepGuidance(auth.daysSinceBirth)
    return { level: 'neutral', text: `状态平稳 · 参考清醒间隔 ${g.wakeWindow}` }
  }
  if (props.status.level === 'red') {
    return {
      level: 'alert',
      text: props.status.message?.split('。')[0] || '建议尽快喂养',
    }
  }
  if (props.status.level === 'yellow') {
    return {
      level: 'warn',
      text: props.status.message?.split('。')[0] || '进入喂养窗口期',
    }
  }
  if (props.overview.sleepTip) {
    return { level: 'warn', text: props.overview.sleepTip }
  }
  if (props.status.level === 'green') {
    return { level: 'ok', text: '状态平稳，可留意饥饿信号' }
  }
  if (props.feedingHint) return { level: 'neutral', text: props.feedingHint }
  const msg = props.status.message?.split('。')[0]
  return msg ? { level: 'neutral', text: msg } : null
})

const todayFeed = computed(() => ({
  total: props.overview.feedingTotalMl || 0,
  hasEstimate: (props.overview.feedingEstimatedMl || 0) > 0,
}))

/** 今日喂养进度：日目标中位 + 按当天已过比例的「此刻应到」 */
const feedDayProgress = computed(() => {
  void nowTick.value
  const target = resolveDailyFeedTarget(auth.daysSinceBirth, props.overview.latestWeight, {
    weightDate: props.overview.latestGrowthDate,
    asOfDate: dayjs().format('YYYY-MM-DD'),
  })
  const median = target.median
  const actual = Math.max(0, Number(todayFeed.value.total) || 0)
  const now = dayjs()
  const dayPct = Math.min(1, Math.max(0, (now.hour() * 60 + now.minute()) / (24 * 60)))
  const expectedNow = Math.round(median * dayPct)
  const fillPct = median > 0 ? Math.min(100, Math.round((actual / median) * 100)) : 0
  const timePct = Math.round(dayPct * 100)
  const slack = Math.max(40, Math.round(expectedNow * 0.2))
  let pace = 'ok'
  let paceLabel = '节奏正常'
  if (actual + slack < expectedNow) {
    pace = 'behind'
    paceLabel = '偏慢'
  } else if (actual > expectedNow + slack) {
    pace = 'ahead'
    paceLabel = '偏快'
  }
  let sourceHint = `中位 ${median}（日龄）`
  if (target.source === 'weight' && target.weightKg != null) {
    sourceHint =
      target.weightAgeDays > 0
        ? `中位 ${median}（${target.weightKg}kg · ${target.weightAgeDays}天前）`
        : `中位 ${median}（${target.weightKg}kg）`
  } else if (target.source === 'age_stale' && target.weightAgeDays != null) {
    sourceHint = `中位 ${median}（日龄）· 体重已${target.weightAgeDays}天未记`
  }
  return {
    median,
    actual,
    expectedNow,
    fillPct,
    timePct,
    pace,
    paceLabel,
    caption: `${actual} / 应约 ${expectedNow}`,
    sourceHint,
  }
})

/** 今日睡眠进度：对照月龄建议区间；用建议带区分喂奶的「此刻竖线」 */
const sleepDayProgress = computed(() => {
  void nowTick.value
  const g = getSleepGuidance(auth.daysSinceBirth)
  const minM = g.dailyMin
  const maxM = g.dailyMax
  const midM = Math.round((minM + maxM) / 2)
  const actual = Math.max(0, Number(sleepSoFarMinutes.value) || 0)
  const fillPct = midM > 0 ? Math.min(100, Math.round((actual / midM) * 100)) : 0
  const minPct = midM > 0 ? Math.min(100, Math.round((minM / midM) * 100)) : 0
  const maxPct = midM > 0 ? Math.min(120, Math.round((maxM / midM) * 100)) : 100
  const bandLeft = Math.min(minPct, 100)
  const bandWidth = Math.max(0, Math.min(100, maxPct) - bandLeft)

  const now = dayjs()
  const dayPct = Math.min(1, Math.max(0, (now.hour() * 60 + now.minute()) / (24 * 60)))
  const expectedNow = Math.round(midM * dayPct)
  const slack = Math.max(30, Math.round(expectedNow * 0.25))

  let pace = 'ok'
  let paceLabel = '差不多'
  if (actual + slack < expectedNow) {
    pace = 'behind'
    paceLabel = '偏少'
  } else if (actual >= minM) {
    pace = 'enough'
    paceLabel = '已达下限'
  } else if (actual > expectedNow + slack) {
    pace = 'ahead'
    paceLabel = '够了'
  }

  const actualH = Math.round((actual / 60) * 10) / 10
  const minH = Math.round((minM / 60) * 10) / 10
  const maxH = Math.round((maxM / 60) * 10) / 10

  return {
    actual,
    actualH,
    fillPct,
    bandLeft,
    bandWidth,
    pace,
    paceLabel,
    caption: `已睡 ${actualH}h · 建议 ${minH}–${maxH}h`,
    sourceHint: props.activeSleep ? '含进行中计时 · 仅手记' : '仅手记（睡觉/补记碎觉）',
    totalLabel: g.totalHours,
  }
})

const todaySideStats = computed(() => {
  const pee = Number(props.overview.peeCount) || 0
  const poop = Number(props.overview.poopCount) || 0
  const temp = props.overview.lastTemp
  const spitCount = Number(props.overview.spitCount) || 0
  const spitMl = Number(props.overview.spitTotalMl) || 0
  const solidCount = Number(props.overview.solidCount) || 0
  const items = []
  if (pee > 0) items.push({ key: 'pee', label: '小便', value: String(pee) })
  if (poop > 0) items.push({ key: 'poop', label: '大便', value: String(poop) })
  if (temp != null && temp !== '') items.push({ key: 'temp', label: '体温', value: `${temp}°` })
  if (spitCount > 0 || spitMl > 0) {
    items.push({
      key: 'spit',
      label: '吐奶',
      value: spitMl > 0 ? `${spitMl}ml` : `${spitCount}次`,
    })
  }
  if (solidCount > 0) {
    items.push({ key: 'solid', label: '辅食', value: `${solidCount}次` })
  }
  return items
})

const cardTone = computed(() => {
  if (props.activeSleep) return 'sleep'
  if (props.status.level === 'red') return 'alert'
  if (props.status.level === 'yellow' || props.overview.sleepTip) return 'warn'
  return 'default'
})

/** 喂奶间隔已在 signal 中体现，此处只展示其他洞察 */
const insightAlerts = computed(() =>
  (props.alerts || []).filter((a) => a.id !== 'feeding_overdue')
)

const topInsight = computed(() => insightAlerts.value[0] || null)

const simpleHero = computed(() => {
  void nowTick.value
  const mins =
    props.status.deltaMinutes != null
      ? props.status.deltaMinutes
      : props.status.deltaHours != null
        ? Math.round(props.status.deltaHours * 60)
        : null
  const ago = mins != null ? formatDurationLong(mins) : null
  if (ago) return { headline: ago, sub: '距上次喂奶' }
  const clock = formatClock(props.overview.lastFeedingAt) || props.status.lastTime
  if (clock) return { headline: clock, sub: '上次喂奶时间' }
  return { headline: '—', sub: '还没有喂奶记录' }
})

const isSimple = computed(() => props.variant === 'simple')
</script>

<template>
  <div
    class="moment-card"
    :class="{
      'moment-card--sleep': !isSimple && cardTone === 'sleep',
      'moment-card--warn': cardTone === 'warn',
      'moment-card--alert': cardTone === 'alert',
      'moment-card--simple': isSimple,
    }"
  >
    <template v-if="isSimple">
      <div class="moment-card__head">
        <span class="moment-card__label">此刻</span>
        <span
          v-if="status.level === 'red' || status.level === 'yellow'"
          class="moment-card__badge"
          :class="status.level === 'red' ? 'moment-card__badge--alert' : 'moment-card__badge--warn'"
        >
          {{ status.level === 'red' ? '该喂了' : '留意' }}
        </span>
      </div>

      <div class="moment-card__hero moment-card__hero--simple">
        <div class="moment-card__hero-value">{{ simpleHero.headline }}</div>
        <div class="moment-card__hero-sub">{{ simpleHero.sub }}</div>
      </div>

      <div class="moment-card__today moment-card__today--simple">
        <div class="moment-card__today-feed">
          <span class="moment-card__today-num">{{ todayFeed.total }}</span>
          <span class="moment-card__today-unit">ml</span>
          <span class="moment-card__today-caption">今日喂奶</span>
        </div>
        <div class="moment-card__feed-pace" :class="`moment-card__feed-pace--${feedDayProgress.pace}`">
          <div class="moment-card__feed-track" aria-hidden="true">
            <div class="moment-card__feed-fill" :style="{ width: feedDayProgress.fillPct + '%' }" />
            <div class="moment-card__feed-now" :style="{ left: feedDayProgress.timePct + '%' }" />
          </div>
          <div class="moment-card__feed-pace-meta">
            <span class="moment-card__feed-pace-label">{{ feedDayProgress.paceLabel }}</span>
            <span class="moment-card__feed-pace-cap">{{ feedDayProgress.caption }}</span>
            <span class="moment-card__feed-pace-hint">{{ feedDayProgress.sourceHint }}</span>
          </div>
        </div>
      </div>

      <div
        v-if="signal?.text"
        class="moment-card__signal"
        :class="signal.level ? `moment-card__signal--${signal.level}` : ''"
      >
        {{ signal.text }}
      </div>

      <div
        v-if="topInsight"
        class="moment-card__signal"
        :class="topInsight.level === 'alert' ? 'moment-card__signal--alert' : 'moment-card__signal--warn'"
      >
        <span class="font-extrabold">{{ topInsight.title }}</span>
        <span class="opacity-90"> · {{ topInsight.message }}</span>
      </div>

      <div v-if="activeVaxWatches.length" class="moment-card__vax" @click.stop>
        <button type="button" class="moment-card__vax-head" @click="toggleVax">
          <span class="moment-card__vax-title">
            接种观察 · {{ vaxSummary }}
            <span class="moment-card__vax-meta">{{ activeVaxWatches.length }}项</span>
          </span>
          <span class="moment-card__vax-chev">{{ vaxOpen ? '收起' : '展开' }}</span>
        </button>
        <div v-if="vaxOpen" class="moment-card__vax-body">
          <div v-for="w in activeVaxWatches" :key="w.key" class="moment-card__vax-item">
            <div class="moment-card__vax-item-name">
              {{ w.name }}
              <span>第{{ w.dayIndex }}天 · 剩约{{ w.daysLeft }}天</span>
            </div>
            <p class="moment-card__vax-line"><span>可能</span>{{ w.reaction.reactions }}</p>
            <p class="moment-card__vax-line"><span>持续</span>{{ w.reaction.duration }}</p>
            <p class="moment-card__vax-line"><span>重点</span>{{ w.reaction.watch }}</p>
          </div>
        </div>
      </div>
    </template>

    <template v-else>
    <div class="moment-card__head">
      <div class="moment-card__head-row">
        <span class="moment-card__label">此刻</span>
        <div
          v-if="todaySideStats.length"
          class="moment-card__side-stats"
          aria-label="今日大小便体温吐奶辅食"
        >
          <span
            v-for="s in todaySideStats"
            :key="s.key"
            class="moment-card__side-stat"
            :class="`moment-card__side-stat--${s.key}`"
          >
            <span class="moment-card__side-stat-label">{{ s.label }}</span>
            <span class="moment-card__side-stat-value">{{ s.value }}</span>
          </span>
        </div>
      </div>
      <span
        v-if="signal?.text"
        class="moment-card__signal moment-card__signal--inline"
        :class="signal.level ? `moment-card__signal--${signal.level}` : ''"
      >
        {{ signal.text }}
      </span>
    </div>

    <div class="moment-card__hero">
      <div class="moment-card__hero-value">{{ lastFeed.ago || '—' }}</div>
      <div class="moment-card__hero-sub">
        {{ lastFeed.ago ? '距上次喂奶' : '还没有喂奶记录' }}
      </div>
    </div>

    <div class="moment-card__grid">
      <div class="moment-card__metric">
        <div class="moment-card__metric-label">上次喂奶</div>
        <div class="moment-card__metric-value">{{ lastFeed.clock || '—' }}</div>
        <div v-if="!lastFeed.clock" class="moment-card__metric-sub">还没有记录</div>
      </div>
      <div class="moment-card__metric">
        <div class="moment-card__metric-label">上次尿布</div>
        <div class="moment-card__metric-value">{{ lastDiaper.clock || '—' }}</div>
        <div v-if="!lastDiaper.clock" class="moment-card__metric-sub">还没有记录</div>
      </div>
    </div>

    <div
      v-for="a in insightAlerts"
      :key="a.id"
      class="moment-card__signal"
      :class="a.level === 'alert' ? 'moment-card__signal--alert' : 'moment-card__signal--warn'"
    >
      <span class="font-extrabold">{{ a.title }}</span>
      <span class="opacity-90"> · {{ a.message }}</span>
    </div>

    <div class="moment-card__today">
      <div class="moment-card__metric moment-card__metric--feed">
        <div class="moment-card__metric-head">
          <span class="moment-card__today-num">{{ todayFeed.total }}</span>
          <span class="moment-card__today-unit">ml</span>
          <span class="moment-card__today-caption">
            今日喂奶<span v-if="todayFeed.hasEstimate">（含估算）</span>
          </span>
        </div>
        <div class="moment-card__feed-pace" :class="`moment-card__feed-pace--${feedDayProgress.pace}`">
          <div
            class="moment-card__feed-track"
            role="img"
            :aria-label="`今日喂养进度 ${feedDayProgress.fillPct}%，当前时刻占全天 ${feedDayProgress.timePct}%，${feedDayProgress.paceLabel}`"
          >
            <div class="moment-card__feed-fill" :style="{ width: feedDayProgress.fillPct + '%' }" />
            <div class="moment-card__feed-now" :style="{ left: feedDayProgress.timePct + '%' }" title="当前时刻" />
          </div>
          <div class="moment-card__feed-pace-meta">
            <span class="moment-card__feed-pace-label">{{ feedDayProgress.paceLabel }}</span>
            <span class="moment-card__feed-pace-cap">{{ feedDayProgress.caption }}</span>
            <span class="moment-card__feed-pace-hint">竖线=此刻 · {{ feedDayProgress.sourceHint }}</span>
          </div>
        </div>
      </div>

      <div class="moment-card__metric moment-card__metric--sleep">
        <div class="moment-card__metric-head">
          <span class="moment-card__sleep-num">{{ sleepDayProgress.actualH }}</span>
          <span class="moment-card__sleep-unit">h</span>
          <span class="moment-card__sleep-caption">今日手记睡眠</span>
        </div>
        <div class="moment-card__sleep-pace" :class="`moment-card__sleep-pace--${sleepDayProgress.pace}`">
          <div
            class="moment-card__sleep-track"
            role="img"
            :aria-label="`今日手记睡眠进度 ${sleepDayProgress.fillPct}%，${sleepDayProgress.paceLabel}`"
          >
            <div
              class="moment-card__sleep-band"
              :style="{ left: sleepDayProgress.bandLeft + '%', width: sleepDayProgress.bandWidth + '%' }"
              title="建议区间"
            />
            <div class="moment-card__sleep-fill" :style="{ width: sleepDayProgress.fillPct + '%' }" />
          </div>
          <div class="moment-card__sleep-pace-meta">
            <span class="moment-card__sleep-pace-label">{{ sleepDayProgress.paceLabel }}</span>
            <span class="moment-card__sleep-pace-cap">{{ sleepDayProgress.caption }}</span>
            <span class="moment-card__sleep-pace-hint">淡带=建议区间 · {{ sleepDayProgress.sourceHint }}</span>
          </div>
        </div>
        <button
          v-if="!activeSleep"
          type="button"
          class="moment-card__sleep-nap"
          @click.stop="emit('open-sleep-manual')"
        >
          补记碎觉
        </button>
      </div>
    </div>

    <div v-if="activeVaxWatches.length" class="moment-card__vax" @click.stop>
      <button type="button" class="moment-card__vax-head" @click="toggleVax">
        <span class="moment-card__vax-title">
          接种观察 · {{ vaxSummary }}
          <span class="moment-card__vax-meta">{{ activeVaxWatches.length }}项</span>
        </span>
        <span class="moment-card__vax-chev">{{ vaxOpen ? '收起' : '展开' }}</span>
      </button>
      <div v-if="vaxOpen" class="moment-card__vax-body">
        <div v-for="w in activeVaxWatches" :key="w.key" class="moment-card__vax-item">
          <div class="moment-card__vax-item-name">
            {{ w.name }}
            <span>第{{ w.dayIndex }}天 · 剩约{{ w.daysLeft }}天</span>
          </div>
          <p class="moment-card__vax-line"><span>可能</span>{{ w.reaction.reactions }}</p>
          <p class="moment-card__vax-line"><span>持续</span>{{ w.reaction.duration }}</p>
          <p class="moment-card__vax-line"><span>重点</span>{{ w.reaction.watch }}</p>
        </div>
      </div>
    </div>

    <div v-if="activeSleep" class="moment-card__action-row" @click.stop>
      <button type="button" class="moment-card__end-btn" @click="emit('end-sleep')">
        醒了 · 结束睡眠
      </button>
      <button type="button" class="moment-card__sleep-detail" @click="emit('open-sleep')">
        补录 / 睡姿
      </button>
    </div>
    </template>
  </div>
</template>
