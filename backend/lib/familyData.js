import crypto from 'crypto'
import db, { runInTransaction } from '../db/database.js'
import { normalizeGender } from './reference.js'
import { removeFamilyPhotoDir } from './photoStorage.js'

export const RECORD_TABLES = {
  feeding: 'feeding_records',
  diaper: 'diaper_records',
  sleep: 'sleep_records',
  temperature: 'temperature_records',
  pumping: 'pumping_records',
  medicine: 'medicine_records',
  growth: 'growth_records',
  awake: 'awake_records',
  spit: 'spit_records',
  solid: 'solid_records',
  diet: 'diet_records',
  vaccine: 'vaccine_records',
  vault: 'vault_records',
}

export function countByType(familyId) {
  const counts = {}
  for (const [key, table] of Object.entries(RECORD_TABLES)) {
    const row = db.prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE family_id = ?`).get(familyId)
    counts[key] = row?.c || 0
  }
  const notif = db
    .prepare('SELECT COUNT(*) AS c FROM notification_log WHERE family_id = ?')
    .get(familyId)
  counts.notification_log = notif?.c || 0
  return counts
}

export function listMembersWithStats(familyId) {
  const members = db
    .prepare('SELECT id, role, created_at FROM members WHERE family_id = ? ORDER BY id')
    .all(familyId)

  return members.map((m) => {
    let recordCount = 0
    for (const table of Object.values(RECORD_TABLES)) {
      const row = db
        .prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE family_id = ? AND member_id = ?`)
        .get(familyId, m.id)
      recordCount += row?.c || 0
    }
    return { ...m, recordCount }
  })
}

/** 成员操作占比：含 member_id 为空的「未归属」 */
export function memberShareStats(familyId) {
  const members = listMembersWithStats(familyId)
  let unassigned = 0
  for (const table of Object.values(RECORD_TABLES)) {
    const row = db
      .prepare(
        `SELECT COUNT(*) AS c FROM ${table} WHERE family_id = ? AND (member_id IS NULL OR member_id = 0)`
      )
      .get(familyId)
    unassigned += row?.c || 0
  }
  const total = members.reduce((s, m) => s + m.recordCount, 0) + unassigned
  const shares = members.map((m) => ({
    id: m.id,
    role: m.role,
    createdAt: m.created_at,
    recordCount: m.recordCount,
    share: total ? Math.round((m.recordCount / total) * 1000) / 10 : 0,
  }))
  if (unassigned > 0) {
    shares.push({
      id: null,
      role: '未归属',
      createdAt: null,
      recordCount: unassigned,
      share: total ? Math.round((unassigned / total) * 1000) / 10 : 0,
    })
  }
  return { total, members: shares }
}

export function exportFamilyBundle(familyId) {
  const family = db.prepare('SELECT * FROM family WHERE id = ?').get(familyId)
  if (!family) return null

  const members = db.prepare('SELECT * FROM members WHERE family_id = ?').all(familyId)
  const data = { exportedAt: new Date().toISOString(), family, members, records: {} }

  for (const [key, table] of Object.entries(RECORD_TABLES)) {
    data.records[key] = db.prepare(`SELECT * FROM ${table} WHERE family_id = ?`).all(familyId)
  }
  data.records.medicine_plans = db
    .prepare('SELECT * FROM medicine_plans WHERE family_id = ?')
    .all(familyId)
  data.records.notification_log = db
    .prepare('SELECT * FROM notification_log WHERE family_id = ?')
    .all(familyId)

  return data
}

export function purgeFamilyTypes(familyId, types) {
  const deleted = {}
  for (const type of types) {
    const table = RECORD_TABLES[type]
    if (!table) continue
    const result = db.prepare(`DELETE FROM ${table} WHERE family_id = ?`).run(familyId)
    deleted[type] = result.changes
  }
  return deleted
}

export function deleteFamilyCascade(familyId) {
  runInTransaction(() => {
    for (const table of Object.values(RECORD_TABLES)) {
      db.prepare(`DELETE FROM ${table} WHERE family_id = ?`).run(familyId)
    }
    db.prepare('DELETE FROM photo_day_comments WHERE family_id = ?').run(familyId)
    db.prepare('DELETE FROM photo_day_likes WHERE family_id = ?').run(familyId)
    db.prepare('DELETE FROM photos WHERE family_id = ?').run(familyId)
    db.prepare('DELETE FROM medicine_plans WHERE family_id = ?').run(familyId)
    db.prepare('DELETE FROM notification_log WHERE family_id = ?').run(familyId)
    db.prepare('DELETE FROM members WHERE family_id = ?').run(familyId)
    db.prepare('DELETE FROM family WHERE id = ?').run(familyId)
  })
  removeFamilyPhotoDir(familyId)
}

