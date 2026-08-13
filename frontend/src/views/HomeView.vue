<script setup>
import { ref, onMounted, inject, watch, computed } from 'vue'
import { useRouter } from 'vue-router'
import { showSuccessToast, showFailToast } from 'vant'
import { useAuthStore } from '../stores/auth'
import {
  feedingApi,
  recordsApi,
  sleepApi,
  awakeApi,
  insightsApi,
  settingsApi,
  checkApiHealth,
} from '../api'
import { useFeedingStatus } from '../composables/useFeedingStatus'
import FeedingStatusCard from '../components/FeedingStatusCard.vue'
import TodayOverview from '../components/TodayOverview.vue'
import QuickActionButtons from '../components/QuickActionButtons.vue'
import TodayTimeline from '../components/TodayTimeline.vue'
import FeedingForm from '../components/FeedingForm.vue'
import DiaperForm from '../components/DiaperForm.vue'
import SleepForm from '../components/SleepForm.vue'
import TemperatureForm from '../components/TemperatureForm.vue'
import PumpForm from '../components/PumpForm.vue'
import MedicineForm from '../components/MedicineForm.vue'
import SettingsSheet from '../components/SettingsSheet.vue'
import ThemeToggle from '../components/ThemeToggle.vue'
import GuidanceHint from '../components/GuidanceHint.vue'
import MedicineTodayCard from '../components/MedicineTodayCard.vue'
import { getFeedingGuidance } from '../data/guidance'

const auth = useAuthStore()
const router = useRouter()
const homeResetSignal = inject('homeResetSignal', ref(0))
const { status, setLastFeeding } = useFeedingStatus()
const overview = ref({
  feedingTotalMl: 0,
  poopCount: 0,
  sleepMinutes: 0,
  estimatedSleepMinutes: null,
  lastTemp: null,
})
const timeline = ref([])
const alerts = ref([])
const activeSleep = ref(null)
const showFeedingForm = ref(false)
const showDiaperForm = ref(false)
const showSleepForm = ref(false)
const showTempForm = ref(false)
const showPumpForm = ref(false)
const showMedicineForm = ref(false)
const showSettings = ref(false)
const editRecord = ref(null)
const loading = ref(true)
const apiOffline = ref(false)
const medRefreshKey = ref(0)
const markingAwake = ref(false)

async function loadData() {
  try {
    const [lastRes, todayRes, sleepRes, alertsRes] = await Promise.all([
      feedingApi.getLast(),
      recordsApi.getToday(),
      sleepApi.getActive(),
      insightsApi.alerts().catch(() => ({ data: { alerts: [] } })),
    ])
    setLastFeeding(lastRes.data.last)
    overview.value = todayRes.data.overview
    timeline.value = todayRes.data.timeline
    activeSleep.value = sleepRes.data.active
    alerts.value = alertsRes.data.alerts || []
    medRefreshKey.value++
  } catch (err) {
    console.error(err)
  } finally {
    loading.value = false
  }
}

function onFeedingSaved(record) {
  setLastFeeding(record)
  loadData()
}

function openCreate(type) {
  editRecord.value = null
  if (type === 'feeding') showFeedingForm.value = true
  if (type === 'diaper') showDiaperForm.value = true
  if (type === 'sleep') showSleepForm.value = true
  if (type === 'temperature') showTempForm.value = true
  if (type === 'pumping') showPumpForm.value = true
  if (type === 'medicine') showMedicineForm.value = true
}

