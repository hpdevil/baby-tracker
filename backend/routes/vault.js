import { Router } from 'express'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import { requireRecordTimestamp } from '../lib/recordTimestamp.js'

const router = Router()
router.use(authMiddleware)

const IN_CATEGORIES = new Set(['lucky_money', 'red_packet', 'gift', 'other'])
const OUT_CATEGORIES = new Set(['toy', 'clothes', 'outing', 'medical', 'other'])
const MAX_CENTS = 100_000_000 // 100 万元

function yearStartLocal() {
  const y = new Date().getFullYear()
  return `${y}-01-01 00:00:00`
}

function yuanToCents(raw) {
  const n = Number(raw)
  if (!Number.isFinite(n)) return null
  const cents = Math.round(n * 100)
  if (cents <= 0 || cents > MAX_CENTS) return null
  return cents
}

function serialize(row) {
  if (!row) return null
  return {
    id: row.id,
    timestamp: row.timestamp,
    direction: row.direction,
    amount: row.amount_cents / 100,
    amountCents: row.amount_cents,
    category: row.category,
    party: row.party || '',
    remark: row.remark || '',
    memberId: row.member_id,
    createdAt: row.created_at,
    record_type: 'vault',
  }
}

function summaryFor(familyId) {
  const totals = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN direction = 'in' THEN amount_cents ELSE 0 END), 0) AS in_cents,
         COALESCE(SUM(CASE WHEN direction = 'out' THEN amount_cents ELSE 0 END), 0) AS out_cents
       FROM vault_records WHERE family_id = ?`
    )
    .get(familyId)
  const year = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN direction = 'in' THEN amount_cents ELSE 0 END), 0) AS in_cents,
         COALESCE(SUM(CASE WHEN direction = 'out' THEN amount_cents ELSE 0 END), 0) AS out_cents
       FROM vault_records
       WHERE family_id = ? AND timestamp >= ?`
    )
    .get(familyId, yearStartLocal())
  return {
    balance: (totals.in_cents - totals.out_cents) / 100,
    totalIn: totals.in_cents / 100,
    totalOut: totals.out_cents / 100,
    yearIn: year.in_cents / 100,
    yearOut: year.out_cents / 100,
  }
}

function validateBody(body, res) {
  const direction = body.direction === 'out' ? 'out' : body.direction === 'in' ? 'in' : null
  if (!direction) {
    res.status(400).json({ error: '请选择收入或支出' })
    return null
  }
  const cents = yuanToCents(body.amount)
  if (cents == null) {
    res.status(400).json({ error: '请填写有效金额（最多两位小数）' })
    return null
  }
  const category = String(body.category || '').trim()
  const allowed = direction === 'in' ? IN_CATEGORIES : OUT_CATEGORIES
  if (!allowed.has(category)) {
    res.status(400).json({ error: '请选择类型' })
    return null
  }
  const party = body.party ? String(body.party).trim().slice(0, 40) : ''
  const remark = body.remark ? String(body.remark).trim().slice(0, 200) : ''
  return {
    direction,
    amount_cents: cents,
    category,
    party: party || null,
    remark: remark || null,
  }
}

router.get('/', (req, res) => {
  const records = db
    .prepare(
      `SELECT * FROM vault_records WHERE family_id = ? ORDER BY timestamp DESC, id DESC LIMIT 200`
    )
    .all(req.family.id)
    .map(serialize)
  res.json({
    ...summaryFor(req.family.id),
    records,
  })
})

router.post('/', (req, res) => {
  const fields = validateBody(req.body, res)
  if (!fields) return
  const ts = requireRecordTimestamp(req, res, req.body.timestamp)
  if (!ts) return

  const result = db
    .prepare(
      `INSERT INTO vault_records
        (family_id, member_id, timestamp, direction, amount_cents, category, party, remark)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.family.id,
      req.member.id,
      ts,
      fields.direction,
      fields.amount_cents,
      fields.category,
      fields.party,
      fields.remark
    )

  const record = db.prepare('SELECT * FROM vault_records WHERE id = ?').get(result.lastInsertRowid)
  res.status(201).json({
    record: serialize(record),
    summary: summaryFor(req.family.id),
  })
})

router.put('/:id', (req, res) => {
  const existing = db
    .prepare('SELECT * FROM vault_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!existing) return res.status(404).json({ error: '记录不存在' })

  const fields = validateBody(
    {
      direction: req.body.direction ?? existing.direction,
      amount: req.body.amount !== undefined ? req.body.amount : existing.amount_cents / 100,
      category: req.body.category ?? existing.category,
      party: req.body.party !== undefined ? req.body.party : existing.party,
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
    `UPDATE vault_records
     SET timestamp = ?, direction = ?, amount_cents = ?, category = ?, party = ?, remark = ?
     WHERE id = ? AND family_id = ?`
  ).run(
    nextTs,
    fields.direction,
    fields.amount_cents,
    fields.category,
    fields.party,
    fields.remark,
    existing.id,
    req.family.id
  )

  const record = db.prepare('SELECT * FROM vault_records WHERE id = ?').get(existing.id)
  res.json({
    record: serialize(record),
    summary: summaryFor(req.family.id),
  })
})

router.delete('/:id', (req, res) => {
  const existing = db
    .prepare('SELECT * FROM vault_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!existing) return res.status(404).json({ error: '记录不存在' })
  db.prepare('DELETE FROM vault_records WHERE id = ? AND family_id = ?').run(existing.id, req.family.id)
  res.json({ ok: true, summary: summaryFor(req.family.id) })
})

export default router
