<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import dayjs from 'dayjs'
import { showFailToast, showSuccessToast, showConfirmDialog } from 'vant'
import { useAuthStore } from '../stores/auth'
import { vaccinesApi } from '../api'
import PageHeader from '../components/PageHeader.vue'
import {
  getFeedingGuidance,
  getSleepGuidance,
  getTempGuidance,
  getDiaperGuidance,
  getGrowthGuidance,
  getCatchupGuidance,
  getShotDayGuidance,
} from '../data/guidance'
import {
  VACCINE_SOURCE,
  listNipForPrefs,
  listOptionalEnriched,
  pickNextVaccine,
  statusLabel,
  delayHint,
} from '../data/vaccines'

const auth = useAuthStore()
const router = useRouter()

const loading = ref(true)
const records = ref({})
const jePath = ref('live')
const hepaPath = ref('live')
const showOptional = ref(false)
const openRefKey = ref('feeding')
const savingKey = ref('')
const showCalendar = ref(false)
const calendarDate = ref(dayjs().format('YYYY-MM-DD'))
const pendingItem = ref(null)

const ageDays = computed(() => auth.daysSinceBirth)

const nipList = computed(() =>
  listNipForPrefs(ageDays.value, { jePath: jePath.value, hepaPath: hepaPath.value })
)

const optionalList = computed(() => listOptionalEnriched(ageDays.value))

const nextShot = computed(() => pickNextVaccine(nipList.value, records.value))

const doneCount = computed(
  () => nipList.value.filter((v) => records.value[v.key]?.given).length
)

const calendarMin = computed(() => {
  if (auth.birthDate) return new Date(dayjs(auth.birthDate).format('YYYY-MM-DD'))
  return new Date(dayjs().subtract(6, 'year').format('YYYY-MM-DD'))
})
const calendarMax = computed(() => new Date(dayjs().format('YYYY-MM-DD')))

function givenDateText(key) {
  const d = records.value[key]?.givenDate
  return d ? dayjs(d).format('YYYY年M月D日') : ''
}

const refCards = computed(() => {
  const feeding = getFeedingGuidance(ageDays.value)
  const sleep = getSleepGuidance(ageDays.value)
  const temp = getTempGuidance()
  const diaper = getDiaperGuidance(ageDays.value)
  const growth = getGrowthGuidance(ageDays.value)
  const catchup = getCatchupGuidance()
  const shotDay = getShotDayGuidance()
  return [
    {
      key: 'feeding',
      title: '喂养量与间隔',
      summary: feeding.hint,
      source: 'WHO 按需 · AAP',
      bullets: [
        `间隔建议：${feeding.interval}`,
        `每次参考：${feeding.perFeed}`,
        `日总量参考：${feeding.dailyMlMin}–${feeding.dailyMlMax} ml`,
        feeding.detail,
      ],
    },
    {
      key: 'sleep',
      title: '睡眠与安全睡姿',
      summary: sleep.hint,
      source: 'AAP 安全睡眠',
      bullets: [
        `推荐睡姿：${sleep.position}`,
        `清醒间隔：${sleep.wakeWindow}`,
        `全天睡眠：${sleep.totalHours}`,
        sleep.detail,
      ],
    },
    {
      key: 'temp',
      title: '体温怎么看',
      summary: temp.hint,
      source: '国内儿科常用（腋温）',
      bullets: [`正常：${temp.normal}`, `发热：${temp.fever}`, temp.detail],
    },
    {
      key: 'diaper',
      title: '排便大概怎样',
      summary: diaper.hint,
      source: '新生儿保健共识',
      bullets: [diaper.detail],
    },
    {
      key: 'growth',
      title: '生长曲线怎么读',
      summary: growth.hint,
      source: growth.source,
      bullets: growth.bullets.concat([growth.detail, '可在「统计」页对照自家体重、身长。']),
    },
    {
      key: 'catchup',
      title: '疫苗补种原则',
      summary: catchup.hint,
      source: catchup.source,
      bullets: catchup.bullets.concat([catchup.detail]),
    },
    {
      key: 'shotday',
      title: '接种当天注意',
      summary: shotDay.hint,
      source: shotDay.source,
      bullets: shotDay.bullets.concat([shotDay.detail]),
    },
  ]
})

