import { Router } from 'express'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import { normalizeGender } from '../lib/reference.js'

const router = Router()
router.use(authMiddleware)

function familySettings(family) {
  return {
    notifyNewRecord: !!family.notify_new_record,
    notifyFeedingOverdue: true,
    gender: normalizeGender(family.gender),
    babyName: family.baby_name,
    birthDate: family.birth_date,
  }
}

router.get('/', (req, res) => {
  res.json(familySettings(req.family))
})

router.patch('/', (req, res) => {
  if (typeof req.body.notifyNewRecord === 'boolean') {
    db.prepare('UPDATE family SET notify_new_record = ? WHERE id = ?').run(
      req.body.notifyNewRecord ? 1 : 0,
      req.family.id
    )
  }

  if (req.body.gender === 'boy' || req.body.gender === 'girl') {
    db.prepare('UPDATE family SET gender = ? WHERE id = ?').run(
      normalizeGender(req.body.gender),
      req.family.id
    )
  }

  const family = db.prepare('SELECT * FROM family WHERE id = ?').get(req.family.id)
  res.json(familySettings(family))
})

export default router
