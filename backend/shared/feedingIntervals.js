/**
 * 喂奶间隔统计（纯函数）
 * 间隔归属：后一顿所在日；用于日均 / 当日最长。
 */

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

  for (let i = 1; i < timestamps.length; i++) {
    const prev = new Date(String(timestamps[i - 1]).replace(' ', 'T'))
    const cur = new Date(String(timestamps[i]).replace(' ', 'T'))
    if (Number.isNaN(prev.getTime()) || Number.isNaN(cur.getTime())) continue
    const hours = (cur - prev) / 3600000
    if (!(hours > 0) || hours > 24) continue
    const day = String(timestamps[i]).slice(0, 10)
    if (!labelSet.has(day) || !byDay[day]) continue
    byDay[day].push(hours)
  }

  const all = []
  const data = labels.map((d) => {
    const gaps = byDay[d] || []
    for (const g of gaps) all.push(g)
    const avgHours = gaps.length ? round1(gaps.reduce((s, x) => s + x, 0) / gaps.length) : null
    const maxHours = gaps.length ? round1(Math.max(...gaps)) : null
    return {
      date: d,
      label: `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`,
      avgHours,
      maxHours,
      intervalCount: gaps.length,
    }
  })

  if (!all.length) {
    return { data, summary: null }
  }

  const feedDays = data.filter((d) => d.intervalCount > 0).length
  const feedCount = timestamps.filter((t) => labelSet.has(String(t).slice(0, 10))).length

  return {
    data,
    summary: {
      avgHours: round1(all.reduce((s, x) => s + x, 0) / all.length),
      minHours: round1(Math.min(...all)),
      maxHours: round1(Math.max(...all)),
      avgFeedsPerDay: feedDays ? round1(feedCount / Math.max(1, labels.length)) : 0,
      intervalCount: all.length,
    },
  }
}