function isGiven(key) {
  return !!records.value[key]?.given
}

function labelFor(item) {
  return statusLabel(item, isGiven(item.key))
}

function hintFor(item) {
  return delayHint(item, isGiven(item.key))
}

function applyPayload(data) {
  records.value = data.records || {}
  jePath.value = data.prefs?.jePath === 'inact' ? 'inact' : 'live'
  hepaPath.value = data.prefs?.hepaPath === 'inact' ? 'inact' : 'live'
}

async function loadVaccines() {
  loading.value = true
  try {
    const { data } = await vaccinesApi.get()
    applyPayload(data)
  } catch (err) {
    showFailToast(err.message || '加载疫苗记录失败')
  } finally {
    loading.value = false
  }
}

async function setPath(kind, value) {
  try {
    const body = kind === 'je' ? { jePath: value } : { hepaPath: value }
    const { data } = await vaccinesApi.setPrefs(body)
    applyPayload(data)
  } catch (err) {
    showFailToast(err.message || '保存失败')
  }
}

async function onMarkClick(item) {
  if (savingKey.value) return
  openCalendar(item)
}

async function clearGiven(item) {
  if (savingKey.value || !isGiven(item.key)) return
  try {
    await showConfirmDialog({
      title: '清除已打标记？',
      message: '清除后首页「此刻」观察提示也会去掉。',
      confirmButtonText: '清除',
      confirmButtonColor: '#c45c5c',
    })
  } catch {
    return
  }
  await saveGiven(item, false, null)
}

function openCalendar(item) {
  pendingItem.value = item
  calendarDate.value = records.value[item.key]?.givenDate || dayjs().format('YYYY-MM-DD')
  showCalendar.value = true
}

async function onCalendarConfirm(value) {
  const item = pendingItem.value
  showCalendar.value = false
  if (!item) return
  const date = dayjs(Array.isArray(value) ? value[0] : value).format('YYYY-MM-DD')
  await saveGiven(item, true, date)
  pendingItem.value = null
}

async function saveGiven(item, given, givenDate) {
  savingKey.value = item.key
  try {
    const payload = { given }
    if (given) payload.givenDate = givenDate || dayjs().format('YYYY-MM-DD')
    const { data } = await vaccinesApi.setGiven(item.key, payload)
    applyPayload(data)
    showSuccessToast(given ? `已记 ${payload.givenDate}` : '已取消标记')
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    savingKey.value = ''
  }
}

function toggleCard(key) {
  openRefKey.value = openRefKey.value === key ? '' : key
}

onMounted(async () => {
  auth.refreshAgeDays()
  await loadVaccines()
})
</script>

