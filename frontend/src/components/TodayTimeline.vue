<script setup>
import { ref, computed, watch } from 'vue'
import { showConfirmDialog, showToast } from 'vant'
import dayjs from 'dayjs'
import { feedingApi, diaperApi, sleepApi, temperatureApi, pumpingApi, medicineApi, awakeApi, spitApi, solidsApi } from '../api'
import { SOLID_REACTION_LABELS, SOLID_TEXTURE_LABELS } from '../lib/solids'
import { TYPE_LABELS } from '../composables/useFeedingStatus'
import { formatHydrolyzedRegionShort } from '../lib/feedingTypes'
import { SLEEP_POSITIONS } from '../data/guidance'
import { estimateBreastMl } from '../lib/breastMilkEstimate'
import { useAuthStore } from '../stores/auth'
import { recordTimestampBounds, parseLocalDateTime } from '../lib/recordTimestamp'

const props = defineProps({
  items: { type: Array, default: () => [] },
  /** YYYY-MM-DD，默认今天 */
  viewDate: { type: String, default: () => dayjs().format('YYYY-MM-DD') },
})
const emit = defineEmits(['deleted', 'edit', 'update:viewDate', 'quick'])

const auth = useAuthStore()
const PREVIEW_COUNT = 4
const expanded = ref(false)

const todayStr = computed(() => dayjs().format('YYYY-MM-DD'))
const isToday = computed(() => props.viewDate === todayStr.value)

const minViewDate = computed(() => {
  const { minDayjs } = recordTimestampBounds(auth.birthDate)
  return minDayjs.format('YYYY-MM-DD')
})
const canGoPrev = computed(() => props.viewDate > minViewDate.value)
const canGoNext = computed(() => props.viewDate < todayStr.value)

const titleLabel = computed(() => {
  if (isToday.value) return '今日时间线'
  if (props.viewDate === dayjs().subtract(1, 'day').format('YYYY-MM-DD')) return '昨天时间线'
  return `${parseLocalDateTime(props.viewDate).format('M月D日')}时间线`
})

const emptyLabel = computed(() =>
  isToday.value ? '今天还没有记录' : `${parseLocalDateTime(props.viewDate).format('M月D日')}还没有记录`
)

watch(
  () => props.items.length,
  (len) => {
    if (len <= PREVIEW_COUNT) expanded.value = false
  }
)

watch(
  () => props.viewDate,
  () => {
    expanded.value = false
  }
)

