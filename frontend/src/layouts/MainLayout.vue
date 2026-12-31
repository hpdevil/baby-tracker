<script setup>
import { ref, computed, provide, onMounted } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'
import AppUpdateBanner from '../components/AppUpdateBanner.vue'
import { useAuthStore } from '../stores/auth'
import { settingsApi } from '../api'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const mainRef = ref(null)
const homeResetSignal = ref(0)

provide('homeResetSignal', homeResetSignal)
provide('appScrollEl', mainRef)

const tabPaths = computed(() => {
  const paths = ['/', '/timeline']
  if (auth.allergyBaby) paths.push('/milk-plan')
  if (auth.vaultEnabled) paths.push('/vault')
  paths.push('/stats')
  return paths
})

const activeTab = computed({
  get() {
    const paths = tabPaths.value
    if (route.path.startsWith('/timeline')) return paths.indexOf('/timeline')
    if (route.path.startsWith('/milk-plan') || route.path.startsWith('/diet')) {
      const i = paths.indexOf('/milk-plan')
      return i >= 0 ? i : 0
    }
    if (route.path.startsWith('/vault')) {
      const i = paths.indexOf('/vault')
      return i >= 0 ? i : 0
    }
    if (route.path.startsWith('/stats')) return paths.indexOf('/stats')
    return 0
  },
  set() {},
})

onMounted(async () => {
  if (!auth.isLoggedIn) return
  try {
    const { data } = await settingsApi.get()
    if (typeof data.allergyBaby === 'boolean') auth.setAllergyBaby(data.allergyBaby)
    if (typeof data.vaultEnabled === 'boolean') auth.setVaultEnabled(data.vaultEnabled)
  } catch {
    /* ignore */
  }
})

function goHome() {
  if (route.path === '/') {
    mainRef.value?.scrollTo({ top: 0, behavior: 'smooth' })
    homeResetSignal.value++
  } else {
    router.push('/')
  }
}

function onTabChange(index) {
  const paths = tabPaths.value
  if (index === 0) {
    goHome()
    return
  }
  const target = paths[index]
  if (!target) return
  if (route.path !== target) router.push(target)
  else mainRef.value?.scrollTo({ top: 0, behavior: 'smooth' })
}
</script>

<template>
  <div class="app-shell bg-warm">
    <AppUpdateBanner />
    <main ref="mainRef" class="flex-1 overflow-y-auto overflow-x-hidden app-main">
      <RouterView />
    </main>
    <van-tabbar
      class="app-tabbar"
      :model-value="activeTab"
      safe-area-inset-bottom
      @change="onTabChange"
    >
      <van-tabbar-item>首页</van-tabbar-item>
      <van-tabbar-item>时光轴</van-tabbar-item>
      <van-tabbar-item v-if="auth.allergyBaby">转奶</van-tabbar-item>
      <van-tabbar-item v-if="auth.vaultEnabled">小金库</van-tabbar-item>
      <van-tabbar-item>统计</van-tabbar-item>
    </van-tabbar>
  </div>
</template>

<style scoped>
.app-tabbar :deep(.van-tabbar-item__icon) {
  display: none !important;
}
.app-tabbar :deep(.van-tabbar-item__text) {
  font-size: 0.8125rem;
  font-weight: 600;
}
.app-tabbar :deep(.van-tabbar-item--active),
.app-tabbar :deep(.van-tabbar-item) {
  background: transparent !important;
}
</style>
