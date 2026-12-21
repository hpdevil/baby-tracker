import { Router } from 'express'
import dayjs from 'dayjs'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import {
  getGrowthReference,
  getFeedingRef,
  getSleepRef,
  TEMP_REF,
} from '../lib/reference.js'
import { handSleepSeries } from '../services/sleepEstimate.js'
import { feedingVolumeMl } from '../lib/breastMilkEstimate.js'
import { buildFeedingIntervalSeries } from '../shared/feedingIntervals.js'
import { generateStatsInterpretation, getStatsAiFamilyStatus } from '../lib/statsAi.js'

const router = Router()
router.use(authMiddleware)

function ageDays(birthDate) {
  return Math.max(0, dayjs().diff(dayjs(birthDate), 'day'))
}

function parseDays(query, fallback = 7) {
  const n = parseInt(query, 10)
  if (!Number.isFinite(n) || n < 1) return fallback
  return Math.min(n, 180)
}

/** 支持 ?days=N 或 ?from=&to=；起点不早于生日，跨度最多 180 天 */
function resolveLabels(req, { defaultDays = 7 } = {}) {
  const fromQ = String(req.query.from || '').trim()
  const toQ = String(req.query.to || '').trim()
  let end = dayjs().startOf('day')
  let start

  if (/^\d{4}-\d{2}-\d{2}$/.test(fromQ) && /^\d{4}-\d{2}-\d{2}$/.test(toQ)) {
    start = dayjs(fromQ).startOf('day')
    end = dayjs(toQ).startOf('day')
    if (end.isAfter(dayjs(), 'day')) end = dayjs().startOf('day')
    if (start.isAfter(end, 'day')) start = end
  } else {
    const days = parseDays(req.query.days, defaultDays)
    end = dayjs().startOf('day')
    start = end.subtract(days - 1, 'day')
  }

  const birth = req.family?.birth_date ? dayjs(req.family.birth_date).startOf('day') : null
  if (birth && start.isBefore(birth, 'day')) start = birth

  if (end.diff(start, 'day') > 179) {
    start = end.subtract(179, 'day')
    if (birth && start.isBefore(birth, 'day')) start = birth
  }

  const labels = []
  for (let d = start; !d.isAfter(end, 'day'); d = d.add(1, 'day')) {
    labels.push(d.format('YYYY-MM-DD'))
  }
  return labels.length ? labels : [end.format('YYYY-MM-DD')]
}

router.get('/feeding', (req, res) => {
  const labels = resolveLabels(req)
  const days = labels.length
  const startDate = labels[0]
  const age = ageDays(req.family.birth_date)
  const ref = getFeedingRef(age)

  const feedRows = db
    .prepare(
      `SELECT date(timestamp) as d, type, amount, duration
       FROM feeding_records
       WHERE family_id = ? AND date(timestamp) >= ?`
    )
    .all(req.family.id, startDate)

  const map = {}
  for (const r of feedRows) {
    if (!map[r.d]) map[r.d] = { total_ml: 0, estimated_ml: 0, count: 0 }
    const vol = feedingVolumeMl(r, age)
    map[r.d].total_ml += vol.ml
    if (vol.estimated) map[r.d].estimated_ml += vol.ml
    map[r.d].count += 1
  }

  const data = labels.map((d) => ({
    date: d,
    label: dayjs(d).format('M/D'),
    totalMl: map[d]?.total_ml || 0,
    estimatedMl: map[d]?.estimated_ml || 0,
    count: map[d]?.count || 0,
  }))

  res.json({ days, ageDays: age, data, reference: ref })
})

router.get('/feeding-intervals', (req, res) => {
  const labels = resolveLabels(req)
  const startDate = labels[0]
  const endDate = labels[labels.length - 1]
  const age = ageDays(req.family.birth_date)
  const ref = getFeedingRef(age)

  const rows = db
    .prepare(
      `SELECT timestamp FROM feeding_records
       WHERE family_id = ?
         AND date(timestamp) >= date(?, '-1 day')
         AND date(timestamp) <= ?
       ORDER BY timestamp ASC`
    )
    .all(req.family.id, startDate, endDate)

  const { data, summary } = buildFeedingIntervalSeries(
    rows.map((r) => r.timestamp),
    labels,
    { birthDate: req.family.birth_date }
  )

  res.json({
    days: labels.length,
    ageDays: age,
    data,
    summary,
    reference: {
      interval: ref.interval,
      intervalMinHours: ref.intervalMinHours,
      intervalMaxHours: ref.intervalMaxHours,
    },
  })
})

