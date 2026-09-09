import { Router } from 'express'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'

const router = Router()
router.use(authMiddleware)

const ALLOWED_JE = new Set(['live', 'inact'])
const ALLOWED_HEPA = new Set(['live', 'inact'])

function loadPrefs(familyId) {
  const family = db.prepare('SELECT vaccine_je_path, vaccine_hepa_path FROM family WHERE id = ?').get(familyId)
  return {
    jePath: family?.vaccine_je_path === 'inact' ? 'inact' : 'live',
    hepaPath: family?.vaccine_hepa_path === 'inact' ? 'inact' : 'live',
  }
}

function loadRecords(familyId) {
  const rows = db
    .prepare(
      `SELECT vaccine_key, given, given_date, updated_at, member_id
       FROM vaccine_records WHERE family_id = ?`
    )
    .all(familyId)
  const map = {}
  for (const row of rows) {
    let givenDate = row.given_date || null
    // 旧数据可能只有 updated_at：补成日期便于首页观察窗
    if (row.given && !givenDate && row.updated_at) {
      givenDate = String(row.updated_at).slice(0, 10)
    }
    map[row.vaccine_key] = {
      given: !!row.given,
      givenDate,
      updatedAt: row.updated_at || null,
      memberId: row.member_id || null,
    }
  }
  return map
}

router.get('/', (req, res) => {
  res.json({
    prefs: loadPrefs(req.family.id),
    records: loadRecords(req.family.id),
  })
})

router.patch('/prefs', (req, res) => {
  const jePath = ALLOWED_JE.has(req.body?.jePath) ? req.body.jePath : null
  const hepaPath = ALLOWED_HEPA.has(req.body?.hepaPath) ? req.body.hepaPath : null
  if (!jePath && !hepaPath) {
    return res.status(400).json({ error: '请提供 jePath 或 hepaPath' })
  }
  if (jePath) {
    db.prepare('UPDATE family SET vaccine_je_path = ? WHERE id = ?').run(jePath, req.family.id)
  }
  if (hepaPath) {
    db.prepare('UPDATE family SET vaccine_hepa_path = ? WHERE id = ?').run(hepaPath, req.family.id)
  }
  res.json({ prefs: loadPrefs(req.family.id), records: loadRecords(req.family.id) })
})

router.put('/:key', (req, res) => {
  const key = String(req.params.key || '').trim()
  if (!key || key.length > 64) {
    return res.status(400).json({ error: '无效的疫苗标识' })
  }
  const given = !!req.body?.given
  let givenDate = req.body?.givenDate ? String(req.body.givenDate).slice(0, 10) : null
  if (givenDate && !/^\d{4}-\d{2}-\d{2}$/.test(givenDate)) {
    return res.status(400).json({ error: '接种日期格式应为 YYYY-MM-DD' })
  }
  if (!given) {
    givenDate = null
  } else if (!givenDate) {
    // 记已打默认今天，便于首页「此刻」进入观察窗
    const d = new Date()
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    givenDate = `${y}-${m}-${day}`
  }

  db.prepare(
    `INSERT INTO vaccine_records (family_id, vaccine_key, given, given_date, member_id, updated_at)
     VALUES (?, ?, ?, ?, ?, datetime('now', 'localtime'))
     ON CONFLICT(family_id, vaccine_key) DO UPDATE SET
       given = excluded.given,
       given_date = excluded.given_date,
       member_id = excluded.member_id,
       updated_at = datetime('now', 'localtime')`
  ).run(req.family.id, key, given ? 1 : 0, givenDate, req.member?.id || null)

  res.json({
    prefs: loadPrefs(req.family.id),
    records: loadRecords(req.family.id),
  })
})

export default router
