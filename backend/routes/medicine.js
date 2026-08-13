import { Router } from 'express'
import dayjs from 'dayjs'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import { notifyNewRecord, sendNotification } from '../services/notification.js'
import {
  parseTimes,
  parseFreqParams,
  normalizeFrequency,
  normalizeWeekdays,
  serializePlan,
  isPlanActiveOnDay,
} from '../lib/medicinePlanFreq.js'

const router = Router()
router.use(authMiddleware)

const PRESETS = ['维生素D', '益生菌', '钙剂', '铁剂', '退烧药', '眼药水']

function hasCheckinNear(familyId, name, day, hhmm) {
  const [h, m] = hhmm.split(':').map(Number)
  const center = dayjs(`${day} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`)
  const from = center.subtract(90, 'minute').format('YYYY-MM-DD HH:mm:ss')
  const to = center.add(90, 'minute').format('YYYY-MM-DD HH:mm:ss')
  const row = db
    .prepare(
      `SELECT id FROM medicine_records
       WHERE family_id = ? AND name = ? AND timestamp >= ? AND timestamp <= ?
       LIMIT 1`
    )
    .get(familyId, name, from, to)
  return !!row
}

function readFrequencyBody(body, existing = null) {
  const frequency = body.frequency != null
    ? normalizeFrequency(body.frequency)
    : normalizeFrequency(existing?.frequency)
  let frequencyParams = existing
    ? parseFreqParams(existing.frequency_params)
    : {}
  if (body.frequencyParams != null || body.frequency_params != null) {
    frequencyParams = parseFreqParams(body.frequencyParams ?? body.frequency_params)
  }
  if (frequency === 'every_other_day' || frequency === 'interval_days') {
    if (!frequencyParams.startDate) {
      frequencyParams.startDate = dayjs().format('YYYY-MM-DD')
    }
  }
  if (frequency === 'interval_days') {
    frequencyParams.interval = Math.max(2, parseInt(frequencyParams.interval, 10) || 2)
  }
  if (frequency === 'weekly') {
    const weekdays = normalizeWeekdays(frequencyParams.weekdays)
    frequencyParams.weekdays = weekdays.length ? weekdays : [1, 2, 3, 4, 5, 6, 7]
  }
  return { frequency, frequencyParams }
}

/**
 * 每个计划只返回一个「最近相关」时段：
 * 优先未完成的逾期槽；否则下一个未完成；若全部已服则返回最近一个已服。
 */
function pickNearestSlot(items, now = dayjs()) {
  const pending = items.filter((i) => !i.done)
  const overdue = pending.filter((i) => {
    const [h, m] = i.time.split(':').map(Number)
    const due = now.hour(h).minute(m).second(0)
    return !now.isBefore(due)
  })
  if (overdue.length) {
    overdue.sort((a, b) => b.time.localeCompare(a.time))
    return { ...overdue[0], overdue: true }
  }
  const upcoming = pending
    .filter((i) => {
      const [h, m] = i.time.split(':').map(Number)
      const due = now.hour(h).minute(m).second(0)
      return now.isBefore(due)
    })
    .sort((a, b) => a.time.localeCompare(b.time))
  if (upcoming.length) return { ...upcoming[0], overdue: false }
  if (items.length) {
    const last = [...items].sort((a, b) => b.time.localeCompare(a.time))[0]
    return { ...last, overdue: false }
  }
  return null
}

router.get('/presets', (_req, res) => {
  res.json({ presets: PRESETS })
})

router.get('/plans', (req, res) => {
  const plans = db
    .prepare(
      `SELECT * FROM medicine_plans WHERE family_id = ? ORDER BY id DESC`
    )
    .all(req.family.id)
    .map(serializePlan)
  res.json({ plans })
})

