import crypto from 'crypto'
import dayjs from 'dayjs'
import db from '../db/database.js'
import { getAppMeta, getAppMetaBool, setAppMeta } from './appMeta.js'
import { siliconflowChat, siliconflowConfigured, siliconflowModel } from './siliconflow.js'

export const STATS_AI_META_KEY = 'stats_ai_enabled'
/** @deprecated 兼容旧配置，仅作「有天数套餐」回退 */
export const STATS_AI_DAILY_LIMIT_KEY = 'stats_ai_daily_limit'
export const STATS_AI_LIMIT_TIMED_KEY = 'stats_ai_limit_timed'
export const STATS_AI_LIMIT_LEGACY_KEY = 'stats_ai_limit_legacy'
export const STATS_AI_LIMIT_INTERNAL_KEY = 'stats_ai_limit_internal'
export const STATS_AI_COOLDOWN_KEY = 'stats_ai_cooldown_sec'

const DEFAULT_LIMIT_TIMED = 5
const DEFAULT_LIMIT_LEGACY = 10
const DEFAULT_LIMIT_INTERNAL = 0
const MAX_DAILY_LIMIT = 10
const DEFAULT_COOLDOWN_SEC = 45

function ensureUsageTables() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS stats_ai_usage (
      family_id INTEGER NOT NULL,
      day TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      last_at TEXT,
      PRIMARY KEY (family_id, day)
    );
    CREATE TABLE IF NOT EXISTS stats_ai_cache (
      family_id INTEGER NOT NULL,
      fingerprint TEXT NOT NULL,
      text TEXT NOT NULL,
      model TEXT,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      PRIMARY KEY (family_id, fingerprint)
    );
    CREATE INDEX IF NOT EXISTS idx_stats_ai_cache_created ON stats_ai_cache(created_at);
  `)
}

export function isStatsAiFeatureOn() {
  return getAppMetaBool(STATS_AI_META_KEY, false) && siliconflowConfigured()
}

function readLimitMeta(key, fallback) {
  const raw = getAppMeta(key)
  if (raw == null || raw === '') return fallback
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0) return fallback
  return Math.min(MAX_DAILY_LIMIT, Math.floor(n))
}

function writeLimitMeta(key, n, fallback) {
  const v = Number(n)
  const clamped = !Number.isFinite(v) || v < 0 ? fallback : Math.min(MAX_DAILY_LIMIT, Math.floor(v))
  setAppMeta(key, String(clamped))
  return clamped
}

/** trial / paid 等有到期日的套餐 */
export function getStatsAiLimitTimed() {
  const legacyGlobal = getAppMeta(STATS_AI_DAILY_LIMIT_KEY)
  if (getAppMeta(STATS_AI_LIMIT_TIMED_KEY) == null && legacyGlobal != null && legacyGlobal !== '') {
    return readLimitMeta(STATS_AI_DAILY_LIMIT_KEY, DEFAULT_LIMIT_TIMED)
  }
  return readLimitMeta(STATS_AI_LIMIT_TIMED_KEY, DEFAULT_LIMIT_TIMED)
}

export function setStatsAiLimitTimed(n) {
  return writeLimitMeta(STATS_AI_LIMIT_TIMED_KEY, n, DEFAULT_LIMIT_TIMED)
}

/** legacy 家用永久 */
export function getStatsAiLimitLegacy() {
  return readLimitMeta(STATS_AI_LIMIT_LEGACY_KEY, DEFAULT_LIMIT_LEGACY)
}

export function setStatsAiLimitLegacy(n) {
  return writeLimitMeta(STATS_AI_LIMIT_LEGACY_KEY, n, DEFAULT_LIMIT_LEGACY)
}

/** internal 内部：默认不限 */
export function getStatsAiLimitInternal() {
  return readLimitMeta(STATS_AI_LIMIT_INTERNAL_KEY, DEFAULT_LIMIT_INTERNAL)
}

export function setStatsAiLimitInternal(n) {
  return writeLimitMeta(STATS_AI_LIMIT_INTERNAL_KEY, n, DEFAULT_LIMIT_INTERNAL)
}

/** @deprecated 旧接口：等同 timed */
export function getStatsAiDailyLimit() {
  return getStatsAiLimitTimed()
}

/** @deprecated */
export function setStatsAiDailyLimit(n) {
  return setStatsAiLimitTimed(n)
}

export function getStatsAiCooldownSec() {
  const raw = getAppMeta(STATS_AI_COOLDOWN_KEY)
  if (raw == null || raw === '') return DEFAULT_COOLDOWN_SEC
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0) return DEFAULT_COOLDOWN_SEC
  return Math.min(300, Math.floor(n))
}

export function setStatsAiCooldownSec(n) {
  const v = Number(n)
  const clamped = !Number.isFinite(v) || v < 0 ? DEFAULT_COOLDOWN_SEC : Math.min(300, Math.floor(v))
  setAppMeta(STATS_AI_COOLDOWN_KEY, String(clamped))
  return clamped
}

function familyPlan(familyId) {
  const row = db.prepare('SELECT plan FROM family WHERE id = ?').get(familyId)
  return String(row?.plan || 'legacy')
}

/** 按套餐解析每日 AI 次数：0=不限 */
export function getStatsAiDailyLimitForPlan(plan) {
  const p = String(plan || 'legacy')
  if (p === 'internal') return getStatsAiLimitInternal()
  if (p === 'legacy') return getStatsAiLimitLegacy()
  // trial / paid / 其他有天数
  return getStatsAiLimitTimed()
}

function todayLocal() {
  return dayjs().format('YYYY-MM-DD')
}

function getUsageRow(familyId, day = todayLocal()) {
  ensureUsageTables()
  return (
    db.prepare('SELECT count, last_at AS lastAt FROM stats_ai_usage WHERE family_id = ? AND day = ?').get(
      familyId,
      day
    ) || { count: 0, lastAt: null }
  )
}

export function getStatsAiAdminStatus() {
  const enabled = getAppMetaBool(STATS_AI_META_KEY, false)
  const keyConfigured = siliconflowConfigured()
  return {
    enabled,
    keyConfigured,
    effective: enabled && keyConfigured,
    model: siliconflowModel(),
    limitTimed: getStatsAiLimitTimed(),
    limitLegacy: getStatsAiLimitLegacy(),
    limitInternal: getStatsAiLimitInternal(),
    /** 兼容旧前端字段 */
    dailyLimit: getStatsAiLimitTimed(),
    cooldownSec: getStatsAiCooldownSec(),
    maxDailyLimit: MAX_DAILY_LIMIT,
  }
}

export function getStatsAiFamilyStatus(familyId) {
  const enabled = isStatsAiFeatureOn()
  const plan = familyPlan(familyId)
  const dailyLimit = getStatsAiDailyLimitForPlan(plan)
  const used = getUsageRow(familyId).count || 0
  return {
    enabled,
    plan,
    dailyLimit,
    usedToday: used,
    remaining: dailyLimit === 0 ? null : Math.max(0, dailyLimit - used),
    cooldownSec: getStatsAiCooldownSec(),
  }
}

function num(v, digits = 1) {
  const n = Number(v)
  if (!Number.isFinite(n)) return null
  return Math.round(n * 10 ** digits) / 10 ** digits
}

function clampStr(s, max = 80) {
  const t = String(s || '').trim()
  if (!t) return ''
  return t.length > max ? t.slice(0, max) : t
}

/** 清洗前端提交的摘要，只保留安全数字与短标签 */
export function sanitizeStatsSummary(raw) {
  const s = raw && typeof raw === 'object' ? raw : {}
  const types = {}
  if (s.feedingTypes && typeof s.feedingTypes === 'object') {
    for (const [k, v] of Object.entries(s.feedingTypes)) {
      const key = clampStr(k, 40)
      const ml = num(v, 0)
      if (key && ml != null) types[key] = ml
    }
  }
  return {
    ageDays: num(s.ageDays, 0),
    rangeLabel: clampStr(s.rangeLabel, 60),
    feeding: {
      avgMlPerDay: num(s.feeding?.avgMlPerDay, 0),
      refMin: num(s.feeding?.refMin, 0),
      refMax: num(s.feeding?.refMax, 0),
      assess: clampStr(s.feeding?.assess, 120),
      avgIntervalHours: num(s.feeding?.avgIntervalHours, 1),
      maxIntervalHours: num(s.feeding?.maxIntervalHours, 1),
      intervalAssess: clampStr(s.feeding?.intervalAssess, 120),
      types,
    },
    sleep: {
      avgMinutes: num(s.sleep?.avgMinutes, 0),
      assess: clampStr(s.sleep?.assess, 120),
    },
    diaper: {
      avgPoopPerDay: num(s.diaper?.avgPoopPerDay, 1),
    },
    spit: {
      avgMlPerDay: num(s.spit?.avgMlPerDay, 0),
    },
    temperature: {
      maxC: num(s.temperature?.maxC, 1),
      feverCount: num(s.temperature?.feverCount, 0),
    },
    growth: {
      latestWeightKg: num(s.growth?.latestWeightKg, 2),
      latestHeightCm: num(s.growth?.latestHeightCm, 1),
    },
    highlights: Array.isArray(s.highlights)
      ? s.highlights.slice(0, 8).map((h) => ({
          title: clampStr(h?.title, 20),
          value: clampStr(h?.value, 40),
          hint: clampStr(h?.hint, 100),
          level: clampStr(h?.level, 16),
        }))
      : [],
    notes: clampStr(s.notes, 200),
  }
}

function fingerprintSummary(summary) {
  const stable = JSON.stringify(summary)
  return crypto.createHash('sha256').update(stable).digest('hex').slice(0, 32)
}

function formatSummaryForPrompt(summary) {
  const lines = []
  lines.push(`宝宝日龄：${summary.ageDays ?? '未知'} 天`)
  lines.push(`统计区间：${summary.rangeLabel || '未说明'}`)
  const f = summary.feeding || {}
  lines.push(
    `喂奶日均：${f.avgMlPerDay ?? '—'} ml（参考 ${f.refMin ?? '—'}-${f.refMax ?? '—'} ml/天）；对照说明：${f.assess || '无'}`
  )
  if (f.avgIntervalHours != null) {
    lines.push(
      `喂奶间隔日均 ${f.avgIntervalHours} h，当日最长 ${f.maxIntervalHours ?? '—'} h；${f.intervalAssess || ''}`
    )
  }
  if (f.types && Object.keys(f.types).length) {
    lines.push(`喂奶类型合计(ml)：${JSON.stringify(f.types)}`)
  }
  const sl = summary.sleep || {}
  if (sl.avgMinutes != null) {
    lines.push(`睡眠日均：${sl.avgMinutes} 分钟；${sl.assess || ''}`)
  }
  const d = summary.diaper || {}
  if (d.avgPoopPerDay != null) lines.push(`大便日均约 ${d.avgPoopPerDay} 次`)
  const sp = summary.spit || {}
  if (sp.avgMlPerDay != null) lines.push(`吐奶日均约 ${sp.avgMlPerDay} ml`)
  const t = summary.temperature || {}
  if (t.maxC != null || t.feverCount) {
    lines.push(`体温最高 ${t.maxC ?? '—'}°C，≥38°C ${t.feverCount ?? 0} 次`)
  }
  const g = summary.growth || {}
  if (g.latestWeightKg != null || g.latestHeightCm != null) {
    lines.push(`最近体重 ${g.latestWeightKg ?? '—'} kg，身长 ${g.latestHeightCm ?? '—'} cm`)
  }
  if (summary.highlights?.length) {
    lines.push('区间结论卡：')
    for (const h of summary.highlights) {
      lines.push(`- ${h.title}: ${h.value}（${h.hint}）[${h.level}]`)
    }
  }
  if (summary.notes) lines.push(`补充：${summary.notes}`)
  return lines.join('\n')
}

const SYSTEM_PROMPT = `你是家庭宝宝成长记录 App 的数据解读助手。根据用户给出的【已汇总统计数字】写中文解读。

