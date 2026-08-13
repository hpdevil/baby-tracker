<script setup>
import { computed } from 'vue'
import { useAuthStore } from '../stores/auth'
import { compareFeedingToday, compareSleepToday, tempStatus } from '../data/guidance'

const props = defineProps({
  overview: {
    type: Object,
    default: () => ({
      feedingTotalMl: 0,
      poopCount: 0,
      sleepMinutes: 0,
      estimatedSleepMinutes: null,
      lastTemp: null,
    }),
  },
})

const auth = useAuthStore()

const displaySleepMinutes = computed(() => {
  if (props.overview.estimatedSleepMinutes != null) return props.overview.estimatedSleepMinutes
  return props.overview.sleepMinutes || 0
})

const sleepIsEstimated = computed(() => props.overview.estimatedSleepMinutes != null)

const feedingCompare = computed(() => compareFeedingToday(props.overview.feedingTotalMl, auth.daysSinceBirth))
const sleepCompare = computed(() => compareSleepToday(displaySleepMinutes.value, auth.daysSinceBirth))
const tempInfo = computed(() => tempStatus(props.overview.lastTemp))

function formatSleep(minutes) {
  if (!minutes) return '0h'
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h ? `${h}h${m ? m + 'm' : ''}` : `${m}m`
}
</script>

<template>
  <div class="overview-grid">
    <div class="overview-card overview-card--milk">
      <div class="overview-card__value tabular-nums">{{ overview.feedingTotalMl }}</div>
      <div class="overview-card__label">喂奶 ml</div>
      <div class="overview-card__hint" :class="`overview-card__hint--${feedingCompare.level}`">
        {{ feedingCompare.text }}
      </div>
    </div>
    <div class="overview-card overview-card--diaper">
      <div class="overview-card__value tabular-nums">{{ overview.poopCount }}</div>
      <div class="overview-card__label">臭臭 次</div>
      <div class="overview-card__hint overview-card__hint--neutral">今日大便</div>
    </div>
    <div class="overview-card overview-card--sleep">
      <div class="overview-card__value tabular-nums">{{ formatSleep(displaySleepMinutes) }}</div>
      <div class="overview-card__label">{{ sleepIsEstimated ? '睡眠(估)' : '睡眠' }}</div>
      <div class="overview-card__hint" :class="`overview-card__hint--${sleepCompare.level}`">
        <template v-if="sleepIsEstimated && overview.sleepMinutes">
          {{ sleepCompare.text }} · 手记 {{ formatSleep(overview.sleepMinutes) }}
        </template>
        <template v-else>
          {{ sleepCompare.text }}
        </template>
      </div>
    </div>
    <div class="overview-card overview-card--temp">
      <div class="overview-card__value tabular-nums">
        {{ overview.lastTemp != null ? overview.lastTemp + '°' : '—' }}
      </div>
      <div class="overview-card__label">最近体温</div>
      <div
        v-if="tempInfo"
        class="overview-card__hint"
        :class="`overview-card__hint--${tempInfo.color === 'safe' ? 'safe' : tempInfo.color === 'warn' ? 'warn' : 'alert'}`"
      >
        {{ tempInfo.label }}
      </div>
      <div v-else class="overview-card__hint overview-card__hint--neutral">今日未测</div>
    </div>
  </div>
</template>
