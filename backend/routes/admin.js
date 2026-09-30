import { Router } from 'express'
import crypto from 'crypto'
import db from '../db/database.js'
import {
  countByType,
  deleteFamilyCascade,
  exportFamilyBundle,
  generateFamilyCode,
  getFamilyAdminDetail,
  importFamilyBundle,
  maskCode,
  serializeFamilyPublic,
  updateFamilyProfile,
} from '../lib/familyData.js'
import { getSystemOverview, getAdminAnalytics } from '../lib/adminStats.js'
import { listAdminAudit, writeAdminAudit } from '../lib/adminAudit.js'
import { createInvite, listInvites, revokeInvite } from '../lib/invites.js'
import { getStatsAiAdminStatus, setStatsAiLimitTimed, setStatsAiLimitLegacy, setStatsAiLimitInternal, setStatsAiCooldownSec, STATS_AI_META_KEY } from '../lib/statsAi.js'
import { setAppMetaBool } from '../lib/appMeta.js'
import dayjs from 'dayjs'

const router = Router()

/** token -> expiresAt ms */
const adminTokens = new Map()
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000

function getAdminPassword() {
  return (process.env.ADMIN_PASSWORD || '').trim()
}

function adminEnabled() {
  return !!getAdminPassword()
}

function cleanExpiredTokens() {
  const now = Date.now()
  for (const [token, exp] of adminTokens) {
    if (exp <= now) adminTokens.delete(token)
  }
}

function clientIp(req) {
  const xf = req.headers['x-forwarded-for']
  if (typeof xf === 'string' && xf.trim()) return xf.split(',')[0].trim()
  return req.ip || req.socket?.remoteAddress || null
}

export function adminAuthMiddleware(req, res, next) {
  if (!adminEnabled()) {
    return res.status(503).json({ error: '未配置 ADMIN_PASSWORD，总控未开启' })
  }
  cleanExpiredTokens()
  const token = req.headers['x-admin-token']
  if (!token || !adminTokens.has(String(token))) {
    return res.status(401).json({ error: '请先登录管理员' })
  }
  const exp = adminTokens.get(String(token))
  if (exp <= Date.now()) {
    adminTokens.delete(String(token))
    return res.status(401).json({ error: '管理员登录已过期' })
  }
  next()
}

router.get('/status', (_req, res) => {
  res.json({ enabled: adminEnabled() })
})

router.post('/login', (req, res) => {
  if (!adminEnabled()) {
    return res.status(503).json({ error: '未配置 ADMIN_PASSWORD，总控未开启' })
  }
  const password = String(req.body.password || '')
  if (password !== getAdminPassword()) {
    return res.status(401).json({ error: '密码错误' })
  }
  cleanExpiredTokens()
  const token = crypto.randomBytes(32).toString('hex')
  adminTokens.set(token, Date.now() + TOKEN_TTL_MS)
  res.json({ token, expiresInHours: 24 })
})

router.post('/logout', (req, res) => {
  const token = req.headers['x-admin-token']
  if (token) adminTokens.delete(String(token))
  res.json({ ok: true })
})

router.get('/overview', adminAuthMiddleware, (_req, res) => {
  res.json(getSystemOverview())
})

router.get('/analytics', adminAuthMiddleware, (_req, res) => {
  res.json(getAdminAnalytics())
})

router.get('/ai-settings', adminAuthMiddleware, (_req, res) => {
  res.json(getStatsAiAdminStatus())
})

router.patch('/ai-settings', adminAuthMiddleware, (req, res) => {
  const detail = {}
  if (typeof req.body?.statsAiEnabled === 'boolean') {
    setAppMetaBool(STATS_AI_META_KEY, req.body.statsAiEnabled)
    detail.enabled = req.body.statsAiEnabled
  }
  if (req.body?.limitTimed !== undefined || req.body?.dailyLimit !== undefined) {
    detail.limitTimed = setStatsAiLimitTimed(req.body.limitTimed ?? req.body.dailyLimit)
  }
  if (req.body?.limitLegacy !== undefined) {
    detail.limitLegacy = setStatsAiLimitLegacy(req.body.limitLegacy)
  }
  if (req.body?.limitInternal !== undefined) {
    detail.limitInternal = setStatsAiLimitInternal(req.body.limitInternal)
  }
  if (req.body?.cooldownSec !== undefined) {
    detail.cooldownSec = setStatsAiCooldownSec(req.body.cooldownSec)
  }
  if (Object.keys(detail).length) {
    writeAdminAudit({
      action: 'update_stats_ai',
      familyId: null,
      familyCode: null,
      babyName: null,
      ip: clientIp(req),
      detail,
    })
  }
  res.json(getStatsAiAdminStatus())
})

