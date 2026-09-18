/**
 * 转奶/忌口计划 · 五阶段模板与当日摘要（前后端共用）
 * 仅供家庭备忘，不替代医嘱。
 */

export const ALLERGY_PLAN_DISCLAIMER =
  '以上为家庭备忘排期，不能替代医生或营养门诊指导。出现血便、严重皮疹、持续腹泻请及时就医。'

/** 阶段 4 激发顺序（低→高） */
export const P4_FOODS = Object.freeze([
  { key: 'egg_yolk', label: '蛋黄' },
  { key: 'egg_white', label: '蛋白' },
  { key: 'nut_soy', label: '坚果/豆类' },
  { key: 'seafood', label: '海鲜（虾蟹等）' },
  { key: 'dairy', label: '牛奶及制品' },
])

export const SYMPTOM_KEYS = Object.freeze([
  { key: 'blood_stool', label: '血便' },
  { key: 'eczema', label: '湿疹加重' },
  { key: 'diarrhea', label: '腹泻' },
])

/**
 * 默认日历模板（2026 秋冬医嘱表）。激活时可整表改写。
 * @param {string} [todayYmd] 阶段1起点，默认今天
 */
export function defaultPhaseDates(todayYmd) {
  const start = todayYmd || localYmd()
  return {
    p1: { start, end: '2026-10-24' },
    p2: { start: '2026-10-25', end: '2026-11-07' },
    p3: { start: '2026-11-08', end: '2026-11-21' },
    p4: { start: '2026-11-22', end: '2026-12-31' },
    p5: { start: null, end: null }, // 满 6 月评估，用日龄触发
  }
}

