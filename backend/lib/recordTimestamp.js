export {
  BACKFILL_FALLBACK_DAYS,
  FUTURE_GRACE_MINUTES,
  parseAndValidateRecordTimestamp,
  recordTimestampBounds,
  clampRecordTimestamp,
} from '../shared/recordTimestamp.js'

import { parseAndValidateRecordTimestamp } from '../shared/recordTimestamp.js'

/** Express 助手：失败时已写 res，返回 null；成功返回规范化时间字符串 */
export function requireRecordTimestamp(req, res, raw) {
  const result = parseAndValidateRecordTimestamp(raw, req.family?.birth_date)
  if (!result.ok) {
    res.status(400).json({ error: result.error })
    return null
  }
  return result.normalized
}