router.get('/audit', adminAuthMiddleware, (req, res) => {
  const limit = Number(req.query.limit) || 50
  res.json({ logs: listAdminAudit(limit) })
})

router.get('/families', adminAuthMiddleware, (_req, res) => {
  const families = db.prepare('SELECT * FROM family ORDER BY id DESC').all()
  const list = families.map((f) => {
    const memberCount =
      db.prepare('SELECT COUNT(*) AS c FROM members WHERE family_id = ?').get(f.id)?.c || 0
    const counts = countByType(f.id)
    const totalRecords = Object.entries(counts)
      .filter(([k]) => k !== 'notification_log')
      .reduce((s, [, n]) => s + n, 0)
    return {
      ...serializeFamilyPublic(f),
      codeMasked: maskCode(f.code),
      code: f.code,
      memberCount,
      counts,
      totalRecords,
    }
  })
  res.json({ families: list })
})

router.post('/families/import', adminAuthMiddleware, (req, res) => {
  try {
    const bundle = req.body?.bundle || req.body
    const codeOverride = req.body?.code
    const result = importFamilyBundle(bundle, { codeOverride })
    writeAdminAudit({
      action: 'import_family',
      familyId: result.family.id,
      familyCode: result.family.code,
      babyName: result.family.baby_name,
      detail: {
        memberCount: result.memberCount,
        importedRecords: result.importedRecords,
      },
      ip: clientIp(req),
    })
    res.json({
      family: getFamilyAdminDetail(result.family.id),
      importedRecords: result.importedRecords,
      memberCount: result.memberCount,
    })
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || '导入失败' })
  }
})

router.get('/families/:id', adminAuthMiddleware, (req, res) => {
  const id = Number(req.params.id)
  const detail = getFamilyAdminDetail(id)
  if (!detail) return res.status(404).json({ error: '家庭不存在' })
  res.json({ family: detail })
})

router.patch('/families/:id', adminAuthMiddleware, (req, res) => {
  const id = Number(req.params.id)
  const result = updateFamilyProfile(id, req.body || {})
  if (result.error) return res.status(result.status || 400).json({ error: result.error })

  writeAdminAudit({
    action: 'update_family',
    familyId: id,
    familyCode: result.family.code,
    babyName: result.family.baby_name,
    detail: result.changed,
    ip: clientIp(req),
  })

  res.json({ family: getFamilyAdminDetail(id) })
})

/** 快捷续期：在现有到期日（或今天）基础上加 N 天，并可选切到 trial/paid */
router.post('/families/:id/extend', adminAuthMiddleware, (req, res) => {
  const id = Number(req.params.id)
  const family = db.prepare('SELECT * FROM family WHERE id = ?').get(id)
  if (!family) return res.status(404).json({ error: '家庭不存在' })

  const days = Math.max(1, Math.min(3650, Number(req.body?.days) || 30))
  const base =
    family.expires_at && dayjs(family.expires_at).isValid() && !dayjs(family.expires_at).isBefore(dayjs(), 'day')
      ? dayjs(family.expires_at)
      : dayjs()
  const next = base.add(days, 'day').format('YYYY-MM-DD')
  let plan = family.plan || 'trial'
  if (plan === 'legacy' || plan === 'internal') plan = 'trial'
  if (req.body?.plan === 'paid' || req.body?.plan === 'trial') plan = req.body.plan

  db.prepare('UPDATE family SET expires_at = ?, plan = ? WHERE id = ?').run(next, plan, id)
  const updated = db.prepare('SELECT * FROM family WHERE id = ?').get(id)

  writeAdminAudit({
    action: 'extend_family',
    familyId: id,
    familyCode: updated.code,
    babyName: updated.baby_name,
    detail: { days, expiresAt: next, plan },
    ip: clientIp(req),
  })

  res.json({ family: getFamilyAdminDetail(id) })
})

