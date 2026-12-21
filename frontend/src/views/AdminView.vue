<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { showConfirmDialog, showSuccessToast, showFailToast } from 'vant'
import {
  Chart as ChartJS,
  ArcElement,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
} from 'chart.js'
import { Doughnut, Bar } from 'vue-chartjs'
import { adminApi } from '../api'

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, Tooltip, Legend)

const ADMIN_KEY = 'baby_tracker_admin_token'
const ACTION_LABEL = {
  delete_family: '删除家庭',
  export_family: '导出家庭',
  import_family: '导入家庭',
  update_family: '修改资料',
  regenerate_code: '重置暗号',
  create_invite: '创建邀请码',
  revoke_invite: '作废邀请码',
  extend_family: '续期家庭',
  toggle_stats_ai: '开关统计AI解读',
  update_stats_ai: '更新统计AI设置',
}

const TYPE_LABEL = {
  feeding: '喂奶',
  diaper: '尿布',
  sleep: '睡眠',
  temperature: '体温',
  pumping: '泵奶',
  medicine: '用药',
  growth: '成长',
  awake: '醒着',
  spit: '吐奶',
  solid: '辅食',
  diet: '饮食',
  vaccine: '疫苗',
}

const CHART_COLORS = ['#C4785A', '#7A9E7E', '#6B8CAE', '#D4A574', '#9B7EBD', '#5C8A8A', '#B85C5C', '#8A8A8A']

const enabled = ref(true)
const token = ref(sessionStorage.getItem(ADMIN_KEY) || '')
const password = ref('')
const loggingIn = ref(false)
const loading = ref(false)
const families = ref([])
const overview = ref(null)
const analytics = ref(null)
const auditLogs = ref([])
const detail = ref(null)
const detailLoading = ref(false)
const saving = ref(false)
const importInput = ref(null)

const editForm = ref({
  babyName: '',
  birthDate: '',
  gender: 'boy',
  code: '',
  plan: 'legacy',
  expiresAt: '',
})

const invites = ref([])
const inviteForm = ref({
  maxUses: '1',
  grantDays: '30',
  note: '',
  expiresAt: '',
})
const creatingInvite = ref(false)
const aiSettings = ref({
  enabled: false,
  keyConfigured: false,
  effective: false,
  model: '',
  limitTimed: 5,
  limitLegacy: 10,
  limitInternal: 0,
  dailyLimit: 5,
  cooldownSec: 45,
  maxDailyLimit: 10,
})
const aiSaving = ref(false)
const aiLimitTimedDraft = ref('5')
const aiLimitLegacyDraft = ref('10')
const aiLimitInternalDraft = ref('0')
const aiCooldownDraft = ref('45')

const isLoggedIn = () => !!token.value

const shareChart = computed(() => {
  const members = detail.value?.memberShare?.members || []
  if (!members.length) {
    return {
      labels: ['暂无记录'],
      datasets: [{ data: [1], backgroundColor: ['#E8DFD4'], borderWidth: 0 }],
    }
  }
  return {
    labels: members.map((m) => m.role),
    datasets: [
      {
        data: members.map((m) => m.recordCount || 0),
        backgroundColor: members.map((_, i) => CHART_COLORS[i % CHART_COLORS.length]),
        borderWidth: 0,
      },
    ],
  }
})

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      position: 'bottom',
      labels: { boxWidth: 10, font: { size: 11 }, color: '#6B5B4F' },
    },
    tooltip: {
      callbacks: {
        label(ctx) {
          const m = detail.value?.memberShare?.members?.[ctx.dataIndex]
          if (!m) return ctx.label
          return `${m.role}: ${m.recordCount} 条 (${m.share}%)`
        },
      },
    },
  },
}

const writesBar = computed(() => {
  const days = analytics.value?.writesByDay || []
  return {
    labels: days.map((d) => d.label),
    datasets: [
      {
        label: '写入',
        data: days.map((d) => d.count),
        backgroundColor: '#C4785A',
        borderRadius: 4,
      },
    ],
  }
})

const writesBarOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: false } },
  scales: {
    x: { ticks: { font: { size: 9 }, color: '#8A7A6A' }, grid: { display: false } },
    y: {
      beginAtZero: true,
      ticks: { font: { size: 9 }, color: '#8A7A6A', precision: 0 },
      grid: { color: 'rgba(0,0,0,0.04)' },
    },
  },
}

