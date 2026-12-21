<script setup>
import { ref, watch, onMounted } from 'vue'
import { Line, Bar } from 'vue-chartjs'
import { showFailToast, showSuccessToast } from 'vant'
import PageHeader from '../components/PageHeader.vue'
import { useStatsPage } from '../composables/useStatsPage'
import { statsApi } from '../api'

const {
  theme,
  DAY_OPTIONS,
  days,
  rangeMode,
  showCalendar,
  calendarDefaultDate,
  feeding,
  feedingTypes,
  feedingIntervals,
  growth,
  temperature,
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
  rangeLabel,
  calendarMinDate,
  calendarMaxDate,
  selectPreset,
  openCustomRange,
  onCalendarConfirm,
  FEEDING_TYPE_KEYS,
  avgFeeding,
  feedingAssess,
  avgSleepMinutes,
  sleepAssess,
  avgPoopPerDay,
  rangeHighlights,
  commonOptions,
  feedingChart,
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
  tempChart,
  tempChartOptions,
  growthWeightChart,
  growthHeightChart,
  growthWeightOptions,
  growthHeightOptions,
  saveGrowth,
  loadStats,
  TYPE_LABELS,
  STATS_FEEDING_LABELS,
  TEMP_REF,
} = useStatsPage()

const aiEnabled = ref(false)
const aiLoading = ref(false)
const aiText = ref('')
const aiError = ref('')
const aiBusy = ref(false)
const aiRemaining = ref(null)
const aiDailyLimit = ref(5)
const aiFromCache = ref(false)

function applyAiQuota(data) {
  if (!data) return
  if (typeof data.remaining === 'number' || data.remaining === null) aiRemaining.value = data.remaining
  if (typeof data.dailyLimit === 'number') aiDailyLimit.value = data.dailyLimit
  if (typeof data.fromCache === 'boolean') aiFromCache.value = data.fromCache
}

async function loadAiStatus() {
  try {
    const { data } = await statsApi.aiStatus()
    aiEnabled.value = !!data.enabled
    applyAiQuota(data)
  } catch {
    aiEnabled.value = false
  }
}

function buildAiSummary() {
  const types = {}
  for (const key of FEEDING_TYPE_KEYS) {
    const ml = feedingTypes.value.totals?.[key]?.totalMl
    if (ml) types[STATS_FEEDING_LABELS[key] || TYPE_LABELS[key] || key] = ml
  }
  const temps = (temperature.value?.data || [])
    .map((x) => Number(x.avg ?? x.max ?? x.value))
    .filter((n) => Number.isFinite(n) && n >= 34 && n <= 42)
  const maxC = temps.length ? Math.round(Math.max(...temps) * 10) / 10 : null
  const feverCount = temps.filter((n) => n >= 38).length
  const series = growth.value?.series || []
  const last = series.length ? series[series.length - 1] : null

  return {
    ageDays: ageDays.value,
    rangeLabel: rangeLabel.value,
    feeding: {
      avgMlPerDay: avgFeeding.value || null,
      refMin: feedingGuide.value?.dailyMlMin,
      refMax: feedingGuide.value?.dailyMlMax,
      assess: feedingAssess.value?.text || '',
      avgIntervalHours: avgIntervalHours.value,
      maxIntervalHours: feedingIntervals.value.summary?.maxHours ?? null,
      intervalAssess: intervalAssess.value?.text || '',
      types,
    },
    sleep: {
      avgMinutes: avgSleepMinutes.value,
      assess: sleepAssess.value?.text || sleepGuide.value?.hint || '',
    },
    diaper: {
      avgPoopPerDay: avgPoopPerDay.value,
    },
    spit: {
      avgMlPerDay: avgSpitMl.value || null,
    },
    temperature: {
      maxC,
      feverCount,
    },
    growth: {
      latestWeightKg: last?.weight ?? null,
      latestHeightCm: last?.height ?? null,
    },
    highlights: rangeHighlights.value.map((h) => ({
      title: h.title,
      value: h.value,
      hint: h.hint,
      level: h.level,
    })),
    notes: '喂奶量可能含母乳按时长估算；漏记会导致日均偏低。',
  }
}

async function runAiInterpret() {
  if (aiBusy.value || loading.value) return
  if (aiDailyLimit.value > 0 && aiRemaining.value === 0) {
    showFailToast(`今日已用完（${aiDailyLimit.value} 次）`)
    return
  }
  aiBusy.value = true
  aiError.value = ''
  aiLoading.value = true
  aiFromCache.value = false
  try {
    const { data } = await statsApi.aiInterpret(buildAiSummary())
    aiText.value = data.text || ''
    applyAiQuota(data)
    if (!aiText.value) showFailToast('未生成内容')
    else if (data.fromCache) showSuccessToast('已用缓存，不扣次数')
  } catch (err) {
    aiError.value = err.message || '解读失败'
    showFailToast(aiError.value)
    await loadAiStatus()
  } finally {
    aiLoading.value = false
    aiBusy.value = false
  }
}

