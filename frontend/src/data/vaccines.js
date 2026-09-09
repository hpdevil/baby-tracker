/**
 * 国家免疫规划 · 学龄前（约至 6 岁）剂次参考
 * 依据：《国家免疫规划疫苗儿童免疫程序及说明（2026 年版）》简化供家庭备忘
 * startDay = 建议起始日龄；completeByDay = 建议完成年龄（程序说明中的「小于 X 完成」）
 */

const M = (months) => Math.round(months * 30.4375)
const Y = (years) => Math.round(years * 365.25)

/** @typedef {'nip' | 'optional'} VaccineTrack */
/** @typedef {'je-live' | 'je-inact' | 'hepa-live' | 'hepa-inact' | null} VaccinePath */

/**
 * @type {Array<{
 *   key: string
 *   name: string
 *   ageLabel: string
 *   startDay: number
 *   completeByDay: number
 *   track: VaccineTrack
 *   path?: VaccinePath
 *   note?: string
 * }>}
 */
export const NIP_VACCINES = [
  { key: 'bcg', name: '卡介苗', ageLabel: '出生时', startDay: 0, completeByDay: M(3), track: 'nip', note: '建议 3 月龄前完成' },
  { key: 'hepb-1', name: '乙肝疫苗 第1剂', ageLabel: '出生时', startDay: 0, completeByDay: 1, track: 'nip', note: '建议出生 24 小时内' },
  { key: 'hepb-2', name: '乙肝疫苗 第2剂', ageLabel: '1月龄', startDay: M(1), completeByDay: M(6), track: 'nip' },
  { key: 'ipv-1', name: '脊灰灭活 第1剂', ageLabel: '2月龄', startDay: M(2), completeByDay: M(12), track: 'nip' },
  { key: 'ipv-2', name: '脊灰灭活 第2剂', ageLabel: '3月龄', startDay: M(3), completeByDay: M(12), track: 'nip' },
  { key: 'dtap-1', name: '百白破 第1剂', ageLabel: '3月龄', startDay: M(3), completeByDay: M(12), track: 'nip' },
  { key: 'bopv-3', name: '脊灰减毒活 第3剂', ageLabel: '4月龄', startDay: M(4), completeByDay: M(12), track: 'nip' },
  { key: 'dtap-2', name: '百白破 第2剂', ageLabel: '4月龄', startDay: M(4), completeByDay: M(12), track: 'nip' },
  { key: 'dtap-3', name: '百白破 第3剂', ageLabel: '5月龄', startDay: M(5), completeByDay: M(12), track: 'nip' },
  { key: 'hepb-3', name: '乙肝疫苗 第3剂', ageLabel: '6月龄', startDay: M(6), completeByDay: M(12), track: 'nip' },
  { key: 'mpsv-a-1', name: 'A群流脑 第1剂', ageLabel: '6月龄', startDay: M(6), completeByDay: M(12), track: 'nip' },
  { key: 'mmr-1', name: '麻腮风 第1剂', ageLabel: '8月龄', startDay: M(8), completeByDay: M(12), track: 'nip' },
  {
    key: 'je-l-1',
    name: '乙脑减毒活 第1剂',
    ageLabel: '8月龄',
    startDay: M(8),
    completeByDay: M(12),
    track: 'nip',
    path: 'je-live',
  },
  {
    key: 'je-i-1',
    name: '乙脑灭活 第1剂',
    ageLabel: '8月龄',
    startDay: M(8),
    completeByDay: M(12),
    track: 'nip',
    path: 'je-inact',
    note: '与第2剂间隔 7–10 天',
  },
  {
    key: 'je-i-2',
    name: '乙脑灭活 第2剂',
    ageLabel: '8月龄+',
    startDay: M(8) + 7,
    completeByDay: M(12),
    track: 'nip',
    path: 'je-inact',
  },
  { key: 'mpsv-a-2', name: 'A群流脑 第2剂', ageLabel: '9月龄', startDay: M(9), completeByDay: Y(2), track: 'nip' },
  { key: 'mmr-2', name: '麻腮风 第2剂', ageLabel: '18月龄', startDay: M(18), completeByDay: Y(2), track: 'nip' },
  { key: 'dtap-4', name: '百白破 第4剂', ageLabel: '18月龄', startDay: M(18), completeByDay: Y(2), track: 'nip' },
  {
    key: 'hepa-l-1',
    name: '甲肝减毒活',
    ageLabel: '18月龄',
    startDay: M(18),
    completeByDay: Y(2),
    track: 'nip',
    path: 'hepa-live',
    note: '减毒活通常 1 剂',
  },
  {
    key: 'hepa-i-1',
    name: '甲肝灭活 第1剂',
    ageLabel: '18月龄',
    startDay: M(18),
    completeByDay: Y(2),
    track: 'nip',
    path: 'hepa-inact',
  },
  {
    key: 'je-l-2',
    name: '乙脑减毒活 第2剂',
    ageLabel: '2周岁',
    startDay: Y(2),
    completeByDay: Y(3),
    track: 'nip',
    path: 'je-live',
  },
  {
    key: 'je-i-3',
    name: '乙脑灭活 第3剂',
    ageLabel: '2周岁',
    startDay: Y(2),
    completeByDay: Y(3),
    track: 'nip',
    path: 'je-inact',
  },
  {
    key: 'hepa-i-2',
    name: '甲肝灭活 第2剂',
    ageLabel: '2周岁',
    startDay: Y(2),
    completeByDay: Y(3),
    track: 'nip',
    path: 'hepa-inact',
  },
  { key: 'mpsv-ac-3', name: 'A群C群流脑 第3剂', ageLabel: '3周岁', startDay: Y(3), completeByDay: Y(4), track: 'nip' },
  { key: 'bopv-4', name: '脊灰减毒活 第4剂', ageLabel: '4周岁', startDay: Y(4), completeByDay: Y(5), track: 'nip' },
  { key: 'dtap-5', name: '百白破 第5剂', ageLabel: '6周岁', startDay: Y(6), completeByDay: Y(7), track: 'nip' },
  { key: 'mpsv-ac-4', name: 'A群C群流脑 第4剂', ageLabel: '6周岁', startDay: Y(6), completeByDay: Y(7), track: 'nip' },
  {
    key: 'je-i-4',
    name: '乙脑灭活 第4剂',
    ageLabel: '6周岁',
    startDay: Y(6),
    completeByDay: Y(7),
    track: 'nip',
    path: 'je-inact',
  },
]

