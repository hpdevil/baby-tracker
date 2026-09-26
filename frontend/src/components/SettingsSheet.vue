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
const notifyMilkPlan = ref(true)
const milkPlanNotifyAvailable = ref(false)
const feedingThresholds = ref({
  breast_milk: 3.5,
  formula: 4,
  pumped_milk: 4,
  hydrolyzed_formula: 4,
})
const simpleModeDefault = ref(false)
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
    notifyMilkPlan.value = data.notifyMilkPlan !== false
    milkPlanNotifyAvailable.value = !!data.milkPlanNotifyAvailable
    if (data.feedingThresholds) feedingThresholds.value = data.feedingThresholds
    simpleModeDefault.value = !!data.simpleModeDefault
    gender.value = data.gender === 'girl' ? 'girl' : 'boy'
    barkConfigured.value = data.barkConfigured !== false
    quickToken.value = data.quickToken || ''
    quickMemberRole.value = data.quickMemberRole || '妈妈'
    if (data.gender) auth.setGender(gender.value)
  } catch {
    notifyNewRecord.value = false
    notifyMilkPlan.value = true
    milkPlanNotifyAvailable.value = false
    simpleModeDefault.value = false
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

async function toggleMilkPlanNotify() {
  if (!milkPlanNotifyAvailable.value) {
    showFailToast('请先在转奶页启用计划')
    return
  }
  saving.value = true
  try {
    const next = !notifyMilkPlan.value
    const { data } = await settingsApi.update({ notifyMilkPlan: next })
    notifyMilkPlan.value = data.notifyMilkPlan !== false
    milkPlanNotifyAvailable.value = !!data.milkPlanNotifyAvailable
    showSuccessToast(next ? '已开启转奶提醒' : '已关闭转奶提醒')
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
                适合长辈：大字按钮、常用记录。开启后全家人打开 App 都先进简易页。
                爷爷 / 奶奶 / 外公 / 外婆即使不开启，登录后也会默认进简易页；可点「完整版」回首页。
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

        <div class="card p-4 mb-5">
          <div class="text-sm font-bold text-cocoa mb-1">Bark 通知</div>
          <p v-if="!barkConfigured" class="text-xs font-medium text-status-alert mb-3 leading-relaxed">
            推送还没接通。请让装 App、管服务器的家人检查一下通知设置。
          </p>
          <p v-else class="text-xs font-medium text-muted mb-3 leading-relaxed">
            推送到家人的 iPhone（Bark）。喂奶超时与用药提醒始终开着；下面两项可单独开关。
          </p>

          <div class="space-y-3">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="text-xs font-bold text-cocoa">喂奶超时</div>
                <p class="text-[11px] font-medium text-muted mt-0.5 leading-relaxed">
                  超过约 {{ feedingThresholds.breast_milk }} 小时（亲喂）/ {{ feedingThresholds.formula }} 小时（奶粉等）提醒；仍超时约每 4 小时再提一次。
                </p>
              </div>
              <span class="shrink-0 px-3 py-2 rounded-full text-xs font-bold btn-chip btn-chip--active opacity-70">开</span>
            </div>

            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="text-xs font-bold text-cocoa">用药计划</div>
                <p class="text-[11px] font-medium text-muted mt-0.5 leading-relaxed">
                  始终开启。计划时间过点未打卡会推送。
                </p>
              </div>
              <span class="shrink-0 px-3 py-2 rounded-full text-xs font-bold btn-chip btn-chip--active opacity-70">开</span>
            </div>

            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="text-xs font-bold text-cocoa">转奶提醒</div>
                <p class="text-[11px] font-medium text-muted mt-0.5 leading-relaxed">
                  {{ milkPlanNotifyAvailable ? '每天约 8:05：进入新阶段、该加顿、激发观察日。' : '先在转奶页启用计划后可开关。' }}
                </p>
              </div>
              <button
                type="button"
                class="shrink-0 px-3 py-2 rounded-full text-xs font-bold btn-chip"
                :class="{ 'btn-chip--active': notifyMilkPlan && milkPlanNotifyAvailable }"
                :disabled="saving || !milkPlanNotifyAvailable"
                @click="toggleMilkPlanNotify"
              >
                {{ !milkPlanNotifyAvailable ? '未启用' : notifyMilkPlan ? '已开' : '已关' }}
              </button>
            </div>

            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="text-xs font-bold text-cocoa">新记录</div>
                <p class="text-[11px] font-medium text-muted mt-0.5 leading-relaxed">
                  默认关。打开后每次记喂奶、尿布等都会推一条，容易刷屏。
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

          <van-button
            block
            round
            size="small"
            class="!h-10 !font-bold !mt-4"
            :loading="testing"
            :disabled="!barkConfigured"
            @click="sendTestNotify"
          >
            发送测试通知
          </van-button>
        </div>

        <van-button block round class="!h-12 !font-bold !text-status-alert !border-status-alert/30" @click="logout">
          退出登录
        </van-button>
      </template>
    </div>
  </van-popup>
</template>
