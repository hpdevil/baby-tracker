<script setup>
import { ref, onMounted } from 'vue'

const STORAGE_KEY = 'baby_tracker_build_id'
const PENDING_KEY = 'baby_tracker_pending_whats_new'

const showBanner = ref(false)
const showNotes = ref(false)
const remoteBuildId = ref('')
const remotePayload = ref(null)
const notesTitle = ref('更新说明')
const notesVersion = ref('')
const notesItems = ref([])

function applyNotesPayload(payload) {
  if (!payload || !Array.isArray(payload.items) || !payload.items.length) return false
  notesTitle.value = String(payload.title || '更新说明')
  notesVersion.value = payload.version ? String(payload.version) : ''
  notesItems.value = payload.items.map((x) => String(x)).filter(Boolean)
  return notesItems.value.length > 0
}

function openNotesFrom(payload) {
  if (!applyNotesPayload(payload)) return false
  showNotes.value = true
  return true
}

function consumePendingNotes() {
  try {
    const raw = localStorage.getItem(PENDING_KEY)
    if (!raw) return false
    localStorage.removeItem(PENDING_KEY)
    const data = JSON.parse(raw)
    return openNotesFrom(data)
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

function closeNotes() {
  showNotes.value = false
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

  <van-popup
    :show="showNotes"
    round
    position="center"
    :style="{ width: '86%', maxWidth: '22rem' }"
    :z-index="3000"
    @update:show="(v) => { if (!v) closeNotes() }"
  >
    <div class="app-whats-new">
      <h3 class="app-whats-new__title">
        {{ notesTitle }}
        <span v-if="notesVersion" class="app-whats-new__ver">v{{ notesVersion }}</span>
      </h3>
      <ul class="app-whats-new__list">
        <li v-for="(line, i) in notesItems" :key="i">{{ line }}</li>
      </ul>
      <button type="button" class="app-whats-new__ok" @click="closeNotes">知道了</button>
    </div>
  </van-popup>
</template>

<style scoped>
.app-update-banner {
  position: sticky;
  top: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.65rem 1rem;
  background: color-mix(in srgb, var(--app-btn-milk) 88%, var(--app-surface));
  border-bottom: 1px solid var(--app-border);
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
.app-whats-new {
  padding: 1.25rem 1.15rem 1rem;
}
.app-whats-new__title {
  margin: 0 0 0.85rem;
  font-size: 1.05rem;
  font-weight: 800;
  color: var(--app-cocoa);
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
}
.app-whats-new__ver {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--app-muted);
}
.app-whats-new__list {
  margin: 0 0 1.1rem;
  padding-left: 1.1rem;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}
.app-whats-new__list li {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--app-cocoa-secondary);
  line-height: 1.45;
}
.app-whats-new__ok {
  width: 100%;
  min-height: 2.75rem;
  border-radius: 999px;
  font-size: 0.9375rem;
  font-weight: 800;
  color: var(--app-on-primary);
  background: var(--app-cocoa);
}
</style>
