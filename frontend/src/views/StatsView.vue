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
import { getFeedingGuidance, getSleepGuidance, TEMP_REF } from '../data/guidance'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, Title, Tooltip, Legend, Filler)

const auth = useAuthStore()
const theme = useThemeStore()

const days = ref(7)
const feeding = ref({ data: [], reference: null })
const diaper = ref({ data: [] })
const sleep = ref({ data: [], reference: null })
const temperature = ref({ data: [], reference: TEMP_REF })
const growth = ref({ records: [], reference: { weight: [], height: [] }, genderLabel: '男孩' })
const loading = ref(true)
const growthGenderLabel = computed(() => growth.value.genderLabel || auth.genderLabel || '男孩')

const showGrowthForm = ref(false)
const growthForm = ref({ recordDate: new Date().toISOString().slice(0, 10), weight: '', height: '' })

const feedingGuide = computed(() => getFeedingGuidance(auth.daysSinceBirth))
const sleepGuide = computed(() => getSleepGuidance(auth.daysSinceBirth))

const chartColors = computed(() => {
  const dark = theme.isDark
  return {
    milk: dark ? '#8EC4B8' : '#1F6B5C',
    milkFill: dark ? 'rgba(142, 196, 184, 0.12)' : 'rgba(31, 107, 92, 0.1)',
    sleep: dark ? '#A8C4E0' : '#2A4A6B',
    sleepFill: dark ? 'rgba(168, 196, 224, 0.12)' : 'rgba(42, 74, 107, 0.1)',
    diaper: dark ? '#E8B090' : '#8B4518',
    diaperFill: dark ? 'rgba(232, 176, 144, 0.2)' : 'rgba(139, 69, 24, 0.15)',
    temp: dark ? '#F0A898' : '#B84A28',
    ref: dark ? 'rgba(237, 228, 218, 0.35)' : 'rgba(90, 70, 50, 0.25)',
    refBand: dark ? 'rgba(142, 196, 184, 0.08)' : 'rgba(31, 107, 92, 0.06)',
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
    x: { grid: { display: false }, ticks: { color: chartColors.value.tick, font: { size: 10 } } },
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
        label: '实际睡眠(分)',
        data: sleep.value.data.map((d) => d.minutes),
        borderColor: chartColors.value.sleep,
        backgroundColor: chartColors.value.sleepFill,
        fill: true,
        tension: 0.35,
        pointRadius: 4,
        borderWidth: 2.5,
      },
    ],
  }
})

