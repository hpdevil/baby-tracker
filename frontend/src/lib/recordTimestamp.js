import dayjs from 'dayjs'
import {
  BACKFILL_FALLBACK_DAYS,
  FUTURE_GRACE_MINUTES,
  parseLocalDateTime,
  parseAndValidateRecordTimestamp,
  recordTimestampBounds,
  clampRecordTimestamp,
  toLocalDate,
  formatRecordTimestampForApi,
} from '@baby-shared/recordTimestamp.js'

export {
  BACKFILL_FALLBACK_DAYS,
  FUTURE_GRACE_MINUTES,
  parseLocalDateTime,
  parseAndValidateRecordTimestamp,
  recordTimestampBounds,
  clampRecordTimestamp,
  toLocalDate,
  formatRecordTimestampForApi,
}

export function formatRecordTimestamp(value) {
  const t = parseLocalDateTime(value)
  if (!t.isValid()) return ''
  const today = dayjs().format('YYYY-MM-DD')
  const d = t.format('YYYY-MM-DD')
  if (d === today) return t.format('HH:mm')
  if (d === dayjs().subtract(1, 'day').format('YYYY-MM-DD')) return `昨天 ${t.format('HH:mm')}`
  return t.format('M月D日 HH:mm')
}

export function isSameCalendarDay(a, b = new Date()) {
  return parseLocalDateTime(a).format('YYYY-MM-DD') === parseLocalDateTime(b).format('YYYY-MM-DD')
}

export function saveSuccessMessage(timestamp, isEdit = false) {
  if (isEdit) return '已更新'
  if (isSameCalendarDay(timestamp)) return '记录成功'
  return `已补录到 ${parseLocalDateTime(timestamp).format('M月D日')}`
}
