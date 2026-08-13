<script setup>
import { ref, computed, watch } from 'vue'
import { showConfirmDialog, showToast } from 'vant'
import dayjs from 'dayjs'
import { feedingApi, diaperApi, sleepApi, temperatureApi, pumpingApi, medicineApi, awakeApi } from '../api'
import { TYPE_LABELS } from '../composables/useFeedingStatus'
import { SLEEP_POSITIONS } from '../data/guidance'
import { estimateBreastMl } from '../lib/breastMilkEstimate'
import { useAuthStore } from '../stores/auth'

const props = defineProps({
  items: { type: Array, default: () => [] },
})
const emit = defineEmits(['deleted', 'edit'])

const auth = useAuthStore()
const PREVIEW_COUNT = 4
const expanded = ref(false)

watch(
  () => props.items.length,
  (len) => {
    if (len <= PREVIEW_COUNT) expanded.value = false
  }
)

const visibleItems = computed(() => {
  if (expanded.value || props.items.length <= PREVIEW_COUNT) return props.items
  return props.items.slice(0, PREVIEW_COUNT)
})

const canToggle = computed(() => props.items.length > PREVIEW_COUNT)

const removeApi = {
  feeding: feedingApi.remove,
  diaper: diaperApi.remove,
  sleep: sleepApi.remove,
  temperature: temperatureApi.remove,
  pumping: pumpingApi.remove,
  medicine: medicineApi.remove,
  awake: awakeApi.remove,
}

const editableTypes = new Set(['feeding', 'diaper', 'temperature', 'pumping', 'medicine'])

function formatItem(item) {
  if (item.record_type === 'feeding') {
    const label = TYPE_LABELS[item.type] || '喂奶'
    let detail
    if (item.type === 'breast_milk') {
      const est =
        item.estimatedMl ??
        (item.duration ? estimateBreastMl(item.duration, auth.daysSinceBirth) : null)
      const dur = item.duration ? `${item.duration}分钟` : null
      if (est != null) {
        detail = [dur, `约${est}ml（估算）`].filter(Boolean).join(' · ')
      } else {
        detail = item.remark || dur || '亲喂'
      }
    } else {
      detail = `${item.amount || 0}ml`
    }
    return { type: 'feeding', title: `${label} · ${detail}`, time: item.timestamp }
  }
  if (item.record_type === 'diaper') {
    const map = { pee: '小便', poop: '大便', both: '大小便' }
    const extra = [item.color, item.texture].filter(Boolean).join(' · ')
    return { type: 'diaper', title: `换尿布 · ${map[item.type]}${extra ? ' · ' + extra : ''}`, time: item.timestamp }
  }
  if (item.record_type === 'sleep') {
    const dur = item.duration ? `${item.duration}分钟` : '进行中'
    const pos = item.position ? ` · ${SLEEP_POSITIONS[item.position] || item.position}` : ''
    return { type: 'sleep', title: `睡觉 · ${dur}${pos}`, time: item.timestamp }
  }
  if (item.record_type === 'temperature') {
    const method = { armpit: '腋', ear: '耳', forehead: '额' }[item.method] || ''
    return { type: 'temperature', title: `体温 · ${method}${item.value}°C`, time: item.timestamp }
  }
  if (item.record_type === 'pumping') {
    const parts = []
    if (item.amount_left) parts.push(`左${item.amount_left}`)
    if (item.amount_right) parts.push(`右${item.amount_right}`)
    const detail = parts.length ? parts.join('/') : `${item.amount_total || 0}ml`
    return { type: 'pumping', title: `泵奶 · ${detail}${parts.length ? ` · 共${item.amount_total}ml` : ''}`, time: item.timestamp }
  }
  if (item.record_type === 'medicine') {
    const cat = item.category === 'medicine' ? '用药' : '补剂'
    return { type: 'medicine', title: `${cat} · ${item.name}${item.dose ? ' · ' + item.dose : ''}`, time: item.timestamp }
  }
  if (item.record_type === 'awake') {
    return { type: 'awake', title: item.remark || '醒了', time: item.timestamp }
  }
  return { type: 'feeding', title: '记录', time: item.timestamp }
}

function onEdit(item) {
  if (!editableTypes.has(item.record_type)) return
  emit('edit', item)
}

async function onDelete(item) {
  try {
    await showConfirmDialog({ title: '删除记录', message: '确定删除这条记录吗？' })
    await removeApi[item.record_type](item.id)
    showToast('已删除')
    emit('deleted')
  } catch { /* cancelled */ }
}
</script>

<template>
  <div>
    <h3 class="section-title">今日时间线</h3>
    <p class="text-[10px] font-semibold text-muted -mt-2 mb-2">点按可编辑 · 左滑删除</p>
    <div v-if="!items.length" class="card card--soft py-10 text-center text-cocoa-secondary text-sm font-medium">
      今天还没有记录
    </div>
    <template v-else>
      <div class="timeline-list">
        <van-swipe-cell v-for="item in visibleItems" :key="`${item.record_type}-${item.id}`">
          <div
            class="timeline-item timeline-item--soft"
            :class="{ 'timeline-item--clickable': editableTypes.has(item.record_type) }"
            @click="onEdit(item)"
          >
            <div class="type-dot self-stretch" :class="`type-dot--${formatItem(item).type}`" />
            <div class="flex-1 min-w-0">
              <div class="text-sm font-semibold text-cocoa truncate">{{ formatItem(item).title }}</div>
            </div>
            <div class="text-xs font-bold text-cocoa-secondary shrink-0 tabular-nums">
              {{ dayjs(formatItem(item).time).format('HH:mm') }}
              <span v-if="editableTypes.has(item.record_type)" class="text-muted font-semibold ml-0.5">›</span>
            </div>
          </div>
          <template #right>
            <van-button square type="danger" text="删除" class="!h-full !bg-status-alert !font-semibold" @click="onDelete(item)" />
          </template>
        </van-swipe-cell>
      </div>
      <button
        v-if="canToggle"
        type="button"
        class="timeline-fold-btn"
        @click="expanded = !expanded"
      >
        {{ expanded ? '收起' : `展开全部（${items.length}）` }}
      </button>
    </template>
  </div>
</template>
