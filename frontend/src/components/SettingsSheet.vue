<script setup>
import { ref, watch, computed } from 'vue'
import { useRouter } from 'vue-router'
import { showConfirmDialog, showSuccessToast, showFailToast } from 'vant'
import { useAuthStore } from '../stores/auth'
import { settingsApi } from '../api'

const props = defineProps({ show: Boolean })
const emit = defineEmits(['update:show'])

const auth = useAuthStore()
const router = useRouter()
const notifyNewRecord = ref(false)
const simpleModeDefault = ref(false)
const weeklySummaryPush = ref(false)
const gender = ref('boy')
const barkConfigured = ref(true)
const quickToken = ref('')
const quickMemberRole = ref('妈妈')
const loading = ref(false)
const saving = ref(false)
const testing = ref(false)

const nfcLinks = computed(() => {
  if (!quickToken.value || typeof window === 'undefined') return []
  const base = `${window.location.origin}/q/${quickToken.value}`
  return [
    { key: 'formula', label: '奶粉', url: `${base}/formula` },
    { key: 'pumped', label: '瓶喂母乳', url: `${base}/pumped` },
    { key: 'diaper', label: '尿布', url: `${base}/diaper` },
  ]
})

watch(() => props.show, async (v) => {
  if (!v) return
  loading.value = true
  try {
    const { data } = await settingsApi.get()
    notifyNewRecord.value = !!data.notifyNewRecord
    simpleModeDefault.value = !!data.simpleModeDefault
    weeklySummaryPush.value = !!data.weeklySummaryPush
    gender.value = data.gender === 'girl' ? 'girl' : 'boy'
    barkConfigured.value = data.barkConfigured !== false
    quickToken.value = data.quickToken || ''
    quickMemberRole.value = data.quickMemberRole || '妈妈'
    if (data.gender) auth.setGender(gender.value)
  } catch {
    notifyNewRecord.value = false
    simpleModeDefault.value = false
    weeklySummaryPush.value = false
    gender.value = auth.gender
    barkConfigured.value = true
  } finally {
    loading.value = false
  }
})

