/** 权威参考数据 — WHO / AAP / 中国新生儿保健规范（简化） */

export const WHO_BOY_WEIGHT = [
  { month: 0, p3: 2.5, p50: 3.3, p97: 4.4 },
  { month: 1, p3: 3.4, p50: 4.5, p97: 5.8 },
  { month: 2, p3: 4.3, p50: 5.6, p97: 7.1 },
  { month: 3, p3: 5.0, p50: 6.4, p97: 8.0 },
  { month: 4, p3: 5.6, p50: 7.0, p97: 8.7 },
  { month: 5, p3: 6.0, p50: 7.5, p97: 9.3 },
  { month: 6, p3: 6.4, p50: 7.9, p97: 9.8 },
]

export const WHO_BOY_HEIGHT = [
  { month: 0, p3: 46.1, p50: 49.9, p97: 53.7 },
  { month: 1, p3: 50.8, p50: 54.7, p97: 58.6 },
  { month: 2, p3: 54.4, p50: 58.4, p97: 62.4 },
  { month: 3, p3: 57.3, p50: 61.4, p97: 65.5 },
  { month: 4, p3: 59.7, p50: 63.9, p97: 68.0 },
  { month: 5, p3: 61.7, p50: 65.9, p97: 70.1 },
  { month: 6, p3: 63.3, p50: 67.6, p97: 71.9 },
]

/** WHO 女婴体重-年龄（kg，P3/P50/P97） */
export const WHO_GIRL_WEIGHT = [
  { month: 0, p3: 2.4, p50: 3.2, p97: 4.2 },
  { month: 1, p3: 3.2, p50: 4.2, p97: 5.5 },
  { month: 2, p3: 3.9, p50: 5.1, p97: 6.6 },
  { month: 3, p3: 4.5, p50: 5.8, p97: 7.5 },
  { month: 4, p3: 5.0, p50: 6.4, p97: 8.2 },
  { month: 5, p3: 5.4, p50: 6.9, p97: 8.8 },
  { month: 6, p3: 5.7, p50: 7.3, p97: 9.3 },
]

/** WHO 女婴身长-年龄（cm，P3/P50/P97） */
export const WHO_GIRL_HEIGHT = [
  { month: 0, p3: 45.4, p50: 49.1, p97: 52.9 },
  { month: 1, p3: 49.8, p50: 53.7, p97: 57.6 },
  { month: 2, p3: 53.0, p50: 57.1, p97: 61.1 },
  { month: 3, p3: 55.6, p50: 59.8, p97: 64.0 },
  { month: 4, p3: 57.8, p50: 62.1, p97: 66.4 },
  { month: 5, p3: 59.6, p50: 64.0, p97: 68.5 },
  { month: 6, p3: 61.2, p50: 65.7, p97: 70.3 },
]

export function normalizeGender(gender) {
  return gender === 'girl' ? 'girl' : 'boy'
}

export function getGrowthReference(gender) {
  const g = normalizeGender(gender)
  if (g === 'girl') {
    return { gender: g, label: '女孩', weight: WHO_GIRL_WEIGHT, height: WHO_GIRL_HEIGHT }
  }
  return { gender: g, label: '男孩', weight: WHO_BOY_WEIGHT, height: WHO_BOY_HEIGHT }
}

/** 每日配方奶总量参考 ml/kg/天（AAP/WHO 弹性按需，约 120-150） */
export function getFeedingRef(ageDays) {
  if (ageDays <= 7) {
    return {
      minMlPerDay: 400,
      maxMlPerDay: 600,
      feedsPerDay: '8-12次',
      perFeed: '30-60ml/次',
      interval: '2-3小时',
      intervalMinHours: 2,
      intervalMaxHours: 3,
    }
  }
  if (ageDays <= 28) {
    return {
      minMlPerDay: 500,
      maxMlPerDay: 750,
      feedsPerDay: '6-10次',
      perFeed: '90-120ml/次',
      interval: '2.5-3.5小时',
      intervalMinHours: 2.5,
      intervalMaxHours: 3.5,
    }
  }
  if (ageDays <= 90) {
    return {
      minMlPerDay: 600,
      maxMlPerDay: 900,
      feedsPerDay: '6-8次',
      perFeed: '120-150ml/次',
      interval: '2.5-4小时',
      intervalMinHours: 2.5,
      intervalMaxHours: 4,
    }
  }
  return {
    minMlPerDay: 700,
    maxMlPerDay: 1000,
    feedsPerDay: '5-7次',
    perFeed: '150-180ml/次',
    interval: '3-4小时',
    intervalMinHours: 3,
    intervalMaxHours: 4,
  }
}

