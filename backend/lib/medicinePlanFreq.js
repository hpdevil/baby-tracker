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
    let arr = typeof raw === 'string' ? JSON.parse(raw) : raw
    // 兼容二次 JSON 编码或逗号分隔字符串
    if (typeof arr === 'string') {
      const s = arr.trim()
      try {
        arr = JSON.parse(s)
      } catch {
        arr = s.split(/[,，\s]+/)
      }
    }
    if (!Array.isArray(arr)) return []
    return arr
      .map((t) => String(t).trim().replace(/：/g, ':'))
      .map((t) => {
        const m = t.match(/^(\d{1,2}):(\d{2})$/)
        if (!m) return null
        return `${String(Number(m[1])).padStart(2, '0')}:${m[2]}`
      })
      .filter(Boolean)
  } catch {
    return []
  }
}

export function parseFreqParams(raw) {
  try {
    let obj = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw
    if (typeof obj === 'string') {
      try {
        obj = JSON.parse(obj)
      } catch {
        return {}
      }
    }
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {}
  } catch {
    return {}
  }
}

/** 归一化 weekdays：支持 number[] / string[] / "1,2,3"；非法或空则返回 [] */
export function normalizeWeekdays(raw) {
  let list = raw
  if (typeof list === 'string') {
    list = list.split(/[,，\s]+/).filter(Boolean)
  }
  if (!Array.isArray(list)) return []
  return [...new Set(list.map(Number).filter((n) => n >= 1 && n <= 7))].sort((a, b) => a - b)
}

export function normalizeFrequency(raw) {
  const f = String(raw || 'daily')
  if (['daily', 'every_other_day', 'weekly', 'interval_days'].includes(f)) return f
  return 'daily'
}

export function serializePlan(p) {
  return {
    ...p,
    id: Number(p.id),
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
    let weekdays = normalizeWeekdays(params.weekdays)
    // 空 weekdays 视为每天（避免脏数据导致首页整条消失）
    if (!weekdays.length) weekdays = [1, 2, 3, 4, 5, 6, 7]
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
