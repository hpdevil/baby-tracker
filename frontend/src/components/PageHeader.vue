<script setup>
import ThemeToggle from './ThemeToggle.vue'

defineProps({
  title: { type: String, required: true },
})
</script>

<template>
  <div class="flex items-center justify-between px-4 md:px-6 pt-5 pb-3">
    <h2 class="text-xl font-bold text-cocoa tracking-tight">{{ title }}</h2>
    <ThemeToggle />
  </div>
</template>
