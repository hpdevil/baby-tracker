import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

const STORAGE_KEY = 'baby_tracker_theme'
/** @typedef {'light' | 'dark' | 'black' | 'dora' | 'auto'} ThemeMode */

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
  const isDora = mode === 'dora'
  root.classList.toggle('dark', isDark && !isBlack && !isDora)
  root.classList.toggle('theme-black', isBlack)
  root.classList.toggle('theme-dora', isDora)
  root.dataset.theme = mode
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) {
    meta.content = isBlack ? '#000000' : isDora ? '#E8F6FC' : isDark ? '#111113' : '#F5F5F7'
  }
}

export const useThemeStore = defineStore('theme', () => {
  /** @type {import('vue').Ref<ThemeMode>} */
  const mode = ref('auto')

  const isBlack = computed(() => mode.value === 'black')
  const isDora = computed(() => mode.value === 'dora')

  const isDark = computed(() => {
    if (mode.value === 'dark' || mode.value === 'black') return true
    if (mode.value === 'light' || mode.value === 'dora') return false
    return getSystemDark()
  })

  function sync() {
    applyTheme(mode.value, isDark.value)
  }

  function load() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (
        saved === 'light' ||
        saved === 'dark' ||
        saved === 'black' ||
        saved === 'dora' ||
        saved === 'auto'
      ) {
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
    const order = /** @type {ThemeMode[]} */ (['light', 'dark', 'black', 'dora', 'auto'])
    const idx = order.indexOf(mode.value)
    setMode(order[(idx + 1) % order.length])
  }

  return { mode, isDark, isBlack, isDora, load, setMode, cycle, sync }
})
