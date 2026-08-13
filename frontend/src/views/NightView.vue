<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { showSuccessToast } from 'vant'
import { useAuthStore } from '../stores/auth'
import { insightsApi } from '../api'
import FeedingForm from '../components/FeedingForm.vue'
import DiaperForm from '../components/DiaperForm.vue'
import PumpForm from '../components/PumpForm.vue'
import TemperatureForm from '../components/TemperatureForm.vue'
import ThemeToggle from '../components/ThemeToggle.vue'

const auth = useAuthStore()
const router = useRouter()

const showFeeding = ref(false)
const showDiaper = ref(false)
const showPump = ref(false)
const showTemp = ref(false)
const showAnomaly = ref(false)
const alerts = ref([])
const loadingAlerts = ref(false)

async function loadAlerts() {
  loadingAlerts.value = true
  try {
    const { data } = await insightsApi.alerts()
    alerts.value = data.alerts || []
  } catch {
    alerts.value = []
  } finally {
    loadingAlerts.value = false
  }
}

function openAnomaly() {
  showAnomaly.value = true
  loadAlerts()
}

function goHome() {
  sessionStorage.setItem('baby_tracker_skip_night', '1')
  router.push({ name: 'home' })
}

onMounted(() => {
  auth.refreshAgeDays()
})
</script>

<template>
  <div class="night-page min-h-screen bg-warm flex flex-col">
    <header class="px-5 pt-10 pb-4 flex items-start justify-between gap-3">
      <div>
        <div class="text-xs font-bold text-muted tracking-wide">夜间极简</div>
        <div class="text-2xl font-extrabold text-cocoa mt-1">{{ auth.babyName }}</div>
        <div class="text-xs font-semibold text-muted mt-1">{{ auth.memberRole }} · 第 {{ auth.daysSinceBirth }} 天</div>
      </div>
      <ThemeToggle />
    </header>

    <div class="flex-1 px-4 pb-6 grid grid-cols-2 gap-3 content-start">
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

    <div class="px-5 pb-10 safe-bottom">
      <button type="button" class="w-full py-3 text-sm font-bold text-btn-milk-text" @click="goHome">
        回完整首页
      </button>
    </div>

    <FeedingForm v-model:show="showFeeding" @saved="showSuccessToast('已记录')" />
    <DiaperForm v-model:show="showDiaper" @saved="showSuccessToast('已记录')" />
    <PumpForm v-model:show="showPump" @saved="showSuccessToast('已记录')" />
    <TemperatureForm v-model:show="showTemp" @saved="() => { showSuccessToast('体温已记'); loadAlerts() }" />

    <van-popup v-model:show="showAnomaly" position="bottom" round :style="{ maxHeight: '75vh' }">
      <div class="p-5 pb-8 safe-bottom bg-warm">
        <h2 class="text-lg font-bold text-center text-cocoa mb-1">异常与提示</h2>
        <p class="text-xs font-semibold text-muted text-center mb-4">轻提示仅供参考，不替代就医判断</p>

        <van-loading v-if="loadingAlerts" class="flex justify-center py-6" />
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
.night-tile {
  min-height: 9.5rem;
  border-radius: 1.25rem;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: flex-end;
  padding: 1.25rem;
  text-align: left;
}
.night-tile__label {
  font-size: 1.5rem;
  font-weight: 800;
  line-height: 1.2;
}
.night-tile__hint {
  margin-top: 0.35rem;
  font-size: 0.75rem;
  font-weight: 600;
  opacity: 0.75;
}
:deep(.van-loading__spinner) { color: var(--app-cocoa); }
</style>
