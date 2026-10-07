<script setup>
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import dayjs from 'dayjs'
import { showConfirmDialog, showFailToast, showSuccessToast } from 'vant'
import { allergyPlanApi, dietApi } from '../api'
import { useAuthStore } from '../stores/auth'
import { SYMPTOM_KEYS, localYmd, buildPhaseDayChart, p3HintForDate, buildScheduleFromStart, buildScheduleFromEnds } from '../lib/allergyPlan'
import { parseLocalDateTime } from '../lib/recordTimestamp'
import PageHeader from '../components/PageHeader.vue'
import DietForm from '../components/DietForm.vue'
import MilkSymptomLog from '../components/MilkSymptomLog.vue'

const auth = useAuthStore()

const showHelp = ref(false)
const loading = ref(true)
const bundle = ref(null)
const openKey = ref('')
const photoUrls = ref({})

const planStartDraft = ref(localYmd())
const p1EndDraft = ref('')
const p2EndDraft = ref('')
const p3EndDraft = ref('')
const showScheduleEdit = ref(false)
const savingSchedule = ref(false)

const viewDate = ref(dayjs().format('YYYY-MM-DD'))
const dayItems = ref([])
const dietLoading = ref(false)
const showDietForm = ref(false)
const editDiet = ref(null)
const recentFoods = ref([])
const presetFood = ref('')

const showSymptomForm = ref(false)
const symptomForm = ref({
  key: 'blood_stool',
  at: dayjs().format('YYYY-MM-DDTHH:mm'),
  note: '',
  photoBase64: '',
})
const symptomSubmitting = ref(false)

const active = computed(() => !!bundle.value?.active)
const today = computed(() => bundle.value?.today || null)
const plan = computed(() => bundle.value?.plan || null)
const cards = computed(() => today.value?.cards || [])
const symptomLogs = computed(() => bundle.value?.symptomLogs || [])
const phaseKey = computed(() => today.value?.phaseKey || 'none')

const todayStr = computed(() => dayjs().format('YYYY-MM-DD'))
const isToday = computed(() => viewDate.value === todayStr.value)
const dayTitle = computed(() => {
  if (isToday.value) return '今天'
  if (viewDate.value === dayjs().subtract(1, 'day').format('YYYY-MM-DD')) return '昨天'
  return dayjs(viewDate.value).format('M月D日')
})

const newFood = ref('')
const breastDate = ref(dayjs().format('YYYY-MM-DD'))
const breastFeeds = ref(1)
const breastMl = ref('')

const breastDays = computed(() => bundle.value?.breastDays || [])
const showManualBreast = ref(false)
const p3Start = computed(() => (today.value?.cards || []).find((c) => c.key === 'p3')?.start || '')
const breastHint = computed(() => {
  if (today.value?.p3?.held && breastDate.value === (today.value?.today || '')) return today.value.p3.label
  return p3HintForDate(p3Start.value, breastDate.value)?.label || today.value?.p3?.label || ''
})

function breastTargetMark(date, feeds) {
  const target = p3HintForDate(p3Start.value, date)?.breastTarget
  if (target == null) return ''
  return feeds >= target ? ' · 已到当天目标' : ` · 当天目标 ${target} 顿`
}

const avoidedLabels = computed(() => today.value?.avoided || [])

function chartFor(card) {
  if (!card?.start || !card?.end) return { days: [], ok: 0, alert: 0 }
  const logs = (symptomLogs.value || []).filter((log) => {
    const d = String(log.at || '').slice(0, 10)
    return d >= card.start && d <= card.end
  })
  return buildPhaseDayChart(card.start, card.end, today.value?.today || localYmd(), logs)
}

function logsIn(card) {
  if (!card?.start) return []
  return (symptomLogs.value || []).filter((log) => {
    const d = String(log.at || '').slice(0, 10)
    if (card.end) return d >= card.start && d <= card.end
    return d >= card.start
  })
}

function cardClass(card) {
  return {
    'milk-card': true,
    'is-current': card.status === 'current',
    'is-past': card.status === 'past',
    'is-upcoming': card.status === 'upcoming',
    'is-open': openKey.value === card.key,
  }
}

function canAct(card) {
  return card?.status === 'current'
}

function canLog(card) {
  return card?.status === 'current' || card?.status === 'past'
}

