<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { showSuccessToast, showFailToast } from 'vant'
import { medicineApi } from '../api'

const props = defineProps({
  refreshKey: { type: Number, default: 0 },
})
const emit = defineEmits(['changed'])

const items = ref([])
const allDone = ref(false)
const applicableCount = ref(0)
const activePlanCount = ref(0)
const loading = ref(true)
const loadError = ref('')
const checking = ref(null)

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const { data } = await medicineApi.plansToday()
    items.value = data.items || []
    allDone.value = !!data.allDone || (items.value.length > 0 && items.value.every((i) => i.done))
    applicableCount.value = data.applicableCount ?? items.value.length
    activePlanCount.value = data.activePlanCount ?? 0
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

const showCompletedOnly = computed(
  () => !loading.value && !loadError.value && items.value.length > 0 && allDone.value
)

/** 有今日项、加载中、报错、或存在启用计划时都展示，避免「有计划却整条消失」 */
const visible = computed(
  () =>
    loading.value ||
    items.value.length > 0 ||
    !!loadError.value ||
    activePlanCount.value > 0 ||
    applicableCount.value > 0
)

function stateLabel(item) {
  if (item.done) return '已服'
  if (item.overdue) return '未服'
  return '待服'
}

async function checkin(item) {
  if (item.done) return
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

watch(() => props.refreshKey, load)
onMounted(load)
</script>

<template>
  <div v-if="visible" class="med-today">
    <div class="med-today__head">
      <h3 class="med-today__title">今日用药</h3>
      <span class="med-today__hint">{{ showCompletedOnly ? '计划已连通' : '最近一次 · 点按打卡' }}</span>
    </div>

    <van-loading v-if="loading" class="flex justify-center py-3" size="18" />

    <p v-else-if="loadError" class="med-today__msg med-today__msg--err">{{ loadError }}</p>

    <p v-else-if="showCompletedOnly" class="med-today__msg med-today__msg--ok">今日用药已完成</p>

    <p
      v-else-if="!items.length && activePlanCount > 0"
      class="med-today__msg"
    >
      今日暂无待服时段（已启用 {{ activePlanCount }} 个计划）
    </p>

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
