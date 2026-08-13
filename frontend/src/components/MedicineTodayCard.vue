<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { showSuccessToast, showFailToast } from 'vant'
import { medicineApi } from '../api'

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

async function resolveActivePlanCount(fromToday) {
  if (typeof fromToday === 'number' && fromToday >= 0) return fromToday
  try {
    const { data } = await medicineApi.plans()
    const plans = data.plans || []
    return plans.filter((p) => p.active).length
  } catch {
    return 0
  }
}

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const { data } = await medicineApi.plansToday()
    items.value = Array.isArray(data?.items) ? data.items : []
    allDone.value = !!data?.allDone || (items.value.length > 0 && items.value.every((i) => i.done))
    applicableCount.value = data?.applicableCount ?? items.value.length
    // 旧后端可能没有 activePlanCount：再拉一次计划列表兜底，避免有计划却整条消失
    activePlanCount.value = await resolveActivePlanCount(
      typeof data?.activePlanCount === 'number' ? data.activePlanCount : undefined
    )
  } catch (err) {
    items.value = []
    allDone.value = false
    applicableCount.value = 0
    loadError.value = err.message || '加载失败'
    activePlanCount.value = await resolveActivePlanCount(undefined)
  } finally {
    loading.value = false
  }
}

const showCompletedOnly = computed(
  () => !loading.value && !loadError.value && items.value.length > 0 && allDone.value
)

const hint = computed(() => {
  if (loadError.value) return '加载异常'
  if (showCompletedOnly.value) return '计划已连通'
  if (!activePlanCount.value && !items.value.length) return '可添加计划'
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
  <!-- 首页始终展示本条，避免「有计划 / 接口异常」时整段消失 -->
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

    <p v-else-if="showCompletedOnly" class="med-today__msg med-today__msg--ok">今日用药已完成</p>

    <div
      v-else-if="!items.length && activePlanCount > 0"
      class="med-today__msg"
    >
      <p>今日暂无待服时段（已启用 {{ activePlanCount }} 个计划）</p>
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
