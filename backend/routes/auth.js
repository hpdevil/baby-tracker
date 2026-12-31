import { Router } from 'express'
import db, { runInTransaction } from '../db/database.js'
import { normalizeGender } from '../lib/reference.js'
import {
  consumeInviteInTx,
  familyAccessStatus,
  inviteRequired,
  previewInvite,
} from '../lib/invites.js'

const router = Router()

router.get('/invite-policy', (_req, res) => {
  res.json({ requireInvite: inviteRequired() })
})

router.post('/invite/preview', (req, res) => {
  const result = previewInvite(req.body?.inviteCode || req.body?.code)
  if (!result.ok) return res.status(400).json({ error: result.error })
  res.json(result)
})

router.post('/login', (req, res) => {
  const { code, role, babyName, birthDate, gender, inviteCode } = req.body

  if (!code || !role) {
    return res.status(400).json({ error: '请填写家庭暗号和您的角色' })
  }

  let family = db.prepare('SELECT * FROM family WHERE code = ?').get(code)

  if (family) {
    const access = familyAccessStatus(family)
    if (!access.ok) {
      return res.status(403).json({
        error: access.error,
        expired: !!access.expired,
        plan: access.plan,
        expiresAt: access.expiresAt,
      })
    }
  } else {
    // 新家庭：默认需要邀请码（现有家庭登录不受影响）
    if (inviteRequired()) {
      if (!inviteCode || !String(inviteCode).trim()) {
        return res.status(400).json({
          error: '开通新家庭需要邀请码，请向管理员索取',
          needInvite: true,
          needSetup: true,
        })
      }
    }
    if (!babyName || !birthDate || !gender) {
      return res.status(400).json({
        error: '首次使用请填写宝宝姓名、性别和出生日期',
        needSetup: true,
        needInvite: inviteRequired(),
      })
    }

    try {
      family = runInTransaction(() => {
        let inviteId = null
        let plan = 'legacy'
        let expiresAt = null
        if (inviteRequired()) {
          const redeemed = consumeInviteInTx(inviteCode)
          inviteId = redeemed.invite.id
          plan = 'trial'
          expiresAt = redeemed.expiresAt
        }
        const g = normalizeGender(gender)
        const result = db
          .prepare(
            `INSERT INTO family (code, baby_name, birth_date, gender, plan, expires_at, invite_id)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(code, babyName, birthDate, g, plan, expiresAt, inviteId)
        return db.prepare('SELECT * FROM family WHERE id = ?').get(result.lastInsertRowid)
      })
    } catch (err) {
      return res.status(err.status || 400).json({
        error: err.message || '开通失败',
        needInvite: /邀请/.test(err.message || ''),
        needSetup: true,
      })
    }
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
  const access = familyAccessStatus(family)
  console.log(
    `[LOGIN] ${code} / ${role} → 宝宝「${family.baby_name}」${familyGender === 'girl' ? '女孩' : '男孩'} 第 ${daysSinceBirth} 天 plan=${family.plan || 'legacy'}`
  )

  res.json({
    family: {
      id: family.id,
      code: family.code,
      babyName: family.baby_name,
      birthDate: family.birth_date,
      gender: familyGender,
      daysSinceBirth,
      plan: access.plan,
      expiresAt: access.expiresAt,
      unlimited: !!access.unlimited,
      allergyBaby: !!family.allergy_baby,
      vaultEnabled: !!family.vault_enabled,
      simpleModeDefault: !!family.night_auto,
    },
    member: { id: member.id, role: member.role },
  })
})

export default router
