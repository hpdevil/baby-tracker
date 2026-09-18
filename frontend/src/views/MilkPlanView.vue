<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import dayjs from 'dayjs'
import { showConfirmDialog, showFailToast, showSuccessToast } from 'vant'
import { allergyPlanApi, dietApi } from '../api'
import { useAuthStore } from '../stores/auth'
import { SYMPTOM_KEYS, P4_FOODS, defaultPhaseDates } from '../lib/allergyPlan'
import PageHeader from '../components/PageHeader.vue'
import DietForm from '../components/DietForm.vue'

const auth = useAuthStore()

const loading = ref(true)
const bundle = ref(null)
const showDates = ref(false)
const dateDraft = ref(null)

const viewDate = ref(dayjs().format('YYYY-MM-DD'))
const dayItems = ref([])
const dietLoading = ref(false)
const showDietForm = ref(false)
const editDiet = ref(null)
const recentFoods = ref([])
const presetFood = ref('')

const active = computed(() => !!bundle.value?.active)
const today = computed(() => bundle.value?.today || null)
const plan = computed(() => bundle.value?.plan || null)

const todayStr = computed(() => dayjs().format('YYYY-MM-DD'))
const isToday = computed(() => viewDate.value === todayStr.value)
const dayTitle = computed(() => {
  if (isToday.value) return '今天'
  if (viewDate.value === dayjs().subtract(1, 'day').format('YYYY-MM-DD')) return '昨天'
  return dayjs(viewDate.value).format('M月D日')
})

async function loadPlan() {
  loading.value = true
  try {
    const { data } = await allergyPlanApi.get()
    bundle.value = data
  } catch (err) {
    showFailToast(err.message || '加载转奶计划失败')
    bundle.value = null
  } finally {
    loading.value = false
  }
}

async function activate() {
  try {
    await showConfirmDialog({
      title: '启用转奶计划？',
      message: '将套用医嘱五阶段排期（日期可随后修改）。仅供家庭备忘。',
      confirmButtonText: '启用',
    })
  } catch {
    return
  }
  try {
    const { data } = await allergyPlanApi.activate()
    bundle.value = data
    showSuccessToast('已启用')
  } catch (err) {
    showFailToast(err.message || '启用失败')
  }
}

async function onSymptom(key) {
  try {
    await showConfirmDialog({
      title: '记录异常？',
      message: '阶段三会暂停加顿；阶段四会将该食物标为需忌口。',
      confirmButtonText: '确认',
      confirmButtonColor: '#c45c5c',
    })
  } catch {
    return
  }
  try {
    const { data } = await allergyPlanApi.symptom(key)
    bundle.value = data
    showSuccessToast('已记录')
  } catch (err) {
    showFailToast(err.message || '保存失败')
  }
}

async function onResume() {
  try {
    const { data } = await allergyPlanApi.resume()
    bundle.value = data
    showSuccessToast('已恢复加顿')
  } catch (err) {
    showFailToast(err.message || '操作失败')
  }
}

async function onP4Advance() {
  try {
    const { data } = await allergyPlanApi.p4Advance()
    bundle.value = data
    showSuccessToast(data.p4Done ? '本轮激发已完成' : '已记今天')
  } catch (err) {
    showFailToast(err.message || '操作失败')
  }
}

const avoidedLabels = computed(() => {
  const keys = today.value?.avoided || today.value?.p4?.avoided || []
  return keys.map((k) => P4_FOODS.find((f) => f.key === k)?.label || k)
})

function openDates() {
  const base = defaultPhaseDates()
  const cur = plan.value?.phaseDates || {}
  dateDraft.value = {
    p1: { ...base.p1, ...(cur.p1 || {}) },
    p2: { ...base.p2, ...(cur.p2 || {}) },
    p3: { ...base.p3, ...(cur.p3 || {}) },
    p4: { ...base.p4, ...(cur.p4 || {}) },
  }
  showDates.value = true
}

async function saveDates() {
  try {
    const { data } = await allergyPlanApi.update({ phaseDates: dateDraft.value })
    bundle.value = data
    showDates.value = false
    showSuccessToast('日期已更新')
  } catch (err) {
    showFailToast(err.message || '保存失败')
  }
}