export function localYmd(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function parseYmd(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function daysBetween(aYmd, bYmd) {
  const a = parseYmd(aYmd)
  const b = parseYmd(bYmd)
  if (!a || !b) return null
  return Math.round((b - a) / 86400000)
}

function inRange(ymd, start, end) {
  if (!ymd || !start) return false
  if (ymd < start) return false
  if (end && ymd > end) return false
  return true
}

/** 阶段 3 子步进：按进入 p3 后的天数（无异常时） */
export function p3StepFromDayIndex(dayIndex) {
  if (dayIndex == null || dayIndex < 0) return { step: 0, breastTarget: 1, label: '每日 1 顿母乳，其余深度水解', observeDays: 3 }
  if (dayIndex <= 2) return { step: 0, breastTarget: 1, label: '每日 1 顿母乳，其余深度水解 · 观察中', observeDays: 3 }
  if (dayIndex <= 6) return { step: 1, breastTarget: 2, label: '每日 2 顿母乳，其余深度水解 · 观察中', observeDays: 4 }
  return { step: 2, breastTarget: null, label: '逐步增加母乳顿数，直至纯母乳', observeDays: null }
}

export function phaseMeta(key) {
  const map = {
    p1: {
      key: 'p1',
      title: '第一阶段 · 深度水解巩固',
      core: '坚持纯深度水解，给肠道免疫「失忆」时间',
      points: [
        '只喂深度水解，不与母乳混喂',
        '妈妈定时泵奶维持奶量，标注日期冷冻保存',
        '目标：大便规律、无血便腹泻',
      ],
    },
    p2: {
      key: 'p2',
      title: '第二阶段 · 妈妈忌口准备',
      core: '妈妈严格忌口，清空乳汁中的抗原',
      points: [
        '忌口约 14 天：牛奶/羊奶及制品、牛肉、高敏海鲜',
        '宝宝继续纯深度水解',
        '可在本页记录妈妈饮食，避免踩雷',
      ],
    },
    p3: {
      key: 'p3',
      title: '第三阶段 · 母乳渐进引入',
      core: '单顿试喂母乳，观察肠道耐受',
      points: [
        '先每日 1 顿忌口后母乳，观察 3 天',
        '无异常再每日 2 顿，观察 4 天',
        '再逐步加顿至纯母乳；有异常则暂停加顿',
      ],
    },
    p4: {
      key: 'p4',
      title: '第四阶段 · 妈妈食物激发',
      core: '逐一解锁高敏食物，观察宝宝经乳汁的反应',
      points: [
        '一次只开一种：吃 3 天 → 观察 3 天',
        '顺序：蛋黄 → 蛋白 → 坚果/豆 → 海鲜 → 奶制品',
        '出现血便/湿疹加重/腹泻则该食物忌 2～3 个月',
      ],
    },
    p5: {
      key: 'p5',
      title: '第五阶段 · 配方降级评估',
      core: '满 6 月且辅食顺利后，评估可否改中度水解',
      points: ['须遵医嘱评估', '勿自行突然更换配方'],
    },
    none: {
      key: 'none',
      title: '未在排期内',
      core: '当前日期不在任一阶段，可调整阶段日期或等待下一阶段',
      points: [],
    },
  }
  return map[key] || map.none
}

/**
 * @param {object} plan
 * @param {{ today?: string, ageDays?: number }} opts
 */
export function resolveAllergyPlanToday(plan, opts = {}) {
  const today = opts.today || localYmd()
  const ageDays = opts.ageDays != null ? Number(opts.ageDays) : null
  const dates = typeof plan.phase_dates === 'string'
    ? JSON.parse(plan.phase_dates || '{}')
    : (plan.phase_dates || defaultPhaseDates(today))

  const paused = !!(plan.paused === 1 || plan.paused === true)
  const avoided = parseJsonArray(plan.avoided_foods_json)

  // 满 6 月优先提示评估（不打断 p4 进行中时可同时展示）
  const p5Due = ageDays != null && ageDays >= 180

  let phaseKey = 'none'
  if (inRange(today, dates.p1?.start, dates.p1?.end)) phaseKey = 'p1'
  else if (inRange(today, dates.p2?.start, dates.p2?.end)) phaseKey = 'p2'
  else if (inRange(today, dates.p3?.start, dates.p3?.end)) phaseKey = 'p3'
  else if (inRange(today, dates.p4?.start, dates.p4?.end)) phaseKey = 'p4'
  else if (p5Due) phaseKey = 'p5'

  const meta = phaseMeta(phaseKey)
  let p3 = null
  if (phaseKey === 'p3' && dates.p3?.start) {
    const idx = daysBetween(dates.p3.start, today)
    p3 = p3StepFromDayIndex(idx)
    if (paused) {
      p3 = {
        ...p3,
        label: `已暂停加顿（有异常记录）· 原目标：${p3.label}`,
        held: true,
      }
    }
  }

  let p4 = null
  if (phaseKey === 'p4') {
    const foodIndex = clampInt(plan.p4_food_index, 0, P4_FOODS.length - 1)
    const sub = plan.p4_subphase === 'observe' ? 'observe' : 'eat'
    const day = clampInt(plan.p4_day, 1, 3)
    const food = P4_FOODS[foodIndex]
    p4 = {
      foodIndex,
      food,
      subphase: sub,
      day,
      label:
        sub === 'eat'
          ? `正在试吃「${food.label}」第 ${day}/3 天`
          : `观察「${food.label}」第 ${day}/3 天（妈妈可暂停该食物）`,
      avoided,
    }
  }

  const headline =
    phaseKey === 'p3' && p3
      ? p3.label
      : phaseKey === 'p4' && p4
        ? p4.label
        : meta.core

  return {
    today,
    phaseKey,
    meta,
    headline,
    dates,
    paused,
    p3,
    p4,
    p5Due,
    avoided,
    disclaimer: ALLERGY_PLAN_DISCLAIMER,
  }
}

function parseJsonArray(raw) {
  if (Array.isArray(raw)) return raw
  if (!raw) return []
  try {
    const v = JSON.parse(raw)
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

function clampInt(v, min, max) {
  const n = parseInt(v, 10)
  if (!Number.isFinite(n)) return min
  return Math.min(max, Math.max(min, n))
}

/** 阶段 4：前进一天；吃满 3 → 观察；观察满 3 → 下一食物 */
export function advanceP4State(plan) {
  let foodIndex = clampInt(plan.p4_food_index, 0, P4_FOODS.length - 1)
  let subphase = plan.p4_subphase === 'observe' ? 'observe' : 'eat'
  let day = clampInt(plan.p4_day, 1, 3)

  if (day < 3) {
    return { p4_food_index: foodIndex, p4_subphase: subphase, p4_day: day + 1, done: false }
  }
  if (subphase === 'eat') {
    return { p4_food_index: foodIndex, p4_subphase: 'observe', p4_day: 1, done: false }
  }
  if (foodIndex >= P4_FOODS.length - 1) {
    return { p4_food_index: foodIndex, p4_subphase: 'observe', p4_day: 3, done: true }
  }
  return { p4_food_index: foodIndex + 1, p4_subphase: 'eat', p4_day: 1, done: false }
}

export function markFoodAvoided(plan, foodKey) {
  const avoided = parseJsonArray(plan.avoided_foods_json)
  if (!avoided.includes(foodKey)) avoided.push(foodKey)
  const foodIndex = clampInt(plan.p4_food_index, 0, P4_FOODS.length - 1)
  // 跳到下一食物重新吃 3 天
  const next =
    foodIndex >= P4_FOODS.length - 1
      ? { p4_food_index: foodIndex, p4_subphase: 'observe', p4_day: 3 }
      : { p4_food_index: foodIndex + 1, p4_subphase: 'eat', p4_day: 1 }
  return { avoided_foods_json: JSON.stringify(avoided), paused: 0, ...next }
}