export function serializeFamilyPublic(family) {
  return {
    id: family.id,
    code: family.code,
    babyName: family.baby_name,
    birthDate: family.birth_date,
    gender: normalizeGender(family.gender),
    createdAt: family.created_at,
    notifyNewRecord: !!family.notify_new_record,
    simpleModeDefault: !!family.night_auto,
    allergyBaby: !!family.allergy_baby,
    vaultEnabled: !!family.vault_enabled,
    quickMemberRole: family.quick_member_role || '妈妈',
    plan: family.plan || 'legacy',
    expiresAt: family.expires_at || null,
  }
}

export function maskCode(code) {
  const s = String(code || '')
  if (s.length <= 2) return '**'
  if (s.length <= 4) return `${s[0]}**${s[s.length - 1]}`
  return `${s.slice(0, 2)}***${s.slice(-2)}`
}

export function generateFamilyCode(length = 6) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let out = ''
  const bytes = crypto.randomBytes(length)
  for (let i = 0; i < length; i++) out += alphabet[bytes[i] % alphabet.length]
  return out
}

export function ensureUniqueFamilyCode(preferred) {
  let code = String(preferred || '').trim()
  if (!code) code = generateFamilyCode()
  if (!db.prepare('SELECT id FROM family WHERE code = ?').get(code)) return code
  for (let i = 0; i < 20; i++) {
    const next = `${code.slice(0, 8)}-${generateFamilyCode(4)}`
    if (!db.prepare('SELECT id FROM family WHERE code = ?').get(next)) return next
  }
  return `${generateFamilyCode(4)}-${Date.now().toString(36).toUpperCase()}`
}

export function updateFamilyProfile(familyId, body) {
  const family = db.prepare('SELECT * FROM family WHERE id = ?').get(familyId)
  if (!family) return { error: '家庭不存在', status: 404 }

  const updates = []
  const params = []
  const changed = {}

  if (typeof body.babyName === 'string' && body.babyName.trim()) {
    updates.push('baby_name = ?')
    params.push(body.babyName.trim())
    changed.babyName = body.babyName.trim()
  }
  if (typeof body.birthDate === 'string' && body.birthDate.trim()) {
    updates.push('birth_date = ?')
    params.push(body.birthDate.trim())
    changed.birthDate = body.birthDate.trim()
  }
  if (body.gender === 'boy' || body.gender === 'girl') {
    const g = normalizeGender(body.gender)
    updates.push('gender = ?')
    params.push(g)
    changed.gender = g
  }
  if (typeof body.code === 'string' && body.code.trim()) {
    const nextCode = body.code.trim()
    if (nextCode !== family.code) {
      const clash = db.prepare('SELECT id FROM family WHERE code = ? AND id != ?').get(nextCode, familyId)
      if (clash) return { error: '该家庭暗号已被使用', status: 400 }
      updates.push('code = ?')
      params.push(nextCode)
      changed.code = nextCode
    }
  }

  if (typeof body.plan === 'string' && body.plan.trim()) {
    const plan = body.plan.trim()
    if (!['legacy', 'trial', 'paid', 'internal'].includes(plan)) {
      return { error: '无效的套餐类型', status: 400 }
    }
    updates.push('plan = ?')
    params.push(plan)
    changed.plan = plan
    if (plan === 'legacy' || plan === 'internal') {
      updates.push('expires_at = ?')
      params.push(null)
      changed.expiresAt = null
    }
  }

  if (body.expiresAt !== undefined) {
    const raw = body.expiresAt
    if (raw === null || raw === '') {
      updates.push('expires_at = ?')
      params.push(null)
      changed.expiresAt = null
    } else if (typeof raw === 'string' && raw.trim()) {
      updates.push('expires_at = ?')
      params.push(raw.trim().slice(0, 10))
      changed.expiresAt = raw.trim().slice(0, 10)
    }
  }

  if (!updates.length) return { error: '没有可更新的字段', status: 400 }

  params.push(familyId)
  db.prepare(`UPDATE family SET ${updates.join(', ')} WHERE id = ?`).run(...params)
  const updated = db.prepare('SELECT * FROM family WHERE id = ?').get(familyId)
  return { family: updated, changed }
}