function statusText(status) {
  if (status === 'current') return '进行中'
  if (status === 'past') return '已过'
  return '未到'
}

function toggleCard(key) {
  openKey.value = openKey.value === key ? '' : key
}

async function loadPlan() {
  loading.value = true
  try {
    const { data } = await allergyPlanApi.get()
    bundle.value = data
    if (data?.plan?.planStart) fillScheduleDrafts(data)
    const cur = data?.today?.phaseKey
    if (cur && cur !== 'none') openKey.value = cur
  } catch (err) {
    showFailToast(err.message || '加载失败')
    bundle.value = null
  } finally {
    loading.value = false
  }
}

async function activate() {
  try {
    await showConfirmDialog({
      title: '启用转奶计划？',
      message: `从 ${planStartDraft.value} 起自动排期（巩固→忌口→渐进母乳→激发）。将清空旧的妈妈饮食记录。`,
      confirmButtonText: '启用',
    })
  } catch {
    return
  }
  try {
    const { data } = await allergyPlanApi.activate({ planStart: planStartDraft.value })
    bundle.value = data
    openKey.value = data.today?.phaseKey || 'p1'
    showSuccessToast('已启用')
    loadDiet()
  } catch (err) {
    showFailToast(err.message || '启用失败')
  }
}

function fillScheduleDrafts(data = bundle.value) {
  const dates = data?.today?.dates || data?.plan?.phaseDates
  const start = dates?.planStart || data?.plan?.planStart || localYmd()
  planStartDraft.value = start
  p1EndDraft.value = dates?.p1?.end || ''
  p2EndDraft.value = dates?.p2?.end || ''
  p3EndDraft.value = dates?.p3?.end || ''
}

const schedulePreview = computed(() =>
  buildScheduleFromEnds(
    {
      planStart: planStartDraft.value,
      p1End: p1EndDraft.value,
      p2End: p2EndDraft.value,
      p3End: p3EndDraft.value,
    },
    (bundle.value?.foods || []).length
  )
)

function openScheduleEdit() {
  fillScheduleDrafts()
  showScheduleEdit.value = true
}

function applyDefaultSchedule() {
  const dates = buildScheduleFromStart(planStartDraft.value, (bundle.value?.foods || []).length)
  p1EndDraft.value = dates.p1.end
  p2EndDraft.value = dates.p2.end
  p3EndDraft.value = dates.p3.end
}

async function saveSchedule() {
  if (schedulePreview.value?.error) {
    showFailToast(schedulePreview.value.error)
    return
  }
  savingSchedule.value = true
  try {
    const { data } = await allergyPlanApi.update({
      planStart: planStartDraft.value,
      p1End: p1EndDraft.value,
      p2End: p2EndDraft.value,
      p3End: p3EndDraft.value,
    })
    bundle.value = data
    showScheduleEdit.value = false
    openKey.value = data.today?.phaseKey || openKey.value
    showSuccessToast('排期已更新')
  } catch (err) {
    showFailToast(err.response?.data?.error || err.message || '保存失败')
  } finally {
    savingSchedule.value = false
  }
}

async function onResume() {
  try {
    const { data } = await allergyPlanApi.resume()
    bundle.value = data
    showSuccessToast('已恢复加顿')
  } catch (err) {
    showFailToast(err.message || '操作失败')
  }
}

async function saveBreastDay() {
  try {
    const { data } = await allergyPlanApi.breastDay({
      date: breastDate.value,
      feeds: breastFeeds.value,
      ml: breastMl.value === '' ? null : breastMl.value,
    })
    bundle.value = data
    showSuccessToast('已补记')
  } catch (err) {
    showFailToast(err.message || '保存失败')
  }
}

function fillBreastForm(date) {
  const hit = (bundle.value?.breastDays || []).find((d) => d.date === date)
  if (!hit) return
  breastFeeds.value = hit.feeds
  breastMl.value = hit.ml == null ? '' : String(hit.ml)
}

async function addP4Food() {
  const name = newFood.value.trim()
  if (!name) {
    showFailToast('请填写食物名')
    return
  }
  try {
    const { data } = await allergyPlanApi.addP4Food(name)
    bundle.value = data
    newFood.value = ''
    showSuccessToast('已加入激发清单')
  } catch (err) {
    showFailToast(err.message || '添加失败')
  }
}

