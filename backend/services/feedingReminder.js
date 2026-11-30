import dayjs from 'dayjs'
import db from '../db/database.js'
import { notifyFeedingOverdue } from './notification.js'
import { feedingThresholdHours } from '../lib/feedingTypes.js'

/** 同一段超时内，至少隔这么久才再推一次（覆盖白天响过、夜里仍超时） */
const OVERDUE_COOLDOWN_HOURS = 4

function getLastFeeding(familyId) {
  return db
    .prepare(
      `SELECT * FROM feeding_records
       WHERE family_id = ?
       ORDER BY timestamp DESC LIMIT 1`
    )
    .get(familyId)
}

function lastOverdueNotice(familyId, threshold) {
  return db
    .prepare(
      `SELECT id, sent_at, sent_date FROM notification_log
       WHERE family_id = ? AND type = ? AND threshold_hours = ?
       ORDER BY datetime(sent_at) DESC, id DESC LIMIT 1`
    )
    .get(familyId, 'feeding_overdue', threshold)
}

function recentlyNotified(familyId, threshold) {
  const row = lastOverdueNotice(familyId, threshold)
  if (!row?.sent_at) return false
  const sent = dayjs(String(row.sent_at).replace(' ', 'T'))
  if (!sent.isValid()) return false
  return dayjs().diff(sent, 'minute') < OVERDUE_COOLDOWN_HOURS * 60
}

function logNotification(familyId, threshold) {
  const today = dayjs().format('YYYY-MM-DD')
  const now = dayjs().format('YYYY-MM-DD HH:mm:ss')
  const existing = db
    .prepare(
      `SELECT id FROM notification_log
       WHERE family_id = ? AND type = ? AND threshold_hours = ? AND sent_date = ?`
    )
    .get(familyId, 'feeding_overdue', threshold, today)

  if (existing) {
    db.prepare(`UPDATE notification_log SET sent_at = ? WHERE id = ?`).run(now, existing.id)
  } else {
    db.prepare(
      `INSERT INTO notification_log (family_id, type, threshold_hours, sent_date, sent_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(familyId, 'feeding_overdue', threshold, today, now)
  }
}

export function checkFeedingReminder(family) {
  const familyId = family.id
  const babyName = family.baby_name

  if (!family.notify_feeding_overdue) {
    return { overdue: false, skipped: true, reason: 'notify_off' }
  }

  const last = getLastFeeding(familyId)
  if (!last) return { overdue: false }

  const deltaHours = dayjs().diff(dayjs(last.timestamp), 'minute') / 60
  const threshold = feedingThresholdHours(last.type)

  if (deltaHours <= threshold) {
    return { overdue: false, deltaHours, threshold, lastType: last.type }
  }

  if (recentlyNotified(familyId, threshold)) {
    return { overdue: true, deltaHours, threshold, notified: false, reason: 'cooldown' }
  }

  logNotification(familyId, threshold)
  notifyFeedingOverdue(deltaHours, babyName, family).catch((err) =>
    console.error('[喂奶提醒] 推送异常:', err.message)
  )

  return { overdue: true, deltaHours, threshold, notified: true }
}

export function checkAllFamiliesReminders() {
  const families = db
    .prepare(
      `SELECT id, baby_name, bark_device_keys, use_server_bark, notify_feeding_overdue, notify_new_record
       FROM family`
    )
    .all()
  for (const family of families) {
    checkFeedingReminder(family)
  }
}
