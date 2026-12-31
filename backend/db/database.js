import { DatabaseSync } from 'node:sqlite'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'baby_tracker.db')
export const dataDir = path.dirname(dbPath)

fs.mkdirSync(dataDir, { recursive: true, mode: 0o777 })

function cleanStaleJournalOnly() {
  // 仅清理 rollback journal；切勿在 WAL 模式下删除 -wal/-shm，否则会丢未 checkpoint 的写入
  try {
    fs.unlinkSync(dbPath + '-journal')
  } catch {
    /* ignore */
  }
}

function assertWritable() {
  const probe = path.join(dataDir, '.write_probe')
  fs.writeFileSync(probe, 'ok')
  fs.unlinkSync(probe)
}

function resolveJournalMode() {
  const raw = String(process.env.SQLITE_JOURNAL_MODE || 'WAL').trim().toUpperCase()
  const allowed = new Set(['WAL', 'DELETE', 'TRUNCATE', 'PERSIST', 'MEMORY', 'OFF'])
  if (!allowed.has(raw)) {
    console.warn(`[DB] 未知 SQLITE_JOURNAL_MODE=${raw}，回退 WAL`)
    return 'WAL'
  }
  if (raw === 'MEMORY' || raw === 'OFF') {
    console.warn(`[DB] journal_mode=${raw} 断电易丢数据，生产请用 WAL`)
  }
  return raw
}

