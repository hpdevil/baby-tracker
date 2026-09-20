/**
 * 喂奶间隔统计（纯函数）
 * 间隔归属：后一顿所在日；用于日均 / 当日最长。
 *
 * 过长间隔多半是漏记或记录刚起步不完整：
 * - > EXCLUDE_ABOVE_HOURS：完全不参与统计
 * - > AVG_INCLUDE_MAX_HOURS：不进日均（多为夜觉），仍可进「当日最长」
 */

/** 超过此时长视为记录不全，剔除 */
export const INTERVAL_EXCLUDE_ABOVE_HOURS = 12
/** 日均只统计不超过此时长的间隔（过夜拉长不拉高均值） */
export const INTERVAL_AVG_INCLUDE_MAX_HOURS = 6

function round1(n) {
  return Math.round(n * 10) / 10
}

/**
 * @param {string[]} timestamps 升序时间戳
 * @param {string[]} labels YYYY-MM-DD 图表日期
 * @returns {{ data: object[], summary: object|null }}
 */
export function buildFeedingIntervalSeries(timestamps, labels) {
  const labelSet = new Set(labels)
  const byDay = Object.fromEntries(labels.map((d) => [d, []]))
  let excludedLong = 0

  for (let i = 1; i < timestamps.length; i++) {
    const prev = new Date(String(timestamps[i - 1]).replace(' ', 'T'))
    const cur = new Date(String(timestamps[i]).replace(' ', 'T'))
    if (Number.isNaN(prev.getTime()) || Number.isNaN(cur.getTime())) continue
    const hours = (cur - prev) / 3600000
    if (!(hours > 0)) continue
    if (hours > INTERVAL_EXCLUDE_ABOVE_HOURS) {
      excludedLong += 1
      continue
    }
    const day = String(timestamps[i]).slice(0, 10)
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
