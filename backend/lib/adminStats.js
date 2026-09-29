import fs from 'fs'
import path from 'path'
import dayjs from 'dayjs'
import db, { dbPath, dataDir } from '../db/database.js'
import { PHOTOS_ROOT } from './photoStorage.js'
import { RECORD_TABLES, countByType } from './familyData.js'

function safeStatSize(filePath) {
  try {
    return fs.statSync(filePath).size
  } catch {
    return 0
  }
}

export function dirSizeBytes(dirPath) {
  let total = 0
  if (!fs.existsSync(dirPath)) return 0
  const stack = [dirPath]
  while (stack.length) {
    const current = stack.pop()
    let entries
    try {
      entries = fs.readdirSync(current, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) stack.push(full)
      else if (entry.isFile()) total += safeStatSize(full)
    }
  }
  return total
}

export function formatBytes(n) {
  const v = Number(n) || 0
  if (v < 1024) return `${v} B`
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`
  if (v < 1024 * 1024 * 1024) return `${(v / (1024 * 1024)).toFixed(1)} MB`
  return `${(v / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

function diskFreeBytes(targetPath) {
  try {
    if (typeof fs.statfsSync === 'function') {
      const s = fs.statfsSync(targetPath)
      return Number(s.bavail) * Number(s.bsize)
    }
  } catch {
    /* ignore */
  }
  return null
}

function recordTimeColumn(key) {
  if (key === 'vaccine') return 'updated_at'
  return 'created_at'
}

function countWritesOnDate(ymd) {
  let total = 0
  for (const [key, table] of Object.entries(RECORD_TABLES)) {
    const col = recordTimeColumn(key)
    try {
      const row = db.prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE ${col} LIKE ?`).get(`${ymd}%`)
      total += row?.c || 0
    } catch {
      /* ignore */
    }
  }
  return total
}

export function getSystemOverview() {
  const familyCount = db.prepare('SELECT COUNT(*) AS c FROM family').get()?.c || 0
  const memberCount = db.prepare('SELECT COUNT(*) AS c FROM members').get()?.c || 0

  const today = dayjs().format('YYYY-MM-DD')
  const todayWrites = countWritesOnDate(today)

  const dbBytes =
    safeStatSize(dbPath) +
    safeStatSize(`${dbPath}-wal`) +
    safeStatSize(`${dbPath}-shm`) +
    safeStatSize(`${dbPath}-journal`)
  const photosBytes = dirSizeBytes(PHOTOS_ROOT)
  const dataBytes = dirSizeBytes(dataDir)
  const freeBytes = diskFreeBytes(dataDir)

  return {
    familyCount,
    memberCount,
    todayWrites,
    today,
    db: { bytes: dbBytes, label: formatBytes(dbBytes), path: dbPath },
    photos: { bytes: photosBytes, label: formatBytes(photosBytes), path: PHOTOS_ROOT },
    dataDir: { bytes: dataBytes, label: formatBytes(dataBytes), path: dataDir },
    diskFree: freeBytes == null ? null : { bytes: freeBytes, label: formatBytes(freeBytes) },
  }
}

/** 总控数据分析：趋势、类型分布、套餐、即将到期、活跃家庭 */
export function getAdminAnalytics() {
  const overview = getSystemOverview()

  const writesByDay = []
  for (let i = 13; i >= 0; i--) {
    const d = dayjs().subtract(i, 'day')
    const ymd = d.format('YYYY-MM-DD')
    writesByDay.push({
      date: ymd,
      label: d.format('M/D'),
      count: countWritesOnDate(ymd),
    })
  }

  const recordsByType = {}
  let recordsTotal = 0
  for (const [key, table] of Object.entries(RECORD_TABLES)) {
    try {
      const row = db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get()
      const n = row?.c || 0
      recordsByType[key] = n
      recordsTotal += n
    } catch {
      recordsByType[key] = 0
    }
  }

  const planRows = db
    .prepare(
      `SELECT COALESCE(plan, 'legacy') AS plan, COUNT(*) AS c FROM family GROUP BY COALESCE(plan, 'legacy')`
    )
    .all()
  const familiesByPlan = { legacy: 0, trial: 0, paid: 0, internal: 0 }
  for (const r of planRows) {
    familiesByPlan[r.plan] = r.c
  }

  const today = dayjs().format('YYYY-MM-DD')
  const in7 = dayjs().add(7, 'day').format('YYYY-MM-DD')
  const expiringSoon = db
    .prepare(
      `SELECT id, code, baby_name, plan, expires_at
       FROM family
       WHERE expires_at IS NOT NULL
         AND expires_at != ''
         AND expires_at >= ?
         AND expires_at <= ?
         AND COALESCE(plan, 'legacy') NOT IN ('legacy', 'internal')
       ORDER BY expires_at ASC
       LIMIT 20`
    )
    .all(today, in7)
    .map((f) => ({
      id: f.id,
      code: f.code,
      babyName: f.baby_name,
      plan: f.plan,
      expiresAt: f.expires_at,
    }))

  const expired = db
    .prepare(
      `SELECT id, code, baby_name, plan, expires_at
       FROM family
       WHERE expires_at IS NOT NULL AND expires_at != '' AND expires_at < ?
         AND COALESCE(plan, 'legacy') NOT IN ('legacy', 'internal')
       ORDER BY expires_at DESC
       LIMIT 20`
    )
    .all(today)
    .map((f) => ({
      id: f.id,
      code: f.code,
      babyName: f.baby_name,
      plan: f.plan,
      expiresAt: f.expires_at,
    }))

  const families = db.prepare('SELECT id, code, baby_name, plan, expires_at FROM family').all()
  const topFamilies = families
    .map((f) => {
      const counts = countByType(f.id)
      const totalRecords = Object.entries(counts)
        .filter(([k]) => k !== 'notification_log')
        .reduce((s, [, n]) => s + n, 0)
      return {
        id: f.id,
        code: f.code,
        babyName: f.baby_name,
        plan: f.plan || 'legacy',
        expiresAt: f.expires_at,
        totalRecords,
      }
    })
    .sort((a, b) => b.totalRecords - a.totalRecords)
    .slice(0, 8)

  let inviteStats = { total: 0, active: 0, exhausted: 0, revoked: 0, expired: 0 }
  try {
    const invites = db.prepare('SELECT * FROM invites').all()
    inviteStats.total = invites.length
    for (const inv of invites) {
      if (inv.revoked) inviteStats.revoked++
      else if (inv.used_count >= inv.max_uses) inviteStats.exhausted++
      else if (inv.expires_at && dayjs(inv.expires_at).endOf('day').isBefore(dayjs()))
        inviteStats.expired++
      else inviteStats.active++
    }
  } catch {
    /* ignore */
  }

  const weekWrites = writesByDay.slice(-7).reduce((s, d) => s + d.count, 0)

  return {
    overview,
    writesByDay,
    weekWrites,
    recordsByType,
    recordsTotal,
    familiesByPlan,
    expiringSoon,
    expired,
    topFamilies,
    inviteStats,
  }
}
