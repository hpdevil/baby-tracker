<script setup>
import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { showSuccessToast, showFailToast, showConfirmDialog } from 'vant'
import { medicineApi } from '../api'
import PageHeader from '../components/PageHeader.vue'

const router = useRouter()
const plans = ref([])
const loading = ref(true)
const showForm = ref(false)
const editing = ref(null)
const saving = ref(false)

const FREQ_OPTIONS = [
  { value: 'daily', label: '每天' },
  { value: 'every_other_day', label: '隔天' },
  { value: 'weekly', label: '每周' },
  { value: 'interval_days', label: '每隔几天' },
]

const WEEKDAY_OPTIONS = [
  { value: 1, label: '一' },
  { value: 2, label: '二' },
  { value: 3, label: '三' },
  { value: 4, label: '四' },
  { value: 5, label: '五' },
  { value: 6, label: '六' },
  { value: 7, label: '日' },
]

const form = ref(emptyForm())

const PRESETS = ['维生素D', '益生菌', '钙剂', '铁剂', '退烧药']

function emptyForm() {
  return {
    name: '',
    category: 'supplement',
    dose: '',
    notes: '',
    timesText: '08:00,20:00',
    frequency: 'daily',
    weekdays: [1, 2, 3, 4, 5, 6, 7],
    interval: 3,
    startDate: new Date().toISOString().slice(0, 10),
    active: true,
  }
}

function freqLabel(plan) {
  const f = plan.frequency || 'daily'
  if (f === 'daily') return '每天'
  if (f === 'every_other_day') return '隔天'
  if (f === 'weekly') {
    const days = (plan.frequencyParams?.weekdays || [])
      .map((d) => WEEKDAY_OPTIONS.find((w) => w.value === d)?.label || d)
      .join('')
    return days ? `每周${days}` : '每周'
  }
  if (f === 'interval_days') return `每${plan.frequencyParams?.interval || 2}天`
  return '每天'
}

async function load() {
  loading.value = true
  try {
    const { data } = await medicineApi.plans()
    plans.value = data.plans || []
  } catch (err) {
    showFailToast(err.message || '加载失败')
  } finally {
    loading.value = false
  }
}

function openCreate() {
  editing.value = null
  form.value = { ...emptyForm(), name: '维生素D' }
  showForm.value = true
}

function openEdit(plan) {
  editing.value = plan
  const params = plan.frequencyParams || {}
  form.value = {
    name: plan.name,
    category: plan.category,
    dose: plan.dose || '',
    notes: plan.notes || '',
    timesText: (plan.times || []).join(','),
    frequency: plan.frequency || 'daily',
    weekdays: params.weekdays?.length ? [...params.weekdays] : [1, 2, 3, 4, 5, 6, 7],
    interval: params.interval || 3,
    startDate: params.startDate || new Date().toISOString().slice(0, 10),
    active: !!plan.active,
  }
  showForm.value = true
}

function parseTimes(text) {
  return String(text || '')
    .split(/[,，\s]+/)
    .map((t) => t.trim())
    .filter((t) => /^\d{1,2}:\d{2}$/.test(t))
}

function toggleWeekday(d) {
  const set = new Set(form.value.weekdays)
  if (set.has(d)) set.delete(d)
  else set.add(d)
  form.value.weekdays = [...set].sort((a, b) => a - b)
}

function buildFrequencyParams() {
  const f = form.value.frequency
  if (f === 'every_other_day') {
    return { startDate: form.value.startDate }
  }
  if (f === 'weekly') {
    return { weekdays: form.value.weekdays }
  }
  if (f === 'interval_days') {
    return {
      interval: Math.max(2, Number(form.value.interval) || 2),
      startDate: form.value.startDate,
    }
  }
  return {}
}

