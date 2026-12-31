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
.van-toast,
.app-toast.van-toast {
  width: auto !important;
  min-width: 0 !important;
  min-height: 0 !important;
  max-width: min(22rem, calc(100vw - 2rem)) !important;
  flex-direction: row !important;
  align-items: center !important;
  gap: 0.4rem;
  padding: 0.55rem 0.95rem !important;
  border-radius: 999px !important;
  background: color-mix(in srgb, var(--app-surface) 92%, transparent) !important;
  color: var(--app-cocoa) !important;
  border: 1px solid color-mix(in srgb, var(--app-border) 78%, transparent) !important;
  box-shadow: var(--app-elev, 0 10px 28px rgba(80, 65, 45, 0.08)) !important;
  backdrop-filter: saturate(160%) blur(18px);
  -webkit-backdrop-filter: saturate(160%) blur(18px);
  font-weight: 500 !important;
  pointer-events: none !important;
}
.van-toast--top {
  top: calc(var(--safe-top, 0px) + 0.85rem) !important;
}
.van-toast .van-toast__text,
.van-toast .van-icon,
.van-toast .van-loading__spinner {
  color: inherit !important;
}
.van-toast .van-toast__icon,
.van-toast .van-icon {
  font-size: 1rem !important;
  margin: 0 !important;
  width: 1rem !important;
  height: 1rem !important;
}
.van-toast .van-toast__text {
  margin: 0 !important;
  font-size: 0.8125rem !important;
  font-weight: 500 !important;
  line-height: 1.4 !important;
}
.app-toast--fail.van-toast {
  background: color-mix(in srgb, var(--app-status-alert-bg) 88%, var(--app-surface)) !important;
  color: var(--app-status-alert) !important;
  border-color: color-mix(in srgb, var(--app-status-alert) 22%, transparent) !important;
}
.app-toast--success.van-toast {
  background: color-mix(in srgb, var(--app-status-safe-bg) 82%, var(--app-surface)) !important;
  color: var(--app-status-safe) !important;
  border-color: color-mix(in srgb, var(--app-status-safe) 22%, transparent) !important;
}
.van-toast--loading {
  min-width: 5.5rem !important;
  min-height: 5.5rem !important;
  flex-direction: column !important;
  border-radius: var(--app-radius-card, 1.375rem) !important;
}
</style>