<template>
  <div class="pb-10 tips-page">
    <PageHeader title="育儿参考" />
    <div class="px-4 md:px-6 -mt-2 mb-3 flex items-center justify-between gap-3">
      <button type="button" class="text-sm font-bold text-btn-milk-text" @click="router.back()">← 返回</button>
      <p class="text-[11px] font-semibold text-muted">出生第 {{ ageDays }} 天</p>
    </div>

    <div class="px-4 md:px-6 space-y-5">
      <!-- 下一针 -->
      <section v-if="nextShot" class="tips-next">
        <div class="tips-next__eyebrow">下一站 · 疫苗里程碑</div>
        <h3 class="tips-next__title">{{ nextShot.name }}</h3>
        <p class="tips-next__meta">
          {{ nextShot.ageLabel }}
          <span class="tips-next__dot">·</span>
          <span :class="`tone-${labelFor(nextShot).tone}`">{{ labelFor(nextShot).text }}</span>
        </p>
        <p v-if="hintFor(nextShot)" class="tips-next__hint">{{ hintFor(nextShot) }}</p>
        <div v-if="nextShot.reaction" class="tips-next__react">
          <p><span class="tips-next__react-k">可能异常</span>{{ nextShot.reaction.reactions }}</p>
          <p><span class="tips-next__react-k">持续</span>{{ nextShot.reaction.duration }}</p>
          <p><span class="tips-next__react-k">观察</span>{{ nextShot.reaction.watch }}</p>
        </div>
        <button
          type="button"
          class="tips-next__mark"
          :disabled="savingKey === nextShot.key"
          @click="onMarkClick(nextShot)"
        >
          选日期记已打
        </button>
      </section>
      <section v-else-if="!loading" class="tips-next tips-next--done">
        <div class="tips-next__eyebrow">疫苗里程碑</div>
        <h3 class="tips-next__title">当前路径剂次都记过了</h3>
        <p class="tips-next__meta">仍以接种本为准；自费苗见下方旁支</p>
      </section>

      <!-- 里程碑轴 -->
      <section class="tips-block">
        <div class="tips-block__head">
          <div>
            <h3 class="tips-block__title">成长里程碑 · 疫苗</h3>
            <p class="tips-block__sub">
              国家免疫规划至约 6 岁 · 已记 {{ doneCount }}/{{ nipList.length }}
            </p>
          </div>
        </div>

        <div class="tips-path">
          <span class="tips-path__label">乙脑</span>
          <button
            type="button"
            class="tips-path__chip"
            :class="{ 'is-on': jePath === 'live' }"
            @click="setPath('je', 'live')"
          >
            减毒活
          </button>
          <button
            type="button"
            class="tips-path__chip"
            :class="{ 'is-on': jePath === 'inact' }"
            @click="setPath('je', 'inact')"
          >
            灭活
          </button>
          <span class="tips-path__label tips-path__label--gap">甲肝</span>
          <button
            type="button"
            class="tips-path__chip"
            :class="{ 'is-on': hepaPath === 'live' }"
            @click="setPath('hepa', 'live')"
          >
            减毒活
          </button>
          <button
            type="button"
            class="tips-path__chip"
            :class="{ 'is-on': hepaPath === 'inact' }"
            @click="setPath('hepa', 'inact')"
          >
            灭活
          </button>
        </div>

        <p v-if="loading" class="text-sm text-muted py-6 text-center">加载中…</p>
        <ol v-else class="vax-rail">
          <li
            v-for="item in nipList"
            :key="item.key"
            class="vax-node"
            :class="{
              'is-done': isGiven(item.key),
              'is-due': !isGiven(item.key) && item.status === 'due',
              'is-delayed': !isGiven(item.key) && item.status === 'delayed',
              'is-next': nextShot && nextShot.key === item.key && !isGiven(item.key),
            }"
          >
            <div class="vax-node__axis" aria-hidden="true">
              <span class="vax-node__dot" />
            </div>
            <div class="vax-node__body">
              <div class="vax-node__row">
                <div class="min-w-0">
                  <div class="vax-node__name">{{ item.name }}</div>
                  <div class="vax-node__age">{{ item.ageLabel }}<template v-if="item.note"> · {{ item.note }}</template></div>
                </div>
                <div class="vax-node__actions">
                  <button
                    type="button"
                    class="vax-node__mark"
                    :disabled="savingKey === item.key"
                    @click="onMarkClick(item)"
                  >
                    {{ isGiven(item.key) ? '改日期' : '记已打' }}
                  </button>
                  <button
                    v-if="isGiven(item.key)"
                    type="button"
                    class="vax-node__clear"
                    :disabled="savingKey === item.key"
                    @click="clearGiven(item)"
                  >
                    清除
                  </button>
                </div>
              </div>
              <div class="vax-node__status" :class="`tone-${labelFor(item).tone}`">
                {{ isGiven(item.key) ? '已接种' : labelFor(item).text }}
                <template v-if="isGiven(item.key) && givenDateText(item.key)">
                  · {{ givenDateText(item.key) }}
                </template>
              </div>
              <p v-if="hintFor(item)" class="vax-node__delay">{{ hintFor(item) }}</p>
            </div>
          </li>
        </ol>

        <p class="tips-source">程序参考：{{ VACCINE_SOURCE }}。家庭打勾备忘，不能替代接种本。点「记已打」选日历日期，方便追溯；首页「此刻」按该日期进入观察窗。</p>

        <button type="button" class="tips-optional-toggle" @click="showOptional = !showOptional">
          {{ showOptional ? '收起常见自费苗' : '展开常见自费苗（旁支）' }}
        </button>
        <ol v-if="showOptional" class="vax-rail vax-rail--optional">
          <li
            v-for="item in optionalList"
            :key="item.key"
            class="vax-node"
            :class="{ 'is-done': isGiven(item.key) }"
          >
            <div class="vax-node__axis" aria-hidden="true">
              <span class="vax-node__dot" />
            </div>
            <div class="vax-node__body">
              <div class="vax-node__row">
                <div class="min-w-0">
                  <div class="vax-node__name">{{ item.name }}</div>
                  <div class="vax-node__age">{{ item.ageLabel }}<template v-if="item.note"> · {{ item.note }}</template></div>
                </div>
                <div class="vax-node__actions">
                  <button
                    type="button"
                    class="vax-node__mark"
                    :disabled="savingKey === item.key"
                    @click="onMarkClick(item)"
                  >
                    {{ isGiven(item.key) ? '改日期' : '记已打' }}
                  </button>
                  <button
                    v-if="isGiven(item.key)"
                    type="button"
                    class="vax-node__clear"
                    :disabled="savingKey === item.key"
                    @click="clearGiven(item)"
                  >
                    清除
                  </button>
                </div>
              </div>
              <div class="vax-node__status" :class="`tone-${labelFor(item).tone}`">
                {{ isGiven(item.key) ? '已接种' : labelFor(item).text }}
                <template v-if="isGiven(item.key) && givenDateText(item.key)">
                  · {{ givenDateText(item.key) }}
                </template>
              </div>
            </div>
          </li>
        </ol>
      </section>

      <!-- 权威数据 -->
      <section class="tips-block">
        <div class="tips-block__head">
          <div>
            <h3 class="tips-block__title">权威数据</h3>
            <p class="tips-block__sub">按日龄摘要 · 点开看要点</p>
          </div>
        </div>

        <div class="ref-stack">
          <article
            v-for="card in refCards"
            :key="card.key"
            class="ref-card"
            :class="{ 'is-open': openRefKey === card.key }"
          >
            <button type="button" class="ref-card__head" @click="toggleCard(card.key)">
              <div class="min-w-0 text-left">
                <div class="ref-card__title">{{ card.title }}</div>
                <div class="ref-card__summary">{{ card.summary }}</div>
              </div>
              <span class="ref-card__chev">{{ openRefKey === card.key ? '收起' : '展开' }}</span>
            </button>
            <div v-if="openRefKey === card.key" class="ref-card__body">
              <ul class="ref-card__list">
                <li v-for="(line, idx) in card.bullets" :key="idx">{{ line }}</li>
              </ul>
              <p class="ref-card__source">{{ card.source }} · 仅供家庭参考</p>
            </div>
          </article>
        </div>
      </section>

      <p class="tips-disclaimer">
        以上整理自 WHO、AAP 及国家免疫规划相关说明，仅供家庭参考，不能替代医生诊断或接种门诊指导。
        短暂延后疫苗很常见；是否已有实际影响无法在此判断。
      </p>
    </div>

    <van-calendar
      v-model:show="showCalendar"
      :default-date="new Date(calendarDate)"
      :min-date="calendarMin"
      :max-date="calendarMax"
      :title="pendingItem ? `接种日期 · ${pendingItem.name}` : '选择接种日期'"
      confirm-text="确认已打"
      color="#5c4a3a"
      @confirm="onCalendarConfirm"
    />
  </div>
