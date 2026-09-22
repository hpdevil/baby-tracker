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
  <button type="button" class="card milk-home-card px-4 py-3.5 text-left w-full" @click="router.push({ name: 'milk-plan' })">
    <div class="milk-home-card__eyebrow">转奶</div>
    <div class="milk-home-card__title">{{ loading ? '…' : title }}</div>
    <p class="milk-home-card__body">
      {{ loading ? '' : headline }}
    </p>
  </button>
</template>