async function onP4Day() {
  try {
    const { data } = await allergyPlanApi.p4Advance({})
    bundle.value = data
    showSuccessToast(data.p4Done ? '激发轮次已完成' : '已记观察日')
  } catch (err) {
    showFailToast(err.message || '操作失败')
  }
}

async function onP4Pass() {
  try {
    await showConfirmDialog({
      title: '这类没异常？',
      message: '将结束当前食物的观察，进入下一种。不是记异常。',
      confirmButtonText: '没异常，下一项',
    })
  } catch {
    return
  }
  try {
    const { data } = await allergyPlanApi.p4Advance({ pass: true })
    bundle.value = data
    showSuccessToast(data.p4Done ? '激发已完成' : '已进入下一种')
  } catch (err) {
    showFailToast(err.message || '操作失败')
  }
}

function openSymptomForm(phaseKey = 'p1') {
  symptomForm.value = {
    key: 'blood_stool',
    at: dayjs().format('YYYY-MM-DDTHH:mm'),
    note: '',
    photoBase64: '',
    phaseKey,
  }
  showSymptomForm.value = true
}

async function fileToJpegDataUrl(file) {
  const bitmap = await createImageBitmap(file)
  const max = 1280
  let { width, height } = bitmap
  if (width > max || height > max) {
    const scale = max / Math.max(width, height)
    width = Math.round(width * scale)
    height = Math.round(height * scale)
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height)
  bitmap.close?.()
  return canvas.toDataURL('image/jpeg', 0.82)
}

function onPickPhoto(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (!file) return
  fileToJpegDataUrl(file)
    .then((url) => {
      symptomForm.value.photoBase64 = url
    })
    .catch(() => showFailToast('照片处理失败'))
}

async function submitSymptomDetail() {
  symptomSubmitting.value = true
  try {
    const at = parseLocalDateTime(symptomForm.value.at)
    if (!at.isValid()) {
      showFailToast('请填写有效时间')
      return
    }
    const { data } = await allergyPlanApi.symptomDetail({
      key: symptomForm.value.key,
      at: at.format('YYYY-MM-DD HH:mm:ss'),
      note: symptomForm.value.note,
      photoBase64: symptomForm.value.photoBase64 || undefined,
      phaseKey: symptomForm.value.phaseKey || 'p1',
    })
    bundle.value = data
    showSymptomForm.value = false
    showSuccessToast('已记录异常')
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    symptomSubmitting.value = false
  }
}

function photoSrc(filename) {
  return photoUrls.value[filename] || ''
}

async function loadSymptomPhotos(logs) {
  for (const log of logs || []) {
    const name = log.photoFilename
    if (!name || photoUrls.value[name]) continue
    try {
      const { data } = await allergyPlanApi.symptomPhotoBlob(name)
      photoUrls.value = {
        ...photoUrls.value,
        [name]: URL.createObjectURL(data),
      }
    } catch {
      /* ignore */
    }
  }
}

watch(
  symptomLogs,
  (logs) => {
    loadSymptomPhotos(logs)
  },
  { immediate: true }
)

async function loadDiet() {
  dietLoading.value = true
  try {
    const { data } = await dietApi.listByDate(viewDate.value)
    dayItems.value = data.items || []
  } catch {
    dayItems.value = []
  } finally {
    dietLoading.value = false
  }
}

async function loadRecent() {
  try {
    const { data } = await dietApi.recentFoods(16)
    const list = data.foods || []
    recentFoods.value = list.map((x) => (typeof x === 'string' ? x : x?.food)).filter(Boolean)
  } catch {
    recentFoods.value = []
  }
}

function shiftDay(delta) {
  const next = dayjs(viewDate.value).add(delta, 'day')
  if (next.isAfter(dayjs(), 'day')) return
  viewDate.value = next.format('YYYY-MM-DD')
}

function openCreateDiet(food = '') {
  editDiet.value = null
  presetFood.value = typeof food === 'string' ? food : ''
  showDietForm.value = true
}

async function openEditDiet(item) {
  editDiet.value = item
  presetFood.value = ''
  await nextTick()
  showDietForm.value = true
}

async function removeDiet(item) {
  try {
    await showConfirmDialog({ title: '删除？', confirmButtonText: '删除', confirmButtonColor: '#c45c5c' })
  } catch {
    return
  }
  try {
    await dietApi.remove(item.id)
    loadDiet()
  } catch (err) {
    showFailToast(err.message || '删除失败')
  }
}

