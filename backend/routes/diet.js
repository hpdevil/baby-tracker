import { Router } from 'express'
import dayjs from 'dayjs'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import { requireRecordTimestamp } from '../lib/recordTimestamp.js'

const router = Router()
router.use(authMiddleware)

const UNIT_PRESETS = new Set(['g', 'ml', '份', '个', '勺', '口', '杯'])

function serialize(row) {
  if (!row) return null
  return { ...row, record_type: 'diet' }
}

function normalizeFood(raw) {
  if (raw == null) return ''
  return String(raw).trim().replace(/\s+/g, ' ')
}

function normalizeUnit(raw) {
  if (raw == null || String(raw).trim() === '') return null
  const u = String(raw).trim()
  if (UNIT_PRESETS.has(u)) return u
  // allow custom short unit
  return u.slice(0, 12)
}

function normalizeAmount(raw) {
  if (raw == null || raw === '') return null
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0) return undefined
  return n
}

function validateBody(body, res) {
  const food = normalizeFood(body.food)
  if (!food) {
    res.status(400).json({ error: '请填写食物' })
    return null
  }
  const amount = normalizeAmount(body.amount)
  if (amount === undefined) {
    res.status(400).json({ error: '量无效' })
    return null
  }
  const unit = normalizeUnit(body.unit)
  if (amount != null && !unit) {
    res.status(400).json({ error: '填写量时请选择单位' })
    return null
  }
  return {
    food,
    amount,
    unit,
    remark: body.remark ? String(body.remark).trim() || null : null,
  }
}

/** 某日列表 */
router.get('/', (req, res) => {
  const day = req.query.date || dayjs().format('YYYY-MM-DD')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return res.status(400).json({ error: '日期格式无效' })
  }
  const rows = db
    .prepare(
      `SELECT * FROM diet_records
       WHERE family_id = ? AND date(timestamp) = ?
       ORDER BY timestamp DESC, id DESC`
    )
    .all(req.family.id, day)
  res.json({ date: day, items: rows.map(serialize) })
})

/** 最近用过的食物名 */
router.get('/foods/recent', (req, res) => {
  const limit = Math.min(parseInt(req.query.limit, 10) || 20, 50)
  const rows = db
    .prepare(
      `SELECT food, MAX(timestamp) AS last_at, COUNT(*) AS count
       FROM diet_records
       WHERE family_id = ?
       GROUP BY food
       ORDER BY last_at DESC
       LIMIT ?`
    )
    .all(req.family.id, limit)
  res.json({ foods: rows.map((r) => r.food), items: rows })
})

/** 按食物反查（名称包含匹配） */
router.get('/by-food', (req, res) => {
  const q = normalizeFood(req.query.q)
  if (!q) {
    return res.status(400).json({ error: '请输入要查找的食物' })
  }
  let days = parseInt(req.query.days, 10)
  if (!Number.isFinite(days) || days < 1) days = 90
  days = Math.min(days, 3650)

  const since = dayjs().subtract(days - 1, 'day').startOf('day').format('YYYY-MM-DD HH:mm:ss')
  const like = `%${q.replace(/%/g, '').replace(/_/g, '')}%`

  const rows = db
    .prepare(
      `SELECT * FROM diet_records
       WHERE family_id = ?
         AND food LIKE ?
         AND timestamp >= ?
       ORDER BY timestamp DESC, id DESC
       LIMIT 500`
    )
    .all(req.family.id, like, since)

  res.json({
    q,
    days,
    count: rows.length,
    items: rows.map(serialize),
  })
})

router.post('/', (req, res) => {
  const fields = validateBody(req.body, res)
  if (!fields) return
  const ts = requireRecordTimestamp(req, res, req.body.timestamp)
  if (!ts) return

  const result = db
    .prepare(
      `INSERT INTO diet_records (family_id, member_id, timestamp, food, amount, unit, remark)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(req.family.id, req.member.id, ts, fields.food, fields.amount, fields.unit, fields.remark)

  const record = db.prepare('SELECT * FROM diet_records WHERE id = ?').get(result.lastInsertRowid)
  res.status(201).json(serialize(record))
})

router.put('/:id', (req, res) => {
  const existing = db
    .prepare('SELECT * FROM diet_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!existing) return res.status(404).json({ error: '记录不存在' })

  const fields = validateBody(
    {
      food: req.body.food !== undefined ? req.body.food : existing.food,
      amount: req.body.amount !== undefined ? req.body.amount : existing.amount,
      unit: req.body.unit !== undefined ? req.body.unit : existing.unit,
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
    `UPDATE diet_records SET timestamp = ?, food = ?, amount = ?, unit = ?, remark = ? WHERE id = ?`
  ).run(nextTs, fields.food, fields.amount, fields.unit, fields.remark, existing.id)

  res.json(serialize(db.prepare('SELECT * FROM diet_records WHERE id = ?').get(existing.id)))
})

router.delete('/:id', (req, res) => {
  const record = db
    .prepare('SELECT * FROM diet_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!record) return res.status(404).json({ error: '记录不存在' })
  db.prepare('DELETE FROM diet_records WHERE id = ?').run(req.params.id)
  res.json({ success: true })
})

export default router
export { UNIT_PRESETS }
