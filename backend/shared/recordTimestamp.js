import dayjs from 'dayjs'

/** 无生日时最多回溯天数 */
export const BACKFILL_FALLBACK_DAYS = 90
/** 允许时钟误差的未来宽限（分钟）——前后端共用 */
export const FUTURE_GRACE_MINUTES = 5

/**
 * 校验记录时间：生日（或近 90 天）起至「现在+宽限」。
 * @returns {{ ok: true, normalized: string } | { ok: false, error: string }}
 */
export function parseAndValidateRecordTimestamp(raw, birthDate, now = dayjs()) {
  if (raw == null || String(raw).trim() === '') {
    return { ok: false, error: '请填写时间' }
  }
  const t = dayjs(raw)
  if (!t.isValid()) {
    return { ok: false, error: '时间格式无效' }
  }

  const max = dayjs(now).add(FUTURE_GRACE_MINUTES, 'minute')
  let min = dayjs(now).subtract(BACKFILL_FALLBACK_DAYS, 'day').startOf('day')
  if (birthDate) {
    const birth = dayjs(birthDate).startOf('day')
    if (birth.isValid() && birth.isAfter(min)) min = birth
  }

  if (t.isBefore(min)) {
    return { ok: false, error: '时间过早，请从生日或近90天内补录' }
  }
  if (t.isAfter(max)) {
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
    const birth = dayjs(birthDate).startOf('day')
    if (birth.isValid() && birth.isAfter(start)) start = birth
  }
  return { min: start.toDate(), max: end.toDate(), minDayjs: start, maxDayjs: end }
}

/** 夹到合法区间内 */
export function clampRecordTimestamp(value, birthDate, now = dayjs()) {
  const { minDayjs, maxDayjs } = recordTimestampBounds(birthDate, now)
  let t = dayjs(value)
  if (!t.isValid()) t = maxDayjs
  if (t.isBefore(minDayjs)) return minDayjs.toDate()
  if (t.isAfter(maxDayjs)) return maxDayjs.toDate()
  return t.toDate()
}