router.get('/feeding-types', (req, res) => {
  const labels = resolveLabels(req)
  const days = labels.length
  const startDate = labels[0]
  const age = ageDays(req.family.birth_date)

  const feedRows = db
    .prepare(
      `SELECT date(timestamp) as d, type, amount, duration, formula_region, formula_mix_hk_pct
       FROM feeding_records
       WHERE family_id = ? AND date(timestamp) >= ?`
    )
    .all(req.family.id, startDate)

  const chartKeys = [
    'breast_milk',
    'formula',
    'pumped_milk',
    'hydrolyzed_hk',
    'hydrolyzed_cn',
  ]

  function addMl(dayMap, key, ml, count = 0) {
    if (!dayMap[key]) dayMap[key] = { count: 0, totalMl: 0 }
    dayMap[key].count += count
    dayMap[key].totalMl += ml
  }

  function addTotal(key, ml, count = 0) {
    if (!totals[key]) return
    totals[key].count += count
    totals[key].totalMl += ml
  }

  const map = {}
  const totals = Object.fromEntries(chartKeys.map((t) => [t, { count: 0, totalMl: 0 }]))

  for (const r of feedRows) {
    if (!map[r.d]) {
      map[r.d] = Object.fromEntries(chartKeys.map((t) => [t, { count: 0, totalMl: 0 }]))
    }
    const vol = feedingVolumeMl(r, age)
    const ml = vol.ml

    if (r.type !== 'hydrolyzed_formula') {
      addMl(map[r.d], r.type, ml, 1)
      addTotal(r.type, ml, 1)
      continue
    }

    if (r.formula_region === 'cn') {
      addMl(map[r.d], 'hydrolyzed_cn', ml, 1)
      addTotal('hydrolyzed_cn', ml, 1)
    } else if (r.formula_region === 'mix') {
      const hkPct = Number.isFinite(Number(r.formula_mix_hk_pct))
        ? Math.round(Math.min(100, Math.max(0, Number(r.formula_mix_hk_pct))) / 10) * 10
        : 50
      const hkMl = Math.round(((ml * hkPct) / 100) * 10) / 10
      const cnMl = Math.round((ml - hkMl) * 10) / 10
      addMl(map[r.d], 'hydrolyzed_hk', hkMl, hkPct >= 50 ? 1 : 0)
      addMl(map[r.d], 'hydrolyzed_cn', cnMl, hkPct < 50 ? 1 : 0)
      addTotal('hydrolyzed_hk', hkMl, hkPct >= 50 ? 1 : 0)
      addTotal('hydrolyzed_cn', cnMl, hkPct < 50 ? 1 : 0)
    } else {
      addMl(map[r.d], 'hydrolyzed_hk', ml, 1)
      addTotal('hydrolyzed_hk', ml, 1)
    }
  }

  const data = labels.map((d) => ({
    date: d,
    label: dayjs(d).format('M/D'),
    byType: map[d] || Object.fromEntries(chartKeys.map((t) => [t, { count: 0, totalMl: 0 }])),
  }))

  res.json({ days, data, totals, keys: chartKeys })
})

router.get('/diaper', (req, res) => {
  const labels = resolveLabels(req)
  const days = labels.length
  const startDate = labels[0]

  // both：小便+1、大便+1
  const rows = db
    .prepare(
      `SELECT date(timestamp) as d,
              SUM(CASE WHEN type IN ('poop', 'both') THEN 1 ELSE 0 END) as poop,
              SUM(CASE WHEN type IN ('pee', 'both') THEN 1 ELSE 0 END) as pee,
              COUNT(*) as total
       FROM diaper_records
       WHERE family_id = ? AND date(timestamp) >= ?
       GROUP BY date(timestamp)`
    )
    .all(req.family.id, startDate)

  const map = Object.fromEntries(rows.map((r) => [r.d, r]))
  const data = labels.map((d) => ({
    date: d,
    label: dayjs(d).format('M/D'),
    poop: map[d]?.poop || 0,
    pee: map[d]?.pee || 0,
    total: map[d]?.total || 0,
  }))

  res.json({ days, data })
})

