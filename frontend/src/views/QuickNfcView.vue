<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import axios from 'axios'

const route = useRoute()
const token = computed(() => String(route.params.token || ''))
const action = computed(() => String(route.params.action || ''))

const AMOUNT_PRESETS = [60, 90, 120, 150, 180]
const DIAPER_OPTIONS = [
  { key: 'pee', label: '小便' },
  { key: 'poop', label: '大便' },
  { key: 'both', label: '都有' },
]

const babyName = ref('宝宝')
const loading = ref(true)
const invalid = ref(false)
const submitting = ref(false)
const done = ref(false)
const doneText = ref('')
const error = ref('')
const customAmount = ref('')

function resolveApiBase() {
  if (import.meta.env.VITE_API_BASE) return import.meta.env.VITE_API_BASE
  if (import.meta.env.DEV && window.location.port === '5173') return '/api'
  if (!import.meta.env.DEV) return '/api'
  return `http://${window.location.hostname}:5252/api`
}

const apiBase = resolveApiBase()

const pageKind = computed(() => {
  if (action.value === 'formula') return 'formula'
  if (action.value === 'pumped') return 'pumped'
  if (action.value === 'diaper') return 'diaper'
  return null
})

const title = computed(() => {
  if (pageKind.value === 'formula') return '奶粉'
  if (pageKind.value === 'pumped') return '瓶喂母乳'
  if (pageKind.value === 'diaper') return '换尿布'
  return '快捷记录'
})

onMounted(async () => {
  if (!token.value || !pageKind.value) {
    invalid.value = true
    loading.value = false
    return
  }
  try {
    const { data } = await axios.get(`${apiBase}/quick/meta/${encodeURIComponent(token.value)}`, { timeout: 8000 })
    babyName.value = data.babyName || '宝宝'
  } catch {
    invalid.value = true
  } finally {
    loading.value = false
  }
})

async function submitFeeding({ amount, skippedAmount }) {
  if (submitting.value) return
  submitting.value = true
  error.value = ''
  try {
    await axios.post(`${apiBase}/quick/feeding`, {
      token: token.value,
      type: pageKind.value === 'pumped' ? 'pumped_milk' : 'formula',
      amount: skippedAmount ? null : amount,
      skippedAmount: !!skippedAmount,
    }, { timeout: 10000 })
    doneText.value = skippedAmount
      ? `${title.value}已记 · 量待补`
      : `${title.value} ${amount}ml 已记`
    done.value = true
  } catch (err) {
    error.value = err.response?.data?.error || err.message || '保存失败'
  } finally {
    submitting.value = false
  }
}

async function submitDiaper({ type, skippedType }) {
  if (submitting.value) return
  submitting.value = true
  error.value = ''
  try {
    await axios.post(`${apiBase}/quick/diaper`, {
      token: token.value,
      type: skippedType ? undefined : type,
      skippedType: !!skippedType,
    }, { timeout: 10000 })
    doneText.value = skippedType ? '尿布已记 · 类型待补' : `${DIAPER_OPTIONS.find((o) => o.key === type)?.label || ''}已记`
    done.value = true
  } catch (err) {
    error.value = err.response?.data?.error || err.message || '保存失败'
  } finally {
    submitting.value = false
  }
}

function submitCustomAmount() {
  const n = Number(customAmount.value)
  if (!Number.isFinite(n) || n <= 0) {
    error.value = '请输入有效毫升数'
    return
  }
  submitFeeding({ amount: n, skippedAmount: false })
}
</script>

<template>
  <div class="quick-page min-h-dvh bg-warm px-5 py-8 safe-bottom">
    <div v-if="loading" class="pt-24 text-center text-muted font-semibold">加载中…</div>

    <div v-else-if="invalid" class="pt-24 text-center">
      <p class="text-xl font-bold text-cocoa mb-2">链接无效</p>
      <p class="text-sm text-muted">请在 App 设置中重新复制 NFC 链接</p>
    </div>

    <div v-else-if="done" class="pt-24 text-center">
      <p class="text-3xl font-extrabold text-btn-milk-text mb-3">✓</p>
      <p class="text-2xl font-bold text-cocoa leading-relaxed">{{ doneText }}</p>
      <p class="text-sm text-muted mt-4">可以锁屏休息了</p>
    </div>

    <template v-else>
      <p class="text-sm font-semibold text-muted mb-1">{{ babyName }}</p>
      <h1 class="text-3xl font-extrabold text-cocoa mb-2">{{ title }}</h1>
      <p class="text-sm font-medium text-muted mb-8">点一下即可 · 不确定可忽略，事后再改</p>

      <p v-if="error" class="mb-4 text-sm font-bold text-status-alert">{{ error }}</p>

      <!-- 喂奶 -->
      <div v-if="pageKind === 'formula' || pageKind === 'pumped'" class="space-y-3">
        <button
          v-for="ml in AMOUNT_PRESETS"
          :key="ml"
          type="button"
          class="quick-tap-btn quick-tap-btn--milk"
          :disabled="submitting"
          @click="submitFeeding({ amount: ml, skippedAmount: false })"
        >
          {{ ml }} ml
        </button>

        <div class="pt-2">
          <label class="text-sm font-semibold text-muted mb-2 block">自定义毫升</label>
          <div class="flex gap-2">
            <input
              v-model="customAmount"
              type="text"
              inputmode="decimal"
              placeholder="例如 110"
              class="flex-1 py-4 px-4 rounded-2xl border border-border-soft bg-surface text-xl font-bold text-cocoa"
            />
            <button
              type="button"
              class="shrink-0 px-5 rounded-2xl font-bold btn-action btn-action--milk"
              :disabled="submitting"
              @click="submitCustomAmount"
            >
              确定
            </button>
          </div>
        </div>

        <button
          type="button"
          class="quick-tap-btn quick-tap-btn--skip mt-4"
          :disabled="submitting"
          @click="submitFeeding({ amount: null, skippedAmount: true })"
        >
          忽略毫升 · 先记账
        </button>
      </div>

      <!-- 尿布 -->
      <div v-else-if="pageKind === 'diaper'" class="space-y-3">
        <button
          v-for="opt in DIAPER_OPTIONS"
          :key="opt.key"
          type="button"
          class="quick-tap-btn quick-tap-btn--diaper"
          :disabled="submitting"
          @click="submitDiaper({ type: opt.key, skippedType: false })"
        >
          {{ opt.label }}
        </button>
        <button
          type="button"
          class="quick-tap-btn quick-tap-btn--skip mt-4"
          :disabled="submitting"
          @click="submitDiaper({ skippedType: true })"
        >
          忽略类型 · 先记账
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.quick-tap-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 4.5rem;
  border-radius: 1rem;
  font-size: 1.375rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  border: none;
  cursor: pointer;
}
.quick-tap-btn:disabled {
  opacity: 0.55;
}
.quick-tap-btn--milk {
  background: var(--app-btn-milk);
  color: var(--app-btn-milk-text);
}
.quick-tap-btn--diaper {
  background: var(--app-btn-diaper);
  color: var(--app-btn-diaper-text);
}
.quick-tap-btn--skip {
  background: var(--app-surface, #fff);
  color: var(--app-text-muted, #6b6560);
  border: 2px dashed var(--app-border-soft, #e5ddd4);
  font-size: 1.125rem;
}
</style>