/** 常见自费苗（旁支，不进主轴强制勾选） */
export const OPTIONAL_VACCINES = [
  { key: 'opt-pcv', name: '肺炎球菌（13价等）', ageLabel: '常见自 6 周起', startDay: 42, completeByDay: Y(2), track: 'optional', note: '程序因产品而异，问接种门诊' },
  { key: 'opt-rota', name: '轮状病毒', ageLabel: '常见小月龄', startDay: 42, completeByDay: M(8), track: 'optional', note: '有接种月龄上限，勿自行拖延' },
  { key: 'opt-hib', name: 'Hib / 含 Hib 联合', ageLabel: '常见婴儿期', startDay: M(2), completeByDay: Y(2), track: 'optional' },
  { key: 'opt-varicella', name: '水痘', ageLabel: '常见 ≥12 月', startDay: M(12), completeByDay: Y(4), track: 'optional' },
  { key: 'opt-flu', name: '流感（每年）', ageLabel: '≥6 月可考虑', startDay: M(6), completeByDay: Y(7), track: 'optional', note: '季节性，需每年接种' },
]

export const VACCINE_SOURCE = '国家免疫规划疫苗儿童免疫程序及说明（2026 年版）'

/**
 * @param {number} ageDays
 * @param {{ jePath?: string, hepaPath?: string }} prefs
 */
export function listNipForPrefs(ageDays, prefs = {}) {
  const jePath = prefs.jePath === 'inact' ? 'je-inact' : 'je-live'
  const hepaPath = prefs.hepaPath === 'inact' ? 'hepa-inact' : 'hepa-live'
  return NIP_VACCINES.filter((v) => {
    if (!v.path) return true
    if (v.path.startsWith('je-')) return v.path === jePath
    if (v.path.startsWith('hepa-')) return v.path === hepaPath
    return true
  }).map((v) => enrichVaccine(v, ageDays))
}

export function listOptionalEnriched(ageDays) {
  return OPTIONAL_VACCINES.map((v) => enrichVaccine(v, ageDays))
}

