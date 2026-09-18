<script setup>
import { ref, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { allergyPlanApi } from '../api'

const props = defineProps({
  refreshKey: { type: Number, default: 0 },
})

const router = useRouter()
const loading = ref(true)
const active = ref(false)
const headline = ref('')
const title = ref('')

async function load() {
  loading.value = true
  try {
    const { data } = await allergyPlanApi.today()
    active.value = !!data.active
    if (data.active && data.today) {
      title.value = data.today.meta?.title || '转奶计划'
      headline.value = data.today.headline || data.today.meta?.core || ''
    } else {
      title.value = '转奶计划'
      headline.value = '尚未启用 · 点此按医嘱排期记录'
    }
  } catch {
    active.value = false
    title.value = '转奶计划'
    headline.value = '加载失败，点此重试'
  } finally {
    loading.value = false
  }
}

watch(() => props.refreshKey, load)
onMounted(load)
</script>

<template>
  <button
    type="button"
    class="card mx-4 md:mx-6 mt-3 px-4 py-3 text-left w-[calc(100%-2rem)] md:w-[calc(100%-3rem)]"
    @click="router.push({ name: 'milk-plan' })"
  >
    <div class="text-[11px] font-bold text-muted">转奶</div>
    <div class="text-sm font-extrabold text-cocoa mt-0.5">{{ loading ? '…' : title }}</div>
    <p class="text-xs font-semibold text-btn-milk-text mt-1 leading-snug line-clamp-2">
      {{ loading ? '' : headline }}
    </p>
  </button>
</template>
