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

  const rows = db
    .prepare(
      `SELECT date(timestamp) as d,
              SUM(COALESCE(amount, 0)) as total_ml,
              COUNT(*) as count
       FROM feeding_records
       WHERE family_id = ? AND date(timestamp) >= ?
       GROUP BY date(timestamp)`
    )
    .all(req.family.id, startDate)

  const map = Object.fromEntries(rows.map((r) => [r.d, r]))
  const data = labels.map((d) => ({
    date: d,
    label: dayjs(d).format('M/D'),
    totalMl: map[d]?.total_ml || 0,
    count: map[d]?.count || 0,
  }))

  res.json({ days, ageDays: age, data, reference: ref })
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
  const data = labels.map((d) => ({
    date: d,
    label: dayjs(d).format('M/D'),
    minutes: map[d]?.minutes || 0,
  }))

  res.json({ days, data, reference: ref })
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
    count: map[d]?.count || 0,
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