router.get('/sleep', (req, res) => {
  const labels = resolveLabels(req)
  const days = labels.length
  const ref = getSleepRef(ageDays(req.family.birth_date))
  const series = handSleepSeries(req.family.id, labels)
  const data = series.map((s) => ({
    date: s.date,
    label: s.label,
    minutes: s.minutes,
    estimatedMinutes: s.minutes,
    estimatedMinutesFullDay: s.minutes,
    awakeMinutes: 0,
  }))

  res.json({ days, data, reference: ref })
})

router.get('/temperature', (req, res) => {
  const labels = resolveLabels(req)
  const days = labels.length
  const startDate = labels[0]

  const rows = db
    .prepare(
      `SELECT date(timestamp) as d,
              AVG(value) as avg_value,
              MAX(value) as max_value,
              COUNT(*) as count
       FROM temperature_records
       WHERE family_id = ? AND date(timestamp) >= ?
       GROUP BY date(timestamp)`
    )
    .all(req.family.id, startDate)

  const map = Object.fromEntries(rows.map((r) => [r.d, r]))
  const data = labels.map((d) => ({
    date: d,
    label: dayjs(d).format('M/D'),
    avg: map[d] ? Math.round(map[d].avg_value * 10) / 10 : null,
    max: map[d]?.max_value ?? null,
    count: map[d]?.count || 0,
  }))

  res.json({ days, data, reference: TEMP_REF })
})

router.get('/pumping', (req, res) => {
  const labels = resolveLabels(req)
  const days = labels.length
  const startDate = labels[0]

  const rows = db
    .prepare(
      `SELECT date(timestamp) as d,
              SUM(COALESCE(amount_total, 0)) as total_ml,
              SUM(COALESCE(amount_left, 0)) as left_ml,
              SUM(COALESCE(amount_right, 0)) as right_ml,
              COUNT(*) as count
       FROM pumping_records
       WHERE family_id = ? AND date(timestamp) >= ?
       GROUP BY date(timestamp)`
    )
    .all(req.family.id, startDate)

  const map = Object.fromEntries(rows.map((r) => [r.d, r]))
  const data = labels.map((d) => ({
    date: d,
    label: dayjs(d).format('M/D'),
    totalMl: map[d]?.total_ml || 0,
    leftMl: map[d]?.left_ml || 0,
    rightMl: map[d]?.right_ml || 0,
    count: map[d]?.count || 0,
  }))

  const leftMl = data.reduce((s, d) => s + d.leftMl, 0)
  const rightMl = data.reduce((s, d) => s + d.rightMl, 0)
  const sideTotal = leftMl + rightMl
  const totals = {
    totalMl: data.reduce((s, d) => s + d.totalMl, 0),
    leftMl,
    rightMl,
    leftPct: sideTotal > 0 ? Math.round((leftMl / sideTotal) * 1000) / 10 : null,
    rightPct: sideTotal > 0 ? Math.round((rightMl / sideTotal) * 1000) / 10 : null,
  }

  res.json({ days, data, totals })
})

router.get('/spit', (req, res) => {
  const labels = resolveLabels(req)
  const days = labels.length
  const startDate = labels[0]

  const rows = db
    .prepare(
      `SELECT date(timestamp) as d,
              COUNT(*) as count,
              SUM(COALESCE(amount, 0)) as total_ml,
              SUM(CASE WHEN overflow = 1 THEN 1 ELSE 0 END) as overflow_count,
              SUM(CASE WHEN projectile = 1 THEN 1 ELSE 0 END) as projectile_count,
              SUM(CASE WHEN nose = 1 THEN 1 ELSE 0 END) as nose_count
       FROM spit_records
       WHERE family_id = ? AND date(timestamp) >= ?
       GROUP BY date(timestamp)`
    )
    .all(req.family.id, startDate)

  const map = Object.fromEntries(rows.map((r) => [r.d, r]))
  const data = labels.map((d) => ({
    date: d,
    label: dayjs(d).format('M/D'),
    count: map[d]?.count || 0,
    totalMl: map[d] ? Math.round(Number(map[d].total_ml) * 10) / 10 : 0,
    overflowCount: map[d]?.overflow_count || 0,
    projectileCount: map[d]?.projectile_count || 0,
    noseCount: map[d]?.nose_count || 0,
  }))

  res.json({ days, data })
})

