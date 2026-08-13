<script setup>
import { ref, onMounted } from 'vue'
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

const form = ref({
  name: '',
  category: 'supplement',
  dose: '',
  timesText: '08:00,20:00',
  active: true,
})

const PRESETS = ['维生素D', '益生菌', '钙剂', '铁剂', '退烧药']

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
  form.value = { name: '维生素D', category: 'supplement', dose: '', timesText: '08:00,20:00', active: true }
  showForm.value = true
}

function openEdit(plan) {
  editing.value = plan
  form.value = {
    name: plan.name,
    category: plan.category,
    dose: plan.dose || '',
    timesText: (plan.times || []).join(','),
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
  saving.value = true
  try {
    const payload = {
      name: form.value.name.trim(),
      category: form.value.category,
      dose: form.value.dose || null,
      times,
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

onMounted(load)
</script>

<template>
  <div class="pb-10 bg-warm min-h-screen">
    <PageHeader title="用药计划" />
    <div class="px-4 md:px-6">
      <p class="text-xs font-medium text-muted mb-3 leading-relaxed">
        设置每日服用时刻；首页可一键打卡，过点未打卡会 Bark 提醒（若已配置）。
      </p>
      <van-button block round type="primary" class="!h-11 !font-bold mb-4" @click="openCreate">添加计划</van-button>

      <van-loading v-if="loading" class="flex justify-center py-10" />
      <div v-else-if="!plans.length" class="card card--soft py-10 text-center text-sm font-medium text-cocoa-secondary">
        还没有用药计划
      </div>
      <div v-else class="space-y-3">
        <div v-for="p in plans" :key="p.id" class="card p-4">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="text-sm font-bold text-cocoa">
                {{ p.name }}
                <span class="text-[10px] font-semibold text-muted ml-1">{{ p.category === 'medicine' ? '药品' : '补剂' }}</span>
              </div>
              <div class="text-xs font-medium text-muted mt-1">
                {{ p.dose || '未填用量' }} · {{ (p.times || []).join(' / ') || '无时刻' }}
              </div>
            </div>
            <button
              type="button"
              class="shrink-0 px-3 py-1.5 rounded-full text-xs font-bold btn-chip"
              :class="{ 'btn-chip--active': p.active }"
              @click="toggleActive(p)"
            >
              {{ p.active ? '启用' : '停用' }}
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

    <van-popup v-model:show="showForm" position="bottom" round>
      <div class="p-5 pb-8 safe-bottom bg-warm">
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
        <label class="block mb-4">
          <span class="text-xs font-bold text-muted">服用时刻（逗号分隔）</span>
          <input v-model="form.timesText" placeholder="08:00,20:00" class="mt-1 w-full py-3 px-3 rounded-xl border border-border-soft bg-surface font-semibold text-cocoa" />
        </label>
        <van-button block round type="primary" class="!h-12 !font-bold" :loading="saving" @click="save">保存</van-button>
      </div>
    </van-popup>
  </div>
</template>
