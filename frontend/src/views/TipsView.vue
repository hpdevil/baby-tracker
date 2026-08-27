<script setup>
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { feedingApi } from '../api'
import { useFeedingStatus } from '../composables/useFeedingStatus'
import PageHeader from '../components/PageHeader.vue'
import GuidanceHint from '../components/GuidanceHint.vue'
import {
  getFeedingGuidance,
  getSleepGuidance,
  getTempGuidance,
  getDiaperGuidance,
} from '../data/guidance'

const auth = useAuthStore()
const router = useRouter()
const { status, setLastFeeding } = useFeedingStatus()

onMounted(async () => {
  auth.refreshAgeDays()
  try {
    const { data } = await feedingApi.getLast()
    setLastFeeding(data.last)
  } catch { /* ignore */ }
})

const ageDays = computed(() => auth.daysSinceBirth)
const feedingG = computed(() => getFeedingGuidance(ageDays.value))
const sleepG = computed(() => getSleepGuidance(ageDays.value))
const tempG = computed(() => getTempGuidance())
const diaperG = computed(() => getDiaperGuidance(ageDays.value))

const vaccines = computed(() => {
  const day = ageDays.value
  const schedule = [
    { name: '卡介苗', day: 0, desc: '出生时' },
    { name: '乙肝疫苗 第1剂', day: 0, desc: '出生时' },
    { name: '乙肝疫苗 第2剂', day: 30, desc: '1月龄' },
    { name: '脊灰疫苗 第1剂', day: 60, desc: '2月龄' },
    { name: '百白破 第1剂', day: 90, desc: '3月龄' },
    { name: '百白破 第2剂', day: 120, desc: '4月龄' },
    { name: '麻疹疫苗 第1剂', day: 240, desc: '8月龄' },
  ]
  return schedule.map((v) => ({
    ...v,
    countdown: v.day - day,
    done: day > v.day + 14,
    upcoming: day <= v.day && v.day - day <= 14,
  }))
})

const alertWrap = computed(() => {
  if (status.value.level === 'red') return 'bg-status-alert-bg border-status-alert/20'
  if (status.value.level === 'yellow') return 'bg-status-warn-bg border-status-warn/20'
  return ''
})
</script>

<template>
  <div class="pb-8">
    <PageHeader title="育儿参考" />
    <div class="px-4 md:px-6 -mt-2 mb-2">
      <button type="button" class="text-sm font-bold text-btn-milk-text" @click="router.back()">← 返回</button>
    </div>

    <div class="px-4 md:px-6 space-y-4">

      <div
        v-if="status.level === 'red' || status.level === 'yellow'"
        class="card p-4 border-2 animate-pulse-gentle"
        :class="alertWrap"
      >
        <div class="text-sm font-bold mb-1" :class="status.level === 'red' ? 'text-status-alert' : 'text-status-warn'">
          喂养提示
        </div>
        <p class="text-sm font-medium leading-relaxed" :class="status.level === 'red' ? 'text-status-alert' : 'text-status-warn'">
          {{ status.message }}
        </p>
      </div>

      <div class="card p-4">
        <h3 class="section-title">喂奶参考</h3>
        <p class="text-xs font-bold text-btn-milk-text mb-2">按出生第 {{ ageDays }} 天评估</p>
        <p class="text-sm font-semibold text-cocoa mb-2">{{ feedingG.hint }}</p>
        <GuidanceHint :text="feedingG.detail" source="WHO 弹性按需 · AAP" />
        <ul class="mt-3 text-xs font-medium text-cocoa-secondary space-y-1.5">
          <li>间隔建议：{{ feedingG.interval }}</li>
          <li>每次参考：{{ feedingG.perFeed }}</li>
          <li>日总量参考：{{ feedingG.dailyMlMin }}-{{ feedingG.dailyMlMax }}ml</li>
        </ul>
      </div>

      <div class="card p-4">
        <h3 class="section-title">睡眠与安全</h3>
        <p class="text-sm font-semibold text-cocoa mb-2">{{ sleepG.hint }}</p>
        <GuidanceHint :text="sleepG.detail" source="AAP 安全睡眠指南" />
        <ul class="mt-3 text-xs font-medium text-cocoa-secondary space-y-1.5">
          <li>推荐睡姿：{{ sleepG.position }}</li>
          <li>清醒间隔：{{ sleepG.wakeWindow }}</li>
          <li>全天睡眠：{{ sleepG.totalHours }}</li>
        </ul>
      </div>

      <div class="card p-4">
        <h3 class="section-title">体温监测</h3>
        <p class="text-sm font-semibold text-cocoa mb-2">{{ tempG.hint }}</p>
        <GuidanceHint :text="tempG.detail" source="中国儿科实践" />
      </div>

      <div class="card p-4">
        <h3 class="section-title">排便参考</h3>
        <p class="text-sm font-semibold text-cocoa mb-2">{{ diaperG.hint }}</p>
        <GuidanceHint :text="diaperG.detail" source="新生儿保健" />
      </div>

      <div class="card p-4">
        <h3 class="section-title">疫苗提醒</h3>
        <div
          v-for="v in vaccines"
          :key="v.name"
          class="flex items-center justify-between py-2.5 border-b border-border-soft last:border-0"
        >
          <div>
            <div class="text-sm font-semibold text-cocoa">{{ v.name }}</div>
            <div class="text-xs font-medium text-muted">{{ v.desc }}</div>
          </div>
          <span
            class="text-xs font-bold px-2.5 py-1 rounded-full"
            :class="v.done ? 'bg-status-safe-bg text-status-safe' : v.upcoming ? 'bg-status-warn-bg text-status-warn' : 'bg-tea/40 text-muted'"
          >
            {{ v.done ? '已过' : v.countdown > 0 ? `${v.countdown} 天后` : v.countdown === 0 ? '今天' : '待接种' }}
          </span>
        </div>
      </div>

      <p class="text-[10px] font-medium text-muted text-center px-4 leading-relaxed">
        以上内容整理自 WHO、AAP 及中国新生儿保健实践，仅供家庭参考，不能替代医生诊断。
      </p>
    </div>
  </div>
</template>
