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
import { estimateSleepMinutes, estimateSleepSeries } from '../services/sleepEstimate.js'
import { feedingVolumeMl } from '../lib/breastMilkEstimate.js'

const router = Router()
router.use(authMiddleware)

function ageDays(birthDate) {
  return Math.max(0, dayjs().diff(dayjs(birthDate), 'day'))
}

function dateRange(days) {
  const end = dayjs()
  const start = end.subtract(days - 1, 'day')
  const labels = []
  for (let i = 0; i < days; i++) {
    labels.push(start.add(i, 'day').format('YYYY-MM-DD'))
  }
  return labels
}

function parseDays(query) {
  const n = parseInt(query, 10)
  if (!Number.isFinite(n) || n < 1) return 7
  return Math.min(n, 180)
}

router.get('/feeding', (req, res) => {
  const days = parseDays(req.query.days)
  const labels = dateRange(days)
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

router.get('/feeding-types', (req, res) => {
  const days = parseDays(req.query.days)
  const labels = dateRange(days)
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
  const days = parseDays(req.query.days)
  const labels = dateRange(days)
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
  const days = parseDays(req.query.days)
  const labels = dateRange(days)
  const startDate = labels[0]
  const ref = getSleepRef(ageDays(req.family.birth_date))

  const rows = db
    .prepare(
      `SELECT date(start_time) as d, SUM(COALESCE(duration, 0)) as minutes
       FROM sleep_records
       WHERE family_id = ? AND date(start_time) >= ? AND end_time IS NOT NULL
       GROUP BY date(start_time)`
    )
    .all(req.family.id, startDate)

  const map = Object.fromEntries(rows.map((r) => [r.d, r]))
  // Charts: past days = full-day; today = so-far (see estimateSleepSeries)
  const series = estimateSleepSeries(req.family.id, labels)
  const data = series.map((s) => ({
    date: s.date,
    label: s.label,
    minutes: map[s.date]?.minutes || 0,
    estimatedMinutes: s.estimatedMinutes,
    estimatedMinutesFullDay: s.estimatedMinutesFullDay,
    awakeMinutes: s.awakeMinutes,
  }))

  res.json({ days, data, reference: ref })
})

/** 本周一至今天汇总 */
export function buildWeeklySummary(familyId, birthDate) {
  const today = dayjs()
  // dayjs: 0=周日 … 用周一为一周开始
  const dow = today.day()
  const mondayOffset = dow === 0 ? 6 : dow - 1
  const monday = today.subtract(mondayOffset, 'day').startOf('day')
  const from = monday.format('YYYY-MM-DD')
  const to = today.format('YYYY-MM-DD')
  const labels = []
  for (let d = monday; !d.isAfter(today, 'day'); d = d.add(1, 'day')) {
    labels.push(d.format('YYYY-MM-DD'))
  }

  const feeding = db
    .prepare(
      `SELECT COUNT(*) AS count, SUM(COALESCE(amount, 0)) AS total_ml
       FROM feeding_records
       WHERE family_id = ? AND date(timestamp) >= ? AND date(timestamp) <= ?`
    )
    .get(familyId, from, to)

  const pumping = db
    .prepare(
      `SELECT COUNT(*) AS count, SUM(COALESCE(amount_total, 0)) AS total_ml
       FROM pumping_records
       WHERE family_id = ? AND date(timestamp) >= ? AND date(timestamp) <= ?`
    )
    .get(familyId, from, to)

  const diaper = db
    .prepare(
      `SELECT
         SUM(CASE WHEN type IN ('pee', 'both') THEN 1 ELSE 0 END) AS pee,
         SUM(CASE WHEN type IN ('poop', 'both') THEN 1 ELSE 0 END) AS poop
       FROM diaper_records
       WHERE family_id = ? AND date(timestamp) >= ? AND date(timestamp) <= ?`
    )
    .get(familyId, from, to)

  let estimatedSleepMinutes = 0
  let estimatedDays = 0
  const todayStr = today.format('YYYY-MM-DD')
  for (const d of labels) {
    const est = estimateSleepMinutes(familyId, d)
    // Weekly: past days full-day; today so-far (aligned with home「此刻」)
    const mins =
      d === todayStr ? est.estimatedSleepMinutesSoFar : est.estimatedMinutesFullDay
    if (mins != null) {
      estimatedSleepMinutes += mins
      estimatedDays += 1
    }
  }

  const temp = db
    .prepare(
      `SELECT MAX(value) AS max_value,
              SUM(CASE WHEN value >= ? THEN 1 ELSE 0 END) AS fever_count,
              COUNT(*) AS count
       FROM temperature_records
       WHERE family_id = ? AND date(timestamp) >= ? AND date(timestamp) <= ?`
    )
    .get(TEMP_REF.fever, familyId, from, to)

  const medicine = db
    .prepare(
      `SELECT COUNT(*) AS count
       FROM medicine_records
       WHERE family_id = ? AND date(timestamp) >= ? AND date(timestamp) <= ?`
    )
    .get(familyId, from, to)

  const spit = db
    .prepare(
      `SELECT COUNT(*) AS count, SUM(COALESCE(amount, 0)) AS total_ml
       FROM spit_records
       WHERE family_id = ? AND date(timestamp) >= ? AND date(timestamp) <= ?`
    )
    .get(familyId, from, to)

  const diet = db
    .prepare(
      `SELECT COUNT(*) AS count
       FROM diet_records
       WHERE family_id = ? AND date(timestamp) >= ? AND date(timestamp) <= ?`
    )
    .get(familyId, from, to)

  return {
    from,
    to,
    days: labels.length,
    ageDays: birthDate ? Math.max(0, today.diff(dayjs(birthDate), 'day')) : null,
    feeding: {
      count: feeding?.count || 0,
      totalMl: feeding?.total_ml || 0,
    },
    pumping: {
      count: pumping?.count || 0,
      totalMl: pumping?.total_ml || 0,
    },
    diaper: {
      pee: diaper?.pee || 0,
      poop: diaper?.poop || 0,
    },
    sleep: {
      estimatedMinutes: estimatedDays ? estimatedSleepMinutes : null,
      estimatedDays,
      avgEstimatedMinutes: estimatedDays
        ? Math.round(estimatedSleepMinutes / estimatedDays)
        : null,
    },
    temperature: {
      max: temp?.max_value ?? null,
      feverCount: temp?.fever_count || 0,
      count: temp?.count || 0,
    },
    medicine: {
      count: medicine?.count || 0,
    },
    spit: {
      count: spit?.count || 0,
      totalMl: spit?.total_ml || 0,
    },
    diet: {
      count: diet?.count || 0,
    },
  }
}

router.get('/weekly', (req, res) => {
  res.json(buildWeeklySummary(req.family.id, req.family.birth_date))
})

router.get('/temperature', (req, res) => {
  const days = parseDays(req.query.days)
  const labels = dateRange(days)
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
  const days = parseDays(req.query.days)
  const labels = dateRange(days)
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
  const days = parseDays(req.query.days)
  const labels = dateRange(days)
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

router.get('/growth', (req, res) => {
  const days = parseDays(req.query.days || 180)
  const labels = dateRange(days)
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

export default router
