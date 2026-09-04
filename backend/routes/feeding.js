import { Router } from 'express'
import dayjs from 'dayjs'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import { notifyNewRecord } from '../services/notification.js'
import { checkFeedingReminder } from '../services/feedingReminder.js'
import { requireRecordTimestamp } from '../lib/recordTimestamp.js'
import {
  FEEDING_TYPE_LABELS,
  isValidFeedingType,
  normalizeFormulaRegion,
  normalizeFormulaMixHkPct,
  formulaRegionNotifyTag,
} from '../lib/feedingTypes.js'

const router = Router()
router.use(authMiddleware)

const TYPE_LABELS = FEEDING_TYPE_LABELS

router.get('/last', (req, res) => {
  const last = db
    .prepare(
      `SELECT * FROM feeding_records
       WHERE family_id = ?
       ORDER BY timestamp DESC LIMIT 1`
    )
    .get(req.family.id)

  if (!last) {
    return res.json({ last: null, status: null })
  }

  const deltaHours = dayjs().diff(dayjs(last.timestamp), 'minute') / 60
  const reminder = checkFeedingReminder(req.family.id, req.family.baby_name)

  res.json({
    last: {
      id: last.id,
      timestamp: last.timestamp,
      type: last.type,
      amount: last.amount,
      duration: last.duration,
      remark: last.remark,
      formulaRegion: last.formula_region || null,
      formulaMixHkPct: last.formula_mix_hk_pct ?? null,
    },
    deltaHours: Math.round(deltaHours * 10) / 10,
    reminder,
  })
})

router.get('/today', (req, res) => {
  const today = dayjs().format('YYYY-MM-DD')
  const records = db
    .prepare(
      `SELECT f.*, m.role as member_role FROM feeding_records f
       LEFT JOIN members m ON f.member_id = m.id
       WHERE f.family_id = ? AND date(f.timestamp) = ?
       ORDER BY f.timestamp DESC`
    )
    .all(req.family.id, today)

  const totalMl = records.reduce((sum, r) => sum + (r.amount || 0), 0)
  const count = records.length

  res.json({ records, totalMl, count })
})

router.post('/', async (req, res) => {
  const { timestamp, type, amount, duration, remark, formulaRegion, formulaMixHkPct } = req.body

  if (!type) {
    return res.status(400).json({ error: '请填写喂奶时间和类型' })
  }

  if (!isValidFeedingType(type)) {
    return res.status(400).json({ error: '无效的喂奶类型' })
  }

  const ts = requireRecordTimestamp(req, res, timestamp)
  if (!ts) return

  const region = normalizeFormulaRegion(type, formulaRegion)
  const mixPct = normalizeFormulaMixHkPct(region, formulaMixHkPct)

  const result = db
    .prepare(
      `INSERT INTO feeding_records (family_id, member_id, timestamp, type, amount, duration, remark, formula_region, formula_mix_hk_pct)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.family.id,
      req.member.id,
      ts,
      type,
      amount ?? null,
      duration ?? null,
      remark ?? null,
      region,
      mixPct
    )

  const record = db
    .prepare('SELECT * FROM feeding_records WHERE id = ?')
    .get(result.lastInsertRowid)

  const regionTag = type === 'hydrolyzed_formula' ? formulaRegionNotifyTag(region, mixPct) : ''
  const summary =
    type === 'breast_milk'
      ? `母乳亲喂 ${duration ? duration + '分钟' : ''}${remark ? ' · ' + remark : ''}`
      : `${TYPE_LABELS[type]}${regionTag} ${amount}ml${remark ? ' · ' + remark : ''}`

  notifyNewRecord(req.family.baby_name, req.member.role, '喂奶', summary, req.family).catch(console.error)

  res.status(201).json(record)
})

router.put('/:id', (req, res) => {
  const existing = db
    .prepare('SELECT * FROM feeding_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!existing) return res.status(404).json({ error: '记录不存在' })

  const { timestamp, type, amount, duration, remark, formulaRegion, formulaMixHkPct } = req.body
  const nextType = type || existing.type
  if (!isValidFeedingType(nextType)) {
    return res.status(400).json({ error: '无效的喂奶类型' })
  }

  let nextTs = existing.timestamp
  if (timestamp) {
    const ts = requireRecordTimestamp(req, res, timestamp)
    if (!ts) return
    nextTs = ts
  }

  const nextRegion =
    formulaRegion !== undefined
      ? normalizeFormulaRegion(nextType, formulaRegion)
      : normalizeFormulaRegion(nextType, existing.formula_region)

  const nextMixPct =
    formulaMixHkPct !== undefined || formulaRegion !== undefined || type !== undefined
      ? normalizeFormulaMixHkPct(
          nextRegion,
          formulaMixHkPct !== undefined ? formulaMixHkPct : existing.formula_mix_hk_pct
        )
      : normalizeFormulaMixHkPct(nextRegion, existing.formula_mix_hk_pct)

  db.prepare(
    `UPDATE feeding_records SET timestamp = ?, type = ?, amount = ?, duration = ?, remark = ?, formula_region = ?, formula_mix_hk_pct = ?
     WHERE id = ?`
  ).run(
    nextTs,
    nextType,
    amount !== undefined ? amount : existing.amount,
    duration !== undefined ? duration : existing.duration,
    remark !== undefined ? remark : existing.remark,
    nextRegion,
    nextMixPct,
    existing.id
  )

  res.json(db.prepare('SELECT * FROM feeding_records WHERE id = ?').get(existing.id))
})

router.delete('/:id', (req, res) => {
  const record = db
    .prepare('SELECT * FROM feeding_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)

  if (!record) {
    return res.status(404).json({ error: '记录不存在' })
  }

  db.prepare('DELETE FROM feeding_records WHERE id = ?').run(req.params.id)
  res.json({ success: true })
})

export default router