function quarantineCorruptDb() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    const src = dbPath + suffix
    if (!fs.existsSync(src)) continue
    const dest = `${dbPath}.corrupt-${stamp}${suffix}`
    try {
      fs.renameSync(src, dest)
      console.error(`[DB] 已隔离可疑文件 → ${dest}`)
    } catch (err) {
      console.error(`[DB] 隔离失败 ${src}:`, err.message)
    }
  }
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS family (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    baby_name TEXT NOT NULL DEFAULT '宝宝',
    birth_date TEXT NOT NULL,
    gender TEXT NOT NULL DEFAULT 'boy',
    quick_token TEXT,
    quick_member_role TEXT NOT NULL DEFAULT '妈妈',
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL REFERENCES family(id),
    role TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    UNIQUE(family_id, role)
  );

  CREATE TABLE IF NOT EXISTS feeding_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL REFERENCES family(id),
    member_id INTEGER REFERENCES members(id),
    timestamp TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('breast_milk', 'formula', 'pumped_milk', 'hydrolyzed_formula')),
    amount REAL,
    duration INTEGER,
    remark TEXT,
    formula_region TEXT,
    formula_mix_hk_pct INTEGER,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS diaper_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL REFERENCES family(id),
    member_id INTEGER REFERENCES members(id),
    timestamp TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('pee', 'poop', 'both')),
    color TEXT,
    texture TEXT,
    remark TEXT,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS sleep_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL REFERENCES family(id),
    member_id INTEGER REFERENCES members(id),
    start_time TEXT NOT NULL,
    end_time TEXT,
    duration INTEGER,
    position TEXT,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS temperature_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL REFERENCES family(id),
    member_id INTEGER REFERENCES members(id),
    timestamp TEXT NOT NULL,
    value REAL NOT NULL,
    method TEXT DEFAULT 'armpit',
    ambient REAL,
    remark TEXT,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS notification_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL REFERENCES family(id),
    type TEXT NOT NULL,
    threshold_hours REAL NOT NULL,
    sent_date TEXT NOT NULL,
    sent_at TEXT DEFAULT (datetime('now', 'localtime')),
    UNIQUE(family_id, type, sent_date, threshold_hours)
  );

  CREATE TABLE IF NOT EXISTS growth_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL REFERENCES family(id),
    member_id INTEGER REFERENCES members(id),
    record_date TEXT NOT NULL,
    weight REAL,
    height REAL,
    head_circumference REAL,
    remark TEXT,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    UNIQUE(family_id, record_date)
  );

  CREATE TABLE IF NOT EXISTS pumping_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL REFERENCES family(id),
    member_id INTEGER REFERENCES members(id),
    timestamp TEXT NOT NULL,
    amount_left REAL,
    amount_right REAL,
    amount_total REAL NOT NULL,
    duration INTEGER,
    remark TEXT,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS medicine_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL REFERENCES family(id),
    member_id INTEGER REFERENCES members(id),
    timestamp TEXT NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'supplement' CHECK(category IN ('medicine', 'supplement')),
    dose TEXT,
    remark TEXT,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS awake_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL REFERENCES family(id),
    member_id INTEGER REFERENCES members(id),
    timestamp TEXT NOT NULL,
    remark TEXT,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS medicine_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL REFERENCES family(id),
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'supplement' CHECK(category IN ('medicine', 'supplement')),
    dose TEXT,
    times_json TEXT NOT NULL DEFAULT '[]',
    frequency TEXT NOT NULL DEFAULT 'daily',
    frequency_params TEXT NOT NULL DEFAULT '{}',
    notes TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL REFERENCES family(id),
    member_id INTEGER REFERENCES members(id),
    photo_date TEXT NOT NULL,
    caption TEXT,
    filename TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS photo_day_likes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL REFERENCES family(id),
    member_id INTEGER NOT NULL REFERENCES members(id),
    photo_date TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    UNIQUE(family_id, member_id, photo_date)
  );

  CREATE TABLE IF NOT EXISTS photo_day_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL REFERENCES family(id),
    member_id INTEGER NOT NULL REFERENCES members(id),
    photo_date TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS spit_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL REFERENCES family(id),
    member_id INTEGER REFERENCES members(id),
    timestamp TEXT NOT NULL,
    amount REAL NOT NULL,
    overflow INTEGER NOT NULL DEFAULT 0,
    projectile INTEGER NOT NULL DEFAULT 0,
    nose INTEGER NOT NULL DEFAULT 0,
    calm_after INTEGER NOT NULL DEFAULT 1,
    material_normal INTEGER NOT NULL DEFAULT 1,
    remark TEXT,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS diet_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL REFERENCES family(id),
    member_id INTEGER REFERENCES members(id),
    timestamp TEXT NOT NULL,
    food TEXT NOT NULL,
    amount REAL,
    unit TEXT,
    remark TEXT,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS vaccine_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL REFERENCES family(id),
    vaccine_key TEXT NOT NULL,
    given INTEGER NOT NULL DEFAULT 0,
    given_date TEXT,
    member_id INTEGER REFERENCES members(id),
    updated_at TEXT DEFAULT (datetime('now', 'localtime')),
    UNIQUE(family_id, vaccine_key)
  );

  CREATE TABLE IF NOT EXISTS allergy_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL UNIQUE REFERENCES family(id),
    active INTEGER NOT NULL DEFAULT 1,
    template_key TEXT NOT NULL DEFAULT 'hydro_reintro_2026',
    plan_start TEXT,
    phase_dates_json TEXT NOT NULL DEFAULT '{}',
    paused INTEGER NOT NULL DEFAULT 0,
    p4_food_index INTEGER NOT NULL DEFAULT 0,
    p4_subphase TEXT NOT NULL DEFAULT 'observe',
    p4_day INTEGER NOT NULL DEFAULT 1,
    avoided_foods_json TEXT NOT NULL DEFAULT '[]',
    notify_enabled INTEGER NOT NULL DEFAULT 1,
    notes TEXT,
    updated_at TEXT DEFAULT (datetime('now', 'localtime')),
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS allergy_plan_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL REFERENCES family(id),
    plan_id INTEGER NOT NULL REFERENCES allergy_plans(id),
    member_id INTEGER REFERENCES members(id),
    at TEXT NOT NULL,
    kind TEXT NOT NULL,
    payload_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE INDEX IF NOT EXISTS idx_feeding_family_ts ON feeding_records(family_id, timestamp DESC);
  CREATE INDEX IF NOT EXISTS idx_diaper_family_ts ON diaper_records(family_id, timestamp DESC);
  CREATE INDEX IF NOT EXISTS idx_sleep_family_ts ON sleep_records(family_id, start_time DESC);
  CREATE INDEX IF NOT EXISTS idx_temp_family_ts ON temperature_records(family_id, timestamp DESC);
  CREATE INDEX IF NOT EXISTS idx_growth_family_date ON growth_records(family_id, record_date DESC);
  CREATE INDEX IF NOT EXISTS idx_pumping_family_ts ON pumping_records(family_id, timestamp DESC);
  CREATE INDEX IF NOT EXISTS idx_medicine_family_ts ON medicine_records(family_id, timestamp DESC);
  CREATE INDEX IF NOT EXISTS idx_awake_family_ts ON awake_records(family_id, timestamp DESC);
  CREATE INDEX IF NOT EXISTS idx_medicine_plans_family ON medicine_plans(family_id);
  CREATE INDEX IF NOT EXISTS idx_photos_family_date ON photos(family_id, photo_date DESC, id DESC);
  CREATE INDEX IF NOT EXISTS idx_photo_likes_day ON photo_day_likes(family_id, photo_date);
  CREATE INDEX IF NOT EXISTS idx_photo_comments_day ON photo_day_comments(family_id, photo_date, id);
  CREATE TABLE IF NOT EXISTS solid_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL REFERENCES family(id),
    member_id INTEGER REFERENCES members(id),
    timestamp TEXT NOT NULL,
    food TEXT NOT NULL,
    amount REAL,
    unit TEXT,
    texture TEXT,
    is_new INTEGER NOT NULL DEFAULT 0,
    reaction TEXT,
    remark TEXT,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );

  CREATE INDEX IF NOT EXISTS idx_spit_family_ts ON spit_records(family_id, timestamp DESC);
  CREATE INDEX IF NOT EXISTS idx_solid_family_ts ON solid_records(family_id, timestamp DESC);
  CREATE INDEX IF NOT EXISTS idx_solid_family_food ON solid_records(family_id, food);
  CREATE INDEX IF NOT EXISTS idx_diet_family_ts ON diet_records(family_id, timestamp DESC);
  CREATE INDEX IF NOT EXISTS idx_diet_family_food ON diet_records(family_id, food);
  CREATE INDEX IF NOT EXISTS idx_vaccine_family_key ON vaccine_records(family_id, vaccine_key);
  CREATE INDEX IF NOT EXISTS idx_allergy_plans_family ON allergy_plans(family_id);
  CREATE INDEX IF NOT EXISTS idx_allergy_events_family ON allergy_plan_events(family_id, at DESC);

  CREATE TABLE IF NOT EXISTS vault_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    family_id INTEGER NOT NULL REFERENCES family(id),
    member_id INTEGER REFERENCES members(id),
    timestamp TEXT NOT NULL,
    direction TEXT NOT NULL CHECK(direction IN ('in', 'out')),
    amount_cents INTEGER NOT NULL,
    category TEXT NOT NULL,
    party TEXT,
    remark TEXT,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );
  CREATE INDEX IF NOT EXISTS idx_vault_family_ts ON vault_records(family_id, timestamp DESC);

  CREATE TABLE IF NOT EXISTS admin_audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT NOT NULL,
    family_id INTEGER,
    family_code TEXT,
    baby_name TEXT,
    detail TEXT,
    ip TEXT,
    created_at TEXT DEFAULT (datetime('now', 'localtime'))
  );
  CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_log(created_at DESC);

  CREATE TABLE IF NOT EXISTS invites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    max_uses INTEGER NOT NULL DEFAULT 1,
    used_count INTEGER NOT NULL DEFAULT 0,
    grant_days INTEGER NOT NULL DEFAULT 30,
    note TEXT,
    expires_at TEXT,
    revoked INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now', 'localtime')),
    last_used_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_invites_code ON invites(code);
