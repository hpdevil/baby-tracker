import { Router } from 'express'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'

const router = Router()
router.use(authMiddleware)

router.get('/', (req, res) => {
  res.json({
    notifyNewRecord: !!req.family.notify_new_record,
    notifyFeedingOverdue: true,
  })
})

router.patch('/', (req, res) => {
  if (typeof req.body.notifyNewRecord === 'boolean') {
    db.prepare('UPDATE family SET notify_new_record = ? WHERE id = ?').run(
      req.body.notifyNewRecord ? 1 : 0,
      req.family.id
    )
  }

  const family = db.prepare('SELECT * FROM family WHERE id = ?').get(req.family.id)
  res.json({
    notifyNewRecord: !!family.notify_new_record,
    notifyFeedingOverdue: true,
  })
})

export default router
