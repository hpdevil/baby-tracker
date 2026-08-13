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

/**
 * 每个计划只返回一个「最近相关」时段：
 * 优先未完成的逾期槽；否则下一个未完成；若全部已服则返回最近一个已服。
 */
export function pickNearestSlot(items, now = dayjs()) {
  const pending = items.filter((i) => !i.done)
  const overdue = pending.filter((i) => {
    const [h, m] = String(i.time || '').split(':').map(Number)
    if (Number.isNaN(h) || Number.isNaN(m)) return false
    const due = now.hour(h).minute(m).second(0)
    return !now.isBefore(due)
  })
  if (overdue.length) {
    overdue.sort((a, b) => String(b.time).localeCompare(String(a.time)))
    return { ...overdue[0], overdue: true }
  }
  const upcoming = pending
    .filter((i) => {
      const [h, m] = String(i.time || '').split(':').map(Number)
      if (Number.isNaN(h) || Number.isNaN(m)) return false
      const due = now.hour(h).minute(m).second(0)
      return now.isBefore(due)
    })
    .sort((a, b) => String(a.time).localeCompare(String(b.time)))
  if (upcoming.length) return { ...upcoming[0], overdue: false }
  if (items.length) {
    const last = [...items].sort((a, b) => String(b.time).localeCompare(String(a.time)))[0]
    return { ...last, overdue: false }
  }
  return null
}

export const FREQ_LABELS = {
  daily: '每天',
  every_other_day: '隔天',
  weekly: '每周',
  interval_days: '每隔几天',
}
