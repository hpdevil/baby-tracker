import { Router } from 'express'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import { notifyNewRecord } from '../services/notification.js'

const router = Router()
router.use(authMiddleware)

const PRESETS = ['维生素D', '益生菌', '钙剂', '铁剂', '退烧药', '眼药水']

router.get('/presets', (_req, res) => {
  res.json({ presets: PRESETS })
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

  const { timestamp, name, category, dose, remark } = req.body
  const cat = category === 'medicine' ? 'medicine' : category === 'supplement' ? 'supplement' : existing.category

  db.prepare(
    `UPDATE medicine_records SET timestamp = ?, name = ?, category = ?, dose = ?, remark = ?
     WHERE id = ?`
  ).run(
    timestamp || existing.timestamp,
    name?.trim() || existing.name,
    cat,
    dose !== undefined ? dose : existing.dose,
    remark !== undefined ? remark : existing.remark,
    existing.id
  )

  res.json(db.prepare('SELECT * FROM medicine_records WHERE id = ?').get(existing.id))
})

router.delete('/:id', (req, res) => {
  const record = db
    .prepare('SELECT * FROM medicine_records WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!record) return res.status(404).json({ error: '记录不存在' })
  db.prepare('DELETE FROM medicine_records WHERE id = ?').run(req.params.id)
  res.json({ success: true })
})

export default router
