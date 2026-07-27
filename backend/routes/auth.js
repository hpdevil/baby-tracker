import { Router } from 'express'
import db from '../db/database.js'
import { normalizeGender } from '../lib/reference.js'

const router = Router()

router.post('/login', (req, res) => {
  const { code, role, babyName, birthDate, gender } = req.body

  if (!code || !role) {
    return res.status(400).json({ error: '请填写家庭暗号和您的角色' })
  }

  let family = db.prepare('SELECT * FROM family WHERE code = ?').get(code)

  if (!family) {
    if (!babyName || !birthDate || !gender) {
      return res.status(400).json({
        error: '首次使用请填写宝宝姓名、性别和出生日期',
        needSetup: true,
      })
    }
    const g = normalizeGender(gender)
    const result = db
      .prepare('INSERT INTO family (code, baby_name, birth_date, gender) VALUES (?, ?, ?, ?)')
      .run(code, babyName, birthDate, g)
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

  const familyGender = normalizeGender(family.gender)
  console.log(
    `[LOGIN] ${code} / ${role} → 宝宝「${family.baby_name}」${familyGender === 'girl' ? '女孩' : '男孩'} 第 ${daysSinceBirth} 天`
  )

  res.json({
    family: {
      id: family.id,
      code: family.code,
      babyName: family.baby_name,
      birthDate: family.birth_date,
      gender: familyGender,
      daysSinceBirth,
    },
    member: { id: member.id, role: member.role },
  })
})

export default router