async function loadDiet() {
  dietLoading.value = true
  try {
    const { data } = await dietApi.listByDate(viewDate.value)
    dayItems.value = data.items || []
  } catch (err) {
    showFailToast(err.message || '饮食加载失败')
    dayItems.value = []
  } finally {
    dietLoading.value = false
  }
}

async function loadRecent() {
  try {
    const { data } = await dietApi.recentFoods(16)
    recentFoods.value = data.foods || []
  } catch {
    recentFoods.value = []
  }
}

function shiftDay(delta) {
  viewDate.value = dayjs(viewDate.value).add(delta, 'day').format('YYYY-MM-DD')
}

function openCreateDiet(food = '') {
  editDiet.value = null
  presetFood.value = food
  showDietForm.value = true
}

function openEditDiet(item) {
  editDiet.value = item
  presetFood.value = ''
  showDietForm.value = true
}

async function removeDiet(item) {
  try {
    await showConfirmDialog({ title: '删除这条饮食？', confirmButtonText: '删除', confirmButtonColor: '#c45c5c' })
  } catch {
    return
  }
  try {
    await dietApi.remove(item.id)
    showSuccessToast('已删除')
    loadDiet()
  } catch (err) {
    showFailToast(err.message || '删除失败')
  }
}

function formatAmount(item) {
  if (item.amount == null || item.amount === '') return ''
  return `${item.amount}${item.unit || ''}`
}

function onDietSaved() {
  showDietForm.value = false
  loadDiet()
  loadRecent()
}

watch(viewDate, loadDiet)
onMounted(async () => {
  auth.refreshAgeDays()
  await loadPlan()
  await Promise.all([loadDiet(), loadRecent()])
})
</script>