async function markAwake() {
  if (markingAwake.value) return
  markingAwake.value = true
  try {
    await awakeApi.create()
    showSuccessToast('已标记醒了')
    await loadData()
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
}

function closeAllForms() {
  showFeedingForm.value = false
  showDiaperForm.value = false
  showSleepForm.value = false
  showTempForm.value = false
  showPumpForm.value = false
  showMedicineForm.value = false
  editRecord.value = null
}

const feedingGuide = computed(() => getFeedingGuidance(auth.daysSinceBirth))

function isNightHours() {
  const h = new Date().getHours()
  return h >= 21 || h < 6
}

async function maybeRedirectNight() {
  if (sessionStorage.getItem('baby_tracker_skip_night') === '1') return false
  if (!isNightHours()) return false
  try {
    const { data } = await settingsApi.get()
    if (data.nightAuto) {
      router.replace({ name: 'night' })
      return true
    }
  } catch {
    /* ignore */
  }
  return false
}

watch(homeResetSignal, () => closeAllForms())

watch(
  [showFeedingForm, showDiaperForm, showTempForm, showPumpForm, showMedicineForm],
  ([f, d, t, p, m]) => {
    if (!f && !d && !t && !p && !m) editRecord.value = null
  }
)

onMounted(async () => {
  auth.refreshAgeDays()
  apiOffline.value = !(await checkApiHealth())
  if (await maybeRedirectNight()) return
  loadData()
})
</script>

<template>
  <div class="pb-4">
    <header class="home-header">
      <div class="absolute top-10 right-4 md:right-6 flex items-center gap-2">
        <button type="button" class="settings-btn" @click="router.push({ name: 'night' })">夜间</button>
        <button type="button" class="settings-btn" @click="showSettings = true">设置</button>
        <ThemeToggle />
      </div>
      <div class="home-header__badge">出生第 <span class="home-header__badge-num">{{ auth.daysSinceBirth }}</span> 天</div>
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

      <div
        v-if="alerts.length"
        class="card px-4 py-3 border border-status-warn/30 space-y-2"
      >
        <div
          v-for="a in alerts"
          :key="a.id"
          class="text-sm"
        >
          <span
            class="font-bold"
            :class="a.level === 'alert' ? 'text-status-alert' : 'text-status-warn'"
          >{{ a.title }}</span>
          <span class="font-medium text-muted ml-1">{{ a.message }}</span>
        </div>
      </div>

      <div
        v-if="activeSleep"
        class="card px-4 py-3 flex items-center justify-between cursor-pointer"
        @click="openCreate('sleep')"
      >
        <div class="flex items-center gap-2">
          <span class="w-2 h-2 rounded-full bg-btn-sleep-text animate-pulse-gentle" />
          <span class="text-sm font-bold text-cocoa">宝宝正在睡觉</span>
        </div>
        <span class="text-xs font-bold text-btn-sleep-text">点击结束</span>
      </div>

      <van-loading v-if="loading" class="flex justify-center py-10" />

      <template v-else>
        <FeedingStatusCard :status="status" />
        <GuidanceHint :text="feedingGuide.detail" source="AAP/WHO 按需喂养" />
        <TodayOverview :overview="overview" />
        <MedicineTodayCard :refresh-key="medRefreshKey" @changed="loadData" />
        <QuickActionButtons
          @feeding="openCreate('feeding')"
          @diaper="openCreate('diaper')"
          @sleep="openCreate('sleep')"
          @awake="markAwake"
          @temperature="openCreate('temperature')"
          @pumping="openCreate('pumping')"
          @medicine="openCreate('medicine')"
        />
        <TodayTimeline :items="timeline" @deleted="loadData" @edit="onEdit" />
      </template>
    </div>

    <FeedingForm v-model:show="showFeedingForm" :edit-record="editRecord?.record_type === 'feeding' ? editRecord : null" @saved="onFeedingSaved" />
    <DiaperForm v-model:show="showDiaperForm" :edit-record="editRecord?.record_type === 'diaper' ? editRecord : null" @saved="loadData" />
    <SleepForm v-model:show="showSleepForm" :active-sleep="activeSleep" @saved="loadData" @ended="loadData" />
    <TemperatureForm v-model:show="showTempForm" :edit-record="editRecord?.record_type === 'temperature' ? editRecord : null" @saved="loadData" />
    <PumpForm v-model:show="showPumpForm" :edit-record="editRecord?.record_type === 'pumping' ? editRecord : null" @saved="loadData" />
    <MedicineForm v-model:show="showMedicineForm" :edit-record="editRecord?.record_type === 'medicine' ? editRecord : null" @saved="loadData" />
    <SettingsSheet v-model:show="showSettings" />
  </div>
</template>

<style scoped>
:deep(.van-loading__spinner) { color: var(--app-cocoa); }
</style>
