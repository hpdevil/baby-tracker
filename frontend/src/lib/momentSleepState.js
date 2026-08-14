/**
 * MomentCard sleep/awake line helpers.
 * Prefer overview.currentState from the API; if absent (older backend),
 * derive from last awake / feed / diaper with the same +60 / +25 windows.
 */

export const AWAKE_AFTER_WAKE_MIN = 60
export const FALL_ASLEEP_AFTER_CARE_MIN = 25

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

/**
 * @param {object} overview
 * @param {number|Date|string} [now]
 * @returns {{
 *   state: 'awake'|'sleep',
 *   awakeMinutes: number|null,
 *   sleepStreakMinutes: number|null,
 *   fromServer: boolean,
 * }}
 */
export function resolveMomentSleepState(overview, now = Date.now()) {
  const o = overview || {}
  if (o.currentState === 'awake' || o.currentState === 'sleep') {
    return {
      state: o.currentState,
      awakeMinutes: o.currentAwakeMinutes ?? null,
      sleepStreakMinutes: o.currentSleepStreakMinutes ?? null,
      fromServer: true,
    }
  }

  const nowMs = typeof now === 'number' ? now : new Date(now).getTime()
  const dayStart = new Date(nowMs)
  dayStart.setHours(0, 0, 0, 0)
  const dayStartMs = dayStart.getTime()
  const dayEnd = new Date(nowMs)
  dayEnd.setHours(23, 59, 59, 999)
  const dayEndMs = dayEnd.getTime()

  const raw = []
  if (o.lastAwakeAt) raw.push({ at: o.lastAwakeAt, afterMin: AWAKE_AFTER_WAKE_MIN })
  if (o.lastFeedingAt) raw.push({ at: o.lastFeedingAt, afterMin: FALL_ASLEEP_AFTER_CARE_MIN })
  if (o.lastDiaperAt) raw.push({ at: o.lastDiaperAt, afterMin: FALL_ASLEEP_AFTER_CARE_MIN })

  const intervals = mergeIntervals(
    raw
      .map(({ at, afterMin }) => {
        const t = new Date(at).getTime()
        if (Number.isNaN(t) || t > nowMs) return null
        // Only same calendar day signals (matches server date(timestamp) = today)
        if (t < dayStartMs || t > dayEndMs) return null
        const start = Math.max(dayStartMs, t)
        const end = Math.min(dayEndMs, t + afterMin * 60000)
        return end > start ? [start, end] : null
      })
      .filter(Boolean)
  )

  const containing = intervals.find(([a, b]) => nowMs >= a && nowMs < b)
  if (containing) {
    return {
      state: 'awake',
      awakeMinutes: Math.max(0, Math.round((nowMs - containing[0]) / 60000)),
      sleepStreakMinutes: null,
      fromServer: false,
    }
  }

  const ended = intervals.filter(([, b]) => b <= nowMs)
  const sleepStartMs = ended.length ? ended[ended.length - 1][1] : dayStartMs
  return {
    state: 'sleep',
    awakeMinutes: null,
    sleepStreakMinutes: Math.max(0, Math.round((nowMs - sleepStartMs) / 60000)),
    fromServer: false,
  }
}
