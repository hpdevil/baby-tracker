import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

const STORAGE_KEY = 'baby_tracker_theme'

function getSystemDark() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

function applyTheme(mode, isDark) {
  const root = document.documentElement
  root.classList.toggle('dark', isDark)
  root.dataset.theme = mode
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) {
    meta.content = isDark ? '#1A1816' : '#FDFBF7'
  }
}

export const useThemeStore = defineStore('theme', () => {
  /** 'light' | 'dark' | 'auto' */
  const mode = ref('auto')

  const isDark = computed(() => {
    if (mode.value === 'dark') return true
    if (mode.value === 'light') return false
    return getSystemDark()
  })

  function sync() {
    applyTheme(mode.value, isDark.value)
  }

  function load() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved === 'light' || saved === 'dark' || saved === 'auto') {
        mode.value = saved
      }
    } catch { /* ignore */ }
    sync()

    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (mode.value === 'auto') sync()
    })
  }

  function setMode(next) {
    mode.value = next
    localStorage.setItem(STORAGE_KEY, next)
    sync()
  }

  function cycle() {
    const order = ['light', 'dark', 'auto']
    const idx = order.indexOf(mode.value)
    setMode(order[(idx + 1) % order.length])
  }

  return { mode, isDark, load, setMode, cycle, sync }
})
