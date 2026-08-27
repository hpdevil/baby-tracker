import db from '../db/database.js'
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
  diet: 'diet_records',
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
  const run = db.transaction(() => {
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
  run()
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
    weeklySummaryPush: !!family.weekly_summary_push,
    quickMemberRole: family.quick_member_role || '妈妈',
  }
}

export function maskCode(code) {
  const s = String(code || '')
  if (s.length <= 2) return '**'
  if (s.length <= 4) return `${s[0]}**${s[s.length - 1]}`
  return `${s.slice(0, 2)}***${s.slice(-2)}`
}