const typeDonut = computed(() => {
  const map = analytics.value?.recordsByType || {}
  const entries = Object.entries(map).filter(([, n]) => n > 0)
  if (!entries.length) {
    return {
      labels: ['暂无'],
      datasets: [{ data: [1], backgroundColor: ['#E8DFD4'], borderWidth: 0 }],
    }
  }
  return {
    labels: entries.map(([k]) => TYPE_LABEL[k] || k),
    datasets: [
      {
        data: entries.map(([, n]) => n),
        backgroundColor: entries.map((_, i) => CHART_COLORS[i % CHART_COLORS.length]),
        borderWidth: 0,
      },
    ],
  }
})

const typeDonutOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      position: 'bottom',
      labels: { boxWidth: 8, font: { size: 10 }, color: '#6B5B4F' },
    },
  },
}

async function checkStatus() {
  try {
    const { data } = await adminApi.status()
    enabled.value = !!data.enabled
  } catch {
    enabled.value = false
  }
}

async function login() {
  loggingIn.value = true
  try {
    const { data } = await adminApi.login(password.value)
    token.value = data.token
    sessionStorage.setItem(ADMIN_KEY, data.token)
    password.value = ''
    showSuccessToast('已登录')
    await refreshAll()
  } catch (err) {
    showFailToast(err.message || '登录失败')
  } finally {
    loggingIn.value = false
  }
}

async function logout() {
  try {
    await adminApi.logout()
  } catch {
    /* ignore */
  }
  token.value = ''
  sessionStorage.removeItem(ADMIN_KEY)
  families.value = []
  overview.value = null
  auditLogs.value = []
  invites.value = []
  analytics.value = null
  aiSettings.value = {
    enabled: false,
    keyConfigured: false,
    effective: false,
    model: '',
    limitTimed: 5,
    limitLegacy: 10,
    limitInternal: 0,
    dailyLimit: 5,
    cooldownSec: 45,
    maxDailyLimit: 10,
  }
  aiLimitTimedDraft.value = '5'
  aiLimitLegacyDraft.value = '10'
  aiLimitInternalDraft.value = '0'
  aiCooldownDraft.value = '45'
  detail.value = null
}

async function refreshAll() {
  if (!token.value) return
  loading.value = true
  try {
    const [famRes, ovRes, auditRes, invRes, anRes, aiRes] = await Promise.all([
      adminApi.families(),
      adminApi.overview(),
      adminApi.audit(40),
      adminApi.invites(),
      adminApi.analytics(),
      adminApi.aiSettings(),
    ])
    families.value = famRes.data.families || []
    overview.value = ovRes.data
    auditLogs.value = auditRes.data.logs || []
    invites.value = invRes.data.invites || []
    analytics.value = anRes.data
    aiSettings.value = aiRes.data || aiSettings.value
    syncAiDrafts(aiSettings.value)
  } catch (err) {
    showFailToast(err.message || '加载失败')
    if (err.response?.status === 401) await logout()
  } finally {
    loading.value = false
  }
}

async function openDetail(f) {
  detailLoading.value = true
  detail.value = null
  try {
    const { data } = await adminApi.familyDetail(f.id)
    detail.value = data.family
    syncEditForm(data.family)
  } catch (err) {
    showFailToast(err.message || '加载详情失败')
  } finally {
    detailLoading.value = false
  }
}

function syncEditForm(f) {
  editForm.value = {
    babyName: f.babyName || '',
    birthDate: f.birthDate || '',
    gender: f.gender === 'girl' ? 'girl' : 'boy',
    code: f.code || '',
    plan: f.plan || 'legacy',
    expiresAt: f.expiresAt || '',
  }
}

function closeDetail() {
  detail.value = null
}

async function saveProfile() {
  if (!detail.value) return
  saving.value = true
  try {
    const { data } = await adminApi.updateFamily(detail.value.id, {
      babyName: editForm.value.babyName,
      birthDate: editForm.value.birthDate,
      gender: editForm.value.gender,
      code: editForm.value.code,
      plan: editForm.value.plan,
      expiresAt: editForm.value.expiresAt || null,
    })
    detail.value = data.family
    syncEditForm(data.family)
    showSuccessToast('已保存')
    await refreshAll()
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    saving.value = false
  }
}

