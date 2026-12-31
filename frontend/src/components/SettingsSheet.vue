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
const notifyFeedingOverdue = ref(false)
const notifyMilkPlan = ref(true)
const milkPlanNotifyAvailable = ref(false)
const feedingThresholds = ref({
  breast_milk: 3.5,
  formula: 4,
  pumped_milk: 4,
  hydrolyzed_formula: 4,
})
const allergyBaby = ref(false)
const vaultEnabled = ref(false)
const simpleModeDefault = ref(false)
const gender = ref('boy')
const barkConfigured = ref(false)
const serverBarkAvailable = ref(false)
const useServerBark = ref(false)
const barkKeysMasked = ref('')
const hasOwnBarkKeys = ref(false)
const barkKeysDraft = ref('')
const quickToken = ref('')
const quickMemberRole = ref('妈妈')
const loading = ref(false)
const saving = ref(false)
const testing = ref(false)
const showNfc = ref(false)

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
  showNfc.value = false
  try {
    const { data } = await settingsApi.get()
    notifyNewRecord.value = !!data.notifyNewRecord
    notifyFeedingOverdue.value = !!data.notifyFeedingOverdue
    notifyMilkPlan.value = data.notifyMilkPlan !== false
    milkPlanNotifyAvailable.value = !!data.milkPlanNotifyAvailable
    if (data.feedingThresholds) feedingThresholds.value = data.feedingThresholds
    allergyBaby.value = !!data.allergyBaby
    auth.setAllergyBaby(allergyBaby.value)
    vaultEnabled.value = !!data.vaultEnabled
    auth.setVaultEnabled(vaultEnabled.value)
    simpleModeDefault.value = !!data.simpleModeDefault
    gender.value = data.gender === 'girl' ? 'girl' : 'boy'
    barkConfigured.value = !!data.barkConfigured
    serverBarkAvailable.value = !!data.serverBarkAvailable
    useServerBark.value = !!data.useServerBark
    barkKeysMasked.value = data.barkKeysMasked || ''
    hasOwnBarkKeys.value = !!data.hasOwnBarkKeys
    barkKeysDraft.value = ''
    quickToken.value = data.quickToken || ''
    quickMemberRole.value = data.quickMemberRole || '妈妈'
    if (data.gender) auth.setGender(gender.value)
  } catch {
    notifyNewRecord.value = false
    notifyFeedingOverdue.value = false
    notifyMilkPlan.value = true
    milkPlanNotifyAvailable.value = false
    allergyBaby.value = !!auth.allergyBaby
    vaultEnabled.value = !!auth.vaultEnabled
    simpleModeDefault.value = false
    gender.value = auth.gender
    barkConfigured.value = false
    serverBarkAvailable.value = false
    useServerBark.value = false
    barkKeysMasked.value = ''
    hasOwnBarkKeys.value = false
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

async function toggleFeedingOverdue() {
  saving.value = true
  try {
    const next = !notifyFeedingOverdue.value
    const { data } = await settingsApi.update({ notifyFeedingOverdue: next })
    notifyFeedingOverdue.value = !!data.notifyFeedingOverdue
    barkConfigured.value = !!data.barkConfigured
    showSuccessToast(next ? '已开启喂奶超时提醒' : '已关闭喂奶超时提醒')
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function toggleUseServerBark() {
  saving.value = true
  try {
    const next = !useServerBark.value
    const { data } = await settingsApi.update({ useServerBark: next })
    useServerBark.value = !!data.useServerBark
    barkConfigured.value = !!data.barkConfigured
    showSuccessToast(next ? '已使用服务器 Bark' : '已关闭服务器 Bark')
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function saveBarkKeys() {
  const raw = barkKeysDraft.value.trim()
  if (!raw) {
    showFailToast('请粘贴 Bark 设备 Key')
    return
  }
  saving.value = true
  try {
    const { data } = await settingsApi.update({ barkDeviceKeys: raw })
    barkKeysMasked.value = data.barkKeysMasked || ''
    hasOwnBarkKeys.value = !!data.hasOwnBarkKeys
    barkConfigured.value = !!data.barkConfigured
    barkKeysDraft.value = ''
    showSuccessToast('已保存本家庭 Bark Key')
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function clearBarkKeys() {
  try {
    await showConfirmDialog({
      title: '清除本家庭 Bark Key？',
      confirmButtonText: '清除',
      confirmButtonColor: '#c45c5c',
    })
  } catch {
    return
  }
  saving.value = true
  try {
    const { data } = await settingsApi.update({ clearBarkKeys: true })
    barkKeysMasked.value = ''
    hasOwnBarkKeys.value = false
    barkConfigured.value = !!data.barkConfigured
    showSuccessToast('已清除')
  } catch (err) {
    showFailToast(err.message || '清除失败')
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

async function toggleVaultEnabled() {
  saving.value = true
  try {
    const next = !vaultEnabled.value
    const { data } = await settingsApi.update({ vaultEnabled: next })
    vaultEnabled.value = !!data.vaultEnabled
    auth.setVaultEnabled(vaultEnabled.value)
    showSuccessToast(next ? '已开启：底栏出现小金库' : '已关闭小金库入口')
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    saving.value = false
  }
}

async function toggleAllergyBaby() {
  saving.value = true
  try {
    const next = !allergyBaby.value
    const { data } = await settingsApi.update({ allergyBaby: next })
    allergyBaby.value = !!data.allergyBaby
    auth.setAllergyBaby(allergyBaby.value)
    milkPlanNotifyAvailable.value = !!data.milkPlanNotifyAvailable
    notifyMilkPlan.value = data.notifyMilkPlan !== false
    showSuccessToast(
      next ? '已开启：喂奶可记深度水解，底栏出现转奶' : '已关闭过敏宝宝相关入口'
    )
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
  <van-popup :show="show" position="bottom" round :style="{ maxHeight: '88vh' }" @update:show="emit('update:show', $event)">
    <div class="p-5 pb-8 safe-bottom bg-warm overflow-y-auto" style="max-height: 84vh">
      <h2 class="text-lg font-bold text-center mb-1 text-cocoa">设置</h2>
      <p class="text-center text-xs font-semibold text-muted mb-5">
        {{ auth.babyName }} · {{ auth.genderLabel }} · {{ auth.memberRole }}
      </p>

      <div v-if="loading" class="py-8 text-center text-sm text-muted">加载中…</div>
      <template v-else>
        <!-- 宝宝 -->
        <section class="mb-5">
          <p class="settings-section-label">宝宝</p>
          <div class="card p-4">
            <div class="text-sm font-bold text-cocoa mb-1">性别</div>
            <p class="text-xs font-medium text-muted mb-3 leading-relaxed">
              影响统计页 WHO 身高体重曲线。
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
        </section>

        <!-- 功能 -->
        <section class="mb-5">
          <p class="settings-section-label">功能</p>
          <div class="card theme-card-list">
            <div class="p-4 flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="text-sm font-bold text-cocoa">过敏宝宝</div>
                <p class="text-xs font-medium text-muted mt-1 leading-relaxed">
                  开启后：喂奶可记深度水解，底栏与首页出现转奶排期。
                </p>
              </div>
              <button
                type="button"
                class="shrink-0 px-3 py-2 rounded-full text-xs font-bold btn-chip"
                :class="{ 'btn-chip--active': allergyBaby }"
                :disabled="saving"
                @click="toggleAllergyBaby"
              >
                {{ allergyBaby ? '已开' : '已关' }}
              </button>
            </div>

            <div class="p-4 flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="text-sm font-bold text-cocoa">小金库</div>
                <p class="text-xs font-medium text-muted mt-1 leading-relaxed">
                  开启后底栏出现小金库，可记压岁钱、红包和花销。
                </p>
              </div>
              <button
                type="button"
                class="shrink-0 px-3 py-2 rounded-full text-xs font-bold btn-chip"
                :class="{ 'btn-chip--active': vaultEnabled }"
                :disabled="saving"
                @click="toggleVaultEnabled"
              >
                {{ vaultEnabled ? '已开' : '已关' }}
              </button>
            </div>

            <div class="p-4 flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="text-sm font-bold text-cocoa">默认简易模式</div>
                <p class="text-xs font-medium text-muted mt-1 leading-relaxed">
                  全家人打开先进简易页。爷爷 / 奶奶 / 外公 / 外婆即使关闭也会默认进简易页。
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

            <div class="p-4 space-y-2">
              <div class="text-sm font-bold text-cocoa mb-1">快捷入口</div>
              <van-button block round size="small" class="!h-10 !font-bold" @click="go('night')">
                打开简易模式
              </van-button>
              <van-button block round size="small" class="!h-10 !font-bold" @click="go('medicine-plans')">
                管理用药计划
              </van-button>
              <van-button block round size="small" class="!h-10 !font-bold" @click="go('export')">
                导出给医生
              </van-button>
            </div>
          </div>
        </section>

        <!-- 通知 -->
        <section class="mb-5">
          <p class="settings-section-label">通知</p>
          <div class="card p-4">
            <p class="text-xs font-medium text-muted mb-3 leading-relaxed">
              每个家庭用自己的 Bark Key，互不串台。也可让机主家庭使用服务器上配置的 Key。
            </p>

            <div class="mb-4 space-y-2">
              <label class="text-xs font-bold text-cocoa block">本家庭 Bark 设备 Key</label>
              <p v-if="hasOwnBarkKeys" class="text-[11px] font-medium text-muted">
                已保存：{{ barkKeysMasked }}
                <button type="button" class="ml-2 underline text-status-warn" :disabled="saving" @click="clearBarkKeys">
                  清除
                </button>
              </p>
              <van-field
                v-model="barkKeysDraft"
                rows="2"
                autosize
                type="textarea"
                placeholder="从 Bark App 首页复制设备 Key，多个用逗号分隔"
                class="!rounded-xl !bg-surface !border !border-border-soft"
              />
              <van-button
                block
                round
                size="small"
                class="!h-9 !font-bold"
                :loading="saving"
                @click="saveBarkKeys"
              >
                保存 Key
              </van-button>
              <div v-if="serverBarkAvailable" class="flex items-start justify-between gap-3 pt-1">
                <div class="min-w-0">
                  <div class="text-xs font-bold text-cocoa">使用服务器 Bark</div>
                  <p class="text-[11px] font-medium text-muted mt-0.5 leading-relaxed">
                    仅机主自己的家庭建议开启；新家庭请填自己的 Key。
                  </p>
                </div>
                <button
                  type="button"
                  class="shrink-0 px-3 py-2 rounded-full text-xs font-bold btn-chip"
                  :class="{ 'btn-chip--active': useServerBark }"
                  :disabled="saving"
                  @click="toggleUseServerBark"
                >
                  {{ useServerBark ? '已开' : '已关' }}
                </button>
              </div>
            </div>

            <div class="space-y-3">
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="text-xs font-bold text-cocoa">喂奶超时</div>
                  <p class="text-[11px] font-medium text-muted mt-0.5 leading-relaxed">
                    约 {{ feedingThresholds.breast_milk }}h（亲喂）/ {{ feedingThresholds.formula }}h（奶粉等）；仍超时约每 4h 再提一次。需已配置 Bark。
                  </p>
                </div>
                <button
                  type="button"
                  class="shrink-0 px-3 py-2 rounded-full text-xs font-bold btn-chip"
                  :class="{ 'btn-chip--active': notifyFeedingOverdue }"
                  :disabled="saving"
                  @click="toggleFeedingOverdue"
                >
                  {{ notifyFeedingOverdue ? '已开' : '已关' }}
                </button>
              </div>

              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="text-xs font-bold text-cocoa">用药计划</div>
                  <p class="text-[11px] font-medium text-muted mt-0.5 leading-relaxed">
                    计划时间过点未打卡会推送（仅推到本家庭 Bark）。
                  </p>
                </div>
                <span class="shrink-0 px-3 py-2 rounded-full text-xs font-bold btn-chip btn-chip--active opacity-70">开</span>
              </div>

              <div v-if="allergyBaby" class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="text-xs font-bold text-cocoa">转奶提醒</div>
                  <p class="text-[11px] font-medium text-muted mt-0.5 leading-relaxed">
                    {{ milkPlanNotifyAvailable ? '每天约 8:05：新阶段、加顿、激发观察日。' : '先在转奶页启用计划后可开关。' }}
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
                    默认关。每次记喂奶、尿布等都会推一条，容易刷屏。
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
        </section>

        <!-- 家庭与设备 -->
        <section class="mb-5">
          <p class="settings-section-label">家庭与设备</p>
          <div class="card theme-card-list">
            <div class="p-4">
              <div class="text-sm font-bold text-cocoa mb-1">家庭管理</div>
              <p class="text-xs font-medium text-muted mb-3 leading-relaxed">
                宝宝资料与暗号、成员、清空测试数据、导出备份。
              </p>
              <van-button block round size="small" class="!h-10 !font-bold" @click="go('manage')">
                打开家庭管理
              </van-button>
            </div>

            <div class="p-4">
              <button
                type="button"
                class="w-full flex items-center justify-between text-left"
                @click="showNfc = !showNfc"
              >
                <div>
                  <div class="text-sm font-bold text-cocoa">NFC 快捷标签</div>
                  <p class="text-xs font-medium text-muted mt-0.5">主卧 / 冲奶区 · 记录在「{{ quickMemberRole }}」名下</p>
                </div>
                <span class="text-xs font-bold text-btn-milk-text shrink-0 ml-2">{{ showNfc ? '收起' : '展开' }}</span>
              </button>
              <div v-if="showNfc" class="mt-3">
                <p class="text-xs font-medium text-muted mb-3 leading-relaxed">
                  iPhone：快捷指令 → 自动化 → NFC → 打开下方网址。可贴两套相同标签。
                </p>
                <div v-for="link in nfcLinks" :key="link.key" class="mb-2 last:mb-0">
                  <div class="flex items-center justify-between gap-2 mb-1">
                    <span class="text-xs font-bold text-cocoa">{{ link.label }}</span>
                    <button type="button" class="text-xs font-bold text-btn-milk-text shrink-0" @click="copyUrl(link.url)">
                      复制
                    </button>
                  </div>
                  <p class="text-[10px] font-medium text-muted break-all leading-relaxed bg-surface rounded-lg px-2 py-1.5 border border-border-soft">
                    {{ link.url }}
                  </p>
                </div>
                <van-button block round size="small" class="!h-10 !font-bold !mt-3" :disabled="saving" @click="resetToken">
                  重置链接（旧标签失效）
                </van-button>
              </div>
            </div>
          </div>
        </section>

        <van-button block round class="!h-12 !font-bold !text-status-alert !border-status-alert/30" @click="logout">
          退出登录
        </van-button>
      </template>
    </div>
  </van-popup>
</template>

<style scoped>
.settings-section-label {
  font-size: 0.6875rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--color-muted, #8a7b6f);
  margin: 0 0 0.5rem 0.25rem;
}
</style>