router.post('/plans', (req, res) => {
  const name = String(req.body.name || '').trim()
  if (!name) return res.status(400).json({ error: '请填写名称' })
  const category = req.body.category === 'medicine' ? 'medicine' : 'supplement'
  const dose = req.body.dose ? String(req.body.dose) : null
  const notes = req.body.notes != null ? String(req.body.notes).trim() || null : null
  const times = parseTimes(req.body.times || req.body.times_json || [])
  if (!times.length) return res.status(400).json({ error: '请至少设置一个服用时间' })
  const { frequency, frequencyParams } = readFrequencyBody(req.body)
  if (frequency === 'weekly' && !(frequencyParams.weekdays || []).length) {
    return res.status(400).json({ error: '请选择至少一天' })
  }

  const result = db
    .prepare(
      `INSERT INTO medicine_plans
        (family_id, name, category, dose, times_json, frequency, frequency_params, notes, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
    )
    .run(
      req.family.id,
      name,
      category,
      dose,
      JSON.stringify(times),
      frequency,
      JSON.stringify(frequencyParams),
      notes
    )

  const plan = db.prepare('SELECT * FROM medicine_plans WHERE id = ?').get(result.lastInsertRowid)
  res.status(201).json(serializePlan(plan))
})

/** 静态路径须在 /plans/:id 之前 */
router.get('/plans/today', (req, res) => {
  try {
    const today = dayjs().format('YYYY-MM-DD')
    const now = dayjs()
    const plans = db
      .prepare(`SELECT * FROM medicine_plans WHERE family_id = ? AND active = 1 ORDER BY id`)
      .all(req.family.id)

    const items = []
    let applicableCount = 0
    for (const p of plans) {
      if (!isPlanActiveOnDay(p, today)) continue
      applicableCount += 1
      const times = parseTimes(p.times_json)
      if (!times.length) {
        console.warn(`[medicine] plan ${p.id}「${p.name}」今日适用但 times_json 无法解析:`, p.times_json)
        continue
      }
      const slots = times.map((t) => ({
        planId: Number(p.id),
        name: p.name,
        category: p.category,
        dose: p.dose,
        notes: p.notes || null,
        time: t,
        done: hasCheckinNear(req.family.id, p.name, today, t),
      }))
      const nearest = pickNearestSlot(slots, now)
      if (nearest) items.push(nearest)
    }
    items.sort((a, b) => a.time.localeCompare(b.time))
    const allDone = items.length > 0 && items.every((i) => i.done)
    res.json({
      date: today,
      items,
      allDone,
      applicableCount,
      activePlanCount: plans.length,
    })
  } catch (err) {
    console.error('[medicine] GET /plans/today failed:', err)
    res.status(500).json({ error: '加载今日用药失败', items: [], allDone: false })
  }
})

router.post('/plans/checkin', async (req, res) => {
  const planId = Number(req.body.planId)
  const plan = db
    .prepare('SELECT * FROM medicine_plans WHERE id = ? AND family_id = ?')
    .get(planId, req.family.id)
  if (!plan) return res.status(404).json({ error: '计划不存在' })

  const today = dayjs().format('YYYY-MM-DD')
  if (!isPlanActiveOnDay(plan, today)) {
    return res.status(400).json({ error: '今日无需服用该计划' })
  }

  // Prefer planned slot time so late/early check-ins still match hasCheckinNear (±90min)
  let timestamp = req.body.timestamp
  const slot = typeof req.body.time === 'string' ? req.body.time.trim() : ''
  if (!timestamp && /^\d{1,2}:\d{2}$/.test(slot)) {
    const [h, m] = slot.split(':').map(Number)
    timestamp = `${dayjs().format('YYYY-MM-DD')} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`
  }
  if (!timestamp) timestamp = dayjs().format('YYYY-MM-DD HH:mm:ss')

  const day = dayjs(timestamp).format('YYYY-MM-DD')
  if (slot && hasCheckinNear(req.family.id, plan.name, day, slot)) {
    return res.status(409).json({ error: '该时段已打卡' })
  }

  const result = db
    .prepare(
      `INSERT INTO medicine_records (family_id, member_id, timestamp, name, category, dose, remark)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.family.id,
      req.member.id,
      timestamp,
      plan.name,
      plan.category,
      plan.dose,
      req.body.remark || `计划打卡 ${slot}`.trim()
    )

  const record = db.prepare('SELECT * FROM medicine_records WHERE id = ?').get(result.lastInsertRowid)
  const label = plan.category === 'medicine' ? '用药' : '补剂'
  notifyNewRecord(
    req.family.baby_name,
    req.member.role,
    label,
    `${plan.name}${plan.dose ? ' · ' + plan.dose : ''}`,
    req.family
  ).catch(console.error)
  res.status(201).json(record)
})

