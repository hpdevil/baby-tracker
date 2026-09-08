<script setup>
import { ref, onMounted, computed, watch } from 'vue'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js'
import { Line, Bar } from 'vue-chartjs'
import { statsApi } from '../api'
import { useAuthStore } from '../stores/auth'
import { useThemeStore } from '../stores/theme'
import PageHeader from '../components/PageHeader.vue'
import {
  getFeedingGuidance,
  getSleepGuidance,
  compareFeedingToday,
  TEMP_REF,
} from '../data/guidance'
import { TYPE_LABELS, STATS_FEEDING_KEYS, STATS_FEEDING_LABELS } from '../lib/feedingTypes'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, Title, Tooltip, Legend, Filler)

const auth = useAuthStore()
const theme = useThemeStore()

const DAY_OPTIONS = [
  { value: 7, label: '7天' },
  { value: 14, label: '14天' },
  { value: 30, label: '1个月' },
  { value: 90, label: '3个月' },
]

const days = ref(7)
const rangeMode = ref('preset') // preset | custom
const customFrom = ref('')
const customTo = ref('')
const showCalendar = ref(false)
const calendarDefaultDate = ref([new Date(), new Date()])
const feeding = ref({ data: [], reference: null })
const feedingTypes = ref({ data: [], totals: {} })
const diaper = ref({ data: [] })
const sleep = ref({ data: [], reference: null })
const spit = ref({ data: [] })
const temperature = ref({ data: [], reference: TEMP_REF })
const pumping = ref({ data: [], totals: null })
const growth = ref({
  records: [],
  series: [],
  reference: { weight: [], height: [], currentWeight: null, currentHeight: null },
  genderLabel: '男孩',
  ageDays: 0,
})
const loading = ref(true)
const chartsLoading = ref(false)
const chartsReady = ref(false)
const growthGenderLabel = computed(() => growth.value.genderLabel || auth.genderLabel || '男孩')

const showGrowthForm = ref(false)
const growthForm = ref({ recordDate: new Date().toISOString().slice(0, 10), weight: '', height: '' })

const ageDays = computed(() => auth.daysSinceBirth)
const feedingGuide = computed(() => getFeedingGuidance(ageDays.value))
const sleepGuide = computed(() => getSleepGuidance(ageDays.value))

const statsParams = computed(() => {
  if (rangeMode.value === 'custom' && customFrom.value && customTo.value) {
    return { from: customFrom.value, to: customTo.value }
  }
  return { days: days.value }
})

const rangeLabel = computed(() => {
  if (rangeMode.value === 'custom' && customFrom.value && customTo.value) {
    return `${customFrom.value} ~ ${customTo.value}`
  }
  const opt = DAY_OPTIONS.find((d) => d.value === days.value)
  return opt?.label || `${days.value}天`
})

const calendarMinDate = computed(() => {
  if (auth.birthDate) {
    const d = new Date(auth.birthDate)
    if (!Number.isNaN(d.getTime())) return d
  }
  const d = new Date()
  d.setFullYear(d.getFullYear() - 1)
  return d
})

const calendarMaxDate = computed(() => new Date())

function trimLeading(rows, isEmpty) {
  if (!Array.isArray(rows) || !rows.length) return rows || []
  const i = rows.findIndex((row) => !isEmpty(row))
  if (i <= 0) return rows
  return rows.slice(i)
}

function selectPreset(value) {
  days.value = value
  rangeMode.value = 'preset'
  customFrom.value = ''
  customTo.value = ''
}

function openCustomRange() {
  const end = customTo.value ? new Date(customTo.value) : new Date()
  const start = customFrom.value
    ? new Date(customFrom.value)
    : new Date(end.getTime() - 6 * 24 * 60 * 60 * 1000)
  calendarDefaultDate.value = [start, end]
  showCalendar.value = true
}

function onCalendarConfirm(values) {
  const list = Array.isArray(values) ? values : []
  if (list.length < 2) {
    showCalendar.value = false
    return
  }
  const a = list[0]
  const b = list[list.length - 1]
  const from = formatYmd(a)
  const to = formatYmd(b)
  customFrom.value = from <= to ? from : to
  customTo.value = from <= to ? to : from
  rangeMode.value = 'custom'
  showCalendar.value = false
}

