import { Router } from 'express'
import dayjs from 'dayjs'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import { notifyNewRecord } from '../services/notification.js'
import { requireRecordTimestamp } from '../lib/recordTimestamp.js'

const router = Router()
router.use(authMiddleware)

const TEXTURES = new Set(['puree', 'mash', 'finger'])
const REACTIONS = new Set(['none', 'mild', 'watch'])
const UNITS = new Set(['g', 'ml', '勺', '口'])

const TEXTURE_LABELS = { puree: '泥', mash: '碎', finger: '手指食物' }
const REACTION_LABELS = { none: '无异常', mild: '轻微', watch: '需留意' }

function normalizeFood(raw) {
  if (raw == null) return ''
  return String(raw).trim().replace(/\s+/g, ' ')
}

function serialize(row) {
  if (!row) return null
  return {
    ...row,
    is_new: !!row.is_new,
    record_type: 'solid',
  }
}

function validateBody(body, res) {
  const food = normalizeFood(body.food)
  if (!food) {
    res.status(400).json({ error: '请填写食物' })
    return null
  }
  let amount = null
  if (body.amount != null && body.amount !== '') {
    amount = Number(body.amount)
    if (!Number.isFinite(amount) || amount < 0) {
      res.status(400).json({ error: '量无效' })
      return null
    }
  }
  let unit = null
  if (body.unit != null && String(body.unit).trim()) {
    const u = String(body.unit).trim()
    unit = UNITS.has(u) ? u : u.slice(0, 8)
  }
  const texture = body.texture && TEXTURES.has(body.texture) ? body.texture : null
  const reaction = body.reaction && REACTIONS.has(body.reaction) ? body.reaction : null
  const isNew = body.isNew === true || body.is_new === 1 || body.is_new === true ? 1 : 0
  return {
    food: food.slice(0, 40),
    amount,
    unit,
    texture,
    isNew,
    reaction,
    remark: body.remark ? String(body.remark).trim().slice(0, 200) || null : null,
  }
}

function foodKnown(familyId, food, excludeId = null) {
  const row = db
    .prepare(
      `SELECT id FROM solid_records
       WHERE family_id = ? AND food = ? AND (? IS NULL OR id != ?)
       LIMIT 1`
    )
    .get(familyId, food, excludeId, excludeId)
  return !!row
}

router.get('/foods/recent', (req, res) => {
  const limit = Math.min(parseInt(req.query.limit, 10) || 16, 40)
  const rows = db
    .prepare(
      `SELECT food, MAX(timestamp) AS last_at, COUNT(*) AS count
       FROM solid_records
       WHERE family_id = ?
       GROUP BY food
       ORDER BY last_at DESC
       LIMIT ?`
    )
    .all(req.family.id, limit)
  res.json({ foods: rows.map((r) => r.food), items: rows })
})

router.get('/foods/known', (req, res) => {
  const rows = db
    .prepare(
      `SELECT DISTINCT food FROM solid_records
       WHERE family_id = ?
       ORDER BY food ASC`
    )
    .all(req.family.id)
  res.json({ foods: rows.map((r) => r.food) })
})

router.post('/', (req, res) => {
  const fields = validateBody(req.body, res)
  if (!fields) return
  const ts = requireRecordTimestamp(req, res, req.body.timestamp)
  if (!ts) return

  const result = db
    .prepare(
      `INSERT INTO solid_records
        (family_id, member_id, timestamp, food, amount, unit, texture, is_new, reaction, remark)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.family.id,
      req.member.id,
      ts,
      fields.food,
      fields.amount,
      fields.unit,
      fields.texture,
      fields.isNew,
      fields.reaction,
      fields.remark
    )

  const record = db.prepare('SELECT * FROM solid_records WHERE id = ?').get(result.lastInsertRowid)
  const bits = [
    fields.isNew ? '新食物' : null,
    fields.texture ? TEXTURE_LABELS[fields.texture] : null,
    fields.amount != null ? `${fields.amount}${fields.unit || ''}` : null,
    fields.reaction ? REACTION_LABELS[fields.reaction] : null,
  ].filter(Boolean)
  notifyNewRecord(
    req.family.baby_name,
    req.member.role,
    '辅食',
    `${fields.food}${bits.length ? ' · ' + bits.join(' · ') : ''}`,
    req.family
  ).catch(console.error)
  res.status(201).json({ ...serialize(record), knownBefore: foodKnown(req.family.id, fields.food, record.id) })
})

router.put('/:id', (req, res) => {
  const existing = db
    .prepare('SELECT * FROM solid_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!existing) return res.status(404).json({ error: '记录不存在' })

  const fields = validateBody(
    {
      food: req.body.food !== undefined ? req.body.food : existing.food,
      amount: req.body.amount !== undefined ? req.body.amount : existing.amount,
      unit: req.body.unit !== undefined ? req.body.unit : existing.unit,
      texture: req.body.texture !== undefined ? req.body.texture : existing.texture,
      isNew: req.body.isNew !== undefined ? req.body.isNew : !!existing.is_new,
      reaction: req.body.reaction !== undefined ? req.body.reaction : existing.reaction,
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
    `UPDATE solid_records
     SET timestamp = ?, food = ?, amount = ?, unit = ?, texture = ?, is_new = ?, reaction = ?, remark = ?
     WHERE id = ?`
  ).run(
    nextTs,
    fields.food,
    fields.amount,
    fields.unit,
    fields.texture,
    fields.isNew,
    fields.reaction,
    fields.remark,
    existing.id
  )

  res.json(serialize(db.prepare('SELECT * FROM solid_records WHERE id = ?').get(existing.id)))
})

router.delete('/:id', (req, res) => {
  const record = db
    .prepare('SELECT * FROM solid_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!record) return res.status(404).json({ error: '记录不存在' })
  db.prepare('DELETE FROM solid_records WHERE id = ?').run(req.params.id)
  res.json({ success: true })
})

export default router
