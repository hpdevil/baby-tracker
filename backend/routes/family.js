import { Router } from 'express'
import dayjs from 'dayjs'
import db, { runInTransaction } from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import { normalizeGender, TEMP_REF, resolveDailyFeedTarget } from '../lib/reference.js'
import {
  countByType,
  listMembersWithStats,
  exportFamilyBundle,
  purgeFamilyTypes,
  serializeFamilyPublic,
  RECORD_TABLES,
} from '../lib/familyData.js'

const router = Router()
router.use(authMiddleware)

router.get('/', (req, res) => {
  const family = db.prepare('SELECT * FROM family WHERE id = ?').get(req.family.id)
  res.json({
    family: serializeFamilyPublic(family),
    members: listMembersWithStats(family.id),
    counts: countByType(family.id),
    currentMemberId: req.member.id,
  })
})

router.patch('/', (req, res) => {
  const family = db.prepare('SELECT * FROM family WHERE id = ?').get(req.family.id)
  const updates = []
  const params = []

  if (typeof req.body.babyName === 'string' && req.body.babyName.trim()) {
    updates.push('baby_name = ?')
    params.push(req.body.babyName.trim())
  }
  if (typeof req.body.birthDate === 'string' && req.body.birthDate.trim()) {
    updates.push('birth_date = ?')
    params.push(req.body.birthDate.trim())
  }
  if (req.body.gender === 'boy' || req.body.gender === 'girl') {
    updates.push('gender = ?')
    params.push(normalizeGender(req.body.gender))
  }
  if (typeof req.body.code === 'string' && req.body.code.trim()) {
    const nextCode = req.body.code.trim()
    if (nextCode !== family.code) {
      const clash = db.prepare('SELECT id FROM family WHERE code = ? AND id != ?').get(nextCode, family.id)
      if (clash) {
        return res.status(400).json({ error: '该家庭暗号已被使用' })
      }
      updates.push('code = ?')
      params.push(nextCode)
    }
  }

  if (!updates.length) {
    return res.status(400).json({ error: '没有可更新的字段' })
  }

  params.push(family.id)
  db.prepare(`UPDATE family SET ${updates.join(', ')} WHERE id = ?`).run(...params)

  const updated = db.prepare('SELECT * FROM family WHERE id = ?').get(family.id)
  const daysSinceBirth = Math.max(
    0,
    Math.floor((Date.now() - new Date(updated.birth_date).getTime()) / (1000 * 60 * 60 * 24))
  )

  res.json({
    family: {
      ...serializeFamilyPublic(updated),
      daysSinceBirth,
    },
  })
})

router.delete('/members/:id', (req, res) => {
  const memberId = Number(req.params.id)
  const member = db
    .prepare('SELECT * FROM members WHERE id = ? AND family_id = ?')
    .get(memberId, req.family.id)

  if (!member) return res.status(404).json({ error: '成员不存在' })
  if (member.id === req.member.id) {
    return res.status(400).json({ error: '不能删除当前登录的角色，请换角色后再删' })
  }

  runInTransaction(() => {
    for (const table of Object.values(RECORD_TABLES)) {
      db.prepare(`UPDATE ${table} SET member_id = NULL WHERE family_id = ? AND member_id = ?`).run(
        req.family.id,
        memberId
      )
    }
    db.prepare('DELETE FROM members WHERE id = ?').run(memberId)
  })

  res.json({ success: true })
})

router.post('/purge', (req, res) => {
  const types = Array.isArray(req.body.types) ? req.body.types : []
  const valid = types.filter((t) => RECORD_TABLES[t])
  if (!valid.length) {
    return res.status(400).json({ error: '请选择要清空的数据类型' })
  }

  const deleted = purgeFamilyTypes(req.family.id, valid)
  res.json({ deleted, counts: countByType(req.family.id) })
})

router.get('/export', (req, res) => {
  const bundle = exportFamilyBundle(req.family.id)
  if (!bundle) return res.status(404).json({ error: '家庭不存在' })

  const name = (bundle.family.baby_name || 'family').replace(/[^\w\u4e00-\u9fff-]+/g, '_')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${name}-export.json"`)
  res.send(JSON.stringify(bundle, null, 2))
})

