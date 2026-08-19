import dayjs from 'dayjs'

/** 无生日时最多回溯天数 */
export const BACKFILL_FALLBACK_DAYS = 90
/** 允许时钟误差的未来宽限（分钟） */
export const FUTURE_GRACE_MINUTES = 5

/**
 * 校验记录时间：生日（或近 90 天）起至「现在+宽限」，拒绝更早/更远未来。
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

/** Express 助手：失败时已写 res，返回 null；成功返回规范化时间字符串 */
export function requireRecordTimestamp(req, res, raw) {
  const result = parseAndValidateRecordTimestamp(raw, req.family?.birth_date)
  if (!result.ok) {
    res.status(400).json({ error: result.error })
    return null
  }
  return result.normalized
}