function enrichVaccine(v, ageDays) {
  const day = Math.max(0, Number(ageDays) || 0)
  const startDay = v.startDay
  const completeByDay = v.completeByDay
  let status = 'pending'
  let delayedDays = 0
  if (day < startDay) status = 'soon'
  else if (day <= completeByDay) status = 'due'
  else {
    status = 'delayed'
    delayedDays = day - completeByDay
  }
  return {
    ...v,
    status,
    delayedDays,
    daysUntilStart: Math.max(0, startDay - day),
    daysUntilComplete: completeByDay - day,
    reaction: getVaccineReaction(v.key),
  }
}

/**
 * 下一针：未完成里，已到龄优先（延后 > 建议接种），否则最近未到龄
 * @param {ReturnType<typeof enrichVaccine>[]} items
 * @param {Record<string, { given?: boolean }>} records
 */
export function pickNextVaccine(items, records = {}) {
  const open = items.filter((v) => !records[v.key]?.given)
  if (!open.length) return null
  const delayed = open.filter((v) => v.status === 'delayed').sort((a, b) => b.delayedDays - a.delayedDays)
  if (delayed.length) return delayed[0]
  const due = open.filter((v) => v.status === 'due').sort((a, b) => a.startDay - b.startDay)
  if (due.length) return due[0]
  return open.slice().sort((a, b) => a.startDay - b.startDay)[0]
}

export function statusLabel(item, given) {
  if (given) return { text: '已接种', tone: 'done' }
  if (item.status === 'soon') {
    if (item.daysUntilStart === 0) return { text: '今天起可打', tone: 'due' }
    return { text: `${item.daysUntilStart} 天后可打`, tone: 'soon' }
  }
  if (item.status === 'due') return { text: '建议接种', tone: 'due' }
  return { text: `已延后 ${item.delayedDays} 天`, tone: 'delayed' }
}

export function delayHint(item, given) {
  if (given) return ''
  if (item.status !== 'delayed') return ''
  return '已超过建议完成年龄。生病推迟很常见；请尽快预约补种。短暂延后是否已有实际影响，App 无法判断，以接种门诊为准。'
}

/** 常见接种后反应（家庭观察摘要，非诊疗） */
const REACTION_PROFILES = {
  bcg: {
    reactions: '接种处红肿硬结，之后可能化脓、结痂，留下小疤',
    duration: '局部变化可持续数周至数月',
    watch: '保持局部清洁干燥；若长时间流脓不止、明显红肿扩大或精神差，就医',
    watchDays: 90,
  },
  hepb: {
    reactions: '注射部位酸痛、低热、轻微烦躁较常见',
    duration: '多在 1–2 天内减轻',
    watch: '看精神、吃奶、体温；高热不退或哭闹异常加重时联系医生',
    watchDays: 3,
  },
  ipv: {
    reactions: '局部红肿疼痛，偶有低热',
    duration: '通常 1–2 天',
    watch: '观察体温与吃奶；持续高热或局部红肿明显加重就医',
    watchDays: 3,
  },
  bopv: {
    reactions: '一般反应少，偶有低热或轻度腹泻',
    duration: '多为 1–2 天',
    watch: '看大便性状与精神；严重腹泻或高热需就医',
    watchDays: 3,
  },
  dtap: {
    reactions: '注射处红肿疼痛较常见，可有发热、哭闹、食欲差',
    duration: '局部与发热多在 1–3 天内好转',
    watch: '量体温、看精神与吃奶；持续高热、抽搐或局部红肿很大要就医',
    watchDays: 3,
  },
  mmr: {
    reactions: '可有发热；部分孩子在接种后约 1 周出现类似轻麻疹样皮疹',
    duration: '发热/皮疹多见于接种后 5–12 天，一般数日自消',
    watch: '这段时间重点看体温、皮疹和精神；高热不退或精神差就医',
    watchDays: 14,
  },
  'je-live': {
    reactions: '偶有低热、皮疹或局部不适',
    duration: '多为数天内',
    watch: '观察体温与精神；异常哭闹、高热持续就医',
    watchDays: 7,
  },
  'je-inact': {
    reactions: '局部红肿疼痛、低热较常见',
    duration: '通常 1–3 天',
    watch: '看体温与注射部位；反应加重或精神差就医',
    watchDays: 3,
  },
  mpsv: {
    reactions: '局部红肿、低热、烦躁',
    duration: '多在 1–2 天',
    watch: '观察体温与吃奶；持续高热就医',
    watchDays: 3,
  },
  hepa: {
    reactions: '局部酸痛、低热、乏力少见但可能出现',
    duration: '通常 1–2 天',
    watch: '看精神与体温；反应明显加重就医',
    watchDays: 3,
  },
  'opt-pcv': {
    reactions: '局部红肿疼痛、发热较常见',
    duration: '多为 1–3 天',
    watch: '量体温、看精神；高热或局部红肿很大就医',
    watchDays: 3,
  },
  'opt-rota': {
    reactions: '可有轻度烦躁、腹泻、呕吐',
    duration: '多为数天内',
    watch: '看大便次数、尿量与精神；严重腹泻或脱水征象就医',
    watchDays: 7,
  },
  'opt-hib': {
    reactions: '局部红肿、低热',
    duration: '通常 1–2 天',
    watch: '观察体温与吃奶',
    watchDays: 3,
  },
  'opt-varicella': {
    reactions: '可有低热；少数出现稀疏水疱样皮疹',
    duration: '皮疹多在数日内消退',
    watch: '看体温与皮疹范围；精神差或皮疹广泛就医',
    watchDays: 14,
  },
  'opt-flu': {
    reactions: '局部酸痛、低热、乏力',
    duration: '通常 1–2 天',
    watch: '观察体温；持续高热就医',
    watchDays: 3,
  },
  default: {
    reactions: '局部红肿疼痛、低热、烦躁较常见',
    duration: '多数 1–3 天内减轻',
    watch: '看精神、吃奶与体温；明显异常及时就医',
    watchDays: 3,
  },
}