/** ml/kg/天参考带（奶量与性别无关） */
export function getMlPerKgBand(ageDays) {
  const d = Math.max(0, Number(ageDays) || 0)
  if (d <= 7) return { min: 100, max: 150 }
  if (d <= 90) return { min: 120, max: 150 }
  return { min: 100, max: 130 }
}

/** 体重超过该天数未更新则不再用于奶量中位 */
export function weightStaleAfterDays(ageDays) {
  return Math.max(0, Number(ageDays) || 0) <= 90 ? 7 : 14
}

function localYmd(d = new Date()) {
  const x = d instanceof Date ? d : new Date(d)
  const y = x.getFullYear()
  const m = String(x.getMonth() + 1).padStart(2, '0')
  const day = String(x.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function daysBetweenYmd(fromYmd, toYmd) {
  if (!fromYmd || !toYmd) return null
  const a = new Date(`${String(fromYmd).slice(0, 10)}T00:00:00`)
  const b = new Date(`${String(toYmd).slice(0, 10)}T00:00:00`)
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null
  return Math.round((b.getTime() - a.getTime()) / 86400000)
}

/** 日喂养目标中位数：近期体重优先，过旧或无体重则日龄区间 */
export function resolveDailyFeedTarget(ageDays, weightKg, options = {}) {
  const ref = getFeedingRef(ageDays)
  const ageMedian = Math.round((ref.minMlPerDay + ref.maxMlPerDay) / 2)
  const w = Number(weightKg)
  const asOf = options.asOfDate || localYmd()
  const weightAgeDays = daysBetweenYmd(options.weightDate, asOf)
  const staleAfter = weightStaleAfterDays(ageDays)
  const weightOk = Number.isFinite(w) && w > 0
  const weightStale = weightOk && weightAgeDays != null && weightAgeDays > staleAfter

  if (!weightOk || weightStale) {
    return {
      median: ageMedian,
      source: weightStale ? 'age_stale' : 'age',
      min: ref.minMlPerDay,
      max: ref.maxMlPerDay,
      weightKg: null,
      staleWeightKg: weightStale ? w : null,
      weightAgeDays: weightAgeDays != null && weightAgeDays >= 0 ? weightAgeDays : null,
      staleAfterDays: staleAfter,
    }
  }
  const band = getMlPerKgBand(ageDays)
  const min = Math.round(w * band.min)
  const max = Math.round(w * band.max)
  return {
    median: Math.round((min + max) / 2),
    source: 'weight',
    min,
    max,
    weightKg: w,
    staleWeightKg: null,
    weightAgeDays: weightAgeDays != null && weightAgeDays >= 0 ? weightAgeDays : 0,
    staleAfterDays: staleAfter,
  }
}

/**
 * 每日总睡眠分钟参考（含小睡）— AAP Safe Sleep / NSF duration bands（简化家用）。
 * 0–3月 14–17h；4–12月 12–16h；1–2岁 11–14h；≥3岁 10–13h。
 */
export function getSleepRef(ageDays) {
  const d = Math.max(0, Number(ageDays) || 0)
  if (d <= 90) {
    return { minMinutes: 14 * 60, maxMinutes: 17 * 60, totalHours: '14-17小时', position: '仰卧最安全', wakeWindow: '45-90分钟' }
  }
  if (d <= 365) {
    return { minMinutes: 12 * 60, maxMinutes: 16 * 60, totalHours: '12-16小时', position: '仰卧最安全', wakeWindow: '1-2小时' }
  }
  if (d <= 730) {
    return { minMinutes: 11 * 60, maxMinutes: 14 * 60, totalHours: '11-14小时', position: '仰卧最安全', wakeWindow: '2-3小时' }
  }
  return { minMinutes: 10 * 60, maxMinutes: 13 * 60, totalHours: '10-13小时', position: '仰卧最安全', wakeWindow: '2-3小时' }
}

/** 体温参考（腋温，中国儿科常用） */
export const TEMP_REF = {
  normalMin: 36.0,
  normalMax: 37.2,
  lowFever: 37.3,
  fever: 38.0,
  source: '腋温参考 · 中国儿科实践',
}