`

function runMigrations(db) {
  const migrations = [
    'ALTER TABLE sleep_records ADD COLUMN position TEXT',
    'ALTER TABLE family ADD COLUMN notify_new_record INTEGER NOT NULL DEFAULT 0',
    "ALTER TABLE family ADD COLUMN gender TEXT NOT NULL DEFAULT 'boy'",
    'ALTER TABLE family ADD COLUMN quick_token TEXT',
    "ALTER TABLE family ADD COLUMN quick_member_role TEXT NOT NULL DEFAULT '妈妈'",
    'ALTER TABLE family ADD COLUMN night_auto INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE family ADD COLUMN weekly_summary_push INTEGER NOT NULL DEFAULT 0',
    "ALTER TABLE medicine_plans ADD COLUMN frequency TEXT NOT NULL DEFAULT 'daily'",
    "ALTER TABLE medicine_plans ADD COLUMN frequency_params TEXT NOT NULL DEFAULT '{}'",
    'ALTER TABLE medicine_plans ADD COLUMN notes TEXT',
    'ALTER TABLE feeding_records ADD COLUMN formula_region TEXT',
    'ALTER TABLE feeding_records ADD COLUMN formula_mix_hk_pct INTEGER',
    "ALTER TABLE family ADD COLUMN vaccine_je_path TEXT NOT NULL DEFAULT 'live'",
    "ALTER TABLE family ADD COLUMN vaccine_hepa_path TEXT NOT NULL DEFAULT 'live'",
    'ALTER TABLE temperature_records ADD COLUMN ambient REAL',
    'ALTER TABLE allergy_plans ADD COLUMN plan_start TEXT',
    "ALTER TABLE allergy_plans ADD COLUMN p4_foods_json TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE family ADD COLUMN plan TEXT NOT NULL DEFAULT 'legacy'",
    'ALTER TABLE family ADD COLUMN expires_at TEXT',
    'ALTER TABLE family ADD COLUMN invite_id INTEGER',
    'ALTER TABLE family ADD COLUMN allergy_baby INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE family ADD COLUMN bark_device_keys TEXT',
    'ALTER TABLE family ADD COLUMN use_server_bark INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE family ADD COLUMN notify_feeding_overdue INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE family ADD COLUMN vault_enabled INTEGER NOT NULL DEFAULT 0',
  ]
  for (const sql of migrations) {
    try { db.exec(sql) } catch { /* column exists */ }
  }
  migrateFeedingHydrolyzedType(db)
  migrateMojibakeMemberRoles(db)
  migrateClearDietRecordsOnce(db)
  migrateExistingFamiliesAsLegacy(db)
  migrateAllergyBabyBackfill(db)
  migrateBarkFamilyScope(db)
}

/**
 * Bark 按家庭隔离：仅最早创建家庭沿用服务器全局 Key 并默认开超时提醒；
 * 新家庭默认不开、也不走全局 Key，避免超时推送到机主手机。
 */
function migrateBarkFamilyScope(db) {
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS app_meta (k TEXT PRIMARY KEY, v TEXT)`)
    const row = db.prepare(`SELECT v FROM app_meta WHERE k = 'bark_family_scope_v1'`).get()
    if (row) return
    const owner = db.prepare(`SELECT id FROM family ORDER BY id ASC LIMIT 1`).get()
    if (owner) {
      db.prepare(
        `UPDATE family
         SET use_server_bark = 1, notify_feeding_overdue = 1
         WHERE id = ?`
      ).run(owner.id)
      db.prepare(
        `UPDATE family
         SET use_server_bark = 0, notify_feeding_overdue = 0
         WHERE id != ?`
      ).run(owner.id)
      console.log(`[DB] Bark 已按家庭隔离：仅家庭 #${owner.id} 使用服务器推送`)
    }
    db.prepare(
      `INSERT INTO app_meta (k, v) VALUES ('bark_family_scope_v1', datetime('now','localtime'))`
    ).run()
  } catch (err) {
    console.warn('[DB] bark family scope skipped:', err.message)
  }
}