</template>

<style scoped>
.tips-next {
  position: relative;
  overflow: hidden;
  border-radius: 1.25rem;
  padding: 1.15rem 1.2rem 1.25rem;
  background:
    radial-gradient(120% 80% at 100% 0%, color-mix(in srgb, var(--app-tea) 70%, transparent), transparent 55%),
    linear-gradient(160deg, color-mix(in srgb, var(--app-surface) 92%, var(--app-tea)), var(--app-surface));
  border: 1px solid var(--app-border);
  box-shadow: 0 8px 24px var(--app-shadow);
}
.tips-next--done {
  background: var(--app-surface);
}
.tips-next__eyebrow {
  font-size: 0.6875rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: var(--app-muted);
  margin-bottom: 0.35rem;
}
.tips-next__title {
  font-size: 1.25rem;
  font-weight: 800;
  color: var(--app-cocoa);
  letter-spacing: 0.02em;
  line-height: 1.25;
}
.tips-next__meta {
  margin-top: 0.45rem;
  font-size: 0.8125rem;
  font-weight: 700;
  color: var(--app-cocoa-secondary);
}
.tips-next__dot {
  margin: 0 0.35rem;
  color: var(--app-muted);
}
.tips-next__hint {
  margin-top: 0.7rem;
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1.55;
  color: var(--app-cocoa-secondary);
}
.tips-next__react {
  margin-top: 0.75rem;
  padding-top: 0.7rem;
  border-top: 1px dashed color-mix(in srgb, var(--app-border) 85%, transparent);
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.tips-next__react p {
  margin: 0;
  font-size: 0.6875rem;
  font-weight: 600;
  line-height: 1.5;
  color: var(--app-cocoa-secondary);
}
.tips-next__react-k {
  display: inline-block;
  min-width: 3.2rem;
  margin-right: 0.35rem;
  font-weight: 800;
  color: var(--app-muted);
}
.tips-next__mark {
  margin-top: 0.85rem;
  width: 100%;
  min-height: 2.5rem;
  border-radius: 0.9rem;
  font-size: 0.875rem;
  font-weight: 800;
  color: var(--app-on-primary);
  background: var(--app-cocoa);
}

.tips-block {
  background: var(--app-surface);
  border: 1px solid var(--app-border);
  border-radius: 1.25rem;
  padding: 1rem 1rem 1.1rem;
  box-shadow: 0 4px 16px var(--app-shadow);
}
.tips-block__title {
  font-size: 1.05rem;
  font-weight: 800;
  color: var(--app-cocoa);
}
.tips-block__sub {
  margin-top: 0.2rem;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--app-muted);
}

