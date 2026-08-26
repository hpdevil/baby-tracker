import dayjs from 'dayjs'
import db from '../db/database.js'
import { notifyFeedingOverdue } from './notification.js'

const THRESHOLDS = {
  breast_milk: 3.5,
  formula: 4,
  pumped_milk: 4,
  hydrolyzed_formula: 4,
}

function getLastFeeding(familyId) {
  return db
    .prepare(
      `SELECT * FROM feeding_records
       WHERE family_id = ?
       ORDER BY timestamp DESC LIMIT 1`
    )
    .get(familyId)
}

function alreadyNotifiedToday(familyId, type, threshold) {
  const today = dayjs().format('YYYY-MM-DD')
  const row = db
    .prepare(
      `SELECT id FROM notification_log
       WHERE family_id = ? AND type = ? AND threshold_hours = ? AND sent_date = ?`
    )
    .get(familyId, type, threshold, today)
  return !!row
}

function logNotification(familyId, type, threshold) {
  const today = dayjs().format('YYYY-MM-DD')
  db.prepare(
    `INSERT OR IGNORE INTO notification_log (family_id, type, threshold_hours, sent_date)
     VALUES (?, ?, ?, ?)`
  ).run(familyId, type, threshold, today)
}

export function checkFeedingReminder(familyId, babyName) {
  const last = getLastFeeding(familyId)
  if (!last) return { overdue: false }

  const deltaHours = dayjs().diff(dayjs(last.timestamp), 'minute') / 60
  const threshold = THRESHOLDS[last.type] ?? 4

  if (deltaHours <= threshold) {
    return { overdue: false, deltaHours, threshold, lastType: last.type }
  }

  if (alreadyNotifiedToday(familyId, 'feeding_overdue', threshold)) {
    return { overdue: true, deltaHours, threshold, notified: false, reason: 'already_sent_today' }
  }

  logNotification(familyId, 'feeding_overdue', threshold)
  notifyFeedingOverdue(deltaHours, babyName).catch((err) =>
    console.error('[喂奶提醒] 推送异常:', err.message)
  )

  return { overdue: true, deltaHours, threshold, notified: true }
}

export function checkAllFamiliesReminders() {
  const families = db.prepare('SELECT id, baby_name FROM family').all()
  for (const family of families) {
    checkFeedingReminder(family.id, family.baby_name)
  }
}