export function getFamilyAdminDetail(familyId) {
  const family = db.prepare('SELECT * FROM family WHERE id = ?').get(familyId)
  if (!family) return null
  const counts = countByType(familyId)
  const totalRecords = Object.entries(counts)
    .filter(([k]) => k !== 'notification_log')
    .reduce((s, [, n]) => s + n, 0)
  const share = memberShareStats(familyId)
  return {
    ...serializeFamilyPublic(family),
    codeMasked: maskCode(family.code),
    memberCount: share.members.filter((m) => m.id != null).length,
    counts,
    totalRecords,
    memberShare: share,
  }
}

function tableColumns(table) {
  return db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name)
}

function insertMappedRow(table, row, overrides) {
  const cols = tableColumns(table).filter((c) => c !== 'id')
  const values = {}
  for (const col of cols) {
    if (Object.prototype.hasOwnProperty.call(overrides, col)) values[col] = overrides[col]
    else if (Object.prototype.hasOwnProperty.call(row, col)) values[col] = row[col]
  }
  const keys = Object.keys(values)
  if (!keys.length) return
  const placeholders = keys.map(() => '?').join(', ')
  db.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${placeholders})`).run(
    ...keys.map((k) => values[k])
  )
}

/**
 * 从 exportFamilyBundle 格式导入为新家庭（不含照片文件）。
 */
export function importFamilyBundle(bundle, { codeOverride } = {}) {
  if (!bundle || typeof bundle !== 'object' || !bundle.family) {
    const err = new Error('无效的备份文件')
    err.status = 400
    throw err
  }

  const src = bundle.family
  const babyName = String(src.baby_name || src.babyName || '宝宝').trim() || '宝宝'
  const birthDate = String(src.birth_date || src.birthDate || '').trim()
  if (!birthDate) {
    const err = new Error('备份缺少出生日期')
    err.status = 400
    throw err
  }
  const gender = normalizeGender(src.gender || 'boy')
  const preferredCode = codeOverride || src.code || generateFamilyCode()
  const code = ensureUniqueFamilyCode(preferredCode)

  let newFamilyId = null
  let importedRecords = 0
  const memberMap = new Map()

  runInTransaction(() => {
    const result = db
      .prepare(
        `INSERT INTO family (code, baby_name, birth_date, gender, notify_new_record, night_auto, allergy_baby, vault_enabled, quick_member_role, vaccine_je_path, vaccine_hepa_path)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        code,
        babyName,
        birthDate,
        gender,
        src.notify_new_record ? 1 : 0,
        src.night_auto ? 1 : 0,
        src.allergy_baby ? 1 : 0,
        src.vault_enabled || src.vaultEnabled ? 1 : 0,
        src.quick_member_role || '妈妈',
        src.vaccine_je_path || 'live',
        src.vaccine_hepa_path || 'live'
      )
    newFamilyId = Number(result.lastInsertRowid)

    const members = Array.isArray(bundle.members) ? bundle.members : []
    for (const m of members) {
      const role = String(m.role || '').trim()
      if (!role) continue
      const existing = db
        .prepare('SELECT id FROM members WHERE family_id = ? AND role = ?')
        .get(newFamilyId, role)
      if (existing) {
        if (m.id != null) memberMap.set(Number(m.id), existing.id)
        continue
      }
      const mr = db.prepare('INSERT INTO members (family_id, role) VALUES (?, ?)').run(newFamilyId, role)
      const newId = Number(mr.lastInsertRowid)
      if (m.id != null) memberMap.set(Number(m.id), newId)
    }

    const mapMember = (oldId) => {
      if (oldId == null) return null
      return memberMap.get(Number(oldId)) ?? null
    }

    const records = bundle.records || {}
    for (const [key, table] of Object.entries(RECORD_TABLES)) {
      const rows = Array.isArray(records[key]) ? records[key] : []
      for (const row of rows) {
        insertMappedRow(table, row, {
          family_id: newFamilyId,
          member_id: mapMember(row.member_id),
        })
        importedRecords += 1
      }
    }

    for (const row of Array.isArray(records.medicine_plans) ? records.medicine_plans : []) {
      insertMappedRow('medicine_plans', row, { family_id: newFamilyId })
      importedRecords += 1
    }
    for (const row of Array.isArray(records.notification_log) ? records.notification_log : []) {
      insertMappedRow('notification_log', row, { family_id: newFamilyId })
      importedRecords += 1
    }
  })

  const family = db.prepare('SELECT * FROM family WHERE id = ?').get(newFamilyId)
  return {
    family,
    memberCount:
      db.prepare('SELECT COUNT(*) AS c FROM members WHERE family_id = ?').get(newFamilyId)?.c || 0,
    importedRecords,
  }
}
