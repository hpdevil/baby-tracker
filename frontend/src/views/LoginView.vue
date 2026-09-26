<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { showToast, showSuccessToast, showFailToast } from 'vant'
import { useAuthStore } from '../stores/auth'
import { defaultHomeRouteName } from '../lib/simpleHomePrefer'

const router = useRouter()
const auth = useAuthStore()

const code = ref('')
const role = ref('妈妈')
const babyName = ref('')
const birthDate = ref('')
const gender = ref('boy')
const needSetup = ref(false)
const loading = ref(false)

const roles = ['爸爸', '妈妈', '奶奶', '爷爷', '外公', '外婆', '其他']

async function submit() {
  if (!code.value.trim() || !role.value) {
    showToast('请填写家庭暗号和角色')
    return
  }
  if (needSetup.value && (!babyName.value || !birthDate.value || !gender.value)) {
    showToast('首次使用请填写宝宝信息')
    return
  }

  loading.value = true
  try {
    await auth.login({
      code: code.value.trim(),
      role: role.value,
      babyName: babyName.value || undefined,
      birthDate: birthDate.value || undefined,
      gender: needSetup.value ? gender.value : undefined,
    })
    showSuccessToast({ message: '欢迎回来 ✓' })
    // 长辈角色先进简易页，避免先闪一下完整首页
    router.replace({ name: defaultHomeRouteName(auth.memberRole) })
  } catch (err) {
    if (err.response?.data?.needSetup) {
      needSetup.value = true
      showToast('首次使用，请填写宝宝信息')
    } else {
      showFailToast(err.message || '登录失败')
    }
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="min-h-dvh bg-warm flex flex-col items-center justify-center px-6 safe-bottom">
    <h1 class="text-2xl font-bold text-cocoa mb-1">宝宝成长记录</h1>
    <p class="text-sm font-semibold text-cocoa-secondary mb-10 text-center">家人共用暗号，永久免登录</p>

    <div class="w-full max-w-sm space-y-4">
      <van-field
        v-model="code"
        label="家庭暗号"
        placeholder="家人约定的邀请码"
        class="!rounded-xl overflow-hidden shadow-sm"
      />
      <div>
        <label class="text-sm text-muted mb-2 block px-1">您的角色</label>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="r in roles"
            :key="r"
            type="button"
            class="px-4 py-2 rounded-full text-sm font-bold btn-chip"
            :class="{ 'btn-chip--active': role === r }"
            @click="role = r"
          >
            {{ r }}
          </button>
        </div>
      </div>

      <template v-if="needSetup">
        <van-field
          v-model="babyName"
          label="宝宝昵称"
          placeholder="如：金宝"
          class="!rounded-xl overflow-hidden shadow-sm"
        />
        <div>
          <label class="text-sm text-muted mb-2 block px-1">宝宝性别</label>
          <div class="flex gap-2">
            <button
              type="button"
              class="flex-1 py-3 rounded-xl text-sm font-bold btn-chip"
              :class="{ 'btn-chip--active': gender === 'boy' }"
              @click="gender = 'boy'"
            >
              男孩
            </button>
            <button
              type="button"
              class="flex-1 py-3 rounded-xl text-sm font-bold btn-chip"
              :class="{ 'btn-chip--active': gender === 'girl' }"
              @click="gender = 'girl'"
            >
              女孩
            </button>
          </div>
          <p class="text-xs font-medium text-muted mt-2 px-1">用于身高体重 WHO 参考曲线</p>
        </div>
        <van-field
          v-model="birthDate"
          label="出生日期"
          type="date"
          class="!rounded-xl overflow-hidden shadow-sm"
        />
      </template>

      <van-button
        type="primary"
        block
        round
        size="large"
        :loading="loading"
        class="!h-14 !text-base !font-bold"
        @click="submit"
      >
        进入
      </van-button>
    </div>
  </div>
</template>
