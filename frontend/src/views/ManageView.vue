<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { showConfirmDialog, showSuccessToast, showFailToast } from 'vant'
import { familyApi, settingsApi } from '../api'
import { useAuthStore } from '../stores/auth'

const router = useRouter()
const auth = useAuthStore()

const TYPE_OPTIONS = [
  { key: 'feeding', label: '喂奶' },
  { key: 'diaper', label: '尿布' },
  { key: 'sleep', label: '睡眠' },
  { key: 'awake', label: '清醒' },
  { key: 'temperature', label: '体温' },
  { key: 'pumping', label: '泵奶' },
  { key: 'medicine', label: '用药' },
  { key: 'spit', label: '吐奶' },
  { key: 'solid', label: '辅食' },
  { key: 'diet', label: '饮食' },
  { key: 'growth', label: '成长' },
  { key: 'vaccine', label: '疫苗标记' },
  { key: 'vault', label: '小金库' },
]

const loading = ref(true)
const saving = ref(false)
const form = ref({ babyName: '', birthDate: '', gender: 'boy', code: '' })
const members = ref([])
const counts = ref({})
const currentMemberId = ref(0)
const purgeSelected = ref([])
const vaultEnabled = ref(false)
const togglingVault = ref(false)

async function load() {
  loading.value = true
  try {
    const { data } = await familyApi.get()
    form.value = {
      babyName: data.family.babyName || '',
      birthDate: data.family.birthDate || '',
      gender: data.family.gender === 'girl' ? 'girl' : 'boy',
      code: data.family.code || '',
    }
    members.value = data.members || []
    counts.value = data.counts || {}
    currentMemberId.value = data.currentMemberId
    vaultEnabled.value = !!data.family.vaultEnabled
    auth.setVaultEnabled(vaultEnabled.value)
  } catch (err) {
    showFailToast(err.message || '加载失败')
  } finally {
    loading.value = false
  }
}

async function toggleVault() {
  togglingVault.value = true
  try {
    const next = !vaultEnabled.value
    const { data } = await settingsApi.update({ vaultEnabled: next })
    vaultEnabled.value = !!data.vaultEnabled
    auth.setVaultEnabled(vaultEnabled.value)
    showSuccessToast(next ? '已开启：底栏出现小金库' : '已关闭小金库入口')
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    togglingVault.value = false
  }
}

