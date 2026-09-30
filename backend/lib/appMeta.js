import db from '../db/database.js'

function ensureMetaTable() {
  db.exec(`CREATE TABLE IF NOT EXISTS app_meta (k TEXT PRIMARY KEY, v TEXT)`)
}

export function getAppMeta(key, fallback = null) {
  ensureMetaTable()
  const row = db.prepare('SELECT v FROM app_meta WHERE k = ?').get(key)
  return row ? row.v : fallback
}

export function setAppMeta(key, value) {
  ensureMetaTable()
  db.prepare(
    `INSERT INTO app_meta (k, v) VALUES (?, ?)
     ON CONFLICT(k) DO UPDATE SET v = excluded.v`
  ).run(key, value == null ? null : String(value))
}

export function getAppMetaBool(key, defaultValue = false) {
  const v = getAppMeta(key)
  if (v == null) return defaultValue
  return v === '1' || v === 'true' || v === 'yes'
}

export function setAppMetaBool(key, on) {
  setAppMeta(key, on ? '1' : '0')
}
