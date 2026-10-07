import { Router } from 'express'
import fs from 'fs'
import dayjs from 'dayjs'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import {
  decodeJpegBase64,
  ensureFamilyPhotoDir,
  newPhotoFilename,
  photoPaths,
  removePhotoFiles,
  MAX_JPEG_BYTES,
} from '../lib/photoStorage.js'
import {
  buildScheduleFromStart,
  buildScheduleFromEnds,
  resolvePlanSchedule,
  resolveAllergyPlanToday,
  advanceP4State,
  markFoodAvoided,
  localYmd,
  SYMPTOM_KEYS,
  parseFoodList,
  ALLERGY_PLAN_DISCLAIMER,
} from '../shared/allergyPlan.js'
import {
  buildBreastDaysFromFeedings,
  mergeBreastDays,
} from '../shared/breastDayFromFeeding.js'
import { parseLocalDateTime } from '../shared/recordTimestamp.js'

const router = Router()
router.use(authMiddleware)

function serializePlan(row) {
  if (!row) return null
  const dates = resolvePlanSchedule(row, parseFoodList(row.p4_foods_json).length)
  const planStart = dates.planStart || row.plan_start || localYmd()
  return {
    id: row.id,
    familyId: row.family_id,
    active: !!row.active,
    planStart,
    phaseDates: dates,
    paused: !!row.paused,
    p4FoodIndex: row.p4_food_index,
    p4Subphase: row.p4_subphase,
    p4Day: row.p4_day,
    p4Foods: parseFoodList(row.p4_foods_json),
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
      foods: parseFoodList(row?.p4_foods_json),
      symptoms: SYMPTOM_KEYS,
      symptomLogs: [],
      breastDays: listBreastDays(familyId, family),
    }
  }
  const planLike = {
    plan_start: row.plan_start,
    phase_dates: row.phase_dates_json,
    paused: row.paused,
    p4_food_index: row.p4_food_index,
    p4_subphase: row.p4_subphase,
    p4_day: row.p4_day,
    p4_foods_json: row.p4_foods_json,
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
    foods: parseFoodList(row.p4_foods_json),
    symptoms: SYMPTOM_KEYS,
    symptomLogs: listSymptomLogs(familyId, 40),
    breastDays: listBreastDays(familyId, family),
  }
}

function listSymptomLogs(familyId, limit = 40) {
  const rows = db
    .prepare(
      `SELECT * FROM allergy_plan_events
       WHERE family_id = ? AND kind IN ('symptom', 'symptom_detail')
       ORDER BY at DESC, id DESC LIMIT ?`
    )
    .all(familyId, limit)
  return rows.map((r) => {
    let payload = {}
    try {
      payload = JSON.parse(r.payload_json || '{}')
    } catch {
      /* ignore */
    }
    return {
      id: r.id,
      at: r.at,
      kind: r.kind,
      key: payload.key || null,
      note: payload.note || '',
      photoFilename: payload.photoFilename || null,
      label: SYMPTOM_KEYS.find((s) => s.key === payload.key)?.label || payload.key || '异常',
    }
  })
}

function listManualBreastDayEvents(familyId) {
  const rows = db
    .prepare(
      `SELECT * FROM allergy_plan_events
       WHERE family_id = ? AND kind = 'breast_day'
       ORDER BY at DESC, id DESC`
    )
    .all(familyId)
  const byDate = new Map()
  for (const r of rows) {
    let payload = {}
    try {
      payload = JSON.parse(r.payload_json || '{}')
    } catch {
      /* ignore */
    }
    const date = String(payload.date || r.at || '').slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || byDate.has(date)) continue
    byDate.set(date, {
      date,
      feeds: Number(payload.feeds) || 0,
      ml: payload.ml == null || payload.ml === '' ? null : Number(payload.ml),
    })
  }
  return [...byDate.values()]
}

/** 亲喂记录优先；无亲喂的日子才用旧手动 breast_day */
function listBreastDays(familyId, family) {
  const since = dayjs().subtract(120, 'day').format('YYYY-MM-DD')
  const feedRows = db
    .prepare(
      `SELECT timestamp, type, amount, duration FROM feeding_records
       WHERE family_id = ? AND type = 'breast_milk' AND date(timestamp) >= ?
       ORDER BY timestamp DESC`
    )
    .all(familyId, since)
  const fromFeeding = buildBreastDaysFromFeedings(feedRows, family?.birth_date)
  const fromEvents = listManualBreastDayEvents(familyId)
  return mergeBreastDays(fromFeeding, fromEvents)
}