router.get('/solids', (req, res) => {
  const labels = resolveLabels(req)
  const days = labels.length
  const startDate = labels[0]

  const rows = db
    .prepare(
      `SELECT date(timestamp) as d,
              COUNT(*) as count,
              SUM(CASE WHEN is_new = 1 THEN 1 ELSE 0 END) as new_count
       FROM solid_records
       WHERE family_id = ? AND date(timestamp) >= ?
       GROUP BY date(timestamp)`
    )
    .all(req.family.id, startDate)

  const map = Object.fromEntries(rows.map((r) => [r.d, r]))
  const data = labels.map((d) => ({
    date: d,
    label: dayjs(d).format('M/D'),
    count: map[d]?.count || 0,
    newCount: map[d]?.new_count || 0,
  }))

  res.json({ days, data })
})

router.get('/growth', (req, res) => {
  const labels = resolveLabels(req, { defaultDays: 180 })
  const days = labels.length
  const startDate = labels[0]
  const birthDate = req.family.birth_date
  const age = ageDays(birthDate)

  const records = db
    .prepare(
      `SELECT * FROM growth_records
       WHERE family_id = ? AND record_date >= ?
       ORDER BY record_date ASC`
    )
    .all(req.family.id, startDate)

  const enriched = records.map((r) => ({
    ...r,
    ageDays: Math.max(0, dayjs(r.record_date).diff(dayjs(birthDate), 'day')),
    ageMonths: Math.max(0, dayjs(r.record_date).diff(dayjs(birthDate), 'month', true)),
  }))

  const growthRef = getGrowthReference(req.family.gender)
  const monthIdx = Math.min(6, Math.max(0, Math.round(age / 30.44)))
  const weightBand = growthRef.weight.find((w) => w.month === monthIdx) || growthRef.weight[growthRef.weight.length - 1]
  const heightBand = growthRef.height.find((h) => h.month === monthIdx) || growthRef.height[growthRef.height.length - 1]

  const byDate = Object.fromEntries(enriched.map((r) => [r.record_date, r]))
  const series = labels.map((d) => ({
    date: d,
    label: dayjs(d).format('M/D'),
    weight: byDate[d]?.weight ?? null,
    height: byDate[d]?.height ?? null,
  }))

  res.json({
    days,
    ageDays: age,
    records: enriched,
    series,
    gender: growthRef.gender,
    genderLabel: growthRef.label,
    reference: {
      weight: growthRef.weight,
      height: growthRef.height,
      currentWeight: weightBand,
      currentHeight: heightBand,
    },
  })
})

router.post('/growth', (req, res) => {
  const { recordDate, weight, height, headCircumference, remark } = req.body
  if (!recordDate) return res.status(400).json({ error: '请填写日期' })
  if (weight == null && height == null && headCircumference == null) {
    return res.status(400).json({ error: '请至少填写体重或身长' })
  }

  db.prepare(
    `INSERT INTO growth_records (family_id, member_id, record_date, weight, height, head_circumference, remark)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(family_id, record_date) DO UPDATE SET
       weight = COALESCE(excluded.weight, growth_records.weight),
       height = COALESCE(excluded.height, growth_records.height),
       head_circumference = COALESCE(excluded.head_circumference, growth_records.head_circumference),
       remark = COALESCE(excluded.remark, growth_records.remark)`
  ).run(
    req.family.id,
    req.member.id,
    recordDate,
    weight ?? null,
    height ?? null,
    headCircumference ?? null,
    remark ?? null
  )

  const record = db
    .prepare('SELECT * FROM growth_records WHERE family_id = ? AND record_date = ?')
    .get(req.family.id, recordDate)

  res.status(201).json(record)
})

router.delete('/growth/:id', (req, res) => {
  const record = db
    .prepare('SELECT * FROM growth_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!record) return res.status(404).json({ error: '记录不存在' })
  db.prepare('DELETE FROM growth_records WHERE id = ?').run(req.params.id)
  res.json({ success: true })
})

router.get('/ai-status', (req, res) => {
  res.json(getStatsAiFamilyStatus(req.family.id))
})

router.post('/ai-interpret', async (req, res) => {
  try {
    const result = await generateStatsInterpretation(req.family.id, req.body?.summary || req.body)
    res.json(result)
  } catch (err) {
    const body = { error: err.message || '解读失败' }
    if (err.waitSec != null) body.waitSec = err.waitSec
    res.status(err.status || 500).json(body)
  }
})

export default router
