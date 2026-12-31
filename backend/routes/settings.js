import { Router } from 'express'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import { normalizeGender } from '../lib/reference.js'
import { generateQuickToken } from '../lib/quickToken.js'
import {
  sendNotification,
  familyBarkConfigured,
  serverBarkConfigured,
} from '../services/notification.js'
import { FEEDING_THRESHOLDS } from '../lib/feedingTypes.js'

const router = Router()
router.use(authMiddleware)

function milkPlanNotify(familyId) {
  const row = db.prepare('SELECT notify_enabled, active FROM allergy_plans WHERE family_id = ?').get(familyId)
  if (!row) return { available: false, enabled: true }
  return { available: true, enabled: row.notify_enabled !== 0 }
}

function maskBarkKeys(raw) {
  if (!raw || !String(raw).trim()) return ''
  return String(raw)
    .split(/[,，\s]+/)
    .map((k) => k.trim())
    .filter(Boolean)
    .map((k) => (k.length <= 6 ? '***' : `${k.slice(0, 4)}…${k.slice(-2)}`))
    .join(', ')
}

function familySettings(family) {
  const milk = milkPlanNotify(family.id)
  const hasOwnKeys = !!(family.bark_device_keys && String(family.bark_device_keys).trim())
  return {
    notifyNewRecord: !!family.notify_new_record,
    notifyFeedingOverdue: !!family.notify_feeding_overdue,
    notifyMedicinePlan: true,
    notifyMilkPlan: milk.enabled,
    milkPlanNotifyAvailable: milk.available,
    feedingThresholds: {
      breast_milk: FEEDING_THRESHOLDS.breast_milk,
      formula: FEEDING_THRESHOLDS.formula,
      pumped_milk: FEEDING_THRESHOLDS.pumped_milk,
      hydrolyzed_formula: FEEDING_THRESHOLDS.hydrolyzed_formula,
    },
    allergyBaby: !!family.allergy_baby,
    vaultEnabled: !!family.vault_enabled,
    simpleModeDefault: !!family.night_auto,
    gender: normalizeGender(family.gender),
    babyName: family.baby_name,
    birthDate: family.birth_date,
    barkConfigured: familyBarkConfigured(family),
    serverBarkAvailable: serverBarkConfigured(),
    useServerBark: !!family.use_server_bark,
    barkKeysMasked: maskBarkKeys(family.bark_device_keys),
    hasOwnBarkKeys: hasOwnKeys,
    quickToken: family.quick_token || null,
    quickMemberRole: family.quick_member_role || '妈妈',
  }
}

function ensureToken(family) {
  if (family.quick_token) return family
  const token = generateQuickToken()
  db.prepare('UPDATE family SET quick_token = ? WHERE id = ?').run(token, family.id)
  return db.prepare('SELECT * FROM family WHERE id = ?').get(family.id)
}

router.get('/', (req, res) => {
  const family = ensureToken(req.family)
  res.json(familySettings(family))
})

router.patch('/', (req, res) => {
  if (typeof req.body.notifyNewRecord === 'boolean') {
    db.prepare('UPDATE family SET notify_new_record = ? WHERE id = ?').run(
      req.body.notifyNewRecord ? 1 : 0,
      req.family.id
    )
  }

  if (typeof req.body.notifyFeedingOverdue === 'boolean') {
    db.prepare('UPDATE family SET notify_feeding_overdue = ? WHERE id = ?').run(
      req.body.notifyFeedingOverdue ? 1 : 0,
      req.family.id
    )
  }

  if (typeof req.body.useServerBark === 'boolean') {
    db.prepare('UPDATE family SET use_server_bark = ? WHERE id = ?').run(
      req.body.useServerBark ? 1 : 0,
      req.family.id
    )
  }

  if (typeof req.body.barkDeviceKeys === 'string') {
    const cleaned = req.body.barkDeviceKeys
      .split(/[,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .join(',')
    db.prepare('UPDATE family SET bark_device_keys = ? WHERE id = ?').run(
      cleaned || null,
      req.family.id
    )
  }

  if (req.body.clearBarkKeys === true) {
    db.prepare('UPDATE family SET bark_device_keys = NULL WHERE id = ?').run(req.family.id)
  }

  if (typeof req.body.notifyMilkPlan === 'boolean') {
    const plan = db.prepare('SELECT id FROM allergy_plans WHERE family_id = ?').get(req.family.id)
    if (plan) {
      db.prepare(
        `UPDATE allergy_plans SET notify_enabled = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`
      ).run(req.body.notifyMilkPlan ? 1 : 0, plan.id)
    }
  }

  if (typeof req.body.simpleModeDefault === 'boolean') {
    db.prepare('UPDATE family SET night_auto = ? WHERE id = ?').run(
      req.body.simpleModeDefault ? 1 : 0,
      req.family.id
    )
  }

  if (typeof req.body.allergyBaby === 'boolean') {
    db.prepare('UPDATE family SET allergy_baby = ? WHERE id = ?').run(
      req.body.allergyBaby ? 1 : 0,
      req.family.id
    )
  }

  if (typeof req.body.vaultEnabled === 'boolean') {
    db.prepare('UPDATE family SET vault_enabled = ? WHERE id = ?').run(
      req.body.vaultEnabled ? 1 : 0,
      req.family.id
    )
  }

  if (req.body.gender === 'boy' || req.body.gender === 'girl') {
    db.prepare('UPDATE family SET gender = ? WHERE id = ?').run(
      normalizeGender(req.body.gender),
      req.family.id
    )
  }

  if (typeof req.body.quickMemberRole === 'string' && req.body.quickMemberRole.trim()) {
    db.prepare('UPDATE family SET quick_member_role = ? WHERE id = ?').run(
      req.body.quickMemberRole.trim(),
      req.family.id
    )
  }

  if (req.body.resetQuickToken === true) {
    db.prepare('UPDATE family SET quick_token = ? WHERE id = ?').run(
      generateQuickToken(),
      req.family.id
    )
  }

  let family = db.prepare('SELECT * FROM family WHERE id = ?').get(req.family.id)
  family = ensureToken(family)
  res.json(familySettings(family))
})

router.post('/test-notify', async (req, res) => {
  const family = db.prepare('SELECT * FROM family WHERE id = ?').get(req.family.id)
  if (!familyBarkConfigured(family)) {
    return res.status(400).json({
      error: '请先填写本家庭的 Bark 设备 Key，或开启「使用服务器 Bark」',
    })
  }
  try {
    const result = await sendNotification(`${family.baby_name} — 测试`, 'Baby Tracker 推送正常', family)
    if (!result.sent) {
      return res.status(500).json({ error: '推送未成功，请检查 Key 是否有效' })
    }
    res.json({ ok: true })
  } catch (err) {
    res.status(500).json({ error: err.message || '推送失败' })
  }
})

export default router