/** 已有转奶计划或水解喂养记录的家庭，默认打开过敏宝宝，避免升级后丢入口 */
function migrateAllergyBabyBackfill(db) {
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS app_meta (k TEXT PRIMARY KEY, v TEXT)`)
    const row = db.prepare(`SELECT v FROM app_meta WHERE k = 'allergy_baby_backfill_v1'`).get()
    if (row) return
    db.prepare(
      `UPDATE family SET allergy_baby = 1
       WHERE id IN (SELECT DISTINCT family_id FROM allergy_plans)
          OR id IN (
            SELECT DISTINCT family_id FROM feeding_records
            WHERE type = 'hydrolyzed_formula'
          )`
    ).run()
    db.prepare(
      `INSERT INTO app_meta (k, v) VALUES ('allergy_baby_backfill_v1', datetime('now','localtime'))`
    ).run()
    console.log('[DB] 已为既有过敏/水解家庭打开 allergy_baby')
  } catch (err) {
    console.warn('[DB] allergy_baby 回填跳过:', err.message)
  }
}

/** 商业化前已存在的家庭标为 legacy，永久可用、无需邀请码 */
function migrateExistingFamiliesAsLegacy(db) {
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS app_meta (k TEXT PRIMARY KEY, v TEXT)`)
    const row = db.prepare(`SELECT v FROM app_meta WHERE k = 'family_plan_legacy_backfill_v1'`).get()
    if (row) return
    // 仅把尚未写过 plan / 仍是默认 legacy 且无到期的家庭钉死为 legacy（保险）
    db.prepare(
      `UPDATE family SET plan = 'legacy', expires_at = NULL
       WHERE COALESCE(plan, 'legacy') = 'legacy'`
    ).run()
    db.prepare(
      `INSERT INTO app_meta (k, v) VALUES ('family_plan_legacy_backfill_v1', datetime('now','localtime'))`
    ).run()
    console.log('[DB] 现有家庭已标记为 legacy（永久可用）')
  } catch (err) {
    console.warn('[DB] legacy family backfill skipped:', err.message)
  }
}