watch([days, rangeMode, rangeLabel], () => {
  aiText.value = ''
  aiError.value = ''
})

/** 去掉模型可能带回的免责句，改由卡片右下角统一展示 */
function cleanAiText(raw) {
  return String(raw || '')
    .replace(/以上仅供家庭参考[，,]*不能代替医生[。.]?/g, '')
    .replace(/仅供家庭参考[，,]不能代替医生[。.]?/g, '')
    .replace(/\*\*/g, '')
    .trim()
}

/** 拆成短段落；若模型仍输出一整段，则按句号每 2 句一段 */
function aiParagraphs(raw) {
  const cleaned = cleanAiText(raw)
  if (!cleaned) return []
  let parts = cleaned
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
  if (parts.length === 1 && parts[0].length > 90) {
    const sentences = parts[0].match(/[^。！？!?]+[。！？!?]?/g) || [parts[0]]
    const chunks = []
    for (let i = 0; i < sentences.length; i += 2) {
      const chunk = sentences
        .slice(i, i + 2)
        .join('')
        .trim()
      if (chunk) chunks.push(chunk)
    }
    parts = chunks.length ? chunks : parts
  }
  return parts
}

onMounted(loadAiStatus)
</script>

<template>
  <div class="pb-8">
    <PageHeader title="成长报表" />

    <div v-if="aiEnabled" class="px-4 md:px-6 mb-3">
      <div class="card px-4 py-3.5">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="text-sm font-extrabold text-cocoa">AI 数据解读</div>
            <p v-if="aiDailyLimit > 0" class="text-[10px] font-semibold text-muted mt-0.5">
              今日剩余 {{ aiRemaining ?? '—' }} / {{ aiDailyLimit }} 次（按家庭套餐）
            </p>
            <p v-else class="text-[10px] font-semibold text-muted mt-0.5">今日不限次数</p>
          </div>
          <van-button
            size="mini"
            round
            type="primary"
            class="!h-8 !px-3 !font-bold shrink-0"
            :loading="aiLoading"
            :disabled="loading || (aiDailyLimit > 0 && aiRemaining === 0)"
            @click="runAiInterpret"
          >
            {{ aiText ? '重新生成' : '生成解读' }}
          </van-button>
        </div>
        <p v-if="aiLoading" class="text-xs font-semibold text-muted mt-3">正在解读…</p>
        <p v-else-if="aiError" class="text-xs font-semibold text-status-warn mt-3 leading-relaxed">{{ aiError }}</p>
        <template v-else-if="aiText">
          <div class="mt-3 space-y-2.5">
            <p
              v-for="(para, i) in aiParagraphs(aiText)"
              :key="i"
              class="text-[13px] font-semibold text-cocoa leading-[1.65]"
            >
              {{ para }}
            </p>
          </div>
          <p v-if="aiFromCache" class="mt-2 text-[10px] font-medium text-muted">来自缓存 · 未扣次数</p>
          <p class="mt-3 text-[10px] font-medium text-muted text-right leading-snug">
            仅供家庭参考，不能代替医生
          </p>
        </template>
      </div>
    </div>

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

    <div class="px-4 md:px-6 mb-2">
      <div class="stats-range">
        <div class="stats-range__seg" role="group" aria-label="统计区间">
          <button
            v-for="d in DAY_OPTIONS"
            :key="d.value"
            type="button"
            class="stats-range__btn"
            :class="{ 'is-on': rangeMode === 'preset' && days === d.value }"
            @click="selectPreset(d.value)"
          >
            {{ d.label }}
          </button>
        </div>
        <button
          type="button"
          class="stats-range__custom"
          :class="{ 'is-on': rangeMode === 'custom' }"
          @click="openCustomRange"
        >
          自定义
        </button>
      </div>
    </div>
    <p class="px-4 md:px-6 mb-3 text-[11px] font-semibold text-muted">
      当前范围 · {{ rangeLabel }}
      <span v-if="rangeMode === 'preset'"> · 图表从有数据日起展示</span>
    </p>

    <div
      v-if="!loading && rangeHighlights.length"
      class="px-4 md:px-6 mb-4 grid grid-cols-2 gap-2"
    >
      <div
        v-for="c in rangeHighlights"
        :key="c.key"
        class="stats-hl rounded-2xl border border-border-soft bg-surface px-3 py-2.5"
      >
        <div class="text-[10px] font-bold text-muted">{{ c.title }}</div>
        <div
          class="text-base font-extrabold tabular-nums mt-0.5"
          :class="
            c.level === 'warn' || c.level === 'alert'
              ? 'text-status-warn'
              : c.level === 'safe'
                ? 'text-btn-milk-text'
                : 'text-cocoa'
          "
        >
          {{ c.value }}
        </div>
        <p class="text-[10px] font-semibold text-muted mt-1 leading-snug line-clamp-2">{{ c.hint }}</p>
      </div>
    </div>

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

    <div
      v-if="loadError"
      class="mx-4 md:mx-6 mb-4 px-4 py-3 rounded-xl border border-status-warn/30 bg-status-warn/10 text-sm font-semibold text-status-warn flex items-center justify-between gap-3"
    >
      <span>{{ loadError }}</span>
      <button type="button" class="shrink-0 underline text-btn-milk-text" @click="loadStats">重试</button>
    </div>

    <van-loading v-if="loading" class="flex justify-center py-10" />

    <template v-else>
      <div class="px-4 md:px-6 space-y-4">
        <div class="stat-card">
          <div class="flex items-start justify-between gap-2">
            <div>
              <h3 class="stat-card__title">喂奶量趋势</h3>
              <p class="stat-card__ref">
                第{{ ageDays }}天当前建议 {{ feedingGuide.dailyMlMin }}-{{ feedingGuide.dailyMlMax }}ml/天 · {{ feedingGuide.feedsPerDay }} · {{ feedingGuide.perFeed }}
                （图中参考线随当日日龄变化）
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

        <div class="stat-card">
          <div class="flex items-start justify-between gap-2">
            <div>
              <h3 class="stat-card__title">喂奶间隔</h3>
              <p class="stat-card__ref">
                实线日均 · 虚线当日最长 · 过长间隔会当漏记排除
              </p>
              <p
                class="text-xs font-bold mt-1"
                :class="intervalAssess.level === 'warn' ? 'text-status-warn' : 'text-btn-milk-text'"
              >
                {{ intervalAssess.text }}
              </p>
            </div>
            <div v-if="avgIntervalHours != null" class="text-right shrink-0">
              <div class="text-lg font-bold text-btn-milk-text tabular-nums">{{ avgIntervalHours }}</div>
              <div class="text-[10px] font-semibold text-muted">区间均 h</div>
            </div>
          </div>
          <div
            v-if="feedingIntervals.summary"
            class="grid grid-cols-3 gap-2 mt-3 mb-1"
          >
            <div class="rounded-xl border border-border-soft bg-surface px-2.5 py-2">
              <div class="text-[10px] font-semibold text-muted">最短</div>
              <div class="text-sm font-extrabold text-cocoa tabular-nums mt-0.5">
                {{ feedingIntervals.summary.minHours != null ? feedingIntervals.summary.minHours + ' h' : '—' }}
              </div>
            </div>
            <div class="rounded-xl border border-border-soft bg-surface px-2.5 py-2">
              <div class="text-[10px] font-semibold text-muted">最长</div>
              <div class="text-sm font-extrabold text-cocoa tabular-nums mt-0.5">
                {{ feedingIntervals.summary.maxHours != null ? feedingIntervals.summary.maxHours + ' h' : '—' }}
              </div>
            </div>
            <div class="rounded-xl border border-border-soft bg-surface px-2.5 py-2">
              <div class="text-[10px] font-semibold text-muted">日均顿数</div>
              <div class="text-sm font-extrabold text-cocoa tabular-nums mt-0.5">
                {{ feedingIntervals.summary.avgFeedsPerDay }}
              </div>
            </div>
          </div>
          <div class="stat-card__chart">
            <Line :data="feedingIntervalChart" :options="feedingIntervalOptions" />
          </div>
        </div>

        <van-loading v-if="chartsLoading && !chartsReady" class="flex justify-center py-6" />

        <template v-if="chartsReady">
        <div class="stat-card">
          <h3 class="stat-card__title">泵奶合计</h3>
          <p class="stat-card__ref">每日泵出总量（ml）</p>
          <div class="stat-card__chart">
            <Line :data="pumpingChart" :options="pumpingLineOptions" />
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
                  background: theme.isBlack
                    ? '#D4A0E8'
                    : theme.isDora
                      ? '#03ADF0'
                      : theme.isDark
                        ? '#CE93D8'
                        : '#6A1B9A',
                }"
              />
              <div
                class="h-full"
                :style="{
                  width: `${pumpingSideTotals.rightPct || 0}%`,
                  background: theme.isBlack
                    ? '#80CBC4'
                    : theme.isDora
                      ? '#FED037'
                      : theme.isDark
                        ? '#80CBC4'
                        : '#00796B',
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
          <div class="flex items-start justify-between gap-2">
            <div>
              <h3 class="stat-card__title">辅食</h3>
              <p class="stat-card__ref">实线为每日次数 · 虚线为其中的新食物</p>
            </div>
            <div v-if="avgSolidMeals" class="text-right shrink-0">
              <div class="text-lg font-bold text-btn-solid-text tabular-nums">{{ avgSolidMeals }}</div>
              <div class="text-[10px] font-semibold text-muted">有记日均次</div>
            </div>
          </div>
          <div class="stat-card__chart">
            <Line :data="solidsChart" :options="solidsChartOptions" />
          </div>
        </div>

        <div class="stat-card">
          <h3 class="stat-card__title">睡眠时长</h3>
          <p class="stat-card__ref">
            当前建议 {{ sleepGuide.totalHours }}/天 · 图中参考线随当日日龄变化 · 实线为手记睡眠
          </p>
          <div class="stat-card__chart">
            <Line :data="sleepChart" :options="sleepLineOptions" />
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
