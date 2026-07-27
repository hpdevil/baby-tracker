<script setup>
defineProps({
  text: { type: String, required: true },
  source: { type: String, default: '' },
})
</script>

<template>
  <p class="guidance-hint">
    <span class="guidance-hint__text">{{ text }}</span>
    <span v-if="source" class="guidance-hint__source">{{ source }}</span>
  </p>
</template>
