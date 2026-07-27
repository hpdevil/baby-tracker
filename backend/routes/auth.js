import { Router } from 'express'
import db from '../db/database.js'

const router = Router()

router.post('/login', (req, res) => {
  const { code, role, babyName, birthDate } = req.body

  if (!code || !role) {
    return res.status(400).json({ error: '请填写家庭暗号和您的角色' })
  }

  let family = db.prepare('SELECT * FROM family WHERE code = ?').get(code)

  if (!family) {
    if (!babyName || !birthDate) {
      return res.status(400).json({
        error: '首次使用请填写宝宝姓名和出生日期',
        needSetup: true,
      })
    }
    const result = db
      .prepare('INSERT INTO family (code, baby_name, birth_date) VALUES (?, ?, ?)')
      .run(code, babyName, birthDate)
    family = db.prepare('SELECT * FROM family WHERE id = ?').get(result.lastInsertRowid)
  }

  let member = db
    .prepare('SELECT * FROM members WHERE family_id = ? AND role = ?')
    .get(family.id, role)

  if (!member) {
    const result = db
      .prepare('INSERT INTO members (family_id, role) VALUES (?, ?)')
      .run(family.id, role)
    member = { id: result.lastInsertRowid, role }
  }

  const daysSinceBirth = Math.floor(
    (Date.now() - new Date(family.birth_date).getTime()) / (1000 * 60 * 60 * 24)
  )

  console.log(`[LOGIN] ${code} / ${role} → 宝宝「${family.baby_name}」第 ${daysSinceBirth} 天`)

  res.json({
    family: {
      id: family.id,
      code: family.code,
      babyName: family.baby_name,
      birthDate: family.birth_date,
      daysSinceBirth,
    },
    member: { id: member.id, role: member.role },
  })
})

export default router
