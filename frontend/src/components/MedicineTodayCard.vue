<script setup>
import { ref, onMounted, watch } from 'vue'
import { showSuccessToast, showFailToast } from 'vant'
import { medicineApi } from '../api'

const props = defineProps({
  refreshKey: { type: Number, default: 0 },
})
const emit = defineEmits(['changed'])

const items = ref([])
const loading = ref(true)
const checking = ref(null)

async function load() {
  loading.value = true
  try {
    const { data } = await medicineApi.plansToday()
    items.value = data.items || []
  } catch {
    items.value = []
  } finally {
    loading.value = false
  }
}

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
  <div v-if="loading || items.length" class="med-today">
    <div class="med-today__head">
      <h3 class="med-today__title">今日用药</h3>
      <span class="med-today__hint">最近一次 · 点按打卡</span>
    </div>
    <van-loading v-if="loading" class="flex justify-center py-3" size="18" />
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