function formatAmount(item) {
  if (item.amount == null || item.amount === '') return ''
  return `${item.amount}${item.unit || ''}`
}

function onDietSaved() {
  showDietForm.value = false
  loadDiet()
  loadRecent()
}

watch(showDietForm, (v) => {
  if (!v) editDiet.value = null
})

watch(viewDate, loadDiet)
onMounted(async () => {
  auth.refreshAgeDays()
  await loadPlan()
  await Promise.all([loadDiet(), loadRecent()])
})
</script>

<template>
  <div class="pb-10 milk-plan">
    <PageHeader title="转奶" />

    <van-loading v-if="loading" class="flex justify-center py-12" />

    <div v-else-if="!auth.allergyBaby" class="px-4 md:px-6 space-y-4">
      <section class="card px-4 py-5">
        <h3 class="text-base font-extrabold text-cocoa">转奶功能未开启</h3>
        <p class="text-sm font-semibold text-muted mt-2 leading-relaxed">
          这是过敏宝宝用的排期工具。请在首页 → 设置 →「过敏宝宝」打开后使用。
        </p>
        <van-button type="primary" block round class="!mt-4 !h-11 !font-bold" @click="$router.push('/')">
          回首页
        </van-button>
      </section>
    </div>

    <div v-else class="px-4 md:px-6 space-y-4">
      <section class="card px-4 py-3">
        <button type="button" class="w-full flex items-center justify-between text-left" @click="showHelp = !showHelp">
          <span class="text-sm font-extrabold text-cocoa">怎么用</span>
          <span class="text-xs font-bold text-btn-milk-text">{{ showHelp ? '收起' : '展开' }}</span>
        </button>
        <div v-if="showHelp" class="mt-2 space-y-2 text-xs font-semibold text-muted leading-relaxed">
          <p>选一个开始日并启用。后面各阶段日期会按医嘱表自动排好，不用自己算。启用后仍可点「调整排期」改各阶段长短，或把今天改到某一阶段。</p>
          <p>五张卡片：进行中最清楚，已过和未到会淡一点。点开可看说明；进行中和已过都能补记饮食、母乳量和异常。</p>
          <p>格子图：绿色是那天没记异常，红色是有异常，金色是今天。</p>
          <p>第一、三阶段可记便血、湿疹加重、腹泻，可写说明、传照片。</p>
          <p>第三阶段展开后，选哪一天，填母乳顿数，毫升选填，点「记下这天的量」。同一天再记会覆盖。</p>
          <p>激发阶段自己填食物。没异常点「下一项」；有便血、湿疹或腹泻，点红色「有异常」，会记下并跳过这类。</p>
          <p>早上约 8 点会按阶段推 Bark（进入新阶段、该加顿、激发观察日）。可在设置 → Bark 通知里开关。</p>
          <p>只是家里备忘，不能代替医生。</p>
        </div>
      </section>
      <!-- 启用 -->
      <section v-if="!active" class="card px-4 py-5">
        <h3 class="text-base font-extrabold text-cocoa">深度水解 → 母乳排期</h3>
        <p class="text-sm font-semibold text-muted mt-2 leading-relaxed">
          只需选择<strong>计划开始日</strong>，后续阶段按医嘱表自动排开。启用时会清空旧的妈妈饮食记录。
        </p>
        <label class="block mt-4 text-xs font-bold text-muted">
          开始日期
          <input
            v-model="planStartDraft"
            type="date"
            class="milk-date mt-1"
          />
        </label>
        <van-button type="primary" block round class="!mt-4 !h-11 !font-bold" @click="activate">
          启用计划
        </van-button>
        <p class="text-[11px] font-semibold text-muted mt-3">{{ bundle?.disclaimer }}</p>
      </section>

      <template v-else>
          <div class="flex items-center justify-between gap-2 px-1">
          <div class="min-w-0">
            <div class="text-[11px] font-bold text-muted">计划自 {{ plan?.planStart }} 起</div>
            <div class="text-sm font-extrabold text-cocoa mt-0.5">{{ today?.headline }}</div>
          </div>
          <button type="button" class="text-xs font-bold text-btn-milk-text shrink-0" @click="openScheduleEdit">
            调整排期
          </button>
        </div>

        <p v-if="today?.paused && today?.phaseKey === 'p3'" class="card px-4 py-3 text-xs font-bold text-status-warn">
          已因异常暂停加顿
          <button type="button" class="ml-2 underline text-btn-milk-text" @click="onResume">恢复</button>
        </p>

        <!-- 阶段卡片 -->
        <article
          v-for="card in cards"
          :key="card.key"
          :class="cardClass(card)"
        >
          <button type="button" class="milk-card__head" @click="toggleCard(card.key)">
            <div class="min-w-0 text-left">
              <div class="milk-card__status">{{ statusText(card.status) }} · {{ card.dateLabel }}</div>
              <div class="milk-card__title">{{ card.title }}</div>
              <div class="milk-card__summary">{{ card.core }}</div>
            </div>
            <span class="milk-card__chev">{{ openKey === card.key ? '收起' : '展开' }}</span>
          </button>

          <div v-if="chartFor(card).days.length" class="phase-chart">
            <span
              v-for="d in chartFor(card).days"
              :key="d.ymd"
              class="phase-chart__day"
              :class="'is-' + d.status"
              :title="d.title"
            >{{ d.label }}</span>
            <p class="phase-chart__sum">
              <template v-if="chartFor(card).alert">异常 {{ chartFor(card).alert }} 天 · </template>
              正常 {{ chartFor(card).ok }} 天
              <span class="phase-chart__legend">绿=正常 红=异常 金=今天</span>
            </p>
          </div>

          <div v-if="openKey === card.key" class="milk-card__body">
            <p class="milk-block__label">这一阶段</p>
            <ul class="milk-card__points">
              <li v-for="(line, i) in card.points" :key="i">{{ line }}</li>
            </ul>
            <p v-if="!canLog(card)" class="text-[11px] font-semibold text-muted mt-2">
              尚未开始，仅可查看说明
            </p>
            <p v-else-if="!canAct(card)" class="text-[11px] font-semibold text-muted mt-2">
              已过阶段，仍可补记
            </p>

            <!-- P2 饮食 -->
            <div v-if="card.key === 'p2'" class="milk-diet mt-4">
              <div class="flex items-center justify-between">
                <h5 class="text-sm font-extrabold text-cocoa">妈妈饮食</h5>
                <button
                  v-if="canLog(card)"
                  type="button"
                  class="text-xs font-bold text-btn-milk-text"
                  @click="openCreateDiet()"
                >
                  + 记一笔
                </button>
              </div>
              <template>
                <div class="flex items-center justify-between mt-2 mb-2">
                  <button type="button" class="text-xs font-bold text-muted px-2" @click="shiftDay(-1)">‹</button>
                  <span class="text-sm font-bold">{{ dayTitle }}</span>
                  <button type="button" class="text-xs font-bold text-muted px-2" :disabled="isToday" @click="shiftDay(1)">›</button>
                </div>
                <div v-if="canLog(card) && recentFoods.length" class="flex flex-wrap gap-1.5 mb-2">
                  <button
                    v-for="f in recentFoods"
                    :key="f"
                    type="button"
                    class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-surface border border-border-soft"
                    @click="openCreateDiet(f)"
                  >
                    {{ f }}
                  </button>
                </div>
                <van-loading v-if="dietLoading" class="py-3" />
                <p v-else-if="!dayItems.length" class="text-xs font-semibold text-muted py-2">暂无记录</p>
                <ul v-else class="space-y-2">
                  <li v-for="item in dayItems" :key="item.id" class="flex gap-2 items-center py-1.5 border-b border-border-soft/60">
                    <button
                      type="button"
                      class="flex-1 text-left text-sm font-bold"
                      :disabled="!canLog(card)"
                      @click="canLog(card) && openEditDiet(item)"
                    >
                      <span class="text-muted text-xs tabular-nums">{{ dayjs(item.timestamp).format('HH:mm') }}</span>
                      {{ item.food }}
                      <span v-if="formatAmount(item)" class="text-xs text-muted font-semibold">{{ formatAmount(item) }}</span>
                    </button>
                    <button
                      v-if="canLog(card)"
                      type="button"
                      class="text-[11px] font-bold text-status-warn"
                      @click="removeDiet(item)"
                    >
                      删
                    </button>
                  </li>
                </ul>
              </template>
            </div>

            <!-- P1 / P3 异常 -->
            <div v-if="card.key === 'p1' || card.key === 'p3'" class="mt-4 space-y-3">
              <div v-if="card.key === 'p3'" class="space-y-2">
                <p class="milk-block__label">引入的母乳（按亲喂自动汇总）</p>
                <p class="text-xs font-semibold text-muted leading-relaxed">
                  在首页记「母乳亲喂」后这里会自动出顿数；毫升按时长估算（有填实测用量则用实测）。
                </p>
                <p v-if="breastHint" class="text-xs font-bold text-btn-milk-text">{{ breastHint }}</p>
                <ul v-if="breastDays.length" class="space-y-1">
                  <li v-for="d in breastDays" :key="d.date" class="text-xs font-semibold text-ink">
                    {{ dayjs(d.date).format('M月D日') }} · {{ d.feeds }} 顿
                    <span v-if="d.ml != null"> · {{ d.ml }} ml</span>
                    <span v-if="d.estimated" class="text-muted">（估）</span>
                    <span v-if="!d.fromFeeding" class="text-muted">（手记）</span>
                    <span class="text-muted">{{ breastTargetMark(d.date, d.feeds) }}</span>
                  </li>
                </ul>
                <p v-else class="text-xs font-semibold text-muted py-1">暂无亲喂记录</p>
                <template v-if="canLog(card)">
                  <button
                    type="button"
                    class="text-[11px] font-bold text-btn-milk-text underline"
                    @click="showManualBreast = !showManualBreast"
                  >
                    {{ showManualBreast ? '收起补记' : '没有亲喂记录时补记一天' }}
                  </button>
                  <div v-if="showManualBreast" class="space-y-2 pt-1">
                    <div class="grid grid-cols-[minmax(0,1fr)_4.2rem_5rem] gap-2">
                      <label class="min-w-0">
                        <span class="text-[11px] font-semibold text-muted">哪一天</span>
                        <input v-model="breastDate" type="date" class="milk-date w-full" @change="fillBreastForm(breastDate)" />
                      </label>
                      <label>
                        <span class="text-[11px] font-semibold text-muted">顿</span>
                        <input v-model.number="breastFeeds" type="number" min="0" max="12" class="milk-num" />
                      </label>
                      <label>
                        <span class="text-[11px] font-semibold text-muted">毫升</span>
                        <input v-model="breastMl" type="number" min="0" placeholder="选填" class="milk-num" />
                      </label>
                    </div>
                    <van-button size="small" round type="primary" class="!font-bold" @click="saveBreastDay">
                      补记这天
                    </van-button>
                  </div>
                </template>
              </div>
              <van-button
                v-if="canLog(card)"
                size="small"
                round
                type="primary"
                class="!font-bold"
                @click="openSymptomForm(card.key)"
              >
                记录异常（便血 / 湿疹 / 腹泻）
              </van-button>
              <div v-if="logsIn(card).length" class="milk-logs">
                <p class="milk-block__label">已记异常</p>
                <MilkSymptomLog
                  v-for="log in logsIn(card)"
                  :key="log.id"
                  :log="log"
                  :src="photoSrc(log.photoFilename)"
                />
              </div>
            </div>

            <!-- P4 -->
            <div v-if="card.key === 'p4'" class="mt-4 space-y-2">
              <p class="text-[11px] font-semibold text-muted">一次一种。没异常就点「下一项」；有便血、湿疹或腹泻，点下面红色按钮。</p>
              <div v-if="canAct(card)" class="flex gap-2">
                <input
                  v-model="newFood"
                  type="text"
                  maxlength="40"
                  placeholder="例如：蛋黄"
                  class="min-w-0 flex-1 rounded-xl border border-border-soft px-3 py-2 text-sm"
                  @keyup.enter="addP4Food"
                />
                <button type="button" class="text-xs font-bold text-btn-milk-text shrink-0" @click="addP4Food">添加</button>
              </div>
              <p v-if="today?.p4" class="text-sm font-bold text-btn-milk-text">{{ today.p4.label }}</p>
              <p v-if="today?.p4?.foods?.length" class="text-[11px] font-semibold text-muted">
                清单：{{ today.p4.foods.join('、') }}
              </p>
              <p v-if="avoidedLabels.length" class="text-[11px] font-semibold text-status-warn">
                因异常需忌口：{{ avoidedLabels.join('、') }}
              </p>
              <div v-if="canAct(card) && today?.p4?.food" class="flex flex-col gap-2">
                <van-button size="small" round type="primary" class="!font-bold" @click="onP4Pass">
                  没异常，下一项
                </van-button>
                <van-button size="small" round class="!font-bold" color="#c45c5c" @click="openSymptomForm('p4')">
                  有异常（便血 / 湿疹 / 腹泻）
                </van-button>
              </div>
              <div v-if="logsIn(card).length" class="milk-logs">
                <p class="milk-block__label">已记异常</p>
                <MilkSymptomLog
                  v-for="log in logsIn(card)"
                  :key="log.id"
                  :log="log"
                  :src="photoSrc(log.photoFilename)"
                />
              </div>
            </div>
          </div>
        </article>

        <p class="text-[11px] font-semibold text-muted leading-relaxed px-1">
          {{ bundle?.disclaimer }}
        </p>
      </template>
    </div>

    <van-popup v-model:show="showScheduleEdit" position="bottom" round>
      <div class="px-4 pt-4 pb-8">
        <h3 class="text-base font-extrabold text-cocoa mb-2">调整排期</h3>
        <p class="text-xs font-semibold text-muted mb-3 leading-relaxed">
          改各阶段结束日就能拉长、缩短或跳到某一阶段。下一阶段会紧接上一阶段的次日。已记的异常和饮食不会删。
        </p>
        <label class="block text-xs font-bold text-muted">
          计划开始日
          <input v-model="planStartDraft" type="date" class="milk-date" />
        </label>
        <label class="block text-xs font-bold text-muted mt-3">
          巩固结束（第一阶段）
          <input v-model="p1EndDraft" type="date" class="milk-date" />
        </label>
        <label class="block text-xs font-bold text-muted mt-3">
          忌口结束（第二阶段）
          <input v-model="p2EndDraft" type="date" class="milk-date" />
        </label>
        <label class="block text-xs font-bold text-muted mt-3">
          渐进母乳结束（第三阶段）
          <input v-model="p3EndDraft" type="date" class="milk-date" />
        </label>
        <p v-if="schedulePreview?.error" class="text-xs font-bold text-status-alert mt-3">
          {{ schedulePreview.error }}
        </p>
        <p v-else-if="schedulePreview?.p4?.start" class="text-xs font-semibold text-muted mt-3">
          激发阶段从 {{ schedulePreview.p4.start }} 起
        </p>
        <button
          type="button"
          class="mt-3 text-xs font-bold text-btn-milk-text"
          @click="applyDefaultSchedule"
        >
          按默认两周重排
        </button>
        <van-button
          type="primary"
          block
          round
          class="!mt-4 !h-11 !font-bold"
          :loading="savingSchedule"
          :disabled="!!schedulePreview?.error"
          @click="saveSchedule"
        >
          保存
        </van-button>
      </div>
    </van-popup>

    <van-popup v-model:show="showSymptomForm" position="bottom" round>
      <div class="px-4 pt-4 pb-8 space-y-3">
        <h3 class="text-base font-extrabold text-cocoa">记录宝宝异常</h3>
        <label class="block text-xs font-bold text-muted">
          类型
          <select v-model="symptomForm.key" class="mt-1 w-full rounded-xl border border-border-soft px-3 py-2.5 text-sm">
            <option v-for="s in SYMPTOM_KEYS" :key="s.key" :value="s.key">{{ s.label }}</option>
          </select>
        </label>
        <label class="block text-xs font-bold text-muted">
          日期时间
          <input
            v-model="symptomForm.at"
            type="datetime-local"
            class="milk-date"
          />
        </label>
        <label class="block text-xs font-bold text-muted">
          说明
          <textarea
            v-model="symptomForm.note"
            rows="3"
            class="mt-1 w-full rounded-xl border border-border-soft px-3 py-2.5 text-sm"
            placeholder="例如：大便带血丝、皮疹部位…"
          />
        </label>
        <div>
          <label class="text-xs font-bold text-muted">照片（可选）</label>
          <input type="file" accept="image/jpeg,image/png,image/*" class="mt-1 block w-full text-xs" @change="onPickPhoto" />
          <img
            v-if="symptomForm.photoBase64"
            :src="symptomForm.photoBase64"
            alt=""
            class="mt-2 max-h-32 rounded-lg object-cover"
          />
        </div>
        <van-button
          type="primary"
          block
          round
          class="!h-11 !font-bold"
          :loading="symptomSubmitting"
          @click="submitSymptomDetail"
        >
          保存
        </van-button>
      </div>
    </van-popup>

    <DietForm
      v-model:show="showDietForm"
      :edit-record="editDiet"
      :preset-food="presetFood"
      @saved="onDietSaved"
    />
  </div>
