<script setup>
import { ref } from 'vue'

defineProps({
  text: { type: String, required: true },
  source: { type: String, default: '' },
})

const open = ref(false)
</script>

<template>
  <div class="guidance-hint-wrap">
    <button type="button" class="guidance-hint-toggle" @click="open = !open">
      <span>{{ open ? '收起喂养说明' : '了解更多' }}{{ source ? ` · ${source}` : '' }}</span>
      <span class="text-muted">{{ open ? '▲' : '▼' }}</span>
    </button>
    <p v-if="open" class="guidance-hint mt-2">
      <span class="guidance-hint__text">{{ text }}</span>
    </p>
  </div>
</template>
