/**
 * 校验 shared 领域包可加载，且前后端关键语义对齐。
 * 用法：cd backend && node scripts/verify-shared-parity.mjs
 */
import assert from 'node:assert/strict'
import dayjs from 'dayjs'
import {
  FEEDING_TYPES,
  TYPE_LABELS,
  FEEDING_TYPE_LABELS,
  FEEDING_TYPE_LABELS_SHORT,
  normalizeFormulaMixHkPct,
  feedingThresholdHours,
} from '../shared/feedingTypes.js'
import { estimateBreastMl, feedingVolumeMl } from '../shared/breastMilkEstimate.js'
import {
  FUTURE_GRACE_MINUTES,
  BACKFILL_FALLBACK_DAYS,
  parseAndValidateRecordTimestamp,
  recordTimestampBounds,
  clampRecordTimestamp,
} from '../shared/recordTimestamp.js'

assert.equal(FUTURE_GRACE_MINUTES, 5)
assert.equal(BACKFILL_FALLBACK_DAYS, 90)
assert.deepEqual([...FEEDING_TYPES], ['breast_milk', 'formula', 'pumped_milk', 'hydrolyzed_formula'])
assert.equal(TYPE_LABELS.breast_milk, '母乳')
assert.equal(FEEDING_TYPE_LABELS_SHORT.breast_milk, '母乳')
assert.equal(FEEDING_TYPE_LABELS.breast_milk, '母乳亲喂')
assert.equal(feedingThresholdHours('breast_milk'), 3.5)
assert.equal(normalizeFormulaMixHkPct('mix', 47), 50)

assert.equal(estimateBreastMl(5, 10), 75)
const vol = feedingVolumeMl({ type: 'breast_milk', duration: 5, amount: null }, 10)
assert.equal(vol.estimated, true)
assert.equal(vol.ml, 75)
const measured = feedingVolumeMl({ type: 'breast_milk', duration: 5, amount: 90 }, 10)
assert.equal(measured.estimated, false)
assert.equal(measured.ml, 90)

const now = dayjs('2026-09-18 12:00:00')
const okFuture = parseAndValidateRecordTimestamp('2026-09-18 12:03:00', null, now)
assert.equal(okFuture.ok, true)
const badFuture = parseAndValidateRecordTimestamp('2026-09-18 12:10:00', null, now)
assert.equal(badFuture.ok, false)

const bounds = recordTimestampBounds(null, now)
assert.ok(bounds.maxDayjs.isAfter(now) || bounds.maxDayjs.isSame(now.add(FUTURE_GRACE_MINUTES, 'minute')))
const clamped = clampRecordTimestamp(now.add(3, 'minute').toDate(), null, now)
assert.equal(dayjs(clamped).format('HH:mm'), '12:03')

console.log('verify-shared-parity: ok')