.tips-path {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  margin: 0.85rem 0 0.35rem;
}
.tips-path__label {
  font-size: 0.6875rem;
  font-weight: 800;
  color: var(--app-muted);
}
.tips-path__label--gap {
  margin-left: 0.35rem;
}
.tips-path__chip {
  font-size: 0.75rem;
  font-weight: 700;
  padding: 0.28rem 0.65rem;
  border-radius: 999px;
  border: 1px solid var(--app-border);
  background: color-mix(in srgb, var(--app-tea) 35%, var(--app-surface));
  color: var(--app-cocoa-secondary);
}
.tips-path__chip.is-on {
  background: var(--app-cocoa);
  border-color: var(--app-cocoa);
  color: var(--app-on-primary);
}

.vax-rail {
  list-style: none;
  margin: 0.75rem 0 0;
  padding: 0;
}
.vax-node {
  display: grid;
  grid-template-columns: 1.1rem 1fr;
  gap: 0.65rem;
  position: relative;
}
.vax-node + .vax-node {
  margin-top: 0.15rem;
}
.vax-node__axis {
  position: relative;
  display: flex;
  justify-content: center;
}
.vax-node__axis::before {
  content: '';
  position: absolute;
  top: 1.1rem;
  bottom: -0.35rem;
  width: 2px;
  background: color-mix(in srgb, var(--app-border) 85%, var(--app-tea));
}
.vax-node:last-child .vax-node__axis::before {
  display: none;
}
.vax-node__dot {
  position: relative;
  z-index: 1;
  margin-top: 0.55rem;
  width: 0.65rem;
  height: 0.65rem;
  border-radius: 999px;
  background: var(--app-surface);
  border: 2px solid color-mix(in srgb, var(--app-cocoa) 35%, var(--app-border));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--app-tea) 45%, transparent);
}
.vax-node.is-done .vax-node__dot {
  background: var(--app-status-safe);
  border-color: var(--app-status-safe);
}
.vax-node.is-due .vax-node__dot,
.vax-node.is-next .vax-node__dot {
  background: #c4a574;
  border-color: #c4a574;
}
.vax-node.is-delayed .vax-node__dot {
  background: var(--app-status-warn);
  border-color: var(--app-status-warn);
}
.vax-node__body {
  padding: 0.45rem 0.55rem 0.7rem;
  border-radius: 0.9rem;
  transition: background 0.15s ease;
}
.vax-node.is-next .vax-node__body {
  background: color-mix(in srgb, var(--app-tea) 55%, var(--app-surface));
}
.vax-node.is-done .vax-node__body {
  opacity: 0.72;
}
.vax-node__row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.65rem;
}
.vax-node__actions {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.3rem;
  flex-shrink: 0;
}
.vax-node__name {
  font-size: 0.9rem;
  font-weight: 800;
  color: var(--app-cocoa);
  line-height: 1.3;
}
.vax-node__age {
  margin-top: 0.15rem;
  font-size: 0.6875rem;
  font-weight: 600;
  color: var(--app-muted);
  line-height: 1.4;
}
.vax-node__mark {
  flex-shrink: 0;
  font-size: 0.75rem;
  font-weight: 800;
  padding: 0.35rem 0.7rem;
  border-radius: 999px;
  border: 1px solid var(--app-border);
  background: var(--app-surface);
  color: var(--app-cocoa);
}
.vax-node__clear {
  font-size: 0.6875rem;
  font-weight: 700;
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  color: var(--app-status-alert);
  background: transparent;
}
.vax-node.is-done .vax-node__mark {
  background: var(--app-status-safe-bg);
  border-color: color-mix(in srgb, var(--app-status-safe) 35%, var(--app-border));
  color: var(--app-status-safe);
}
.vax-node__status {
  margin-top: 0.4rem;
  display: inline-flex;
  font-size: 0.6875rem;
  font-weight: 800;
  padding: 0.18rem 0.5rem;
  border-radius: 999px;
}
.vax-node__delay {
  margin-top: 0.45rem;
  font-size: 0.6875rem;
  font-weight: 600;
  line-height: 1.5;
  color: var(--app-cocoa-secondary);
}

