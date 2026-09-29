import crypto from 'crypto'
import dayjs from 'dayjs'
import db, { runInTransaction } from '../db/database.js'

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** 是否强制新家庭必须邀请码。设 REQUIRE_INVITE=0 可关闭（仅开发用）。 */
export function inviteRequired() {
  return String(process.env.REQUIRE_INVITE ?? '1').trim() !== '0'
}

export function generateInviteCode(length = 8) {
  const bytes = crypto.randomBytes(length)
  let out = ''
  for (let i = 0; i < length; i++) out += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length]
  return `INV-${out}`
}

export function ensureUniqueInviteCode() {
  for (let i = 0; i < 30; i++) {
    const code = generateInviteCode()
    if (!db.prepare('SELECT id FROM invites WHERE code = ?').get(code)) return code
  }
  throw new Error('无法生成邀请码')
}

/**
 * 家庭是否可登录使用。
 * legacy / internal：不受到期限制（保护现有家用数据）。
 */
export function familyAccessStatus(family) {
  if (!family) return { ok: false, error: '家庭不存在' }
  const plan = String(family.plan || 'legacy')
  if (plan === 'legacy' || plan === 'internal') {
    return { ok: true, plan, expiresAt: null, unlimited: true }
  }
  if (!family.expires_at) {
    return { ok: true, plan, expiresAt: null, unlimited: true }
  }
  const end = dayjs(family.expires_at)
  if (!end.isValid()) {
    return { ok: true, plan, expiresAt: family.expires_at, unlimited: false }
  }
  if (end.endOf('day').isBefore(dayjs())) {
    return {
      ok: false,
      error: '本家庭试用/订阅已到期，请联系管理员续期或兑换新邀请码',
      plan,
      expiresAt: family.expires_at,
      expired: true,
    }
  }
  return { ok: true, plan, expiresAt: family.expires_at, unlimited: false }
}

function inviteRowUsable(row) {
  if (!row) return { ok: false, error: '邀请码无效' }
  if (row.revoked) return { ok: false, error: '邀请码已作废' }
  if (row.expires_at) {
    const end = dayjs(row.expires_at)
    if (end.isValid() && end.endOf('day').isBefore(dayjs())) {
      return { ok: false, error: '邀请码已过期' }
    }
  }
  if (row.used_count >= row.max_uses) {
    return { ok: false, error: '邀请码已用完' }
  }
  return { ok: true }
}

export function getInviteByCode(raw) {
  const code = String(raw || '')
    .trim()
    .toUpperCase()
  if (!code) return null
  return db.prepare('SELECT * FROM invites WHERE code = ?').get(code) || null
}

/** 预检邀请码（不消耗次数） */
export function previewInvite(raw) {
  const row = getInviteByCode(raw)
  const usable = inviteRowUsable(row)
  if (!usable.ok) return usable
  return {
    ok: true,
    grantDays: row.grant_days,
    remaining: Math.max(0, row.max_uses - row.used_count),
  }
}

/**
 * 在事务内消耗一次邀请码，返回 { invite, expiresAt }。
 * expiresAt: YYYY-MM-DD（本地日）
 */
export function consumeInviteInTx(raw) {
  const code = String(raw || '')
    .trim()
    .toUpperCase()
  if (!code) {
    const err = new Error('请填写邀请码')
    err.status = 400
    throw err
  }
  const row = db.prepare('SELECT * FROM invites WHERE code = ?').get(code)
  const usable = inviteRowUsable(row)
  if (!usable.ok) {
    const err = new Error(usable.error)
    err.status = 400
    throw err
  }
  db.prepare(
    `UPDATE invites SET used_count = used_count + 1, last_used_at = datetime('now', 'localtime') WHERE id = ?`
  ).run(row.id)
  const updated = db.prepare('SELECT * FROM invites WHERE id = ?').get(row.id)
  const grantDays = Math.max(1, Number(updated.grant_days) || 30)
  const expiresAt = dayjs().add(grantDays, 'day').format('YYYY-MM-DD')
  return { invite: updated, expiresAt, grantDays }
}

export function listInvites() {
  return db
    .prepare(
      `SELECT id, code, max_uses, used_count, grant_days, note, expires_at, revoked, created_at, last_used_at
       FROM invites ORDER BY id DESC`
    )
    .all()
    .map((r) => ({
      id: r.id,
      code: r.code,
      maxUses: r.max_uses,
      usedCount: r.used_count,
      grantDays: r.grant_days,
      note: r.note || '',
      expiresAt: r.expires_at,
      revoked: !!r.revoked,
      createdAt: r.created_at,
      lastUsedAt: r.last_used_at,
      remaining: Math.max(0, r.max_uses - r.used_count),
      status: r.revoked
        ? 'revoked'
        : r.used_count >= r.max_uses
          ? 'exhausted'
          : r.expires_at && dayjs(r.expires_at).endOf('day').isBefore(dayjs())
            ? 'expired'
            : 'active',
    }))
}

export function createInvite({ maxUses = 1, grantDays = 30, note = '', expiresAt = null, code } = {}) {
  const inviteCode = code
    ? String(code).trim().toUpperCase()
    : ensureUniqueInviteCode()
  if (code) {
    const clash = db.prepare('SELECT id FROM invites WHERE code = ?').get(inviteCode)
    if (clash) {
      const err = new Error('邀请码已存在')
      err.status = 400
      throw err
    }
  }
  const max = Math.max(1, Math.min(1000, Number(maxUses) || 1))
  const days = Math.max(1, Math.min(3650, Number(grantDays) || 30))
  const exp =
    expiresAt && String(expiresAt).trim()
      ? dayjs(String(expiresAt).trim()).format('YYYY-MM-DD')
      : null
  const result = db
    .prepare(
      `INSERT INTO invites (code, max_uses, grant_days, note, expires_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(inviteCode, max, days, note ? String(note).trim() : null, exp)
  return db.prepare('SELECT * FROM invites WHERE id = ?').get(result.lastInsertRowid)
}

export function revokeInvite(id) {
  const row = db.prepare('SELECT * FROM invites WHERE id = ?').get(id)
  if (!row) return null
  db.prepare('UPDATE invites SET revoked = 1 WHERE id = ?').run(id)
  return db.prepare('SELECT * FROM invites WHERE id = ?').get(id)
}

export { runInTransaction }
