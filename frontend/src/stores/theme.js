import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

const STORAGE_KEY = 'baby_tracker_theme'
/** @typedef {'light' | 'dark' | 'black' | 'auto'} ThemeMode */

function getSystemDark() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

/**
 * @param {ThemeMode} mode
 * @param {boolean} isDark
 */
function applyTheme(mode, isDark) {
  const root = document.documentElement
  const isBlack = mode === 'black'
  root.classList.toggle('dark', isDark && !isBlack)
  root.classList.toggle('theme-black', isBlack)
  root.dataset.theme = mode
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) {
    meta.content = isBlack ? '#000000' : isDark ? '#1A1816' : '#FDFBF7'
  }
}

export const useThemeStore = defineStore('theme', () => {
  /** @type {import('vue').Ref<ThemeMode>} */
  const mode = ref('auto')

  const isBlack = computed(() => mode.value === 'black')

  const isDark = computed(() => {
    if (mode.value === 'dark' || mode.value === 'black') return true
    if (mode.value === 'light') return false
    return getSystemDark()
  })

  function sync() {
    applyTheme(mode.value, isDark.value)
  }

  function load() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved === 'light' || saved === 'dark' || saved === 'black' || saved === 'auto') {
        mode.value = saved
      }
    } catch {
      /* ignore */
    }
    sync()

    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (mode.value === 'auto') sync()
    })
  }

  /** @param {ThemeMode} next */
  function setMode(next) {
    mode.value = next
    localStorage.setItem(STORAGE_KEY, next)
    sync()
  }

  function cycle() {
    const order = /** @type {ThemeMode[]} */ (['light', 'dark', 'black', 'auto'])
    const idx = order.indexOf(mode.value)
    setMode(order[(idx + 1) % order.length])
  }

  return { mode, isDark, isBlack, load, setMode, cycle, sync }
})
