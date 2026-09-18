import { Router } from 'express'
import dayjs from 'dayjs'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import {
  defaultPhaseDates,
  resolveAllergyPlanToday,
  advanceP4State,
  markFoodAvoided,
  localYmd,
  SYMPTOM_KEYS,
  P4_FOODS,
  ALLERGY_PLAN_DISCLAIMER,
} from '../shared/allergyPlan.js'

const router = Router()
router.use(authMiddleware)

function parseDates(raw) {
  if (!raw) return defaultPhaseDates()
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {
    return defaultPhaseDates()
  }
}

function serializePlan(row) {
  if (!row) return null
  return {
    id: row.id,
    familyId: row.family_id,
    active: !!row.active,
    templateKey: row.template_key,
    phaseDates: parseDates(row.phase_dates_json),
    paused: !!row.paused,
    p4FoodIndex: row.p4_food_index,
    p4Subphase: row.p4_subphase,
    p4Day: row.p4_day,
    avoidedFoods: (() => {
      try {
        return JSON.parse(row.avoided_foods_json || '[]')
      } catch {
        return []
      }
    })(),
    notifyEnabled: row.notify_enabled !== 0,
    notes: row.notes,
    updatedAt: row.updated_at,
  }
}

function getPlanRow(familyId) {
  return db.prepare('SELECT * FROM allergy_plans WHERE family_id = ?').get(familyId)
}

function ageDaysForFamily(family) {
  if (!family?.birth_date) return null
  return dayjs().startOf('day').diff(dayjs(family.birth_date).startOf('day'), 'day')
}

function todayBundle(familyId, family) {
  const row = getPlanRow(familyId)
  if (!row || !row.active) {
    return {
      active: false,
      plan: null,
      today: null,
      disclaimer: ALLERGY_PLAN_DISCLAIMER,
      foods: P4_FOODS,
      symptoms: SYMPTOM_KEYS,
    }
  }
  const planLike = {
    phase_dates: row.phase_dates_json,
    paused: row.paused,
    p4_food_index: row.p4_food_index,
    p4_subphase: row.p4_subphase,
    p4_day: row.p4_day,
    avoided_foods_json: row.avoided_foods_json,
  }
  const today = resolveAllergyPlanToday(planLike, {
    today: localYmd(),
    ageDays: ageDaysForFamily(family),
  })
  return {
    active: true,
    plan: serializePlan(row),
    today,
    disclaimer: ALLERGY_PLAN_DISCLAIMER,
    foods: P4_FOODS,
    symptoms: SYMPTOM_KEYS,
  }
}

