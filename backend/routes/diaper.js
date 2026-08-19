import { Router } from 'express'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import { notifyNewRecord } from '../services/notification.js'
import { requireRecordTimestamp } from '../lib/recordTimestamp.js'

const router = Router()
router.use(authMiddleware)

const TYPE_LABELS = { pee: '小便', poop: '大便', both: '大小便' }

router.post('/', async (req, res) => {
  const { timestamp, type, color, texture, remark } = req.body
  if (!type) {
    return res.status(400).json({ error: '请填写时间和类型' })
  }
  if (!['pee', 'poop', 'both'].includes(type)) {
    return res.status(400).json({ error: '无效的类型' })
  }

  const ts = requireRecordTimestamp(req, res, timestamp)
  if (!ts) return

  const result = db
    .prepare(
      `INSERT INTO diaper_records (family_id, member_id, timestamp, type, color, texture, remark)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(req.family.id, req.member.id, ts, type, color ?? null, texture ?? null, remark ?? null)

  const record = db.prepare('SELECT * FROM diaper_records WHERE id = ?').get(result.lastInsertRowid)
  const summary = `${TYPE_LABELS[type]}${color ? ' · ' + color : ''}${texture ? ' · ' + texture : ''}`
  notifyNewRecord(req.family.baby_name, req.member.role, '换尿布', summary, req.family).catch(console.error)
  res.status(201).json(record)
})

router.put('/:id', (req, res) => {
  const existing = db
    .prepare('SELECT * FROM diaper_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!existing) return res.status(404).json({ error: '记录不存在' })

  const { timestamp, type, color, texture, remark } = req.body
  const nextType = type || existing.type
  if (!['pee', 'poop', 'both'].includes(nextType)) {
    return res.status(400).json({ error: '无效的类型' })
  }

  let nextTs = existing.timestamp
  if (timestamp) {
    const ts = requireRecordTimestamp(req, res, timestamp)
    if (!ts) return
    nextTs = ts
  }

  db.prepare(
    `UPDATE diaper_records SET timestamp = ?, type = ?, color = ?, texture = ?, remark = ?
     WHERE id = ?`
  ).run(
    nextTs,
    nextType,
    color !== undefined ? color : existing.color,
    texture !== undefined ? texture : existing.texture,
    remark !== undefined ? remark : existing.remark,
    existing.id
  )

  res.json(db.prepare('SELECT * FROM diaper_records WHERE id = ?').get(existing.id))
})

router.delete('/:id', (req, res) => {
  const record = db
    .prepare('SELECT * FROM diaper_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!record) return res.status(404).json({ error: '记录不存在' })
  db.prepare('DELETE FROM diaper_records WHERE id = ?').run(req.params.id)
  res.json({ success: true })
})

export default router