function reactionKeyFor(vaccineKey) {
  const k = String(vaccineKey || '')
  if (k === 'bcg') return 'bcg'
  if (k.startsWith('hepb')) return 'hepb'
  if (k.startsWith('ipv')) return 'ipv'
  if (k.startsWith('bopv')) return 'bopv'
  if (k.startsWith('dtap')) return 'dtap'
  if (k.startsWith('mmr')) return 'mmr'
  if (k.startsWith('je-l')) return 'je-live'
  if (k.startsWith('je-i')) return 'je-inact'
  if (k.startsWith('mpsv')) return 'mpsv'
  if (k.startsWith('hepa')) return 'hepa'
  if (REACTION_PROFILES[k]) return k
  return 'default'
}

export function getVaccineReaction(vaccineKey) {
  const profile = REACTION_PROFILES[reactionKeyFor(vaccineKey)] || REACTION_PROFILES.default
  return { ...profile }
}

function allVaccineDefs() {
  return [...NIP_VACCINES, ...OPTIONAL_VACCINES]
}

export function findVaccineDef(key) {
  return allVaccineDefs().find((v) => v.key === key) || null
}

/**
 * 仍在观察窗内的已接种疫苗（可多支重叠）
 * @param {Record<string, { given?: boolean, givenDate?: string|null, updatedAt?: string|null }>} records
 * @param {Date|string|number} [now]
 */
export function listActiveVaccineWatches(records = {}, now = new Date()) {
  const today = startOfLocalDay(now)
  const list = []
  for (const [key, row] of Object.entries(records || {})) {
    if (!row?.given) continue
    const def = findVaccineDef(key)
    if (!def) continue
    const reaction = getVaccineReaction(key)
    const raw = row.givenDate || (row.updatedAt ? String(row.updatedAt).slice(0, 10) : null)
    if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) continue
    const start = startOfLocalDay(`${raw}T00:00:00`)
    if (Number.isNaN(start.getTime())) continue
    const dayIndex = Math.round((today.getTime() - start.getTime()) / 86400000)
    if (dayIndex < 0 || dayIndex > reaction.watchDays) continue
    list.push({
      key,
      name: def.name,
      givenDate: raw,
      dayIndex,
      daysLeft: reaction.watchDays - dayIndex,
      reaction,
    })
  }
  // 最近接种的在前
  list.sort((a, b) => {
    if (a.givenDate !== b.givenDate) return a.givenDate < b.givenDate ? 1 : -1
    return a.dayIndex - b.dayIndex
  })
  return list
}

/** @deprecated 用 listActiveVaccineWatches；保留兼容取最近一条 */
export function findActiveVaccineWatch(records = {}, now = new Date()) {
  return listActiveVaccineWatches(records, now)[0] || null
}

function startOfLocalDay(input) {
  const d = new Date(input)
  d.setHours(0, 0, 0, 0)
  return d
}
