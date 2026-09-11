<script setup>
import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { showSuccessToast } from 'vant'
import { useAuthStore } from '../stores/auth'
import { recordsApi, vaccinesApi } from '../api'
import { useFeedingStatus } from '../composables/useFeedingStatus'
import { useFamilySync } from '../composables/useFamilySync'
import { getFeedingGuidance } from '../data/guidance'
import { listActiveVaccineWatches } from '../data/vaccines'
import MomentCard from '../components/MomentCard.vue'
import FeedingForm from '../components/FeedingForm.vue'
import DiaperForm from '../components/DiaperForm.vue'
import SpitForm from '../components/SpitForm.vue'

const auth = useAuthStore()
const router = useRouter()
const { status, setLastFeeding } = useFeedingStatus()

const showFeeding = ref(false)
const showDiaper = ref(false)
const showSpit = ref(false)
const loading = ref(true)
const overview = ref({})
const activeSleep = ref(null)
const alerts = ref([])
const vaccineWatches = ref([])
const homeEtag = ref('')
let lastVaccineFetchAt = 0
const VACCINE_CACHE_MS = 5 * 60 * 1000

const feedingGuide = ref(getFeedingGuidance(0))

async function loadSnapshot({ silent = false, force = false } = {}) {
  if (!silent) loading.value = true
  try {
    auth.refreshAgeDays()
    feedingGuide.value = getFeedingGuidance(auth.daysSinceBirth)

    const headers = {}
    if (silent && !force && homeEtag.value) {
      headers['If-None-Match'] = homeEtag.value
    }
    const needVaccines = force || !silent || Date.now() - lastVaccineFetchAt > VACCINE_CACHE_MS
    const homeReq = recordsApi.getHome(undefined, { headers })
    const vaxReq = needVaccines
      ? vaccinesApi
          .get()
          .then((res) => ({ ok: true, data: res.data }))
          .catch(() => ({ ok: false }))
      : Promise.resolve(null)

    const [homeRes, vaxOutcome] = await Promise.all([homeReq, vaxReq])
    if (homeRes.status === 304) {
      if (vaxOutcome?.ok) {
        lastVaccineFetchAt = Date.now()
        vaccineWatches.value = listActiveVaccineWatches(vaxOutcome.data.records || {})
      }
      return
    }

    const etag = homeRes.headers?.etag || homeRes.headers?.ETag
    if (etag) homeEtag.value = etag

    const data = homeRes.data
    setLastFeeding(data.lastFeeding)
    overview.value = data.overview || {}
    activeSleep.value = data.activeSleep
    alerts.value = data.alerts || []
    if (vaxOutcome?.ok) {
      lastVaccineFetchAt = Date.now()
      vaccineWatches.value = listActiveVaccineWatches(vaxOutcome.data.records || {})
    }
  } catch {
    /* ignore */
  } finally {
    loading.value = false
  }
}

const formOpen = computed(() => showFeeding.value || showDiaper.value || showSpit.value)

useFamilySync(() => loadSnapshot({ silent: true }), { intervalMs: 45000, paused: formOpen })

function onNightSaved() {
  homeEtag.value = ''
  showSuccessToast('已记录')
  loadSnapshot({ force: true })
}

function goHome() {
  sessionStorage.setItem('baby_tracker_skip_simple', '1')
  router.push({ name: 'home' })
}

function goTimeline() {
  router.push({ name: 'timeline' })
}

onMounted(() => loadSnapshot({ force: true }))
</script>

