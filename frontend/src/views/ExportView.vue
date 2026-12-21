<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import dayjs from 'dayjs'
import html2canvas from 'html2canvas-pro'
import { showFailToast, showSuccessToast, showLoadingToast, closeToast } from 'vant'
import { familyApi } from '../api'
import PageHeader from '../components/PageHeader.vue'
import { TYPE_LABELS_EXPORT as TYPE_LABEL, formatHydrolyzedRegionShort } from '../lib/feedingTypes'
import { SOLID_REACTION_LABELS, SOLID_TEXTURE_LABELS } from '../lib/solids'

const router = useRouter()

const from = ref(dayjs().subtract(2, 'day').format('YYYY-MM-DD'))
const to = ref(dayjs().format('YYYY-MM-DD'))
const rangePreset = ref(3)
const loading = ref(false)
const exportingImage = ref(false)
const report = ref(null)
const reportCard = ref(null)

const DIAPER_LABEL = { pee: '小便', poop: '大便', both: '都有' }

function setRangeDays(days) {
  rangePreset.value = days
  to.value = dayjs().format('YYYY-MM-DD')
  from.value = dayjs().subtract(days - 1, 'day').format('YYYY-MM-DD')
}

async function load() {
  loading.value = true
  report.value = null
  try {
    const { data } = await familyApi.doctorExport(from.value, to.value)
    report.value = data
  } catch (err) {
    showFailToast(err.message || '加载失败')
  } finally {
    loading.value = false
  }
}

function printReport() {
  window.print()
}

function csvEscape(value) {
  const s = value == null ? '' : String(value)
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

function byTimeAsc(a, b) {
  return String(a.timestamp || a.record_date || '').localeCompare(String(b.timestamp || b.record_date || ''))
}

/** 按项目分块导出（喂奶→尿布→…），块内按时间；不混成时间线 */
function buildCsvRows(data) {
  const rows = [['类别', '时间', '内容', '数值', '备注']]

  const feeding = [...(data.feeding || [])].sort(byTimeAsc)
  for (const f of feeding) {
    let content = TYPE_LABEL[f.type] || f.type
    if (f.type === 'hydrolyzed_formula') {
      const region = f.formula_region || f.formulaRegion
      const mix = f.formula_mix_hk_pct ?? f.formulaMixHkPct
      const tag = formatHydrolyzedRegionShort(region, mix)
      if (tag) content = `${content}·${tag}`
    }
    let value = ''
    if (f.type === 'breast_milk') {
      value = f.duration != null ? `${f.duration}分` : ''
    } else if (f.amount != null) {
      value = `${f.amount}ml`
    }
    rows.push(['喂奶', dayjs(f.timestamp).format('YYYY-MM-DD HH:mm'), content, value, f.remark || ''])
  }

  const diaper = [...(data.diaper || [])].sort(byTimeAsc)
  for (const d of diaper) {
    rows.push([
      '尿布',
      dayjs(d.timestamp).format('YYYY-MM-DD HH:mm'),
      DIAPER_LABEL[d.type] || d.type,
      '',
      d.remark || '',
    ])
  }

  const temperature = [...(data.temperature || [])].sort(byTimeAsc)
  for (const t of temperature) {
    const body = t.value != null ? `${t.value}°C` : ''
    const env = t.ambient != null && t.ambient !== '' ? `环境${t.ambient}°C` : ''
    rows.push([
      '体温',
      dayjs(t.timestamp).format('YYYY-MM-DD HH:mm'),
      t.method || '腋温',
      [body, env].filter(Boolean).join(' · '),
      t.remark || '',
    ])
  }

  const medicine = [...(data.medicine || [])].sort(byTimeAsc)
  for (const m of medicine) {
    rows.push(['用药', dayjs(m.timestamp).format('YYYY-MM-DD HH:mm'), m.name, m.dose || '', m.remark || ''])
  }

  const spit = [...(data.spit || [])].sort(byTimeAsc)
  for (const s of spit) {
    rows.push([
      '吐奶',
      dayjs(s.timestamp).format('YYYY-MM-DD HH:mm'),
      '',
      s.amount != null ? `${s.amount}ml` : '',
      s.remark || '',
    ])
  }

  const solids = [...(data.solid || [])].sort(byTimeAsc)
  for (const s of solids) {
    const amount = s.amount != null ? `${s.amount}${s.unit || ''}` : ''
    const bits = [
      s.is_new ? '新食物' : '',
      SOLID_TEXTURE_LABELS[s.texture] || s.texture || '',
      s.reaction && s.reaction !== 'none' ? SOLID_REACTION_LABELS[s.reaction] || s.reaction : '',
      s.remark || '',
    ].filter(Boolean)
    rows.push(['辅食', dayjs(s.timestamp).format('YYYY-MM-DD HH:mm'), s.food, amount, bits.join(' · ')])
  }

  const diet = [...(data.diet || [])].sort(byTimeAsc)
  for (const d of diet) {
    const amount = d.amount != null ? `${d.amount}${d.unit || ''}` : ''
    rows.push(['饮食', dayjs(d.timestamp).format('YYYY-MM-DD HH:mm'), d.food, amount, d.remark || ''])
  }

  const growth = [...(data.growth || [])].sort(byTimeAsc)
  for (const g of growth) {
    const parts = []
    if (g.weight != null) parts.push(`${g.weight}kg`)
    if (g.height != null) parts.push(`${g.height}cm`)
    rows.push(['成长', g.record_date, '体重/身长', parts.join(' / '), g.remark || ''])
  }

  return rows
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

async function shareOrDownload(blob, filename, title) {
  const file = new File([blob], filename, { type: blob.type })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title })
      return
    } catch (err) {
      if (err?.name === 'AbortError') return
    }
  }
  downloadBlob(blob, filename)
}

