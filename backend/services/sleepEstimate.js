import dayjs from 'dayjs'
import db from '../db/database.js'
import { getSleepRef } from '../lib/reference.js'

/** 醒了：默认清醒时长（分钟）。之后被动视为睡着，直到下一条信号。 */
export const AWAKE_AFTER_WAKE_MIN = 60

/**
 * 喂奶 / 换尿布：护理后约 20–30 分钟会再睡着。
 * 取中值 25；不向前扩展清醒窗（不做事件前 20 分钟）。
 */
export const FALL_ASLEEP_AFTER_CARE_MIN = 25

/** 全天分钟数（与日窗 00:00:00–23:59:59 一致） */
export const DAY_MINUTES = 24 * 60

/**
 * 清醒偏多缓冲（分钟）：
 * awakeSoFar > expectedAwakeSoFarMax + AWAKE_EXCESS_BUFFER_MIN → tip
 */
export const AWAKE_EXCESS_BUFFER_MIN = 45

/**
 * 收集当日用于睡眠估算的事件。
 * 已不再用喂奶/换尿布倒算（碎觉改手记）；仅保留「醒了」供旧逻辑/校验。
 * @returns {{ kind: 'awake'|'care', at: dayjs.Dayjs }[]}
 */
function collectSleepEvents(familyId, day) {
  const events = []

  for (const r of db.prepare(
    `SELECT timestamp FROM awake_records WHERE family_id = ? AND date(timestamp) = ?`
  ).all(familyId, day)) {
    if (r.timestamp) events.push({ kind: 'awake', at: dayjs(r.timestamp) })
  }

  return events.sort((a, b) => a.at.valueOf() - b.at.valueOf())
}

export function mergeIntervals(intervals) {
  if (!intervals.length) return []
  const sorted = [...intervals].sort((a, b) => a[0] - b[0])
  const merged = [[sorted[0][0], sorted[0][1]]]
  for (let i = 1; i < sorted.length; i++) {
    const last = merged[merged.length - 1]
    const cur = sorted[i]
    if (cur[0] <= last[1]) {
      last[1] = Math.max(last[1], cur[1])
    } else {
      merged.push([cur[0], cur[1]])
    }
  }
  return merged
}

/**
 * 将睡眠记录裁到 [windowStartMs, windowEndMs] 后合并重叠，返回分钟。
 * 用起止时间算区间（不用 duration 字段），避免计时+补记碎觉重叠被加两次。
 * @param {{ start_time: string, end_time?: string|null }[]} rows
 * @param {number} windowStartMs
 * @param {number} windowEndMs
 */
export function sumClippedSleepMinutes(rows, windowStartMs, windowEndMs) {
  if (!(windowEndMs > windowStartMs)) return 0
  const intervals = []
  for (const r of rows || []) {
    const start = dayjs(r.start_time)
    if (!start.isValid()) continue
    const end = r.end_time ? dayjs(r.end_time) : dayjs(windowEndMs)
    if (!end.isValid()) continue
    const a = Math.max(windowStartMs, start.valueOf())
    const b = Math.min(windowEndMs, end.valueOf())
    if (b > a) intervals.push([a, b])
  }
  const merged = mergeIntervals(intervals)
  const ms = merged.reduce((s, [a, b]) => s + (b - a), 0)
  return Math.round(ms / 60000)
}

function buildAwakeIntervals(events, dayStartMs, clipEndMs) {
  return events
    .map((e) => {
      const t = dayjs(e.at)
      const afterMin = e.kind === 'awake' ? AWAKE_AFTER_WAKE_MIN : FALL_ASLEEP_AFTER_CARE_MIN
      const start = Math.max(dayStartMs, t.valueOf())
      const end = Math.min(clipEndMs, t.add(afterMin, 'minute').valueOf())
      return [start, end]
    })
    .filter(([a, b]) => b > a)
}

