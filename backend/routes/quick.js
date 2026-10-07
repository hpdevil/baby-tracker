import { Router } from 'express'
import dayjs from 'dayjs'
import db from '../db/database.js'
import { notifyNewRecord } from '../services/notification.js'
import { bumpFamilyDataRevision } from '../lib/familyRevision.js'

const router = Router()

export const REMARK_AMOUNT_SKIPPED = '【快捷·量未填】'
export const REMARK_DIAPER_TYPE_SKIPPED = '【快捷·类型未填】'

const FEED_LABELS = {
  formula: '奶粉',
  pumped_milk: '瓶喂母乳',
}

const DIAPER_LABELS = { pee: '小便', poop: '大便', both: '大小便' }

function resolveFamilyByToken(token) {
  if (!token || typeof token !== 'string') return null
  return db.prepare('SELECT * FROM family WHERE quick_token = ?').get(token.trim())
}

function ensureQuickMember(family) {
  const role = family.quick_member_role || '妈妈'
  let member = db
    .prepare('SELECT * FROM members WHERE family_id = ? AND role = ?')
    .get(family.id, role)
  if (!member) {
    const result = db
      .prepare('INSERT INTO members (family_id, role) VALUES (?, ?)')
      .run(family.id, role)
    member = { id: result.lastInsertRowid, role }
  }
  return member
}

function nowLocal() {
  return dayjs().format('YYYY-MM-DD HH:mm:ss')
}

/** 校验 token 是否有效（H5 页加载时用） */
router.get('/meta/:token', (req, res) => {
  const family = resolveFamilyByToken(req.params.token)
  if (!family) return res.status(404).json({ error: '链接无效或已重置' })
  res.json({
    ok: true,
    babyName: family.baby_name,
    role: family.quick_member_role || '妈妈',
  })
})

router.post('/feeding', async (req, res) => {
  const { token, type, amount, skippedAmount } = req.body
  const family = resolveFamilyByToken(token)
  if (!family) return res.status(401).json({ error: '链接无效或已重置' })

  if (!['formula', 'pumped_milk'].includes(type)) {
    return res.status(400).json({ error: '仅支持奶粉或瓶喂母乳' })
  }

  const skip = !!skippedAmount || amount == null || amount === ''
  let ml = null
  if (!skip) {
    ml = Number(amount)
    if (!Number.isFinite(ml) || ml < 0) {
      return res.status(400).json({ error: '毫升数无效' })
    }
  }

  const member = ensureQuickMember(family)
  const remark = skip ? REMARK_AMOUNT_SKIPPED : null
  const timestamp = nowLocal()

  const result = db
    .prepare(
      `INSERT INTO feeding_records (family_id, member_id, timestamp, type, amount, duration, remark)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(family.id, member.id, timestamp, type, ml, null, remark)

  const record = db.prepare('SELECT * FROM feeding_records WHERE id = ?').get(result.lastInsertRowid)
  const summary = skip
    ? `${FEED_LABELS[type]} · 量未填`
    : `${FEED_LABELS[type]} ${ml}ml`

  notifyNewRecord(family.baby_name, member.role, '喂奶', summary, family).catch(console.error)
  bumpFamilyDataRevision(family.id)
  res.status(201).json(record)
})

router.post('/diaper', async (req, res) => {
  const { token, type, skippedType } = req.body
  const family = resolveFamilyByToken(token)
  if (!family) return res.status(401).json({ error: '链接无效或已重置' })

  const skip = !!skippedType
  let diaperType = type
  if (skip) {
    diaperType = 'pee'
  } else if (!['pee', 'poop', 'both'].includes(diaperType)) {
    return res.status(400).json({ error: '请选择小便、大便或都有' })
  }

  const member = ensureQuickMember(family)
  const remark = skip ? REMARK_DIAPER_TYPE_SKIPPED : null
  const timestamp = nowLocal()

  const result = db
    .prepare(
      `INSERT INTO diaper_records (family_id, member_id, timestamp, type, color, texture, remark)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(family.id, member.id, timestamp, diaperType, null, null, remark)

  const record = db.prepare('SELECT * FROM diaper_records WHERE id = ?').get(result.lastInsertRowid)
  const summary = skip ? '类型未填' : DIAPER_LABELS[diaperType]

  notifyNewRecord(family.baby_name, member.role, '换尿布', summary, family).catch(console.error)
  bumpFamilyDataRevision(family.id)
  res.status(201).json(record)
})

export default router
