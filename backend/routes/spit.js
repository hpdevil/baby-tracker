import { Router } from 'express'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import { notifyNewRecord } from '../services/notification.js'
import { requireRecordTimestamp } from '../lib/recordTimestamp.js'

const router = Router()
router.use(authMiddleware)

function toFlag(v, fallback = 0) {
  if (typeof v === 'boolean') return v ? 1 : 0
  if (v === 1 || v === '1' || v === 'true') return 1
  if (v === 0 || v === '0' || v === 'false') return 0
  return fallback
}

function serialize(row) {
  if (!row) return null
  return {
    ...row,
    overflow: !!row.overflow,
    projectile: !!row.projectile,
    nose: !!row.nose,
    calm_after: !!row.calm_after,
    material_normal: !!row.material_normal,
    record_type: 'spit',
  }
}

function validateBody(body, res) {
  const amount = Number(body.amount)
  if (!Number.isFinite(amount) || amount <= 0) {
    res.status(400).json({ error: '请填写吐奶量（ml）' })
    return null
  }
  const overflow = toFlag(body.overflow, 0)
  const projectile = toFlag(body.projectile, 0)
  if (!overflow && !projectile) {
    res.status(400).json({ error: '请选择涌出或喷射（可多选）' })
    return null
  }
  return {
    amount,
    overflow,
    projectile,
    nose: toFlag(body.nose, 0),
    calm_after: toFlag(body.calm_after, 1),
    material_normal: toFlag(body.material_normal, 1),
    remark: body.remark ? String(body.remark).trim() || null : null,
  }
}

router.post('/', async (req, res) => {
  const fields = validateBody(req.body, res)
  if (!fields) return
  const ts = requireRecordTimestamp(req, res, req.body.timestamp)
  if (!ts) return

  const result = db
    .prepare(
      `INSERT INTO spit_records
        (family_id, member_id, timestamp, amount, overflow, projectile, nose, calm_after, material_normal, remark)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.family.id,
      req.member.id,
      ts,
      fields.amount,
      fields.overflow,
      fields.projectile,
      fields.nose,
      fields.calm_after,
      fields.material_normal,
      fields.remark
    )

  const record = db.prepare('SELECT * FROM spit_records WHERE id = ?').get(result.lastInsertRowid)
  const modes = [
    fields.overflow ? '涌出' : null,
    fields.projectile ? '喷射' : null,
  ]
    .filter(Boolean)
    .join('+')
  notifyNewRecord(
    req.family.baby_name,
    req.member.role,
    '吐奶',
    `${fields.amount}ml · ${modes}`,
    req.family
  ).catch(console.error)
  res.status(201).json(serialize(record))
})

router.put('/:id', (req, res) => {
  const existing = db
    .prepare('SELECT * FROM spit_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!existing) return res.status(404).json({ error: '记录不存在' })

  const fields = validateBody(
    {
      amount: req.body.amount !== undefined ? req.body.amount : existing.amount,
      overflow: req.body.overflow !== undefined ? req.body.overflow : existing.overflow,
      projectile: req.body.projectile !== undefined ? req.body.projectile : existing.projectile,
      nose: req.body.nose !== undefined ? req.body.nose : existing.nose,
      calm_after: req.body.calm_after !== undefined ? req.body.calm_after : existing.calm_after,
      material_normal:
        req.body.material_normal !== undefined ? req.body.material_normal : existing.material_normal,
      remark: req.body.remark !== undefined ? req.body.remark : existing.remark,
    },
    res
  )
  if (!fields) return

  let nextTs = existing.timestamp
  if (req.body.timestamp) {
    const ts = requireRecordTimestamp(req, res, req.body.timestamp)
    if (!ts) return
    nextTs = ts
  }

  db.prepare(
    `UPDATE spit_records
     SET timestamp = ?, amount = ?, overflow = ?, projectile = ?, nose = ?,
         calm_after = ?, material_normal = ?, remark = ?
     WHERE id = ?`
  ).run(
    nextTs,
    fields.amount,
    fields.overflow,
    fields.projectile,
    fields.nose,
    fields.calm_after,
    fields.material_normal,
    fields.remark,
    existing.id
  )

  res.json(serialize(db.prepare('SELECT * FROM spit_records WHERE id = ?').get(existing.id)))
})

router.delete('/:id', (req, res) => {
  const record = db
    .prepare('SELECT * FROM spit_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!record) return res.status(404).json({ error: '记录不存在' })
  db.prepare('DELETE FROM spit_records WHERE id = ?').run(req.params.id)
  res.json({ success: true })
})

export default router
