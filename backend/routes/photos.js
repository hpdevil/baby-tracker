import { Router } from 'express'
import fs from 'fs'
import dayjs from 'dayjs'
import db from '../db/database.js'
import { authMiddleware } from '../middleware/auth.js'
import {
  MAX_PHOTOS_PER_DAY,
  MIN_FREE_BYTES,
  MAX_JPEG_BYTES,
  MAX_THUMB_BYTES,
  decodeJpegBase64,
  diskFreeBytes,
  ensureFamilyPhotoDir,
  newPhotoFilename,
  photoPaths,
  removePhotoFiles,
} from '../lib/photoStorage.js'

const router = Router()
router.use(authMiddleware)

function isDate(s) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))
}

function dayNumber(birthDate, photoDate) {
  if (!birthDate || !photoDate) return null
  const birth = dayjs(birthDate).startOf('day')
  const day = dayjs(photoDate).startOf('day')
  if (!birth.isValid() || !day.isValid()) return null
  return Math.max(0, day.diff(birth, 'day'))
}

function countOnDay(familyId, photoDate) {
  const row = db
    .prepare('SELECT COUNT(*) AS c FROM photos WHERE family_id = ? AND photo_date = ?')
    .get(familyId, photoDate)
  return row?.c || 0
}

function serializePhoto(row) {
  return {
    id: row.id,
    photoDate: row.photo_date,
    caption: row.caption || '',
    memberId: row.member_id,
    createdAt: row.created_at,
  }
}

function loadDayMeta(familyId, photoDate, memberId) {
  const likeCount =
    db
      .prepare(
        'SELECT COUNT(*) AS c FROM photo_day_likes WHERE family_id = ? AND photo_date = ?'
      )
      .get(familyId, photoDate)?.c || 0
  const liked = !!db
    .prepare(
      `SELECT id FROM photo_day_likes
       WHERE family_id = ? AND member_id = ? AND photo_date = ?`
    )
    .get(familyId, memberId, photoDate)
  const comments = db
    .prepare(
      `SELECT c.id, c.content, c.created_at, c.member_id, m.role
       FROM photo_day_comments c
       LEFT JOIN members m ON m.id = c.member_id
       WHERE c.family_id = ? AND c.photo_date = ?
       ORDER BY c.id ASC`
    )
    .all(familyId, photoDate)
    .map((c) => ({
      id: c.id,
      content: c.content,
      createdAt: c.created_at,
      memberId: c.member_id,
      role: c.role || '家人',
    }))
  return { likeCount, liked, comments }
}

function cleanupEmptyDay(familyId, photoDate) {
  if (countOnDay(familyId, photoDate) > 0) return
  db.prepare('DELETE FROM photo_day_likes WHERE family_id = ? AND photo_date = ?').run(
    familyId,
    photoDate
  )
  db.prepare('DELETE FROM photo_day_comments WHERE family_id = ? AND photo_date = ?').run(
    familyId,
    photoDate
  )
}

router.get('/', (req, res) => {
  const familyId = req.family.id
  const monthRaw = String(req.query.month || '').trim()
  const month = /^\d{4}-\d{2}$/.test(monthRaw) ? monthRaw : ''
  const all = String(req.query.all || '') === '1' || String(req.query.all || '') === 'true'
  const limitRaw = Number(req.query.limitDays)
  const limitDays = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(365, Math.floor(limitRaw)) : 40

  const months = db
    .prepare(
      `SELECT DISTINCT substr(photo_date, 1, 7) AS m
       FROM photos WHERE family_id = ?
       ORDER BY m DESC`
    )
    .all(familyId)
    .map((r) => r.m)

  let dateList
  let truncated = false
  if (month) {
    const start = `${month}-01`
    const end = dayjs(start).add(1, 'month').format('YYYY-MM-DD')
    dateList = db
      .prepare(
        `SELECT DISTINCT photo_date FROM photos
         WHERE family_id = ? AND photo_date >= ? AND photo_date < ?
         ORDER BY photo_date DESC`
      )
      .all(familyId, start, end)
      .map((r) => r.photo_date)
  } else if (all) {
    dateList = db
      .prepare(
        `SELECT DISTINCT photo_date FROM photos WHERE family_id = ? ORDER BY photo_date DESC`
      )
      .all(familyId)
      .map((r) => r.photo_date)
  } else {
    const capped = db
      .prepare(
        `SELECT DISTINCT photo_date FROM photos
         WHERE family_id = ?
         ORDER BY photo_date DESC
         LIMIT ?`
      )
      .all(familyId, limitDays + 1)
      .map((r) => r.photo_date)
    truncated = capped.length > limitDays
    dateList = truncated ? capped.slice(0, limitDays) : capped
  }

  const days = []
  for (const photoDate of dateList) {
    const photos = db
      .prepare(
        `SELECT * FROM photos WHERE family_id = ? AND photo_date = ? ORDER BY id DESC`
      )
      .all(familyId, photoDate)
      .map(serializePhoto)
    const meta = loadDayMeta(familyId, photoDate, req.member.id)
    days.push({
      date: photoDate,
      dayNumber: dayNumber(req.family.birth_date, photoDate),
      photos,
      ...meta,
    })
  }

  res.json({
    days,
    months,
    maxPerDay: MAX_PHOTOS_PER_DAY,
    truncated,
    limitDays: month || all ? null : limitDays,
  })
})

