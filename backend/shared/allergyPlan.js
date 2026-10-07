/**
 * 转奶计划 · 仅指定开始日，后续按医嘱表相对时长自动排期
 * P1 巩固 14 天 → P2 忌口 14 天 → P3 渐进母乳 14 天 → P4 每类食物观察 3 天
 */

export const ALLERGY_PLAN_DISCLAIMER =
  '以上为家庭备忘排期，不能替代医生或营养门诊指导。出现血便、严重皮疹、持续腹泻请及时就医。'

export const P4_FOODS = Object.freeze([
  { key: 'egg_yolk', label: '蛋黄' },
  { key: 'egg_white', label: '蛋白' },
  { key: 'nut_soy', label: '坚果/豆类' },
  { key: 'seafood', label: '海鲜（虾蟹等）' },
  { key: 'dairy', label: '牛奶及制品' },
])

/** 表格里的激发顺序只是举例，实际由用户自己添加 */

export const SYMPTOM_KEYS = Object.freeze([
  { key: 'blood_stool', label: '血便' },
  { key: 'eczema', label: '湿疹加重' },
  { key: 'diarrhea', label: '腹泻' },
  { key: 'other', label: '其他不适' },
])

/** 各阶段时长（天），对齐表中 P2/P3 各约两周；P1 自开始日起巩固两周 */
export const PHASE_LENGTHS = Object.freeze({
  p1: 14,
  p2: 14,
  p3: 14,
})

/** P3 子步进（相对 P3 第 0 天） */
export const P3_STEPS = Object.freeze([
  { untilDay: 2, breastTarget: 1, label: '每日 1 顿母乳，其余深度水解' },
  { untilDay: 6, breastTarget: 2, label: '每日 2 顿母乳，其余深度水解' },
  { untilDay: 13, breastTarget: null, label: '逐步增加母乳至纯母乳' },
])

export function localYmd(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function addDays(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  dt.setDate(dt.getDate() + n)
  return localYmd(dt)
}

function daysBetween(aYmd, bYmd) {
  const [ay, am, ad] = aYmd.split('-').map(Number)
  const [by, bm, bd] = bYmd.split('-').map(Number)
  const a = new Date(ay, am - 1, ad)
  const b = new Date(by, bm - 1, bd)
  return Math.round((b - a) / 86400000)
}

export function isYmd(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
}

function withP4End(dates, foodCount = 0) {
  const start = dates?.p4?.start
  if (!isYmd(start)) return dates
  const blocks = Math.max(1, Number(foodCount) || 0)
  return {
    ...dates,
    p4: { start, end: addDays(start, blocks * 3 - 1) },
    p5: { start: null, end: null },
  }
}

/**
 * 由计划开始日生成各阶段起止
 * @param {string} planStart YYYY-MM-DD
 */
export function buildScheduleFromStart(planStart, foodCount = 0) {
  const start = isYmd(planStart) ? planStart : localYmd()
  const p1Start = start
  const p1End = addDays(p1Start, PHASE_LENGTHS.p1 - 1)
  const p2Start = addDays(p1End, 1)
  const p2End = addDays(p2Start, PHASE_LENGTHS.p2 - 1)
  const p3Start = addDays(p2End, 1)
  const p3End = addDays(p3Start, PHASE_LENGTHS.p3 - 1)
  const p4Start = addDays(p3End, 1)
  return withP4End(
    {
      planStart: start,
      p1: { start: p1Start, end: p1End },
      p2: { start: p2Start, end: p2End },
      p3: { start: p3Start, end: p3End },
      p4: { start: p4Start, end: p4Start },
    },
    foodCount
  )
}

function readRange(block) {
  if (!block || typeof block !== 'object') return null
  if (!isYmd(block.start) || !isYmd(block.end)) return null
  return { start: block.start, end: block.end }
}

/** 启用后保存的自定义排期；缺字段则视为无效，回退到按开始日生成 */
export function parseStoredSchedule(raw) {
  let obj = raw
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw)
    } catch {
      return null
    }
  }
  if (!obj || typeof obj !== 'object') return null
  const p1 = readRange(obj.p1)
  const p2 = readRange(obj.p2)
  const p3 = readRange(obj.p3)
  const p4Start = isYmd(obj.p4?.start) ? obj.p4.start : p3 ? addDays(p3.end, 1) : null
  if (!p1 || !p2 || !p3 || !p4Start) return null
  const planStart = isYmd(obj.planStart) ? obj.planStart : p1.start
  return {
    planStart,
    p1,
    p2,
    p3,
    p4: { start: p4Start, end: isYmd(obj.p4?.end) ? obj.p4.end : p4Start },
    p5: { start: null, end: null },
  }
}