function formatYmd(d) {
  const x = d instanceof Date ? d : new Date(d)
  const y = x.getFullYear()
  const m = String(x.getMonth() + 1).padStart(2, '0')
  const day = String(x.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const FEEDING_TYPE_KEYS = STATS_FEEDING_KEYS

const avgFeeding = computed(() => {
  const d = feeding.value.data.filter((x) => x.totalMl > 0)
  if (!d.length) return 0
  return Math.round(d.reduce((s, x) => s + x.totalMl, 0) / d.length)
})

const feedingAssess = computed(() => compareFeedingToday(avgFeeding.value, ageDays.value))

const chartColors = computed(() => {
  const dark = theme.isDark
  return {
    milk: dark ? '#8EC4B8' : '#1F6B5C',
    milkFill: dark ? 'rgba(142, 196, 184, 0.12)' : 'rgba(31, 107, 92, 0.1)',
    sleep: dark ? '#A8C4E0' : '#2A4A6B',
    sleepFill: dark ? 'rgba(168, 196, 224, 0.12)' : 'rgba(42, 74, 107, 0.1)',
    diaper: dark ? '#E8B090' : '#8B4518',
    diaperFill: dark ? 'rgba(232, 176, 144, 0.2)' : 'rgba(139, 69, 24, 0.15)',
    pee: dark ? '#90CAF9' : '#1565C0',
    peeFill: dark ? 'rgba(144, 202, 249, 0.25)' : 'rgba(21, 101, 192, 0.2)',
    pump: dark ? '#CE93D8' : '#6A1B9A',
    pumpFill: dark ? 'rgba(206, 147, 216, 0.15)' : 'rgba(106, 27, 154, 0.1)',
    spit: dark ? '#E8C0A8' : '#8B4518',
    spitFill: dark ? 'rgba(232, 192, 168, 0.2)' : 'rgba(139, 69, 24, 0.15)',
    spitCount: dark ? '#F0A898' : '#B84A28',
    temp: dark ? '#F0A898' : '#B84A28',
    ref: dark ? 'rgba(237, 228, 218, 0.35)' : 'rgba(90, 70, 50, 0.25)',
    tick: dark ? '#A39E98' : '#6B6560',
    grid: dark ? '#3A3530' : '#E8E2D8',
    fever: dark ? '#EF9A9A' : '#C62828',
    normal: dark ? '#A5D6A7' : '#2E7D32',
  }
})

function bandDataset(label, data, color, dash = [6, 4]) {
  return { label, data, borderColor: color, borderDash: dash, pointRadius: 0, fill: false, borderWidth: 1.5 }
}

const commonOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  interaction: { mode: 'index', intersect: false },
  plugins: {
    legend: { display: false },
    tooltip: {
      backgroundColor: theme.isDark ? '#262320' : '#3D2E22',
      titleFont: { size: 11 },
      bodyFont: { size: 11 },
      padding: 10,
      cornerRadius: 8,
    },
  },
  scales: {
    x: { grid: { display: false }, ticks: { color: chartColors.value.tick, font: { size: 10 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } },
    y: { grid: { color: chartColors.value.grid }, ticks: { color: chartColors.value.tick, font: { size: 10 } }, beginAtZero: true },
  },
}))

const feedingChart = computed(() => {
  const ref = feeding.value.reference || feedingGuide.value
  const labels = feeding.value.data.map((d) => d.label)
  return {
    labels,
    datasets: [
      bandDataset('参考上限', labels.map(() => ref.dailyMlMax || ref.maxMlPerDay), chartColors.value.ref),
      bandDataset('参考下限', labels.map(() => ref.dailyMlMin || ref.minMlPerDay), chartColors.value.ref, [3, 3]),
      {
        label: '实际喂奶 ml',
        data: feeding.value.data.map((d) => d.totalMl),
        borderColor: chartColors.value.milk,
        backgroundColor: chartColors.value.milkFill,
        fill: true,
        tension: 0.35,
        pointRadius: 4,
        pointBackgroundColor: chartColors.value.milk,
        borderWidth: 2.5,
      },
    ],
  }
})

const feedingTypeColors = computed(() => ({
  breast_milk: theme.isDark ? '#8EC4B8' : '#1F6B5C',
  formula: theme.isDark ? '#E8B090' : '#8B4518',
  pumped_milk: theme.isDark ? '#CE93D8' : '#6A1B9A',
  hydrolyzed_hk: theme.isDark ? '#90CAF9' : '#1565C0',
  hydrolyzed_cn: theme.isDark ? '#EF9A9A' : '#C62828',
}))

