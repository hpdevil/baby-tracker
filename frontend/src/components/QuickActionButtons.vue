<script setup>
const emit = defineEmits(['feeding', 'diaper', 'spit', 'awake', 'temperature', 'pumping', 'medicine'])

const primary = [
  { key: 'feeding', label: '喂奶', emit: 'feeding', class: 'btn-action--milk' },
  { key: 'diaper', label: '尿布', emit: 'diaper', class: 'btn-action--diaper' },
  { key: 'awake', label: '醒了', emit: 'awake', class: 'btn-action--sleep' },
  { key: 'pumping', label: '泵奶', emit: 'pumping', class: 'btn-action--pump' },
]

const secondary = [
  { key: 'spit', label: '吐奶', emit: 'spit', class: 'btn-action--spit' },
  { key: 'temperature', label: '体温', emit: 'temperature', class: 'btn-action--temp' },
  { key: 'medicine', label: '临时用药', emit: 'medicine', class: 'btn-action--med' },
]

function onAction(a) {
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
        @click="onAction(a)"
      >
        <span class="quick-actions__label">{{ a.label }}</span>
      </button>
    </div>

    <div class="quick-actions quick-actions--3">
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
