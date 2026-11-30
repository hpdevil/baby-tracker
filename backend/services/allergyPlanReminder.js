import dayjs from 'dayjs'
import db from '../db/database.js'
import { sendNotification } from './notification.js'
import {
  localYmd,
  resolveAllergyPlanToday,
  buildAllergyPlanReminders,
} from '../shared/allergyPlan.js'

function ageDays(family) {
  if (!family?.birth_date) return null
  return dayjs().startOf('day').diff(dayjs(family.birth_date).startOf('day'), 'day')
}

function alreadySent(familyId, type, sentDate) {
  return !!db
    .prepare(
      `SELECT id FROM notification_log
       WHERE family_id = ? AND type = ? AND sent_date = ? AND threshold_hours = 0`
    )
    .get(familyId, type, sentDate)
}

function markSent(familyId, type, sentDate) {
  db.prepare(
    `INSERT OR IGNORE INTO notification_log (family_id, type, threshold_hours, sent_date)
     VALUES (?, ?, 0, ?)`
  ).run(familyId, type, sentDate)
}

export function checkAllergyPlanReminders() {
  const families = db.prepare('SELECT * FROM family').all()
  let sent = 0

  for (const family of families) {
    const plan = db
      .prepare('SELECT * FROM allergy_plans WHERE family_id = ? AND active = 1')
      .get(family.id)
    if (!plan || plan.notify_enabled === 0) continue

    const resolved = resolveAllergyPlanToday(
      {
        plan_start: plan.plan_start,
        phase_dates: plan.phase_dates_json,
        paused: plan.paused,
        p4_food_index: plan.p4_food_index,
        p4_subphase: plan.p4_subphase,
        p4_day: plan.p4_day,
        p4_foods_json: plan.p4_foods_json,
        avoided_foods_json: plan.avoided_foods_json,
      },
      { today: localYmd(), ageDays: ageDays(family) }
    )

    const reminders = buildAllergyPlanReminders(resolved, { babyName: family.baby_name })
    const today = localYmd()
    for (const r of reminders) {
      if (alreadySent(family.id, r.type, today)) continue
      markSent(family.id, r.type, today)
      sendNotification(r.title, r.body, family).catch((err) =>
        console.error('[转奶提醒] 推送异常:', err.message)
      )
      sent += 1
      console.log(`[转奶提醒] ${family.baby_name} → ${r.type}`)
    }
  }

  return { sent }
}
