/**
 * 亲喂奶量估算（非实测，仅作家用参考；有实测 amount 时由 feedingVolumeMl 优先使用）。
 *
 * 按时长分段估算（吸吮效率随时间下降）：
 *   0–5 分钟 ≈ 15 ml/min
 *   5–15 分钟 ≈ 10 ml/min
 *   15 分钟以后 ≈ 6 ml/min
 * 再按日龄限制单次上限（放宽，避免 ≥7.5 分钟全部顶到 90）：
 *   <7天 100 · <30天 150 · <90天 180 · <180天 210 · 其余 240
 *
 * estimatedMl = min(round(分段求和), ageCap)
 */
export function estimateBreastMl(durationMinutes, ageDays) {
  const mins = Number(durationMinutes)
  if (!Number.isFinite(mins) || mins <= 0) return null
  const age = Math.max(0, Number(ageDays) || 0)

  let raw = 0
  const m = mins
  if (m <= 5) {
    raw = m * 15
  } else if (m <= 15) {
    raw = 5 * 15 + (m - 5) * 10
  } else {
    raw = 5 * 15 + 10 * 10 + (m - 15) * 6
  }

  const ageCap =
    age < 7 ? 100 : age < 30 ? 150 : age < 90 ? 180 : age < 180 ? 210 : 240
  return Math.min(Math.round(raw), ageCap)
}

/** 有实测 amount 用实测；亲喂仅有时长则用估算 */
export function feedingVolumeMl(record, ageDays) {
  if (record?.amount != null && Number(record.amount) > 0) {
    return { ml: Number(record.amount), estimated: false }
  }
  if (record?.type === 'breast_milk' && record?.duration) {
    const ml = estimateBreastMl(record.duration, ageDays)
    if (ml != null) return { ml, estimated: true }
  }
  return { ml: 0, estimated: false }
}
