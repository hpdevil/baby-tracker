<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { showConfirmDialog, showFailToast, showSuccessToast } from 'vant'
import PageHeader from '../components/PageHeader.vue'
import RecordSheet from '../components/RecordSheet.vue'
import RecordDateTimeField from '../components/RecordDateTimeField.vue'
import { useAuthStore } from '../stores/auth'
import { vaultApi } from '../api'
import {
  formatRecordTimestamp,
  formatRecordTimestampForApi,
  saveSuccessMessage,
  toLocalDate,
} from '../lib/recordTimestamp'
import {
  VAULT_IN_CATEGORIES,
  VAULT_OUT_CATEGORIES,
  VAULT_PARTY_CHIPS,
  formatYuan,
  vaultCategoryLabel,
} from '../lib/vault.js'
import piggyFilled from '../assets/vault-piggy.jpg'
import piggyEmpty from '../assets/vault-piggy-empty.jpg'

const auth = useAuthStore()

const loading = ref(true)
const records = ref([])
const summary = ref({ balance: 0, totalIn: 0, totalOut: 0, yearIn: 0, yearOut: 0 })
const showForm = ref(false)
const submitting = ref(false)
const editRecord = ref(null)
const drops = ref([])
const jarShake = ref(false)

const form = ref({
  direction: 'in',
  amount: '',
  category: 'lucky_money',
  party: '',
  remark: '',
  timestamp: new Date(),
})

const categories = computed(() =>
  form.value.direction === 'out' ? VAULT_OUT_CATEGORIES : VAULT_IN_CATEGORIES
)
const piggySrc = computed(() => (summary.value.balance > 0 ? piggyFilled : piggyEmpty))
const baby = computed(() => auth.babyName || '宝宝')

function applySummary(s) {
  if (!s) return
  summary.value = {
    balance: Number(s.balance) || 0,
    totalIn: Number(s.totalIn) || 0,
    totalOut: Number(s.totalOut) || 0,
    yearIn: Number(s.yearIn) || 0,
    yearOut: Number(s.yearOut) || 0,
  }
}

async function load() {
  loading.value = true
  try {
    const { data } = await vaultApi.list()
    records.value = data.records || []
    applySummary(data)
  } catch (err) {
    showFailToast(err.message || '加载失败')
  } finally {
    loading.value = false
  }
}

function openForm(direction, record = null) {
  editRecord.value = record
  if (record) {
    form.value = {
      direction: record.direction,
      amount: String(record.amount),
      category: record.category,
      party: record.party || '',
      remark: record.remark || '',
      timestamp: toLocalDate(record.timestamp),
    }
  } else {
    form.value = {
      direction,
      amount: '',
      category: direction === 'out' ? 'toy' : 'lucky_money',
      party: '',
      remark: '',
      timestamp: new Date(),
    }
  }
  showForm.value = true
}

function setDirection(dir) {
  if (form.value.direction === dir) return
  form.value.direction = dir
  const next = dir === 'out' ? VAULT_OUT_CATEGORIES : VAULT_IN_CATEGORIES
  if (!next.some((c) => c.key === form.value.category)) {
    form.value.category = next[0].key
  }
}

function playCoins(direction) {
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return
  }
  const n = direction === 'out' ? 3 : 7
  drops.value = Array.from({ length: n }, (_, i) => ({
    id: `${Date.now()}-${i}`,
    left: 48 + Math.random() * 12,
    delay: i * 70,
    rot: Math.round(Math.random() * 220 - 110),
    out: direction === 'out',
  }))
  jarShake.value = true
  window.setTimeout(() => {
    drops.value = []
    jarShake.value = false
  }, 1100)
}