/**
 * 按各阶段结束日重排（下一阶段紧挨上一阶段结束的次日）。
 * @returns {{ error: string } | object}
 */
export function buildScheduleFromEnds({ planStart, p1End, p2End, p3End }, foodCount = 0) {
  if (![planStart, p1End, p2End, p3End].every(isYmd)) {
    return { error: '请填写完整的日期' }
  }
  if (p1End < planStart) return { error: '巩固结束不能早于开始日' }
  const p2Start = addDays(p1End, 1)
  if (p2End < p2Start) return { error: '忌口结束需晚于巩固结束' }
  const p3Start = addDays(p2End, 1)
  if (p3End < p3Start) return { error: '渐进母乳结束需晚于忌口结束' }
  const p4Start = addDays(p3End, 1)
  return withP4End(
    {
      planStart,
      p1: { start: planStart, end: p1End },
      p2: { start: p2Start, end: p2End },
      p3: { start: p3Start, end: p3End },
      p4: { start: p4Start, end: p4Start },
    },
    foodCount
  )
}

export function resolvePlanSchedule(plan, foodCount = 0) {
  const stored = parseStoredSchedule(plan?.phase_dates_json || plan?.phase_dates)
  if (stored) return withP4End(stored, foodCount)
  const planStart = plan?.plan_start || plan?.planStart
  return buildScheduleFromStart(planStart, foodCount)
}

/** @deprecated 兼容旧字段名 */
export function defaultPhaseDates(todayYmd) {
  return buildScheduleFromStart(todayYmd || localYmd())
}

export function phaseMeta(key) {
  const map = {
    p1: {
      key: 'p1',
      title: '第一阶段 · 深度水解巩固',
      core: '坚持纯深度水解，给肠道免疫「失忆」时间',
      points: [
        '只喂深度水解，不与母乳混喂',
        '记下便血、湿疹、腹泻等异常，方便对照进展',
        '妈妈定时泵奶维持奶量，标注日期冷冻',
      ],
    },
    p2: {
      key: 'p2',
      title: '第二阶段 · 妈妈忌口准备',
      core: '妈妈严格忌口约 14 天，清空乳汁抗原',
      points: [
        '忌口：牛奶/羊奶及制品、牛肉、高敏海鲜',
        '宝宝继续纯深度水解',
        '在本阶段卡片内记录妈妈饮食',
      ],
    },
    p3: {
      key: 'p3',
      title: '第三阶段 · 母乳渐进引入',
      core: '单顿试喂母乳，细致记录宝宝反应',
      points: [
        '先每日 1 顿，再 2 顿，再逐步加至纯母乳',
        '异常请记下日期时间、说明，可附照片',
        '有异常可暂停加顿',
      ],
    },
    p4: {
      key: 'p4',
      title: '第四阶段 · 妈妈食物激发',
      core: '一次只解锁一类食物，观察 3 天后排除该类',
      points: [
        '自己添加要试的食物，一次一类',
        '每类观察 3 天；通过则排除进入下一类',
        '表格里的蛋黄/海鲜等只是举例，不是固定清单',
      ],
    },
    p5: {
      key: 'p5',
      title: '第五阶段 · 配方降级评估',
      core: '满 6 月且辅食顺利后，遵医嘱评估中度水解',
      points: ['须就医评估', '勿自行突然更换配方'],
    },
  }
  return map[key] || map.p1
}