/** 转奶改版：旧妈妈饮食记录按产品要求清空一次 */
function migrateClearDietRecordsOnce(db) {
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS app_meta (k TEXT PRIMARY KEY, v TEXT)`)
    const row = db.prepare(`SELECT v FROM app_meta WHERE k = 'diet_cleared_for_milk_plan_v1'`).get()
    if (row) return
    db.exec(`DELETE FROM diet_records`)
    db.prepare(
      `INSERT INTO app_meta (k, v) VALUES ('diet_cleared_for_milk_plan_v1', datetime('now','localtime'))`
    ).run()
    console.log('[DB] 已清空旧 diet_records（转奶改版）')
  } catch (err) {
    console.warn('[DB] clear diet skipped:', err.message)
  }
}

/** 修复角色名被二次 UTF-8 编码的乱码（如 妈妈 → å¦ˆå¦ˆ），并合并重复成员 */
function migrateMojibakeMemberRoles(db) {
  const members = db.prepare('SELECT id, family_id, role FROM members').all()
  const MEMBER_TABLES = [
    'feeding_records',
    'diaper_records',
    'sleep_records',
    'temperature_records',
    'pumping_records',
    'medicine_records',
    'growth_records',
    'awake_records',
    'spit_records',
    'solid_records',
    'diet_records',
    'vaccine_records',
    'vault_records',
    'photos',
    'photo_day_likes',
    'photo_day_comments',
  ]

  function decodeMojibake(role) {
    const s = String(role || '')
    if (![...s].every((c) => c.charCodeAt(0) <= 0xff)) return null
    if (!/[àáâãäåæçèéêëìíîïðñòóôõöøùúûüýþÿÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝÞß¦]/.test(s)) {
      return null
    }
    try {
      const decoded = Buffer.from([...s].map((c) => c.charCodeAt(0))).toString('utf8')
      if (!decoded || decoded === s || decoded.includes('\uFFFD')) return null
      if (!/^[\u4e00-\u9fffA-Za-z0-9·\s]{1,20}$/.test(decoded)) return null
      return decoded
    } catch {
      return null
    }
  }

  for (const m of members) {
    const fixed = decodeMojibake(m.role)
    if (!fixed) continue

    const existing = db
      .prepare('SELECT id FROM members WHERE family_id = ? AND role = ? AND id != ?')
      .get(m.family_id, fixed, m.id)

    if (existing) {
      for (const table of MEMBER_TABLES) {
        try {
          db.prepare(`UPDATE ${table} SET member_id = ? WHERE member_id = ?`).run(existing.id, m.id)
        } catch {
          /* table may miss column in old DBs */
        }
      }
      db.prepare('DELETE FROM members WHERE id = ?').run(m.id)
      console.log(`[DB] 合并乱码成员 #${m.id} → #${existing.id}（${fixed}）`)
    } else {
      db.prepare('UPDATE members SET role = ? WHERE id = ?').run(fixed, m.id)
      console.log(`[DB] 修复成员角色 #${m.id}: ${JSON.stringify(m.role)} → ${fixed}`)
    }
  }

  const families = db.prepare('SELECT id, quick_member_role FROM family').all()
  for (const f of families) {
    const fixed = decodeMojibake(f.quick_member_role)
    if (fixed) {
      db.prepare('UPDATE family SET quick_member_role = ? WHERE id = ?').run(fixed, f.id)
    }
  }
}