async function submit() {
  if (submitting.value) return
  const amount = Number(form.value.amount)
  if (!Number.isFinite(amount) || amount <= 0) {
    showFailToast('请填写金额')
    return
  }
  submitting.value = true
  const payload = {
    direction: form.value.direction,
    amount,
    category: form.value.category,
    party: form.value.party,
    remark: form.value.remark,
    timestamp: formatRecordTimestampForApi(form.value.timestamp),
  }
  try {
    const direction = form.value.direction
    const isEdit = !!editRecord.value
    if (isEdit) {
      const { data } = await vaultApi.update(editRecord.value.id, payload)
      applySummary(data.summary)
      showSuccessToast('已更新')
    } else {
      const { data } = await vaultApi.create(payload)
      applySummary(data.summary)
      showSuccessToast(saveSuccessMessage(form.value.timestamp, false))
    }
    showForm.value = false
    await nextTick()
    if (!isEdit) {
      window.setTimeout(() => playCoins(direction), 220)
    }
    await loadQuiet()
  } catch (err) {
    showFailToast(err.message || '保存失败')
  } finally {
    submitting.value = false
  }
}

async function loadQuiet() {
  try {
    const { data } = await vaultApi.list()
    records.value = data.records || []
    applySummary(data)
  } catch {
    /* ignore */
  }
}

async function removeRecord(row) {
  try {
    await showConfirmDialog({
      title: '删除这一笔？',
      message: `${row.direction === 'in' ? '+' : '−'}${formatYuan(row.amount)} 元`,
      confirmButtonText: '删除',
      confirmButtonColor: '#c45c5c',
    })
  } catch {
    return
  }
  try {
    const { data } = await vaultApi.remove(row.id)
    applySummary(data.summary)
    records.value = records.value.filter((r) => r.id !== row.id)
    showSuccessToast('已删除')
  } catch (err) {
    showFailToast(err.message || '删除失败')
  }
}

onMounted(load)
</script>