const feedingTypeChart = computed(() => {
  const labels = feedingTypes.value.data.map((d) => d.label)
  return {
    labels,
    datasets: FEEDING_TYPE_KEYS.map((key) => ({
      label: STATS_FEEDING_LABELS[key] || TYPE_LABELS[key],
      data: feedingTypes.value.data.map((d) => d.byType?.[key]?.totalMl || 0),
      backgroundColor: feedingTypeColors.value[key],
      stack: 'ml',
      borderRadius: 4,
    })),
  }
})

const feedingTypeStackOptions = computed(() => ({
  ...commonOptions.value,
  plugins: {
    ...commonOptions.value.plugins,
    legend: {
      display: true,
      labels: { boxWidth: 10, font: { size: 9 }, color: chartColors.value.tick },
    },
  },
  scales: {
    ...commonOptions.value.scales,
    x: { ...commonOptions.value.scales.x, stacked: true },
    y: { ...commonOptions.value.scales.y, stacked: true },
  },
}))

const feedingLegend = computed(() => ({
  ...commonOptions.value,
  plugins: {
    ...commonOptions.value.plugins,
    legend: {
      display: true,
      labels: { boxWidth: 10, font: { size: 9 }, color: chartColors.value.tick },
    },
  },
}))

const sleepChart = computed(() => {
  const ref = sleep.value.reference || sleepGuide.value
  const labels = sleep.value.data.map((d) => d.label)
  const min = ref.minMinutes || ref.dailyMin
  const max = ref.maxMinutes || ref.dailyMax
  return {
    labels,
    datasets: [
      bandDataset('参考上限', labels.map(() => max), chartColors.value.ref),
      bandDataset('参考下限', labels.map(() => min), chartColors.value.ref, [3, 3]),
      {
        label: '估算睡眠(分)',
        data: sleep.value.data.map((d) => d.estimatedMinutes),
        borderColor: chartColors.value.sleep,
        backgroundColor: chartColors.value.sleepFill,
        fill: true,
        tension: 0.35,
        pointRadius: 4,
        borderWidth: 2.5,
        spanGaps: true,
      },
      {
        label: '手记睡眠(分)',
        data: sleep.value.data.map((d) => d.minutes || null),
        borderColor: chartColors.value.pee,
        backgroundColor: 'transparent',
        fill: false,
        tension: 0.35,
        pointRadius: 3,
        borderWidth: 1.5,
        borderDash: [4, 3],
        spanGaps: true,
      },
    ],
  }
})

const diaperPeeChart = computed(() => ({
  labels: diaper.value.data.map((d) => d.label),
  datasets: [{
    label: '小便次数',
    data: diaper.value.data.map((d) => d.pee),
    backgroundColor: chartColors.value.peeFill,
    borderColor: chartColors.value.pee,
    borderWidth: 1.5,
    borderRadius: 8,
  }],
}))

const diaperPoopChart = computed(() => ({
  labels: diaper.value.data.map((d) => d.label),
  datasets: [{
    label: '大便次数',
    data: diaper.value.data.map((d) => d.poop),
    backgroundColor: chartColors.value.diaperFill,
    borderColor: chartColors.value.diaper,
    borderWidth: 1.5,
    borderRadius: 8,
  }],
}))

const pumpingChart = computed(() => {
  const labels = pumping.value.data.map((d) => d.label)
  return {
    labels,
    datasets: [{
      label: '泵奶合计 ml',
      data: pumping.value.data.map((d) => d.totalMl),
      borderColor: chartColors.value.pump,
      backgroundColor: chartColors.value.pumpFill,
      fill: true,
      tension: 0.35,
      pointRadius: 4,
      borderWidth: 2.5,
    }],
  }
})

const pumpingSideChart = computed(() => {
  const labels = pumping.value.data.map((d) => d.label)
  const leftColor = theme.isDark ? '#CE93D8' : '#6A1B9A'
  const rightColor = theme.isDark ? '#80CBC4' : '#00796B'
  return {
    labels,
    datasets: [
      {
        label: '左侧 ml',
        data: pumping.value.data.map((d) => d.leftMl || 0),
        backgroundColor: leftColor,
        stack: 'side',
        borderRadius: 4,
      },
      {
        label: '右侧 ml',
        data: pumping.value.data.map((d) => d.rightMl || 0),
        backgroundColor: rightColor,
        stack: 'side',
        borderRadius: 4,
      },
    ],
  }
})

