import { Router } from 'express'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import { notifyNewRecord } from '../services/notification.js'
import { requireRecordTimestamp } from '../lib/recordTimestamp.js'

const router = Router()
router.use(authMiddleware)

const METHOD_LABELS = { armpit: '腋下', ear: '耳温', forehead: '额温' }

router.post('/', async (req, res) => {
  const { timestamp, value, method, remark } = req.body
  if (value == null) {
    return res.status(400).json({ error: '请填写时间和体温' })
  }
  const v = Number(value)
  if (Number.isNaN(v) || v < 34 || v > 42) {
    return res.status(400).json({ error: '体温数值无效（34-42°C）' })
  }

  const ts = requireRecordTimestamp(req, res, timestamp)
  if (!ts) return

  const result = db
    .prepare(
      `INSERT INTO temperature_records (family_id, member_id, timestamp, value, method, remark)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(req.family.id, req.member.id, ts, v, method ?? 'armpit', remark ?? null)

  const record = db.prepare('SELECT * FROM temperature_records WHERE id = ?').get(result.lastInsertRowid)
  const methodLabel = METHOD_LABELS[method] || '腋下'
  const status = v >= 38 ? '发热' : v >= 37.3 ? '低热' : '正常'
  notifyNewRecord(req.family.baby_name, req.member.role, '体温', `${methodLabel} ${v}°C · ${status}`, req.family).catch(console.error)
  res.status(201).json(record)
})

router.put('/:id', (req, res) => {
  const existing = db
    .prepare('SELECT * FROM temperature_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!existing) return res.status(404).json({ error: '记录不存在' })

  const { timestamp, value, method, remark } = req.body
  const v = value != null ? Number(value) : existing.value
  if (Number.isNaN(v) || v < 34 || v > 42) {
    return res.status(400).json({ error: '体温数值无效（34-42°C）' })
  }

  let nextTs = existing.timestamp
  if (timestamp) {
    const ts = requireRecordTimestamp(req, res, timestamp)
    if (!ts) return
    nextTs = ts
  }

  db.prepare(
    `UPDATE temperature_records SET timestamp = ?, value = ?, method = ?, remark = ?
     WHERE id = ?`
  ).run(
    nextTs,
    v,
    method || existing.method,
    remark !== undefined ? remark : existing.remark,
    existing.id
  )

  res.json(db.prepare('SELECT * FROM temperature_records WHERE id = ?').get(existing.id))
})

router.delete('/:id', (req, res) => {
  const record = db
    .prepare('SELECT * FROM temperature_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!record) return res.status(404).json({ error: '记录不存在' })
  db.prepare('DELETE FROM temperature_records WHERE id = ?').run(req.params.id)
  res.json({ success: true })
})

export default router
