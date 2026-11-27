<script setup>
import { ref, onMounted } from 'vue'
import WhatsNewSheet from './WhatsNewSheet.vue'

const STORAGE_KEY = 'baby_tracker_build_id'
const PENDING_KEY = 'baby_tracker_pending_whats_new'

const showBanner = ref(false)
const showNotes = ref(false)
const notesPayload = ref(null)
const remoteBuildId = ref('')
const remotePayload = ref(null)

function consumePendingNotes() {
  try {
    const raw = localStorage.getItem(PENDING_KEY)
    if (!raw) return false
    localStorage.removeItem(PENDING_KEY)
    const data = JSON.parse(raw)
    if (!Array.isArray(data?.items) || !data.items.length) return false
    notesPayload.value = data
    showNotes.value = true
    return true
  } catch {
    try {
      localStorage.removeItem(PENDING_KEY)
    } catch {
      /* ignore */
    }
    return false
  }
}

function stashPendingNotes(data) {
  const payload = {
    version: data?.version || '',
    title: data?.title || '更新说明',
    items: Array.isArray(data?.items) ? data.items : [],
  }
  if (!payload.items.length) return
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(payload))
  } catch {
    /* ignore */
  }
}

async function check() {
  try {
    if (import.meta.env.DEV) return
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) return
    const data = await res.json()
    const id = String(data?.buildId || '')
    if (!id) return
    remoteBuildId.value = id
    remotePayload.value = data

    if (consumePendingNotes()) {
      try {
        localStorage.setItem(STORAGE_KEY, id)
      } catch {
        /* ignore */
      }
      return
    }

    const prev = localStorage.getItem(STORAGE_KEY)
    if (!prev) {
      localStorage.setItem(STORAGE_KEY, id)
      return
    }
    if (prev !== id) {
      showBanner.value = true
    }
  } catch {
    /* ignore */
  }
}

function refreshNow() {
  try {
    stashPendingNotes(remotePayload.value)
    if (remoteBuildId.value) localStorage.setItem(STORAGE_KEY, remoteBuildId.value)
  } catch {
    /* ignore */
  }
  window.location.reload()
}

function dismissBanner() {
  showBanner.value = false
  try {
    if (remoteBuildId.value) localStorage.setItem(STORAGE_KEY, remoteBuildId.value)
  } catch {
    /* ignore */
  }
}

onMounted(() => {
  check()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check()
  })
})
</script>

<template>
  <div v-if="showBanner" class="app-update-banner" role="status">
    <p class="app-update-banner__text">有新版本，刷新后可用</p>
    <div class="app-update-banner__actions">
      <button type="button" class="app-update-banner__btn" @click="refreshNow">刷新</button>
      <button type="button" class="app-update-banner__link" @click="dismissBanner">稍后</button>
    </div>
  </div>

  <WhatsNewSheet v-model:show="showNotes" :payload="notesPayload" />
</template>

<style scoped>
.app-update-banner {
  position: relative;
  z-index: 60;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.65rem 1rem;
  background: color-mix(in srgb, var(--app-btn-milk) 88%, var(--app-surface));
  border-bottom: 1px solid var(--app-border);
  /* 整条在安全区下方，避免落在状态栏里点不到 */
  pointer-events: auto;
}
.app-update-banner__text {
  margin: 0;
  font-size: 0.8125rem;
  font-weight: 700;
  color: var(--app-btn-milk-text);
  line-height: 1.35;
}
.app-update-banner__actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-shrink: 0;
}
.app-update-banner__btn {
  padding: 0.35rem 0.75rem;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 800;
  color: var(--app-on-primary);
  background: var(--app-cocoa);
}
.app-update-banner__link {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--app-muted);
}
</style>