router.post('/families/:id/regenerate-code', adminAuthMiddleware, (req, res) => {
  const id = Number(req.params.id)
  const family = db.prepare('SELECT * FROM family WHERE id = ?').get(id)
  if (!family) return res.status(404).json({ error: '家庭不存在' })

  let next = String(req.body?.code || '').trim()
  if (!next) next = generateFamilyCode()
  const clash = db.prepare('SELECT id FROM family WHERE code = ? AND id != ?').get(next, id)
  if (clash) return res.status(400).json({ error: '该家庭暗号已被使用' })

  const oldCode = family.code
  db.prepare('UPDATE family SET code = ? WHERE id = ?').run(next, id)
  const updated = db.prepare('SELECT * FROM family WHERE id = ?').get(id)

  writeAdminAudit({
    action: 'regenerate_code',
    familyId: id,
    familyCode: next,
    babyName: updated.baby_name,
    detail: { from: oldCode, to: next },
    ip: clientIp(req),
  })

  res.json({ family: getFamilyAdminDetail(id) })
})

router.get('/families/:id/export', adminAuthMiddleware, (req, res) => {
  const id = Number(req.params.id)
  const bundle = exportFamilyBundle(id)
  if (!bundle) return res.status(404).json({ error: '家庭不存在' })

  writeAdminAudit({
    action: 'export_family',
    familyId: id,
    familyCode: bundle.family.code,
    babyName: bundle.family.baby_name,
    detail: { records: Object.keys(bundle.records || {}) },
    ip: clientIp(req),
  })

  const name = (bundle.family.baby_name || 'family').replace(/[^\w\u4e00-\u9fff-]+/g, '_')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${name}-export.json"`)
  res.send(JSON.stringify(bundle, null, 2))
})

router.delete('/families/:id', adminAuthMiddleware, (req, res) => {
  const id = Number(req.params.id)
  const family = db.prepare('SELECT * FROM family WHERE id = ?').get(id)
  if (!family) return res.status(404).json({ error: '家庭不存在' })

  const confirm = String(req.body?.confirm || req.query.confirm || '').trim()
  if (confirm !== family.code && confirm !== family.baby_name) {
    return res.status(400).json({
      error: '请输入家庭暗号或宝宝昵称以确认删除',
    })
  }

  writeAdminAudit({
    action: 'delete_family',
    familyId: id,
    familyCode: family.code,
    babyName: family.baby_name,
    detail: { confirm },
    ip: clientIp(req),
  })

  deleteFamilyCascade(id)
  res.json({ success: true, deletedId: id })
})

router.get('/invites', adminAuthMiddleware, (_req, res) => {
  res.json({ invites: listInvites() })
})

router.post('/invites', adminAuthMiddleware, (req, res) => {
  try {
    const row = createInvite({
      maxUses: req.body?.maxUses,
      grantDays: req.body?.grantDays,
      note: req.body?.note,
      expiresAt: req.body?.expiresAt,
      code: req.body?.code,
    })
    writeAdminAudit({
      action: 'create_invite',
      familyId: null,
      familyCode: row.code,
      babyName: null,
      detail: {
        maxUses: row.max_uses,
        grantDays: row.grant_days,
        expiresAt: row.expires_at,
        note: row.note,
      },
      ip: clientIp(req),
    })
    res.json({
      invite: {
        id: row.id,
        code: row.code,
        maxUses: row.max_uses,
        usedCount: row.used_count,
        grantDays: row.grant_days,
        note: row.note || '',
        expiresAt: row.expires_at,
        revoked: !!row.revoked,
        createdAt: row.created_at,
      },
    })
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message || '创建失败' })
  }
})

router.post('/invites/:id/revoke', adminAuthMiddleware, (req, res) => {
  const id = Number(req.params.id)
  const row = revokeInvite(id)
  if (!row) return res.status(404).json({ error: '邀请码不存在' })
  writeAdminAudit({
    action: 'revoke_invite',
    familyId: null,
    familyCode: row.code,
    babyName: null,
    detail: { id },
    ip: clientIp(req),
  })
  res.json({ ok: true, invite: { id: row.id, code: row.code, revoked: true } })
})

export default router
