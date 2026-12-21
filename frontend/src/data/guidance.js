/** 权威育儿参考 — WHO / AAP / 中国新生儿保健实践（简化供家庭参考） */

export const TEMP_REF = {
  normalMin: 36.0,
  normalMax: 37.2,
  lowFever: 37.3,
  fever: 38.0,
  source: '腋温 · 中国儿科常用标准',
}

export const SLEEP_POSITIONS = {
  supine: '仰卧',
  side: '侧卧',
  prone: '俯卧',
}

export function getFeedingGuidance(ageDays) {
  if (ageDays <= 7) {
    return {
      hint: '8-12次/天 · 30-60ml/次',
      detail: '新生儿胃容量小，按需喂养。母乳 2-3 小时一次，配方奶起步约 30-60ml/次（AAP）。',
      interval: '2-3小时',
      intervalMinHours: 2,
      intervalMaxHours: 3,
      feedsPerDay: '8-12次',
      perFeed: '30-60ml',
      dailyMlMin: 400,
      dailyMlMax: 600,
    }
  }
  if (ageDays <= 28) {
    return {
      hint: '6-10次/天 · 约 120ml/kg/天',
      detail: '配方奶总量约 120-150ml/kg/天，每次 90-120ml。观察饥饿信号，不必严格定时（WHO 弹性按需）。',
      interval: '2.5-3.5小时',
      intervalMinHours: 2.5,
      intervalMaxHours: 3.5,
      feedsPerDay: '6-10次',
      perFeed: '90-120ml',
      dailyMlMin: 500,
      dailyMlMax: 750,
    }
  }
  if (ageDays <= 90) {
    return {
      hint: '6-8次/天 · 120-150ml/次',
      detail: '配方奶间隔约 2.5-4 小时，母乳可更频。每日总量因体重而异，以体重增长和尿量为参考。',
      interval: '2.5-4小时',
      intervalMinHours: 2.5,
      intervalMaxHours: 4,
      feedsPerDay: '6-8次',
      perFeed: '120-150ml',
      dailyMlMin: 600,
      dailyMlMax: 900,
    }
  }
  return {
    hint: '5-7次/天 · 150-180ml/次',
    detail: '3 月龄后喂奶间隔可逐渐延长，仍以按需为主，关注体重曲线是否在 WHO 合理范围。',
    interval: '3-4小时',
    intervalMinHours: 3,
    intervalMaxHours: 4,
    feedsPerDay: '5-7次',
    perFeed: '150-180ml',
    dailyMlMin: 700,
    dailyMlMax: 1000,
  }
}

/** 配方奶 ml/kg/天参考带（与性别无关；性别用于 WHO 生长曲线） */
export function getMlPerKgBand(ageDays) {
  const d = Math.max(0, Number(ageDays) || 0)
  if (d <= 7) return { min: 100, max: 150 }
  if (d <= 90) return { min: 120, max: 150 }
  return { min: 100, max: 130 }
}

/** 体重超过该天数未更新则不再用于奶量中位（避免滞后） */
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

/**
 * 日喂养目标中位数。
 * 有近期体重：体重 × ml/kg 中位；无体重或体重过旧：用日龄区间中位。
 * @param {number} ageDays
 * @param {number|null|undefined} weightKg
 * @param {{ weightDate?: string|null, asOfDate?: string|null }} [options]
 */