硬性要求：
1. 只使用给定数字，不得编造未出现的测量值或诊断。
2. 语气平和、口语化、温暖，面向父母；全文约 130～240 字。
3. 必须分成 2～4 个短段落，段与段之间空一行；每段 1～2 句，不要写成一整大段。
4. 建议按主题分段：先总述；再喂奶量/间隔；再睡眠或其他有数据的项；可有一句轻提醒（含估算或记录可能不全）。没有数据的主题直接跳过。
5. 可对照参考区间做「大致偏少/正常/偏多」描述，并点到个体差异、按需喂养。
6. 最后一小段（1 句即可）给父母一点真诚鼓励：肯定坚持记录、细心照顾；若指标大致正常可说继续保持；若略有波动也温和安抚，勿焦虑、勿空洞鸡汤或夸张赞美。
7. 禁止给出用药、停奶、就医决策；不要写「仅供参考」「不能代替医生」等免责声明（界面会单独展示）。
8. 不要用 Markdown、标题、编号或项目符号。`

function readCache(familyId, fingerprint) {
  ensureUsageTables()
  return db
    .prepare(
      `SELECT text, model, created_at AS createdAt FROM stats_ai_cache
       WHERE family_id = ? AND fingerprint = ?`
    )
    .get(familyId, fingerprint)
}

function writeCache(familyId, fingerprint, text, model) {
  ensureUsageTables()
  db.prepare(
    `INSERT INTO stats_ai_cache (family_id, fingerprint, text, model, created_at)
     VALUES (?, ?, ?, ?, datetime('now', 'localtime'))
     ON CONFLICT(family_id, fingerprint) DO UPDATE SET
       text = excluded.text,
       model = excluded.model,
       created_at = excluded.created_at`
  ).run(familyId, fingerprint, text, model || null)
}

function bumpUsage(familyId) {
  ensureUsageTables()
  const day = todayLocal()
  const now = dayjs().format('YYYY-MM-DD HH:mm:ss')
  db.prepare(
    `INSERT INTO stats_ai_usage (family_id, day, count, last_at)
     VALUES (?, ?, 1, ?)
     ON CONFLICT(family_id, day) DO UPDATE SET
       count = count + 1,
       last_at = excluded.last_at`
  ).run(familyId, day, now)
}

function assertCooldown(familyId) {
  const cooldown = getStatsAiCooldownSec()
  if (cooldown <= 0) return
  const row = getUsageRow(familyId)
  if (!row.lastAt) return
  const last = dayjs(row.lastAt)
  if (!last.isValid()) return
  const elapsed = dayjs().diff(last, 'second')
  if (elapsed < cooldown) {
    const wait = cooldown - elapsed
    const err = new Error(`操作太快，请 ${wait} 秒后再试`)
    err.status = 429
    err.waitSec = wait
    throw err
  }
}

function assertQuota(familyId) {
  const plan = familyPlan(familyId)
  const limit = getStatsAiDailyLimitForPlan(plan)
  if (limit === 0) return
  const used = getUsageRow(familyId).count || 0
  if (used >= limit) {
    const err = new Error(`今日 AI 解读已用完（${limit} 次），明天再来吧`)
    err.status = 429
    throw err
  }
}

function usagePayload(familyId, extra = {}) {
  const plan = familyPlan(familyId)
  const dailyLimit = getStatsAiDailyLimitForPlan(plan)
  const usedToday = getUsageRow(familyId).count || 0
  return {
    plan,
    dailyLimit,
    usedToday,
    remaining: dailyLimit === 0 ? null : Math.max(0, dailyLimit - usedToday),
    cooldownSec: getStatsAiCooldownSec(),
    ...extra,
  }
}

/**
 * @param {number} familyId
 * @param {object} rawSummary
 */
export async function generateStatsInterpretation(familyId, rawSummary) {
  if (!isStatsAiFeatureOn()) {
    const err = new Error('AI 数据解读未开启')
    err.status = 403
    throw err
  }
  const id = Number(familyId)
  if (!id) {
    const err = new Error('家庭无效')
    err.status = 401
    throw err
  }

  const summary = sanitizeStatsSummary(rawSummary)
  const fp = fingerprintSummary(summary)

  const cached = readCache(id, fp)
  if (cached?.text) {
    return {
      text: cached.text,
      model: cached.model || siliconflowModel(),
      fromCache: true,
      ...usagePayload(id),
    }
  }

  assertCooldown(id)
  assertQuota(id)

  const userContent = `请根据下列统计摘要写解读（务必分段、空行；末段一句鼓励）：\n\n${formatSummaryForPrompt(summary)}`
  const text = await siliconflowChat({
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userContent },
    ],
    maxTokens: 500,
    temperature: 0.35,
  })

  bumpUsage(id)
  writeCache(id, fp, text, siliconflowModel())

  return {
    text,
    model: siliconflowModel(),
    fromCache: false,
    ...usagePayload(id),
  }
}
