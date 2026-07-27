<script setup>
import { ref, onMounted } from 'vue'
import { showConfirmDialog, showSuccessToast, showFailToast } from 'vant'
import { adminApi } from '../api'

const ADMIN_KEY = 'baby_tracker_admin_token'

const enabled = ref(true)
const token = ref(sessionStorage.getItem(ADMIN_KEY) || '')
const password = ref('')
const loggingIn = ref(false)
const loading = ref(false)
const families = ref([])

const isLoggedIn = () => !!token.value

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
    await loadFamilies()
  } catch (err) {
    showFailToast(err.message || '登录失败')
  } finally {
    loggingIn.value = false
  }
}

async function logout() {
  try {
    await adminApi.logout()
  } catch { /* ignore */ }
  token.value = ''
  sessionStorage.removeItem(ADMIN_KEY)
  families.value = []
}

async function loadFamilies() {
  if (!token.value) return
  loading.value = true
  try {
    const { data } = await adminApi.families()
    families.value = data.families || []
  } catch (err) {
    showFailToast(err.message || '加载失败')
    if (err.response?.status === 401) await logout()
  } finally {
    loading.value = false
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
  } catch (err) {
    showFailToast(err.message || '导出失败')
  }
}

async function removeFamily(f) {
  let confirm = ''
  try {
    await showConfirmDialog({
      title: `删除家庭「${f.babyName}」？`,
      message: '将永久删除该家庭全部成员与记录，不可恢复。下一步需输入暗号或昵称确认。',
    })
  } catch {
    return
  }
  confirm = window.prompt(`请输入暗号「${f.code}」或昵称「${f.babyName}」以确认删除：`) || ''
  if (!confirm.trim()) return
  try {
    await adminApi.deleteFamily(f.id, confirm.trim())
    showSuccessToast('已删除')
    await loadFamilies()
  } catch (err) {
    showFailToast(err.message || '删除失败')
  }
}

onMounted(async () => {
  await checkStatus()
  if (enabled.value && token.value) await loadFamilies()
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
        <p class="text-sm font-bold text-cocoa">家庭列表 · {{ families.length }}</p>
        <div class="flex gap-3">
          <button type="button" class="text-xs font-bold text-btn-milk-text" @click="loadFamilies">刷新</button>
          <button type="button" class="text-xs font-bold text-muted" @click="logout">退出</button>
        </div>
      </div>

      <div v-if="loading" class="py-12 text-center text-sm text-muted">加载中…</div>
      <div v-else-if="!families.length" class="card p-5 text-sm text-muted">暂无家庭数据</div>
      <div v-else class="space-y-3">
        <div v-for="f in families" :key="f.id" class="card p-4">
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
          </div>
          <div class="flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-semibold text-muted mb-3">
            <span v-for="(n, k) in f.counts" :key="k" v-show="k !== 'notification_log'">{{ k }}:{{ n }}</span>
          </div>
          <div class="flex gap-2">
            <van-button size="small" round class="!flex-1 !h-10 !font-bold" @click="exportOne(f)">导出</van-button>
            <van-button size="small" round class="!flex-1 !h-10 !font-bold !text-status-alert" @click="removeFamily(f)">
              删除家庭
            </van-button>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
