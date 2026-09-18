/** @typedef {'breast_milk'|'formula'|'pumped_milk'|'hydrolyzed_formula'} FeedingType */
/** @typedef {'hk'|'cn'|'mix'} FormulaRegion */

export const FEEDING_TYPES = Object.freeze([
  'breast_milk',
  'formula',
  'pumped_milk',
  'hydrolyzed_formula',
])

/** 通知/详情用全称 */
export const FEEDING_TYPE_LABELS = Object.freeze({
  breast_milk: '母乳亲喂',
  formula: '奶粉',
  pumped_milk: '瓶喂母乳',
  hydrolyzed_formula: '深度水解',
})

/** 首页/统计短称（与历史 TYPE_LABELS 一致） */
export const FEEDING_TYPE_LABELS_SHORT = Object.freeze({
  breast_milk: '母乳',
  formula: '奶粉',
  pumped_milk: '瓶喂母乳',
  hydrolyzed_formula: '深度水解',
})

/** @deprecated 请用 FEEDING_TYPE_LABELS_SHORT；保留别名避免前端大改 */
export const TYPE_LABELS = FEEDING_TYPE_LABELS_SHORT

export const TYPE_LABELS_EXPORT = Object.freeze({
  breast_milk: '亲喂',
  formula: '奶粉',
  pumped_milk: '瓶喂母乳',
  hydrolyzed_formula: '深度水解',
})

/** 喂养间隔提醒阈值（小时） */
export const FEEDING_THRESHOLDS = Object.freeze({
  breast_milk: 3.5,
  formula: 4,
  pumped_milk: 4,
  hydrolyzed_formula: 4,
})

export function isValidFeedingType(type) {
  return FEEDING_TYPES.includes(type)
}

export const FORMULA_REGIONS = Object.freeze(['hk', 'mix', 'cn'])
export const FORMULA_REGION_LABELS = Object.freeze({
  hk: '港',
  mix: '混',
  cn: '国',
})

export function normalizeFormulaRegion(type, region) {
  if (type !== 'hydrolyzed_formula') return null
  if (region === 'cn' || region === 'hk' || region === 'mix') return region
  return 'hk'
}

/** 混合时港版占比 0–100，步进 10，默认 50；非混合为 null */
export function normalizeFormulaMixHkPct(region, pct) {
  if (region !== 'mix') return null
  const n = Number(pct)
  if (!Number.isFinite(n)) return 50
  const clamped = Math.min(100, Math.max(0, n))
  return Math.round(clamped / 10) * 10
}

export function isValidFormulaRegion(region) {
  return region == null || FORMULA_REGIONS.includes(region)
}

export function formulaRegionNotifyTag(region, mixHkPct) {
  if (!region) return ''
  if (region === 'mix') {
    const hk = normalizeFormulaMixHkPct('mix', mixHkPct)
    return `·混${hk}`
  }
  return `·${FORMULA_REGION_LABELS[region] || region}`
}

export function formatHydrolyzedRegionShort(region, mixHkPct) {
  if (!region) return ''
  if (region === 'mix') {
    const hk = normalizeFormulaMixHkPct('mix', mixHkPct)
    return hk === 50 ? '混' : `混${hk}`
  }
  return FORMULA_REGION_LABELS[region] || region
}

export function feedingThresholdHours(type) {
  return FEEDING_THRESHOLDS[type] ?? 4
}

/** 统计堆叠图用：深度水解按地区拆开（混合按比例计入港/国） */
export const STATS_FEEDING_KEYS = Object.freeze([
  'breast_milk',
  'formula',
  'pumped_milk',
  'hydrolyzed_hk',
  'hydrolyzed_cn',
])

export const STATS_FEEDING_LABELS = Object.freeze({
  breast_milk: '母乳',
  formula: '奶粉',
  pumped_milk: '瓶喂母乳',
  hydrolyzed_hk: '水解·港',
  hydrolyzed_cn: '水解·国',
})