const diaperChart = computed(() => ({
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

const tempChart = computed(() => {
  const ref = temperature.value.reference || TEMP_REF
  const labels = temperature.value.data.map((d) => d.label)
  return {
    labels,
    datasets: [
      bandDataset('发热线 38°C', labels.map(() => ref.fever), chartColors.value.fever, [4, 4]),
      bandDataset('正常上限', labels.map(() => ref.normalMax), chartColors.value.normal, [2, 2]),
      {
        label: '日均体温',
        data: temperature.value.data.map((d) => d.avg),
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

const growthWeightChart = computed(() => {
  const refs = growth.value.reference.weight
  const records = growth.value.records.filter((r) => r.weight)
  return {
    labels: refs.map((r) => `${r.month}月`),
    datasets: [
      bandDataset('P97', refs.map((r) => r.p97), chartColors.value.ref),
      { label: 'P50', data: refs.map((r) => r.p50), borderColor: chartColors.value.ref, pointRadius: 0, fill: false, borderWidth: 2 },
      bandDataset('P3', refs.map((r) => r.p3), chartColors.value.ref),
      {
        label: '宝宝体重 kg',
        data: refs.map((ref) => {
          const match = records.find((r) => Math.round(r.ageMonths) === ref.month)
          return match?.weight ?? null
        }),
        borderColor: chartColors.value.milk,
        backgroundColor: chartColors.value.milk,
        pointRadius: 6,
        borderWidth: 2.5,
        spanGaps: true,
      },
    ],
  }
})

const growthHeightChart = computed(() => {
  const refs = growth.value.reference.height
  const records = growth.value.records.filter((r) => r.height)
  return {
    labels: refs.map((r) => `${r.month}月`),
    datasets: [
      bandDataset('P97', refs.map((r) => r.p97), chartColors.value.ref),
      { label: 'P50', data: refs.map((r) => r.p50), borderColor: chartColors.value.ref, pointRadius: 0, fill: false, borderWidth: 2 },
      bandDataset('P3', refs.map((r) => r.p3), chartColors.value.ref),
      {
        label: '宝宝身长 cm',
        data: refs.map((ref) => {
          const match = records.find((r) => Math.round(r.ageMonths) === ref.month)
          return match?.height ?? null
        }),
        borderColor: chartColors.value.diaper,
        pointRadius: 6,
        borderWidth: 2.5,
        spanGaps: true,
      },
    ],
  }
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

const avgFeeding = computed(() => {
  const d = feeding.value.data.filter((x) => x.totalMl > 0)
  if (!d.length) return 0
  return Math.round(d.reduce((s, x) => s + x.totalMl, 0) / d.length)
})

async function loadStats() {
  loading.value = true
  try {
    const [f, d, s, t, g] = await Promise.all([
      statsApi.feeding(days.value),
      statsApi.diaper(days.value),
      statsApi.sleep(days.value),
      statsApi.temperature(days.value),
      statsApi.growth(),
    ])
    feeding.value = { data: f.data.data, reference: f.data.reference }
    diaper.value = { data: d.data.data }
    sleep.value = { data: s.data.data, reference: s.data.reference }
    temperature.value = { data: t.data.data, reference: t.data.reference }
    growth.value = g.data
  } catch (err) {
    console.error(err)
  } finally {
    loading.value = false
  }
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
    const { data } = await statsApi.growth()
    growth.value = data
  } catch (err) {
    const { showFailToast } = await import('vant')
    showFailToast(err.message || '保存失败')
  }
}

watch([days, () => theme.isDark], loadStats)
onMounted(loadStats)
</script>

<template>
  <div class="pb-8">
    <PageHeader title="成长报表" />

    <div class="px-4 md:px-6 flex flex-wrap items-center gap-2 mb-4">
      <button
        v-for="d in [7, 14, 30]"
        :key="d"
        type="button"
        class="px-4 py-2 rounded-full text-xs font-bold btn-chip"
        :class="{ 'btn-chip--active': days === d }"
        @click="days = d"
      >
        {{ d }}天
      </button>
      <span class="stat-badge ml-auto">WHO · AAP 参考</span>
    </div>

    <van-loading v-if="loading" class="flex justify-center py-10" />

    <template v-else>
      <div class="px-4 md:px-6 space-y-4">
        <!-- 喂奶 -->
        <div class="stat-card">
          <div class="flex items-start justify-between gap-2">
            <div>
              <h3 class="stat-card__title">喂奶量趋势</h3>
              <p class="stat-card__ref">
                参考 {{ feedingGuide.dailyMlMin }}-{{ feedingGuide.dailyMlMax }}ml/天 · {{ feedingGuide.feedsPerDay }} · 虚线为参考区间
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

        <!-- 睡眠 -->
        <div class="stat-card">
          <h3 class="stat-card__title">睡眠时长</h3>
          <p class="stat-card__ref">
            参考 {{ sleepGuide.totalHours }}/天 · {{ sleepGuide.position }} · 虚线为 AAP 推荐范围
          </p>
          <div class="stat-card__chart">
            <Line :data="sleepChart" :options="feedingLegend" />
          </div>
        </div>

        <!-- 体温 -->
        <div class="stat-card">
          <h3 class="stat-card__title">体温记录</h3>
          <p class="stat-card__ref">
            腋温正常 {{ TEMP_REF.normalMin }}-{{ TEMP_REF.normalMax }}°C · ≥{{ TEMP_REF.fever }}°C 为发热
          </p>
          <div class="stat-card__chart">
            <Line :data="tempChart" :options="commonOptions" />
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <!-- 大便 -->
          <div class="stat-card">
            <h3 class="stat-card__title">大便次数</h3>
            <p class="stat-card__ref">新生儿 3-4 次/天常见，随月龄减少</p>
            <div class="stat-card__chart">
              <Bar :data="diaperChart" :options="commonOptions" />
            </div>
          </div>

          <!-- 体重 WHO -->
          <div class="stat-card">
            <div class="flex items-center justify-between mb-1">
              <h3 class="stat-card__title">体重 · WHO {{ growthGenderLabel }}</h3>
              <button type="button" class="text-xs font-bold text-btn-milk-text" @click="showGrowthForm = true">+ 记录</button>
            </div>
            <p class="stat-card__ref">虚线 P3/P50/P97 参考曲线（0-6月）</p>
            <div class="stat-card__chart">
              <Line :data="growthWeightChart" :options="growthLegendOptions" />
            </div>
          </div>
        </div>

        <!-- 身长 -->
        <div class="stat-card">
          <div class="flex items-center justify-between mb-1">
            <h3 class="stat-card__title">身长 · WHO {{ growthGenderLabel }}</h3>
            <button type="button" class="text-xs font-bold text-btn-milk-text" @click="showGrowthForm = true">+ 记录</button>
          </div>
          <p class="stat-card__ref">可与体重一起填，也可只记身长；观察是否在参考带内</p>
          <div class="stat-card__chart stat-card__chart--tall">
            <Line :data="growthHeightChart" :options="growthLegendOptions" />
          </div>
          <p v-if="growth.records.length" class="text-xs font-semibold text-muted mt-2">
            已记录 {{ growth.records.length }} 次 · 数据来源 WHO 生长标准
          </p>
        </div>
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
              class="mt-1 w-full py-3 px-3 rounded-xl border border-border-soft bg-surface font-semibold"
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
              class="mt-1 w-full py-3 px-3 rounded-xl border border-border-soft bg-surface font-semibold"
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
              class="mt-1 w-full py-3 px-3 rounded-xl border border-border-soft bg-surface font-semibold"
            />
          </label>
        </div>
        <van-button type="primary" block round class="!mt-4 !h-12 !font-bold" @click="saveGrowth">保存</van-button>
      </div>
    </van-popup>
  </div>
</template>