function syncAiDrafts(data) {
  if (!data) return
  aiLimitTimedDraft.value = String(data.limitTimed ?? data.dailyLimit ?? 5)
  aiLimitLegacyDraft.value = String(data.limitLegacy ?? 10)
  aiLimitInternalDraft.value = String(data.limitInternal ?? 0)
  aiCooldownDraft.value = String(data.cooldownSec ?? 45)
}

function clampAiLimit(raw, fallback) {
  let n = Number(raw)
  if (!Number.isFinite(n) || n < 0) n = fallback
  return Math.min(aiSettings.value.maxDailyLimit || 10, Math.floor(n))
}

async function toggleStatsAi() {
  if (!aiSettings.value.keyConfigured && !aiSettings.value.enabled) {
    showFailToast('请先在服务器 .env 配置 SILICONFLOW_API_KEY')
    return
  }
  aiSaving.value = true
  try {
    const next = !aiSettings.value.enabled
    const { data } = await adminApi.updateAiSettings({ statsAiEnabled: next })
    aiSettings.value = data
    syncAiDrafts(data)
    showSuccessToast(data.effective ? '已开启：统计页将显示 AI 解读' : next ? '已开开关，但仍缺 API Key' : '已关闭 AI 解读')
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    aiSaving.value = false
  }
}

async function saveAiQuota() {
  aiSaving.value = true
  try {
    const limitTimed = clampAiLimit(aiLimitTimedDraft.value, 5)
    const limitLegacy = clampAiLimit(aiLimitLegacyDraft.value, 10)
    const limitInternal = clampAiLimit(aiLimitInternalDraft.value, 0)
    let cooldownSec = Number(aiCooldownDraft.value)
    if (!Number.isFinite(cooldownSec) || cooldownSec < 0) cooldownSec = 45
    cooldownSec = Math.min(300, Math.floor(cooldownSec))
    const { data } = await adminApi.updateAiSettings({
      limitTimed,
      limitLegacy,
      limitInternal,
      cooldownSec,
    })
    aiSettings.value = data
    syncAiDrafts(data)
    showSuccessToast(
      `已保存：有天数 ${data.limitTimed} · 永久 ${data.limitLegacy} · 内部 ${data.limitInternal === 0 ? '不限' : data.limitInternal} · 冷却 ${data.cooldownSec}s`
    )
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    aiSaving.value = false
  }
}

async function createInvite() {
  creatingInvite.value = true
  try {
    const { data } = await adminApi.createInvite({
      maxUses: Number(inviteForm.value.maxUses) || 1,
      grantDays: Number(inviteForm.value.grantDays) || 30,
      note: inviteForm.value.note || undefined,
      expiresAt: inviteForm.value.expiresAt || undefined,
    })
    showSuccessToast(`已创建 ${data.invite.code}`)
    inviteForm.value.note = ''
    await refreshAll()
  } catch (err) {
    showFailToast(err.message || '创建失败')
  } finally {
    creatingInvite.value = false
  }
}

async function revokeInvite(row) {
  try {
    await showConfirmDialog({
      title: '作废邀请码？',
      message: row.code,
      confirmButtonText: '作废',
      confirmButtonColor: '#c45c5c',
    })
  } catch {
    return
  }
  try {
    await adminApi.revokeInvite(row.id)
    showSuccessToast('已作废')
    await refreshAll()
  } catch (err) {
    showFailToast(err.message || '操作失败')
  }
}

function planLabel(plan) {
  return (
    {
      legacy: '家用(永久)',
      internal: '内部',
      trial: '试用',
      paid: '付费',
    }[plan] || plan || '—'
  )
}

function inviteStatusLabel(s) {
  return (
    {
      active: '可用',
      exhausted: '已用完',
      expired: '已过期',
      revoked: '已作废',
    }[s] || s
  )
}

async function copyText(text, okMsg = '已复制') {
  const t = String(text || '')
  if (!t) return
  try {
    await navigator.clipboard.writeText(t)
    showSuccessToast(okMsg)
  } catch {
    showFailToast('复制失败，请手动选择')
  }
}

async function extendFamily(days = 30, plan) {
  if (!detail.value) return
  try {
    const { data } = await adminApi.extendFamily(detail.value.id, { days, plan })
    detail.value = data.family
    syncEditForm(data.family)
    showSuccessToast(`已续期 ${days} 天`)
    await refreshAll()
  } catch (err) {
    showFailToast(err.message || '续期失败')
  }
}