const pumpingSideOptions = computed(() => ({
  ...commonOptions.value,
  plugins: {
    ...commonOptions.value.plugins,
    legend: {
      display: true,
      labels: { boxWidth: 10, font: { size: 9 }, color: chartColors.value.tick },
    },
  },
  scales: {
    ...commonOptions.value.scales,
    x: { ...commonOptions.value.scales.x, stacked: true },
    y: { ...commonOptions.value.scales.y, stacked: true },
  },
}))

const pumpingSideTotals = computed(() => pumping.value.totals || null)

const spitChart = computed(() => {
  const labels = spit.value.data.map((d) => d.label)
  return {
    labels,
    datasets: [
      {
        label: '吐奶量 ml',
        data: spit.value.data.map((d) => d.totalMl),
        borderColor: chartColors.value.spit,
        backgroundColor: chartColors.value.spitFill,
        fill: true,
        tension: 0.35,
        pointRadius: 4,
        pointBackgroundColor: chartColors.value.spit,
        borderWidth: 2.5,
        yAxisID: 'y',
      },
      {
        label: '次数',
        data: spit.value.data.map((d) => d.count),
        borderColor: chartColors.value.spitCount,
        backgroundColor: 'transparent',
        fill: false,
        tension: 0.35,
        pointRadius: 3,
        borderWidth: 1.5,
        borderDash: [4, 3],
        yAxisID: 'y1',
      },
    ],
  }
})

const spitChartOptions = computed(() => ({
  ...feedingLegend.value,
  scales: {
    ...commonOptions.value.scales,
    y: { ...commonOptions.value.scales.y, position: 'left' },
    y1: {
      ...commonOptions.value.scales.y,
      position: 'right',
      grid: { drawOnChartArea: false },
      ticks: { ...commonOptions.value.scales.y.ticks, stepSize: 1 },
    },
  },
}))

const avgSpitMl = computed(() => {
  const d = spit.value.data.filter((x) => x.totalMl > 0)
  if (!d.length) return 0
  return Math.round((d.reduce((s, x) => s + x.totalMl, 0) / d.length) * 10) / 10
})

function saneTemp(v) {
  const n = Number(v)
  return Number.isFinite(n) && n >= 34 && n <= 42 ? n : null
}

function saneWeight(v) {
  const n = Number(v)
  return Number.isFinite(n) && n >= 1.5 && n <= 30 ? n : null
}

function saneHeight(v) {
  const n = Number(v)
  return Number.isFinite(n) && n >= 35 && n <= 120 ? n : null
}

function scaleOptions(values, padRatio = 0.12, hardMin = null, hardMax = null) {
  const nums = values.filter((v) => v != null && Number.isFinite(Number(v))).map(Number)
  if (!nums.length) {
    return {
      beginAtZero: false,
      ...(hardMin != null ? { suggestedMin: hardMin } : {}),
      ...(hardMax != null ? { suggestedMax: hardMax } : {}),
    }
  }
  let min = Math.min(...nums)
  let max = Math.max(...nums)
  if (hardMin != null) min = Math.min(min, hardMin)
  if (hardMax != null) max = Math.max(max, hardMax)
  const pad = Math.max((max - min) * padRatio, 0.2)
  return {
    beginAtZero: false,
    suggestedMin: Math.max(0, min - pad),
    suggestedMax: max + pad,
  }
}

const tempChart = computed(() => {
  const ref = temperature.value.reference || TEMP_REF
  const rows = temperature.value.data
    .map((d) => ({ label: d.label, avg: saneTemp(d.avg) }))
    .filter((d) => d.avg != null)
  const labels = rows.map((d) => d.label)
  return {
    labels,
    datasets: [
      bandDataset('发热线 38°C', labels.map(() => ref.fever), chartColors.value.fever, [4, 4]),
      bandDataset('正常上限', labels.map(() => ref.normalMax), chartColors.value.normal, [2, 2]),
      {
        label: '日均体温',
        data: rows.map((d) => d.avg),
        borderColor: chartColors.value.temp,
        backgroundColor: 'transparent',
        spanGaps: true,
        tension: 0.3,
        pointRadius: 5,
        borderWidth: 2.5,
      },
    ],
  }
})

const tempChartOptions = computed(() => {
  const vals = tempChart.value.datasets.flatMap((ds) => ds.data)
  const y = scaleOptions(vals, 0.15, TEMP_REF.normalMin, TEMP_REF.fever)
  return {
    ...commonOptions.value,
    scales: {
      ...commonOptions.value.scales,
      y: {
        ...commonOptions.value.scales.y,
        ...y,
      },
    },
  }
})

