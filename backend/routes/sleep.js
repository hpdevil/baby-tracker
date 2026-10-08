import { Router } from 'express'
import dayjs from 'dayjs'
import db, { runInTransaction } from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import { notifyNewRecord } from '../services/notification.js'
import { requireRecordTimestamp } from '../lib/recordTimestamp.js'

const router = Router()
router.use(authMiddleware)

/**
 * 列出与 [start, end] 重叠的睡眠（含进行中，按「现在」封口）。
 * @returns {{ id: number, start_time: string, end_time: string|null }[]}
 */
function listSleepOverlaps(familyId, start, end, excludeId = null) {
  const now = dayjs().format('YYYY-MM-DD HH:mm:ss')
  return db
    .prepare(
      `SELECT id, start_time, end_time FROM sleep_records
       WHERE family_id = ?
         AND (? IS NULL OR id != ?)
         AND start_time < ?
         AND COALESCE(end_time, ?) > ?
       ORDER BY start_time ASC`
    )
    .all(familyId, excludeId, excludeId, end, now, start)
}

/**
 * 是否与已有睡眠时段重叠（只查一条）。
 * @returns {{ id: number } | null}
 */
function findSleepOverlap(familyId, start, end, excludeId = null) {
  return listSleepOverlaps(familyId, start, end, excludeId)[0] || null
}

/**
 * 手动补记/改时段：大段覆盖小段。删除所有与新区段重叠的其它睡眠
 * （含进行中的计时）。合计用区间合并，不会重复算。
 * @returns {number} 删除条数
 */
function absorbOverlappingSleeps(familyId, start, end, excludeId = null) {
  const overlaps = listSleepOverlaps(familyId, start, end, excludeId)
  if (!overlaps.length) return 0
  const del = db.prepare('DELETE FROM sleep_records WHERE id = ? AND family_id = ?')
  runInTransaction(() => {
    for (const row of overlaps) del.run(row.id, familyId)
  })
  return overlaps.length
}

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
  const duration = Math.max(0, dayjs(endTime).diff(dayjs(record.start_time), 'minute'))

  // 结束计时仍拒绝硬冲突：避免「醒了」误伤旁边已补记的大段
  const overlap = findSleepOverlap(req.family.id, record.start_time, endTime, record.id)
  if (overlap) {
    return res.status(400).json({
      error: '结束时间与另一段睡眠重叠，请先调整或删除冲突记录',
    })
  }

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
  const { startTime, endTime, position } = req.body
  if (!startTime || !endTime) {
    return res.status(400).json({ error: '请填写开始和结束时间' })
  }

  const start = requireRecordTimestamp(req, res, startTime)
  if (!start) return
  const end = requireRecordTimestamp(req, res, endTime)
  if (!end) return
  if (!dayjs(end).isAfter(dayjs(start))) {
    return res.status(400).json({ error: '结束时间须晚于开始时间' })
  }

  // 手动大段覆盖：删掉与之重叠的短片段 / 计时，再写入
  const absorbed = absorbOverlappingSleeps(req.family.id, start, end, null)

  const mins = Math.max(1, dayjs(end).diff(dayjs(start), 'minute'))
  const result = db
    .prepare(
      `INSERT INTO sleep_records (family_id, member_id, start_time, end_time, duration, position)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(req.family.id, req.member.id, start, end, mins, position ?? null)

  const record = db.prepare('SELECT * FROM sleep_records WHERE id = ?').get(result.lastInsertRowid)
  notifyNewRecord(req.family.baby_name, req.member.role, '睡觉', `睡眠 ${mins} 分钟`, req.family).catch(console.error)
  res.status(201).json({ ...record, absorbedCount: absorbed })
})

router.put('/:id', (req, res) => {
  const existing = db
    .prepare('SELECT * FROM sleep_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!existing) return res.status(404).json({ error: '记录不存在' })
  if (!existing.end_time) {
    return res.status(400).json({ error: '进行中的睡眠请用「醒了」结束，不能直接改时段' })
  }

  const { startTime, endTime, position } = req.body || {}
  if (!startTime || !endTime) {
    return res.status(400).json({ error: '请填写开始和结束时间' })
  }

  const start = requireRecordTimestamp(req, res, startTime)
  if (!start) return
  const end = requireRecordTimestamp(req, res, endTime)
  if (!end) return
  if (!dayjs(end).isAfter(dayjs(start))) {
    return res.status(400).json({ error: '结束时间须晚于开始时间' })
  }

  const absorbed = absorbOverlappingSleeps(req.family.id, start, end, existing.id)

  const mins = Math.max(1, dayjs(end).diff(dayjs(start), 'minute'))
  const nextPos = position !== undefined ? position : existing.position
  db.prepare(
    `UPDATE sleep_records
     SET start_time = ?, end_time = ?, duration = ?, position = ?
     WHERE id = ?`
  ).run(start, end, mins, nextPos ?? null, existing.id)

  const updated = db.prepare('SELECT * FROM sleep_records WHERE id = ?').get(existing.id)
  res.json({ ...updated, absorbedCount: absorbed })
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
