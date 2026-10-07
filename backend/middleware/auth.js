import db from '../db/database.js'
import { familyAccessStatus } from '../lib/invites.js'
import { bumpFamilyDataRevision } from '../lib/familyRevision.js'

/** 前端用 encodeURIComponent 发送中文暗号；兼容未编码的 ASCII 暗号 */
function decodeFamilyCode(raw) {
  if (!raw) return ''
  try {
    return decodeURIComponent(String(raw))
  } catch {
    return String(raw)
  }
}

export function authMiddleware(req, res, next) {
  const familyCode = decodeFamilyCode(req.headers['x-family-code'])
  const memberId = req.headers['x-member-id']
  const memberRole = req.headers['x-member-role']

  if (!familyCode) {
    console.warn(`[AUTH] 缺少 x-family-code → ${req.method} ${req.originalUrl}`)
    return res.status(401).json({ error: '请先登录（需要家庭暗号和角色）' })
  }

  const family = db.prepare('SELECT * FROM family WHERE code = ?').get(familyCode)
  if (!family) {
    console.warn(`[AUTH] 无效家庭暗号 "${familyCode}" → ${req.method} ${req.originalUrl}`)
    return res.status(401).json({ error: '家庭暗号无效' })
  }

  const access = familyAccessStatus(family)
  if (!access.ok) {
    return res.status(403).json({
      error: access.error,
      expired: !!access.expired,
      plan: access.plan,
      expiresAt: access.expiresAt,
    })
  }

  let member = null

  if (memberId) {
    member = db
      .prepare('SELECT * FROM members WHERE id = ? AND family_id = ?')
      .get(Number(memberId), family.id)
    if (!member) {
      console.warn(`[AUTH] 无效 memberId ${memberId} → ${req.method} ${req.originalUrl}`)
      return res.status(401).json({ error: '登录已失效，请重新登录' })
    }
  } else if (memberRole) {
    member = db
      .prepare('SELECT * FROM members WHERE family_id = ? AND role = ?')
      .get(family.id, memberRole)
    if (!member) {
      const result = db
        .prepare('INSERT INTO members (family_id, role) VALUES (?, ?)')
        .run(family.id, memberRole)
      member = { id: result.lastInsertRowid, family_id: family.id, role: memberRole }
    }
  } else {
    console.warn(`[AUTH] 缺少 x-member-id / x-member-role → ${req.method} ${req.originalUrl}`)
    return res.status(401).json({ error: '请先登录（需要家庭暗号和角色）' })
  }

  req.family = family
  req.member = member

  // 写成功后抬升家庭修订戳，避免首页 ETag 因 created_at 不变而一直 304
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    res.on('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 400) {
        try {
          bumpFamilyDataRevision(family.id)
        } catch (err) {
          console.warn('[REV] bump failed:', err.message)
        }
      }
    })
  }

  next()
}
