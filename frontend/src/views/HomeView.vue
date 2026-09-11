<script setup>
import { ref, onMounted, onBeforeUnmount, inject, watch, computed } from 'vue'
import { useRouter } from 'vue-router'
import dayjs from 'dayjs'
import { showSuccessToast, showFailToast, showConfirmDialog } from 'vant'
import { useAuthStore } from '../stores/auth'
import {
  recordsApi,
  awakeApi,
  settingsApi,
  checkApiHealth,
  vaccinesApi,
} from '../api'
import { useFeedingStatus } from '../composables/useFeedingStatus'
import { useFamilySync } from '../composables/useFamilySync'
import MomentCard from '../components/MomentCard.vue'
import QuickActionButtons from '../components/QuickActionButtons.vue'
import TodayTimeline from '../components/TodayTimeline.vue'
import FeedingForm from '../components/FeedingForm.vue'
import DiaperForm from '../components/DiaperForm.vue'
import SleepForm from '../components/SleepForm.vue'
import SpitForm from '../components/SpitForm.vue'
import TemperatureForm from '../components/TemperatureForm.vue'
import PumpForm from '../components/PumpForm.vue'
import MedicineForm from '../components/MedicineForm.vue'
import SettingsSheet from '../components/SettingsSheet.vue'
import ThemeToggle from '../components/ThemeToggle.vue'
import MedicineTodayCard from '../components/MedicineTodayCard.vue'
import { getFeedingGuidance } from '../data/guidance'
import { listActiveVaccineWatches } from '../data/vaccines'

const auth = useAuthStore()
const router = useRouter()
const homeResetSignal = inject('homeResetSignal', ref(0))
const appScrollEl = inject('appScrollEl', ref(null))
const { status, setLastFeeding } = useFeedingStatus()
const pullDisabled = ref(false)
const overview = ref({
  feedingTotalMl: 0,
  poopCount: 0,
  sleepMinutes: 0,
  estimatedSleepMinutes: null,
  lastTemp: null,
})
const timeline = ref([])
const viewDate = ref(dayjs().format('YYYY-MM-DD'))
const alerts = ref([])
const activeSleep = ref(null)
const showFeedingForm = ref(false)
const showDiaperForm = ref(false)
const showSleepForm = ref(false)
const showSpitForm = ref(false)
const showTempForm = ref(false)
const showPumpForm = ref(false)
const showMedicineForm = ref(false)
const showSettings = ref(false)
const editRecord = ref(null)
const loading = ref(true)
const apiOffline = ref(false)
const medRefreshKey = ref(0)
const markingAwake = ref(false)
const pulling = ref(false)
const vaccineWatches = ref([])
const homeEtag = ref('')
let lastVaccineFetchAt = 0
const VACCINE_CACHE_MS = 5 * 60 * 1000

async function loadData({ silent = false, force = false } = {}) {
  try {
    const day = viewDate.value
    const headers = {}
    if (silent && !force && homeEtag.value) {
      headers['If-None-Match'] = homeEtag.value
    }

    const needVaccines = force || !silent || Date.now() - lastVaccineFetchAt > VACCINE_CACHE_MS
    const homeReq = recordsApi.getHome(day, { headers })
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
    overview.value = data.overview
    timeline.value = data.timeline
    activeSleep.value = data.activeSleep
    alerts.value = data.alerts || []
    medRefreshKey.value++
    if (vaxOutcome?.ok) {
      lastVaccineFetchAt = Date.now()
      vaccineWatches.value = listActiveVaccineWatches(vaxOutcome.data.records || {})
    }
  } catch (err) {
    console.error(err)
  } finally {
    loading.value = false
  }
}

async function onPullRefresh() {
  pulling.value = true
  try {
    apiOffline.value = !(await checkApiHealth())
    await loadData({ force: true })
  } finally {
    pulling.value = false
  }
}

function syncPullDisabled() {
  const el = appScrollEl.value
  pullDisabled.value = !el || el.scrollTop > 0
}