function sumAwakeMinutes(intervals) {
  const merged = mergeIntervals(intervals)
  const awakeMs = merged.reduce((s, [a, b]) => s + (b - a), 0)
  return Math.round(awakeMs / 60000)
}

/**
 * Current awake/sleep from the same interval model as so-far estimate.
 * Awake only while `asOf` sits inside an open awake window (wake→+60 / care→+25);
 * a feed hours ago does not keep state awake.
 *
 * @param {{ kind: 'awake'|'care', at: dayjs.Dayjs|string|number|Date }[]} events
 * @param {string} day YYYY-MM-DD
 * @param {dayjs.Dayjs} asOf
 * @returns {{
 *   currentState: 'awake'|'sleep',
 *   currentStateSince: string,
 *   currentAwakeMinutes: number|null,
 *   currentSleepStreakMinutes: number|null,
 * }}
 */
export function deriveCurrentState(events, day, asOf) {
  const dayStart = dayjs(`${day} 00:00:00`)
  const dayEnd = dayjs(`${day} 23:59:59`)
  const dayStartMs = dayStart.valueOf()
  const asOfMs = asOf.valueOf()

  // Natural interval ends (not clipped to asOf) so a window still open past now stays awake.
  const eventsUpToNow = events.filter((e) => dayjs(e.at).valueOf() <= asOfMs)
  const intervals = mergeIntervals(
    buildAwakeIntervals(eventsUpToNow, dayStartMs, dayEnd.valueOf())
  )

  const containing = intervals.find(([a, b]) => asOfMs >= a && asOfMs < b)
  if (containing) {
    return {
      currentState: 'awake',
      currentStateSince: new Date(containing[0]).toISOString(),
      currentAwakeMinutes: Math.max(0, Math.round((asOfMs - containing[0]) / 60000)),
      currentSleepStreakMinutes: null,
    }
  }

  const ended = intervals.filter(([, b]) => b <= asOfMs)
  const sleepStartMs = ended.length ? ended[ended.length - 1][1] : dayStartMs
  return {
    currentState: 'sleep',
    currentStateSince: new Date(sleepStartMs).toISOString(),
    currentAwakeMinutes: null,
    currentSleepStreakMinutes: Math.max(0, Math.round((asOfMs - sleepStartMs) / 60000)),
  }
}

/**
 * Resolve asOf for a calendar day.
 * Default: now if day is today; end-of-day for past/future days.
 * @param {string} day YYYY-MM-DD
 * @param {dayjs.ConfigType} [asOf]
 */
export function resolveAsOf(day, asOf) {
  const dayStart = dayjs(`${day} 00:00:00`)
  const dayEnd = dayjs(`${day} 23:59:59`)
  const today = dayjs().format('YYYY-MM-DD')
  let t = asOf != null ? dayjs(asOf) : day === today ? dayjs() : dayEnd
  if (!t.isValid()) t = day === today ? dayjs() : dayEnd
  if (t.isBefore(dayStart)) return dayStart
  if (t.isAfter(dayEnd)) return dayEnd
  return t
}

/**
 * 按日龄推荐全天睡眠（含小睡），与 `getSleepRef` / 前端 guidance 对齐并扩展年长段。
 * 来源：AAP Safe Sleep + NSF 24h sleep duration recommendations（简化家用）。
 *
 * @param {number} ageDays
 * @returns {{ minMinutes: number, maxMinutes: number, label: string, source: string, totalHours: string }}
 */
export function recommendedSleepMinutesByAgeDays(ageDays) {
  const ref = getSleepRef(ageDays)
  const d = Math.max(0, Number(ageDays) || 0)
  let label = '日龄参考'
  if (d <= 90) label = '0–3月龄'
  else if (d <= 365) label = '4–12月龄'
  else if (d <= 730) label = '1–2岁'
  else label = '3岁及以上'

  return {
    minMinutes: ref.minMinutes,
    maxMinutes: ref.maxMinutes,
    label,
    source: 'AAP/NSF',
    totalHours: ref.totalHours,
  }
}

