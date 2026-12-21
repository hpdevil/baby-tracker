<script setup>
import { computed } from 'vue'

const props = defineProps({
  activeSleep: { type: Object, default: null },
  /** 短时可撤销时，主钮改成「撤销」 */
  canUndo: { type: Boolean, default: false },
  busy: { type: Boolean, default: false },
})

const emit = defineEmits(['feeding', 'diaper', 'spit', 'solid', 'sleep-toggle', 'temperature', 'pumping', 'medicine'])

const sleepLabel = computed(() => {
  if (props.canUndo) return '撤销'
  return props.activeSleep ? '醒了' : '睡觉'
})

const primary = computed(() => [
  { key: 'feeding', label: '喂奶', emit: 'feeding', class: 'btn-action--milk' },
  { key: 'diaper', label: '尿布', emit: 'diaper', class: 'btn-action--diaper' },
  {
    key: 'sleep',
    label: sleepLabel.value,
    emit: 'sleep-toggle',
    class: 'btn-action--sleep',
  },
  { key: 'pumping', label: '泵奶', emit: 'pumping', class: 'btn-action--pump' },
])

const secondary = [
  { key: 'solid', label: '辅食', emit: 'solid', class: 'btn-action--solid' },
  { key: 'spit', label: '吐奶', emit: 'spit', class: 'btn-action--spit' },
  { key: 'temperature', label: '体温', emit: 'temperature', class: 'btn-action--temp' },
  { key: 'medicine', label: '临时用药', emit: 'medicine', class: 'btn-action--med' },
]

function onAction(a) {
  if (props.busy && a.emit === 'sleep-toggle') return
  emit(a.emit)
}
</script>

<template>
  <div class="space-y-3">
    <div class="quick-actions">
      <button
        v-for="a in primary"
        :key="a.key"
        type="button"
        class="quick-actions__btn btn-action rounded-2xl"
        :class="a.class"
        :disabled="busy && a.emit === 'sleep-toggle'"
        @click="onAction(a)"
      >
        <span class="quick-actions__label">{{ a.label }}</span>
      </button>
    </div>

    <div class="quick-actions">
      <button
        v-for="a in secondary"
        :key="a.key"
        type="button"
        class="quick-actions__btn btn-action rounded-2xl"
        :class="a.class"
        @click="onAction(a)"
      >
        <span class="quick-actions__label">{{ a.label }}</span>
      </button>
    </div>
  </div>
</template>
