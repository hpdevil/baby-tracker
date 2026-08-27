<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import dayjs from 'dayjs'
import { showFailToast } from 'vant'
import { familyApi } from '../api'
import PageHeader from '../components/PageHeader.vue'

const router = useRouter()

const from = ref(dayjs().subtract(6, 'day').format('YYYY-MM-DD'))
const to = ref(dayjs().format('YYYY-MM-DD'))
const loading = ref(false)
const report = ref(null)

import { TYPE_LABELS_EXPORT as TYPE_LABEL } from '../lib/feedingTypes'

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
</script>

<template>
  <div class="export-page pb-10 bg-warm min-h-screen">
    <div class="no-print">
      <PageHeader title="导出给医生" />
      <div class="px-4 md:px-6 space-y-3 mb-4">
        <p class="text-xs font-medium text-muted leading-relaxed">
          选择日期范围后生成简洁摘要，可打印或系统对话框存为 PDF。
        </p>
        <div class="card p-4 grid grid-cols-2 gap-3">
          <label class="block">
            <span class="text-xs font-bold text-muted">开始</span>
            <input v-model="from" type="date" class="mt-1 w-full py-2.5 px-3 rounded-xl border border-border-soft bg-surface font-semibold text-cocoa" />
          </label>
          <label class="block">
            <span class="text-xs font-bold text-muted">结束</span>
            <input v-model="to" type="date" class="mt-1 w-full py-2.5 px-3 rounded-xl border border-border-soft bg-surface font-semibold text-cocoa" />
          </label>
        </div>
        <div class="flex gap-2">
          <van-button block round class="!h-11 !font-bold" type="primary" :loading="loading" @click="load">生成</van-button>
          <van-button block round class="!h-11 !font-bold" :disabled="!report" @click="printReport">打印</van-button>
        </div>
        <button type="button" class="w-full py-2 text-sm font-bold text-btn-milk-text" @click="router.back()">返回</button>
      </div>
    </div>

    <div v-if="report" class="print-area px-4 md:px-6">
      <div class="card p-5 print:shadow-none print:border-0">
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
          <li>妈妈饮食 {{ report.summary.diet?.count || 0 }} 条</li>
        </ul>

        <template v-if="report.temperature.length">
          <h2 class="text-sm font-bold text-cocoa mt-5 mb-2">体温明细</h2>
          <table class="w-full text-xs font-medium text-cocoa">
            <thead>
              <tr class="text-left text-muted border-b border-border-soft">
                <th class="py-1 pr-2">时间</th>
                <th class="py-1 pr-2">℃</th>
                <th class="py-1">备注</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(t, i) in report.temperature" :key="i" class="border-b border-border-soft/60">
                <td class="py-1.5 pr-2 whitespace-nowrap">{{ dayjs(t.timestamp).format('M/D HH:mm') }}</td>
                <td class="py-1.5 pr-2 tabular-nums">{{ t.value }}</td>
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
              <tr v-for="(s, i) in report.spit" :key="i" class="border-b border-border-soft/60">
                <td class="py-1.5 pr-2 whitespace-nowrap">{{ dayjs(s.timestamp).format('M/D HH:mm') }}</td>
                <td class="py-1.5 pr-2 tabular-nums">{{ s.amount }}</td>
                <td class="py-1.5">{{ s.remark || '—' }}</td>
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
              <tr v-for="(d, i) in report.diet" :key="i" class="border-b border-border-soft/60">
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
          <h2 class="text-sm font-bold text-cocoa mt-5 mb-2">喂奶明细（节选）</h2>
          <table class="w-full text-xs font-medium text-cocoa">
            <thead>
              <tr class="text-left text-muted border-b border-border-soft">
                <th class="py-1 pr-2">时间</th>
                <th class="py-1 pr-2">类型</th>
                <th class="py-1">量/时长</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(f, i) in report.feeding" :key="i" class="border-b border-border-soft/60">
                <td class="py-1.5 pr-2 whitespace-nowrap">{{ dayjs(f.timestamp).format('M/D HH:mm') }}</td>
                <td class="py-1.5 pr-2">{{ TYPE_LABEL[f.type] || f.type }}</td>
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