.tone-done {
  color: var(--app-status-safe);
  background: var(--app-status-safe-bg);
}
.tone-due {
  color: #8a6a3d;
  background: color-mix(in srgb, var(--app-tea) 70%, #fff);
}
.tone-delayed {
  color: var(--app-status-warn);
  background: var(--app-status-warn-bg);
}
.tone-soon {
  color: var(--app-muted);
  background: color-mix(in srgb, var(--app-tea) 40%, var(--app-surface));
}

.tips-source,
.tips-disclaimer {
  margin-top: 0.85rem;
  font-size: 0.625rem;
  font-weight: 600;
  line-height: 1.55;
  color: var(--app-muted);
}
.tips-disclaimer {
  text-align: center;
  padding: 0 0.5rem;
}

.tips-optional-toggle {
  margin-top: 0.85rem;
  width: 100%;
  padding: 0.7rem 0.85rem;
  border-radius: 0.9rem;
  font-size: 0.8125rem;
  font-weight: 800;
  color: var(--app-btn-milk-text);
  background: color-mix(in srgb, var(--app-tea) 45%, var(--app-surface));
  border: 1px dashed color-mix(in srgb, var(--app-cocoa) 16%, var(--app-border));
}
.vax-rail--optional {
  margin-top: 0.55rem;
  padding-top: 0.25rem;
  border-top: 1px dashed var(--app-border);
}

.ref-stack {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  margin-top: 0.85rem;
}
.ref-card {
  border-radius: 1rem;
  border: 1px solid var(--app-border);
  background: color-mix(in srgb, var(--app-tea) 28%, var(--app-surface));
  overflow: hidden;
}
.ref-card.is-open {
  background: var(--app-surface);
  box-shadow: 0 4px 14px var(--app-shadow);
}
.ref-card__head {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.85rem 0.95rem;
  text-align: left;
}
.ref-card__title {
  font-size: 0.9375rem;
  font-weight: 800;
  color: var(--app-cocoa);
}
.ref-card__summary {
  margin-top: 0.2rem;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--app-cocoa-secondary);
  line-height: 1.4;
}
.ref-card__chev {
  flex-shrink: 0;
  font-size: 0.6875rem;
  font-weight: 800;
  color: var(--app-muted);
}
.ref-card__body {
  padding: 0 0.95rem 0.95rem;
  border-top: 1px solid color-mix(in srgb, var(--app-border) 80%, transparent);
}
.ref-card__list {
  margin: 0.75rem 0 0;
  padding-left: 1.05rem;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
.ref-card__list li {
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--app-cocoa-secondary);
  line-height: 1.5;
}
.ref-card__source {
  margin-top: 0.7rem;
  font-size: 0.625rem;
  font-weight: 700;
  color: var(--app-muted);
}
</style>
