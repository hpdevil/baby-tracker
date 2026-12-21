<script setup>
import { ref, onMounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { showSuccessToast } from 'vant'
import { useAuthStore } from '../stores/auth'
import { useFeedingStatus } from '../composables/useFeedingStatus'
import { useFamilySync } from '../composables/useFamilySync'
import { useHomeSnapshot } from '../composables/useHomeSnapshot'
import { useSleepQuick } from '../composables/useSleepQuick'
import { getFeedingGuidance } from '../data/guidance'
import MomentCard from '../components/MomentCard.vue'
import FeedingForm from '../components/FeedingForm.vue'
import DiaperForm from '../components/DiaperForm.vue'
import SpitForm from '../components/SpitForm.vue'
import SolidForm from '../components/SolidForm.vue'

const auth = useAuthStore()
const router = useRouter()
const { status, setLastFeeding } = useFeedingStatus()

const showFeeding = ref(false)
const showDiaper = ref(false)
const showSpit = ref(false)
const showSolid = ref(false)

const {
  loading,
  loadError,
  overview,
  alerts,
  activeSleep,
  vaccineWatches,
  loadSnapshot,
  clearEtag,
} = useHomeSnapshot({ setLastFeeding })

const feedingGuide = ref(getFeedingGuidance(0))

async function refresh({ silent = false, force = false } = {}) {
  auth.refreshAgeDays()
  feedingGuide.value = getFeedingGuidance(auth.daysSinceBirth)
  await loadSnapshot({ silent, force })
}

const {
  busy: sleepBusy,
  pendingUndo,
  onSleepOrAwake,
} = useSleepQuick({
  getActiveSleep: () => activeSleep.value,
  reload: () => refresh({ force: true }),
})

const sleepCanUndo = computed(() => !!pendingUndo.value)

const sleepTileLabel = computed(() => {
  if (sleepCanUndo.value) return '撤销'
  return activeSleep.value ? '醒了' : '睡觉'
})

const sleepTileHint = computed(() => {
  if (sleepCanUndo.value) return '刚才点错了？点这里撤销'
  return activeSleep.value ? '结束这段睡眠并记清醒' : '一键开始睡觉计时'
})

const formOpen = computed(() => showFeeding.value || showDiaper.value || showSpit.value || showSolid.value)

useFamilySync(() => refresh({ silent: true }), { paused: formOpen })

function onNightSaved() {
  clearEtag()
  showSuccessToast('已记录')
  refresh({ force: true })
}

function goHome() {
  sessionStorage.setItem('baby_tracker_skip_simple', '1')
  router.push({ name: 'home' })
}

function goTimeline() {
  router.push({ name: 'timeline' })
}

onMounted(() => refresh({ force: true }))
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

    <div v-if="loadError && !loading" class="px-4 mb-2">
      <p class="text-xs font-bold text-status-alert">暂时连不上服务器，显示可能不是最新</p>
    </div>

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
      <p v-if="activeSleep" class="simple-sleep-hint">正在睡觉 · 点下方「醒了」结束</p>
    </div>
    <van-loading v-else class="flex justify-center py-6" />

    <div class="simple-actions flex-1">
      <button type="button" class="simple-tile btn-action btn-action--milk" @click="showFeeding = true">
        <span class="simple-tile__label">喂奶</span>
        <span class="simple-tile__hint">{{
          auth.allergyBaby ? '亲喂 / 奶粉 / 瓶喂 / 水解' : '亲喂 / 奶粉 / 瓶喂'
        }}</span>
      </button>
      <button type="button" class="simple-tile btn-action btn-action--diaper" @click="showDiaper = true">
        <span class="simple-tile__label">尿布</span>
        <span class="simple-tile__hint">小便 / 大便</span>
      </button>
      <button
        type="button"
        class="simple-tile btn-action btn-action--sleep"
        :disabled="sleepBusy"
        @click="onSleepOrAwake"
      >
        <span class="simple-tile__label">{{ sleepTileLabel }}</span>
        <span class="simple-tile__hint">{{ sleepTileHint }}</span>
      </button>
      <button type="button" class="simple-tile btn-action btn-action--spit" @click="showSpit = true">
        <span class="simple-tile__label">吐奶</span>
        <span class="simple-tile__hint">记录吐出量</span>
      </button>
      <button type="button" class="simple-tile btn-action btn-action--solid" @click="showSolid = true">
        <span class="simple-tile__label">辅食</span>
        <span class="simple-tile__hint">泥 / 碎 / 新食物</span>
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

    <FeedingForm v-model:show="showFeeding" simple @saved="onNightSaved" />
    <DiaperForm v-model:show="showDiaper" @saved="onNightSaved" />
    <SpitForm v-model:show="showSpit" @saved="onNightSaved" />
    <SolidForm v-model:show="showSolid" @saved="onNightSaved" />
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
.simple-sleep-hint {
  margin: 0.5rem 0 0;
  font-size: 0.8125rem;
  font-weight: 700;
  color: var(--app-btn-sleep-text);
  text-align: center;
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
.simple-tile:disabled {
  opacity: 0.65;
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