<template>
  <div class="pb-10 vault-page">
    <PageHeader title="小金库" />

    <div v-if="!auth.vaultEnabled" class="px-4 md:px-6 space-y-4">
      <section class="card px-4 py-5">
        <h3 class="text-base font-extrabold text-cocoa">小金库未开启</h3>
        <p class="text-sm font-semibold text-muted mt-2 leading-relaxed">
          请在家庭管理或首页 → 设置 →「小金库」打开后使用。
        </p>
        <van-button type="primary" block round class="!mt-4 !h-11 !font-bold" @click="$router.push({ name: 'manage' })">
          去家庭管理
        </van-button>
      </section>
    </div>

    <van-loading v-else-if="loading" class="flex justify-center py-12" />

    <div v-else class="px-4 md:px-6 space-y-4">
      <section class="vault-hero">
        <p class="vault-hero__eyebrow">{{ baby }}的储蓄罐</p>
        <div class="vault-jar" :class="{ 'vault-jar--shake': jarShake }">
          <img
            class="vault-jar__img"
            :src="piggySrc"
            alt=""
            width="380"
            height="380"
          />
          <div class="vault-drops" aria-hidden="true">
            <span
              v-for="d in drops"
              :key="d.id"
              class="vault-drop"
              :class="{ 'vault-drop--out': d.out }"
              :style="{ left: d.left + '%', animationDelay: d.delay + 'ms', '--rot': d.rot + 'deg' }"
            />
          </div>
        </div>
        <p class="vault-balance">¥ {{ formatYuan(summary.balance) }}</p>
        <p class="vault-year">今年压岁钱 {{ formatYuan(summary.yearIn) }} · 已花 {{ formatYuan(summary.yearOut) }}</p>
        <div class="vault-actions">
          <button type="button" class="vault-btn vault-btn--in" @click="openForm('in')">存一笔</button>
          <button type="button" class="vault-btn vault-btn--out" @click="openForm('out')">花一笔</button>
        </div>
      </section>

      <section class="vault-book card">
        <div class="vault-book__head">
          <h3>账本</h3>
          <span>共 {{ records.length }} 笔</span>
        </div>
        <p v-if="!records.length" class="vault-empty">还没有记录。过年收到压岁钱，点上面「存一笔」投进罐子吧。</p>
        <ul v-else class="vault-list">
          <li v-for="row in records" :key="row.id" class="vault-row">
            <button type="button" class="vault-row__main" @click="openForm(row.direction, row)">
              <span class="vault-row__cat">{{ vaultCategoryLabel(row.direction, row.category) }}</span>
              <span class="vault-row__meta">
                {{ formatRecordTimestamp(row.timestamp) }}
                <template v-if="row.party"> · {{ row.party }}</template>
              </span>
              <span v-if="row.remark" class="vault-row__note">{{ row.remark }}</span>
            </button>
            <div class="vault-row__side">
              <span class="vault-row__amt" :class="row.direction === 'in' ? 'is-in' : 'is-out'">
                {{ row.direction === 'in' ? '+' : '−' }}{{ formatYuan(row.amount) }}
              </span>
              <button type="button" class="vault-row__del" @click="removeRecord(row)">删除</button>
            </div>
          </li>
        </ul>
      </section>
    </div>

    <RecordSheet
      :show="showForm"
      :title="editRecord ? '改一笔' : form.direction === 'out' ? '花一笔' : '存一笔'"
      :submitting="submitting"
      :submit-label="editRecord ? '保存修改' : form.direction === 'out' ? '投出去' : '投进罐子'"
      @update:show="showForm = $event"
      @submit="submit"
    >
      <div class="record-sheet__section">
        <label class="label-text record-sheet__label">这一笔</label>
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            class="py-3 rounded-xl text-sm font-bold btn-chip min-h-12"
            :class="{ 'btn-chip--active': form.direction === 'in' }"
            @click="setDirection('in')"
          >
            存入
          </button>
          <button
            type="button"
            class="py-3 rounded-xl text-sm font-bold btn-chip min-h-12"
            :class="{ 'btn-chip--active': form.direction === 'out' }"
            @click="setDirection('out')"
          >
            花掉
          </button>
        </div>
      </div>

      <div class="record-sheet__section">
        <label class="label-text record-sheet__label">金额（元）</label>
        <input
          v-model="form.amount"
          type="number"
          inputmode="decimal"
          min="0"
          step="0.01"
          placeholder="例如 800"
          class="record-sheet__num w-full"
        />
        <div class="flex flex-wrap gap-2 mt-2">
          <button
            v-for="n in form.direction === 'out' ? [20, 50, 99, 199] : [100, 200, 500, 888]"
            :key="n"
            type="button"
            class="px-3 py-2 rounded-full text-xs font-bold btn-chip"
            @click="form.amount = String(n)"
          >
            {{ n }}
          </button>
        </div>
      </div>

      <div class="record-sheet__section">
        <label class="label-text record-sheet__label">类型</label>
        <div class="grid grid-cols-2 gap-2">
          <button
            v-for="c in categories"
            :key="c.key"
            type="button"
            class="py-3 rounded-xl text-sm font-bold btn-chip min-h-12"
            :class="{ 'btn-chip--active': form.category === c.key }"
            @click="form.category = c.key"
          >
            {{ c.label }}
          </button>
        </div>
      </div>

      <div v-if="form.direction === 'in'" class="record-sheet__section">
        <label class="label-text record-sheet__label">谁给的（可选）</label>
        <div class="flex flex-wrap gap-2 mb-2">
          <button
            v-for="p in VAULT_PARTY_CHIPS"
            :key="p"
            type="button"
            class="px-3 py-2 rounded-full text-xs font-bold btn-chip"
            :class="{ 'btn-chip--active': form.party === p }"
            @click="form.party = form.party === p ? '' : p"
          >
            {{ p }}
          </button>
        </div>
        <van-field v-model="form.party" placeholder="也可以手写" class="!rounded-xl overflow-hidden" />
      </div>

      <div v-else class="record-sheet__section">
        <label class="label-text record-sheet__label">花在哪（可选）</label>
        <van-field v-model="form.party" placeholder="例如 小熊维尼" class="!rounded-xl overflow-hidden" />
      </div>

      <div class="record-sheet__section">
        <van-field v-model="form.remark" label="备注" placeholder="可选" class="!rounded-xl overflow-hidden" />
      </div>

      <div class="record-sheet__section">
        <RecordDateTimeField v-model="form.timestamp" />
      </div>
    </RecordSheet>
  </div>
