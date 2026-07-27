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

/** 每日配方奶总量参考 ml/kg/天（AAP/WHO 弹性按需，约 120-150） */
export function getFeedingRef(ageDays) {
  if (ageDays <= 7) return { minMlPerDay: 400, maxMlPerDay: 600, feedsPerDay: '8-12次', perFeed: '30-60ml/次', interval: '2-3小时' }
  if (ageDays <= 28) return { minMlPerDay: 500, maxMlPerDay: 750, feedsPerDay: '6-10次', perFeed: '90-120ml/次', interval: '2.5-3.5小时' }
  if (ageDays <= 90) return { minMlPerDay: 600, maxMlPerDay: 900, feedsPerDay: '6-8次', perFeed: '120-150ml/次', interval: '2.5-4小时' }
  return { minMlPerDay: 700, maxMlPerDay: 1000, feedsPerDay: '5-7次', perFeed: '150-180ml/次', interval: '3-4小时' }
}

/** 每日总睡眠分钟参考（AAP / NSF） */
export function getSleepRef(ageDays) {
  if (ageDays <= 90) return { minMinutes: 14 * 60, maxMinutes: 17 * 60, totalHours: '14-17小时', position: '仰卧最安全', wakeWindow: '45-90分钟' }
  if (ageDays <= 180) return { minMinutes: 12 * 60, maxMinutes: 16 * 60, totalHours: '12-16小时', position: '仰卧最安全', wakeWindow: '1-2小时' }
  return { minMinutes: 12 * 60, maxMinutes: 15 * 60, totalHours: '12-15小时', position: '仰卧最安全', wakeWindow: '2-3小时' }
}

/** 体温参考（腋温，中国儿科常用） */
export const TEMP_REF = {
  normalMin: 36.0,
  normalMax: 37.2,
  lowFever: 37.3,
  fever: 38.0,
  source: '腋温参考 · 中国儿科实践',
}