const growthWeightChart = computed(() => {
  const series = (growth.value.series || [])
    .map((d) => ({ label: d.label, weight: saneWeight(d.weight) }))
    .filter((d) => d.weight != null)
  const band = growth.value.reference?.currentWeight
  const labels = series.map((d) => d.label)
  const datasets = []
  if (band && labels.length) {
    datasets.push(bandDataset(`WHO P97 (${band.month}月)`, labels.map(() => band.p97), chartColors.value.ref))
    datasets.push({
      label: `WHO P50 (${band.month}月)`,
      data: labels.map(() => band.p50),
      borderColor: chartColors.value.ref,
      pointRadius: 0,
      fill: false,
      borderWidth: 2,
    })
    datasets.push(bandDataset(`WHO P3 (${band.month}月)`, labels.map(() => band.p3), chartColors.value.ref, [3, 3]))
  }
  datasets.push({
    label: '宝宝体重 kg',
    data: series.map((d) => d.weight),
    borderColor: chartColors.value.milk,
    backgroundColor: chartColors.value.milk,
    pointRadius: 6,
    borderWidth: 2.5,
    spanGaps: true,
    tension: 0.25,
  })
  return { labels, datasets }
})

const growthHeightChart = computed(() => {
  const series = (growth.value.series || [])
    .map((d) => ({ label: d.label, height: saneHeight(d.height) }))
    .filter((d) => d.height != null)
  const band = growth.value.reference?.currentHeight
  const labels = series.map((d) => d.label)
  const datasets = []
  if (band && labels.length) {
    datasets.push(bandDataset(`WHO P97 (${band.month}月)`, labels.map(() => band.p97), chartColors.value.ref))
    datasets.push({
      label: `WHO P50 (${band.month}月)`,
      data: labels.map(() => band.p50),
      borderColor: chartColors.value.ref,
      pointRadius: 0,
      fill: false,
      borderWidth: 2,
    })
    datasets.push(bandDataset(`WHO P3 (${band.month}月)`, labels.map(() => band.p3), chartColors.value.ref, [3, 3]))
  }
  datasets.push({
    label: '宝宝身长 cm',
    data: series.map((d) => d.height),
    borderColor: chartColors.value.diaper,
    pointRadius: 6,
    borderWidth: 2.5,
    spanGaps: true,
    tension: 0.25,
  })
  return { labels, datasets }
})

const growthLegendOptions = computed(() => ({
  ...commonOptions.value,
  plugins: {
    ...commonOptions.value.plugins,
    legend: {
      display: true,
      labels: { boxWidth: 10, font: { size: 9 }, color: chartColors.value.tick },
    },
  },
}))

const growthWeightOptions = computed(() => {
  const vals = growthWeightChart.value.datasets.flatMap((ds) => ds.data)
  const y = scaleOptions(vals, 0.1)
  return {
    ...growthLegendOptions.value,
    scales: {
      ...commonOptions.value.scales,
      y: {
        ...commonOptions.value.scales.y,
        ...y,
      },
    },
  }
})

const growthHeightOptions = computed(() => {
  const vals = growthHeightChart.value.datasets.flatMap((ds) => ds.data)
  const y = scaleOptions(vals, 0.08)
  return {
    ...growthLegendOptions.value,
    scales: {
      ...commonOptions.value.scales,
      y: {
        ...commonOptions.value.scales.y,
        ...y,
      },
    },
  }
})

async function loadCore() {
  loading.value = true
  chartsReady.value = false
  auth.refreshAgeDays()
  try {
    const params = statsParams.value
    const [f, ft] = await Promise.all([
      statsApi.feeding(params),
      statsApi.feedingTypes(params),
    ])
    feeding.value = {
      data: trimLeading(f.data.data, (d) => !(d.totalMl > 0)),
      reference: f.data.reference,
    }
    feedingTypes.value = {
      data: trimLeading(ft.data.data, (d) => {
        const by = d.byType || {}
        return !Object.values(by).some((x) => (x?.totalMl || 0) > 0)
      }),
      totals: ft.data.totals,
    }
  } catch (err) {
    console.error(err)
  } finally {
    loading.value = false
  }
  loadCharts()
}

