import fs from 'fs'
import path from 'path'
import db, { dbPath, dataDir } from '../db/database.js'

const KEEP_DAYS = Math.max(1, Number(process.env.BACKUP_KEEP_DAYS) || 14)

function backupDir() {
  const dir = process.env.BACKUP_DIR || path.join(dataDir, 'backups')
  fs.mkdirSync(dir, { recursive: true, mode: 0o777 })
  return dir
}

function stamp() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

/** 一致性快照：VACUUM INTO；失败则 checkpoint 后复制主库文件 */
export function runDataBackup(reason = 'manual') {
  const dir = backupDir()
  const name = `baby_tracker-${stamp()}.db`
  const dest = path.join(dir, name)

  try {
    try {
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    } catch {
      /* ignore */
    }
    // VACUUM INTO 需要 SQL 字符串字面量路径
    const escaped = dest.replace(/'/g, "''")
    db.exec(`VACUUM INTO '${escaped}'`)
  } catch (err) {
    console.warn(`[BACKUP] VACUUM INTO 失败，改用文件复制: ${err.message}`)
    fs.copyFileSync(dbPath, dest)
    for (const suffix of ['-wal', '-shm']) {
      const src = dbPath + suffix
      if (fs.existsSync(src)) {
        try {
          fs.copyFileSync(src, dest + suffix)
        } catch {
          /* ignore */
        }
      }
    }
  }

  pruneOldBackups(dir)
  const size = fs.statSync(dest).size
  console.log(`[BACKUP] ${reason} → ${dest} (${Math.round(size / 1024)} KB)`)
  return { path: dest, bytes: size }
}

function pruneOldBackups(dir) {
  const cutoff = Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000
  for (const name of fs.readdirSync(dir)) {
    if (!/^baby_tracker-.*\.db$/.test(name)) continue
    const full = path.join(dir, name)
    try {
      const st = fs.statSync(full)
      if (st.mtimeMs < cutoff) {
        fs.unlinkSync(full)
        for (const suffix of ['-wal', '-shm']) {
          try {
            fs.unlinkSync(full + suffix)
          } catch {
            /* ignore */
          }
        }
        console.log(`[BACKUP] 清理过期 ${name}`)
      }
    } catch {
      /* ignore */
    }
  }
}

export function checkpointAndClose() {
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  } catch {
    /* ignore */
  }
  try {
    db.close()
  } catch {
    /* ignore */
  }
}

export function startAutoBackup(cron) {
  if (String(process.env.AUTO_BACKUP || '1') === '0') {
    console.log('[BACKUP] 已关闭 AUTO_BACKUP=0')
    return
  }
  // 每天 03:15
  cron.schedule('15 3 * * *', () => {
    try {
      runDataBackup('daily')
    } catch (err) {
      console.error('[BACKUP] 日备失败:', err.message)
    }
  })
  console.log(`[BACKUP] 已启用日备 → ${backupDir()}（保留 ${KEEP_DAYS} 天）`)
}