/**
 * Tip when awake so far exceeds proportional max for hitting recommendedMin sleep.
 *
 * Formula (documented):
 *   expectedAwakeSoFarMax = elapsed * (1 - recommendedMin / 1440)
 *     → max awake if baby is on track for at least recommendedMin sleep by end of day,
 *       assuming sleep/awake ratio stays constant through the day.
 *   if awakeSoFar > expectedAwakeSoFarMax + AWAKE_EXCESS_BUFFER_MIN → tip
 *
 * @param {{ awakeSoFar: number, elapsedMinutes: number, recommendedMin: number }} p
 * @returns {string|null}
 */
export function sleepTipForExcessAwake({ awakeSoFar, elapsedMinutes, recommendedMin }) {
  if (elapsedMinutes <= 0 || recommendedMin == null) return null
  const expectedAwakeSoFarMax = elapsedMinutes * (1 - recommendedMin / DAY_MINUTES)
  if (awakeSoFar > expectedAwakeSoFarMax + AWAKE_EXCESS_BUFFER_MIN) {
    return '今日清醒偏多，可适当安抚入睡'
  }
  return null
}

/**
 * 由已排序/未排序事件估算某日清醒与睡眠分钟（纯函数，便于单测）。
 * @param {{ kind: 'awake'|'care', at: dayjs.Dayjs|string|number|Date }[]} events
 * @param {string} day YYYY-MM-DD
 * @param {{ asOf?: dayjs.ConfigType }} [options]
 *   asOf — clip awake intervals & elapsed window to [dayStart, asOf]
 *   (default: now for today, end-of-day otherwise)
 */
export function estimateSleepFromEvents(events, day, options = {}) {
  const dayStart = dayjs(`${day} 00:00:00`)
  const dayEnd = dayjs(`${day} 23:59:59`)
  const dayStartMs = dayStart.valueOf()
  const dayEndMs = dayEnd.valueOf()
  const dayMinutes = Math.round((dayEndMs - dayStartMs) / 60000) + 1 // ≈ 1440

  const asOf = resolveAsOf(day, options.asOf)
  const asOfMs = asOf.valueOf()
  const elapsedMinutes = Math.max(0, Math.round((asOfMs - dayStartMs) / 60000))

  const current = deriveCurrentState(events, day, asOf)

  if (!events.length) {
    return {
      estimatedMinutes: null,
      estimatedMinutesFullDay: null,
      estimatedSleepMinutesSoFar: null,
      awakeMinutes: 0,
      awakeMinutesFullDay: 0,
      awakeMinutesSoFar: 0,
      elapsedMinutes,
      eventCount: 0,
      asOf: asOf.toISOString(),
      ...current,
    }
  }

  const awakeMinutesFullDay = sumAwakeMinutes(buildAwakeIntervals(events, dayStartMs, dayEndMs))
  const estimatedMinutesFullDay = Math.max(0, dayMinutes - awakeMinutesFullDay)

  const awakeMinutesSoFar = sumAwakeMinutes(buildAwakeIntervals(events, dayStartMs, asOfMs))
  const estimatedSleepMinutesSoFar = Math.max(0, elapsedMinutes - awakeMinutesSoFar)

  // Back-compat: estimatedMinutes / awakeMinutes stay full-day (stats / weekly).
  // Overview should prefer *SoFar fields for「此刻」.
  return {
    estimatedMinutes: estimatedMinutesFullDay,
    estimatedMinutesFullDay,
    estimatedSleepMinutesSoFar,
    awakeMinutes: awakeMinutesFullDay,
    awakeMinutesFullDay,
    awakeMinutesSoFar,
    elapsedMinutes,
    eventCount: events.length,
    asOf: asOf.toISOString(),
    ...current,
  }
}

/**
 * 手记睡眠合计（分钟）：已结束段落 + 进行中计时到 asOf。
 * 按日历日窗口裁剪并合并重叠，避免计时与补记碎觉重复累加、跨夜漏算。
 * 「此刻」与统计主数字只认这个，不再用喂奶/尿布倒算。
 */
