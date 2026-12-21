import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import dayjs from 'dayjs'
import { showFailToast, showSuccessToast, showConfirmDialog } from 'vant'
import { useAuthStore } from '../stores/auth'
import { vaccinesApi } from '../api'
import {
  getFeedingGuidance,
  getSolidGuidance,
  getSleepGuidance,
  getTempGuidance,
  getDiaperGuidance,
  getGrowthGuidance,
  getCatchupGuidance,
  getShotDayGuidance,
} from '../data/guidance'
import {
  VACCINE_SOURCE,
  listNipForPrefs,
  listOptionalEnriched,
  pickNextVaccine,
  statusLabel,
  delayHint,
} from '../data/vaccines'

export function useTipsPage() {
  const auth = useAuthStore()
  const router = useRouter()

  const loading = ref(true)
  const records = ref({})
  const jePath = ref('live')
  const hepaPath = ref('live')
  const showOptional = ref(false)
  const openRefKey = ref('feeding')
  const savingKey = ref('')
  const showCalendar = ref(false)
  const calendarDate = ref(dayjs().format('YYYY-MM-DD'))
  const pendingItem = ref(null)

  const ageDays = computed(() => auth.daysSinceBirth)

  const nipList = computed(() =>
    listNipForPrefs(ageDays.value, { jePath: jePath.value, hepaPath: hepaPath.value })
  )

  const optionalList = computed(() => listOptionalEnriched(ageDays.value))

  const nextShot = computed(() => pickNextVaccine(nipList.value, records.value))

  const doneCount = computed(
    () => nipList.value.filter((v) => records.value[v.key]?.given).length
  )

  const calendarMin = computed(() => {
    if (auth.birthDate) return new Date(dayjs(auth.birthDate).format('YYYY-MM-DD'))
    return new Date(dayjs().subtract(6, 'year').format('YYYY-MM-DD'))
  })
  const calendarMax = computed(() => new Date(dayjs().format('YYYY-MM-DD')))

  function givenDateText(key) {
    const d = records.value[key]?.givenDate
    return d ? dayjs(d).format('YYYY年M月D日') : ''
  }

  const refCards = computed(() => {
    const feeding = getFeedingGuidance(ageDays.value)
    const solid = getSolidGuidance(ageDays.value)
    const sleep = getSleepGuidance(ageDays.value)
    const temp = getTempGuidance()
    const diaper = getDiaperGuidance(ageDays.value)
    const growth = getGrowthGuidance(ageDays.value)
    const catchup = getCatchupGuidance()
    const shotDay = getShotDayGuidance()
    return [
      {
        key: 'feeding',
        title: '喂养量与间隔',
        summary: feeding.hint,
        source: 'WHO 按需 · AAP',
        bullets: [
          `间隔建议：${feeding.interval}`,
          `每次参考：${feeding.perFeed}`,
          `日总量参考：${feeding.dailyMlMin}–${feeding.dailyMlMax} ml`,
          feeding.detail,
        ],
      },
      {
        key: 'solid',
        title: '辅食起步',
        summary: solid.hint,
        source: 'WHO 辅食 · 家庭备忘',
        bullets: [...solid.points, solid.detail],
      },
      {
        key: 'sleep',
        title: '睡眠与安全睡姿',
        summary: sleep.hint,
        source: 'AAP 安全睡眠',
        bullets: [
          `推荐睡姿：${sleep.position}`,
          `清醒间隔：${sleep.wakeWindow}`,
          `全天睡眠：${sleep.totalHours}`,
          sleep.detail,
        ],
      },
      {
        key: 'temp',
        title: '体温怎么看',
        summary: temp.hint,
        source: '国内儿科常用（腋温）',
        bullets: [`正常：${temp.normal}`, `发热：${temp.fever}`, temp.detail],
      },
      {
        key: 'diaper',
        title: '排便大概怎样',
        summary: diaper.hint,
        source: '新生儿保健共识',
        bullets: [diaper.detail],
      },
      {
        key: 'growth',
        title: '生长曲线怎么读',
        summary: growth.hint,
        source: growth.source,
        bullets: growth.bullets.concat([growth.detail, '可在「统计」页对照自家体重、身长。']),
      },
      {
        key: 'catchup',
        title: '疫苗补种原则',
        summary: catchup.hint,
        source: catchup.source,
        bullets: catchup.bullets.concat([catchup.detail]),
      },
      {
        key: 'shotday',
        title: '接种当天注意',
        summary: shotDay.hint,
        source: shotDay.source,
        bullets: shotDay.bullets.concat([shotDay.detail]),
      },
    ]
  })

  function isGiven(key) {
    return !!records.value[key]?.given
  }

  function labelFor(item) {
    return statusLabel(item, isGiven(item.key))
  }

  function hintFor(item) {
    return delayHint(item, isGiven(item.key))
  }

  function applyPayload(data) {
    records.value = data.records || {}
    jePath.value = data.prefs?.jePath === 'inact' ? 'inact' : 'live'
    hepaPath.value = data.prefs?.hepaPath === 'inact' ? 'inact' : 'live'
  }

  async function loadVaccines() {
    loading.value = true
    try {
      const { data } = await vaccinesApi.get()
      applyPayload(data)
    } catch (err) {
      showFailToast(err.message || '加载疫苗记录失败')
    } finally {
      loading.value = false
    }
  }

  async function setPath(kind, value) {
    try {
      const body = kind === 'je' ? { jePath: value } : { hepaPath: value }
      const { data } = await vaccinesApi.setPrefs(body)
      applyPayload(data)
    } catch (err) {
      showFailToast(err.message || '保存失败')
    }
  }

  async function onMarkClick(item) {
    if (savingKey.value) return
    openCalendar(item)
  }

  async function clearGiven(item) {
    if (savingKey.value || !isGiven(item.key)) return
    try {
      await showConfirmDialog({
        title: '清除已打标记？',
        message: '清除后首页「此刻」观察提示也会去掉。',
        confirmButtonText: '清除',
        confirmButtonColor: '#c45c5c',
      })
    } catch {
      return
    }
    await saveGiven(item, false, null)
  }

  function openCalendar(item) {
    pendingItem.value = item
    calendarDate.value = records.value[item.key]?.givenDate || dayjs().format('YYYY-MM-DD')
    showCalendar.value = true
  }

  async function onCalendarConfirm(value) {
    const item = pendingItem.value
    showCalendar.value = false
    if (!item) return
    const date = dayjs(Array.isArray(value) ? value[0] : value).format('YYYY-MM-DD')
    await saveGiven(item, true, date)
    pendingItem.value = null
  }

  async function saveGiven(item, given, givenDate) {
    savingKey.value = item.key
    try {
      const payload = { given }
      if (given) payload.givenDate = givenDate || dayjs().format('YYYY-MM-DD')
      const { data } = await vaccinesApi.setGiven(item.key, payload)
      applyPayload(data)
      showSuccessToast(given ? `已记 ${payload.givenDate}` : '已取消标记')
    } catch (err) {
      showFailToast(err.message || '保存失败')
    } finally {
      savingKey.value = ''
    }
  }

  function toggleCard(key) {
    openRefKey.value = openRefKey.value === key ? '' : key
  }

  onMounted(async () => {
    auth.refreshAgeDays()
    await loadVaccines()
  })

  return {
    auth,
    router,
    loading,
    records,
    jePath,
    hepaPath,
    showOptional,
    openRefKey,
    savingKey,
    showCalendar,
    calendarDate,
    pendingItem,
    ageDays,
    nipList,
    optionalList,
    nextShot,
    doneCount,
    calendarMin,
    calendarMax,
    givenDateText,
    refCards,
    isGiven,
    labelFor,
    hintFor,
    applyPayload,
    loadVaccines,
    setPath,
    onMarkClick,
    clearGiven,
    openCalendar,
    onCalendarConfirm,
    saveGiven,
    toggleCard,
    VACCINE_SOURCE,
  }
}
