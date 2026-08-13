<script setup>
import { computed } from 'vue'
import { useAuthStore } from '../stores/auth'
import { getFeedingGuidance, getSleepGuidance, getDiaperGuidance, getTempGuidance } from '../data/guidance'

defineEmits(['feeding', 'diaper', 'sleep', 'awake', 'temperature', 'pumping', 'medicine'])

const auth = useAuthStore()
const ageDays = computed(() => auth.daysSinceBirth)

const actions = computed(() => [
  { key: 'feeding', label: '喂奶', emit: 'feeding', class: 'btn-action--milk', hint: getFeedingGuidance(ageDays.value).hint },
  { key: 'diaper', label: '换尿布', emit: 'diaper', class: 'btn-action--diaper', hint: getDiaperGuidance(ageDays.value).hint },
  { key: 'awake', label: '醒了', emit: 'awake', class: 'btn-action--sleep', hint: '标记清醒 · 倒算睡眠' },
  { key: 'sleep', label: '睡觉', emit: 'sleep', class: 'btn-action--sleep', hint: getSleepGuidance(ageDays.value).hint },
  { key: 'temperature', label: '体温', emit: 'temperature', class: 'btn-action--temp', hint: getTempGuidance().hint },
  { key: 'pumping', label: '泵奶', emit: 'pumping', class: 'btn-action--pump', hint: '左右分别记或填总量' },
  { key: 'medicine', label: '用药', emit: 'medicine', class: 'btn-action--med', hint: '维生素D / 退烧药' },
])
</script>

<template>
  <div class="quick-actions quick-actions--3">
    <button
      v-for="a in actions"
      :key="a.key"
      type="button"
      class="quick-actions__btn btn-action rounded-2xl"
      :class="a.class"
      @click="$emit(a.emit)"
    >
      <span class="quick-actions__label">{{ a.label }}</span>
      <span class="quick-actions__hint">{{ a.hint }}</span>
    </button>
  </div>
</template>
