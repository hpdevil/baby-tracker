import dayjs from 'dayjs'

/** 无生日时最多回溯天数 */
export const BACKFILL_FALLBACK_DAYS = 90
/** 允许时钟误差的未来宽限（分钟）——前后端共用 */
export const FUTURE_GRACE_MINUTES = 5

/**
 * 按本地墙钟解析日期时间，避免部分 WebView 把无时区的 `YYYY-MM-DDTHH:mm` 当成 UTC。
 * @param {string|Date|number|null|undefined} raw
 * @returns {dayjs.Dayjs}
 */
export function parseLocalDateTime(raw) {
  if (raw == null || raw === '') return dayjs(NaN)
  if (raw instanceof Date || typeof raw === 'number') return dayjs(raw)
  const s = String(raw).trim()
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/)
  if (m) {
    return dayjs(
      new Date(
        Number(m[1]),
        Number(m[2]) - 1,
        Number(m[3]),
        Number(m[4]),
        Number(m[5]),
        Number(m[6] || 0),
      )
    )
  }
  // 仅日期：按本地 00:00，避免 `YYYY-MM-DD` 被当成 UTC 午夜
  const d = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (d) {
    return dayjs(new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), 0, 0, 0))
  }
  return dayjs(s)
}

/**
 * 校验记录时间：生日（或近 90 天）起至「现在+宽限」。
 * @returns {{ ok: true, normalized: string } | { ok: false, error: string }}
 */
export function parseAndValidateRecordTimestamp(raw, birthDate, now = dayjs()) {
  if (raw == null || String(raw).trim() === '') {
    return { ok: false, error: '请填写时间' }
  }
  const t = parseLocalDateTime(raw)
  if (!t.isValid()) {
    return { ok: false, error: '时间格式无效' }
  }

  const max = dayjs(now).add(FUTURE_GRACE_MINUTES, 'minute')
  let min = dayjs(now).subtract(BACKFILL_FALLBACK_DAYS, 'day').startOf('day')
  if (birthDate) {
    const birth = parseLocalDateTime(birthDate).startOf('day')
    if (birth.isValid() && birth.isAfter(min)) min = birth
  }

  if (t.isBefore(min, 'minute')) {
    return { ok: false, error: '时间过早，请从生日或近90天内补录' }
  }
  if (t.isAfter(max, 'minute')) {
    return { ok: false, error: '不能选择未来时间' }
  }

  return { ok: true, normalized: t.format('YYYY-MM-DD HH:mm:ss') }
}

/**
 * 补录可选时间范围：生日（若有）或近 90 天 00:00 → 现在+宽限。
 */
export function recordTimestampBounds(birthDate, now = dayjs()) {
  const end = dayjs(now).add(FUTURE_GRACE_MINUTES, 'minute')
  let start = dayjs(now).subtract(BACKFILL_FALLBACK_DAYS, 'day').startOf('day')
  if (birthDate) {
    const birth = parseLocalDateTime(birthDate).startOf('day')
    if (birth.isValid() && birth.isAfter(start)) start = birth
  }
  return { min: start.toDate(), max: end.toDate(), minDayjs: start, maxDayjs: end }
}

/** 夹到合法区间内 */
export function clampRecordTimestamp(value, birthDate, now = dayjs()) {
  const { minDayjs, maxDayjs } = recordTimestampBounds(birthDate, now)
  let t = parseLocalDateTime(value)
  if (!t.isValid()) t = maxDayjs
  if (t.isBefore(minDayjs)) return minDayjs.toDate()
  if (t.isAfter(maxDayjs)) return maxDayjs.toDate()
  return t.toDate()
}

/** 编辑回填：字符串墙钟 → Date（避免 WebView 把 `YYYY-MM-DD HH:mm:ss` 当 UTC） */
export function toLocalDate(value, fallback = new Date()) {
  const t = parseLocalDateTime(value)
  return t.isValid() ? t.toDate() : fallback
}

/** 提交给后端的本地时间字符串 */
export function formatRecordTimestampForApi(value) {
  if (value instanceof Date || typeof value === 'number') {
    const t = dayjs(value)
    return t.isValid() ? t.format('YYYY-MM-DD HH:mm:ss') : dayjs().format('YYYY-MM-DD HH:mm:ss')
  }
  const t = parseLocalDateTime(value)
  return t.isValid() ? t.format('YYYY-MM-DD HH:mm:ss') : dayjs().format('YYYY-MM-DD HH:mm:ss')
}
