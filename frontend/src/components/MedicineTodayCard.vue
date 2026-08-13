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
      <span class="med-today__hint">点按时打卡</span>
    </div>
    <van-loading v-if="loading" class="flex justify-center py-3" size="18" />
    <div v-else class="med-today__chips">
      <button
        v-for="item in items"
        :key="`${item.planId}-${item.time}`"
        type="button"
        class="med-today__chip"
        :class="item.done ? 'med-today__chip--done' : 'med-today__chip--pending'"
        :disabled="item.done || checking === `${item.planId}-${item.time}`"
        @click="checkin(item)"
      >
        <span class="med-today__chip-name">{{ item.name }}</span>
        <span class="med-today__chip-state">{{ item.done ? '已服' : '待服' }}</span>
      </button>
    </div>
  </div>
</template>