export function resolveDailyFeedTarget(ageDays, weightKg, options = {}) {
  const g = getFeedingGuidance(ageDays)
  const ageMedian = Math.round((g.dailyMlMin + g.dailyMlMax) / 2)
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
      min: g.dailyMlMin,
      max: g.dailyMlMax,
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

/** 辅食起步短说明（家庭参考，满 6 月前后） */
export function getSolidGuidance(ageDays) {
  const d = Math.max(0, Number(ageDays) || 0)
  if (d < 180) {
    return {
      hint: '满 6 月前后再开始',
      detail:
        '世界卫生组织建议约满 6 个月、能坐稳并有兴趣时再加辅食。在此之前以奶为主。准备期可先了解铁强化米粉、一次一种、观察 2～3 天。',
      points: [
        '现在仍以奶为主',
        '能独坐、对食物感兴趣后再开始',
        '第一次只加一种，看大便和皮疹',
        '蜂蜜、整颗坚果、未煮熟的蛋先不要给',
      ],
    }
  }
  return {
    hint: '一次一种 · 从泥到碎',
    detail:
      '先加铁强化米粉或肉泥等含铁食物，质地从细泥到碎、再到手指食物。每次只引入一种新食物，观察约 2～3 天。奶仍是主要营养来源。出现明显皮疹、呕吐或精神差要停并咨询医生。',
    points: [
      '优先含铁食物（强化米粉、肉泥）',
      '一次只试一种新食物',
      '无异常再加下一种',
      '奶量不要一下子停掉',
      '1 岁前不给蜂蜜；整颗坚果、硬块食物容易呛到',
    ],
  }
}

/** 与 backend getSleepRef / recommendedSleepMinutesByAgeDays 对齐（AAP/NSF 24h 含小睡） */
export function getSleepGuidance(ageDays) {
  const d = Math.max(0, Number(ageDays) || 0)
  if (d <= 90) {
    return {
      hint: '全天 14-17h · 仰卧最安全',
      detail: 'AAP 建议仰卧睡、硬质床垫、同房不同床。清醒间隔约 45-90 分钟，勿过度叫醒喂奶。',
      totalHours: '14-17小时',
      position: '仰卧（AAP 推荐）',
      wakeWindow: '45-90分钟',
      dailyMin: 14 * 60,
      dailyMax: 17 * 60,
    }
  }
  if (d <= 365) {
    return {
      hint: '全天 12-16h · 夜间渐长',
      detail: '4–12 月龄夜间睡眠逐渐延长，白天 2–3 个小睡。持续仰卧至约 1 岁，避免柔软被褥和过热。',
      totalHours: '12-16小时',
      position: '仰卧（AAP 推荐）',
      wakeWindow: '1-2小时',
      dailyMin: 12 * 60,
      dailyMax: 16 * 60,
    }
  }
  if (d <= 730) {
    return {
      hint: '全天 11-14h',
      detail: '1–2 岁建议建立规律作息与睡前仪式；白天通常 1–2 个小睡（NSF/AAP 时长参考）。',
      totalHours: '11-14小时',
      position: '仰卧或侧卧均可',
      wakeWindow: '2-3小时',
      dailyMin: 11 * 60,
      dailyMax: 14 * 60,
    }
  }
  return {
    hint: '全天 10-13h',
    detail: '学龄前儿童以夜间睡眠为主，可保留一次小睡；关注规律作息即可。',
    totalHours: '10-13小时',
    position: '舒适安全即可',
    wakeWindow: '2-3小时',
    dailyMin: 10 * 60,
    dailyMax: 13 * 60,
  }
}

export function getTempGuidance() {
  return {
    hint: '腋温 36.0-37.2°C 正常',
    detail: '≥38.0°C 为发热，3 月龄以下发热建议及时就医。测量前擦干腋下，夹紧 5 分钟。',
    normal: '36.0-37.2°C',
    fever: '≥38.0°C',
  }
}

export function getDiaperGuidance(ageDays) {
  if (ageDays <= 28) {
    return { hint: '大便 3-4次/天属常见', detail: '新生儿大便次数多、稀糊状正常。若便稀如水、带血或精神差需就医。' }
  }
  return { hint: '大便 1-3次/天', detail: '随月龄增加次数减少。母乳喂养儿大便通常偏稀、金黄。' }
}

/** 生长曲线怎么读（参考页卡片） */
export function getGrowthGuidance(ageDays) {
  const months = Math.max(0, Math.floor((Number(ageDays) || 0) / 30.4375))
  return {
    hint: `当前约 ${months} 月龄 · 看趋势比看单次`,
    detail:
      'WHO 儿童生长标准用 P3 / P50 / P97 描述同月龄分布。自家曲线大致沿某一百分位走行即可；短期波动常见。统计页可对照体重、身长。',
    bullets: [
      'P50：同月龄中间水平',
      'P3–P97：多数健康孩子大致落在此带',
      '关注走势，单次称重别过度解读',
    ],
    source: 'WHO 儿童生长标准',
  }
}

export function getCatchupGuidance() {
  return {
    hint: '漏打一般补未完成剂次即可',
    detail: '未按推荐年龄完成时，应尽早补种、尽快完成全程；通常只需补未完成剂次，无需从头再打一遍。',
    bullets: [
      '优先完成国家免疫规划疫苗',
      '只补缺少的剂次，不重开全程',
      '具体间隔与禁忌以接种门诊为准',
    ],
    source: '国家免疫规划 2026 · 补种通用原则',
  }
}

export function getShotDayGuidance() {
  return {
    hint: '身体不适可暂缓，打完留观',
    detail: '发热或急性生病时通常暂缓接种；接种后按门诊要求留观。当晚可能有低热或局部红肿，持续异常请就医。',
    bullets: [
      '带好接种本与既往过敏史说明',
      '打完按要求留观（常见约 30 分钟）',
      '回家多喝水，观察精神与体温',
    ],
    source: '预防接种常见告知（家庭摘要）',
  }
}

export function tempStatus(value) {
  if (value == null) return null
  if (value >= TEMP_REF.fever) return { level: 'alert', label: '发热', color: 'alert' }
  if (value >= TEMP_REF.lowFever) return { level: 'warn', label: '低热', color: 'warn' }
  return { level: 'safe', label: '正常', color: 'safe' }
}

export function compareFeedingToday(totalMl, ageDays) {
  const g = getFeedingGuidance(ageDays)
  if (!totalMl) return { text: `参考 ${g.dailyMlMin}-${g.dailyMlMax}ml/天`, level: 'neutral' }
  if (totalMl < g.dailyMlMin * 0.7) return { text: '今日偏少，留意饥饿信号', level: 'warn' }
  if (totalMl > g.dailyMlMax * 1.3) return { text: '今日偏多，结合体重判断', level: 'warn' }
  return { text: '今日量在参考范围内', level: 'safe' }
}

export function compareSleepToday(minutes, ageDays) {
  const g = getSleepGuidance(ageDays)
  if (!minutes) return { text: `参考 ${g.totalHours}/天`, level: 'neutral' }
  if (minutes < g.dailyMin * 0.7) return { text: '今日睡眠偏少', level: 'warn' }
  if (minutes > g.dailyMax * 1.2) return { text: '今日睡眠充足', level: 'safe' }
  return { text: '今日睡眠在参考范围', level: 'safe' }
}