function insertEvent(familyId, planId, memberId, kind, payload) {
  db.prepare(
    `INSERT INTO allergy_plan_events (family_id, plan_id, member_id, at, kind, payload_json)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    familyId,
    planId,
    memberId || null,
    dayjs().format('YYYY-MM-DD HH:mm:ss'),
    kind,
    JSON.stringify(payload || {})
  )
}

/** 今日摘要（首页用） */
router.get('/today', (req, res) => {
  res.json(todayBundle(req.family.id, req.family))
})

/** 获取或空 */
router.get('/', (req, res) => {
  res.json(todayBundle(req.family.id, req.family))
})

/** 启用模板计划 */
router.post('/activate', (req, res) => {
  const familyId = req.family.id
  const existing = getPlanRow(familyId)
  const dates = req.body?.phaseDates && typeof req.body.phaseDates === 'object'
    ? req.body.phaseDates
    : defaultPhaseDates(localYmd())
  const datesJson = JSON.stringify(dates)

  if (existing) {
    db.prepare(
      `UPDATE allergy_plans SET active = 1, phase_dates_json = ?, paused = 0,
       p4_food_index = 0, p4_subphase = 'eat', p4_day = 1, avoided_foods_json = '[]',
       updated_at = datetime('now', 'localtime') WHERE id = ?`
    ).run(datesJson, existing.id)
    insertEvent(familyId, existing.id, req.member?.id, 'activate', { reset: true })
  } else {
    const info = db
      .prepare(
        `INSERT INTO allergy_plans (family_id, active, phase_dates_json)
         VALUES (?, 1, ?)`
      )
      .run(familyId, datesJson)
    insertEvent(familyId, info.lastInsertRowid, req.member?.id, 'activate', {})
  }
  res.json(todayBundle(familyId, req.family))
})

/** 更新阶段日期 / 备注 / 提醒开关 */
router.put('/', (req, res) => {
  const row = getPlanRow(req.family.id)
  if (!row) return res.status(404).json({ error: '尚未启用转奶计划' })

  let datesJson = row.phase_dates_json
  if (req.body?.phaseDates && typeof req.body.phaseDates === 'object') {
    datesJson = JSON.stringify(req.body.phaseDates)
  }
  const notes = req.body?.notes != null ? String(req.body.notes).slice(0, 500) : row.notes
  const notify =
    req.body?.notifyEnabled == null ? row.notify_enabled : req.body.notifyEnabled ? 1 : 0
  const active = req.body?.active == null ? row.active : req.body.active ? 1 : 0

  db.prepare(
    `UPDATE allergy_plans SET phase_dates_json = ?, notes = ?, notify_enabled = ?, active = ?,
     updated_at = datetime('now', 'localtime') WHERE id = ?`
  ).run(datesJson, notes, notify, active, row.id)

  insertEvent(req.family.id, row.id, req.member?.id, 'update', {
    phaseDates: !!req.body?.phaseDates,
  })
  res.json(todayBundle(req.family.id, req.family))
})

/** 异常打卡 */
router.post('/symptom', (req, res) => {
  const row = getPlanRow(req.family.id)
  if (!row || !row.active) return res.status(404).json({ error: '尚未启用转奶计划' })

  const key = String(req.body?.key || '')
  const allowed = SYMPTOM_KEYS.some((s) => s.key === key)
  if (!allowed) return res.status(400).json({ error: '未知异常类型' })

  const bundle = todayBundle(req.family.id, req.family)
  const phaseKey = bundle.today?.phaseKey

  if (phaseKey === 'p3') {
    db.prepare(
      `UPDATE allergy_plans SET paused = 1, updated_at = datetime('now', 'localtime') WHERE id = ?`
    ).run(row.id)
  } else if (phaseKey === 'p4') {
    const foodKey = P4_FOODS[row.p4_food_index]?.key
    if (foodKey) {
      const next = markFoodAvoided(row, foodKey)
      db.prepare(
        `UPDATE allergy_plans SET avoided_foods_json = ?, paused = ?, p4_food_index = ?,
         p4_subphase = ?, p4_day = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`
      ).run(
        next.avoided_foods_json,
        next.paused,
        next.p4_food_index,
        next.p4_subphase,
        next.p4_day,
        row.id
      )
    }
  }

  insertEvent(req.family.id, row.id, req.member?.id, 'symptom', {
    key,
    phaseKey,
  })
  res.json(todayBundle(req.family.id, req.family))
})

/** 清除暂停（阶段3恢复加顿） */
router.post('/resume', (req, res) => {
  const row = getPlanRow(req.family.id)
  if (!row) return res.status(404).json({ error: '尚未启用转奶计划' })
  db.prepare(
    `UPDATE allergy_plans SET paused = 0, updated_at = datetime('now', 'localtime') WHERE id = ?`
  ).run(row.id)
  insertEvent(req.family.id, row.id, req.member?.id, 'resume', {})
  res.json(todayBundle(req.family.id, req.family))
})

/** 阶段4：标记今天完成（吃/观察推进一天） */
router.post('/p4/advance', (req, res) => {
  const row = getPlanRow(req.family.id)
  if (!row || !row.active) return res.status(404).json({ error: '尚未启用转奶计划' })
  const next = advanceP4State(row)
  db.prepare(
    `UPDATE allergy_plans SET p4_food_index = ?, p4_subphase = ?, p4_day = ?,
     updated_at = datetime('now', 'localtime') WHERE id = ?`
  ).run(next.p4_food_index, next.p4_subphase, next.p4_day, row.id)
  insertEvent(req.family.id, row.id, req.member?.id, 'p4_advance', next)
  res.json({ ...todayBundle(req.family.id, req.family), p4Done: next.done })
})

/** 最近事件 */
router.get('/events', (req, res) => {
  const limit = Math.min(parseInt(req.query.limit, 10) || 30, 100)
  const rows = db
    .prepare(
      `SELECT * FROM allergy_plan_events WHERE family_id = ?
       ORDER BY at DESC, id DESC LIMIT ?`
    )
    .all(req.family.id, limit)
  res.json({
    items: rows.map((r) => ({
      id: r.id,
      at: r.at,
      kind: r.kind,
      payload: (() => {
        try {
          return JSON.parse(r.payload_json || '{}')
        } catch {
          return {}
        }
      })(),
    })),
  })
})

export default router
