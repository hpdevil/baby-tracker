/**
 * 亲喂估算公式自检（无 DB）
 * 运行：node scripts/verify-breast-estimate.mjs
 */
import { estimateBreastMl, feedingVolumeMl } from '../lib/breastMilkEstimate.js'

function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}

// 日龄 14 天（旧公式 ≤7.5 分即顶到 90）
const age = 14
const m5 = estimateBreastMl(5, age)
const m10 = estimateBreastMl(10, age)
const m15 = estimateBreastMl(15, age)
const m20 = estimateBreastMl(20, age)

assert(m5 === 75, `5min expect 75 got ${m5}`) // 5*15
assert(m10 === 125, `10min expect 125 got ${m10}`) // 75 + 5*10
assert(m15 === 150, `15min expect 150 (cap) got ${m15}`) // 75+100=175 → cap 150
assert(m20 === 150, `20min expect 150 (cap) got ${m20}`)
assert(m5 < m10, 'short feed < medium feed')
assert(m10 <= m15, 'medium ≤ long (or cap)')

// 实测优先
const measured = feedingVolumeMl({ type: 'breast_milk', amount: 110, duration: 20 }, age)
assert(measured.ml === 110 && measured.estimated === false, 'measured amount wins')

const estimated = feedingVolumeMl({ type: 'breast_milk', amount: null, duration: 10 }, age)
assert(estimated.ml === 125 && estimated.estimated === true, 'duration estimate')

// 新生儿上限 100
assert(estimateBreastMl(20, 3) === 100, 'neonate cap 100')
// 2–3 月上限 180
assert(estimateBreastMl(30, 60) === 180, '2-3mo cap 180')

console.log('verify-breast-estimate: ok')
