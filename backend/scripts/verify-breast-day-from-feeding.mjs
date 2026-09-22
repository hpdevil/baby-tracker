/**
 * 亲喂 → 转奶母乳顿汇总自检
 * 运行：node scripts/verify-breast-day-from-feeding.mjs
 */
import {
  buildBreastDaysFromFeedings,
  mergeBreastDays,
} from '../shared/breastDayFromFeeding.js'

function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}

const birth = '2026-05-01'
const rows = [
  { timestamp: '2026-09-10 08:00:00', type: 'breast_milk', duration: 10, amount: null },
  { timestamp: '2026-09-10 12:00:00', type: 'breast_milk', duration: 10, amount: null },
  { timestamp: '2026-09-10 18:00:00', type: 'formula', amount: 120 },
  { timestamp: '2026-09-11 09:00:00', type: 'breast_milk', amount: 90, duration: 20 },
]

const days = buildBreastDaysFromFeedings(rows, birth)
assert(days.length === 2, `expect 2 days got ${days.length}`)
assert(days[0].date === '2026-09-11', 'newest first')
assert(days[0].feeds === 1 && days[0].ml === 90 && days[0].estimated === false, 'measured wins')
assert(days[1].date === '2026-09-10' && days[1].feeds === 2, 'two breast feeds')
assert(days[1].estimated === true && days[1].ml === 250, `est 125*2=250 got ${days[1].ml}`)

const merged = mergeBreastDays(days, [
  { date: '2026-09-09', feeds: 2, ml: 100 },
  { date: '2026-09-10', feeds: 9, ml: 999 }, // feeding wins
])
assert(merged.find((d) => d.date === '2026-09-09')?.fromFeeding === false, 'manual kept')
assert(merged.find((d) => d.date === '2026-09-10')?.feeds === 2, 'feeding overrides manual')
assert(merged.find((d) => d.date === '2026-09-10')?.fromFeeding === true, 'from feeding flag')

console.log('verify-breast-day-from-feeding: ok')
