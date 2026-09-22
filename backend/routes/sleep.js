import { Router } from 'express'
import dayjs from 'dayjs'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import { notifyNewRecord } from '../services/notification.js'
import { requireRecordTimestamp } from '../lib/recordTimestamp.js'

const router = Router()
router.use(authMiddleware)

router.get('/active', (req, res) => {
  const active = db
    .prepare(
      `SELECT * FROM sleep_records
       WHERE family_id = ? AND end_time IS NULL
       ORDER BY start_time DESC LIMIT 1`
    )
    .get(req.family.id)
  res.json({ active: active || null })
})

router.post('/start', async (req, res) => {
  const existing = db
    .prepare('SELECT id FROM sleep_records WHERE family_id = ? AND end_time IS NULL')
    .get(req.family.id)
  if (existing) {
    return res.status(400).json({ error: '已有进行中的睡眠记录，请先结束' })
  }

  const startTime = dayjs().format('YYYY-MM-DD HH:mm:ss')
  const result = db
    .prepare(
      `INSERT INTO sleep_records (family_id, member_id, start_time)
       VALUES (?, ?, ?)`
    )
    .run(req.family.id, req.member.id, startTime)

  const record = db.prepare('SELECT * FROM sleep_records WHERE id = ?').get(result.lastInsertRowid)
  notifyNewRecord(req.family.baby_name, req.member.role, '睡觉', '开始睡眠计时', req.family).catch(console.error)
  res.status(201).json(record)
})

router.post('/:id/end', (req, res) => {
  const record = db
    .prepare('SELECT * FROM sleep_records WHERE id = ? AND family_id = ? AND end_time IS NULL')
    .get(req.params.id, req.family.id)
  if (!record) return res.status(404).json({ error: '记录不存在或已结束' })

  const { position } = req.body || {}
  const endTime = dayjs().format('YYYY-MM-DD HH:mm:ss')
  const duration = dayjs(endTime).diff(dayjs(record.start_time), 'minute')

  db.prepare('UPDATE sleep_records SET end_time = ?, duration = ?, position = COALESCE(?, position) WHERE id = ?').run(
    endTime,
    duration,
    position ?? null,
    record.id
  )

  const updated = db.prepare('SELECT * FROM sleep_records WHERE id = ?').get(record.id)
  res.json(updated)
})

/** 误触撤销：把刚结束的睡眠重新打开（同家庭只能有一段进行中） */
router.post('/:id/reopen', (req, res) => {
  const record = db
    .prepare('SELECT * FROM sleep_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!record) return res.status(404).json({ error: '记录不存在' })
  if (!record.end_time) return res.status(400).json({ error: '这段睡眠还在计时中' })

  const otherOpen = db
    .prepare('SELECT id FROM sleep_records WHERE family_id = ? AND end_time IS NULL AND id != ?')
    .get(req.family.id, record.id)
  if (otherOpen) {
    return res.status(400).json({ error: '已有进行中的睡眠，无法撤销' })
  }

  db.prepare('UPDATE sleep_records SET end_time = NULL, duration = NULL WHERE id = ?').run(record.id)
  const updated = db.prepare('SELECT * FROM sleep_records WHERE id = ?').get(record.id)
  res.json(updated)
})

router.post('/', (req, res) => {
  const { startTime, endTime, duration, position } = req.body
  if (!startTime || !endTime) {
    return res.status(400).json({ error: '请填写开始和结束时间' })
  }

  const start = requireRecordTimestamp(req, res, startTime)
  if (!start) return
  const end = requireRecordTimestamp(req, res, endTime)
  if (!end) return
  if (dayjs(end).isBefore(dayjs(start))) {
    return res.status(400).json({ error: '结束时间须晚于开始时间' })
  }

  const mins = duration ?? dayjs(end).diff(dayjs(start), 'minute')
  const result = db
    .prepare(
      `INSERT INTO sleep_records (family_id, member_id, start_time, end_time, duration, position)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(req.family.id, req.member.id, start, end, mins, position ?? null)

  const record = db.prepare('SELECT * FROM sleep_records WHERE id = ?').get(result.lastInsertRowid)
  notifyNewRecord(req.family.baby_name, req.member.role, '睡觉', `睡眠 ${mins} 分钟`, req.family).catch(console.error)
  res.status(201).json(record)
})

router.delete('/:id', (req, res) => {
  const record = db
    .prepare('SELECT * FROM sleep_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!record) return res.status(404).json({ error: '记录不存在' })
  db.prepare('DELETE FROM sleep_records WHERE id = ?').run(req.params.id)
  res.json({ success: true })
})

export default router
