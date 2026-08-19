import { Router } from 'express'
import dayjs from 'dayjs'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import { requireRecordTimestamp } from '../lib/recordTimestamp.js'

const router = Router()
router.use(authMiddleware)

router.get('/today', (req, res) => {
  const today = dayjs().format('YYYY-MM-DD')
  const rows = db
    .prepare(
      `SELECT * FROM awake_records
       WHERE family_id = ? AND date(timestamp) = ?
       ORDER BY timestamp DESC`
    )
    .all(req.family.id, today)
  res.json({ records: rows })
})

router.post('/', (req, res) => {
  const raw = req.body.timestamp || dayjs().format('YYYY-MM-DD HH:mm:ss')
  const timestamp = requireRecordTimestamp(req, res, raw)
  if (!timestamp) return
  const remark = req.body.remark || '醒了'
  const result = db
    .prepare(
      `INSERT INTO awake_records (family_id, member_id, timestamp, remark)
       VALUES (?, ?, ?, ?)`
    )
    .run(req.family.id, req.member.id, timestamp, remark)

  const record = db.prepare('SELECT * FROM awake_records WHERE id = ?').get(result.lastInsertRowid)
  res.status(201).json(record)
})

router.delete('/:id', (req, res) => {
  const row = db
    .prepare('SELECT * FROM awake_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!row) return res.status(404).json({ error: '记录不存在' })
  db.prepare('DELETE FROM awake_records WHERE id = ?').run(req.params.id)
  res.json({ success: true })
})

export default router
