<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { showSuccessToast } from 'vant'
import { useAuthStore } from '../stores/auth'
import { recordsApi } from '../api'
import { useFeedingStatus } from '../composables/useFeedingStatus'
import { getFeedingGuidance } from '../data/guidance'
import MomentCard from '../components/MomentCard.vue'
import FeedingForm from '../components/FeedingForm.vue'
import DiaperForm from '../components/DiaperForm.vue'
import PumpForm from '../components/PumpForm.vue'
import TemperatureForm from '../components/TemperatureForm.vue'
import ThemeToggle from '../components/ThemeToggle.vue'

const auth = useAuthStore()
const router = useRouter()
const { status, setLastFeeding } = useFeedingStatus()

const showFeeding = ref(false)
const showDiaper = ref(false)
const showPump = ref(false)
const showTemp = ref(false)
const showAnomaly = ref(false)
const loading = ref(true)
const overview = ref({})
const activeSleep = ref(null)
const alerts = ref([])

const feedingGuide = ref(getFeedingGuidance(0))

async function loadSnapshot() {
  loading.value = true
  try {
    auth.refreshAgeDays()
    feedingGuide.value = getFeedingGuidance(auth.daysSinceBirth)
    const { data } = await recordsApi.getHome()
    setLastFeeding(data.lastFeeding)
    overview.value = data.overview || {}
    activeSleep.value = data.activeSleep
    alerts.value = data.alerts || []
  } catch {
    /* ignore */
  } finally {
    loading.value = false
  }
}

function openAnomaly() {
  showAnomaly.value = true
  loadSnapshot()
}

function goHome() {
  sessionStorage.setItem('baby_tracker_skip_night', '1')
  router.push({ name: 'home' })
}

onMounted(loadSnapshot)
</script>

<template>
  <div class="night-page min-h-screen bg-warm flex flex-col">
    <header class="night-header">
      <div>
        <div class="night-header__eyebrow">夜间极简</div>
        <div class="night-header__name">{{ auth.babyName }}</div>
        <div class="night-header__meta">{{ auth.memberRole }} · 第 {{ auth.daysSinceBirth }} 天</div>
      </div>
      <ThemeToggle />
    </header>

    <div v-if="!loading" class="px-4 mb-3">
      <MomentCard
        :status="status"
        :active-sleep="activeSleep"
        :overview="overview"
        :feeding-hint="feedingGuide.hint"
        :alerts="alerts"
      />
    </div>
    <van-loading v-else class="flex justify-center py-6" />

    <div class="night-grid flex-1">
      <button type="button" class="night-tile btn-action btn-action--milk" @click="showFeeding = true">
        <span class="night-tile__label">喂奶</span>
        <span class="night-tile__hint">亲喂 / 瓶喂</span>
      </button>
      <button type="button" class="night-tile btn-action btn-action--diaper" @click="showDiaper = true">
        <span class="night-tile__label">尿布</span>
        <span class="night-tile__hint">小便 / 大便</span>
      </button>
      <button type="button" class="night-tile btn-action btn-action--pump" @click="showPump = true">
        <span class="night-tile__label">泵奶</span>
        <span class="night-tile__hint">左右或总量</span>
      </button>
      <button type="button" class="night-tile btn-action btn-action--temp" @click="openAnomaly">
        <span class="night-tile__label">异常</span>
        <span class="night-tile__hint">提示 · 记体温</span>
      </button>
    </div>

    <div class="night-footer">
      <button type="button" class="night-footer__home" @click="goHome">
        回完整首页
      </button>
    </div>

    <FeedingForm v-model:show="showFeeding" @saved="() => { showSuccessToast('已记录'); loadSnapshot() }" />
    <DiaperForm v-model:show="showDiaper" @saved="() => { showSuccessToast('已记录'); loadSnapshot() }" />
    <PumpForm v-model:show="showPump" @saved="() => { showSuccessToast('已记录'); loadSnapshot() }" />
    <TemperatureForm v-model:show="showTemp" @saved="() => { showSuccessToast('体温已记'); loadSnapshot() }" />

    <van-popup v-model:show="showAnomaly" position="bottom" round :style="{ maxHeight: '75vh' }">
      <div class="p-5 pb-8 safe-bottom bg-warm">
        <h2 class="text-lg font-bold text-center text-cocoa mb-1">异常与提示</h2>
        <p class="text-xs font-semibold text-muted text-center mb-4">轻提示仅供参考，不替代就医判断</p>

        <van-loading v-if="loading" class="flex justify-center py-6" />
        <div v-else-if="!alerts.length" class="card card--soft py-6 text-center text-sm font-medium text-cocoa-secondary mb-4">
          当前没有异常提示
        </div>
        <div v-else class="space-y-2 mb-4">
          <div
            v-for="a in alerts"
            :key="a.id"
            class="card px-4 py-3"
            :class="a.level === 'alert' ? 'border border-status-alert/30' : 'border border-status-warn/30'"
          >
            <div
              class="text-sm font-bold"
              :class="a.level === 'alert' ? 'text-status-alert' : 'text-status-warn'"
            >
              {{ a.title }}
            </div>
            <p class="text-xs font-medium text-muted mt-1 leading-relaxed">{{ a.message }}</p>
          </div>
        </div>

        <van-button
          block
          round
          class="!h-12 !font-bold"
          type="primary"
          @click="showTemp = true"
        >
          记体温
        </van-button>
      </div>
    </van-popup>
  </div>
</template>

<style scoped>
.night-header {
  padding: 1.75rem 1.25rem 0.75rem;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}
.night-header__eyebrow {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--app-muted);
  letter-spacing: 0.06em;
}
.night-header__name {
  margin-top: 0.35rem;
  font-size: 1.5rem;
  font-weight: 800;
  color: var(--app-cocoa);
  letter-spacing: -0.02em;
}
.night-header__meta {
  margin-top: 0.35rem;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--app-cocoa-secondary);
}
.night-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.875rem;
  padding: 0.5rem 1rem 1rem;
  align-content: stretch;
}
.night-tile {
  min-height: min(38vw, 10.5rem);
  border-radius: 1.5rem;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: flex-end;
  padding: 1.4rem 1.25rem;
  text-align: left;
  box-shadow: 0 2px 14px var(--app-shadow);
}
.night-tile__label {
  font-size: 1.75rem;
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: 0.04em;
}
.night-tile__hint {
  margin-top: 0.4rem;
  font-size: 0.8125rem;
  font-weight: 600;
  opacity: 0.78;
}
.night-footer {
  padding: 0.5rem 1.25rem 2.5rem;
  padding-bottom: calc(2.5rem + env(safe-area-inset-bottom, 0px));
}
.night-footer__home {
  width: 100%;
  padding: 1rem;
  font-size: 1rem;
  font-weight: 800;
  color: var(--app-btn-milk-text);
  background: color-mix(in srgb, var(--app-btn-milk) 45%, var(--app-surface));
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--app-btn-milk-text) 18%, transparent);
}
.night-footer__home:active {
  filter: brightness(0.94);
}
:deep(.van-loading__spinner) { color: var(--app-cocoa); }
</style>
