import fs from 'fs'
import path from 'path'
import dayjs from 'dayjs'
import db, { dbPath, dataDir } from '../db/database.js'
import { PHOTOS_ROOT } from './photoStorage.js'
import { RECORD_TABLES } from './familyData.js'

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

export function getSystemOverview() {
  const familyCount = db.prepare('SELECT COUNT(*) AS c FROM family').get()?.c || 0
  const memberCount = db.prepare('SELECT COUNT(*) AS c FROM members').get()?.c || 0

  const today = dayjs().format('YYYY-MM-DD')
  let todayWrites = 0
  for (const [key, table] of Object.entries(RECORD_TABLES)) {
    const col = key === 'vaccine' ? 'updated_at' : 'created_at'
    const row = db.prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE ${col} LIKE ?`).get(`${today}%`)
    todayWrites += row?.c || 0
  }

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