</template>

<style scoped>
.milk-plan {
  overflow-x: hidden;
}
.milk-date {
  display: block;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  margin-top: 0.25rem;
  border-radius: 0.75rem;
  border: 1px solid var(--app-border-soft, #e8e2d8);
  padding: 0.65rem 0.75rem;
  font-size: 0.875rem;
  font-weight: 700;
  color: var(--app-cocoa, #3d2e22);
  background: transparent;
  -webkit-appearance: none;
  appearance: none;
}
.milk-num {
  display: block;
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  margin-top: 0.25rem;
  border-radius: 0.75rem;
  border: 1px solid var(--app-border-soft, #e8e2d8);
  padding: 0.65rem 0.4rem;
  font-size: 0.875rem;
  font-weight: 700;
  color: var(--app-cocoa, #3d2e22);
  background: transparent;
}
.milk-card {
  border-radius: 1rem;
  border: 1px solid var(--app-border-soft, #e8e2d8);
  background: var(--app-card, #fff);
  overflow: hidden;
  transition: opacity 0.2s ease;
}
.milk-card.is-past,
.milk-card.is-upcoming {
  opacity: 0.55;
}
.milk-card.is-current {
  opacity: 1;
  border-color: color-mix(in srgb, var(--app-btn-milk-text, #1f6b5c) 35%, transparent);
  box-shadow: 0 1px 0 rgba(0, 0, 0, 0.03);
}
.milk-card.is-open {
  opacity: 1;
}
.milk-card__head {
  width: 100%;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.9rem 1rem;
  text-align: left;
}
.milk-card__status {
  font-size: 0.65rem;
  font-weight: 700;
  color: var(--app-muted, #6b6560);
  margin-bottom: 0.2rem;
}
.milk-card__title {
  font-size: 0.95rem;
  font-weight: 800;
  color: var(--app-cocoa, #3d2e22);
}
.milk-card__summary {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--app-muted, #6b6560);
  margin-top: 0.25rem;
  line-height: 1.4;
}
.milk-card__chev {
  flex-shrink: 0;
  font-size: 0.7rem;
  font-weight: 700;
  color: var(--app-btn-milk-text, #1f6b5c);
  margin-top: 0.15rem;
}
.milk-card__body {
  min-width: 0;
  padding: 0.85rem 1rem 1rem;
  border-top: 1px solid var(--app-border-soft, #e8e2d8);
}
.milk-block__label {
  margin: 0 0 0.4rem;
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.02em;
  color: var(--app-muted, #6b6560);
}
.milk-logs {
  display: grid;
  gap: 0.55rem;
  margin-top: 0.85rem;
  min-width: 0;
}
.milk-card__points {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  gap: 0.35rem;
}
.milk-card__points li {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--app-muted, #6b6560);
  padding-left: 0.5rem;
  border-left: 2px solid var(--app-border-soft, #e8e2d8);
  line-height: 1.45;
}
.phase-chart {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 0 1rem 0.75rem;
}
.phase-chart__day {
  width: 1.35rem;
  height: 1.35rem;
  border-radius: 0.35rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.6rem;
  font-weight: 800;
  background: var(--app-surface, #f6f1ea);
  color: var(--app-muted, #6b6560);
}
.phase-chart__day.is-ok {
  background: #d8efe4;
  color: #1f6b5c;
}
.phase-chart__day.is-alert {
  background: #f6d4cc;
  color: #8b2e1f;
}
.phase-chart__day.is-today {
  background: #f3e2b8;
  color: #6a4b12;
  outline: 1px solid #c9a15b;
}
.phase-chart__sum {
  flex: 1 0 100%;
  margin: 0.15rem 0 0;
  font-size: 0.65rem;
  font-weight: 700;
  color: var(--app-muted, #6b6560);
}
.phase-chart__legend {
  margin-left: 0.35rem;
  font-weight: 600;
}
</style>
