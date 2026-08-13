<script setup>
import { ref, computed } from 'vue'
import { useAuthStore } from '../stores/auth'
import { getFeedingGuidance, getSleepGuidance, getDiaperGuidance, getTempGuidance } from '../data/guidance'

const emit = defineEmits(['feeding', 'diaper', 'sleep', 'awake', 'temperature', 'pumping', 'medicine'])

const auth = useAuthStore()
const ageDays = computed(() => auth.daysSinceBirth)
const showMore = ref(false)

const primary = computed(() => [
  { key: 'feeding', label: '喂奶', emit: 'feeding', class: 'btn-action--milk', hint: getFeedingGuidance(ageDays.value).hint },
  { key: 'diaper', label: '尿布', emit: 'diaper', class: 'btn-action--diaper', hint: getDiaperGuidance(ageDays.value).hint },
  { key: 'awake', label: '醒了', emit: 'awake', class: 'btn-action--sleep', hint: '标记清醒 · 倒算睡眠' },
  { key: 'pumping', label: '泵奶', emit: 'pumping', class: 'btn-action--pump', hint: '左右分别记或填总量' },
])

const moreActions = computed(() => [
  { key: 'sleep', label: '睡觉', emit: 'sleep', class: 'btn-action--sleep', hint: getSleepGuidance(ageDays.value).hint },
  { key: 'temperature', label: '体温', emit: 'temperature', class: 'btn-action--temp', hint: getTempGuidance().hint },
  { key: 'medicine', label: '用药', emit: 'medicine', class: 'btn-action--med', hint: '维生素D / 退烧药' },
])

function onPrimary(a) {
  emit(a.emit)
}

function onMore(a) {
  showMore.value = false
  emit(a.emit)
}
</script>

<template>
  <div class="space-y-2">
    <div class="quick-actions">
      <button
        v-for="a in primary"
        :key="a.key"
        type="button"
        class="quick-actions__btn btn-action rounded-2xl"
        :class="a.class"
        @click="onPrimary(a)"
      >
        <span class="quick-actions__label">{{ a.label }}</span>
        <span class="quick-actions__hint">{{ a.hint }}</span>
      </button>
    </div>

    <button type="button" class="quick-actions__more" @click="showMore = true">
      更多 · 睡觉 / 体温 / 用药
    </button>

    <van-action-sheet v-model:show="showMore" title="更多记录" cancel-text="取消" close-on-click-action>
      <div class="px-4 pb-6 pt-1 space-y-2">
        <button
          v-for="a in moreActions"
          :key="a.key"
          type="button"
          class="w-full flex items-center justify-between gap-3 px-4 py-3.5 rounded-2xl btn-action text-left"
          :class="a.class"
          @click="onMore(a)"
        >
          <span class="text-base font-extrabold tracking-wide">{{ a.label }}</span>
          <span class="text-[11px] font-semibold opacity-75 text-right leading-snug max-w-[60%]">{{ a.hint }}</span>
        </button>
      </div>
    </van-action-sheet>
  </div>
</template>
