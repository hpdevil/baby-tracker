<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import dayjs from 'dayjs'
import { showConfirmDialog, showFailToast, showSuccessToast } from 'vant'
import { dietApi } from '../api'
import { useAuthStore } from '../stores/auth'
import { recordTimestampBounds } from '../lib/recordTimestamp'
import PageHeader from '../components/PageHeader.vue'
import DietForm from '../components/DietForm.vue'

const auth = useAuthStore()

const mode = ref('day') // day | food
const viewDate = ref(dayjs().format('YYYY-MM-DD'))
const dayItems = ref([])
const loading = ref(true)

const foodQuery = ref('')
const foodDays = ref(90)
const foodItems = ref([])
const foodLoading = ref(false)
const foodSearched = ref(false)
const recentFoods = ref([])

const showForm = ref(false)
const editRecord = ref(null)
const presetFood = ref('')

const DAY_RANGE_OPTIONS = [
  { value: 7, label: '7天' },
  { value: 30, label: '30天' },
  { value: 90, label: '90天' },
  { value: 365, label: '1年' },
]

const todayStr = computed(() => dayjs().format('YYYY-MM-DD'))
const isToday = computed(() => viewDate.value === todayStr.value)

const minViewDate = computed(() => {
  const { minDayjs } = recordTimestampBounds(auth.birthDate)
  return minDayjs.format('YYYY-MM-DD')
})
const canGoPrev = computed(() => viewDate.value > minViewDate.value)
const canGoNext = computed(() => viewDate.value < todayStr.value)

const dayTitle = computed(() => {
  if (isToday.value) return '今天'
  if (viewDate.value === dayjs().subtract(1, 'day').format('YYYY-MM-DD')) return '昨天'
  return dayjs(viewDate.value).format('M月D日')
})

function formatAmount(item) {
  if (item.amount == null || item.amount === '') return ''
  return `${item.amount}${item.unit || ''}`
}

function formatClock(ts) {
  return dayjs(ts).format('HH:mm')
}

function formatDateTime(ts) {
  const t = dayjs(ts)
  if (t.format('YYYY-MM-DD') === todayStr.value) return `今天 ${t.format('HH:mm')}`
  return t.format('M/D HH:mm')
}

async function loadRecent() {
  try {
    const { data } = await dietApi.recentFoods(20)
    recentFoods.value = data.foods || []
  } catch {
    recentFoods.value = []
  }
}

async function loadDay() {
  loading.value = true
  try {
    const { data } = await dietApi.listByDate(viewDate.value)
    dayItems.value = data.items || []
  } catch (err) {
    showFailToast(err.message || '加载失败')
    dayItems.value = []
  } finally {
    loading.value = false
  }
}

async function searchFood() {
  const q = foodQuery.value.trim()
  if (!q) {
    showFailToast('请输入食物名')
    return
  }
  foodLoading.value = true
  foodSearched.value = true
  try {
    const { data } = await dietApi.byFood(q, foodDays.value)
    foodItems.value = data.items || []
  } catch (err) {
    showFailToast(err.message || '查找失败')
    foodItems.value = []
  } finally {
    foodLoading.value = false
  }
}

function pickRecentForSearch(name) {
  foodQuery.value = name
  searchFood()
}

function shiftDay(delta) {
  const next = dayjs(viewDate.value).add(delta, 'day').format('YYYY-MM-DD')
  if (next < minViewDate.value || next > todayStr.value) return
  viewDate.value = next
}

function openCreate(food = '') {
  editRecord.value = null
  presetFood.value = food || ''
  showForm.value = true
}

function openEdit(item) {
  editRecord.value = item
  presetFood.value = ''
  showForm.value = true
}

async function removeItem(item) {
  try {
    await showConfirmDialog({
      title: '删除记录',
      message: `删除「${item.food}」这条饮食记录？`,
    })
  } catch {
    return
  }
  try {
    await dietApi.remove(item.id)
    showSuccessToast('已删除')
    if (mode.value === 'day') await loadDay()
    else await searchFood()
    await loadRecent()
  } catch (err) {
    showFailToast(err.message || '删除失败')
  }
}

