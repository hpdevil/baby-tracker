import db from '../db/database.js'

function metaKey(familyId) {
  return `family_data_rev:${familyId}`
}

/** 任意写操作后递增；首页 ETag 依赖此值，否则「只改字段不改 created_at」会 304 旧数据 */
export function bumpFamilyDataRevision(familyId) {
  if (!familyId) return
  const k = metaKey(familyId)
  db.exec(`CREATE TABLE IF NOT EXISTS app_meta (k TEXT PRIMARY KEY, v TEXT)`)
  const row = db.prepare('SELECT v FROM app_meta WHERE k = ?').get(k)
  const next = String((parseInt(row?.v, 10) || 0) + 1)
  db.prepare(
    `INSERT INTO app_meta (k, v) VALUES (?, ?)
     ON CONFLICT(k) DO UPDATE SET v = excluded.v`
  ).run(k, next)
  return next
}

export function getFamilyDataRevision(familyId) {
  if (!familyId) return '0'
  try {
    const row = db.prepare('SELECT v FROM app_meta WHERE k = ?').get(metaKey(familyId))
    return row?.v || '0'
  } catch {
    return '0'
  }
}
