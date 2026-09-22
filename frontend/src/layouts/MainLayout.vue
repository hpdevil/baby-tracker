<script setup>
import { ref, computed, provide } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'
import AppUpdateBanner from '../components/AppUpdateBanner.vue'

const route = useRoute()
const router = useRouter()
const mainRef = ref(null)
const homeResetSignal = ref(0)

provide('homeResetSignal', homeResetSignal)
provide('appScrollEl', mainRef)

const activeTab = computed({
  get() {
    if (route.path.startsWith('/timeline')) return 1
    if (route.path.startsWith('/milk-plan') || route.path.startsWith('/diet')) return 2
    if (route.path.startsWith('/stats')) return 3
    return 0
  },
  set() {},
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
  const paths = ['/', '/timeline', '/milk-plan', '/stats']
  if (index === 0) { goHome(); return }
  if (route.path !== paths[index]) router.push(paths[index])
  else mainRef.value?.scrollTo({ top: 0, behavior: 'smooth' })
}
</script>

<template>
  <div class="app-shell bg-warm">
    <AppUpdateBanner />
    <main ref="mainRef" class="flex-1 overflow-y-auto overflow-x-hidden">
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
      <van-tabbar-item>转奶</van-tabbar-item>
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