</template>

<style scoped>
.vault-page :deep(h2.text-xl) {
  font-family: var(--font-display);
  font-size: 1.375rem;
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1.2;
  color: var(--app-cocoa);
}
.vault-page :deep(.pt-5) {
  padding-top: 1.45rem;
  padding-left: 1.15rem;
  padding-right: 1.15rem;
}
.vault-page :deep(.theme-toggle) {
  min-height: 1.7rem;
  padding: 0.22rem 0.62rem;
  border-radius: 999px;
  letter-spacing: 0.04em;
  font-size: 0.6875rem;
  font-weight: 500;
  color: var(--app-muted);
  background: transparent;
  border: 1px solid color-mix(in srgb, var(--app-border) 85%, transparent);
  box-shadow: none;
  transition: transform var(--app-press), background-color var(--app-press), color var(--app-press);
}
.vault-page :deep(.theme-toggle:active) {
  transform: scale(0.98);
  background: color-mix(in srgb, var(--app-tea) 55%, transparent);
}
.vault-page > .space-y-4 {
  padding-left: 1.15rem;
  padding-right: 1.15rem;
}
.vault-hero {
  text-align: center;
  padding: 0.35rem 0 0.15rem;
}
.vault-hero__eyebrow {
  font-size: 0.75rem;
  font-weight: 500;
  letter-spacing: 0.08em;
  color: var(--app-muted);
  margin-bottom: 0.35rem;
}
.vault-jar {
  position: relative;
  display: flex;
  justify-content: center;
  align-items: center;
  width: min(300px, 72%);
  margin-inline: auto;
  overflow: visible;
}
.vault-jar__img {
  width: 100%;
  height: auto;
  display: block;
  margin-inline: auto;
  object-fit: contain;
  object-position: 62% 48%;
  transform: translateX(6%);
  border-radius: var(--app-radius-card);
  filter: saturate(0.82) contrast(0.96) brightness(1.03);
}
:global(:root.dark:not(.theme-black):not(.theme-dora)) .vault-jar__img {
  filter: saturate(0.7) contrast(0.94) brightness(0.86);
}
@media (max-width: 430px) {
  .vault-jar {
    width: min(268px, 78%);
  }
}
@media (min-width: 744px) {
  .vault-jar {
    width: min(340px, 48%);
  }
}
.vault-jar--shake {
  animation: vault-shake 0.45s ease;
}
.vault-drops {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}
.vault-drop {
  position: absolute;
  top: 4%;
  width: 16px;
  height: 16px;
  margin-left: -8px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--app-status-warn) 55%, var(--app-tea));
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--app-surface) 55%, transparent);
  animation: vault-drop-in 0.85s cubic-bezier(0.2, 0.7, 0.2, 1) both;
}
.vault-drop--out {
  animation-name: vault-drop-out;
}
.vault-balance {
  margin-top: 0.55rem;
  font-family: var(--font-display);
  font-size: clamp(2.05rem, 8.5vw, 2.55rem);
  font-weight: 650;
  letter-spacing: -0.05em;
  line-height: 1.05;
  color: var(--app-cocoa);
  font-variant-numeric: tabular-nums;
}
.vault-year {
  margin-top: 0.28rem;
  font-size: 0.75rem;
  font-weight: 400;
  line-height: 1.5;
  color: var(--app-hint);
  font-variant-numeric: tabular-nums;
}
.vault-actions {
  display: flex;
  gap: 0.75rem;
  margin-top: 1.05rem;
}
.vault-btn {
  flex: 1;
  height: 2.85rem;
  border-radius: var(--app-radius-btn);
  font-size: 0.9375rem;
  font-weight: 600;
  border: none;
  transition: transform var(--app-press), filter var(--app-press), background-color var(--app-press);
}
.vault-btn:active {
  transform: scale(0.98);
  filter: brightness(0.98);
}
.vault-btn--in {
  background: color-mix(in srgb, var(--app-btn-spit-text) 18%, var(--app-btn-spit));
  color: var(--app-btn-spit-text);
}
.vault-btn--out {
  background: var(--app-surface-soft);
  color: var(--app-cocoa);
  border: 1px solid var(--app-border);
}
.vault-book {
  padding: 1.35rem 1.3rem 0.85rem;
  border-radius: var(--app-radius-card);
}
.vault-book__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 0.35rem;
}
.vault-book__head h3 {
  font-size: 0.8125rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  color: var(--app-muted);
}
.vault-book__head span {
  font-size: 0.7rem;
  font-weight: 400;
  color: var(--app-hint);
}
.vault-empty {
  font-size: 0.8125rem;
  font-weight: 400;
  color: var(--app-hint);
  line-height: 1.55;
  padding: 0.65rem 0 0.85rem;
}
.vault-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.vault-row {
  display: flex;
  gap: 0.75rem;
  align-items: flex-start;
  padding: 0.78rem 0;
  border-top: 1px solid color-mix(in srgb, var(--app-border) 62%, transparent);
}
.vault-row:first-child {
  border-top: none;
}
.vault-row__main {
  flex: 1;
  min-width: 0;
  text-align: left;
}
.vault-row__cat {
  display: block;
  font-size: 0.875rem;
  font-weight: 500;
  line-height: 1.45;
  color: var(--app-cocoa);
}
.vault-row__meta,
.vault-row__note {
  display: block;
  font-size: 0.7rem;
  font-weight: 400;
  color: var(--app-hint);
  margin-top: 0.15rem;
  line-height: 1.45;
}
.vault-row__note {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.vault-row__side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  text-align: right;
  flex-shrink: 0;
  min-width: 4.5rem;
}
.vault-row__amt {
  display: block;
  font-size: 0.9375rem;
  font-weight: 600;
  letter-spacing: -0.03em;
  line-height: 1.45;
  font-variant-numeric: tabular-nums;
}
.vault-row__amt.is-in {
  color: var(--app-status-safe);
}
.vault-row__amt.is-out {
  color: var(--app-cocoa);
}
.vault-row__del {
  margin-top: 0.15rem;
  font-size: 0.6875rem;
  font-weight: 500;
  color: color-mix(in srgb, var(--app-status-alert) 55%, var(--app-hint));
  opacity: 0.72;
  transition: opacity var(--app-press), color var(--app-press);
}
.vault-row:active .vault-row__del,
.vault-row:hover .vault-row__del,
.vault-row__del:focus-visible {
  opacity: 1;
  color: var(--app-status-alert);
}
@keyframes vault-drop-in {
  0% {
    transform: translateY(-12px) rotate(0deg) scale(0.7);
    opacity: 0;
  }
  20% {
    opacity: 1;
  }
  100% {
    transform: translateY(72px) rotate(var(--rot)) scale(0.9);
    opacity: 0;
  }
}
@keyframes vault-drop-out {
  0% {
    transform: translateY(96px) rotate(0deg) scale(0.85);
    opacity: 0.9;
  }
  100% {
    transform: translateY(-8px) rotate(var(--rot)) scale(0.6);
    opacity: 0;
  }
}
@keyframes vault-shake {
  0%,
  100% {
    transform: rotate(0);
  }
  25% {
    transform: rotate(-2.4deg);
  }
  75% {
    transform: rotate(2.2deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .vault-drop,
  .vault-jar--shake {
    animation: none;
  }
}
</style>
