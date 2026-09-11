import db from '../db/database.js'

export function writeAdminAudit({ action, familyId = null, familyCode = null, babyName = null, detail = null, ip = null }) {
  db.prepare(
    `INSERT INTO admin_audit_log (action, family_id, family_code, baby_name, detail, ip)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    action,
    familyId,
    familyCode || null,
    babyName || null,
    detail ? (typeof detail === 'string' ? detail : JSON.stringify(detail)) : null,
    ip || null
  )
}

export function listAdminAudit(limit = 50) {
  const n = Math.min(Math.max(Number(limit) || 50, 1), 200)
  return db
    .prepare(
      `SELECT id, action, family_id AS familyId, family_code AS familyCode,
              baby_name AS babyName, detail, ip, created_at AS createdAt
       FROM admin_audit_log
       ORDER BY id DESC
       LIMIT ?`
    )
    .all(n)
}
