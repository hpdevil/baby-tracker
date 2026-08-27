import { Router } from 'express'
import dayjs from 'dayjs'
import { authMiddleware } from '../middleware/auth.js'
import { buildInsightsAlerts } from '../lib/alerts.js'

const router = Router()
router.use(authMiddleware)

router.get('/alerts', (req, res) => {
  const alerts = buildInsightsAlerts(req.family.id)
  res.json({ alerts, generatedAt: dayjs().toISOString() })
})

export default router