<template>
  <div class="simple-page min-h-screen bg-warm flex flex-col">
    <header class="simple-header">
      <div>
        <div class="simple-header__eyebrow">简易模式</div>
        <div class="simple-header__name">{{ auth.babyName }}</div>
        <div class="simple-header__meta">{{ auth.memberRole }} · 第 {{ auth.daysSinceBirth }} 天</div>
      </div>
    </header>

    <div v-if="!loading" class="px-4 mb-3">
      <MomentCard
        variant="simple"
        :status="status"
        :active-sleep="activeSleep"
        :overview="overview"
        :feeding-hint="feedingGuide.hint"
        :alerts="alerts"
        :vaccine-watches="vaccineWatches"
      />
    </div>
    <van-loading v-else class="flex justify-center py-6" />

    <div class="simple-actions flex-1">
      <button type="button" class="simple-tile btn-action btn-action--milk" @click="showFeeding = true">
        <span class="simple-tile__label">喂奶</span>
        <span class="simple-tile__hint">亲喂 / 奶粉 / 瓶喂</span>
      </button>
      <button type="button" class="simple-tile btn-action btn-action--diaper" @click="showDiaper = true">
        <span class="simple-tile__label">尿布</span>
        <span class="simple-tile__hint">小便 / 大便</span>
      </button>
      <button type="button" class="simple-tile btn-action btn-action--spit" @click="showSpit = true">
        <span class="simple-tile__label">吐奶</span>
        <span class="simple-tile__hint">记录吐出量</span>
      </button>
    </div>

    <div class="simple-footer">
      <button type="button" class="simple-footer__secondary" @click="goTimeline">
        时光轴 · 看照片
      </button>
      <button type="button" class="simple-footer__home" @click="goHome">
        完整版
      </button>
    </div>

    <FeedingForm v-model:show="showFeeding" @saved="onNightSaved" />
    <DiaperForm v-model:show="showDiaper" @saved="onNightSaved" />
    <SpitForm v-model:show="showSpit" @saved="onNightSaved" />
  </div>
</template>

<style scoped>
.simple-header {
  padding: 1.75rem 1.25rem 0.75rem;
}
.simple-header__eyebrow {
  font-size: 0.875rem;
  font-weight: 800;
  color: var(--app-muted);
  letter-spacing: 0.08em;
}
.simple-header__name {
  margin-top: 0.35rem;
  font-size: 1.75rem;
  font-weight: 800;
  color: var(--app-cocoa);
  letter-spacing: -0.02em;
}
.simple-header__meta {
  margin-top: 0.35rem;
  font-size: 0.9375rem;
  font-weight: 600;
  color: var(--app-cocoa-secondary);
}
.simple-actions {
  display: flex;
  flex-direction: column;
  gap: 0.875rem;
  padding: 0.5rem 1rem 1rem;
}
.simple-tile {
  min-height: 5.5rem;
  border-radius: 1.5rem;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  padding: 1.25rem 1.35rem;
  text-align: left;
  box-shadow: 0 2px 14px var(--app-shadow);
}
.simple-tile__label {
  font-size: 2rem;
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: 0.04em;
}
.simple-tile__hint {
  margin-top: 0.35rem;
  font-size: 1rem;
  font-weight: 600;
  opacity: 0.78;
}
.simple-footer {
  display: flex;
  flex-direction: column;
  gap: 0.625rem;
  padding: 0.5rem 1.25rem 2.5rem;
  padding-bottom: calc(2.5rem + env(safe-area-inset-bottom, 0px));
}
.simple-footer__secondary,
.simple-footer__home {
  width: 100%;
  padding: 1rem;
  font-size: 1.0625rem;
  font-weight: 800;
  border-radius: 999px;
}
.simple-footer__secondary {
  color: var(--app-cocoa);
  background: color-mix(in srgb, var(--app-surface) 88%, var(--app-tea));
  border: 1px solid var(--app-border);
}
.simple-footer__secondary:active,
.simple-footer__home:active {
  filter: brightness(0.94);
}
.simple-footer__home {
  color: var(--app-btn-milk-text);
  background: color-mix(in srgb, var(--app-btn-milk) 45%, var(--app-surface));
  border: 1px solid color-mix(in srgb, var(--app-btn-milk-text) 18%, transparent);
}
:deep(.van-loading__spinner) { color: var(--app-cocoa); }
</style>