async function exportCsv() {
  if (!report.value) return
  try {
    const rows = buildCsvRows(report.value)
    const body = rows.map((r) => r.map(csvEscape).join(',')).join('\n')
    const bom = '\uFEFF'
    const blob = new Blob([bom + body], { type: 'text/csv;charset=utf-8' })
    const name = `${report.value.baby.name}-就诊记录-${report.value.range.from}_${report.value.range.to}.csv`
    await shareOrDownload(blob, name, '就诊记录 CSV')
    showSuccessToast('CSV 已准备好')
  } catch (err) {
    showFailToast(err.message || '导出 CSV 失败')
  }
}

async function exportLongImage() {
  if (!report.value || !reportCard.value) return
  exportingImage.value = true
  showLoadingToast({ message: '生成长图…', forbidClick: true, duration: 0 })
  try {
    const canvas = await html2canvas(reportCard.value, {
      backgroundColor: '#FDFBF7',
      scale: Math.min(2, window.devicePixelRatio || 2),
      useCORS: true,
      logging: false,
    })
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('生成图片失败'))), 'image/png')
    })
    const name = `${report.value.baby.name}-就诊摘要-${report.value.range.from}_${report.value.range.to}.png`
    await shareOrDownload(blob, name, '就诊摘要长图')
    closeToast()
    showSuccessToast('长图已准备好')
  } catch (err) {
    closeToast()
    showFailToast(err.message || '生成长图失败')
  } finally {
    exportingImage.value = false
  }
}
</script>