async function loadCharts() {
  chartsLoading.value = true
  try {
    const params = statsParams.value
    const [d, s, t, p, g, sp] = await Promise.all([
      statsApi.diaper(params),
      statsApi.sleep(params),
      statsApi.temperature(params),
      statsApi.pumping(params),
      statsApi.growth(params),
      statsApi.spit(params),
    ])
    diaper.value = {
      data: trimLeading(d.data.data, (row) => !(row.total > 0 || row.pee > 0 || row.poop > 0)),
    }
    sleep.value = {
      data: trimLeading(
        s.data.data,
        (row) => !(row.estimatedMinutes > 0 || row.minutes > 0)
      ),
      reference: s.data.reference,
    }
    temperature.value = {
      data: trimLeading(t.data.data, (row) => row.avg == null && row.max == null && !(row.count > 0)),
      reference: t.data.reference,
    }
    pumping.value = {
      data: trimLeading(p.data.data, (row) => !(row.totalMl > 0)),
      totals: p.data.totals || null,
    }
    const growthData = g.data
    growth.value = {
      ...growthData,
      series: trimLeading(
        growthData.series || [],
        (row) => row.weight == null && row.height == null
      ),
    }
    spit.value = {
      data: trimLeading(sp.data.data, (row) => !(row.count > 0 || row.totalMl > 0)),
    }
    chartsReady.value = true
  } catch (err) {
    console.error(err)
  } finally {
    chartsLoading.value = false
  }
}

async function loadStats() {
  await loadCore()
}

async function saveGrowth() {
  const weight = growthForm.value.weight !== '' && growthForm.value.weight != null
    ? Number(growthForm.value.weight)
    : null
  const height = growthForm.value.height !== '' && growthForm.value.height != null
    ? Number(growthForm.value.height)
    : null
  if (weight == null && height == null) {
    const { showToast } = await import('vant')
    showToast('请至少填写体重或身长')
    return
  }
  try {
    await statsApi.addGrowth({
      recordDate: growthForm.value.recordDate,
      weight: Number.isFinite(weight) ? weight : null,
      height: Number.isFinite(height) ? height : null,
    })
    showGrowthForm.value = false
    growthForm.value = { recordDate: new Date().toISOString().slice(0, 10), weight: '', height: '' }
    const { data } = await statsApi.growth(statsParams.value)
    growth.value = {
      ...data,
      series: trimLeading(data.series || [], (row) => row.weight == null && row.height == null),
    }
  } catch (err) {
    const { showFailToast } = await import('vant')
    showFailToast(err.message || '保存失败')
  }
}

watch(statsParams, loadStats, { deep: true })
onMounted(loadStats)
</script>