<template>
  <div class="pb-10 milk-plan">
    <PageHeader title="转奶" />

    <van-loading v-if="loading" class="flex justify-center py-12" />

    <div v-else class="px-4 md:px-6 space-y-4">
      <section v-if="!active" class="card px-4 py-5">
        <h3 class="text-base font-extrabold text-cocoa">深度水解 → 母乳 · 忌口排期</h3>
        <p class="text-sm font-semibold text-muted mt-2 leading-relaxed">
          按医嘱五阶段记录与提醒：巩固水解、妈妈忌口、渐进母乳、食物激发、满六月评估。妈妈饮食也记在这里。
        </p>
        <van-button type="primary" block round class="!mt-4 !h-11 !font-bold" @click="activate">
          启用计划
        </van-button>
        <p class="text-[11px] font-semibold text-muted mt-3 leading-relaxed">
          {{ bundle?.disclaimer }}
        </p>
      </section>

      <template v-else>
        <section class="card px-4 py-4">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="text-[11px] font-bold text-muted">今日 · {{ today?.today }}</div>
              <h3 class="text-base font-extrabold text-cocoa mt-1">{{ today?.meta?.title }}</h3>
              <p class="text-sm font-bold text-btn-milk-text mt-2 leading-snug">{{ today?.headline }}</p>
            </div>
            <button type="button" class="text-xs font-bold text-btn-milk-text shrink-0" @click="openDates">
              改日期
            </button>
          </div>
          <ul v-if="today?.meta?.points?.length" class="mt-3 space-y-1.5">
            <li
              v-for="(line, i) in today.meta.points"
              :key="i"
              class="text-xs font-semibold text-muted leading-relaxed pl-2 border-l-2 border-border-soft"
            >
              {{ line }}
            </li>
          </ul>
          <p v-if="today?.paused" class="mt-3 text-xs font-bold text-status-warn">
            已因异常暂停加顿
            <button type="button" class="ml-2 underline text-btn-milk-text" @click="onResume">恢复</button>
          </p>
          <div v-if="today?.phaseKey === 'p4'" class="mt-3">
            <van-button size="small" round type="primary" class="!font-bold" @click="onP4Advance">
              记今天完成（推进吃/观察日）
            </van-button>
            <p
              v-if="avoidedLabels.length"
              class="text-[11px] font-semibold text-muted mt-2"
            >
              已标忌口：{{ avoidedLabels.join('、') }}
            </p>
          </div>
        </section>

        <section class="card px-4 py-4">
          <h4 class="text-sm font-extrabold text-cocoa">宝宝异常（影响加顿 / 激发）</h4>
          <div class="flex flex-wrap gap-2 mt-3">
            <button
              v-for="s in SYMPTOM_KEYS"
              :key="s.key"
              type="button"
              class="px-3 py-2 rounded-full text-xs font-bold border border-border-soft bg-surface"
              @click="onSymptom(s.key)"
            >
              {{ s.label }}
            </button>
          </div>
        </section>

        <section class="card px-4 py-4">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h4 class="text-sm font-extrabold text-cocoa">妈妈饮食</h4>
              <p class="text-[11px] font-semibold text-muted mt-0.5">忌口与激发试验都记在这里</p>
            </div>
            <button type="button" class="text-xs font-bold text-btn-milk-text" @click="openCreateDiet()">
              + 记一笔
            </button>
          </div>

          <div class="flex items-center justify-between mt-3 mb-2">
            <button type="button" class="text-xs font-bold text-muted px-2 py-1" @click="shiftDay(-1)">‹</button>
            <span class="text-sm font-bold text-cocoa">{{ dayTitle }}</span>
            <button
              type="button"
              class="text-xs font-bold text-muted px-2 py-1"
              :disabled="isToday"
              @click="shiftDay(1)"
            >
              ›
            </button>
          </div>

          <div v-if="recentFoods.length" class="flex flex-wrap gap-1.5 mb-3">
            <button
              v-for="f in recentFoods"
              :key="f"
              type="button"
              class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-surface border border-border-soft"
              @click="openCreateDiet(f)"
            >
              {{ f }}
            </button>
          </div>

          <van-loading v-if="dietLoading" class="flex justify-center py-4" />
          <p v-else-if="!dayItems.length" class="text-xs font-semibold text-muted py-3">这一天还没有饮食记录</p>
          <ul v-else class="space-y-2">
            <li
              v-for="item in dayItems"
              :key="item.id"
              class="flex items-center gap-2 py-2 border-b border-border-soft/70 last:border-0"
            >
              <button type="button" class="flex-1 text-left min-w-0" @click="openEditDiet(item)">
                <span class="text-xs font-bold tabular-nums text-muted">{{ dayjs(item.timestamp).format('HH:mm') }}</span>
                <span class="ml-2 text-sm font-bold text-cocoa">{{ item.food }}</span>
                <span v-if="formatAmount(item)" class="ml-1 text-xs font-semibold text-muted">{{ formatAmount(item) }}</span>
              </button>
              <button type="button" class="text-[11px] font-bold text-status-warn shrink-0" @click="removeDiet(item)">
                删
              </button>
            </li>
          </ul>
        </section>

        <p class="text-[11px] font-semibold text-muted leading-relaxed px-1">
          {{ bundle?.disclaimer }}
        </p>
      </template>
    </div>

    <van-popup v-model:show="showDates" position="bottom" round>
      <div class="px-4 pt-4 pb-8">
        <h3 class="text-base font-extrabold text-cocoa mb-3">阶段日期</h3>
        <div v-if="dateDraft" class="space-y-3">
          <label v-for="key in ['p1', 'p2', 'p3', 'p4']" :key="key" class="block text-xs font-bold text-muted">
            {{ key.toUpperCase() }}
            <div class="flex gap-2 mt-1">
              <input v-model="dateDraft[key].start" type="date" class="flex-1 rounded-lg border border-border-soft px-2 py-2 text-sm" />
              <input v-model="dateDraft[key].end" type="date" class="flex-1 rounded-lg border border-border-soft px-2 py-2 text-sm" />
            </div>
          </label>
        </div>
        <van-button type="primary" block round class="!mt-4 !h-11 !font-bold" @click="saveDates">保存</van-button>
      </div>
    </van-popup>

    <DietForm
      v-model:show="showDietForm"
      :edit-record="editDiet"
      :preset-food="presetFood"
      @saved="onDietSaved"
    />
  </div>
</template>
