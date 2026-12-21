import dayjs from 'dayjs'
import db from '../db/database.js'
import {
  handRecordedSleepMinutes,
  buildSleepOverviewFields,
} from '../services/sleepEstimate.js'
import { feedingVolumeMl, estimateBreastMl } from '../lib/breastMilkEstimate.js'

function withMemberRole(row) {
  if (!row) return row
  const { member_role, formula_region, formula_mix_hk_pct, ...rest } = row
  return {
    ...rest,
    memberRole: member_role || null,
    formulaRegion: formula_region || null,
    formulaMixHkPct: formula_mix_hk_pct ?? null,
  }
}

/** @param {{ id: number, birth_date: string }} family */
export function buildDayPayload(family, day) {
  const familyId = family.id
  const today = dayjs().format('YYYY-MM-DD')
  const isToday = day === today
  const ageDays = Math.max(0, dayjs(day).diff(dayjs(family.birth_date), 'day'))
  const dayStart = dayjs(`${day} 00:00:00`)
  const dayEndExclusive = dayStart.add(1, 'day')
  const dayStartSql = dayStart.format('YYYY-MM-DD HH:mm:ss')
  const dayEndSql = dayEndExclusive.format('YYYY-MM-DD HH:mm:ss')

  const feedings = db
    .prepare(
      `SELECT f.id, f.timestamp, f.type, f.amount, f.duration, f.remark, f.formula_region, f.formula_mix_hk_pct,
              m.role as member_role, 'feeding' as record_type
       FROM feeding_records f
       LEFT JOIN members m ON f.member_id = m.id
       WHERE f.family_id = ? AND date(f.timestamp) = ?`
    )
    .all(familyId, day)
    .map((r) => {
      const row = withMemberRole(r)
      const vol = feedingVolumeMl(row, ageDays)
      const estimatedMl =
        row.type === 'breast_milk' && !(row.amount > 0) && row.duration
          ? estimateBreastMl(row.duration, ageDays)
          : null
      return { ...row, estimatedMl, volumeMl: vol.ml, volumeEstimated: vol.estimated }
    })

  const diapers = db
    .prepare(
      `SELECT d.id, d.timestamp, d.type, d.color, d.texture, d.remark,
              m.role as member_role, 'diaper' as record_type
       FROM diaper_records d
       LEFT JOIN members m ON d.member_id = m.id
       WHERE d.family_id = ? AND date(d.timestamp) = ?`
    )
    .all(familyId, day)
    .map(withMemberRole)

  const sleeps = db
    .prepare(
      `SELECT s.id, s.start_time as timestamp, s.start_time, s.end_time, s.duration, s.position,
              m.role as member_role, 'sleep' as record_type
       FROM sleep_records s
       LEFT JOIN members m ON s.member_id = m.id
       WHERE s.family_id = ?
         AND s.start_time < ?
         AND (s.end_time IS NULL OR s.end_time > ?)`
    )
    .all(familyId, dayEndSql, dayStartSql)
    .map(withMemberRole)

  const temperatures = db
    .prepare(
      `SELECT t.id, t.timestamp, t.value, t.method, t.remark,
              m.role as member_role, 'temperature' as record_type
       FROM temperature_records t
       LEFT JOIN members m ON t.member_id = m.id
       WHERE t.family_id = ? AND date(t.timestamp) = ?`
    )
    .all(familyId, day)
    .map(withMemberRole)

  const pumpings = db
    .prepare(
      `SELECT p.id, p.timestamp, p.amount_left, p.amount_right, p.amount_total, p.duration, p.remark,
              m.role as member_role, 'pumping' as record_type
       FROM pumping_records p
       LEFT JOIN members m ON p.member_id = m.id
       WHERE p.family_id = ? AND date(p.timestamp) = ?`
    )
    .all(familyId, day)
    .map(withMemberRole)

  const medicines = db
    .prepare(
      `SELECT med.id, med.timestamp, med.name, med.category, med.dose, med.remark,
              m.role as member_role, 'medicine' as record_type
       FROM medicine_records med
       LEFT JOIN members m ON med.member_id = m.id
       WHERE med.family_id = ? AND date(med.timestamp) = ?`
    )
    .all(familyId, day)
    .map(withMemberRole)

  const awakes = db
    .prepare(
      `SELECT a.id, a.timestamp, a.remark,
              m.role as member_role, 'awake' as record_type
       FROM awake_records a
       LEFT JOIN members m ON a.member_id = m.id
       WHERE a.family_id = ? AND date(a.timestamp) = ?`
    )
    .all(familyId, day)
    .map(withMemberRole)

  const spits = db
    .prepare(
      `SELECT s.id, s.timestamp, s.amount, s.overflow, s.projectile, s.nose, s.calm_after, s.material_normal, s.remark,
              m.role as member_role, 'spit' as record_type
       FROM spit_records s
       LEFT JOIN members m ON s.member_id = m.id
       WHERE s.family_id = ? AND date(s.timestamp) = ?`
    )
    .all(familyId, day)
    .map((r) => {
      const row = withMemberRole(r)
      return {
        ...row,
        overflow: !!row.overflow,
        projectile: !!row.projectile,
        nose: !!row.nose,
        calm_after: !!row.calm_after,
        material_normal: !!row.material_normal,
      }
    })

  const solids = db
    .prepare(
      `SELECT s.id, s.timestamp, s.food, s.amount, s.unit, s.texture, s.is_new, s.reaction, s.remark,
              m.role as member_role, 'solid' as record_type
       FROM solid_records s
       LEFT JOIN members m ON s.member_id = m.id
       WHERE s.family_id = ? AND date(s.timestamp) = ?`
    )
    .all(familyId, day)
    .map((r) => {
      const row = withMemberRole(r)
      return { ...row, is_new: !!row.is_new }
    })

  const timeline = [
    ...feedings,
    ...diapers,
    ...sleeps,
    ...temperatures,
    ...pumpings,
    ...medicines,
    ...awakes,
    ...spits,
    ...solids,
  ].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))

  let feedingMeasuredMl = 0
  let feedingEstimatedMl = 0
  for (const r of feedings) {
    const vol = feedingVolumeMl(r, ageDays)
    if (vol.estimated) feedingEstimatedMl += vol.ml
    else feedingMeasuredMl += vol.ml
  }
  const feedingTotalMl = feedingMeasuredMl + feedingEstimatedMl

  const pumpingTotalMl = pumpings.reduce((s, r) => s + (r.amount_total || 0), 0)
  const poopCount = diapers.filter((d) => d.type === 'poop' || d.type === 'both').length
  const peeCount = diapers.filter((d) => d.type === 'pee' || d.type === 'both').length
  const asOf = isToday ? dayjs() : dayjs(`${day} 23:59:59`)
  const elapsedMinutes = Math.max(0, Math.round((asOf.valueOf() - dayStart.valueOf()) / 60000))
  const handSleep = handRecordedSleepMinutes(familyId, day, { asOf })
  const sleepMinutes = handSleep
  const sleepCompare = buildSleepOverviewFields({
    handSleepMinutes: handSleep,
    elapsedMinutes,
    ageDays,
  })
  const lastTemp = temperatures.length
    ? [...temperatures].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))[0]
    : null

  const spitTotalMl = spits.reduce((s, r) => s + (Number(r.amount) || 0), 0)
  const spitCount = spits.length
  const lastSpit = spits.length
    ? [...spits].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))[0]
    : null

  const lastFeeding = db
    .prepare(
      `SELECT timestamp FROM feeding_records
       WHERE family_id = ? ORDER BY timestamp DESC LIMIT 1`
    )
    .get(familyId)
  const lastDiaper = db
    .prepare(
      `SELECT timestamp FROM diaper_records
       WHERE family_id = ? ORDER BY timestamp DESC LIMIT 1`
    )
    .get(familyId)
  const lastAwake = db
    .prepare(
      `SELECT timestamp FROM awake_records
       WHERE family_id = ? ORDER BY timestamp DESC LIMIT 1`
    )
    .get(familyId)
  const latestGrowth = db
    .prepare(
      `SELECT weight, height, record_date FROM growth_records
       WHERE family_id = ? ORDER BY record_date DESC LIMIT 1`
    )
    .get(familyId)

  return {
    date: day,
    isToday,
    timeline,
    overview: {
      feedingTotalMl,
      feedingMeasuredMl,
      feedingEstimatedMl,
      pumpingTotalMl,
      poopCount,
      peeCount,
      sleepMinutes,
      /** 与 sleepSoFarMinutes 同义：仅手记（含进行中） */
      estimatedSleepMinutes: handSleep,
      estimatedSleepMinutesFullDay: handSleep,
      awakeMinutes: null,
      awakeMinutesFullDay: null,
      ...sleepCompare,
      feedingCount: feedings.length,
      lastTemp: lastTemp?.value ?? null,
      tempCount: temperatures.length,
      medicineCount: medicines.length,
      awakeCount: awakes.length,
      spitCount,
      spitTotalMl,
      solidCount: solids.length,
      solidNewCount: solids.filter((s) => s.is_new).length,
      lastSpitAt: lastSpit?.timestamp ?? null,
      lastSpitAmount: lastSpit?.amount ?? null,
      lastFeedingAt: lastFeeding?.timestamp ?? null,
      lastDiaperAt: lastDiaper?.timestamp ?? null,
      lastAwakeAt: lastAwake?.timestamp ?? null,
      latestWeight: latestGrowth?.weight ?? null,
      latestHeight: latestGrowth?.height ?? null,
      latestGrowthDate: latestGrowth?.record_date ?? null,
    },
  }
}