const visibleItems = computed(() => {
  const list = expanded.value || props.items.length <= PREVIEW_COUNT
    ? props.items
    : props.items.slice(0, PREVIEW_COUNT)
  return list.map((item) => ({ raw: item, view: formatItem(item) }))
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
  spit: spitApi.remove,
  solid: solidsApi.remove,
}

const editableTypes = new Set(['feeding', 'diaper', 'temperature', 'pumping', 'medicine', 'spit', 'solid', 'sleep'])

function roleBadge(role) {
  const raw = String(role || '').trim()
  if (!raw) return ''
  const map = {
    妈妈: '妈',
    爸爸: '爸',
    奶奶: '奶',
    爷爷: '爷',
    外公: '公',
    外婆: '婆',
    姥姥: '婆',
    姥爷: '公',
    月嫂: '嫂',
    保姆: '嫂',
    其他: '家',
  }
  if (map[raw]) return map[raw]
  return raw.length <= 2 ? raw : raw.slice(0, 1)
}

function shiftDay(delta) {
  const next = parseLocalDateTime(props.viewDate).add(delta, 'day').format('YYYY-MM-DD')
  if (next < minViewDate.value || next > todayStr.value) return
  emit('update:viewDate', next)
}

function goToday() {
  emit('update:viewDate', todayStr.value)
}

/** 母乳自动写入的「左侧/右侧分钟」不算用户备注 */
function displayRemark(item) {
  const raw = String(item.remark || '').trim()
  if (!raw) return ''
  if (item.record_type === 'feeding' && item.type === 'breast_milk') {
    const cleaned = raw
      .replace(/左侧\s*\d+\s*分钟/g, '')
      .replace(/右侧\s*\d+\s*分钟/g, '')
      .replace(/^[·\s]+|[·\s]+$/g, '')
      .trim()
    return cleaned
  }
  return raw
}

function formatItem(item) {
  const remark = displayRemark(item)
  if (item.record_type === 'feeding') {
    const label =
      item.type === 'hydrolyzed_formula'
        ? '深度'
        : TYPE_LABELS[item.type] || '喂奶'
    const region =
      item.type === 'hydrolyzed_formula'
        ? formatHydrolyzedRegionShort(item.formulaRegion, item.formulaMixHkPct)
        : ''
    const name = region ? `${label}·${region}` : label
    let detail
    if (item.type === 'breast_milk') {
      if (item.amount > 0) {
        const dur = item.duration ? `${item.duration}分钟` : null
        detail = [dur, `${item.amount}ml`].filter(Boolean).join(' · ')
      } else {
        const est =
          item.estimatedMl ??
          (item.duration ? estimateBreastMl(item.duration, auth.daysSinceBirth) : null)
        const dur = item.duration ? `${item.duration}分钟` : null
        if (est != null) {
          detail = [dur, `约${est}ml（估算）`].filter(Boolean).join(' · ')
        } else {
          detail = dur || '亲喂'
        }
      }
    } else {
      detail = `${item.amount || 0}ml`
    }
    return { type: 'feeding', title: `${name} · ${detail}`, remark, time: item.timestamp }
  }
  if (item.record_type === 'diaper') {
    const map = { pee: '小便', poop: '大便', both: '大小便' }
    const extra = [item.color, item.texture].filter(Boolean).join(' · ')
    return {
      type: 'diaper',
      title: `${map[item.type]}${extra ? ' · ' + extra : ''}`,
      remark,
      time: item.timestamp,
    }
  }
  if (item.record_type === 'sleep') {
    const start = parseLocalDateTime(item.start_time || item.timestamp)
    const end = item.end_time ? parseLocalDateTime(item.end_time) : null
    const pos = item.position ? ` · ${SLEEP_POSITIONS[item.position] || item.position}` : ''
    let detail = '进行中'
    if (start.isValid() && end?.isValid()) {
      const mins = Math.max(0, end.diff(start, 'minute'))
      const dur =
        mins >= 60
          ? `${Math.floor(mins / 60)}小时${mins % 60 ? `${mins % 60}分` : ''}`
          : `${mins}分钟`
      const startDay = start.format('YYYY-MM-DD')
      const endDay = end.format('YYYY-MM-DD')
      const startClock =
        startDay !== props.viewDate ? `昨${start.format('HH:mm')}` : start.format('HH:mm')
      const endClock = endDay !== startDay && endDay === props.viewDate
        ? `今${end.format('HH:mm')}`
        : end.format('HH:mm')
      detail = `${startClock}–${endClock} · ${dur}`
    } else if (start.isValid()) {
      const startDay = start.format('YYYY-MM-DD')
      const startClock =
        startDay !== props.viewDate ? `昨${start.format('HH:mm')}` : start.format('HH:mm')
      detail = `${startClock}起 · 进行中`
    } else if (item.duration) {
      detail = `${item.duration}分钟`
    }
    return { type: 'sleep', title: `睡觉 · ${detail}${pos}`, remark, time: item.timestamp }
  }
  if (item.record_type === 'temperature') {
    const method = { armpit: '腋', ear: '耳', forehead: '额' }[item.method] || ''
    const ambient =
      item.ambient != null && item.ambient !== '' ? ` · 环境${item.ambient}°` : ''
    return {
      type: 'temperature',
      title: `体温 · ${method}${item.value}°C${ambient}`,
      remark,
      time: item.timestamp,
    }
  }
  if (item.record_type === 'pumping') {
    const total = item.amount_total || 0
    const sides = []
    if (item.amount_left) sides.push(`左${item.amount_left}`)
    if (item.amount_right) sides.push(`右${item.amount_right}`)
    const sideText = sides.join('/')
    return {
      type: 'pumping',
      title: `泵 · ${total}ml`,
      remark: [sideText, remark].filter(Boolean).join(' · '),
      time: item.timestamp,
    }
  }
  if (item.record_type === 'medicine') {
    const cat = item.category === 'medicine' ? '用药' : '补剂'
    return {
      type: 'medicine',
      title: `${cat} · ${item.name}${item.dose ? ' · ' + item.dose : ''}`,
      remark,
      time: item.timestamp,
    }
  }
  if (item.record_type === 'awake') {
    return { type: 'awake', title: '醒了', remark, time: item.timestamp }
  }
  if (item.record_type === 'solid') {
    const amount =
      item.amount != null && item.amount !== '' ? `${item.amount}${item.unit || ''}` : ''
    const extra = [
      item.is_new ? '新' : null,
      SOLID_TEXTURE_LABELS[item.texture] || null,
      amount || null,
      item.reaction && item.reaction !== 'none' ? SOLID_REACTION_LABELS[item.reaction] : null,
    ]
      .filter(Boolean)
      .join(' · ')
    return {
      type: 'solid',
      title: `辅食 · ${item.food || '未填'}${extra ? ' · ' + extra : ''}`,
      remark,
      time: item.timestamp,
    }
  }
  if (item.record_type === 'spit') {
    const modes = [
      item.overflow ? '涌出' : null,
      item.projectile ? '喷射' : null,
    ].filter(Boolean)
    const flags = [
      item.nose ? '鼻出' : null,
      item.calm_after === false ? '未平静' : null,
      item.material_normal === false ? '物异常' : null,
    ].filter(Boolean)
    const extra = [...modes, ...flags].join(' · ')
    return {
      type: 'spit',
      title: `吐奶 · ${item.amount || 0}ml${extra ? ' · ' + extra : ''}`,
      remark,
      time: item.timestamp,
    }
  }
  return { type: 'feeding', title: '记录', remark, time: item.timestamp }
}

function onEdit(item) {
  if (!editableTypes.has(item.record_type)) return
  if (item.record_type === 'sleep' && !item.end_time) {
    showToast('进行中的睡眠请点「醒了」结束')
    return
  }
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
    <div class="flex items-center justify-between gap-2 mb-1">
      <h3 class="section-title !mb-0">{{ titleLabel }}</h3>
      <div class="flex items-center gap-1 shrink-0">
        <button
          type="button"
          class="timeline-nav-btn"
          :disabled="!canGoPrev"
          aria-label="前一天"
          @click="shiftDay(-1)"
        >
          ‹
        </button>
        <button
          v-if="!isToday"
          type="button"
          class="text-[10px] font-bold text-cocoa-secondary px-1.5 py-1 rounded-lg btn-chip"
          @click="goToday"
        >
          今天
        </button>
        <button
          type="button"
          class="timeline-nav-btn"
          :disabled="!canGoNext"
          aria-label="后一天"
          @click="shiftDay(1)"
        >
          ›
        </button>
      </div>
    </div>
    <p class="text-[10px] font-semibold text-muted mb-2">
      {{ isToday ? '点按可编辑 · 左滑删除 · 可补录历史' : '查看历史记录 · 点按可编辑 · 左滑删除' }}
    </p>
    <div v-if="!items.length" class="card card--soft py-8 px-4 text-center">
      <p class="text-cocoa-secondary text-sm font-medium mb-4">{{ emptyLabel }}</p>
      <div v-if="isToday" class="flex gap-2 justify-center flex-wrap">
        <button
          type="button"
          class="px-4 py-2.5 rounded-xl text-sm font-bold btn-action btn-action--milk min-h-11"
          @click="emit('quick', 'feeding')"
        >
          记喂奶
        </button>
        <button
          type="button"
          class="px-4 py-2.5 rounded-xl text-sm font-bold btn-action btn-action--diaper min-h-11"
          @click="emit('quick', 'diaper')"
        >
          换尿布
        </button>
      </div>
    </div>
    <template v-else>
      <div class="timeline-list">
        <van-swipe-cell v-for="{ raw: item, view } in visibleItems" :key="`${item.record_type}-${item.id}`">
          <div
            class="timeline-item timeline-item--soft"
            :class="{ 'timeline-item--clickable': editableTypes.has(item.record_type) }"
            @click="onEdit(item)"
          >
            <div class="type-dot self-stretch" :class="`type-dot--${view.type}`" />
            <span
              v-if="roleBadge(item.memberRole)"
              class="timeline-role-badge"
              :title="item.memberRole"
            >{{ roleBadge(item.memberRole) }}</span>
            <div class="timeline-item__main">
              <div class="timeline-item__title">{{ view.title }}</div>
              <div v-if="view.remark" class="timeline-item__remark">{{ view.remark }}</div>
            </div>
            <div class="timeline-item__time">
              {{ parseLocalDateTime(view.time).format('HH:mm') }}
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

<style scoped>
.timeline-nav-btn {
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 0.5rem;
  font-size: 1.1rem;
  font-weight: 700;
  line-height: 1;
  color: var(--app-cocoa, #5c4033);
  background: var(--app-surface, #fff);
  border: 1px solid var(--app-border-soft, #e8ddd4);
}
.timeline-nav-btn:disabled {
  opacity: 0.35;
}
.timeline-item__remark {
  margin-top: 0.1rem;
  font-size: 0.65rem;
  font-weight: 500;
  line-height: 1.3;
  color: var(--app-muted, #9a8f86);
  word-break: break-word;
}
</style>
