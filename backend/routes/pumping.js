import { Router } from 'express'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import { notifyNewRecord } from '../services/notification.js'
import { requireRecordTimestamp } from '../lib/recordTimestamp.js'

const router = Router()
router.use(authMiddleware)

function calcTotal(left, right, total) {
  if (total != null && total !== '') return Number(total)
  return (Number(left) || 0) + (Number(right) || 0)
}

router.post('/', async (req, res) => {
  const { timestamp, amountLeft, amountRight, amountTotal, duration, remark } = req.body
  const ts = requireRecordTimestamp(req, res, timestamp)
  if (!ts) return

  const total = calcTotal(amountLeft, amountRight, amountTotal)
  if (!total || total <= 0) return res.status(400).json({ error: '请填写泵奶量' })

  const result = db
    .prepare(
      `INSERT INTO pumping_records
       (family_id, member_id, timestamp, amount_left, amount_right, amount_total, duration, remark)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.family.id,
      req.member.id,
      ts,
      amountLeft != null && amountLeft !== '' ? Number(amountLeft) : null,
      amountRight != null && amountRight !== '' ? Number(amountRight) : null,
      total,
      duration ?? null,
      remark ?? null
    )

  const record = db.prepare('SELECT * FROM pumping_records WHERE id = ?').get(result.lastInsertRowid)
  notifyNewRecord(req.family.baby_name, req.member.role, '泵奶', `共 ${total}ml`, req.family).catch(console.error)
  res.status(201).json(record)
})

router.put('/:id', (req, res) => {
  const existing = db
    .prepare('SELECT * FROM pumping_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!existing) return res.status(404).json({ error: '记录不存在' })

  const { timestamp, amountLeft, amountRight, amountTotal, duration, remark } = req.body
  const total = calcTotal(
    amountLeft ?? existing.amount_left,
    amountRight ?? existing.amount_right,
    amountTotal ?? existing.amount_total
  )
  if (!total || total <= 0) return res.status(400).json({ error: '请填写泵奶量' })

  let nextTs = existing.timestamp
  if (timestamp) {
    const ts = requireRecordTimestamp(req, res, timestamp)
    if (!ts) return
    nextTs = ts
  }

  db.prepare(
    `UPDATE pumping_records SET
       timestamp = ?, amount_left = ?, amount_right = ?, amount_total = ?, duration = ?, remark = ?
     WHERE id = ?`
  ).run(
    nextTs,
    amountLeft != null && amountLeft !== '' ? Number(amountLeft) : existing.amount_left,
    amountRight != null && amountRight !== '' ? Number(amountRight) : existing.amount_right,
    total,
    duration ?? existing.duration,
    remark !== undefined ? remark : existing.remark,
    existing.id
  )

  res.json(db.prepare('SELECT * FROM pumping_records WHERE id = ?').get(existing.id))
})

router.delete('/:id', (req, res) => {
  const record = db
    .prepare('SELECT * FROM pumping_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!record) return res.status(404).json({ error: '记录不存在' })
  db.prepare('DELETE FROM pumping_records WHERE id = ?').run(req.params.id)
  res.json({ success: true })
})

export default router