router.get('/:id/file', (req, res) => {
  const row = db
    .prepare('SELECT * FROM photos WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!row) return res.status(404).json({ error: '照片不存在' })
  const { full, thumb } = photoPaths(req.family.id, row.filename)
  const file = req.query.size === 'thumb' ? thumb : full
  const fallback = fs.existsSync(file) ? file : full
  if (!fs.existsSync(fallback)) return res.status(404).json({ error: '文件缺失' })
  res.setHeader('Content-Type', 'image/jpeg')
  res.setHeader('Cache-Control', 'private, max-age=86400')
  res.sendFile(fallback)
})

router.post('/', (req, res) => {
  const free = diskFreeBytes()
  if (free != null && free < MIN_FREE_BYTES) {
    return res.status(507).json({ error: '服务器磁盘空间不足，暂停上传' })
  }

  const photoDate = String(req.body.photoDate || '').trim()
  if (!isDate(photoDate)) return res.status(400).json({ error: '请提供照片日期' })

  const today = dayjs().format('YYYY-MM-DD')
  if (photoDate > today) return res.status(400).json({ error: '不能使用未来日期' })
  const birth = req.family.birth_date
  if (birth && photoDate < dayjs(birth).format('YYYY-MM-DD')) {
    return res.status(400).json({ error: '日期不能早于出生日期' })
  }

  if (countOnDay(req.family.id, photoDate) >= MAX_PHOTOS_PER_DAY) {
    return res.status(400).json({ error: `这一天已有 ${MAX_PHOTOS_PER_DAY} 张，请先删除再传` })
  }

  const image = decodeJpegBase64(req.body.image)
  const thumb = decodeJpegBase64(req.body.thumb)
  if (!image) return res.status(400).json({ error: '请上传压缩后的 JPEG 图片' })
  if (image.length > MAX_JPEG_BYTES) return res.status(400).json({ error: '图片过大，请压缩后再传' })
  if (thumb && thumb.length > MAX_THUMB_BYTES) {
    return res.status(400).json({ error: '缩略图过大' })
  }

  const filename = newPhotoFilename()
  ensureFamilyPhotoDir(req.family.id)
  const { full, thumb: thumbPath } = photoPaths(req.family.id, filename)
  fs.writeFileSync(full, image)
  fs.writeFileSync(thumbPath, thumb || image)

  const caption = req.body.caption ? String(req.body.caption).trim().slice(0, 200) : null
  const result = db
    .prepare(
      `INSERT INTO photos (family_id, member_id, photo_date, caption, filename)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(req.family.id, req.member.id, photoDate, caption, filename)

  const row = db.prepare('SELECT * FROM photos WHERE id = ?').get(result.lastInsertRowid)
  res.status(201).json(serializePhoto(row))
})

router.patch('/:id', (req, res) => {
  const row = db
    .prepare('SELECT * FROM photos WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!row) return res.status(404).json({ error: '照片不存在' })
  const caption =
    req.body.caption != null ? String(req.body.caption).trim().slice(0, 200) : row.caption
  db.prepare('UPDATE photos SET caption = ? WHERE id = ?').run(caption || null, row.id)
  res.json(serializePhoto(db.prepare('SELECT * FROM photos WHERE id = ?').get(row.id)))
})

router.delete('/:id', (req, res) => {
  const row = db
    .prepare('SELECT * FROM photos WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!row) return res.status(404).json({ error: '照片不存在' })
  db.prepare('DELETE FROM photos WHERE id = ?').run(row.id)
  removePhotoFiles(req.family.id, row.filename)
  cleanupEmptyDay(req.family.id, row.photo_date)
  res.json({ success: true })
})

router.post('/days/:date/like', (req, res) => {
  const photoDate = String(req.params.date || '')
  if (!isDate(photoDate)) return res.status(400).json({ error: '日期无效' })
  if (countOnDay(req.family.id, photoDate) === 0) {
    return res.status(404).json({ error: '这一天还没有照片' })
  }
  const existing = db
    .prepare(
      `SELECT id FROM photo_day_likes
       WHERE family_id = ? AND member_id = ? AND photo_date = ?`
    )
    .get(req.family.id, req.member.id, photoDate)
  if (existing) {
    db.prepare('DELETE FROM photo_day_likes WHERE id = ?').run(existing.id)
  } else {
    db.prepare(
      `INSERT INTO photo_day_likes (family_id, member_id, photo_date) VALUES (?, ?, ?)`
    ).run(req.family.id, req.member.id, photoDate)
  }
  res.json(loadDayMeta(req.family.id, photoDate, req.member.id))
})

router.post('/days/:date/comments', (req, res) => {
  const photoDate = String(req.params.date || '')
  const content = String(req.body.content || '').trim()
  if (!isDate(photoDate)) return res.status(400).json({ error: '日期无效' })
  if (!content) return res.status(400).json({ error: '请填写评论' })
  if (content.length > 300) return res.status(400).json({ error: '评论请控制在 300 字内' })
  if (countOnDay(req.family.id, photoDate) === 0) {
    return res.status(404).json({ error: '这一天还没有照片' })
  }
  db.prepare(
    `INSERT INTO photo_day_comments (family_id, member_id, photo_date, content)
     VALUES (?, ?, ?, ?)`
  ).run(req.family.id, req.member.id, photoDate, content)
  res.status(201).json(loadDayMeta(req.family.id, photoDate, req.member.id))
})

router.delete('/comments/:id', (req, res) => {
  const row = db
    .prepare('SELECT * FROM photo_day_comments WHERE id = ? AND family_id = ?')
    .get(req.params.id, req.family.id)
  if (!row) return res.status(404).json({ error: '评论不存在' })
  db.prepare('DELETE FROM photo_day_comments WHERE id = ?').run(row.id)
  res.json({ success: true })
})

export default router
