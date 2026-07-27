<script setup>
defineProps({
  status: { type: Object, required: true },
})

const levelStyles = {
  green: {
    wrap: 'bg-status-safe-bg border-status-safe/30',
    dot: 'bg-status-safe',
    meta: 'text-status-safe',
    text: 'text-status-safe',
    label: '状态良好',
  },
  yellow: {
    wrap: 'bg-status-warn-bg border-status-warn/30',
    dot: 'bg-status-warn',
    meta: 'text-status-warn',
    text: 'text-status-warn',
    label: '留意信号',
  },
  red: {
    wrap: 'bg-status-alert-bg border-status-alert/30 animate-pulse-gentle',
    dot: 'bg-status-alert',
    meta: 'text-status-alert',
    text: 'text-status-alert',
    label: '需要关注',
  },
  neutral: {
    wrap: 'bg-surface border-border-soft',
    dot: 'bg-tea-dark',
    meta: 'text-cocoa-secondary',
    text: 'text-cocoa',
    label: '喂养提示',
  },
}
</script>

<template>
  <div
    class="card border-2 p-4 md:p-5"
    :class="(levelStyles[status.level] || levelStyles.neutral).wrap"
  >
    <div class="flex items-start gap-3">
      <div class="shrink-0 w-8 h-8 rounded-lg flex items-center justify-center bg-surface border border-border-soft">
        <div class="w-2 h-2 rounded-full" :class="(levelStyles[status.level] || levelStyles.neutral).dot" />
      </div>
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mb-1.5">
          <span class="text-xs font-bold" :class="(levelStyles[status.level] || levelStyles.neutral).meta">
            {{ (levelStyles[status.level] || levelStyles.neutral).label }}
          </span>
          <span v-if="status.typeLabel" class="text-xs font-semibold text-cocoa-secondary">
            上次 {{ status.typeLabel }} {{ status.lastTime }}
            <template v-if="status.deltaHours != null"> · {{ status.deltaHours }}h</template>
          </span>
        </div>
        <p class="text-sm leading-relaxed font-semibold" :class="(levelStyles[status.level] || levelStyles.neutral).text">
          {{ status.message }}
        </p>
      </div>
    </div>
  </div>
</template>