function inRange(ymd, start, end) {
  if (!ymd || !start) return false
  if (ymd < start) return false
  if (end && ymd > end) return false
  return true
}

function p3StepFromIndex(dayIndex) {
  for (const step of P3_STEPS) {
    if (dayIndex <= step.untilDay) {
      return { ...step, dayIndex }
    }
  }
  return { ...P3_STEPS[P3_STEPS.length - 1], dayIndex }
}

/** 某一天在第三阶段里该引入几顿母乳 */
export function p3HintForDate(p3Start, ymd) {
  if (!p3Start || !ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null
  const idx = daysBetween(p3Start, ymd)
  if (idx < 0) return null
  return p3StepFromIndex(idx)
}

function clampInt(v, min, max) {
  const n = parseInt(v, 10)
  if (!Number.isFinite(n)) return min
  return Math.min(max, Math.max(min, n))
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

/** 用户自己填的激发食物名 */
export function parseFoodList(raw) {
  return parseJsonArray(raw)
    .map((x) => (typeof x === 'string' ? x : x?.name))
    .map((s) => String(s || '').trim())
    .filter(Boolean)
}

/**
 * 阶段内逐日条：已过且无异常=正常，有异常=提醒，今天/未来分开标。
 */
export function buildPhaseDayChart(start, end, today, events = []) {
  if (!start || !end || start > end) return { days: [], ok: 0, alert: 0 }
  const alertDays = new Set(
    (events || [])
      .map((e) => String(e.at || e.date || '').slice(0, 10))
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
  )
  const days = []
  let cursor = start
  let guard = 0
  while (cursor <= end && guard < 90) {
    let status = 'future'
    if (cursor < today) status = alertDays.has(cursor) ? 'alert' : 'ok'
    else if (cursor === today) status = alertDays.has(cursor) ? 'alert' : 'today'
    days.push({
      ymd: cursor,
      status,
      label: String(Number(cursor.slice(8))),
      title: alertDays.has(cursor) ? `${cursor} 有异常` : cursor < today ? `${cursor} 正常` : cursor,
    })
    cursor = addDays(cursor, 1)
    guard += 1
  }
  return {
    days,
    ok: days.filter((d) => d.status === 'ok').length,
    alert: days.filter((d) => d.status === 'alert').length,
  }
}

/**
 * @param {object} plan DB 行或兼容对象
 * @param {{ today?: string, ageDays?: number }} opts
 */
export function resolveAllergyPlanToday(plan, opts = {}) {
  const today = opts.today || localYmd()
  const ageDays = opts.ageDays != null ? Number(opts.ageDays) : null
  const foodCount = parseFoodList(plan.p4_foods_json || plan.p4Foods).length
  const dates = resolvePlanSchedule(plan, foodCount)
  const planStart = dates.planStart || today
  const paused = !!(plan.paused === 1 || plan.paused === true)
  const avoided = parseJsonArray(plan.avoided_foods_json || plan.avoidedFoods)
  const foods = parseFoodList(plan.p4_foods_json || plan.p4Foods)
  const p4Done = plan.p4_subphase === 'done' || plan.p4Subphase === 'done'
  const p5Due = ageDays != null && ageDays >= 180

  let phaseKey = 'none'
  if (inRange(today, dates.p1.start, dates.p1.end)) phaseKey = 'p1'
  else if (inRange(today, dates.p2.start, dates.p2.end)) phaseKey = 'p2'
  else if (inRange(today, dates.p3.start, dates.p3.end)) phaseKey = 'p3'
  else if (today >= dates.p4.start && !p4Done) phaseKey = 'p4'
  else if (p5Due || today > dates.p4.end || p4Done) phaseKey = 'p5'

  const cards = ['p1', 'p2', 'p3', 'p4', 'p5'].map((key) => {
    const meta = phaseMeta(key)
    const range = dates[key] || {}
    let status = 'upcoming' // past | current | upcoming
    if (key === 'p5') {
      if (phaseKey === 'p5') status = 'current'
      else if (p5Due && phaseKey !== 'p5') status = 'upcoming'
      else if (ageDays != null && ageDays >= 180 && phaseKey === 'none') status = 'current'
      else status = ageDays != null && ageDays >= 180 ? 'past' : 'upcoming'
    } else if (phaseKey === key) status = 'current'
    else if (range.end && today > range.end) status = 'past'
    else if (range.start && today < range.start) status = 'upcoming'
    else if (key === 'p4' && phaseKey === 'p5') status = 'past'
    else if (key === 'p4' && today > dates.p4.end && phaseKey !== 'p4') status = 'past'

    // 若当前在更后阶段，前面的一律 past
    const order = { p1: 1, p2: 2, p3: 3, p4: 4, p5: 5, none: 0 }
    if (order[phaseKey] > order[key]) status = 'past'
    if (order[phaseKey] < order[key] && key !== 'p5') status = 'upcoming'
    if (phaseKey === key) status = 'current'

    return {
      key,
      ...meta,
      start: range.start,
      end: range.end,
      status,
      dateLabel:
        key === 'p5'
          ? '宝宝满 6 月后'
          : range.start && range.end
            ? `${range.start.slice(5).replace('-', '/')} – ${range.end.slice(5).replace('-', '/')}`
            : '',
    }
  })

  let p3 = null
  if (phaseKey === 'p3') {
    const idx = daysBetween(dates.p3.start, today)
    p3 = p3StepFromIndex(idx)
    if (paused) {
      p3 = { ...p3, held: true, label: `已暂停加顿 · 原目标：${p3.label}` }
    }
  }

  let p4 = null
  if (phaseKey === 'p4' || foods.length) {
    const foodIndex = clampInt(plan.p4_food_index ?? plan.p4FoodIndex, 0, Math.max(0, foods.length))
    const day = clampInt(plan.p4_day ?? plan.p4Day, 1, 3)
    const name = foods[foodIndex] || ''
    p4 = {
      foodIndex,
      foods,
      food: name ? { key: name, label: name } : null,
      day,
      label: name ? `正在观察「${name}」第 ${day}/3 天` : '请先添加要激发的食物（表格举例仅供参考）',
      avoided,
      done: p4Done,
    }
  }

  const meta = phaseKey === 'none' ? { key: 'none', title: '未在排期内', core: '', points: [] } : phaseMeta(phaseKey)
  const headline =
    phaseKey === 'p3' && p3
      ? p3.label
      : phaseKey === 'p4' && p4
        ? p4.label
        : meta.core

  return {
    today,
    planStart,
    phaseKey,
    meta,
    headline,
    dates,
    cards,
    paused,
    p3,
    p4,
    p5Due,
    avoided,
    disclaimer: ALLERGY_PLAN_DISCLAIMER,
  }
}

/**
 * 转奶 Bark 文案（纯函数，便于自测）
 * - 进入巩固/忌口阶段首日
 * - 第三阶段加顿节点（第 1 / 4 / 8 天）
 * - 第四阶段每日观察提醒
 * @returns {{ type: string, title: string, body: string }[]}
 */
export function buildAllergyPlanReminders(resolved, { babyName = '宝宝' } = {}) {
  if (!resolved || !resolved.phaseKey || resolved.phaseKey === 'none') return []
  const today = resolved.today
  const dates = resolved.dates || {}
  const pk = resolved.phaseKey
  const name = babyName || '宝宝'
  const out = []

  if (pk === 'p1' && dates.p1?.start === today) {
    out.push({
      type: 'allergy_phase_p1',
      title: `${name} — 转奶提醒`,
      body: `今天进入「${resolved.meta?.title || '第一阶段'}」。${resolved.meta?.core || ''}坚持纯深度水解，异常可记在转奶页。`,
    })
  }
  if (pk === 'p2' && dates.p2?.start === today) {
    out.push({
      type: 'allergy_phase_p2',
      title: `${name} — 转奶提醒`,
      body: `今天进入「${resolved.meta?.title || '第二阶段'}」。妈妈开始忌口，可在转奶页记下饮食。`,
    })
  }

  if (pk === 'p3' && resolved.p3 && !resolved.paused) {
    const idx = Number(resolved.p3.dayIndex)
    if (idx === 0 || idx === 3 || idx === 7) {
      out.push({
        type: `allergy_p3_step_${idx}`,
        title: `${name} — 转奶加顿`,
        body: `第三阶段：${resolved.p3.label}。留意宝宝反应；异常请在转奶页记录。`,
      })
    }
  }

  if (pk === 'p4') {
    if (resolved.p4?.food) {
      const label = resolved.p4.food.label || resolved.p4.food.key || ''
      out.push({
        type: `allergy_p4_${resolved.p4.foodIndex}_${resolved.p4.day}`,
        title: `${name} — 激发观察`,
        body: `${resolved.p4.label || `正在观察「${label}」`}。没异常可点「下一项」；有便血/湿疹/腹泻请记异常。`,
      })
    } else if (dates.p4?.start === today) {
      out.push({
        type: 'allergy_phase_p4',
        title: `${name} — 转奶提醒`,
        body: '进入激发阶段：请在转奶页添加要试的食物，一次一类、观察三天。',
      })
    }
  }

  return out
}

/** P4：观察满 3 天 → 排除该类并进入下一类；未满则 +1 天 */
export function advanceP4State(plan, { exclude = false, pass = false } = {}) {
  const foods = parseFoodList(plan.p4_foods_json)
  if (!foods.length) {
    return { error: '请先添加食物', done: false }
  }
  let foodIndex = clampInt(plan.p4_food_index, 0, foods.length)
  let day = clampInt(plan.p4_day, 1, 3)
  const avoided = parseJsonArray(plan.avoided_foods_json)
  if (foodIndex >= foods.length) {
    return { error: '请先添加下一种食物', done: false }
  }

  if (exclude) {
    const name = foods[foodIndex]
    if (name && !avoided.includes(name)) avoided.push(name)
    if (foodIndex >= foods.length - 1) {
      return {
        p4_food_index: foodIndex,
        p4_day: 3,
        p4_subphase: 'done',
        avoided_foods_json: JSON.stringify(avoided),
        done: true,
      }
    }
    return {
      p4_food_index: foodIndex + 1,
      p4_day: 1,
      p4_subphase: 'observe',
      avoided_foods_json: JSON.stringify(avoided),
      done: false,
    }
  }
  if (pass || day >= 3) {
    if (foodIndex >= foods.length - 1) {
      return {
        p4_food_index: foodIndex,
        p4_day: 3,
        p4_subphase: 'done',
        avoided_foods_json: JSON.stringify(avoided),
        done: true,
      }
    }
    return {
      p4_food_index: foodIndex + 1,
      p4_day: 1,
      p4_subphase: 'observe',
      avoided_foods_json: JSON.stringify(avoided),
      done: false,
    }
  }
  return {
    p4_food_index: foodIndex,
    p4_day: day + 1,
    p4_subphase: 'observe',
    avoided_foods_json: JSON.stringify(avoided),
    done: false,
  }
}

export function markFoodAvoided(plan, foodName) {
  const foods = parseFoodList(plan.p4_foods_json)
  const avoided = parseJsonArray(plan.avoided_foods_json)
  if (foodName && !avoided.includes(foodName)) avoided.push(foodName)
  const foodIndex = clampInt(plan.p4_food_index, 0, Math.max(0, foods.length - 1))
  if (!foods.length || foodIndex >= foods.length - 1) {
    return {
      avoided_foods_json: JSON.stringify(avoided),
      paused: 0,
      p4_food_index: foodIndex,
      p4_subphase: 'done',
      p4_day: 3,
    }
  }
  return {
    avoided_foods_json: JSON.stringify(avoided),
    paused: 0,
    p4_food_index: foodIndex + 1,
    p4_subphase: 'observe',
    p4_day: 1,
  }
}
