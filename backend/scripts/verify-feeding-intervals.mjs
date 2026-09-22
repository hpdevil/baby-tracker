/**
 * 喂奶间隔统计自检（无 DB）
 * 运行：node scripts/verify-feeding-intervals.mjs
 */
import {
  buildFeedingIntervalSeries,
  intervalExcludeAboveHours,
  septemberCutoff,
  INTERVAL_EXCLUDE_ABOVE_HOURS,
  INTERVAL_EXCLUDE_ABOVE_HOURS_THROUGH_AUG,
} from '../shared/feedingIntervals.js'

function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}

const birth = '2026-05-01'
assert(septemberCutoff(birth) === '2026-09-01', 'cutoff Sept 1 after May birth')
assert(intervalExcludeAboveHours('2026-08-31', birth) === INTERVAL_EXCLUDE_ABOVE_HOURS_THROUGH_AUG, 'Aug 31 → 6h')
assert(intervalExcludeAboveHours('2026-09-01', birth) === INTERVAL_EXCLUDE_ABOVE_HOURS, 'Sep 1 → 12h')

// 8 月底：8h 当漏记；9 月：8h 进最长、不进日均
{
  const ts = [
    '2026-08-31 08:00:00',
    '2026-08-31 16:00:00',
    '2026-09-01 08:00:00',
    '2026-09-01 16:00:00',
  ]
  const { data, summary } = buildFeedingIntervalSeries(ts, ['2026-08-31', '2026-09-01'], {
    birthDate: birth,
  })
  assert(data[0].maxHours == null && data[0].avgHours == null, 'Aug 8h gap excluded')
  assert(data[1].maxHours === 8 && data[1].avgHours == null, 'Sep 8h in max only')
  assert(summary.excludedLongCount >= 1, 'excluded at least Aug gap')
}

// 日均不含过夜（>6h）；归属后一顿所在日
{
  const ts = [
    '2026-09-10 08:00:00',
    '2026-09-10 11:00:00', // 3h
    '2026-09-10 14:00:00', // 3h
    '2026-09-11 08:00:00', // 18h overnight → exclude >12
    '2026-09-11 11:00:00', // 3h
  ]
  const { data, summary } = buildFeedingIntervalSeries(ts, ['2026-09-10', '2026-09-11'], {
    birthDate: birth,
  })
  assert(data[0].avgHours === 3, `Sep10 avg 3 got ${data[0].avgHours}`)
  assert(data[0].maxHours === 3, 'Sep10 max 3')
  assert(data[1].avgHours === 3, `Sep11 avg 3 got ${data[1].avgHours}`)
  assert(summary.excludedLongCount === 1, '18h overnight excluded')
}

// >12h 完全剔除；6–12h 在 9 月进最长
{
  const ts = [
    '2026-09-05 08:00:00',
    '2026-09-05 20:00:00', // 12h → keep in max (not >12)
    '2026-09-06 10:00:00', // 14h → exclude
  ]
  const { data, summary } = buildFeedingIntervalSeries(ts, ['2026-09-05', '2026-09-06'], {
    birthDate: birth,
  })
  assert(data[0].maxHours === 12, `12h kept got ${data[0].maxHours}`)
  assert(data[0].avgHours == null, '12h not in avg')
  assert(data[1].maxHours == null, '14h excluded from Sep6')
  assert(summary.excludedLongCount === 1, 'one long exclude')
}

console.log('verify-feeding-intervals: ok')
