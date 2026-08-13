<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { showSuccessToast, showFailToast } from 'vant'
import { medicineApi } from '../api'
import { buildTodayItemsFromPlans } from '../lib/medicineTodayFallback'

const props = defineProps({
  refreshKey: { type: Number, default: 0 },
})
const emit = defineEmits(['changed'])
const router = useRouter()

const items = ref([])
const allDone = ref(false)
const applicableCount = ref(0)
const activePlanCount = ref(0)
const loading = ref(true)
const loadError = ref('')
const checking = ref(null)

function normalizePlansPayload(data) {
  if (Array.isArray(data?.plans)) return data.plans
  if (Array.isArray(data)) return data
  return []
}

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const [todayOutcome, plansOutcome] = await Promise.all([
      medicineApi
        .plansToday()
        .then((res) => ({ ok: true, data: res.data }))
        .catch((err) => ({ ok: false, err })),
      medicineApi
        .plans()
        .then((res) => ({ ok: true, plans: normalizePlansPayload(res.data) }))
        .catch((err) => ({ ok: false, err })),
    ])

    const plans = plansOutcome.ok ? plansOutcome.plans : []
    const activeFromPlans = plans.filter((p) => p && (p.active === true || p.active === 1)).length

    if (todayOutcome.ok) {
      const data = todayOutcome.data || {}
      let nextItems = Array.isArray(data.items) ? data.items : []
      let nextApplicable = data.applicableCount ?? nextItems.length
      let nextAllDone =
        !!data.allDone || (nextItems.length > 0 && nextItems.every((i) => i.done))

      // today 说没计划、但 /plans 有启用计划 → 用计划列表兜底生成 chips（防旧后端空 items）
      if (!nextItems.length && activeFromPlans > 0) {
        const built = buildTodayItemsFromPlans(plans)
        if (built.items.length) {
          nextItems = built.items
          nextApplicable = built.applicableCount
          nextAllDone = false
        }
      }

      items.value = nextItems
      allDone.value = nextAllDone
      applicableCount.value = nextApplicable
      // 启用数以 /plans 为准；仅当 /plans 失败时才信 today（且忽略误报的 0）
      if (plansOutcome.ok) {
        activePlanCount.value = activeFromPlans
      } else if (typeof data.activePlanCount === 'number' && data.activePlanCount > 0) {
        activePlanCount.value = data.activePlanCount
      } else {
        activePlanCount.value = nextItems.length ? Math.max(nextItems.length, 1) : 0
      }
    } else {
      // today 失败：有计划则兜底 chips，否则只展示错误
      if (activeFromPlans > 0) {
        const built = buildTodayItemsFromPlans(plans)
        items.value = built.items
        allDone.value = false
        applicableCount.value = built.applicableCount
        activePlanCount.value = activeFromPlans
        loadError.value = built.items.length ? '' : todayOutcome.err?.message || '加载失败'
      } else {
        items.value = []
        allDone.value = false
        applicableCount.value = 0
        activePlanCount.value = 0
        loadError.value = todayOutcome.err?.message || '加载失败'
      }
    }
  } catch (err) {
    items.value = []
    allDone.value = false
    applicableCount.value = 0
    activePlanCount.value = 0
    loadError.value = err.message || '加载失败'
  } finally {
    loading.value = false
  }
}

const hint = computed(() => {
  if (loadError.value) return '加载异常'
  if (!activePlanCount.value && !items.value.length) return '可添加计划'
  if (!items.value.length && activePlanCount.value > 0) return '今日无需服药'
  if (allDone.value && items.value.length) return '今日已完成'
  return '最近一次 · 点按打卡'
})

function stateLabel(item) {
  if (!item) return ''
  if (item.done) return '已服'
  if (item.overdue) return '未服'
  return '待服'
}

async function checkin(item) {
  if (!item || item.done) return
  checking.value = `${item.planId}-${item.time}`
  try {
    await medicineApi.checkin({ planId: item.planId, time: item.time })
    showSuccessToast(`已打卡 ${item.name}`)
    await load()
    emit('changed')
  } catch (err) {
    showFailToast(err.message || '打卡失败')
  } finally {
    checking.value = null
  }
}

function goPlans() {
  router.push({ name: 'medicine-plans' })
}

watch(() => props.refreshKey, load)
onMounted(load)
</script>

<template>
  <!-- 首页始终展示；「还没有用药计划」仅当 /plans 确实无启用计划 -->
  <div class="med-today">
    <div class="med-today__head">
      <h3 class="med-today__title">今日用药</h3>
      <span class="med-today__hint">{{ hint }}</span>
    </div>

    <van-loading v-if="loading" class="flex justify-center py-3" size="18" />

    <div v-else-if="loadError" class="med-today__msg med-today__msg--err">
      <p>{{ loadError }}</p>
      <button type="button" class="med-today__link" @click="goPlans">去用药计划</button>
    </div>

    <div
      v-else-if="!items.length && activePlanCount > 0"
      class="med-today__msg"
    >
      <p>今日无需服药（已启用 {{ activePlanCount }} 个计划）</p>
      <button type="button" class="med-today__link" @click="goPlans">管理计划</button>
    </div>

    <div v-else-if="!items.length" class="med-today__msg">
      <p>还没有用药计划</p>
      <button type="button" class="med-today__link" @click="goPlans">去添加用药计划</button>
    </div>

    <div v-else class="med-today__chips">
      <button
        v-for="item in items"
        :key="`${item.planId}-${item.time}`"
        type="button"
        class="med-today__chip"
        :class="{
          'med-today__chip--done': item.done,
          'med-today__chip--pending': !item.done && !item.overdue,
          'med-today__chip--missed': !item.done && item.overdue,
        }"
        :disabled="item.done || checking === `${item.planId}-${item.time}`"
        @click="checkin(item)"
      >
        <span class="med-today__chip-name">{{ item.name }} · {{ item.time }}</span>
        <span class="med-today__chip-state">{{ stateLabel(item) }}</span>
      </button>
    </div>
  </div>
</template>
