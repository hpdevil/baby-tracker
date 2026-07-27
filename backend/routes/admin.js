import { Router } from 'express'
import crypto from 'crypto'
import db from '../db/database.js'
import {
  countByType,
  deleteFamilyCascade,
  exportFamilyBundle,
  maskCode,
  serializeFamilyPublic,
} from '../lib/familyData.js'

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

router.get('/families', adminAuthMiddleware, (_req, res) => {
  const families = db.prepare('SELECT * FROM family ORDER BY id DESC').all()
  const list = families.map((f) => {
    const memberCount = db
      .prepare('SELECT COUNT(*) AS c FROM members WHERE family_id = ?')
      .get(f.id)?.c || 0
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

router.get('/families/:id/export', adminAuthMiddleware, (req, res) => {
  const id = Number(req.params.id)
  const bundle = exportFamilyBundle(id)
  if (!bundle) return res.status(404).json({ error: '家庭不存在' })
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

  deleteFamilyCascade(id)
  res.json({ success: true, deletedId: id })
})

export default router