async function save() {
  const times = parseTimes(form.value.timesText)
  if (!form.value.name.trim()) {
    showFailToast('请填写名称')
    return
  }
  if (!times.length) {
    showFailToast('时间格式如 08:00,20:00')
    return
  }
  if (form.value.frequency === 'weekly' && !form.value.weekdays.length) {
    showFailToast('请选择至少一天')
    return
  }
  saving.value = true
  try {
    const payload = {
      name: form.value.name.trim(),
      category: form.value.category,
      dose: form.value.dose || null,
      notes: form.value.notes.trim() || null,
      times,
      frequency: form.value.frequency,
      frequencyParams: buildFrequencyParams(),
      active: form.value.active,
    }
    if (editing.value) {
      await medicineApi.updatePlan(editing.value.id, payload)
      showSuccessToast('已更新')
    } else {
      await medicineApi.createPlan(payload)
      showSuccessToast('已添加')
    }
    showForm.value = false
    await load()
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function toggleActive(plan) {
  try {
    await medicineApi.updatePlan(plan.id, { active: !plan.active })
    await load()
  } catch (err) {
    showFailToast(err.message || '更新失败')
  }
}

async function remove(plan) {
  try {
    await showConfirmDialog({ title: '删除计划', message: `确定删除「${plan.name}」？` })
    await medicineApi.removePlan(plan.id)
    showSuccessToast('已删除')
    await load()
  } catch { /* cancel */ }
}

const showStartDate = computed(() =>
  form.value.frequency === 'every_other_day' || form.value.frequency === 'interval_days'
)

onMounted(load)
</script>

<template>
  <div class="pb-10 bg-warm min-h-screen">
    <PageHeader title="用药计划" />
    <div class="px-4 md:px-6">
      <p class="text-xs font-medium text-muted mb-3 leading-relaxed">
        设置服用频率与时刻；首页「今日用药」一键打卡，临时用药请用首页快捷入口。过点未打卡会 Bark 提醒（若已配置）。
      </p>
      <van-button block round type="primary" class="!h-11 !font-bold mb-4" @click="openCreate">添加计划</van-button>

      <van-loading v-if="loading" class="flex justify-center py-10" />
      <div v-else-if="!plans.length" class="card card--soft py-10 text-center text-sm font-medium text-cocoa-secondary">
        还没有用药计划
      </div>
      <div v-else class="space-y-3">
        <div v-for="p in plans" :key="p.id" class="card p-4" :class="{ 'opacity-60': !p.active }">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="text-sm font-bold text-cocoa">
                {{ p.name }}
                <span class="text-[10px] font-semibold text-muted ml-1">{{ p.category === 'medicine' ? '药品' : '补剂' }}</span>
                <span class="text-[10px] font-semibold ml-1" :class="p.active ? 'text-btn-milk-text' : 'text-muted'">
                  {{ p.active ? '使用中' : '已停用' }}
                </span>
              </div>
              <div class="text-xs font-medium text-muted mt-1">
                {{ p.dose || '未填用量' }} · {{ freqLabel(p) }} · {{ (p.times || []).join(' / ') || '无时刻' }}
              </div>
              <div v-if="p.notes" class="text-[11px] font-medium text-cocoa-secondary mt-1.5 leading-relaxed line-clamp-2">
                {{ p.notes }}
              </div>
            </div>
            <button
              type="button"
              class="shrink-0 px-3 py-1.5 rounded-full text-xs font-bold btn-chip"
              :class="{ 'btn-chip--active': p.active }"
              @click="toggleActive(p)"
            >
              {{ p.active ? '停用' : '启用' }}
            </button>
          </div>
          <div class="flex gap-3 mt-3">
            <button type="button" class="text-xs font-bold text-btn-milk-text" @click="openEdit(p)">编辑</button>
            <button type="button" class="text-xs font-bold text-status-alert" @click="remove(p)">删除</button>
          </div>
        </div>
      </div>

      <button type="button" class="w-full py-4 mt-4 text-sm font-bold text-btn-milk-text" @click="router.back()">返回</button>
    </div>

    <van-popup v-model:show="showForm" position="bottom" round :style="{ maxHeight: '90vh' }">
      <div class="p-5 pb-8 safe-bottom bg-warm overflow-y-auto" style="max-height: 85vh">
        <h3 class="text-center font-bold text-cocoa mb-4">{{ editing ? '编辑计划' : '添加计划' }}</h3>
        <div class="flex flex-wrap gap-2 mb-3">
          <button
            v-for="name in PRESETS"
            :key="name"
            type="button"
            class="px-3 py-1.5 rounded-full text-xs font-bold btn-chip"
            :class="{ 'btn-chip--active': form.name === name }"
            @click="form.name = name"
          >
            {{ name }}
          </button>
        </div>
        <label class="block mb-3">
          <span class="text-xs font-bold text-muted">名称</span>
          <input v-model="form.name" class="mt-1 w-full py-3 px-3 rounded-xl border border-border-soft bg-surface font-semibold text-cocoa" />
        </label>
        <div class="flex gap-2 mb-3">
          <button type="button" class="flex-1 py-2.5 rounded-full text-xs font-bold btn-chip" :class="{ 'btn-chip--active': form.category === 'supplement' }" @click="form.category = 'supplement'">补剂</button>
          <button type="button" class="flex-1 py-2.5 rounded-full text-xs font-bold btn-chip" :class="{ 'btn-chip--active': form.category === 'medicine' }" @click="form.category = 'medicine'">药品</button>
        </div>
        <label class="block mb-3">
          <span class="text-xs font-bold text-muted">用量（可选）</span>
          <input v-model="form.dose" placeholder="如 1 滴 / 5ml" class="mt-1 w-full py-3 px-3 rounded-xl border border-border-soft bg-surface font-semibold text-cocoa" />
        </label>
        <label class="block mb-3">
          <span class="text-xs font-bold text-muted">药品说明</span>
          <textarea
            v-model="form.notes"
            rows="3"
            placeholder="用法、注意事项等自由备注"
            class="mt-1 w-full py-3 px-3 rounded-xl border border-border-soft bg-surface font-semibold text-cocoa text-sm leading-relaxed resize-none"
          />
        </label>

        <div class="mb-3">
          <span class="text-xs font-bold text-muted block mb-2">服用频率</span>
          <div class="grid grid-cols-2 gap-2">
            <button
              v-for="opt in FREQ_OPTIONS"
              :key="opt.value"
              type="button"
              class="py-2.5 rounded-full text-xs font-bold btn-chip"
              :class="{ 'btn-chip--active': form.frequency === opt.value }"
              @click="form.frequency = opt.value"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>

        <div v-if="form.frequency === 'weekly'" class="mb-3">
          <span class="text-xs font-bold text-muted block mb-2">星期</span>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="d in WEEKDAY_OPTIONS"
              :key="d.value"
              type="button"
              class="w-9 h-9 rounded-full text-xs font-bold btn-chip"
              :class="{ 'btn-chip--active': form.weekdays.includes(d.value) }"
              @click="toggleWeekday(d.value)"
            >
              {{ d.label }}
            </button>
          </div>
        </div>

        <label v-if="form.frequency === 'interval_days'" class="block mb-3">
          <span class="text-xs font-bold text-muted">每隔几天</span>
          <input
            v-model.number="form.interval"
            type="number"
            min="2"
            max="30"
            class="mt-1 w-full py-3 px-3 rounded-xl border border-border-soft bg-surface font-semibold text-cocoa"
          />
        </label>

        <label v-if="showStartDate" class="block mb-3">
          <span class="text-xs font-bold text-muted">起算日期</span>
          <input
            v-model="form.startDate"
            type="date"
            class="mt-1 w-full py-3 px-3 rounded-xl border border-border-soft bg-surface font-semibold text-cocoa"
          />
        </label>

        <label class="block mb-4">
          <span class="text-xs font-bold text-muted">服用时刻（逗号分隔）</span>
          <input v-model="form.timesText" placeholder="08:00,20:00" class="mt-1 w-full py-3 px-3 rounded-xl border border-border-soft bg-surface font-semibold text-cocoa" />
        </label>
        <van-button block round type="primary" class="!h-12 !font-bold" :loading="saving" @click="save">保存</van-button>
      </div>
    </van-popup>
  </div>
</template>
