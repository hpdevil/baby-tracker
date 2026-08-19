/** 从 JPEG EXIF 读取拍摄日期 YYYY-MM-DD；HEIC 等则返回 null */

function readU16(view, offset, le) {
  return le ? view.getUint16(offset, true) : view.getUint16(offset, false)
}

function readU32(view, offset, le) {
  return le ? view.getUint32(offset, true) : view.getUint32(offset, false)
}

function parseExifDate(buf) {
  const view = new DataView(buf)
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return null

  let offset = 2
  while (offset + 4 < view.byteLength) {
    if (view.getUint8(offset) !== 0xff) break
    const marker = view.getUint8(offset + 1)
    const size = view.getUint16(offset + 2)
    if (marker === 0xe1 && size >= 8) {
      const start = offset + 4
      const head = String.fromCharCode(
        view.getUint8(start),
        view.getUint8(start + 1),
        view.getUint8(start + 2),
        view.getUint8(start + 3)
      )
      if (head === 'Exif') {
        return parseTiffDate(view, start + 6)
      }
    }
    if (marker === 0xda) break
    offset += 2 + size
  }
  return null
}

function parseTiffDate(view, tiffStart) {
  if (tiffStart + 8 > view.byteLength) return null
  const le = view.getUint16(tiffStart) === 0x4949
  if (!le && view.getUint16(tiffStart) !== 0x4d4d) return null
  let ifd = tiffStart + readU32(view, tiffStart + 4, le)
  const date = readDateFromIfd(view, tiffStart, ifd, le, true)
  if (date) return date
  return readDateFromIfd(view, tiffStart, ifd, le, false)
}

function readDateFromIfd(view, tiffStart, ifd, le, preferSubIfd) {
  if (ifd + 2 > view.byteLength) return null
  const count = readU16(view, ifd, le)
  let subIfd = 0
  let datetimeOriginal = null
  let datetime = null
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12
    if (entry + 12 > view.byteLength) break
    const tag = readU16(view, entry, le)
    const type = readU16(view, entry + 2, le)
    const num = readU32(view, entry + 4, le)
    let valueOffset = entry + 8
    if (type === 2 && num > 4) valueOffset = tiffStart + readU32(view, entry + 8, le)
    if (tag === 0x8769) subIfd = tiffStart + readU32(view, entry + 8, le)
    if (tag === 0x9003) datetimeOriginal = readAscii(view, valueOffset, num)
    if (tag === 0x0132) datetime = readAscii(view, valueOffset, num)
  }
  if (preferSubIfd && subIfd) {
    const nested = readDateFromIfd(view, tiffStart, subIfd, le, false)
    if (nested) return nested
  }
  return toDay(datetimeOriginal) || toDay(datetime)
}

function readAscii(view, offset, length) {
  let s = ''
  const n = Math.min(length, view.byteLength - offset)
  for (let i = 0; i < n; i++) {
    const c = view.getUint8(offset + i)
    if (c === 0) break
    s += String.fromCharCode(c)
  }
  return s
}

function toDay(raw) {
  if (!raw) return null
  const m = raw.match(/^(\d{4}):(\d{2}):(\d{2})/)
  if (!m) return null
  return `${m[1]}-${m[2]}-${m[3]}`
}

export async function detectPhotoDate(file) {
  try {
    const buf = await file.arrayBuffer()
    const fromExif = parseExifDate(buf)
    if (fromExif) return { date: fromExif, source: 'exif' }
  } catch {
    /* ignore */
  }
  if (file.lastModified) {
    const d = new Date(file.lastModified)
    if (!Number.isNaN(d.getTime())) {
      const y = d.getFullYear()
      const mo = String(d.getMonth() + 1).padStart(2, '0')
      const day = String(d.getDate()).padStart(2, '0')
      return { date: `${y}-${mo}-${day}`, source: 'file' }
    }
  }
  const now = new Date()
  const y = now.getFullYear()
  const mo = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return { date: `${y}-${mo}-${day}`, source: 'today' }
}

function canvasJpeg(bitmap, maxEdge, quality) {
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.drawImage(bitmap, 0, 0, w, h)
  return canvas.toDataURL('image/jpeg', quality)
}

export async function compressPhoto(file) {
  const bitmap = await createImageBitmap(file)
  try {
    const image = canvasJpeg(bitmap, 1600, 0.82)
    const thumb = canvasJpeg(bitmap, 480, 0.72)
    return { image, thumb }
  } finally {
    bitmap.close?.()
  }
}
