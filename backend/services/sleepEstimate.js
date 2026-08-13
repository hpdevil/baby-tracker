import dayjs from 'dayjs'
import db from '../db/database.js'

const BEFORE_MIN = 20
const AFTER_MIN = 40

function collectCareTimestamps(familyId, day) {
  const start = `${day} 00:00:00`
  const end = `${day} 23:59:59`
  const points = []

  const add = (rows, field = 'timestamp') => {
    for (const r of rows) {
      if (r[field]) points.push(dayjs(r[field]))
    }
  }

  add(db.prepare(
    `SELECT timestamp FROM awake_records WHERE family_id = ? AND date(timestamp) = ?`
  ).all(familyId, day))
  add(db.prepare(
    `SELECT timestamp FROM feeding_records WHERE family_id = ? AND date(timestamp) = ?`
  ).all(familyId, day))
  add(db.prepare(
    `SELECT timestamp FROM diaper_records WHERE family_id = ? AND date(timestamp) = ?`
  ).all(familyId, day))
  add(db.prepare(
    `SELECT timestamp FROM pumping_records WHERE family_id = ? AND date(timestamp) = ?`
  ).all(familyId, day))
  add(db.prepare(
    `SELECT timestamp FROM temperature_records WHERE family_id = ? AND date(timestamp) = ?`
  ).all(familyId, day))
  add(db.prepare(
    `SELECT timestamp FROM medicine_records WHERE family_id = ? AND date(timestamp) = ?`
  ).all(familyId, day))

  return points.sort((a, b) => a.valueOf() - b.valueOf())
}

function mergeIntervals(intervals) {
  if (!intervals.length) return []
  const sorted = [...intervals].sort((a, b) => a[0] - b[0])
  const merged = [sorted[0]]
  for (let i = 1; i < sorted.length; i++) {
    const last = merged[merged.length - 1]
    const cur = sorted[i]
    if (cur[0] <= last[1]) {
      last[1] = Math.max(last[1], cur[1])
    } else {
      merged.push(cur)
    }
  }
  return merged
}

/** 估算某日睡眠分钟（由清醒/护理倒算） */
export function estimateSleepMinutes(familyId, day) {
  const dayStart = dayjs(`${day} 00:00:00`)
  const dayEnd = dayjs(`${day} 23:59:59`)
  const dayStartMs = dayStart.valueOf()
  const dayEndMs = dayEnd.valueOf()
  const totalDayMin = Math.round((dayEndMs - dayStartMs) / 60000) + 1

  const points = collectCareTimestamps(familyId, day)
  if (!points.length) {
    // 无护理记录时不盲目认为睡满 24h，返回 null 表示无法估算
    return { estimatedMinutes: null, awakeMinutes: 0, eventCount: 0 }
  }

  const intervals = points.map((t) => {
    const start = Math.max(dayStartMs, t.subtract(BEFORE_MIN, 'minute').valueOf())
    const end = Math.min(dayEndMs, t.add(AFTER_MIN, 'minute').valueOf())
    return [start, end]
  })

  const merged = mergeIntervals(intervals)
  const awakeMs = merged.reduce((s, [a, b]) => s + (b - a), 0)
  const awakeMinutes = Math.round(awakeMs / 60000)
  const estimatedMinutes = Math.max(0, totalDayMin - awakeMinutes)

  return { estimatedMinutes, awakeMinutes, eventCount: points.length }
}

export function estimateSleepSeries(familyId, labels) {
  return labels.map((d) => {
    const est = estimateSleepMinutes(familyId, d)
    return {
      date: d,
      label: dayjs(d).format('M/D'),
      estimatedMinutes: est.estimatedMinutes,
      awakeMinutes: est.awakeMinutes,
    }
  })
}