<template>
  <div class="pb-8">
    <PageHeader title="成长报表" />

    <div class="px-4 md:px-6 mb-3">
      <div class="card px-4 py-3 flex items-center justify-between gap-3">
        <div>
          <div class="text-xs font-semibold text-muted">宝宝当前月龄参考</div>
          <div class="text-lg font-extrabold text-cocoa mt-0.5">
            出生第 <span class="tabular-nums text-btn-milk-text">{{ ageDays }}</span> 天
          </div>
        </div>
        <span class="stat-badge">WHO · AAP</span>
      </div>
    </div>

    <div class="px-4 md:px-6 flex flex-wrap items-center gap-2 mb-2">
      <button
        v-for="d in DAY_OPTIONS"
        :key="d.value"
        type="button"
        class="px-4 py-2.5 rounded-full text-xs font-bold btn-chip min-h-10"
        :class="{ 'btn-chip--active': rangeMode === 'preset' && days === d.value }"
        @click="selectPreset(d.value)"
      >
        {{ d.label }}
      </button>
      <button
        type="button"
        class="px-4 py-2.5 rounded-full text-xs font-bold btn-chip min-h-10"
        :class="{ 'btn-chip--active': rangeMode === 'custom' }"
        @click="openCustomRange"
      >
        自定义
      </button>
    </div>
    <p class="px-4 md:px-6 mb-4 text-[11px] font-semibold text-muted">
      当前范围 · {{ rangeLabel }}
      <span v-if="rangeMode === 'preset'"> · 图表从有数据日起展示</span>
    </p>

    <van-calendar
      v-model:show="showCalendar"
      type="range"
      title="选择统计区间"
      allow-same-day
      :min-date="calendarMinDate"
      :max-date="calendarMaxDate"
      :default-date="calendarDefaultDate"
      @confirm="onCalendarConfirm"
    />

    <van-loading v-if="loading" class="flex justify-center py-10" />

    <template v-else>
      <div class="px-4 md:px-6 space-y-4">
        <div class="stat-card">
          <div class="flex items-start justify-between gap-2">
            <div>
              <h3 class="stat-card__title">喂奶量趋势</h3>
              <p class="stat-card__ref">
                第{{ ageDays }}天建议 {{ feedingGuide.dailyMlMin }}-{{ feedingGuide.dailyMlMax }}ml/天 · {{ feedingGuide.feedsPerDay }} · {{ feedingGuide.perFeed }}
              </p>
              <p class="text-xs font-bold mt-1" :class="feedingAssess.level === 'warn' ? 'text-status-warn' : 'text-btn-milk-text'">
                {{ feedingAssess.text }}
              </p>
            </div>
            <div v-if="avgFeeding" class="text-right shrink-0">
              <div class="text-lg font-bold text-btn-milk-text tabular-nums">{{ avgFeeding }}</div>
              <div class="text-[10px] font-semibold text-muted">日均 ml</div>
            </div>
          </div>
          <div class="stat-card__chart">
            <Line :data="feedingChart" :options="feedingLegend" />
          </div>
        </div>

        <div class="stat-card">
          <h3 class="stat-card__title">喂奶按类型</h3>
          <p class="stat-card__ref">每日各类型计量合计（ml）· 堆叠柱状图</p>
          <div v-if="feedingTypes.totals" class="flex flex-wrap gap-2 mb-2 text-[10px] font-bold text-cocoa">
            <span v-for="key in FEEDING_TYPE_KEYS" :key="key" class="px-2 py-0.5 rounded-full bg-surface border border-border-soft tabular-nums">
              {{ STATS_FEEDING_LABELS[key] || TYPE_LABELS[key] }} {{ feedingTypes.totals[key]?.totalMl || 0 }} ml
            </span>
          </div>
          <div class="stat-card__chart">
            <Bar :data="feedingTypeChart" :options="feedingTypeStackOptions" />
          </div>
        </div>

        <van-loading v-if="chartsLoading && !chartsReady" class="flex justify-center py-6" />

        <template v-if="chartsReady">
        <div class="stat-card">
          <h3 class="stat-card__title">泵奶合计</h3>
          <p class="stat-card__ref">每日泵出总量（ml）</p>
          <div class="stat-card__chart">
            <Line :data="pumpingChart" :options="feedingLegend" />
          </div>
        </div>

        <div class="stat-card">
          <h3 class="stat-card__title">泵奶左右比例</h3>
          <p class="stat-card__ref">按日左右侧计量堆叠 · 仅统计有分侧记录的量</p>
          <div v-if="pumpingSideTotals && (pumpingSideTotals.leftMl > 0 || pumpingSideTotals.rightMl > 0)" class="mb-3">
            <div class="flex justify-between text-[11px] font-bold text-cocoa mb-1.5">
              <span>左 {{ pumpingSideTotals.leftMl }} ml · {{ pumpingSideTotals.leftPct ?? 0 }}%</span>
              <span>右 {{ pumpingSideTotals.rightMl }} ml · {{ pumpingSideTotals.rightPct ?? 0 }}%</span>
            </div>
            <div class="h-2.5 rounded-full overflow-hidden flex bg-surface border border-border-soft">
              <div
                class="h-full"
                :style="{
                  width: `${pumpingSideTotals.leftPct || 0}%`,
                  background: theme.isDark ? '#CE93D8' : '#6A1B9A',
                }"
              />
              <div
                class="h-full"
                :style="{
                  width: `${pumpingSideTotals.rightPct || 0}%`,
                  background: theme.isDark ? '#80CBC4' : '#00796B',
                }"
              />
            </div>
          </div>
          <div class="stat-card__chart">
            <Bar :data="pumpingSideChart" :options="pumpingSideOptions" />
          </div>
        </div>

        <div class="stat-card">
          <div class="flex items-start justify-between gap-2">
            <div>
              <h3 class="stat-card__title">吐奶</h3>
              <p class="stat-card__ref">实线为每日吐出量（ml）· 虚线为次数</p>
            </div>
            <div v-if="avgSpitMl" class="text-right shrink-0">
              <div class="text-lg font-bold text-btn-spit-text tabular-nums">{{ avgSpitMl }}</div>
              <div class="text-[10px] font-semibold text-muted">有吐日均 ml</div>
            </div>
          </div>
          <div class="stat-card__chart">
            <Line :data="spitChart" :options="spitChartOptions" />
          </div>
        </div>

        <div class="stat-card">
          <h3 class="stat-card__title">睡眠时长</h3>
          <p class="stat-card__ref">
            第{{ ageDays }}天参考 {{ sleepGuide.totalHours }}/天 · 实线为估算（清醒倒算）· 虚线为手记
          </p>
          <div class="stat-card__chart">
            <Line :data="sleepChart" :options="feedingLegend" />
          </div>
        </div>

        <div class="stat-card">
          <h3 class="stat-card__title">体温记录</h3>
          <p class="stat-card__ref">
            腋温正常 {{ TEMP_REF.normalMin }}-{{ TEMP_REF.normalMax }}°C · ≥{{ TEMP_REF.fever }}°C 为发热
          </p>
          <div class="stat-card__chart">
            <Line :data="tempChart" :options="tempChartOptions" />
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div class="stat-card">
            <h3 class="stat-card__title">小便次数</h3>
            <p class="stat-card__ref">「都有」会计入小便 +1</p>
            <div class="stat-card__chart">
              <Bar :data="diaperPeeChart" :options="commonOptions" />
            </div>
          </div>
          <div class="stat-card">
            <h3 class="stat-card__title">大便次数</h3>
            <p class="stat-card__ref">「都有」会计入大便 +1</p>
            <div class="stat-card__chart">
              <Bar :data="diaperPoopChart" :options="commonOptions" />
            </div>
          </div>
        </div>

        <div class="stat-card">
          <div class="flex items-center justify-between mb-1">
            <h3 class="stat-card__title">体重 · WHO {{ growthGenderLabel }}</h3>
            <button type="button" class="text-xs font-bold text-btn-milk-text" @click="showGrowthForm = true">+ 记录</button>
          </div>
          <p class="stat-card__ref">
            按所选 {{ days }} 天展示实测点 · 虚线为当前月龄 WHO P3/P50/P97
          </p>
          <div class="stat-card__chart">
            <Line :data="growthWeightChart" :options="growthWeightOptions" />
          </div>
        </div>

        <div class="stat-card">
          <div class="flex items-center justify-between mb-1">
            <h3 class="stat-card__title">身长 · WHO {{ growthGenderLabel }}</h3>
            <button type="button" class="text-xs font-bold text-btn-milk-text" @click="showGrowthForm = true">+ 记录</button>
          </div>
          <p class="stat-card__ref">与体重共用查询天数；可只记身长</p>
          <div class="stat-card__chart stat-card__chart--tall">
            <Line :data="growthHeightChart" :options="growthHeightOptions" />
          </div>
          <p v-if="growth.records.length" class="text-xs font-semibold text-muted mt-2">
            本区间已记录 {{ growth.records.length }} 次 · WHO 生长标准
          </p>
        </div>
        </template>
      </div>
    </template>

    <van-popup v-model:show="showGrowthForm" position="bottom" round>
      <div class="p-5 pb-8 safe-bottom bg-warm">
        <h3 class="text-center font-bold text-cocoa mb-4">记录成长数据</h3>
        <p class="text-xs font-medium text-muted text-center mb-4">体重、身长可同时填，也可只填一项</p>
        <div class="space-y-3">
          <label class="block">
            <span class="text-sm font-semibold text-muted px-1">日期</span>
            <input
              v-model="growthForm.recordDate"
              type="date"
              class="mt-1 w-full py-3 px-3 rounded-xl border border-border-soft bg-surface font-semibold text-cocoa"
            />
          </label>
          <label class="block">
            <span class="text-sm font-semibold text-muted px-1">体重 kg</span>
            <input
              v-model="growthForm.weight"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              placeholder="如 4.5"
              class="mt-1 w-full py-3 px-3 rounded-xl border border-border-soft bg-surface font-semibold text-cocoa"
            />
          </label>
          <label class="block">
            <span class="text-sm font-semibold text-muted px-1">身长 cm</span>
            <input
              v-model="growthForm.height"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              placeholder="如 55.5"
              class="mt-1 w-full py-3 px-3 rounded-xl border border-border-soft bg-surface font-semibold text-cocoa"
            />
          </label>
        </div>
        <van-button type="primary" block round class="!mt-4 !h-12 !font-bold" @click="saveGrowth">保存</van-button>
      </div>
    </van-popup>
  </div>
</template>
