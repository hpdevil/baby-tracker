<script setup>
import { computed } from 'vue'
import { useThemeStore } from '../stores/theme'

defineProps({
  chip: { type: Boolean, default: false },
})

const theme = useThemeStore()

const label = computed(() => {
  if (theme.mode === 'dark') return '夜间'
  if (theme.mode === 'black') return '黑金'
  if (theme.mode === 'dora') return '叮当'
  if (theme.mode === 'light') return '日间'
  return '自动'
})
</script>

<template>
  <button
    type="button"
    class="theme-toggle"
    :class="chip ? 'home-header__chip home-header__chip--theme' : 'btn-chip text-xs font-bold px-3 py-1.5 rounded-lg'"
    :aria-label="`切换主题，当前${label}`"
    @click="theme.cycle()"
  >
    {{ label }}
  </button>
</template>

<style scoped>
.theme-toggle:not(.home-header__chip) {
  min-height: 32px;
  color: var(--app-cocoa);
  background: var(--app-surface);
}
.theme-toggle:not(.home-header__chip):active {
  filter: brightness(0.96);
}
</style>