router.patch('/plans/:id', (req, res) => {
  const plan = db
    .prepare('SELECT * FROM medicine_plans WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!plan) return res.status(404).json({ error: '计划不存在' })

  const name = req.body.name != null ? String(req.body.name).trim() : plan.name
  const category = req.body.category === 'medicine' || req.body.category === 'supplement'
    ? req.body.category
    : plan.category
  const dose = req.body.dose !== undefined ? (req.body.dose ? String(req.body.dose) : null) : plan.dose
  const notes = req.body.notes !== undefined
    ? (req.body.notes ? String(req.body.notes).trim() : null)
    : plan.notes
  const times = req.body.times != null ? parseTimes(req.body.times) : parseTimes(plan.times_json)
  const active = typeof req.body.active === 'boolean' ? (req.body.active ? 1 : 0) : plan.active
  const { frequency, frequencyParams } = readFrequencyBody(req.body, plan)

  if (!name || !times.length) return res.status(400).json({ error: '名称与服用时间不能为空' })
  if (frequency === 'weekly' && !(frequencyParams.weekdays || []).length) {
    return res.status(400).json({ error: '请选择至少一天' })
  }

  db.prepare(
    `UPDATE medicine_plans
     SET name = ?, category = ?, dose = ?, times_json = ?, frequency = ?, frequency_params = ?, notes = ?, active = ?
     WHERE id = ?`
  ).run(
    name,
    category,
    dose,
    JSON.stringify(times),
    frequency,
    JSON.stringify(frequencyParams),
    notes,
    active,
    plan.id
  )

  const updated = db.prepare('SELECT * FROM medicine_plans WHERE id = ?').get(plan.id)
  res.json(serializePlan(updated))
})

router.delete('/plans/:id', (req, res) => {
  const plan = db
    .prepare('SELECT * FROM medicine_plans WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!plan) return res.status(404).json({ error: '计划不存在' })
  db.prepare('DELETE FROM medicine_plans WHERE id = ?').run(plan.id)
  res.json({ success: true })
})

router.post('/', async (req, res) => {
  const { timestamp, name, category, dose, remark } = req.body
  if (!timestamp || !name?.trim()) {
    return res.status(400).json({ error: '请填写时间和名称' })
  }
  const cat = category === 'medicine' ? 'medicine' : 'supplement'

  const result = db
    .prepare(
      `INSERT INTO medicine_records (family_id, member_id, timestamp, name, category, dose, remark)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.family.id,
      req.member.id,
      timestamp,
      name.trim(),
      cat,
      dose ?? null,
      remark ?? null
    )

  const record = db.prepare('SELECT * FROM medicine_records WHERE id = ?').get(result.lastInsertRowid)
  const label = cat === 'medicine' ? '用药' : '补剂'
  notifyNewRecord(
    req.family.baby_name,
    req.member.role,
    label,
    `${name.trim()}${dose ? ' · ' + dose : ''}`,
    req.family
  ).catch(console.error)
  res.status(201).json(record)
})

router.put('/:id', (req, res) => {
  const existing = db
    .prepare('SELECT * FROM medicine_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!existing) return res.status(404).json({ error: '记录不存在' })

  const name = req.body.name?.trim() || existing.name
  const category = req.body.category === 'medicine' || req.body.category === 'supplement'
    ? req.body.category
    : existing.category
  const dose = req.body.dose !== undefined ? req.body.dose : existing.dose
  const remark = req.body.remark !== undefined ? req.body.remark : existing.remark
  const timestamp = req.body.timestamp || existing.timestamp

  db.prepare(
    `UPDATE medicine_records SET timestamp = ?, name = ?, category = ?, dose = ?, remark = ? WHERE id = ?`
  ).run(timestamp, name, category, dose, remark, existing.id)

  res.json(db.prepare('SELECT * FROM medicine_records WHERE id = ?').get(existing.id))
})

router.delete('/:id', (req, res) => {
  const existing = db
    .prepare('SELECT * FROM medicine_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!existing) return res.status(404).json({ error: '记录不存在' })
  db.prepare('DELETE FROM medicine_records WHERE id = ?').run(req.params.id)
  res.json({ success: true })
})

/** cron：扫描过点未打卡的计划（仅计划适用日） */
export function checkMedicinePlanReminders() {
  const now = dayjs()
  const today = now.format('YYYY-MM-DD')
  const families = db.prepare('SELECT * FROM family').all()

  for (const family of families) {
    const plans = db
      .prepare('SELECT * FROM medicine_plans WHERE family_id = ? AND active = 1')
      .all(family.id)
    for (const plan of plans) {
      if (!isPlanActiveOnDay(plan, today)) continue
      const times = parseTimes(plan.times_json)
      for (const t of times) {
        const [h, m] = t.split(':').map(Number)
        const due = dayjs(`${today} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`)
        if (now.isBefore(due) || now.diff(due, 'minute') > 120) continue
        if (hasCheckinNear(family.id, plan.name, today, t)) continue

        const logType = `medicine_plan_${plan.id}_${t}`
        const already = db
          .prepare(
            `SELECT id FROM notification_log
             WHERE family_id = ? AND type = ? AND sent_date = ?`
          )
          .get(family.id, logType, today)
        if (already) continue

        db.prepare(
          `INSERT OR IGNORE INTO notification_log (family_id, type, threshold_hours, sent_date)
           VALUES (?, ?, ?, ?)`
        ).run(family.id, logType, h + m / 60, today)

        sendNotification(
          `${family.baby_name} — 用药提醒`,
          `该服用「${plan.name}」了${plan.dose ? `（${plan.dose}）` : ''} · 计划 ${t}`
        ).catch(console.error)
      }
    }
  }
}

export default router