async function toggleNotify() {
  saving.value = true
  try {
    const next = !notifyNewRecord.value
    const { data } = await settingsApi.update({ notifyNewRecord: next })
    notifyNewRecord.value = !!data.notifyNewRecord
    showSuccessToast(next ? '已开启新记录推送' : '已关闭新记录推送')
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function toggleSimpleModeDefault() {
  saving.value = true
  try {
    const next = !simpleModeDefault.value
    const { data } = await settingsApi.update({ simpleModeDefault: next })
    simpleModeDefault.value = !!data.simpleModeDefault
    showSuccessToast(next ? '下次打开将进入简易模式' : '已关闭默认简易模式')
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function toggleWeeklyPush() {
  saving.value = true
  try {
    const next = !weeklySummaryPush.value
    const { data } = await settingsApi.update({ weeklySummaryPush: next })
    weeklySummaryPush.value = !!data.weeklySummaryPush
    showSuccessToast(next ? '每周一 10:00 推送周报' : '已关闭周报推送')
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function setGender(next) {
  if (gender.value === next) return
  saving.value = true
  try {
    const { data } = await settingsApi.update({ gender: next })
    gender.value = data.gender === 'girl' ? 'girl' : 'boy'
    auth.setGender(gender.value)
    showSuccessToast(gender.value === 'girl' ? '已设为女孩 · 统计将用 WHO 女孩曲线' : '已设为男孩 · 统计将用 WHO 男孩曲线')
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function resetToken() {
  try {
    await showConfirmDialog({
      title: '重置 NFC 链接？',
      message: '旧标签将全部失效，需重新写入 / 绑定新链接到 NTAG。',
    })
  } catch {
    return
  }
  saving.value = true
  try {
    const { data } = await settingsApi.update({ resetQuickToken: true })
    quickToken.value = data.quickToken || ''
    showSuccessToast('已生成新链接')
  } catch (err) {
    showFailToast(err.message || '重置失败')
  } finally {
    saving.value = false
  }
}

async function copyUrl(url) {
  try {
    await navigator.clipboard.writeText(url)
    showSuccessToast('已复制')
  } catch {
    showFailToast('复制失败，请长按链接选中')
  }
}

async function sendTestNotify() {
  testing.value = true
  try {
    await settingsApi.testNotify()
    showSuccessToast('测试推送已发送，请查看手机')
  } catch (err) {
    showFailToast(err.response?.data?.error || err.message || '推送失败')
  } finally {
    testing.value = false
  }
}

function go(name) {
  emit('update:show', false)
  router.push({ name })
}

async function logout() {
  try {
    await showConfirmDialog({
      title: '退出登录',
      message: '退出后需重新输入家庭暗号。服务器上的记录不会丢失。',
    })
    auth.logout()
    emit('update:show', false)
    router.replace({ name: 'login' })
  } catch { /* cancelled */ }
}
</script>

<template>
  <van-popup :show="show" position="bottom" round :style="{ maxHeight: '85vh' }" @update:show="emit('update:show', $event)">
    <div class="p-5 pb-8 safe-bottom bg-warm overflow-y-auto" style="max-height: 80vh">
      <h2 class="text-lg font-bold text-center mb-1 text-cocoa">家庭设置</h2>
      <p class="text-center text-xs font-semibold text-muted mb-5">
        {{ auth.babyName }} · {{ auth.genderLabel }} · {{ auth.memberRole }} · 暗号已保存
      </p>

      <div v-if="loading" class="py-8 text-center text-sm text-muted">加载中…</div>
      <template v-else>
        <div class="card p-4 mb-3">
          <div class="text-sm font-bold text-cocoa mb-2">宝宝性别</div>
          <p class="text-xs font-medium text-muted mb-3 leading-relaxed">
            影响统计页身高体重的 WHO 参考曲线。已建档家庭可在此修改。
          </p>
          <div class="flex gap-2">
            <button
              type="button"
              class="flex-1 py-2.5 rounded-full text-xs font-bold btn-chip"
              :class="{ 'btn-chip--active': gender === 'boy' }"
              :disabled="saving"
              @click="setGender('boy')"
            >
              男孩
            </button>
            <button
              type="button"
              class="flex-1 py-2.5 rounded-full text-xs font-bold btn-chip"
              :class="{ 'btn-chip--active': gender === 'girl' }"
              :disabled="saving"
              @click="setGender('girl')"
            >
              女孩
            </button>
          </div>
        </div>

        <div class="card p-4 mb-3">
          <div class="text-sm font-bold text-cocoa mb-1">护理工具</div>
          <p class="text-xs font-medium text-muted mb-3 leading-relaxed">
            简易模式、用药计划、导出给医生。
          </p>
          <div class="space-y-2">
            <van-button block round size="small" class="!h-10 !font-bold" @click="go('night')">打开简易模式</van-button>
            <van-button block round size="small" class="!h-10 !font-bold" @click="go('medicine-plans')">管理用药计划</van-button>
            <van-button block round size="small" class="!h-10 !font-bold" @click="go('export')">导出给医生</van-button>
          </div>
        </div>

        <div class="card p-4 mb-3">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="text-sm font-bold text-cocoa">默认简易模式</div>
              <p class="text-xs font-medium text-muted mt-1 leading-relaxed">
                适合长辈使用：大字按钮、常用记录。开启后打开 App 先进简易页，可点「完整版」回首页。
              </p>
            </div>
            <button
              type="button"
              class="shrink-0 px-3 py-2 rounded-full text-xs font-bold btn-chip"
              :class="{ 'btn-chip--active': simpleModeDefault }"
              :disabled="saving"
              @click="toggleSimpleModeDefault"
            >
              {{ simpleModeDefault ? '已开' : '已关' }}
            </button>
          </div>
        </div>

        <div class="card p-4 mb-3">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="text-sm font-bold text-cocoa">每周小结推送</div>
              <p class="text-xs font-medium text-muted mt-1 leading-relaxed">
                每周一 10:00 通过 Bark 推送本周喂奶/尿布/睡眠等汇总。
              </p>
            </div>
            <button
              type="button"
              class="shrink-0 px-3 py-2 rounded-full text-xs font-bold btn-chip"
              :class="{ 'btn-chip--active': weeklySummaryPush }"
              :disabled="saving"
              @click="toggleWeeklyPush"
            >
              {{ weeklySummaryPush ? '已开' : '已关' }}
            </button>
          </div>
        </div>

        <div class="card p-4 mb-3">
          <div class="text-sm font-bold text-cocoa mb-1">家庭管理</div>
          <p class="text-xs font-medium text-muted mb-3 leading-relaxed">
            修改宝宝资料与暗号、管理成员、按类型清空测试数据、导出备份。
          </p>
          <van-button
            block
            round
            size="small"
            class="!h-10 !font-bold"
            @click="go('manage')"
          >
            打开家庭管理
          </van-button>
        </div>

        <div class="card p-4 mb-3">
          <div class="text-sm font-bold text-cocoa mb-2">NFC 快捷（两套 × 3 张）</div>
          <p class="text-xs font-medium text-muted mb-3 leading-relaxed">
            主卧 / 冲奶区一套，月嫂夜间区再贴一套相同标签。碰后打开大按钮页；记录记在「{{ quickMemberRole }}」名下。
            iPhone：快捷指令 → 自动化 → NFC → 打开下方对应网址。
          </p>
          <div v-for="link in nfcLinks" :key="link.key" class="mb-2 last:mb-0">
            <div class="flex items-center justify-between gap-2 mb-1">
              <span class="text-xs font-bold text-cocoa">{{ link.label }}</span>
              <button type="button" class="text-xs font-bold text-btn-milk-text shrink-0" @click="copyUrl(link.url)">复制</button>
            </div>
            <p class="text-[10px] font-medium text-muted break-all leading-relaxed bg-surface rounded-lg px-2 py-1.5 border border-border-soft">
              {{ link.url }}
            </p>
          </div>
          <van-button block round size="small" class="!h-10 !font-bold !mt-3" :disabled="saving" @click="resetToken">
            重置链接（旧标签失效）
          </van-button>
        </div>

        <div class="card p-4 mb-3">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="text-sm font-bold text-cocoa">新记录推送到手机</div>
              <p class="text-xs font-medium text-muted mt-1 leading-relaxed">
                默认关闭。喂奶超时提醒始终开启。建议新生儿期只开超时提醒，避免每条尿布都推送。
              </p>
            </div>
            <button
              type="button"
              class="shrink-0 px-3 py-2 rounded-full text-xs font-bold btn-chip"
              :class="{ 'btn-chip--active': notifyNewRecord }"
              :disabled="saving"
              @click="toggleNotify"
            >
              {{ notifyNewRecord ? '已开' : '已关' }}
            </button>
          </div>
        </div>

        <div class="card p-4 mb-3">
          <div class="text-sm font-bold text-cocoa mb-1">Bark 推送</div>
          <p v-if="!barkConfigured" class="text-xs font-medium text-status-alert mb-3 leading-relaxed">
            服务器未配置 BARK_DEVICE_KEYS。请检查 /opt/baby-tracker/.env 后重启容器。
          </p>
          <p v-else class="text-xs font-medium text-muted mb-3 leading-relaxed">
            喂奶超时始终推送；新记录需上方开关打开。可点下方按钮测一条。
          </p>
          <van-button
            block
            round
            size="small"
            class="!h-10 !font-bold"
            :loading="testing"
            :disabled="!barkConfigured"
            @click="sendTestNotify"
          >
            发送测试通知
          </van-button>
        </div>

        <div class="card p-4 mb-5">
          <div class="text-sm font-bold text-cocoa mb-1">喂奶超时提醒</div>
          <p class="text-xs font-medium text-muted leading-relaxed">始终开启（Bark），按母乳/奶粉间隔自动推送。</p>
        </div>

        <van-button block round class="!h-12 !font-bold !text-status-alert !border-status-alert/30" @click="logout">
          退出登录
        </van-button>
      </template>
    </div>
  </van-popup>
</template>