async function saveProfile() {
  if (!form.value.babyName.trim() || !form.value.birthDate || !form.value.code.trim()) {
    showFailToast('请填写昵称、生日和暗号')
    return
  }
  if (form.value.code.trim() !== auth.familyCode) {
    try {
      await showConfirmDialog({
        title: '修改家庭暗号？',
        message: '其他家人需用新暗号重新进入。确认修改？',
      })
    } catch {
      return
    }
  }
  saving.value = true
  try {
    const { data } = await familyApi.update({
      babyName: form.value.babyName.trim(),
      birthDate: form.value.birthDate,
      gender: form.value.gender,
      code: form.value.code.trim(),
    })
    auth.applyFamilyProfile(data.family)
    showSuccessToast('已保存')
    await load()
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function removeMember(m) {
  if (m.id === currentMemberId.value) {
    showFailToast('不能删除当前登录角色')
    return
  }
  try {
    await showConfirmDialog({
      title: `删除角色「${m.role}」？`,
      message: '历史记录会保留，仅去掉该角色。',
    })
  } catch {
    return
  }
  try {
    await familyApi.removeMember(m.id)
    showSuccessToast('已删除')
    await load()
  } catch (err) {
    showFailToast(err.message || '删除失败')
  }
}

function togglePurge(key) {
  const i = purgeSelected.value.indexOf(key)
  if (i >= 0) purgeSelected.value.splice(i, 1)
  else purgeSelected.value.push(key)
}

async function purge() {
  if (!purgeSelected.value.length) {
    showFailToast('请先勾选要清空的类型')
    return
  }
  const labels = TYPE_OPTIONS.filter((t) => purgeSelected.value.includes(t.key))
    .map((t) => t.label)
    .join('、')
  try {
    await showConfirmDialog({
      title: '确认清空数据？',
      message: `将永久删除：${labels}。建议先导出备份。`,
    })
  } catch {
    return
  }
  try {
    const { data } = await familyApi.purge(purgeSelected.value)
    counts.value = data.counts || counts.value
    purgeSelected.value = []
    showSuccessToast('已清空')
  } catch (err) {
    showFailToast(err.message || '清空失败')
  }
}

async function exportJson() {
  try {
    const res = await familyApi.export()
    const blob = new Blob([res.data], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${form.value.babyName || 'family'}-export.json`
    a.click()
    URL.revokeObjectURL(url)
    showSuccessToast('已开始下载')
  } catch (err) {
    showFailToast(err.message || '导出失败')
  }
}

onMounted(load)
</script>

<template>
  <div class="pb-8">
    <div class="flex items-center gap-2 px-4 md:px-6 pt-5 pb-2">
      <button type="button" class="text-sm font-bold text-btn-milk-text" @click="router.back()">返回</button>
      <h2 class="text-xl font-bold text-cocoa flex-1 text-center pr-8">家庭管理</h2>
    </div>

    <div v-if="loading" class="py-16 text-center text-muted text-sm">加载中…</div>

    <div v-else class="px-4 md:px-6 space-y-4">
      <section class="card p-4">
        <h3 class="text-sm font-bold text-cocoa mb-3">宝宝资料</h3>
        <div class="space-y-3">
          <van-field v-model="form.babyName" label="昵称" class="!rounded-xl overflow-hidden" />
          <van-field v-model="form.birthDate" label="生日" type="date" class="!rounded-xl overflow-hidden" />
          <van-field v-model="form.code" label="暗号" class="!rounded-xl overflow-hidden" />
          <div class="flex gap-2">
            <button
              type="button"
              class="flex-1 py-3 rounded-xl text-sm font-bold btn-chip min-h-12"
              :class="{ 'btn-chip--active': form.gender === 'boy' }"
              @click="form.gender = 'boy'"
            >
              男孩
            </button>
            <button
              type="button"
              class="flex-1 py-3 rounded-xl text-sm font-bold btn-chip min-h-12"
              :class="{ 'btn-chip--active': form.gender === 'girl' }"
              @click="form.gender = 'girl'"
            >
              女孩
            </button>
          </div>
          <van-button type="primary" block round class="!h-12 !font-bold" :loading="saving" @click="saveProfile">
            保存资料
          </van-button>
        </div>
      </section>

      <section class="card p-4 flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h3 class="text-sm font-bold text-cocoa">小金库</h3>
          <p class="text-xs text-muted mt-1 leading-relaxed">
            开启后底栏出现小金库，可记压岁钱和花销。
          </p>
        </div>
        <button
          type="button"
          class="shrink-0 px-3 py-2 rounded-full text-xs font-bold btn-chip"
          :class="{ 'btn-chip--active': vaultEnabled }"
          :disabled="togglingVault"
          @click="toggleVault"
        >
          {{ vaultEnabled ? '已开' : '已关' }}
        </button>
      </section>

      <section class="card p-4">
        <h3 class="text-sm font-bold text-cocoa mb-1">成员</h3>
        <p class="text-xs text-muted mb-3">删除角色不会删除历史记录</p>
        <div v-for="m in members" :key="m.id" class="flex items-center justify-between gap-3 py-3 border-b border-border-soft last:border-0">
          <div>
            <div class="text-sm font-bold text-cocoa">
              {{ m.role }}
              <span v-if="m.id === currentMemberId" class="text-xs font-semibold text-btn-milk-text">（当前）</span>
            </div>
            <div class="text-xs text-muted mt-0.5">记录 {{ m.recordCount }} 条 · {{ m.created_at }}</div>
          </div>
          <button
            type="button"
            class="text-xs font-bold text-status-alert shrink-0 disabled:opacity-40"
            :disabled="m.id === currentMemberId"
            @click="removeMember(m)"
          >
            删除
          </button>
        </div>
      </section>

      <section class="card p-4">
        <div class="flex items-center justify-between mb-3">
          <h3 class="text-sm font-bold text-cocoa">数据</h3>
          <button type="button" class="text-xs font-bold text-btn-milk-text" @click="exportJson">导出 JSON</button>
        </div>
        <div class="space-y-2 mb-4">
          <button
            v-for="t in TYPE_OPTIONS"
            :key="t.key"
            type="button"
            class="w-full flex items-center justify-between py-3.5 px-3 rounded-xl btn-chip text-sm font-bold min-h-12"
            :class="{ 'btn-chip--active': purgeSelected.includes(t.key) }"
            @click="togglePurge(t.key)"
          >
            <span>{{ t.label }}</span>
            <span class="text-xs opacity-70">{{ counts[t.key] || 0 }} 条</span>
          </button>
        </div>
        <van-button block round class="!h-12 !font-bold !text-status-alert !border-status-alert/30" @click="purge">
          清空所选类型
        </van-button>
      </section>
    </div>
  </div>
</template>