<template>
  <div class="export-page pb-10 bg-warm min-h-screen">
    <div class="no-print">
      <PageHeader title="导出给医生" />
      <div class="px-4 md:px-6 space-y-3 mb-4">
        <p class="text-xs font-medium text-muted leading-relaxed">
          默认近 3 天，适合门诊发给医生。可导出长图、按项目分块的 CSV，或打印存 PDF。
        </p>
        <div class="flex gap-2">
          <button
            type="button"
            class="flex-1 py-2.5 rounded-full text-xs font-bold btn-chip"
            :class="{ 'btn-chip--active': rangePreset === 3 }"
            @click="setRangeDays(3)"
          >
            近 3 天
          </button>
          <button
            type="button"
            class="flex-1 py-2.5 rounded-full text-xs font-bold btn-chip"
            :class="{ 'btn-chip--active': rangePreset === 7 }"
            @click="setRangeDays(7)"
          >
            近 7 天
          </button>
        </div>
        <div class="card p-4 grid grid-cols-2 gap-3">
          <label class="block">
            <span class="text-xs font-bold text-muted">开始</span>
            <input
              v-model="from"
              type="date"
              class="mt-1 w-full py-2.5 px-3 rounded-xl border border-border-soft bg-surface font-semibold text-cocoa"
              @change="rangePreset = 0"
            />
          </label>
          <label class="block">
            <span class="text-xs font-bold text-muted">结束</span>
            <input
              v-model="to"
              type="date"
              class="mt-1 w-full py-2.5 px-3 rounded-xl border border-border-soft bg-surface font-semibold text-cocoa"
              @change="rangePreset = 0"
            />
          </label>
        </div>
        <van-button block round class="!h-11 !font-bold" type="primary" :loading="loading" @click="load">生成</van-button>
        <div class="grid grid-cols-3 gap-2">
          <van-button
            block
            round
            class="!h-11 !font-bold !text-xs"
            :disabled="!report"
            :loading="exportingImage"
            @click="exportLongImage"
          >
            长图
          </van-button>
          <van-button block round class="!h-11 !font-bold !text-xs" :disabled="!report" @click="exportCsv">
            CSV
          </van-button>
          <van-button block round class="!h-11 !font-bold !text-xs" :disabled="!report" @click="printReport">
            打印
          </van-button>
        </div>
        <button type="button" class="w-full py-2 text-sm font-bold text-btn-milk-text" @click="router.back()">返回</button>
      </div>
    </div>

    <div v-if="report" class="print-area px-4 md:px-6">
      <div ref="reportCard" class="card p-5 print:shadow-none print:border-0 bg-surface">
        <h1 class="text-xl font-extrabold text-cocoa">{{ report.baby.name }} · 就诊摘要</h1>
        <p class="text-xs font-semibold text-muted mt-1">
          {{ report.range.from }} ~ {{ report.range.to }} · 截止日龄约 {{ report.baby.ageDaysAtEnd }} 天 ·
          {{ report.baby.gender === 'girl' ? '女孩' : '男孩' }}
        </p>

        <h2 class="text-sm font-bold text-cocoa mt-5 mb-2">汇总</h2>
        <ul class="text-sm font-medium text-cocoa space-y-1 leading-relaxed">
          <li>喂奶 {{ report.summary.feeding.count }} 次 · 计量合计 {{ report.summary.feeding.totalMl }} ml
            （亲喂 {{ report.summary.feeding.byType.breast_milk }} / 奶粉 {{ report.summary.feeding.byType.formula }} / 深度水解 {{ report.summary.feeding.byType.hydrolyzed_formula || 0 }} / 瓶喂 {{ report.summary.feeding.byType.pumped_milk }}）</li>
          <li>体温 {{ report.summary.temperature.count }} 次 · 最高 {{ report.summary.temperature.max ?? '—' }}°C · ≥38°C {{ report.summary.temperature.feverCount }} 次</li>
          <li>用药/补剂 {{ report.summary.medicine.count }} 次</li>
          <li>尿布：小便 {{ report.diaperSummary.pee }} · 大便 {{ report.diaperSummary.poop }} · 合计记录 {{ report.diaperSummary.total }}</li>
          <li>成长测量 {{ report.summary.growth.count }} 次</li>
          <li>吐奶 {{ report.summary.spit?.count || 0 }} 次 · {{ report.summary.spit?.totalMl || 0 }} ml</li>
          <li>辅食 {{ report.summary.solid?.count || 0 }} 次 · 新食物 {{ report.summary.solid?.newCount || 0 }} 次</li>
          <li>妈妈饮食 {{ report.summary.diet?.count || 0 }} 条</li>
        </ul>

        <template v-if="report.highlights?.length">
          <h2 class="text-sm font-bold text-cocoa mt-5 mb-2">一眼结论</h2>
          <ul class="text-sm font-medium text-cocoa space-y-2 leading-relaxed">
            <li v-for="h in report.highlights" :key="h.id">
              <span class="font-extrabold">{{ h.title }}</span>
              <span class="text-cocoa-secondary"> · {{ h.text }}</span>
            </li>
          </ul>
        </template>

        <template v-if="report.temperature.length">
          <h2 class="text-sm font-bold text-cocoa mt-5 mb-2">体温明细</h2>
          <table class="w-full text-xs font-medium text-cocoa">
            <thead>
              <tr class="text-left text-muted border-b border-border-soft">
                <th class="py-1 pr-2">时间</th>
                <th class="py-1 pr-2">体温</th>
                <th class="py-1 pr-2">环境</th>
                <th class="py-1">备注</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(t, i) in report.temperature" :key="i" class="border-b border-border-soft/60">
                <td class="py-1.5 pr-2 whitespace-nowrap">{{ dayjs(t.timestamp).format('M/D HH:mm') }}</td>
                <td class="py-1.5 pr-2 tabular-nums">{{ t.value }}</td>
                <td class="py-1.5 pr-2 tabular-nums">{{ t.ambient != null ? t.ambient : '—' }}</td>
                <td class="py-1.5">{{ t.remark || '—' }}</td>
              </tr>
            </tbody>
          </table>
        </template>

        <template v-if="report.medicine.length">
          <h2 class="text-sm font-bold text-cocoa mt-5 mb-2">用药明细</h2>
          <table class="w-full text-xs font-medium text-cocoa">
            <thead>
              <tr class="text-left text-muted border-b border-border-soft">
                <th class="py-1 pr-2">时间</th>
                <th class="py-1 pr-2">名称</th>
                <th class="py-1">用量</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(m, i) in report.medicine" :key="i" class="border-b border-border-soft/60">
                <td class="py-1.5 pr-2 whitespace-nowrap">{{ dayjs(m.timestamp).format('M/D HH:mm') }}</td>
                <td class="py-1.5 pr-2">{{ m.name }}</td>
                <td class="py-1.5">{{ m.dose || '—' }}</td>
              </tr>
            </tbody>
          </table>
        </template>

        <template v-if="report.growth.length">
          <h2 class="text-sm font-bold text-cocoa mt-5 mb-2">成长</h2>
          <table class="w-full text-xs font-medium text-cocoa">
            <thead>
              <tr class="text-left text-muted border-b border-border-soft">
                <th class="py-1 pr-2">日期</th>
                <th class="py-1 pr-2">体重 kg</th>
                <th class="py-1">身长 cm</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(g, i) in report.growth" :key="i" class="border-b border-border-soft/60">
                <td class="py-1.5 pr-2">{{ g.record_date }}</td>
                <td class="py-1.5 pr-2 tabular-nums">{{ g.weight ?? '—' }}</td>
                <td class="py-1.5 tabular-nums">{{ g.height ?? '—' }}</td>
              </tr>
            </tbody>
          </table>
        </template>

        <template v-if="report.spit?.length">
          <h2 class="text-sm font-bold text-cocoa mt-5 mb-2">吐奶明细</h2>
          <table class="w-full text-xs font-medium text-cocoa">
            <thead>
              <tr class="text-left text-muted border-b border-border-soft">
                <th class="py-1 pr-2">时间</th>
                <th class="py-1 pr-2">量 ml</th>
                <th class="py-1">备注</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(s, i) in report.spit" :key="'spit-' + i" class="border-b border-border-soft/60">
                <td class="py-1.5 pr-2 whitespace-nowrap">{{ dayjs(s.timestamp).format('M/D HH:mm') }}</td>
                <td class="py-1.5 pr-2 tabular-nums">{{ s.amount }}</td>
                <td class="py-1.5">{{ s.remark || '—' }}</td>
              </tr>
            </tbody>
          </table>
        </template>

        <template v-if="report.solid?.length">
          <h2 class="text-sm font-bold text-cocoa mt-5 mb-2">辅食明细</h2>
          <table class="w-full text-xs font-medium text-cocoa">
            <thead>
              <tr class="text-left text-muted border-b border-border-soft">
                <th class="py-1 pr-2">时间</th>
                <th class="py-1 pr-2">食物</th>
                <th class="py-1">量</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(s, i) in report.solid" :key="'solid-' + i" class="border-b border-border-soft/60">
                <td class="py-1.5 pr-2 whitespace-nowrap">{{ dayjs(s.timestamp).format('M/D HH:mm') }}</td>
                <td class="py-1.5 pr-2">
                  {{ s.food }}{{ s.is_new ? ' · 新' : '' }}{{ SOLID_TEXTURE_LABELS[s.texture] ? ` · ${SOLID_TEXTURE_LABELS[s.texture]}` : '' }}
                </td>
                <td class="py-1.5 tabular-nums">
                  {{ s.amount != null ? `${s.amount}${s.unit || ''}` : '—' }}
                </td>
              </tr>
            </tbody>
          </table>
        </template>

        <template v-if="report.diet?.length">
          <h2 class="text-sm font-bold text-cocoa mt-5 mb-2">妈妈饮食明细</h2>
          <table class="w-full text-xs font-medium text-cocoa">
            <thead>
              <tr class="text-left text-muted border-b border-border-soft">
                <th class="py-1 pr-2">时间</th>
                <th class="py-1 pr-2">食物</th>
                <th class="py-1">量</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(d, i) in report.diet" :key="'diet-' + i" class="border-b border-border-soft/60">
                <td class="py-1.5 pr-2 whitespace-nowrap">{{ dayjs(d.timestamp).format('M/D HH:mm') }}</td>
                <td class="py-1.5 pr-2">{{ d.food }}</td>
                <td class="py-1.5 tabular-nums">
                  {{ d.amount != null ? `${d.amount}${d.unit || ''}` : '—' }}
                </td>
              </tr>
            </tbody>
          </table>
        </template>

        <template v-if="report.feeding.length">
          <h2 class="text-sm font-bold text-cocoa mt-5 mb-2">喂奶明细</h2>
          <table class="w-full text-xs font-medium text-cocoa">
            <thead>
              <tr class="text-left text-muted border-b border-border-soft">
                <th class="py-1 pr-2">时间</th>
                <th class="py-1 pr-2">类型</th>
                <th class="py-1">量/时长</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(f, i) in report.feeding" :key="'feed-' + i" class="border-b border-border-soft/60">
                <td class="py-1.5 pr-2 whitespace-nowrap">{{ dayjs(f.timestamp).format('M/D HH:mm') }}</td>
                <td class="py-1.5 pr-2">
                  {{ TYPE_LABEL[f.type] || f.type }}<template v-if="f.type === 'hydrolyzed_formula' && formatHydrolyzedRegionShort(f.formula_region || f.formulaRegion, f.formula_mix_hk_pct ?? f.formulaMixHkPct)">·{{ formatHydrolyzedRegionShort(f.formula_region || f.formulaRegion, f.formula_mix_hk_pct ?? f.formulaMixHkPct) }}</template>
                </td>
                <td class="py-1.5">
                  <template v-if="f.type === 'breast_milk'">{{ f.duration ? f.duration + ' 分' : (f.remark || '亲喂') }}</template>
                  <template v-else>{{ f.amount != null ? f.amount + ' ml' : '—' }}</template>
                </td>
              </tr>
            </tbody>
          </table>
        </template>

        <p class="text-[10px] font-medium text-muted mt-6">
          由 Baby Tracker 导出 · {{ dayjs(report.exportedAt).format('YYYY-MM-DD HH:mm') }} · 仅供就诊参考
        </p>
      </div>
    </div>
  </div>
</template>

<style>
@media print {
  .no-print,
  .app-tabbar,
  .van-tabbar {
    display: none !important;
  }
  .export-page {
    background: white !important;
  }
  .print-area .card {
    box-shadow: none !important;
    border: none !important;
  }
}
</style>
