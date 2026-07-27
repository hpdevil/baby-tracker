<script setup>
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { showConfirmDialog, showSuccessToast, showFailToast } from 'vant'
import { useAuthStore } from '../stores/auth'
import { settingsApi } from '../api'

const props = defineProps({ show: Boolean })
const emit = defineEmits(['update:show'])

const auth = useAuthStore()
const router = useRouter()
const notifyNewRecord = ref(false)
const gender = ref('boy')
const loading = ref(false)
const saving = ref(false)

watch(() => props.show, async (v) => {
  if (!v) return
  loading.value = true
  try {
    const { data } = await settingsApi.get()
    notifyNewRecord.value = !!data.notifyNewRecord
    gender.value = data.gender === 'girl' ? 'girl' : 'boy'
    if (data.gender) auth.setGender(gender.value)
  } catch {
    notifyNewRecord.value = false
    gender.value = auth.gender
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
  <van-popup :show="show" position="bottom" round :style="{ maxHeight: '70vh' }" @update:show="emit('update:show', $event)">
    <div class="p-5 pb-8 safe-bottom bg-warm">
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
