/**
 * 喂奶间隔统计（纯函数）
 * 间隔归属：后一顿所在日；用于日均 / 当日最长。
 *
 * 过长间隔多半是漏记或记录刚起步不完整：
 * - > excludeAbove(day)：完全不参与统计
 *   · 出生后首个 8 月底（含）以前：>6h 当漏记（小月龄几乎不会睡过 6 小时）
 *   · 9 月起：>12h 当漏记（按需喂养后可能出现更长夜觉）
 * - > AVG_INCLUDE_MAX_HOURS：不进日均（多为夜觉），仍可进「当日最长」
 */

/** 9 月起：超过此时长视为记录不全，剔除 */
export const INTERVAL_EXCLUDE_ABOVE_HOURS = 12
/** 8 月底前（含）：超过此时长即当漏记 */
export const INTERVAL_EXCLUDE_ABOVE_HOURS_THROUGH_AUG = 6
/** 日均只统计不超过此时长的间隔（过夜拉长不拉高均值） */
export const INTERVAL_AVG_INCLUDE_MAX_HOURS = 6

/**
 * 出生后第一个 9 月 1 日（该日之前用紧阈值，即含 8 月底）。
 * @param {string|null|undefined} birthDate YYYY-MM-DD
 * @returns {string|null}
 */
export function septemberCutoff(birthDate) {
  if (!birthDate) return null
  const y = Number(String(birthDate).slice(0, 4))
  const m = Number(String(birthDate).slice(5, 7))
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return null
  const sepYear = m < 9 ? y : y + 1
  return `${sepYear}-09-01`
}

/**
 * @param {string} ymd 间隔所在日
 * @param {string|null|undefined} birthDate
 * @returns {number}
 */
export function intervalExcludeAboveHours(ymd, birthDate) {
  const cutoff = septemberCutoff(birthDate)
  if (cutoff && String(ymd).slice(0, 10) < cutoff) {
    return INTERVAL_EXCLUDE_ABOVE_HOURS_THROUGH_AUG
  }
  return INTERVAL_EXCLUDE_ABOVE_HOURS
}

function round1(n) {
  return Math.round(n * 10) / 10
}

/**
 * @param {string[]} timestamps 升序时间戳
 * @param {string[]} labels YYYY-MM-DD 图表日期
 * @param {{ birthDate?: string|null }} [opts]
 * @returns {{ data: object[], summary: object|null }}
 */
export function buildFeedingIntervalSeries(timestamps, labels, opts = {}) {
  const birthDate = opts.birthDate || null
  const labelSet = new Set(labels)
  const byDay = Object.fromEntries(labels.map((d) => [d, []]))
  let excludedLong = 0

  for (let i = 1; i < timestamps.length; i++) {
    const prev = new Date(String(timestamps[i - 1]).replace(' ', 'T'))
    const cur = new Date(String(timestamps[i]).replace(' ', 'T'))
    if (Number.isNaN(prev.getTime()) || Number.isNaN(cur.getTime())) continue
    const hours = (cur - prev) / 3600000
    if (!(hours > 0)) continue
    const day = String(timestamps[i]).slice(0, 10)
    const excludeAbove = intervalExcludeAboveHours(day, birthDate)
    if (hours > excludeAbove) {
      excludedLong += 1
      continue
    }
    if (!labelSet.has(day) || !byDay[day]) continue
    byDay[day].push(hours)
  }

  const allForMax = []
  const allForAvg = []
  const data = labels.map((d) => {
    const gaps = byDay[d] || []
    const forAvg = gaps.filter((g) => g <= INTERVAL_AVG_INCLUDE_MAX_HOURS)
    for (const g of gaps) allForMax.push(g)
    for (const g of forAvg) allForAvg.push(g)
    const avgHours = forAvg.length
      ? round1(forAvg.reduce((s, x) => s + x, 0) / forAvg.length)
      : null
    const maxHours = gaps.length ? round1(Math.max(...gaps)) : null
    return {
      date: d,
      label: `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`,
      avgHours,
      maxHours,
      intervalCount: gaps.length,
      avgSampleCount: forAvg.length,
    }
  })

  if (!allForMax.length) {
    return {
      data,
      summary: excludedLong
        ? {
            avgHours: null,
            minHours: null,
            maxHours: null,
            avgFeedsPerDay: 0,
            intervalCount: 0,
            excludedLongCount: excludedLong,
          }
        : null,
    }
  }

  const feedDays = data.filter((d) => d.intervalCount > 0).length
  const feedCount = timestamps.filter((t) => labelSet.has(String(t).slice(0, 10))).length

  return {
    data,
    summary: {
      avgHours: allForAvg.length
        ? round1(allForAvg.reduce((s, x) => s + x, 0) / allForAvg.length)
        : null,
      minHours: round1(Math.min(...allForMax)),
      maxHours: round1(Math.max(...allForMax)),
      avgFeedsPerDay: feedDays ? round1(feedCount / Math.max(1, labels.length)) : 0,
      intervalCount: allForMax.length,
      avgSampleCount: allForAvg.length,
      excludedLongCount: excludedLong,
    },
  }
}
