/**
 * Client-side fallback when GET /medicine/plans/today returns empty
 * but GET /medicine/plans still has active plans (stale/partial backend).
 * Mirrors backend medicinePlanFreq day + nearest-slot rules (no check-in lookup).
 */

function parseTimes(raw) {
  let arr = raw
  if (typeof arr === 'string') {
    try {
      arr = JSON.parse(arr)
    } catch {
      arr = String(raw).split(/[,，\s]+/)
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
}

function weekdaysOf(plan) {
  const raw = plan.frequencyParams?.weekdays ?? plan.frequency_params?.weekdays
  if (!Array.isArray(raw) || !raw.length) return [1, 2, 3, 4, 5, 6, 7]
  return [...new Set(raw.map(Number).filter((n) => n >= 1 && n <= 7))]
}

function isActiveOnToday(plan, now = new Date()) {
  const freq = String(plan.frequency || 'daily')
  if (freq === 'daily' || !freq) return true

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const dayIndex = (d) => {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
    return Math.round((startOfToday - x) / 86400000)
  }

  if (freq === 'weekly') {
    const dow = now.getDay() === 0 ? 7 : now.getDay()
    return weekdaysOf(plan).includes(dow)
  }

  if (freq === 'every_other_day') {
    const startRaw = plan.frequencyParams?.startDate || plan.created_at
    const start = startRaw ? new Date(startRaw) : startOfToday
    if (Number.isNaN(start.getTime())) return true
    const diff = dayIndex(start)
    return diff >= 0 && diff % 2 === 0
  }

  if (freq === 'interval_days') {
    const interval = Math.max(1, parseInt(plan.frequencyParams?.interval, 10) || 2)
    const startRaw = plan.frequencyParams?.startDate || plan.created_at
    const start = startRaw ? new Date(startRaw) : startOfToday
    if (Number.isNaN(start.getTime())) return true
    const diff = dayIndex(start)
    return diff >= 0 && diff % interval === 0
  }

  return true
}

function pickNearestSlot(slots, now = new Date()) {
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const toMin = (t) => {
    const [h, m] = String(t.time || '').split(':').map(Number)
    if (Number.isNaN(h) || Number.isNaN(m)) return null
    return h * 60 + m
  }

  const pending = slots.filter((s) => !s.done)
  const overdue = pending
    .map((s) => ({ s, min: toMin(s) }))
    .filter((x) => x.min != null && x.min <= nowMin)
    .sort((a, b) => b.min - a.min)
  if (overdue.length) return { ...overdue[0].s, overdue: true }

  const upcoming = pending
    .map((s) => ({ s, min: toMin(s) }))
    .filter((x) => x.min != null && x.min > nowMin)
    .sort((a, b) => a.min - b.min)
  if (upcoming.length) return { ...upcoming[0].s, overdue: false }

  if (slots.length) {
    const last = [...slots].sort((a, b) => String(b.time).localeCompare(String(a.time)))[0]
    return { ...last, overdue: false }
  }
  return null
}

/** Build nearest-slot chips from active plans (check-ins unknown → all pending). */
export function buildTodayItemsFromPlans(plans, now = new Date()) {
  const active = (plans || []).filter((p) => p && (p.active === true || p.active === 1))
  const items = []
  for (const p of active) {
    if (!isActiveOnToday(p, now)) continue
    const times = parseTimes(p.times?.length ? p.times : p.times_json)
    if (!times.length) continue
    const slots = times.map((t) => ({
      planId: Number(p.id),
      name: p.name,
      category: p.category,
      dose: p.dose || null,
      notes: p.notes || null,
      time: t,
      done: false,
    }))
    const nearest = pickNearestSlot(slots, now)
    if (nearest) items.push(nearest)
  }
  items.sort((a, b) => String(a.time).localeCompare(String(b.time)))
  return { items, activePlanCount: active.length, applicableCount: items.length }
}
