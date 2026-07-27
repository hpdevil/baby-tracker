<script setup>
import { computed } from 'vue'
import { useThemeStore } from '../stores/theme'

const theme = useThemeStore()

const label = computed(() => {
  if (theme.mode === 'dark') return '夜间'
  if (theme.mode === 'light') return '日间'
  return '自动'
})
</script>

<template>
  <button
    type="button"
    class="theme-toggle btn-chip text-xs font-bold px-3 py-1.5 rounded-lg"
    :aria-label="`切换主题，当前${label}`"
    @click="theme.cycle()"
  >
    {{ label }}
  </button>
</template>

<style scoped>
.theme-toggle {
  min-height: 32px;
  color: var(--app-cocoa);
  background: var(--app-surface);
}
.theme-toggle:active {
  filter: brightness(0.94);
}
</style>
