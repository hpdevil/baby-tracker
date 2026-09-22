/**
 * 转奶 P3「母乳顿」：由 feeding_records 亲喂汇总（纯函数，便于自测）。
 */

import { feedingVolumeMl } from './breastMilkEstimate.js'

function ageDaysOn(birthDate, ymd) {
  if (!birthDate || !ymd) return 0
  const a = new Date(`${String(birthDate).slice(0, 10)}T00:00:00`)
  const b = new Date(`${String(ymd).slice(0, 10)}T00:00:00`)
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 0
  return Math.max(0, Math.round((b - a) / 86400000))
}

/**
 * @param {Array<{ timestamp: string, type?: string, amount?: number|null, duration?: number|null }>} records
 * @param {string|null|undefined} birthDate
 * @returns {{ date: string, feeds: number, ml: number|null, estimated: boolean, fromFeeding: true }[]}
 */
export function buildBreastDaysFromFeedings(records, birthDate) {
  const byDate = new Map()
  for (const r of records || []) {
    if (r?.type && r.type !== 'breast_milk') continue
    const date = String(r.timestamp || '').slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    const age = ageDaysOn(birthDate, date)
    const { ml, estimated } = feedingVolumeMl(r, age)
    const cur = byDate.get(date) || {
      date,
      feeds: 0,
      ml: 0,
      estimated: false,
      fromFeeding: true,
    }
    cur.feeds += 1
    cur.ml += ml || 0
    if (estimated) cur.estimated = true
    byDate.set(date, cur)
  }

  return [...byDate.values()]
    .map((d) => ({
      ...d,
      ml: d.ml > 0 ? Math.round(d.ml) : null,
    }))
    .sort((a, b) => (a.date < b.date ? 1 : -1))
}

/**
 * 亲喂汇总优先；无亲喂的日子保留旧的手动 breast_day。
 * @param {ReturnType<typeof buildBreastDaysFromFeedings>} fromFeeding
 * @param {{ date: string, feeds: number, ml: number|null }[]} fromEvents
 */
export function mergeBreastDays(fromFeeding, fromEvents) {
  const map = new Map()
  for (const e of fromEvents || []) {
    if (!e?.date) continue
    map.set(e.date, {
      date: e.date,
      feeds: Number(e.feeds) || 0,
      ml: e.ml == null ? null : Number(e.ml),
      estimated: false,
      fromFeeding: false,
    })
  }
  for (const f of fromFeeding || []) {
    map.set(f.date, f)
  }
  return [...map.values()].sort((a, b) => (a.date < b.date ? 1 : -1))
}