async function markUnlimited(plan = 'legacy') {
  if (!detail.value) return
  try {
    const { data } = await adminApi.updateFamily(detail.value.id, {
      plan,
      expiresAt: null,
    })
    detail.value = data.family
    syncEditForm(data.family)
    showSuccessToast(plan === 'internal' ? '已标为内部永久' : '已标为家用永久')
    await refreshAll()
  } catch (err) {
    showFailToast(err.message || '操作失败')
  }
}

async function regenerateCode() {
  if (!detail.value) return
  try {
    await showConfirmDialog({
      title: '重置暗号？',
      message: '将生成新的随机暗号，旧暗号立即失效。家人需用新暗号登录。',
    })
  } catch {
    return
  }
  try {
    const { data } = await adminApi.regenerateCode(detail.value.id)
    detail.value = data.family
    syncEditForm(data.family)
    showSuccessToast(`新暗号：${data.family.code}`)
    await refreshAll()
  } catch (err) {
    showFailToast(err.message || '重置失败')
  }
}

async function exportOne(f) {
  try {
    const res = await adminApi.exportFamily(f.id)
    const blob = new Blob([res.data], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${f.babyName || 'family'}-export.json`
    a.click()
    URL.revokeObjectURL(url)
    showSuccessToast('已导出')
    const { data } = await adminApi.audit(40)
    auditLogs.value = data.logs || []
  } catch (err) {
    showFailToast(err.message || '导出失败')
  }
}

async function removeFamily(f) {
  try {
    await showConfirmDialog({
      title: `删除家庭「${f.babyName}」？`,
      message: '将永久删除该家庭全部成员与记录，不可恢复。下一步需输入暗号或昵称确认。',
    })
  } catch {
    return
  }
  const confirm = window.prompt(`请输入暗号「${f.code}」或昵称「${f.babyName}」以确认删除：`) || ''
  if (!confirm.trim()) return
  try {
    await adminApi.deleteFamily(f.id, confirm.trim())
    showSuccessToast('已删除')
    if (detail.value?.id === f.id) detail.value = null
    await refreshAll()
  } catch (err) {
    showFailToast(err.message || '删除失败')
  }
}

function triggerImport() {
  importInput.value?.click()
}

async function onImportFile(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (!file) return
  try {
    const text = await file.text()
    const bundle = JSON.parse(text)
    const code = window.prompt('可选：指定新暗号（留空则尽量沿用备份暗号）') || ''
    const { data } = await adminApi.importFamily(bundle, code.trim() || undefined)
    showSuccessToast(`已导入「${data.family.babyName}」· ${data.importedRecords} 条`)
    await refreshAll()
    await openDetail(data.family)
  } catch (err) {
    showFailToast(err.message || '导入失败')
  }
}

function actionLabel(action) {
  return ACTION_LABEL[action] || action
}

watch(token, (v) => {
  if (v) refreshAll()
})

onMounted(async () => {
  await checkStatus()
  if (enabled.value && token.value) await refreshAll()
})
</script>

<template>
  <div class="min-h-dvh bg-warm px-4 py-8 safe-bottom max-w-lg mx-auto">
    <h1 class="text-2xl font-extrabold text-cocoa mb-1">服务器总控</h1>
    <p class="text-xs font-semibold text-muted mb-6">仅运维使用 · 路径 /admin · 需 ADMIN_PASSWORD</p>

    <div v-if="!enabled" class="card p-5">
      <p class="text-sm font-bold text-status-alert mb-2">总控未开启</p>
      <p class="text-xs text-muted leading-relaxed">
        在服务器 <code class="text-cocoa">.env</code> 中设置 <code class="text-cocoa">ADMIN_PASSWORD=你的强密码</code>，然后重启容器。
      </p>
    </div>

    <template v-else-if="!isLoggedIn()">
      <div class="card p-5 space-y-4">
        <van-field
          v-model="password"
          type="password"
          label="密码"
          placeholder="ADMIN_PASSWORD"
          class="!rounded-xl overflow-hidden"
        />
        <van-button type="primary" block round class="!h-12 !font-bold" :loading="loggingIn" @click="login">
          登录
        </van-button>
      </div>
    </template>

    <template v-else>
      <div class="flex items-center justify-between mb-4">
        <p class="text-sm font-bold text-cocoa">运维面板</p>
        <div class="flex gap-3">
          <button type="button" class="text-xs font-bold text-btn-milk-text" @click="refreshAll">刷新</button>
          <button type="button" class="text-xs font-bold text-muted" @click="logout">退出</button>
        </div>
      </div>

      <!-- 系统状态 -->
      <div v-if="overview" class="grid grid-cols-2 gap-2 mb-3">
        <div class="card p-3">
          <div class="text-[10px] font-semibold text-muted">家庭 / 成员</div>
          <div class="text-lg font-extrabold text-cocoa mt-0.5">
            {{ overview.familyCount }}
            <span class="text-xs font-bold text-muted">/ {{ overview.memberCount }}</span>
          </div>
        </div>
        <div class="card p-3">
          <div class="text-[10px] font-semibold text-muted">今日写入</div>
          <div class="text-lg font-extrabold text-cocoa mt-0.5">{{ overview.todayWrites }}</div>
          <div class="text-[10px] text-muted">近 7 天 {{ analytics?.weekWrites ?? '—' }}</div>
        </div>
        <div class="card p-3">
          <div class="text-[10px] font-semibold text-muted">数据库</div>
          <div class="text-base font-extrabold text-cocoa mt-0.5">{{ overview.db?.label }}</div>
        </div>
        <div class="card p-3">
          <div class="text-[10px] font-semibold text-muted">照片目录</div>
          <div class="text-base font-extrabold text-cocoa mt-0.5">{{ overview.photos?.label }}</div>
          <div v-if="overview.diskFree" class="text-[10px] text-muted mt-0.5">
            剩余 {{ overview.diskFree.label }}
          </div>
        </div>
      </div>

      <!-- AI 功能 -->
      <div class="card p-4 mb-5 space-y-3">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="text-sm font-bold text-cocoa">统计 AI 解读</p>
            <p class="text-[11px] text-muted mt-1 leading-relaxed">
              开启后，统计页顶部出现「AI 数据解读」卡片（硅基流动）。
              Key 配在服务器 <code class="text-cocoa">SILICONFLOW_API_KEY</code>。
            </p>
            <p class="text-[10px] text-muted mt-1.5">
              Key：{{ aiSettings.keyConfigured ? '已配置' : '未配置' }}
              <span v-if="aiSettings.model"> · 模型 {{ aiSettings.model }}</span>
              <span v-if="aiSettings.enabled && !aiSettings.keyConfigured" class="text-status-warn"> · 缺 Key 不会对用户显示</span>
            </p>
          </div>
          <button
            type="button"
            class="shrink-0 px-3 py-2 rounded-full text-xs font-bold btn-chip"
            :class="{ 'btn-chip--active': aiSettings.enabled }"
            :disabled="aiSaving"
            @click="toggleStatsAi"
          >
            {{ aiSettings.enabled ? '已开' : '已关' }}
          </button>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <van-field
            v-model="aiLimitTimedDraft"
            type="digit"
            label="有天数"
            :placeholder="`试用/付费，0–${aiSettings.maxDailyLimit || 10}`"
            class="!rounded-xl overflow-hidden"
          />
          <van-field
            v-model="aiLimitLegacyDraft"
            type="digit"
            label="永久"
            :placeholder="`家用永久，0–${aiSettings.maxDailyLimit || 10}`"
            class="!rounded-xl overflow-hidden"
          />
          <van-field
            v-model="aiLimitInternalDraft"
            type="digit"
            label="内部"
            placeholder="0=不限"
            class="!rounded-xl overflow-hidden"
          />
          <van-field
            v-model="aiCooldownDraft"
            type="digit"
            label="冷却秒"
            placeholder="建议 30～60"
            class="!rounded-xl overflow-hidden"
          />
        </div>
        <p class="text-[10px] text-muted leading-relaxed">
          按<strong>家庭套餐</strong>计数。默认：有天数 5、永久 10、内部不限。相同摘要命中缓存不扣次。单档上限 {{ aiSettings.maxDailyLimit || 10 }}（0=该档不限）。
        </p>
        <van-button
          size="small"
          round
          block
          class="!h-10 !font-bold"
          :loading="aiSaving"
          @click="saveAiQuota"
        >
          保存次数与冷却
        </van-button>
      </div>

      <!-- 数据分析 -->
      <div v-if="analytics" class="card p-4 mb-5 space-y-4">
        <p class="text-sm font-bold text-cocoa">数据分析</p>
        <div class="grid grid-cols-4 gap-1.5 text-center">
          <div class="rounded-lg bg-warm/80 py-2 px-1">
            <div class="text-[10px] text-muted">家用</div>
            <div class="text-sm font-extrabold text-cocoa">{{ analytics.familiesByPlan?.legacy || 0 }}</div>
          </div>
          <div class="rounded-lg bg-warm/80 py-2 px-1">
            <div class="text-[10px] text-muted">试用</div>
            <div class="text-sm font-extrabold text-cocoa">{{ analytics.familiesByPlan?.trial || 0 }}</div>
          </div>
          <div class="rounded-lg bg-warm/80 py-2 px-1">
            <div class="text-[10px] text-muted">付费</div>
            <div class="text-sm font-extrabold text-cocoa">{{ analytics.familiesByPlan?.paid || 0 }}</div>
          </div>
          <div class="rounded-lg bg-warm/80 py-2 px-1">
            <div class="text-[10px] text-muted">邀请可用</div>
            <div class="text-sm font-extrabold text-cocoa">{{ analytics.inviteStats?.active || 0 }}</div>
          </div>
        </div>
        <div>
          <p class="text-xs font-bold text-cocoa mb-1">近 14 天写入</p>
          <div class="h-36">
            <Bar :data="writesBar" :options="writesBarOptions" />
          </div>
        </div>
        <div>
          <p class="text-xs font-bold text-cocoa mb-1">
            记录类型分布
            <span class="font-semibold text-muted">· 共 {{ analytics.recordsTotal || 0 }}</span>
          </p>
          <div class="h-44">
            <Doughnut :data="typeDonut" :options="typeDonutOptions" />
          </div>
        </div>
        <div v-if="analytics.topFamilies?.length">
          <p class="text-xs font-bold text-cocoa mb-2">记录最多的家庭</p>
          <div class="space-y-1.5">
            <button
              v-for="f in analytics.topFamilies"
              :key="f.id"
              type="button"
              class="w-full flex justify-between text-xs font-semibold text-left px-2 py-1.5 rounded-lg hover:bg-warm/80"
              @click="openDetail(f)"
            >
              <span class="text-cocoa">{{ f.babyName }}</span>
              <span class="text-muted">{{ f.totalRecords }} 条 · {{ planLabel(f.plan) }}</span>
            </button>
          </div>
        </div>
        <div v-if="analytics.expiringSoon?.length || analytics.expired?.length" class="space-y-2">
          <div v-if="analytics.expiringSoon?.length">
            <p class="text-xs font-bold text-status-warn mb-1">7 天内到期</p>
            <button
              v-for="f in analytics.expiringSoon"
              :key="'soon-' + f.id"
              type="button"
              class="w-full flex justify-between text-xs font-semibold text-left px-2 py-1.5 rounded-lg hover:bg-warm/80"
              @click="openDetail(f)"
            >
              <span class="text-cocoa">{{ f.babyName }}</span>
              <span class="text-status-warn">{{ f.expiresAt }}</span>
            </button>
          </div>
          <div v-if="analytics.expired?.length">
            <p class="text-xs font-bold text-status-alert mb-1">已过期</p>
            <button
              v-for="f in analytics.expired"
              :key="'exp-' + f.id"
              type="button"
              class="w-full flex justify-between text-xs font-semibold text-left px-2 py-1.5 rounded-lg hover:bg-warm/80"
              @click="openDetail(f)"
            >
              <span class="text-cocoa">{{ f.babyName }}</span>
              <span class="text-status-alert">{{ f.expiresAt }}</span>
            </button>
          </div>
        </div>
      </div>

      <div class="flex gap-2 mb-4">
        <van-button size="small" round class="!flex-1 !h-10 !font-bold" @click="triggerImport">导入备份</van-button>
        <input ref="importInput" type="file" accept="application/json,.json" class="hidden" @change="onImportFile" />
      </div>

      <!-- 邀请码 -->
      <div class="card p-4 mb-5 space-y-3">
        <p class="text-sm font-bold text-cocoa">邀请码</p>
        <p class="text-[11px] text-muted leading-relaxed">
          新用户开通家庭时需要。你家现有数据是「家用(永久)」，不受影响。
        </p>
        <div class="grid grid-cols-2 gap-2">
          <van-field v-model="inviteForm.maxUses" type="digit" label="可用次数" class="!rounded-xl overflow-hidden" />
          <van-field v-model="inviteForm.grantDays" type="digit" label="试用天数" class="!rounded-xl overflow-hidden" />
        </div>
        <van-field v-model="inviteForm.note" label="备注" placeholder="可选" class="!rounded-xl overflow-hidden" />
        <van-field
          v-model="inviteForm.expiresAt"
          label="码过期"
          placeholder="YYYY-MM-DD 可选"
          class="!rounded-xl overflow-hidden"
        />
        <van-button
          size="small"
          round
          type="primary"
          block
          class="!h-10 !font-bold"
          :loading="creatingInvite"
          @click="createInvite"
        >
          生成邀请码
        </van-button>
        <div v-if="invites.length" class="space-y-2 pt-1">
          <div
            v-for="inv in invites"
            :key="inv.id"
            class="rounded-xl border border-[var(--app-border)] px-3 py-2"
          >
            <div class="flex items-start justify-between gap-2">
              <div>
                <div class="text-sm font-extrabold text-cocoa tracking-wide">{{ inv.code }}</div>
                <div class="text-[11px] text-muted mt-0.5">
                  {{ inviteStatusLabel(inv.status) }} · 剩 {{ inv.remaining }}/{{ inv.maxUses }} ·
                  {{ inv.grantDays }} 天
                  <span v-if="inv.note"> · {{ inv.note }}</span>
                </div>
              </div>
              <div class="flex gap-2 shrink-0">
                <button
                  type="button"
                  class="text-[11px] font-bold text-btn-milk-text"
                  @click="copyText(inv.code, '邀请码已复制')"
                >
                  复制
                </button>
                <button
                  v-if="inv.status === 'active'"
                  type="button"
                  class="text-[11px] font-bold text-status-alert"
                  @click="revokeInvite(inv)"
                >
                  作废
                </button>
              </div>
            </div>
          </div>
        </div>
        <p v-else class="text-xs text-muted">还没有邀请码</p>
      </div>

      <!-- 详情 -->
      <div v-if="detailLoading" class="card p-5 mb-4 text-sm text-muted text-center">加载详情…</div>
      <div v-else-if="detail" class="card p-4 mb-5 space-y-4">
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="text-base font-bold text-cocoa">{{ detail.babyName }}</div>
            <div class="text-xs text-muted mt-1">
              #{{ detail.id }} · 成员 {{ detail.memberCount }} · 记录 {{ detail.totalRecords }}
            </div>
          </div>
          <button type="button" class="text-xs font-bold text-muted shrink-0" @click="closeDetail">关闭</button>
        </div>

        <div>
          <p class="text-xs font-bold text-cocoa mb-2">成员操作占比</p>
          <div class="h-48 mb-2">
            <Doughnut :data="shareChart" :options="chartOptions" />
          </div>
          <div class="space-y-1">
            <div
              v-for="m in detail.memberShare?.members || []"
              :key="`${m.id}-${m.role}`"
              class="flex justify-between text-xs font-semibold text-muted"
            >
              <span>{{ m.role }}</span>
              <span>{{ m.recordCount }} 条 · {{ m.share }}%</span>
            </div>
            <p v-if="!(detail.memberShare?.total)" class="text-xs text-muted">暂无带成员归属的记录</p>
          </div>
        </div>

        <div class="space-y-1">
          <p class="text-xs font-bold text-cocoa mb-1">修改资料 / 暗号</p>
          <van-field v-model="editForm.babyName" label="昵称" class="!rounded-xl overflow-hidden" />
          <van-field v-model="editForm.birthDate" label="生日" placeholder="YYYY-MM-DD" class="!rounded-xl overflow-hidden" />
          <van-field v-model="editForm.code" label="暗号" class="!rounded-xl overflow-hidden" />
          <van-field v-model="editForm.plan" label="套餐" placeholder="legacy / trial / paid / internal" class="!rounded-xl overflow-hidden" />
          <van-field
            v-model="editForm.expiresAt"
            label="到期"
            placeholder="空=永久；YYYY-MM-DD"
            class="!rounded-xl overflow-hidden"
          />
          <p class="text-[11px] text-muted px-1">
            当前：{{ planLabel(detail.plan) }}
            <span v-if="detail.expiresAt"> · 到期 {{ detail.expiresAt }}</span>
            <span v-else> · 无到期</span>
          </p>
          <div class="flex gap-2 px-1 py-2">
            <button
              type="button"
              class="text-xs font-bold px-3 py-1.5 rounded-full"
              :class="editForm.gender === 'boy' ? 'bg-btn-milk text-btn-milk-text' : 'text-muted'"
              @click="editForm.gender = 'boy'"
            >
              男孩
            </button>
            <button
              type="button"
              class="text-xs font-bold px-3 py-1.5 rounded-full"
              :class="editForm.gender === 'girl' ? 'bg-btn-milk text-btn-milk-text' : 'text-muted'"
              @click="editForm.gender = 'girl'"
            >
              女孩
            </button>
          </div>
          <div class="flex gap-2">
            <van-button size="small" round type="primary" class="!flex-1 !h-10 !font-bold" :loading="saving" @click="saveProfile">
              保存
            </van-button>
            <van-button size="small" round class="!flex-1 !h-10 !font-bold" @click="regenerateCode">随机暗号</van-button>
          </div>
          <div class="flex flex-wrap gap-2 pt-1">
            <van-button size="mini" round class="!h-8 !font-bold" @click="copyText(detail.code, '暗号已复制')">
              复制暗号
            </van-button>
            <van-button size="mini" round class="!h-8 !font-bold" @click="extendFamily(30)">+30 天</van-button>
            <van-button size="mini" round class="!h-8 !font-bold" @click="extendFamily(90, 'paid')">+90 天(付费)</van-button>
            <van-button size="mini" round class="!h-8 !font-bold" @click="markUnlimited('legacy')">标永久</van-button>
            <van-button size="mini" round class="!h-8 !font-bold" @click="markUnlimited('internal')">标内部</van-button>
          </div>
        </div>

        <div class="flex gap-2">
          <van-button size="small" round class="!flex-1 !h-10 !font-bold" @click="exportOne(detail)">导出</van-button>
          <van-button size="small" round class="!flex-1 !h-10 !font-bold !text-status-alert" @click="removeFamily(detail)">
            删除家庭
          </van-button>
        </div>
      </div>

      <!-- 列表 -->
      <p class="text-sm font-bold text-cocoa mb-3">家庭列表 · {{ families.length }}</p>
      <div v-if="loading && !families.length" class="py-12 text-center text-sm text-muted">加载中…</div>
      <div v-else-if="!families.length" class="card p-5 text-sm text-muted mb-5">暂无家庭数据</div>
      <div v-else class="space-y-3 mb-6">
        <div
          v-for="f in families"
          :key="f.id"
          class="card p-4 cursor-pointer"
          :class="detail?.id === f.id ? 'ring-2 ring-[color:var(--color-btn-milk,#C4785A)]' : ''"
          @click="openDetail(f)"
        >
          <div class="flex items-start justify-between gap-2 mb-2">
            <div>
              <div class="text-base font-bold text-cocoa">{{ f.babyName }}</div>
              <div class="text-xs text-muted mt-1">
                暗号 {{ f.code }} · {{ f.gender === 'girl' ? '女孩' : '男孩' }} · {{ f.birthDate }}
              </div>
              <div class="text-xs text-muted mt-0.5">
                {{ planLabel(f.plan) }}
                <span v-if="f.expiresAt"> · 到期 {{ f.expiresAt }}</span>
                · 成员 {{ f.memberCount }} · 记录 {{ f.totalRecords }}
              </div>
            </div>
            <span class="text-[10px] font-bold text-btn-milk-text shrink-0">详情</span>
          </div>
          <div class="flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-semibold text-muted">
            <span v-for="(n, k) in f.counts" :key="k" v-show="k !== 'notification_log' && n">{{ k }}:{{ n }}</span>
          </div>
        </div>
      </div>

      <!-- 审计 -->
      <p class="text-sm font-bold text-cocoa mb-3">操作日志</p>
      <div v-if="!auditLogs.length" class="card p-4 text-xs text-muted">暂无管理操作记录</div>
      <div v-else class="card theme-card-list mb-8">
        <div v-for="log in auditLogs" :key="log.id" class="px-4 py-3">
          <div class="flex justify-between gap-2">
            <span class="text-xs font-bold text-cocoa">{{ actionLabel(log.action) }}</span>
            <span class="text-[10px] text-muted shrink-0">{{ log.createdAt }}</span>
          </div>
          <div class="text-[11px] text-muted mt-0.5">
            <span v-if="log.babyName">{{ log.babyName }}</span>
            <span v-if="log.familyCode"> · {{ log.familyCode }}</span>
            <span v-if="log.ip"> · {{ log.ip }}</span>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