async function onSaved() {
  await loadRecent()
  if (mode.value === 'day') {
    const ts = editRecord.value?.timestamp
    // after create, jump to record day if needed — form emits saved with data
    await loadDay()
  } else if (foodQuery.value.trim()) {
    await searchFood()
  }
  editRecord.value = null
}

function onFormSaved(record) {
  if (record?.timestamp) {
    const d = dayjs(record.timestamp).format('YYYY-MM-DD')
    if (mode.value === 'day' && d !== viewDate.value) {
      loadRecent()
      editRecord.value = null
      viewDate.value = d
      return
    }
  }
  onSaved()
}

watch(viewDate, () => {
  if (mode.value === 'day') loadDay()
})

watch(mode, (m) => {
  if (m === 'day') loadDay()
})

watch(foodDays, () => {
  if (foodSearched.value && foodQuery.value.trim()) searchFood()
})

watch(showForm, (v) => {
  if (!v) editRecord.value = null
})

onMounted(async () => {
  auth.refreshAgeDays()
  await loadRecent()
  await loadDay()
})
</script>

<template>
  <div class="pb-8">
    <PageHeader title="饮食" />

    <div class="px-4 md:px-6 mb-3">
      <p class="text-xs text-muted leading-relaxed">
        记录哺乳期饮食，方便以后致敏对照。可按日浏览，或按食物名反查历史。
      </p>
    </div>

    <div class="px-4 md:px-6 mb-4 flex gap-2">
      <button
        type="button"
        class="flex-1 py-2.5 rounded-2xl text-sm font-bold btn-chip min-h-11"
        :class="{ 'btn-chip--active': mode === 'day' }"
        @click="mode = 'day'"
      >
        按日
      </button>
      <button
        type="button"
        class="flex-1 py-2.5 rounded-2xl text-sm font-bold btn-chip min-h-11"
        :class="{ 'btn-chip--active': mode === 'food' }"
        @click="mode = 'food'"
      >
        按食物反查
      </button>
    </div>

    <div class="px-4 md:px-6 mb-4">
      <van-button
        type="primary"
        block
        round
        class="!h-12 !font-bold"
        @click="openCreate(mode === 'food' ? foodQuery.trim() : '')"
      >
        记一笔
      </van-button>
    </div>

    <!-- 按日 -->
    <template v-if="mode === 'day'">
      <div class="px-4 md:px-6 mb-3 flex items-center justify-between gap-2">
        <button
          type="button"
          class="px-3 py-2 rounded-xl text-sm font-bold btn-chip min-h-10 disabled:opacity-40"
          :disabled="!canGoPrev"
          @click="shiftDay(-1)"
        >
          前一天
        </button>
        <div class="text-center">
          <div class="text-base font-extrabold text-cocoa">{{ dayTitle }}</div>
          <div class="text-[11px] font-semibold text-muted tabular-nums">{{ viewDate }}</div>
        </div>
        <button
          type="button"
          class="px-3 py-2 rounded-xl text-sm font-bold btn-chip min-h-10 disabled:opacity-40"
          :disabled="!canGoNext"
          @click="shiftDay(1)"
        >
          后一天
        </button>
      </div>

      <van-loading v-if="loading" class="flex justify-center py-10" />
      <div v-else-if="!dayItems.length" class="px-4 md:px-6 py-10 text-center text-sm text-muted">
        {{ isToday ? '今天还没有饮食记录' : '这天没有饮食记录' }}
      </div>
      <ul v-else class="px-4 md:px-6 space-y-2">
        <li
          v-for="item in dayItems"
          :key="item.id"
          class="diet-row"
        >
          <button type="button" class="diet-row__main" @click="openEdit(item)">
            <span class="diet-row__time tabular-nums">{{ formatClock(item.timestamp) }}</span>
            <span class="diet-row__body">
              <span class="diet-row__food">{{ item.food }}</span>
              <span v-if="formatAmount(item)" class="diet-row__amt">{{ formatAmount(item) }}</span>
              <span v-if="item.remark" class="diet-row__remark">{{ item.remark }}</span>
            </span>
          </button>
          <button type="button" class="diet-row__del" @click="removeItem(item)">删除</button>
        </li>
      </ul>
    </template>

    <!-- 按食物 -->
    <template v-else>
      <div class="px-4 md:px-6 mb-3 space-y-3">
        <van-field
          v-model="foodQuery"
          placeholder="搜食物，如 虾"
          class="!rounded-xl !bg-surface !border !border-border-soft"
          clearable
          @keyup.enter="searchFood"
        >
          <template #button>
            <van-button size="small" type="primary" round class="!font-bold" @click="searchFood">
              查找
            </van-button>
          </template>
        </van-field>

        <div class="flex flex-wrap gap-2">
          <button
            v-for="d in DAY_RANGE_OPTIONS"
            :key="d.value"
            type="button"
            class="px-3 py-2 rounded-full text-xs font-bold btn-chip min-h-9"
            :class="{ 'btn-chip--active': foodDays === d.value }"
            @click="foodDays = d.value"
          >
            {{ d.label }}
          </button>
        </div>

        <div v-if="recentFoods.length" class="flex flex-wrap gap-2">
          <button
            v-for="f in recentFoods.slice(0, 12)"
            :key="f.food"
            type="button"
            class="px-3 py-2 rounded-full text-xs font-bold btn-chip min-h-9"
            :class="{ 'btn-chip--active': foodQuery === f.food }"
            @click="pickRecentForSearch(f.food)"
          >
            {{ f.food }}
          </button>
        </div>
      </div>

      <van-loading v-if="foodLoading" class="flex justify-center py-10" />
      <div
        v-else-if="foodSearched && !foodItems.length"
        class="px-4 md:px-6 py-10 text-center text-sm text-muted"
      >
        没有找到包含「{{ foodQuery }}」的记录
      </div>
      <div v-else-if="!foodSearched" class="px-4 md:px-6 py-8 text-center text-sm text-muted">
        输入或点选食物名，查看历史进食时间与量
      </div>
      <template v-else>
        <p class="px-4 md:px-6 mb-2 text-xs font-semibold text-muted">
          「{{ foodQuery }}」· 近{{ foodDays }}天 · {{ foodItems.length }} 条
        </p>
        <ul class="px-4 md:px-6 space-y-2">
          <li
            v-for="item in foodItems"
            :key="item.id"
            class="diet-row"
          >
            <button type="button" class="diet-row__main" @click="openEdit(item)">
              <span class="diet-row__time diet-row__time--wide tabular-nums">
                {{ formatDateTime(item.timestamp) }}
              </span>
              <span class="diet-row__body">
                <span class="diet-row__food">{{ item.food }}</span>
                <span v-if="formatAmount(item)" class="diet-row__amt">{{ formatAmount(item) }}</span>
                <span v-if="item.remark" class="diet-row__remark">{{ item.remark }}</span>
              </span>
            </button>
            <button type="button" class="diet-row__del" @click="removeItem(item)">删除</button>
          </li>
        </ul>
      </template>
    </template>

    <DietForm
      v-model:show="showForm"
      :edit-record="editRecord"
      :preset-food="presetFood"
      :recent-foods="recentFoods"
      @saved="onFormSaved"
    />
  </div>
</template>

<style scoped>
.diet-row {
  display: flex;
  align-items: stretch;
  gap: 0.5rem;
  background: var(--app-surface);
  border: 1px solid var(--app-border);
  border-radius: 1rem;
  overflow: hidden;
}
.diet-row__main {
  flex: 1;
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  padding: 0.85rem 1rem;
  text-align: left;
  min-width: 0;
}
.diet-row__time {
  flex-shrink: 0;
  font-size: 0.8125rem;
  font-weight: 700;
  color: var(--app-muted);
  padding-top: 0.1rem;
}
.diet-row__time--wide {
  width: 5.5rem;
}
.diet-row__body {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}
.diet-row__food {
  font-size: 0.9375rem;
  font-weight: 800;
  color: var(--app-cocoa);
}
.diet-row__amt {
  font-size: 0.8125rem;
  font-weight: 700;
  color: var(--app-btn-pump-text);
  font-variant-numeric: tabular-nums;
}
.diet-row__remark {
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--app-muted);
}
.diet-row__del {
  flex-shrink: 0;
  padding: 0 0.85rem;
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--app-status-alert);
  border-left: 1px solid var(--app-border);
}
</style>
