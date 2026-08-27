export const FEEDING_TYPES = Object.freeze([
  'breast_milk',
  'formula',
  'pumped_milk',
  'hydrolyzed_formula',
])

export const TYPE_LABELS = Object.freeze({
  breast_milk: '母乳',
  formula: '奶粉',
  pumped_milk: '瓶喂母乳',
  hydrolyzed_formula: '深度水解',
})

export const TYPE_LABELS_EXPORT = Object.freeze({
  breast_milk: '亲喂',
  formula: '奶粉',
  pumped_milk: '瓶喂母乳',
  hydrolyzed_formula: '深度水解',
})

export const FEEDING_THRESHOLDS = Object.freeze({
  breast_milk: 3.5,
  formula: 4,
  pumped_milk: 4,
  hydrolyzed_formula: 4,
})
