import fs from 'fs'
import path from 'path'
import { randomUUID } from 'crypto'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'baby_tracker.db')
const dataDir = path.dirname(dbPath)

export const PHOTOS_ROOT = path.join(dataDir, 'photos')
export const MAX_PHOTOS_PER_DAY = 2
export const MIN_FREE_BYTES = 500 * 1024 * 1024
export const MAX_JPEG_BYTES = 900 * 1024
export const MAX_THUMB_BYTES = 200 * 1024

export function familyPhotoDir(familyId) {
  return path.join(PHOTOS_ROOT, String(familyId))
}

export function ensureFamilyPhotoDir(familyId) {
  const dir = familyPhotoDir(familyId)
  fs.mkdirSync(dir, { recursive: true, mode: 0o777 })
  return dir
}

export function photoPaths(familyId, filename) {
  const dir = familyPhotoDir(familyId)
  return {
    full: path.join(dir, filename),
    thumb: path.join(dir, `t_${filename}`),
  }
}

export function newPhotoFilename() {
  return `${randomUUID()}.jpg`
}

export function decodeJpegBase64(raw) {
  if (!raw || typeof raw !== 'string') return null
  const trimmed = raw.replace(/^data:image\/\w+;base64,/, '').replace(/\s/g, '')
  let buf
  try {
    buf = Buffer.from(trimmed, 'base64')
  } catch {
    return null
  }
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null
  return buf
}

export function diskFreeBytes(dir = dataDir) {
  try {
    const s = fs.statfsSync(dir)
    return Number(s.bavail) * Number(s.bsize)
  } catch {
    return null
  }
}

export function removePhotoFiles(familyId, filename) {
  const { full, thumb } = photoPaths(familyId, filename)
  for (const p of [full, thumb]) {
    try {
      fs.unlinkSync(p)
    } catch {
      /* ignore */
    }
  }
}

export function removeFamilyPhotoDir(familyId) {
  const dir = familyPhotoDir(familyId)
  try {
    fs.rmSync(dir, { recursive: true, force: true })
  } catch {
    /* ignore */
  }
}
