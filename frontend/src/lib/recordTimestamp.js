import dayjs from 'dayjs'

/** 无生日时最多回溯天数 */
export const BACKFILL_FALLBACK_DAYS = 90

/**
 * 补录可选时间范围：生日（若有）或近 90 天 00:00 → 当前时刻（不可未来）。
 * @param {string|Date|null|undefined} birthDate
 * @param {dayjs.ConfigType} [now]
 */
export function recordTimestampBounds(birthDate, now = dayjs()) {
  const end = dayjs(now)
  let start = end.subtract(BACKFILL_FALLBACK_DAYS, 'day').startOf('day')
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

export function formatRecordTimestamp(value) {
  const t = dayjs(value)
  if (!t.isValid()) return ''
  const today = dayjs().format('YYYY-MM-DD')
  const d = t.format('YYYY-MM-DD')
  if (d === today) return t.format('HH:mm')
  if (d === dayjs().subtract(1, 'day').format('YYYY-MM-DD')) return `昨天 ${t.format('HH:mm')}`
  return t.format('M月D日 HH:mm')
}

export function isSameCalendarDay(a, b = dayjs()) {
  return dayjs(a).format('YYYY-MM-DD') === dayjs(b).format('YYYY-MM-DD')
}

export function saveSuccessMessage(timestamp, isEdit = false) {
  if (isEdit) return '已更新'
  if (isSameCalendarDay(timestamp)) return '记录成功'
  return `已补录到 ${dayjs(timestamp).format('M月D日')}`
}