export function handRecordedSleepMinutes(familyId, day, options = {}) {
  const asOf = resolveAsOf(day, options.asOf)
  const dayStart = dayjs(`${day} 00:00:00`)
  const dayEndExclusive = dayStart.add(1, 'day')
  const clipEnd = dayjs(Math.min(asOf.valueOf(), dayEndExclusive.valueOf() - 1))

  const rows = db
    .prepare(
      `SELECT start_time, end_time FROM sleep_records
       WHERE family_id = ?
         AND start_time < ?
         AND (end_time IS NULL OR end_time > ?)`
    )
    .all(familyId, dayEndExclusive.format('YYYY-MM-DD HH:mm:ss'), dayStart.format('YYYY-MM-DD HH:mm:ss'))

  return sumClippedSleepMinutes(rows, dayStart.valueOf(), clipEnd.valueOf())
}

/**
 * Overview：手记睡眠进度 + 月龄建议。
 * @param {{ handSleepMinutes: number, elapsedMinutes: number, ageDays: number }} p
 */
export function buildSleepOverviewFields({ handSleepMinutes, elapsedMinutes, ageDays }) {
  const rec = recommendedSleepMinutesByAgeDays(ageDays)
  const elapsed = Math.max(0, Number(elapsedMinutes) || 0)
  const sleepSoFar = Math.max(0, Number(handSleepMinutes) || 0)
  const ratio = DAY_MINUTES > 0 ? elapsed / DAY_MINUTES : 0
  const expectedSleepSoFarMin = Math.round(rec.minMinutes * ratio)
  const expectedSleepSoFarMax = Math.round(rec.maxMinutes * ratio)

  let sleepTip = null
  if (elapsed >= 180 && sleepSoFar === 0) {
    sleepTip = '还没有手记睡眠，可用「睡觉」或补记碎觉'
  } else if (elapsed >= 360 && sleepSoFar < expectedSleepSoFarMin * 0.45) {
    sleepTip = '今日手记睡眠偏少，可补记白天碎觉'
  }

  return {
    recommendedSleepMin: rec.minMinutes,
    recommendedSleepMax: rec.maxMinutes,
    recommendedSleepLabel: rec.label,
    recommendedSleepSource: rec.source,
    recommendedSleepHours: rec.totalHours,
    sleepSoFarMinutes: sleepSoFar,
    awakeSoFarMinutes: null,
    elapsedMinutesToday: elapsed,
    expectedSleepSoFarMin,
    expectedSleepSoFarMax,
    expectedAwakeSoFarMax: null,
    sleepTip,
    currentState: null,
    currentStateSince: null,
    currentAwakeMinutes: null,
    currentSleepStreakMinutes: null,
  }
}

/** @deprecated 仅校验 / 旧接口；主产品路径用手记 sleep_records */
export function estimateSleepMinutes(familyId, day, options = {}) {
  return estimateSleepFromEvents(collectSleepEvents(familyId, day), day, options)
}

/**
 * Series for charts — 仅手记分钟（不再附带护理倒算估算）。
 */
export function handSleepSeries(familyId, labels) {
  return labels.map((d) => {
    const today = dayjs().format('YYYY-MM-DD')
    const isToday = d === today
    const asOf = isToday ? dayjs() : dayjs(`${d} 23:59:59`)
    return {
      date: d,
      label: dayjs(d).format('M/D'),
      minutes: handRecordedSleepMinutes(familyId, d, { asOf }),
    }
  })
}

/** @deprecated 用 handSleepSeries */
export function estimateSleepSeries(familyId, labels) {
  return handSleepSeries(familyId, labels).map((s) => ({
    date: s.date,
    label: s.label,
    estimatedMinutes: s.minutes,
    estimatedMinutesFullDay: s.minutes,
    awakeMinutes: 0,
  }))
}
