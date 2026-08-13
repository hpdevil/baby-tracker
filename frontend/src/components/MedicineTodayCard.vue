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
  <div v-if="loading || items.length" class="card p-4">
    <div class="flex items-center justify-between mb-2">
      <h3 class="text-sm font-bold text-cocoa">今日用药</h3>
      <span class="text-[10px] font-semibold text-muted">点按时打卡</span>
    </div>
    <van-loading v-if="loading" class="flex justify-center py-4" size="20" />
    <div v-else class="space-y-2">
      <button
        v-for="item in items"
        :key="`${item.planId}-${item.time}`"
        type="button"
        class="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left transition-colors"
        :class="item.done
          ? 'border-border-soft bg-surface opacity-70'
          : 'border-btn-med-text/25'"
        :style="item.done ? undefined : { background: 'color-mix(in srgb, var(--app-btn-med) 35%, transparent)' }"
        :disabled="item.done || checking === `${item.planId}-${item.time}`"
        @click="checkin(item)"
      >
        <div class="min-w-0">
          <div class="text-sm font-bold text-cocoa truncate">
            {{ item.time }} · {{ item.name }}
          </div>
          <div v-if="item.dose" class="text-[10px] font-semibold text-muted mt-0.5">{{ item.dose }}</div>
        </div>
        <span
          class="shrink-0 text-xs font-bold"
          :class="item.done ? 'text-status-safe' : 'text-btn-med-text'"
        >
          {{ item.done ? '已打' : '打卡' }}
        </span>
      </button>
    </div>
  </div>
</template>