/** 医生就诊摘要（结构化 JSON，供打印页使用） */
router.get('/doctor-export', (req, res) => {
  const from = String(req.query.from || '').trim()
  const to = String(req.query.to || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    return res.status(400).json({ error: '请提供 from/to 日期（YYYY-MM-DD）' })
  }
  if (dayjs(from).isAfter(dayjs(to))) {
    return res.status(400).json({ error: '开始日期不能晚于结束日期' })
  }

  const familyId = req.family.id
  const family = db.prepare('SELECT * FROM family WHERE id = ?').get(familyId)
  const ageDays = Math.max(0, dayjs(to).diff(dayjs(family.birth_date), 'day'))

  const feedings = db
    .prepare(
      `SELECT timestamp, type, amount, duration, remark, formula_region, formula_mix_hk_pct
       FROM feeding_records
       WHERE family_id = ? AND date(timestamp) >= ? AND date(timestamp) <= ?
       ORDER BY timestamp ASC`
    )
    .all(familyId, from, to)

  const temperatures = db
    .prepare(
      `SELECT timestamp, value, method, ambient, remark
       FROM temperature_records
       WHERE family_id = ? AND date(timestamp) >= ? AND date(timestamp) <= ?
       ORDER BY timestamp ASC`
    )
    .all(familyId, from, to)

  const medicines = db
    .prepare(
      `SELECT timestamp, name, category, dose, remark
       FROM medicine_records
       WHERE family_id = ? AND date(timestamp) >= ? AND date(timestamp) <= ?
       ORDER BY timestamp ASC`
    )
    .all(familyId, from, to)

  const growth = db
    .prepare(
      `SELECT record_date, weight, height, head_circumference, remark
       FROM growth_records
       WHERE family_id = ? AND record_date >= ? AND record_date <= ?
       ORDER BY record_date ASC`
    )
    .all(familyId, from, to)

  const diaperRows = db
    .prepare(
      `SELECT timestamp, type, remark
       FROM diaper_records
       WHERE family_id = ? AND date(timestamp) >= ? AND date(timestamp) <= ?
       ORDER BY timestamp ASC`
    )
    .all(familyId, from, to)

  const spitRows = db
    .prepare(
      `SELECT timestamp, amount, overflow, projectile, nose, calm_after, material_normal, remark
       FROM spit_records
       WHERE family_id = ? AND date(timestamp) >= ? AND date(timestamp) <= ?
       ORDER BY timestamp ASC`
    )
    .all(familyId, from, to)

  const dietRows = db
    .prepare(
      `SELECT timestamp, food, amount, unit, remark
       FROM diet_records
       WHERE family_id = ? AND date(timestamp) >= ? AND date(timestamp) <= ?
       ORDER BY timestamp ASC`
    )
    .all(familyId, from, to)

  const solidRows = db
    .prepare(
      `SELECT timestamp, food, amount, unit, texture, is_new, reaction, remark
       FROM solid_records
       WHERE family_id = ? AND date(timestamp) >= ? AND date(timestamp) <= ?
       ORDER BY timestamp ASC`
    )
    .all(familyId, from, to)

  const diaperSummary = {
    total: diaperRows.length,
    pee: diaperRows.filter((d) => d.type === 'pee' || d.type === 'both').length,
    poop: diaperRows.filter((d) => d.type === 'poop' || d.type === 'both').length,
  }

  const feedingSummary = {
    count: feedings.length,
    totalMl: feedings.reduce((s, r) => s + (r.amount || 0), 0),
    byType: {
      breast_milk: feedings.filter((f) => f.type === 'breast_milk').length,
      formula: feedings.filter((f) => f.type === 'formula').length,
      pumped_milk: feedings.filter((f) => f.type === 'pumped_milk').length,
      hydrolyzed_formula: feedings.filter((f) => f.type === 'hydrolyzed_formula').length,
    },
  }

  const tempSummary = {
    count: temperatures.length,
    max: temperatures.length ? Math.max(...temperatures.map((t) => t.value)) : null,
    feverCount: temperatures.filter((t) => t.value >= TEMP_REF.fever).length,
  }

  const spitSummary = {
    count: spitRows.length,
    totalMl: spitRows.reduce((s, r) => s + (Number(r.amount) || 0), 0),
  }

  const dietSummary = {
    count: dietRows.length,
  }

  const solidSummary = {
    count: solidRows.length,
    newCount: solidRows.filter((r) => r.is_new).length,
    foods: [...new Set(solidRows.map((r) => r.food).filter(Boolean))],
  }

  const dayCount = Math.max(1, dayjs(to).diff(dayjs(from), 'day') + 1)
  const avgMlPerDay = Math.round(feedingSummary.totalMl / dayCount)
  const latestWeightRow = db
    .prepare(
      `SELECT weight, record_date FROM growth_records
       WHERE family_id = ? AND record_date <= ?
       ORDER BY record_date DESC LIMIT 1`
    )
    .get(familyId, to)
  const feedTarget = resolveDailyFeedTarget(ageDays, latestWeightRow?.weight, {
    weightDate: latestWeightRow?.record_date,
    asOfDate: to,
  })
  const feedSlack = Math.max(60, Math.round(feedTarget.median * 0.15))
  let feedPace = '节奏正常'
  if (avgMlPerDay + feedSlack < feedTarget.median) feedPace = '偏少'
  else if (avgMlPerDay > feedTarget.median + feedSlack) feedPace = '偏多'
  let targetLabel = `日中位约 ${feedTarget.median} ml（按日龄）`
  if (feedTarget.source === 'weight' && feedTarget.weightKg != null) {
    targetLabel = `日中位约 ${feedTarget.median} ml（按 ${feedTarget.weightKg}kg）`
  } else if (feedTarget.source === 'age_stale' && feedTarget.weightAgeDays != null) {
    targetLabel = `日中位约 ${feedTarget.median} ml（按日龄；体重已 ${feedTarget.weightAgeDays} 天未更新）`
  }

  const medicineNames = [...new Set(medicines.map((m) => m.name).filter(Boolean))]
  const highlights = [
    {
      id: 'feeding',
      title: '喂养节奏',
      text: `${from}～${to} 共 ${feedingSummary.count} 次、计量 ${feedingSummary.totalMl} ml，日均约 ${avgMlPerDay} ml；${targetLabel}；总体${feedPace}。`,
    },
    {
      id: 'temperature',
      title: '发热',
      text:
        tempSummary.count === 0
          ? '期间无体温记录。'
          : `测温 ${tempSummary.count} 次，最高 ${tempSummary.max}°C，≥${TEMP_REF.fever}°C ${tempSummary.feverCount} 次。`,
    },
    {
      id: 'spit',
      title: '吐奶',
      text:
        spitSummary.count === 0
          ? '期间无吐奶记录。'
          : `${spitSummary.count} 次，合计约 ${spitSummary.totalMl} ml。`,
    },
    {
      id: 'solid',
      title: '辅食',
      text:
        solidSummary.count === 0
          ? '期间无辅食记录。'
          : `${solidSummary.count} 次${solidSummary.newCount ? `，其中新食物 ${solidSummary.newCount} 次` : ''}：${solidSummary.foods.slice(0, 8).join('、')}${solidSummary.foods.length > 8 ? '…' : ''}。`,
    },
    {
      id: 'medicine',
      title: '用药',
      text:
        medicines.length === 0
          ? '期间无用药/补剂记录。'
          : `${medicines.length} 次：${medicineNames.slice(0, 8).join('、')}${medicineNames.length > 8 ? '…' : ''}。`,
    },
  ]

  res.json({
    exportedAt: new Date().toISOString(),
    range: { from, to },
    baby: {
      name: family.baby_name,
      birthDate: family.birth_date,
      gender: normalizeGender(family.gender),
      ageDaysAtEnd: ageDays,
    },
    summary: {
      feeding: feedingSummary,
      temperature: tempSummary,
      medicine: { count: medicines.length },
      diaper: diaperSummary,
      growth: { count: growth.length },
      spit: spitSummary,
      solid: solidSummary,
      diet: dietSummary,
    },
    highlights,
    feeding: feedings,
    temperature: temperatures,
    medicine: medicines,
    growth,
    spit: spitRows.map((r) => ({
      ...r,
      overflow: !!r.overflow,
      projectile: !!r.projectile,
      nose: !!r.nose,
      calm_after: !!r.calm_after,
      material_normal: !!r.material_normal,
    })),
    diet: dietRows,
    solid: solidRows.map((r) => ({ ...r, is_new: !!r.is_new })),
    diaper: diaperRows,
    diaperSummary,
  })
})

export default router