/** SQLite 无法直接改 CHECK：重建表以允许深度水解奶粉 */
function migrateFeedingHydrolyzedType(db) {
  const row = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'feeding_records'`)
    .get()
  if (!row?.sql || row.sql.includes('hydrolyzed_formula')) return

  db.exec(`
    CREATE TABLE feeding_records_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      family_id INTEGER NOT NULL REFERENCES family(id),
      member_id INTEGER REFERENCES members(id),
      timestamp TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('breast_milk', 'formula', 'pumped_milk', 'hydrolyzed_formula')),
      amount REAL,
      duration INTEGER,
      remark TEXT,
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );
    INSERT INTO feeding_records_new
      (id, family_id, member_id, timestamp, type, amount, duration, remark, created_at)
    SELECT id, family_id, member_id, timestamp, type, amount, duration, remark, created_at
    FROM feeding_records;
    DROP TABLE feeding_records;
    ALTER TABLE feeding_records_new RENAME TO feeding_records;
    CREATE INDEX IF NOT EXISTS idx_feeding_family_ts ON feeding_records(family_id, timestamp DESC);
  `)
}

function openAndInit(attempt = 1) {
  let db = null
  try {
    assertWritable()
    cleanStaleJournalOnly()

    db = new DatabaseSync(dbPath, { timeout: 10000 })
    const journalMode = resolveJournalMode()
    db.exec(`PRAGMA journal_mode = ${journalMode}`)
    db.exec('PRAGMA foreign_keys = ON')
    db.exec('PRAGMA synchronous = NORMAL')
    if (journalMode === 'WAL') {
      db.exec('PRAGMA busy_timeout = 5000')
    }
    db.exec(SCHEMA)
    runMigrations(db)

    console.log(`[DB] 就绪 journal=${journalMode} path=${dbPath}`)
    return db
  } catch (err) {
    console.error(`[DB] 初始化失败 (第 ${attempt} 次):`, err.message)
    try {
      db?.close?.()
    } catch {
      /* ignore */
    }

    if (attempt === 1) {
      console.error('[DB] 将隔离现有库文件后重建空库（不会直接删除，可从 .corrupt-* 找回）')
      quarantineCorruptDb()
      return openAndInit(2)
    }

    console.error(`[DB] 数据目录: ${dataDir}`)
    console.error('[DB] 若需人工清空：备份 data/ 后设置 RESET_DB=1 再启动')
    throw err
  }
}

const db = openAndInit()

/** node:sqlite DatabaseSync 无 better-sqlite3 的 .transaction()，需手动 BEGIN */
export function runInTransaction(fn) {
  db.exec('BEGIN')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (err) {
    try {
      db.exec('ROLLBACK')
    } catch {
      /* ignore */
    }
    throw err
  }
}

export default db
