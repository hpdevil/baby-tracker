<script setup>
import { computed } from 'vue'
import { useAuthStore } from '../stores/auth'
import { getFeedingGuidance, getSleepGuidance, getDiaperGuidance, getTempGuidance } from '../data/guidance'

const emit = defineEmits(['feeding', 'diaper', 'sleep', 'awake', 'temperature', 'pumping', 'medicine'])

const auth = useAuthStore()
const ageDays = computed(() => auth.daysSinceBirth)

const primary = computed(() => [
  { key: 'feeding', label: '喂奶', emit: 'feeding', class: 'btn-action--milk', hint: getFeedingGuidance(ageDays.value).hint },
  { key: 'diaper', label: '尿布', emit: 'diaper', class: 'btn-action--diaper', hint: getDiaperGuidance(ageDays.value).hint },
  { key: 'awake', label: '醒了', emit: 'awake', class: 'btn-action--sleep', hint: '标记清醒 · 倒算睡眠' },
  { key: 'pumping', label: '泵奶', emit: 'pumping', class: 'btn-action--pump', hint: '左右分别记或填总量' },
])

const secondary = computed(() => [
  { key: 'sleep', label: '睡觉', emit: 'sleep', class: 'btn-action--sleep', hint: getSleepGuidance(ageDays.value).hint },
  { key: 'temperature', label: '体温', emit: 'temperature', class: 'btn-action--temp', hint: getTempGuidance().hint },
  { key: 'medicine', label: '临时用药', emit: 'medicine', class: 'btn-action--med', hint: '单次记录，非计划' },
])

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
        <span class="quick-actions__hint">{{ a.hint }}</span>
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
        <span class="quick-actions__hint">{{ a.hint }}</span>
      </button>
    </div>
  </div>
</template>
