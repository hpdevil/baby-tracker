import { ref, onMounted, computed, watch } from 'vue'
import dayjs from 'dayjs'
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
import { statsApi } from '../api'
import { useAuthStore } from '../stores/auth'
import { useThemeStore } from '../stores/theme'
import {
  getFeedingGuidance,
  getSleepGuidance,
  compareFeedingToday,
  compareSleepToday,
  TEMP_REF,
} from '../data/guidance'
import { TYPE_LABELS, STATS_FEEDING_KEYS, STATS_FEEDING_LABELS } from '../lib/feedingTypes'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, Title, Tooltip, Legend, Filler)

export function useStatsPage() {
  const auth = useAuthStore()
  const theme = useThemeStore()

  const DAY_OPTIONS = [
    { value: 7, label: '7日' },
    { value: 14, label: '14日' },
    { value: 30, label: '1月' },
    { value: 90, label: '3月' },
  ]

  const days = ref(7)
  const rangeMode = ref('preset') // preset | custom
  const customFrom = ref('')
  const customTo = ref('')
  const showCalendar = ref(false)
  const calendarDefaultDate = ref([new Date(), new Date()])
  const feeding = ref({ data: [], reference: null })
  const feedingTypes = ref({ data: [], totals: {} })
  const feedingIntervals = ref({ data: [], summary: null, reference: null })
  const diaper = ref({ data: [] })
  const sleep = ref({ data: [], reference: null })
  const spit = ref({ data: [] })
  const solids = ref({ data: [] })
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
  const loadError = ref('')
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

  const avgSleepMinutes = computed(() => {
    const d = (sleep.value.data || []).filter((x) => (Number(x.minutes) || 0) > 0)
    if (!d.length) return null
    const sum = d.reduce((s, x) => s + (Number(x.minutes) || 0), 0)
    return Math.round(sum / d.length)
  })

  const sleepAssess = computed(() =>
    compareSleepToday(avgSleepMinutes.value || 0, ageDays.value)
  )

  const avgPoopPerDay = computed(() => {
    const d = (diaper.value.data || []).filter((x) => (x.poop || 0) > 0 || (x.total || 0) > 0)
    if (!d.length) return null
    return Math.round((d.reduce((s, x) => s + (Number(x.poop) || 0), 0) / d.length) * 10) / 10
  })

  /** 区间顶部「一句话」结论卡 */
  const rangeHighlights = computed(() => {
    const feedGuide = feedingGuide.value
    const cards = []
    cards.push({
      key: 'feed',
      title: '喂奶量',
      value: avgFeeding.value ? `${avgFeeding.value} ml` : '—',
      hint: (feedingAssess.value?.text || `参考 ${feedGuide.dailyMlMin}-${feedGuide.dailyMlMax}ml/天`).replace(
        /今日/g,
        '日均'
      ),
      level: feedingAssess.value?.level || 'neutral',
    })
    cards.push({
      key: 'interval',
      title: '喂奶间隔',
      value: avgIntervalHours.value != null ? `${avgIntervalHours.value} h` : '—',
      hint: intervalAssess.value?.text?.replace(/已排除[^。]*。?/g, '').trim() || '多记几顿后再看',
      level: intervalAssess.value?.level === 'warn' ? 'warn' : 'ok',
    })
    const sleepHours =
      avgSleepMinutes.value != null
        ? `${Math.round((avgSleepMinutes.value / 60) * 10) / 10} h`
        : '—'
    cards.push({
      key: 'sleep',
      title: '睡眠',
      value: sleepHours,
      hint: (sleepAssess.value?.text || sleepGuide.value?.hint || '参考全天睡眠').replace(/今日/g, '日均'),
      level: sleepAssess.value?.level || 'neutral',
    })
    if (avgPoopPerDay.value != null) {
      cards.push({
        key: 'poop',
        title: '大便',
        value: `${avgPoopPerDay.value} 次/天`,
        hint: avgPoopPerDay.value < 0.5 ? '偏少，结合性状观察' : '按日均次数',
        level: avgPoopPerDay.value < 0.5 ? 'warn' : 'ok',
      })
    }
    return cards
  })

  const chartColors = computed(() => {
    if (theme.isBlack) {
      return {
        milk: '#E8D48B',
        milkFill: 'rgba(232, 212, 139, 0.14)',
        sleep: '#A8B8D0',
        sleepFill: 'rgba(168, 184, 208, 0.12)',
        diaper: '#E0C8A0',
        diaperFill: 'rgba(224, 200, 160, 0.18)',
        pee: '#7EB6FF',
        peeFill: 'rgba(126, 182, 255, 0.2)',
        pump: '#D4A0E8',
        pumpFill: 'rgba(212, 160, 232, 0.14)',
        pumpRight: '#80CBC4',
        spit: '#E0B8C4',
        spitFill: 'rgba(224, 184, 196, 0.16)',
        spitCount: '#FF8A7A',
        solid: '#E8C48A',
        solidFill: 'rgba(232, 196, 138, 0.18)',
        solidNew: '#C4785A',
        temp: '#FF9F7A',
        ref: 'rgba(232, 212, 139, 0.28)',
        tick: '#8E8E93',
        grid: '#2C2C2E',
        fever: '#FF453A',
        normal: '#30D158',
      }
    }
    if (theme.isDora) {
      return {
        milk: '#03ADF0',
        milkFill: 'rgba(3, 173, 240, 0.14)',
        sleep: '#5A9EC8',
        sleepFill: 'rgba(90, 158, 200, 0.14)',
        diaper: '#FED037',
        diaperFill: 'rgba(254, 208, 55, 0.2)',
        pee: '#2B9FE8',
        peeFill: 'rgba(43, 159, 232, 0.2)',
        pump: '#098476',
        pumpFill: 'rgba(9, 132, 118, 0.14)',
        pumpRight: '#FED037',
        spit: '#F8AAC0',
        spitFill: 'rgba(248, 170, 192, 0.2)',
        spitCount: '#E61737',
        solid: '#FED037',
        solidFill: 'rgba(254, 208, 55, 0.22)',
        solidNew: '#E61737',
        temp: '#E61737',
        ref: 'rgba(1, 111, 173, 0.28)',
        tick: '#5A7A8A',
        grid: '#C8E4F4',
        fever: '#E61737',
        normal: '#098476',
      }
    }
    const dark = theme.isDark
    return {
      milk: dark ? '#A8C4B4' : '#5A7A62',
      milkFill: dark ? 'rgba(168, 196, 180, 0.16)' : 'rgba(90, 122, 98, 0.12)',
      sleep: dark ? '#A8B8C8' : '#4A5C6A',
      sleepFill: dark ? 'rgba(168, 184, 200, 0.14)' : 'rgba(74, 92, 106, 0.1)',
      diaper: dark ? '#D4C0A8' : '#6B5E54',
      diaperFill: dark ? 'rgba(212, 192, 168, 0.2)' : 'rgba(107, 94, 84, 0.16)',
      pee: dark ? '#C4B8A8' : '#7A8A7C',
      peeFill: dark ? 'rgba(196, 184, 168, 0.22)' : 'rgba(122, 138, 124, 0.22)',
      pump: dark ? '#B8C4A8' : '#5A7A62',
      pumpFill: dark ? 'rgba(184, 196, 168, 0.16)' : 'rgba(90, 122, 98, 0.12)',
      pumpRight: dark ? '#D4C0A8' : '#6B5E54',
      spit: dark ? '#D8B0B8' : '#6B5E54',
      spitFill: dark ? 'rgba(216, 176, 184, 0.18)' : 'rgba(107, 94, 84, 0.12)',
      spitCount: dark ? '#E0C8A0' : '#8D6A62',
      solid: dark ? '#E0C8A0' : '#6B5E54',
      solidFill: dark ? 'rgba(224, 200, 160, 0.18)' : 'rgba(107, 94, 84, 0.14)',
      solidNew: dark ? '#C8A070' : '#A07A48',
      temp: dark ? '#E0B8A8' : '#6B5E54',
      ref: dark ? 'rgba(243, 238, 232, 0.28)' : 'rgba(138, 129, 120, 0.45)',
      tick: dark ? '#A89F96' : '#8A8178',
      grid: dark ? '#3A3530' : '#E8E4DC',
      fever: dark ? '#D8B0B0' : '#8D6A62',
      normal: dark ? '#A8C4B4' : '#5A7A62',
    }
  })

  function bandDataset(label, data, color, dash = [6, 4]) {
    return { label, data, borderColor: color, borderDash: dash, pointRadius: 0, fill: false, borderWidth: 1.25 }
  }

  /** 折线不画点，靠悬停热区读数，天数多时也不挤 */
  function lineMarkStyle(_count, { secondary = false } = {}) {
    return {
      pointRadius: 0,
      pointHoverRadius: 4,
      pointHitRadius: 14,
      borderWidth: secondary ? 1.35 : 2,
    }
  }

  function ageDaysOn(ymd) {
    const birth = auth.birthDate
    if (!birth || !ymd) return ageDays.value
    const a = dayjs(String(ymd).slice(0, 10)).startOf('day')
    const b = dayjs(birth).startOf('day')
    if (!a.isValid() || !b.isValid()) return ageDays.value
    return Math.max(0, a.diff(b, 'day'))
  }

  function feedingRefOn(ymd) {
    return getFeedingGuidance(ageDaysOn(ymd))
  }

  function sleepRefOn(ymd) {
    return getSleepGuidance(ageDaysOn(ymd))
  }

  function whoBandOn(ymd, kind) {
    const table = growth.value.reference?.[kind] || []
    if (!table.length) return null
    const month = Math.min(6, Math.max(0, Math.round(ageDaysOn(ymd) / 30.44)))
    return table.find((row) => row.month === month) || table[table.length - 1]
  }

  const magazineLight = computed(() => !theme.isBlack && !theme.isDora && !theme.isDark)
  const magazineNight = computed(() => !theme.isBlack && !theme.isDora && theme.isDark)

  const commonOptions = computed(() => ({
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    datasets: {
      bar: {
        borderRadius: 6,
        maxBarThickness: 22,
        categoryPercentage: 0.68,
        barPercentage: 0.82,
        borderSkipped: false,
        borderWidth: 0,
        inflateAmount: 0,
      },
    },
    plugins: {
      legend: { display: false },
      tooltip: magazineLight.value || magazineNight.value
        ? {
            backgroundColor: magazineNight.value ? '#211E1B' : '#FCFAF6',
            titleColor: magazineNight.value ? '#F3EEE8' : '#332D28',
            bodyColor: magazineNight.value ? '#F3EEE8' : '#332D28',
            borderColor: magazineNight.value ? '#3A3530' : '#E3DCD3',
            borderWidth: 1,
            padding: 10,
            cornerRadius: 12,
            displayColors: true,
            usePointStyle: true,
            boxWidth: 8,
            boxHeight: 8,
            boxPadding: 6,
            titleFont: { size: 11, weight: 600, family: 'ui-sans-serif, system-ui, sans-serif' },
            bodyFont: { size: 11, weight: 500, family: 'ui-sans-serif, system-ui, sans-serif' },
          }
        : {
            backgroundColor: theme.isBlack
              ? '#1C1C1E'
              : theme.isDora
                ? '#016FAD'
                : '#262320',
            titleFont: { size: 11 },
            bodyFont: { size: 11 },
            padding: 10,
            cornerRadius: 8,
          },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: {
          color: chartColors.value.tick,
          font: { size: 10, family: 'ui-sans-serif, system-ui, sans-serif' },
          maxRotation: 0,
          autoSkip: true,
          maxTicksLimit: 8,
        },
      },
      y: {
        grid: { color: chartColors.value.grid, lineWidth: 1 },
        border: { display: false },
        ticks: {
          color: chartColors.value.tick,
          font: { size: 10, family: 'ui-sans-serif, system-ui, sans-serif' },
        },
        beginAtZero: true,
      },
    },
  }))

  function quietLegend(display, { hideEmpty = false } = {}) {
    return {
      display: !!display,
      position: 'bottom',
      labels: {
        boxWidth: 8,
        boxHeight: 8,
        font: { size: 9, weight: 500 },
        color: chartColors.value.tick,
        usePointStyle: true,
        pointStyle: 'rectRounded',
        padding: 12,
        filter: hideEmpty
          ? (item, data) => {
              const ds = data.datasets[item.datasetIndex]
              return (ds?.data || []).some((v) => Number(v) > 0)
            }
          : undefined,
      },
    }
  }

  const STACK_CAP = 6

  function stackedBarRadius(ctx) {
    if (ctx.type !== 'data') return 0
    const { chart, dataIndex, datasetIndex } = ctx
    const stack = chart.data.datasets[datasetIndex]?.stack
    const vis = []
    chart.data.datasets.forEach((ds, i) => {
      if (stack != null && ds.stack !== stack) return
      const meta = chart.getDatasetMeta(i)
      if (meta?.hidden) return
      if ((Number(ds.data?.[dataIndex]) || 0) > 0) vis.push(i)
    })
    if (!vis.length) return 0
    const isBot = vis[0] === datasetIndex
    const isTop = vis[vis.length - 1] === datasetIndex
    return {
      topLeft: isTop ? STACK_CAP : 0,
      topRight: isTop ? STACK_CAP : 0,
      bottomLeft: isBot ? STACK_CAP : 0,
      bottomRight: isBot ? STACK_CAP : 0,
    }
  }

  function axisOptionsForCount(count) {
    const n = Number(count) || 0
    const limit = n <= 14 ? Math.max(n, 4) : n <= 45 ? 10 : 8
    return {
      ...commonOptions.value,
      scales: {
        ...commonOptions.value.scales,
        x: {
          ...commonOptions.value.scales.x,
          ticks: {
            ...commonOptions.value.scales.x.ticks,
            maxTicksLimit: limit,
          },
        },
      },
    }
  }

  const feedingChart = computed(() => {
    const rows = feeding.value.data
    const labels = rows.map((d) => d.label)
    const n = labels.length
    const mark = lineMarkStyle(n)
    return {
      labels,
      datasets: [
        bandDataset(
          '参考上限',
          rows.map((d) => feedingRefOn(d.date).dailyMlMax),
          chartColors.value.ref
        ),
        bandDataset(
          '参考下限',
          rows.map((d) => feedingRefOn(d.date).dailyMlMin),
          chartColors.value.ref,
          [3, 3]
        ),
        {
          label: '实际喂奶 ml',
          data: rows.map((d) => d.totalMl),
          borderColor: chartColors.value.milk,
          backgroundColor: chartColors.value.milkFill,
          fill: true,
          tension: 0.3,
          pointBackgroundColor: chartColors.value.milk,
          ...mark,
        },
      ],
    }
  })

  const feedingTypeColors = computed(() => {
    if (theme.isBlack) {
      return {
        breast_milk: '#E8D48B',
        formula: '#E0C8A0',
        pumped_milk: '#D4A0E8',
        hydrolyzed_hk: '#7EB6FF',
        hydrolyzed_cn: '#FF6B5C',
      }
    }
    if (theme.isDora) {
      return {
        breast_milk: '#03ADF0',
        formula: '#FED037',
        pumped_milk: '#098476',
        hydrolyzed_hk: '#2B9FE8',
        hydrolyzed_cn: '#E61737',
      }
    }
    return {
      breast_milk: theme.isDark ? '#8EC4B8' : '#5A7A62',
      formula: theme.isDark ? '#E8B090' : '#8A7A68',
      pumped_milk: theme.isDark ? '#CE93D8' : '#6B5E54',
      hydrolyzed_hk: theme.isDark ? '#90CAF9' : '#6A7A86',
      hydrolyzed_cn: theme.isDark ? '#EF9A9A' : '#8D6A62',
    }
  })

  const feedingTypeChart = computed(() => {
    const labels = feedingTypes.value.data.map((d) => d.label)
    return {
      labels,
      datasets: FEEDING_TYPE_KEYS.map((key) => {
        const color = feedingTypeColors.value[key]
        return {
          label: STATS_FEEDING_LABELS[key] || TYPE_LABELS[key],
          data: feedingTypes.value.data.map((d) => d.byType?.[key]?.totalMl || 0),
          backgroundColor: color,
          borderColor: color,
          borderWidth: 0,
          inflateAmount: 0,
          borderSkipped: false,
          stack: 'ml',
          borderRadius: stackedBarRadius,
        }
      }),
    }
  })

  const feedingTypeStackOptions = computed(() => ({
    ...commonOptions.value,
    datasets: {
      bar: {
        ...(commonOptions.value.datasets?.bar || {}),
        borderRadius: stackedBarRadius,
        borderWidth: 0,
        inflateAmount: 0,
        borderSkipped: false,
      },
    },
    plugins: {
      ...commonOptions.value.plugins,
      legend: quietLegend(true, { hideEmpty: true }),
    },
    scales: {
      ...commonOptions.value.scales,
      x: { ...commonOptions.value.scales.x, stacked: true },
      y: { ...commonOptions.value.scales.y, stacked: true },
    },
  }))

  const feedingLegend = computed(() => ({
    ...axisOptionsForCount(feeding.value.data.length),
    plugins: {
      ...commonOptions.value.plugins,
      legend: quietLegend(false),
    },
  }))

  const sleepLineOptions = computed(() => ({
    ...axisOptionsForCount(sleep.value.data.length),
    plugins: {
      ...commonOptions.value.plugins,
      legend: quietLegend(false),
    },
  }))

  const pumpingLineOptions = computed(() => ({
    ...axisOptionsForCount(pumping.value.data.length),
    plugins: {
      ...commonOptions.value.plugins,
      legend: { display: false },
    },
  }))

  const feedingIntervalChart = computed(() => {
    const rows = feedingIntervals.value.data
    const labels = rows.map((d) => d.label)
    const n = labels.length
    const accent = chartColors.value.pee
    return {
      labels,
      datasets: [
        bandDataset(
          '建议上限',
          rows.map((d) => feedingRefOn(d.date).intervalMaxHours),
          chartColors.value.ref
        ),
        bandDataset(
          '建议下限',
          rows.map((d) => feedingRefOn(d.date).intervalMinHours),
          chartColors.value.ref,
          [3, 3]
        ),
        {
          label: '日均间隔',
          data: rows.map((d) => d.avgHours),
          borderColor: chartColors.value.milk,
          backgroundColor: chartColors.value.milkFill,
          fill: false,
          tension: 0.3,
          pointBackgroundColor: chartColors.value.milk,
          ...lineMarkStyle(n),
        },
        {
          label: '当日最长',
          data: rows.map((d) => d.maxHours),
          borderColor: accent,
          backgroundColor: 'transparent',
          fill: false,
          tension: 0.3,
          pointBackgroundColor: accent,
          borderDash: [4, 3],
          ...lineMarkStyle(n, { secondary: true }),
        },
      ],
    }
  })

  const feedingIntervalOptions = computed(() => ({
    ...axisOptionsForCount(feedingIntervals.value.data.length),
    plugins: {
      ...commonOptions.value.plugins,
      legend: quietLegend(true),
    },
    scales: {
      ...axisOptionsForCount(feedingIntervals.value.data.length).scales,
      y: {
        ...commonOptions.value.scales.y,
        beginAtZero: true,
        title: {
          display: true,
          text: '小时',
          color: chartColors.value.tick,
          font: { size: 10 },
        },
      },
    },
  }))

  const avgIntervalHours = computed(() => feedingIntervals.value.summary?.avgHours ?? null)

  const intervalAssess = computed(() => {
    const sum = feedingIntervals.value.summary
    const ref = feedingIntervals.value.reference || {}
    if (!sum || (sum.intervalCount === 0 && !sum.excludedLongCount)) {
      return { level: 'ok', text: '区间内间隔样本不足，多记几顿喂奶后再看。' }
    }
    const maxH = ref.intervalMaxHours ?? 3.5
    const minH = ref.intervalMinHours ?? 2.5
    const excluded = sum.excludedLongCount > 0 ? `已排除 ${sum.excludedLongCount} 段超长漏记。` : ''
    if (sum.avgHours == null) {
      return {
        level: 'ok',
        text: `${excluded || '暂无可用日均样本。'}最长 ${sum.maxHours ?? '—'} 小时。`,
      }
    }
    if (sum.maxHours >= 6) {
      return {
        level: 'ok',
        text: `日均 ${sum.avgHours} 小时，多为夜觉或漏记边界附近；不含过夜拉长。${excluded}`,
      }
    }
    if (sum.avgHours > maxH + 0.4) {
      return {
        level: 'warn',
        text: `日均 ${sum.avgHours} 小时，偏疏于建议 ${ref.interval || `${minH}-${maxH}小时`}。${excluded}`,
      }
    }
    if (sum.avgHours < minH - 0.3) {
      return {
        level: 'ok',
        text: `日均 ${sum.avgHours} 小时，偏密；建议约 ${ref.interval || `${minH}-${maxH}小时`}。${excluded}`,
      }
    }
    return {
      level: 'ok',
      text: `日均 ${sum.avgHours} 小时，落在建议 ${ref.interval || `${minH}-${maxH}小时`} 附近。${excluded}`,
    }
  })

  const sleepChart = computed(() => {
    const rows = sleep.value.data
    const labels = rows.map((d) => d.label)
    const n = labels.length
    return {
      labels,
      datasets: [
        bandDataset(
          '参考上限',
          rows.map((d) => sleepRefOn(d.date).dailyMax),
          chartColors.value.ref
        ),
        bandDataset(
          '参考下限',
          rows.map((d) => sleepRefOn(d.date).dailyMin),
          chartColors.value.ref,
          [3, 3]
        ),
        {
          label: '手记睡眠(分)',
          data: rows.map((d) => d.minutes || null),
          borderColor: chartColors.value.sleep,
          backgroundColor: chartColors.value.sleepFill,
          fill: true,
          tension: 0.3,
          spanGaps: true,
          ...lineMarkStyle(n),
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
    const n = labels.length
    return {
      labels,
      datasets: [{
        label: '泵奶合计 ml',
        data: pumping.value.data.map((d) => d.totalMl),
        borderColor: chartColors.value.pump,
        backgroundColor: chartColors.value.pumpFill,
        fill: true,
        tension: 0.3,
        ...lineMarkStyle(n),
      }],
    }
  })

  const pumpingSideChart = computed(() => {
    const labels = pumping.value.data.map((d) => d.label)
    const leftColor = chartColors.value.pump
    const rightColor = chartColors.value.pumpRight
    return {
      labels,
      datasets: [
        {
          label: '左侧 ml',
          data: pumping.value.data.map((d) => d.leftMl || 0),
          backgroundColor: leftColor,
          borderColor: leftColor,
          borderWidth: 0,
          inflateAmount: 0,
          borderSkipped: false,
          stack: 'side',
          borderRadius: stackedBarRadius,
        },
        {
          label: '右侧 ml',
          data: pumping.value.data.map((d) => d.rightMl || 0),
          backgroundColor: rightColor,
          borderColor: rightColor,
          borderWidth: 0,
          inflateAmount: 0,
          borderSkipped: false,
          stack: 'side',
          borderRadius: stackedBarRadius,
        },
      ],
    }
  })

  const pumpingSideOptions = computed(() => ({
    ...commonOptions.value,
    datasets: {
      bar: {
        ...(commonOptions.value.datasets?.bar || {}),
        borderRadius: stackedBarRadius,
        borderWidth: 0,
        inflateAmount: 0,
        borderSkipped: false,
      },
    },
    plugins: {
      ...commonOptions.value.plugins,
      legend: quietLegend(true, { hideEmpty: true }),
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
    const n = labels.length
    return {
      labels,
      datasets: [
        {
          type: 'bar',
          label: '次数',
          data: spit.value.data.map((d) => d.count),
          backgroundColor: `${chartColors.value.spitCount}59`,
          borderColor: chartColors.value.spitCount,
          borderWidth: 0,
          yAxisID: 'y1',
          order: 2,
        },
        {
          type: 'line',
          label: '吐奶量 ml',
          data: spit.value.data.map((d) => d.totalMl),
          borderColor: chartColors.value.spit,
          backgroundColor: chartColors.value.spitFill,
          fill: false,
          tension: 0.3,
          pointBackgroundColor: chartColors.value.spit,
          yAxisID: 'y',
          order: 1,
          ...lineMarkStyle(n),
        },
      ],
    }
  })

  const spitChartOptions = computed(() => {
    const base = axisOptionsForCount(spit.value.data.length)
    return {
      ...base,
      plugins: {
        ...base.plugins,
        legend: quietLegend(true),
      },
      scales: {
        ...base.scales,
        y: {
          ...base.scales.y,
          position: 'left',
          title: {
            display: true,
            text: 'ml',
            color: chartColors.value.spit,
            font: { size: 10, weight: 500 },
          },
          ticks: { ...base.scales.y.ticks, color: chartColors.value.spit },
        },
        y1: {
          ...base.scales.y,
          position: 'right',
          grid: { drawOnChartArea: false },
          title: {
            display: true,
            text: '次',
            color: chartColors.value.spitCount,
            font: { size: 10, weight: 500 },
          },
          ticks: { ...base.scales.y.ticks, color: chartColors.value.spitCount, stepSize: 1 },
        },
      },
    }
  })

  const avgSpitMl = computed(() => {
    const d = spit.value.data.filter((x) => x.totalMl > 0)
    if (!d.length) return 0
    return Math.round((d.reduce((s, x) => s + x.totalMl, 0) / d.length) * 10) / 10
  })

  const solidsChart = computed(() => {
    const labels = solids.value.data.map((d) => d.label)
    const n = labels.length
    return {
      labels,
      datasets: [
        {
          type: 'bar',
          label: '辅食次数',
          data: solids.value.data.map((d) => d.count),
          backgroundColor: chartColors.value.solidFill,
          borderColor: chartColors.value.solid,
          borderWidth: 0,
          order: 2,
        },
        {
          type: 'line',
          label: '新食物',
          data: solids.value.data.map((d) => d.newCount),
          borderColor: chartColors.value.solidNew,
          backgroundColor: 'transparent',
          fill: false,
          tension: 0.3,
          borderDash: [4, 3],
          order: 1,
          ...lineMarkStyle(n, { secondary: true }),
        },
      ],
    }
  })

  const solidsChartOptions = computed(() => {
    const base = axisOptionsForCount(solids.value.data.length)
    return {
      ...base,
      plugins: {
        ...base.plugins,
        legend: quietLegend(true),
      },
      scales: {
        ...base.scales,
        y: {
          ...base.scales.y,
          ticks: { ...base.scales.y.ticks, stepSize: 1 },
        },
      },
    }
  })

  const avgSolidMeals = computed(() => {
    const d = solids.value.data.filter((x) => x.count > 0)
    if (!d.length) return 0
    return Math.round((d.reduce((s, x) => s + x.count, 0) / d.length) * 10) / 10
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
    const n = labels.length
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
          ...lineMarkStyle(n),
        },
      ],
    }
  })

  const tempChartOptions = computed(() => {
    const vals = tempChart.value.datasets.flatMap((ds) => ds.data)
    const y = scaleOptions(vals, 0.15, TEMP_REF.normalMin, TEMP_REF.fever)
    const base = axisOptionsForCount(tempChart.value.labels.length)
    return {
      ...base,
      scales: {
        ...base.scales,
        y: {
          ...base.scales.y,
          ...y,
        },
      },
    }
  })

  const growthWeightChart = computed(() => {
    const series = (growth.value.series || [])
      .map((d) => ({ date: d.date, label: d.label, weight: saneWeight(d.weight) }))
      .filter((d) => d.weight != null)
    const labels = series.map((d) => d.label)
    const n = labels.length
    const bands = series.map((d) => whoBandOn(d.date, 'weight'))
    const hasBand = bands.some(Boolean)
    const datasets = []
    if (hasBand && labels.length) {
      datasets.push(bandDataset('WHO P97', bands.map((b) => b?.p97 ?? null), chartColors.value.ref))
      datasets.push(bandDataset('WHO P50', bands.map((b) => b?.p50 ?? null), chartColors.value.ref, [8, 5]))
      datasets.push(bandDataset('WHO P3', bands.map((b) => b?.p3 ?? null), chartColors.value.ref, [3, 3]))
    }
    datasets.push({
      label: '宝宝体重 kg',
      data: series.map((d) => d.weight),
      borderColor: chartColors.value.milk,
      backgroundColor: chartColors.value.milk,
      spanGaps: true,
      tension: 0.25,
      ...lineMarkStyle(n),
    })
    return { labels, datasets }
  })

  const growthHeightChart = computed(() => {
    const series = (growth.value.series || [])
      .map((d) => ({ date: d.date, label: d.label, height: saneHeight(d.height) }))
      .filter((d) => d.height != null)
    const labels = series.map((d) => d.label)
    const n = labels.length
    const bands = series.map((d) => whoBandOn(d.date, 'height'))
    const hasBand = bands.some(Boolean)
    const datasets = []
    if (hasBand && labels.length) {
      datasets.push(bandDataset('WHO P97', bands.map((b) => b?.p97 ?? null), chartColors.value.ref))
      datasets.push(bandDataset('WHO P50', bands.map((b) => b?.p50 ?? null), chartColors.value.ref, [8, 5]))
      datasets.push(bandDataset('WHO P3', bands.map((b) => b?.p3 ?? null), chartColors.value.ref, [3, 3]))
    }
    datasets.push({
      label: '宝宝身长 cm',
      data: series.map((d) => d.height),
      borderColor: chartColors.value.diaper,
      spanGaps: true,
      tension: 0.25,
      ...lineMarkStyle(n),
    })
    return { labels, datasets }
  })

  const growthLegendOptions = computed(() => ({
    ...axisOptionsForCount((growth.value.series || []).length),
    plugins: {
      ...commonOptions.value.plugins,
      legend: quietLegend(false),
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
    chartsLoading.value = true
    chartsReady.value = false
    loadError.value = ''
    auth.refreshAgeDays()
    const params = statsParams.value

    const corePromise = Promise.all([
      statsApi.feeding(params),
      statsApi.feedingTypes(params),
      statsApi.feedingIntervals(params),
    ])
      .then(([f, ft, fi]) => {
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
        feedingIntervals.value = {
          data: trimLeading(fi.data.data || [], (d) => d.avgHours == null && d.maxHours == null),
          summary: fi.data.summary || null,
          reference: fi.data.reference || null,
        }
      })
      .catch((err) => {
        console.error(err)
        loadError.value = err?.message || '统计加载失败，请下拉或稍后重试'
      })
      .finally(() => {
        loading.value = false
      })

    const chartsPromise = Promise.all([
      statsApi.diaper(params),
      statsApi.sleep(params),
      statsApi.temperature(params),
      statsApi.pumping(params),
      statsApi.growth(params),
      statsApi.spit(params),
      statsApi.solids(params),
    ])
      .then(([d, s, t, p, g, sp, so]) => {
        diaper.value = {
          data: trimLeading(d.data.data, (row) => !(row.total > 0 || row.pee > 0 || row.poop > 0)),
        }
        sleep.value = {
          data: trimLeading(
            s.data.data,
            (row) => !(row.minutes > 0)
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
        solids.value = {
          data: trimLeading(so.data.data, (row) => !(row.count > 0 || row.newCount > 0)),
        }
        chartsReady.value = true
      })
      .catch((err) => {
        console.error(err)
        if (!loadError.value) {
          loadError.value = err?.message || '部分图表加载失败'
        }
      })
      .finally(() => {
        chartsLoading.value = false
      })

    await Promise.all([corePromise, chartsPromise])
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

  return {
    auth,
    theme,
    DAY_OPTIONS,
    days,
    rangeMode,
    customFrom,
    customTo,
    showCalendar,
    calendarDefaultDate,
    feeding,
    feedingTypes,
    feedingIntervals,
    diaper,
    sleep,
    spit,
    solids,
    temperature,
    pumping,
    growth,
    loading,
    chartsLoading,
    chartsReady,
    loadError,
    growthGenderLabel,
    showGrowthForm,
    growthForm,
    ageDays,
    feedingGuide,
    sleepGuide,
    statsParams,
    rangeLabel,
    calendarMinDate,
    calendarMaxDate,
    trimLeading,
    selectPreset,
    openCustomRange,
    onCalendarConfirm,
    formatYmd,
    FEEDING_TYPE_KEYS,
    avgFeeding,
    feedingAssess,
    avgSleepMinutes,
    sleepAssess,
    avgPoopPerDay,
    rangeHighlights,
    chartColors,
    bandDataset,
    commonOptions,
    feedingChart,
    feedingTypeColors,
    feedingTypeChart,
    feedingTypeStackOptions,
    feedingLegend,
    sleepLineOptions,
    pumpingLineOptions,
    feedingIntervalChart,
    feedingIntervalOptions,
    avgIntervalHours,
    intervalAssess,
    sleepChart,
    diaperPeeChart,
    diaperPoopChart,
    pumpingChart,
    pumpingSideChart,
    pumpingSideOptions,
    pumpingSideTotals,
    spitChart,
    spitChartOptions,
    avgSpitMl,
    solidsChart,
    solidsChartOptions,
    avgSolidMeals,
    saneTemp,
    saneWeight,
    saneHeight,
    scaleOptions,
    tempChart,
    tempChartOptions,
    growthWeightChart,
    growthHeightChart,
    growthLegendOptions,
    growthWeightOptions,
    growthHeightOptions,
    loadCore,
    loadStats,
    saveGrowth,
    TYPE_LABELS,
    STATS_FEEDING_LABELS,
    TEMP_REF,
  }
}