function insertEvent(familyId, planId, memberId, kind, payload, at) {
  db.prepare(
    `INSERT INTO allergy_plan_events (family_id, plan_id, member_id, at, kind, payload_json)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    familyId,
    planId,
    memberId || null,
    at || dayjs().format('YYYY-MM-DD HH:mm:ss'),
    kind,
    JSON.stringify(payload || {})
  )
}

router.post('/breast-day', (req, res) => {
  const row = getPlanRow(req.family.id)
  if (!row || !row.active) return res.status(404).json({ error: '尚未启用转奶计划' })
  const date = String(req.body?.date || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: '请选择日期' })

  const breastOnDay = db
    .prepare(
      `SELECT COUNT(*) AS c FROM feeding_records
       WHERE family_id = ? AND type = 'breast_milk' AND date(timestamp) = ?`
    )
    .get(req.family.id, date)
  if ((breastOnDay?.c || 0) > 0) {
    return res.status(400).json({
      error: '这天已有亲喂记录，母乳顿会自动汇总；请在首页改亲喂，无需手填',
    })
  }

  const feeds = Math.min(12, Math.max(0, parseInt(req.body?.feeds, 10) || 0))
  let ml = req.body?.ml
  if (ml === '' || ml == null) ml = null
  else {
    ml = Number(ml)
    if (!Number.isFinite(ml) || ml < 0) return res.status(400).json({ error: '毫升无效' })
    ml = Math.round(ml)
  }
  if (!feeds && ml == null) return res.status(400).json({ error: '请填写顿数或毫升' })

  const existing = db
    .prepare(
      `SELECT id FROM allergy_plan_events
       WHERE family_id = ? AND kind = 'breast_day' AND substr(at, 1, 10) = ?
       ORDER BY id DESC LIMIT 1`
    )
    .get(req.family.id, date)
  const payload = JSON.stringify({ date, feeds, ml })
  const at = `${date} 12:00:00`
  if (existing) {
    db.prepare(`UPDATE allergy_plan_events SET payload_json = ?, at = ? WHERE id = ?`).run(payload, at, existing.id)
  } else {
    insertEvent(req.family.id, row.id, req.member?.id, 'breast_day', { date, feeds, ml }, at)
  }
  res.json(todayBundle(req.family.id, req.family))
})

router.post('/reset', (req, res) => {
  const familyId = req.family.id
  const events = db
    .prepare(`SELECT payload_json FROM allergy_plan_events WHERE family_id = ?`)
    .all(familyId)
  for (const row of events) {
    try {
      const payload = JSON.parse(row.payload_json || '{}')
      if (payload.photoFilename) removePhotoFiles(familyId, payload.photoFilename)
    } catch {
      /* ignore */
    }
  }
  db.prepare('DELETE FROM allergy_plan_events WHERE family_id = ?').run(familyId)
  db.prepare('DELETE FROM allergy_plans WHERE family_id = ?').run(familyId)
  db.prepare('DELETE FROM diet_records WHERE family_id = ?').run(familyId)
  res.json(todayBundle(familyId, req.family))
})

router.get('/today', (req, res) => {
  res.json(todayBundle(req.family.id, req.family))
})

router.get('/', (req, res) => {
  res.json(todayBundle(req.family.id, req.family))
})

/** 启用：只需 planStart；并清空该家庭旧饮食 */
router.post('/activate', (req, res) => {
  const familyId = req.family.id
  const planStart =
    req.body?.planStart && /^\d{4}-\d{2}-\d{2}$/.test(req.body.planStart)
      ? req.body.planStart
      : localYmd()
  const dates = buildScheduleFromStart(planStart)
  const datesJson = JSON.stringify(dates)
  const existing = getPlanRow(familyId)

  db.prepare('DELETE FROM diet_records WHERE family_id = ?').run(familyId)

  if (existing) {
    db.prepare(
      `UPDATE allergy_plans SET active = 1, plan_start = ?, phase_dates_json = ?, paused = 0,
       p4_food_index = 0, p4_subphase = 'observe', p4_day = 1, p4_foods_json = '[]', avoided_foods_json = '[]',
       updated_at = datetime('now', 'localtime') WHERE id = ?`
    ).run(planStart, datesJson, existing.id)
    insertEvent(familyId, existing.id, req.member?.id, 'activate', { planStart, reset: true })
  } else {
    const info = db
      .prepare(
        `INSERT INTO allergy_plans (family_id, active, plan_start, phase_dates_json, p4_subphase)
         VALUES (?, 1, ?, ?, 'observe')`
      )
      .run(familyId, planStart, datesJson)
    insertEvent(familyId, info.lastInsertRowid, req.member?.id, 'activate', { planStart })
  }
  res.json(todayBundle(familyId, req.family))
})

/** 改开始日 / 各阶段结束日，或备注。不删除已记异常与饮食。 */
router.put('/', (req, res) => {
  const row = getPlanRow(req.family.id)
  if (!row) return res.status(404).json({ error: '尚未启用转奶计划' })

  const foodCount = parseFoodList(row.p4_foods_json).length
  let planStart = row.plan_start || localYmd()
  if (req.body?.planStart && /^\d{4}-\d{2}-\d{2}$/.test(req.body.planStart)) {
    planStart = req.body.planStart
  }

  let dates
  if (req.body?.rebuildDefault) {
    dates = buildScheduleFromStart(planStart, foodCount)
  } else if (req.body?.p1End || req.body?.p2End || req.body?.p3End) {
    dates = buildScheduleFromEnds(
      {
        planStart,
        p1End: req.body.p1End,
        p2End: req.body.p2End,
        p3End: req.body.p3End,
      },
      foodCount
    )
    if (dates.error) return res.status(400).json({ error: dates.error })
  } else {
    dates = req.body?.planStart
      ? buildScheduleFromStart(planStart, foodCount)
      : resolvePlanSchedule(row, foodCount)
  }

  const datesJson = JSON.stringify(dates)
  const notes = req.body?.notes != null ? String(req.body.notes).slice(0, 500) : row.notes
  const notify =
    req.body?.notifyEnabled == null ? row.notify_enabled : req.body.notifyEnabled ? 1 : 0
  const active = req.body?.active == null ? row.active : req.body.active ? 1 : 0

  db.prepare(
    `UPDATE allergy_plans SET plan_start = ?, phase_dates_json = ?, notes = ?, notify_enabled = ?, active = ?,
     updated_at = datetime('now', 'localtime') WHERE id = ?`
  ).run(dates.planStart || planStart, datesJson, notes, notify, active, row.id)

  insertEvent(req.family.id, row.id, req.member?.id, 'update', {
    planStart: dates.planStart || planStart,
    p1End: dates.p1?.end,
    p2End: dates.p2?.end,
    p3End: dates.p3?.end,
  })
  res.json(todayBundle(req.family.id, req.family))
})

/** 快速异常（阶段3暂停 / 阶段4标忌口并跳过该类） */
router.post('/symptom', (req, res) => {
  const row = getPlanRow(req.family.id)
  if (!row || !row.active) return res.status(404).json({ error: '尚未启用转奶计划' })

  const key = String(req.body?.key || '')
  if (!SYMPTOM_KEYS.some((s) => s.key === key)) {
    return res.status(400).json({ error: '未知异常类型' })
  }

  const bundle = todayBundle(req.family.id, req.family)
  const phaseKey = bundle.today?.phaseKey

  if (phaseKey === 'p3') {
    db.prepare(
      `UPDATE allergy_plans SET paused = 1, updated_at = datetime('now', 'localtime') WHERE id = ?`
    ).run(row.id)
  } else if (phaseKey === 'p4') {
    const foods = parseFoodList(row.p4_foods_json)
    const foodName = foods[row.p4_food_index]
    if (foodName) {
      const next = markFoodAvoided({ ...row, p4_foods_json: row.p4_foods_json }, foodName)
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

  insertEvent(req.family.id, row.id, req.member?.id, 'symptom', { key, phaseKey })
  res.json(todayBundle(req.family.id, req.family))
})

/**
 * 阶段3 细致异常：日期时间 + 说明 + 可选照片
 * body: { key, at, note, photoBase64? }
 */
router.post('/symptom-detail', (req, res) => {
  const row = getPlanRow(req.family.id)
  if (!row || !row.active) return res.status(404).json({ error: '尚未启用转奶计划' })

  const key = String(req.body?.key || 'other')
  if (!SYMPTOM_KEYS.some((s) => s.key === key)) {
    return res.status(400).json({ error: '未知异常类型' })
  }
  let at = String(req.body?.at || '').trim()
  if (!at) at = dayjs().format('YYYY-MM-DD HH:mm:ss')
  else {
    const parsed = parseLocalDateTime(at)
    if (!parsed.isValid()) return res.status(400).json({ error: '时间无效' })
    at = parsed.format('YYYY-MM-DD HH:mm:ss')
  }
  const note = req.body?.note != null ? String(req.body.note).trim().slice(0, 1000) : ''

  let photoFilename = null
  if (req.body?.photoBase64) {
    const buf = decodeJpegBase64(req.body.photoBase64)
    if (!buf) return res.status(400).json({ error: '照片无效，请用 JPEG' })
    if (buf.length > MAX_JPEG_BYTES) {
      return res.status(400).json({ error: '照片过大' })
    }
    ensureFamilyPhotoDir(req.family.id)
    photoFilename = `alg_${newPhotoFilename()}`
    const paths = photoPaths(req.family.id, photoFilename)
    fs.writeFileSync(paths.full, buf)
    // 缩略图复用原图缩小成本高，先写同文件副本名
    try {
      fs.copyFileSync(paths.full, paths.thumb)
    } catch {
      /* ignore */
    }
  }

  const phaseKey = String(req.body?.phaseKey || '')
  if (phaseKey === 'p3') {
    db.prepare(
      `UPDATE allergy_plans SET paused = 1, updated_at = datetime('now', 'localtime') WHERE id = ?`
    ).run(row.id)
  } else if (phaseKey === 'p4') {
    const foods = parseFoodList(row.p4_foods_json)
    const foodName = foods[row.p4_food_index]
    if (foodName) {
      const next = markFoodAvoided(row, foodName)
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

  insertEvent(
    req.family.id,
    row.id,
    req.member?.id,
    'symptom_detail',
    { key, note, photoFilename, phaseKey },
    at
  )
  res.json(todayBundle(req.family.id, req.family))
})

/** 异常照片 */
router.get('/symptom-photo/:filename', (req, res) => {
  const name = String(req.params.filename || '')
  if (!/^alg_[a-f0-9-]+\.jpg$/i.test(name)) {
    return res.status(400).json({ error: '无效文件名' })
  }
  const paths = photoPaths(req.family.id, name)
  if (!fs.existsSync(paths.full)) return res.status(404).json({ error: '不存在' })
  res.type('image/jpeg')
  fs.createReadStream(paths.full).pipe(res)
})

router.post('/resume', (req, res) => {
  const row = getPlanRow(req.family.id)
  if (!row) return res.status(404).json({ error: '尚未启用转奶计划' })
  db.prepare(
    `UPDATE allergy_plans SET paused = 0, updated_at = datetime('now', 'localtime') WHERE id = ?`
  ).run(row.id)
  insertEvent(req.family.id, row.id, req.member?.id, 'resume', {})
  res.json(todayBundle(req.family.id, req.family))
})

router.post('/p4/foods', (req, res) => {
  const row = getPlanRow(req.family.id)
  if (!row || !row.active) return res.status(404).json({ error: '尚未启用转奶计划' })
  const name = String(req.body?.name || '').trim().replace(/\s+/g, ' ').slice(0, 40)
  if (!name) return res.status(400).json({ error: '请填写食物名' })
  const foods = parseFoodList(row.p4_foods_json)
  if (foods.includes(name)) return res.status(400).json({ error: '已经加过这种食物' })
  foods.push(name)
  const waiting = row.p4_subphase === 'done' || row.p4_food_index >= foods.length - 1
  const nextIndex = waiting && row.p4_subphase === 'done' ? foods.length - 1 : row.p4_food_index
  const nextDay = waiting && row.p4_subphase === 'done' ? 1 : row.p4_day
  db.prepare(
    `UPDATE allergy_plans SET p4_foods_json = ?, p4_food_index = ?, p4_day = ?, p4_subphase = 'observe',
     updated_at = datetime('now', 'localtime') WHERE id = ?`
  ).run(JSON.stringify(foods), nextIndex, nextDay || 1, row.id)
  insertEvent(req.family.id, row.id, req.member?.id, 'p4_food_add', { name })
  res.json(todayBundle(req.family.id, req.family))
})

/** 阶段4：记观察一天；满 3 天自动排除该类进入下一类。body.exclude=true 立即排除 */
router.post('/p4/advance', (req, res) => {
  const row = getPlanRow(req.family.id)
  if (!row || !row.active) return res.status(404).json({ error: '尚未启用转奶计划' })
  const exclude = !!req.body?.exclude
  const pass = !!req.body?.pass
  const next = advanceP4State(row, { exclude, pass })
  if (next.error) return res.status(400).json({ error: next.error })
  db.prepare(
    `UPDATE allergy_plans SET p4_food_index = ?, p4_subphase = ?, p4_day = ?, avoided_foods_json = ?,
     updated_at = datetime('now', 'localtime') WHERE id = ?`
  ).run(next.p4_food_index, next.p4_subphase, next.p4_day, next.avoided_foods_json, row.id)
  insertEvent(req.family.id, row.id, req.member?.id, 'p4_advance', next)
  res.json({ ...todayBundle(req.family.id, req.family), p4Done: next.done })
})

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
