import dayjs from 'dayjs'

/**
 * frequency:
 *   daily            — 每天
 *   every_other_day  — 隔天（按 startDate 起隔日）
 *   weekly           — 每周指定星期（weekdays: 1=周一 … 7=周日）
 *   interval_days    — 每 N 天（interval + startDate）
 *
 * frequency_params JSON 示例:
 *   {} | { startDate } | { weekdays: [1,3,5] } | { interval: 3, startDate }
 */

export function parseTimes(raw) {
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!Array.isArray(arr)) return []
    return arr.map(String).filter((t) => /^\d{1,2}:\d{2}$/.test(t))
  } catch {
    return []
  }
}

export function parseFreqParams(raw) {
  try {
    const obj = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {}
  } catch {
    return {}
  }
}

export function normalizeFrequency(raw) {
  const f = String(raw || 'daily')
  if (['daily', 'every_other_day', 'weekly', 'interval_days'].includes(f)) return f
  return 'daily'
}

export function serializePlan(p) {
  return {
    ...p,
    times: parseTimes(p.times_json),
    frequency: normalizeFrequency(p.frequency),
    frequencyParams: parseFreqParams(p.frequency_params),
    notes: p.notes || null,
    active: !!p.active,
  }
}

/** 计划在指定日期是否需要服用 */
export function isPlanActiveOnDay(plan, day) {
  const freq = normalizeFrequency(plan.frequency)
  const params = parseFreqParams(plan.frequency_params)
  const d = dayjs(day).startOf('day')

  if (freq === 'daily') return true

  if (freq === 'every_other_day') {
    const start = dayjs(params.startDate || plan.created_at || day).startOf('day')
    const diff = d.diff(start, 'day')
    return diff >= 0 && diff % 2 === 0
  }

  if (freq === 'weekly') {
    const weekdays = Array.isArray(params.weekdays)
      ? params.weekdays.map(Number).filter((n) => n >= 1 && n <= 7)
      : []
    if (!weekdays.length) return false
    // dayjs: 0=周日 → 转为 7；1–6 为周一至周六
    const dow = d.day() === 0 ? 7 : d.day()
    return weekdays.includes(dow)
  }

  if (freq === 'interval_days') {
    const interval = Math.max(1, parseInt(params.interval, 10) || 2)
    const start = dayjs(params.startDate || plan.created_at || day).startOf('day')
    const diff = d.diff(start, 'day')
    return diff >= 0 && diff % interval === 0
  }

  return true
}

export const FREQ_LABELS = {
  daily: '每天',
  every_other_day: '隔天',
  weekly: '每周',
  interval_days: '每隔几天',
}
