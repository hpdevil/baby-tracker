<script setup>
import { ref, onMounted, onBeforeUnmount, inject, watch, computed, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import dayjs from 'dayjs'
import { useAuthStore } from '../stores/auth'
import {
  settingsApi,
  checkApiHealth,
} from '../api'
import { useFeedingStatus } from '../composables/useFeedingStatus'
import { useFamilySync } from '../composables/useFamilySync'
import { useHomeSnapshot } from '../composables/useHomeSnapshot'
import { useSleepQuick } from '../composables/useSleepQuick'
import MomentCard from '../components/MomentCard.vue'
import QuickActionButtons from '../components/QuickActionButtons.vue'
import TodayTimeline from '../components/TodayTimeline.vue'
import FeedingForm from '../components/FeedingForm.vue'
import DiaperForm from '../components/DiaperForm.vue'
import SleepForm from '../components/SleepForm.vue'
import SpitForm from '../components/SpitForm.vue'
import SolidForm from '../components/SolidForm.vue'
import TemperatureForm from '../components/TemperatureForm.vue'
import PumpForm from '../components/PumpForm.vue'
import MedicineForm from '../components/MedicineForm.vue'
import SettingsSheet from '../components/SettingsSheet.vue'
import ThemeToggle from '../components/ThemeToggle.vue'
import MedicineTodayCard from '../components/MedicineTodayCard.vue'
import MilkPlanHomeCard from '../components/MilkPlanHomeCard.vue'
import WhatsNewSheet from '../components/WhatsNewSheet.vue'
import { getFeedingGuidance } from '../data/guidance'
import { prefersSimpleHomeByRole } from '../lib/simpleHomePrefer'
import { parseLocalDateTime } from '../lib/recordTimestamp'
import whatsNew from '../../whats-new.json'

const auth = useAuthStore()
const router = useRouter()
const homeResetSignal = inject('homeResetSignal', ref(0))
const appScrollEl = inject('appScrollEl', ref(null))
const { status, setLastFeeding } = useFeedingStatus()
const pullDisabled = ref(false)
const viewDate = ref(dayjs().format('YYYY-MM-DD'))
const showFeedingForm = ref(false)
const showDiaperForm = ref(false)
const showSleepForm = ref(false)
const sleepFormMode = ref('timer')
const showSpitForm = ref(false)
const showSolidForm = ref(false)
const showTempForm = ref(false)
const showPumpForm = ref(false)
const showMedicineForm = ref(false)
const showSettings = ref(false)
const showWhatsNew = ref(false)
const editRecord = ref(null)
/** { id, type } 关层前一直保留，表单提交只认这个 id */
const editLock = ref(null)
/** 点编辑到弹层真正打开之间也要暂停轮询，避免中间一帧冲掉 editRecord */
const editSheetBusy = ref(false)
const apiOffline = ref(false)
const pulling = ref(false)
const appVersion = computed(() => (whatsNew.version ? `v${whatsNew.version}` : '版本'))

const {
  loading,
  loadError,
  overview,
  timeline,
  alerts,
  activeSleep,
  vaccineWatches,
  medRefreshKey,
  loadSnapshot,
  clearEtag,
} = useHomeSnapshot({
  setLastFeeding,
  getDate: () => viewDate.value,
})

async function loadData(opts = {}) {
  return loadSnapshot({ bumpMed: true, ...opts })
}

const {
  busy: sleepBusy,
  pendingUndo,
  onSleepOrAwake,
  endSleepAndAwake,
} = useSleepQuick({
  getActiveSleep: () => activeSleep.value,
  reload: () => loadData({ force: true }),
})

const sleepCanUndo = computed(() => !!pendingUndo.value)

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

function patchTimelineRecord(record, recordType) {
  if (!record?.id || !recordType) return
  const list = timeline.value || []
  const idx = list.findIndex((t) => t.id === record.id && t.record_type === recordType)
  if (idx < 0) return
  const prev = list[idx]
  const next = {
    ...prev,
    ...record,
    record_type: recordType,
    memberRole: prev.memberRole,
    formulaRegion: record.formulaRegion ?? record.formula_region ?? prev.formulaRegion,
    formulaMixHkPct: record.formulaMixHkPct ?? record.formula_mix_hk_pct ?? prev.formulaMixHkPct,
  }
  if (recordType === 'sleep') {
    next.timestamp = record.start_time || record.timestamp || prev.timestamp
    next.start_time = record.start_time || prev.start_time
    next.end_time = record.end_time ?? prev.end_time
  }
  const copy = list.slice()
  copy[idx] = next
  timeline.value = copy
}

function onRecordSaved(record) {
  const type = editLock.value?.type || record?.record_type || null
  patchTimelineRecord(record, type)
  const ts = record?.timestamp || record?.start_time
  const parsed = ts ? parseLocalDateTime(ts) : null
  const d = parsed?.isValid() ? parsed.format('YYYY-MM-DD') : null
  clearEtag()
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

function anyRecordSheetOpen() {
  return (
    showFeedingForm.value ||
    showDiaperForm.value ||
    showSleepForm.value ||
    showSpitForm.value ||
    showSolidForm.value ||
    showTempForm.value ||
    showPumpForm.value ||
    showMedicineForm.value
  )
}

function openCreate(type) {
  editSheetBusy.value = false
  editLock.value = null
  editRecord.value = null
  if (type === 'feeding') showFeedingForm.value = true
  if (type === 'diaper') showDiaperForm.value = true
  if (type === 'sleep') openSleepForm('timer')
  if (type === 'spit') showSpitForm.value = true
  if (type === 'solid') showSolidForm.value = true
  if (type === 'temperature') showTempForm.value = true
  if (type === 'pumping') showPumpForm.value = true
  if (type === 'medicine') showMedicineForm.value = true
}

async function onEdit(item) {
  if (item?.id == null || !item.record_type) return
  // 先占住「忙碌」再 nextTick，避免轮询在打开弹层前刷新时间线
  editSheetBusy.value = true
  editLock.value = { id: item.id, type: item.record_type }
  // 拷贝一份，避免轮询替换 timeline 数组后引用失效
  editRecord.value = { ...item }
  await nextTick()
  await nextTick()
  if (item.record_type === 'feeding') showFeedingForm.value = true
  else if (item.record_type === 'diaper') showDiaperForm.value = true
  else if (item.record_type === 'temperature') showTempForm.value = true
  else if (item.record_type === 'pumping') showPumpForm.value = true
  else if (item.record_type === 'medicine') showMedicineForm.value = true
  else if (item.record_type === 'spit') showSpitForm.value = true
  else if (item.record_type === 'solid') showSolidForm.value = true
  else if (item.record_type === 'sleep') {
    sleepFormMode.value = 'manual'
    showSleepForm.value = true
  } else {
    editSheetBusy.value = false
    editLock.value = null
    editRecord.value = null
  }
}

function openSleepForm(mode = 'timer') {
  editSheetBusy.value = false
  editLock.value = null
  editRecord.value = null
  sleepFormMode.value = mode === 'manual' ? 'manual' : 'timer'
  showSleepForm.value = true
}

function closeAllForms() {
  showFeedingForm.value = false
  showDiaperForm.value = false
  showSleepForm.value = false
  showSpitForm.value = false
  showSolidForm.value = false
  showTempForm.value = false
  showPumpForm.value = false
  showMedicineForm.value = false
  editSheetBusy.value = false
  editLock.value = null
  editRecord.value = null
}

const feedingGuide = computed(() => getFeedingGuidance(auth.daysSinceBirth))

const formOpen = computed(
  () =>
    editSheetBusy.value ||
    anyRecordSheetOpen() ||
    showSettings.value
)

useFamilySync(() => loadData({ silent: true }), { paused: formOpen })

async function maybeRedirectSimple() {
  if (sessionStorage.getItem('baby_tracker_skip_simple') === '1') return false
  if (sessionStorage.getItem('baby_tracker_skip_night') === '1') return false
  // 爷爷/奶奶/外公/外婆：默认简易页（不必开家庭级开关）
  if (prefersSimpleHomeByRole(auth.memberRole)) {
    router.replace({ name: 'night' })
    return true
  }
  try {
    const { data } = await settingsApi.get()
    if (typeof data.allergyBaby === 'boolean') auth.setAllergyBaby(data.allergyBaby)
    if (typeof data.vaultEnabled === 'boolean') auth.setVaultEnabled(data.vaultEnabled)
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
  clearEtag()
  loadData({ force: true })
})

watch(
  [showFeedingForm, showDiaperForm, showTempForm, showPumpForm, showMedicineForm, showSpitForm, showSolidForm, showSleepForm],
  async () => {
    if (anyRecordSheetOpen()) return
    // 等关层与提交收尾完成后再清，避免第一次保存读到空的 editId
    await nextTick()
    if (anyRecordSheetOpen()) return
    editSheetBusy.value = false
    editLock.value = null
    editRecord.value = null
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
      <div class="home-header__meta-row">
        <div class="home-header__meta">记录者 · {{ auth.memberRole }}</div>
        <button
          type="button"
          class="home-header__version"
          :aria-label="`当前版本 ${appVersion}，查看更新说明`"
          @click="showWhatsNew = true"
        >
          {{ appVersion }}
        </button>
      </div>
    </header>

    <div class="home-body mt-3">
      <div
        v-if="apiOffline"
        class="card px-4 py-3 border-2 border-status-warn/40 bg-status-warn-bg"
      >
        <p class="text-sm font-bold text-status-warn">暂时连不上服务器，数据可能无法保存。</p>
        <p class="text-xs font-semibold text-status-warn mt-1">请检查手机网络，或稍后再试；也可下拉刷新。</p>
      </div>
      <div
        v-else-if="loadError && !loading"
        class="card px-4 py-3 border border-status-warn/30 bg-status-warn/10"
      >
        <p class="text-sm font-bold text-status-warn">暂时连不上服务器，显示可能不是最新</p>
        <p class="text-xs font-semibold text-status-warn mt-1">下拉页面可重试</p>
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
          @end-sleep="endSleepAndAwake"
          @open-sleep="openSleepForm('timer')"
          @open-sleep-manual="openSleepForm('manual')"
        />
      </template>

      <!-- 始终挂载以便并行拉计划；仅用 v-show 控制与首页 loading 同步显示 -->
      <MedicineTodayCard
        v-show="!loading"
        :refresh-key="medRefreshKey"
        @changed="loadData"
      />

      <MilkPlanHomeCard v-if="auth.allergyBaby" v-show="!loading" :refresh-key="medRefreshKey" />

      <template v-if="!loading">
        <QuickActionButtons
          :active-sleep="activeSleep"
          :can-undo="sleepCanUndo"
          :busy="sleepBusy"
          @feeding="openCreate('feeding')"
          @diaper="openCreate('diaper')"
          @spit="openCreate('spit')"
          @solid="openCreate('solid')"
          @sleep-toggle="onSleepOrAwake"
          @temperature="openCreate('temperature')"
          @pumping="openCreate('pumping')"
          @medicine="openCreate('medicine')"
        />

        <TodayTimeline
          v-model:view-date="viewDate"
          :items="timeline"
          @deleted="loadData"
          @edit="onEdit"
          @quick="openCreate"
        />
      </template>
    </div>
    </van-pull-refresh>

    <FeedingForm
      v-model:show="showFeedingForm"
      :edit-id="editLock?.type === 'feeding' ? editLock.id : null"
      :edit-record="editRecord?.record_type === 'feeding' ? editRecord : null"
      @saved="onFeedingSaved"
    />
    <DiaperForm
      v-model:show="showDiaperForm"
      :edit-id="editLock?.type === 'diaper' ? editLock.id : null"
      :edit-record="editRecord?.record_type === 'diaper' ? editRecord : null"
      @saved="onRecordSaved"
    />
    <SleepForm
      v-model:show="showSleepForm"
      :active-sleep="activeSleep"
      :initial-mode="sleepFormMode"
      :edit-id="editLock?.type === 'sleep' ? editLock.id : null"
      :edit-record="editRecord?.record_type === 'sleep' ? editRecord : null"
      @saved="onRecordSaved"
      @ended="loadData"
    />
    <SpitForm
      v-model:show="showSpitForm"
      :edit-id="editLock?.type === 'spit' ? editLock.id : null"
      :edit-record="editRecord?.record_type === 'spit' ? editRecord : null"
      @saved="onRecordSaved"
    />
    <SolidForm
      v-model:show="showSolidForm"
      :edit-id="editLock?.type === 'solid' ? editLock.id : null"
      :edit-record="editRecord?.record_type === 'solid' ? editRecord : null"
      @saved="onRecordSaved"
    />
    <TemperatureForm
      v-model:show="showTempForm"
      :edit-id="editLock?.type === 'temperature' ? editLock.id : null"
      :edit-record="editRecord?.record_type === 'temperature' ? editRecord : null"
      @saved="onRecordSaved"
    />
    <PumpForm
      v-model:show="showPumpForm"
      :edit-id="editLock?.type === 'pumping' ? editLock.id : null"
      :edit-record="editRecord?.record_type === 'pumping' ? editRecord : null"
      @saved="onRecordSaved"
    />
    <MedicineForm
      v-model:show="showMedicineForm"
      :edit-id="editLock?.type === 'medicine' ? editLock.id : null"
      :edit-record="editRecord?.record_type === 'medicine' ? editRecord : null"
      @saved="onRecordSaved"
    />
    <SettingsSheet v-model:show="showSettings" />
    <WhatsNewSheet v-model:show="showWhatsNew" />
  </div>
</template>

<style scoped>
:deep(.van-loading__spinner) { color: var(--app-cocoa); }
</style>
