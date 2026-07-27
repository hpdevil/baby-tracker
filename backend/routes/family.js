import { Router } from 'express'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import { normalizeGender } from '../lib/reference.js'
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

  const run = db.transaction(() => {
    for (const table of Object.values(RECORD_TABLES)) {
      db.prepare(`UPDATE ${table} SET member_id = NULL WHERE family_id = ? AND member_id = ?`).run(
        req.family.id,
        memberId
      )
    }
    db.prepare('DELETE FROM members WHERE id = ?').run(memberId)
  })
  run()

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

export default router
