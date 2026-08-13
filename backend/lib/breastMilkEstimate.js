/**
 * 亲喂奶量估算（非实测，仅作家用参考）。
 *
 * 经验公式：按约 12 ml/分钟活跃吸吮估算，并按日龄限制单次上限
 *（常见育儿经验约 10–15 ml/分钟，取中值 12；上限贴近该月龄典型单次奶量）。
 *
 * estimatedMl = min(round(durationMinutes × 12), ageCap)
 * ageCap: <7天 60 · <30天 90 · <90天 120 · <180天 150 · 其余 180
 */
export function estimateBreastMl(durationMinutes, ageDays) {
  const mins = Number(durationMinutes)
  if (!Number.isFinite(mins) || mins <= 0) return null
  const age = Math.max(0, Number(ageDays) || 0)
  const ageCap =
    age < 7 ? 60 : age < 30 ? 90 : age < 90 ? 120 : age < 180 ? 150 : 180
  return Math.min(Math.round(mins * 12), ageCap)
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