function onRecordSaved(record) {
  const ts = record?.timestamp || record?.start_time
  const d = ts ? dayjs(ts).format('YYYY-MM-DD') : null
  homeEtag.value = ''
  if (d && d !== viewDate.value) {
    viewDate.value = d // watch(viewDate) → loadData
  } else {
    loadData({ force: true })
  }
}

function onFeedingSaved(record) {
  setLastFeeding(record)
  onRecordSaved(record)
}

function openCreate(type) {
  editRecord.value = null
  if (type === 'feeding') showFeedingForm.value = true
  if (type === 'diaper') showDiaperForm.value = true
  if (type === 'sleep') showSleepForm.value = true
  if (type === 'spit') showSpitForm.value = true
  if (type === 'temperature') showTempForm.value = true
  if (type === 'pumping') showPumpForm.value = true
  if (type === 'medicine') showMedicineForm.value = true
}

async function markAwake() {
  if (markingAwake.value) return
  try {
    await showConfirmDialog({
      title: '确认清醒',
      message: '确认宝宝已清醒？',
      confirmButtonText: '已清醒',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  markingAwake.value = true
  try {
    await awakeApi.create()
    showSuccessToast('已标记醒了')
    await loadData({ force: true })
  } catch (err) {
    showFailToast(err.message || '记录失败')
  } finally {
    markingAwake.value = false
  }
}

function onEdit(item) {
  editRecord.value = item
  if (item.record_type === 'feeding') showFeedingForm.value = true
  else if (item.record_type === 'diaper') showDiaperForm.value = true
  else if (item.record_type === 'temperature') showTempForm.value = true
  else if (item.record_type === 'pumping') showPumpForm.value = true
  else if (item.record_type === 'medicine') showMedicineForm.value = true
  else if (item.record_type === 'spit') showSpitForm.value = true
}

function closeAllForms() {
  showFeedingForm.value = false
  showDiaperForm.value = false
  showSleepForm.value = false
  showSpitForm.value = false
  showTempForm.value = false
  showPumpForm.value = false
  showMedicineForm.value = false
  editRecord.value = null
}

const feedingGuide = computed(() => getFeedingGuidance(auth.daysSinceBirth))

const formOpen = computed(
  () =>
    showFeedingForm.value ||
    showDiaperForm.value ||
    showSleepForm.value ||
    showSpitForm.value ||
    showTempForm.value ||
    showPumpForm.value ||
    showMedicineForm.value ||
    showSettings.value
)

useFamilySync(() => loadData({ silent: true }), { intervalMs: 45000, paused: formOpen })

async function maybeRedirectSimple() {
  if (sessionStorage.getItem('baby_tracker_skip_simple') === '1') return false
  if (sessionStorage.getItem('baby_tracker_skip_night') === '1') return false
  try {
    const { data } = await settingsApi.get()
    if (data.simpleModeDefault) {
      router.replace({ name: 'night' })
      return true
    }
  } catch {
    /* ignore */
  }
  return false
}

watch(homeResetSignal, () => {
  closeAllForms()
  loadData({ force: true })
})

watch(viewDate, () => {
  homeEtag.value = ''
  loadData({ force: true })
})

watch(
  [showFeedingForm, showDiaperForm, showTempForm, showPumpForm, showMedicineForm, showSpitForm],
  ([f, d, t, p, m, s]) => {
    if (!f && !d && !t && !p && !m && !s) editRecord.value = null
  }
)

let pullScrollBound = null

function bindPullScroll() {
  const el = appScrollEl.value
  if (!el || el === pullScrollBound) return
  pullScrollBound?.removeEventListener('scroll', syncPullDisabled)
  el.addEventListener('scroll', syncPullDisabled, { passive: true })
  pullScrollBound = el
  syncPullDisabled()
}

watch(appScrollEl, () => bindPullScroll())

onMounted(async () => {
  auth.refreshAgeDays()
  apiOffline.value = !(await checkApiHealth())
  bindPullScroll()
  if (await maybeRedirectSimple()) return
  loadData()
})

onBeforeUnmount(() => {
  pullScrollBound?.removeEventListener('scroll', syncPullDisabled)
  pullScrollBound = null
})
</script>

<template>
  <div class="pb-4">
    <van-pull-refresh
      v-model="pulling"
      :disabled="pullDisabled"
      success-text="已更新"
      @refresh="onPullRefresh"
    >
    <header class="home-header">
      <div class="home-header__row">
        <div class="home-header__age" aria-label="出生天数">
          <span class="home-header__age-pre">出生第</span>
          <span class="home-header__age-num">{{ auth.daysSinceBirth }}</span>
          <span class="home-header__age-suf">天</span>
        </div>
        <div class="home-header__actions">
          <button type="button" class="home-header__chip" @click="showSettings = true">设置</button>
          <ThemeToggle chip />
          <button type="button" class="home-header__chip home-header__chip--accent" @click="router.push({ name: 'tips' })">
            参考
          </button>
          <button type="button" class="home-header__chip" @click="router.push({ name: 'night' })">简易</button>
        </div>
      </div>
      <div class="home-header__name">{{ auth.babyName }}</div>
      <div class="home-header__meta">记录者 · {{ auth.memberRole }}</div>
    </header>

    <div class="home-body mt-3">
      <div
        v-if="apiOffline"
        class="card px-4 py-3 border-2 border-status-warn/40 bg-status-warn-bg"
      >
        <p class="text-sm font-bold text-status-warn">无法连接后端服务，数据无法保存。</p>
        <p class="text-xs font-semibold text-status-warn mt-1 font-mono">nvm use 22 && cd backend && npm run dev</p>
      </div>

      <van-loading v-if="loading" class="flex justify-center py-10" />

      <template v-if="!loading">
        <MomentCard
          :status="status"
          :active-sleep="activeSleep"
          :overview="overview"
          :feeding-hint="feedingGuide.hint"
          :alerts="alerts"
          :vaccine-watches="vaccineWatches"
          @end-sleep="openCreate('sleep')"
        />
      </template>

      <!-- 始终挂载以便并行拉计划；仅用 v-show 控制与首页 loading 同步显示 -->
      <MedicineTodayCard
        v-show="!loading"
        :refresh-key="medRefreshKey"
        @changed="loadData"
      />

      <template v-if="!loading">
        <QuickActionButtons
          @feeding="openCreate('feeding')"
          @diaper="openCreate('diaper')"
          @spit="openCreate('spit')"
          @awake="markAwake"
          @temperature="openCreate('temperature')"
          @pumping="openCreate('pumping')"
          @medicine="openCreate('medicine')"
        />

        <TodayTimeline
          v-model:view-date="viewDate"
          :items="timeline"
          @deleted="loadData"
          @edit="onEdit"
        />
      </template>
    </div>
    </van-pull-refresh>

    <FeedingForm v-model:show="showFeedingForm" :edit-record="editRecord?.record_type === 'feeding' ? editRecord : null" @saved="onFeedingSaved" />
    <DiaperForm v-model:show="showDiaperForm" :edit-record="editRecord?.record_type === 'diaper' ? editRecord : null" @saved="onRecordSaved" />
    <SleepForm v-model:show="showSleepForm" :active-sleep="activeSleep" @saved="onRecordSaved" @ended="loadData" />
    <SpitForm v-model:show="showSpitForm" :edit-record="editRecord?.record_type === 'spit' ? editRecord : null" @saved="onRecordSaved" />
    <TemperatureForm v-model:show="showTempForm" :edit-record="editRecord?.record_type === 'temperature' ? editRecord : null" @saved="onRecordSaved" />
    <PumpForm v-model:show="showPumpForm" :edit-record="editRecord?.record_type === 'pumping' ? editRecord : null" @saved="onRecordSaved" />
    <MedicineForm v-model:show="showMedicineForm" :edit-record="editRecord?.record_type === 'medicine' ? editRecord : null" @saved="onRecordSaved" />
    <SettingsSheet v-model:show="showSettings" />
  </div>
</template>

<style scoped>
:deep(.van-loading__spinner) { color: var(--app-cocoa); }
</style>
