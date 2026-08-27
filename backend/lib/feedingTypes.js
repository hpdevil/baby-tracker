/** @typedef {'breast_milk'|'formula'|'pumped_milk'|'hydrolyzed_formula'} FeedingType */

export const FEEDING_TYPES = Object.freeze([
  'breast_milk',
  'formula',
  'pumped_milk',
  'hydrolyzed_formula',
])

export const FEEDING_TYPE_LABELS = Object.freeze({
  breast_milk: '母乳亲喂',
  formula: '奶粉',
  pumped_milk: '瓶喂母乳',
  hydrolyzed_formula: '深度水解',
})

export const FEEDING_TYPE_LABELS_SHORT = Object.freeze({
  breast_milk: '母乳',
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

export function feedingThresholdHours(type) {
  return FEEDING_THRESHOLDS[type] ?? 4
}
