<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { showConfirmDialog, showSuccessToast, showFailToast } from 'vant'
import {
  Chart as ChartJS,
  ArcElement,
  Tooltip,
  Legend,
} from 'chart.js'
import { Doughnut } from 'vue-chartjs'
import { adminApi } from '../api'

ChartJS.register(ArcElement, Tooltip, Legend)

const ADMIN_KEY = 'baby_tracker_admin_token'
const ACTION_LABEL = {
  delete_family: '删除家庭',
  export_family: '导出家庭',
  import_family: '导入家庭',
  update_family: '修改资料',
  regenerate_code: '重置暗号',
}

const CHART_COLORS = ['#C4785A', '#7A9E7E', '#6B8CAE', '#D4A574', '#9B7EBD', '#5C8A8A', '#B85C5C', '#8A8A8A']

const enabled = ref(true)
const token = ref(sessionStorage.getItem(ADMIN_KEY) || '')
const password = ref('')
const loggingIn = ref(false)
const loading = ref(false)
const families = ref([])
const overview = ref(null)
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
})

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
  detail.value = null
}

async function refreshAll() {
  if (!token.value) return
  loading.value = true
  try {
    const [famRes, ovRes, auditRes] = await Promise.all([
      adminApi.families(),
      adminApi.overview(),
      adminApi.audit(40),
    ])
    families.value = famRes.data.families || []
    overview.value = ovRes.data
    auditLogs.value = auditRes.data.logs || []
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
  }
}

function closeDetail() {
  detail.value = null
}

async function saveProfile() {
  if (!detail.value) return
  saving.value = true
  try {
    const { data } = await adminApi.updateFamily(detail.value.id, { ...editForm.value })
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
      <div v-if="overview" class="grid grid-cols-2 gap-2 mb-5">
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
          <div class="text-[10px] text-muted">{{ overview.today }}</div>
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

      <div class="flex gap-2 mb-4">
        <van-button size="small" round class="!flex-1 !h-10 !font-bold" @click="triggerImport">导入备份</van-button>
        <input ref="importInput" type="file" accept="application/json,.json" class="hidden" @change="onImportFile" />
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
                成员 {{ f.memberCount }} · 记录 {{ f.totalRecords }} · {{ f.createdAt }}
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
      <div v-else class="card divide-y divide-black/5 mb-8">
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
