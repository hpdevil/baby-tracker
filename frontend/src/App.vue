<script setup>
import { onMounted } from 'vue'
import { useThemeStore } from './stores/theme'
import { setupNativeChrome } from './lib/nativeChrome'

const theme = useThemeStore()

onMounted(() => {
  theme.load()
  setupNativeChrome()
})
</script>

<template>
  <router-view />
</template>

<style>
.van-tabbar {
  background: color-mix(in srgb, var(--app-bg) 88%, transparent) !important;
  backdrop-filter: saturate(160%) blur(20px);
  -webkit-backdrop-filter: saturate(160%) blur(20px);
  border-top: 1px solid color-mix(in srgb, var(--app-border) 42%, transparent) !important;
  box-shadow: 0 -12px 28px color-mix(in srgb, var(--app-shadow) 70%, transparent);
  padding-bottom: env(safe-area-inset-bottom, 0px) !important;
}
.van-tabbar-item {
  color: var(--app-muted) !important;
}
.van-tabbar-item--active {
  color: var(--app-tab-active, var(--app-cocoa)) !important;
}
.van-tabbar-item__text {
  font-weight: 700 !important;
}
.van-button--primary {
  background: var(--app-primary) !important;
  border-color: var(--app-primary) !important;
  color: var(--app-on-primary) !important;
  font-weight: 700 !important;
}
.van-button--primary:active {
  opacity: 1 !important;
  filter: brightness(0.88);
}
/* 默认按钮：跟随主题，避免暗色下白底 + 浅色字看不清 */
.van-button--default {
  background: var(--app-surface) !important;
  border-color: var(--app-border) !important;
  color: var(--app-cocoa) !important;
  font-weight: 700 !important;
}
.van-button--default:active {
  opacity: 1 !important;
  background: color-mix(in srgb, var(--app-tea) 55%, var(--app-surface)) !important;
}
.van-button--default.van-button--disabled,
.van-button--default:disabled {
  opacity: 0.45 !important;
}
.van-popup {
  background: var(--app-bg) !important;
}
.van-field {
  background: var(--app-surface) !important;
  color: var(--app-cocoa) !important;
}
.van-field__label {
  color: var(--app-cocoa) !important;
  font-weight: 700 !important;
}
.van-field__control {
  color: var(--app-cocoa) !important;
  font-weight: 600 !important;
}
.van-cell {
  background: var(--app-surface) !important;
  color: var(--app-cocoa) !important;
}
.app-toast--fail.van-toast {
  background: var(--app-status-alert-bg) !important;
  color: var(--app-status-alert) !important;
  border: 1.5px solid color-mix(in srgb, var(--app-status-alert) 35%, transparent);
}
.app-toast--fail.van-toast .van-toast__text,
.app-toast--fail.van-toast .van-icon {
  color: var(--app-status-alert) !important;
}

.app-toast--success.van-toast {
  background: var(--app-status-safe-bg) !important;
  color: var(--app-status-safe) !important;
  border: 1.5px solid color-mix(in srgb, var(--app-status-safe) 35%, transparent);
}
.app-toast--success.van-toast .van-toast__text,
.app-toast--success.van-toast .van-icon {
  color: var(--app-status-safe) !important;
}
</style>
