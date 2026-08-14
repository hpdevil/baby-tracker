/**
 * Sleep estimate interval rules + so-far / tip.
 * Run: nvm use 22 && node scripts/verify-sleep-estimate.mjs
 */
import dayjs from 'dayjs'
import {
  AWAKE_AFTER_WAKE_MIN,
  FALL_ASLEEP_AFTER_CARE_MIN,
  AWAKE_EXCESS_BUFFER_MIN,
  DAY_MINUTES,
  estimateSleepFromEvents,
  recommendedSleepMinutesByAgeDays,
  sleepTipForExcessAwake,
  buildSleepOverviewFields,
} from '../services/sleepEstimate.js'

function assert(cond, msg) {
  if (!cond) {
    console.error('FAIL:', msg)
    process.exitCode = 1
  } else {
    console.log('ok:', msg)
  }
}

const day = '2026-08-14'

// single awake at 10:00 → ~60 awake min (not 60+40 / not −20/+40)
{
  const r = estimateSleepFromEvents(
    [{ kind: 'awake', at: dayjs(`${day} 10:00:00`) }],
    day
  )
  assert(r.awakeMinutes === AWAKE_AFTER_WAKE_MIN, `single awake → ${AWAKE_AFTER_WAKE_MIN} min awake (got ${r.awakeMinutes})`)
  assert(r.eventCount === 1, 'single awake eventCount 1')
}

// single feed at 10:00 → ~25 awake min
{
  const r = estimateSleepFromEvents(
    [{ kind: 'care', at: dayjs(`${day} 10:00:00`) }],
    day
  )
  assert(r.awakeMinutes === FALL_ASLEEP_AFTER_CARE_MIN, `single care → ${FALL_ASLEEP_AFTER_CARE_MIN} min awake (got ${r.awakeMinutes})`)
}

// awake 10:00 + feed 10:20 → merge ends at max(11:00, 10:45)=11:00 → ~60 min
{
  const r = estimateSleepFromEvents(
    [
      { kind: 'awake', at: dayjs(`${day} 10:00:00`) },
      { kind: 'care', at: dayjs(`${day} 10:20:00`) },
    ],
    day
  )
  assert(r.awakeMinutes === 60, `awake+feed merge → 60 min awake (got ${r.awakeMinutes})`)
}

// no events → null estimate
{
  const r = estimateSleepFromEvents([], day)
  assert(r.estimatedMinutes === null && r.awakeMinutes === 0 && r.eventCount === 0, 'no events → null estimate')
}

// so-far: awake at 10:00, asOf 10:30 → only 30 min awake counted; sleep so far = elapsed - 30
{
  const asOf = dayjs(`${day} 10:30:00`)
  const r = estimateSleepFromEvents(
    [{ kind: 'awake', at: dayjs(`${day} 10:00:00`) }],
    day,
    { asOf }
  )
  assert(r.awakeMinutesSoFar === 30, `so-far clip awake → 30 (got ${r.awakeMinutesSoFar})`)
  assert(r.awakeMinutesFullDay === 60, `full-day awake still 60 (got ${r.awakeMinutesFullDay})`)
  assert(r.elapsedMinutes === 10 * 60 + 30, `elapsed 630 (got ${r.elapsedMinutes})`)
  assert(
    r.estimatedSleepMinutesSoFar === r.elapsedMinutes - 30,
    `so-far sleep = elapsed - awake (got ${r.estimatedSleepMinutesSoFar})`
  )
  assert(
    r.estimatedMinutesFullDay + r.awakeMinutesFullDay >= DAY_MINUTES &&
      r.estimatedMinutesFullDay + r.awakeMinutesFullDay <= DAY_MINUTES + 1,
    `full-day sleep+awake ≈ 1440 (got ${r.estimatedMinutesFullDay}+${r.awakeMinutesFullDay})`
  )
}

// event after asOf ignored for so-far
{
  const r = estimateSleepFromEvents(
    [{ kind: 'awake', at: dayjs(`${day} 12:00:00`) }],
    day,
    { asOf: dayjs(`${day} 11:00:00`) }
  )
  assert(r.awakeMinutesSoFar === 0, 'future awake not counted in so-far')
  assert(r.awakeMinutesFullDay === 60, 'full-day still counts future event')
}

// age bands
{
  const n = recommendedSleepMinutesByAgeDays(30)
  assert(n.minMinutes === 14 * 60 && n.maxMinutes === 17 * 60, '0–3mo 14–17h')
  const i = recommendedSleepMinutesByAgeDays(200)
  assert(i.minMinutes === 12 * 60 && i.maxMinutes === 16 * 60, '4–12mo 12–16h')
  const t = recommendedSleepMinutesByAgeDays(500)
  assert(t.minMinutes === 11 * 60 && t.maxMinutes === 14 * 60, '1–2y 11–14h')
}

// tip: excess awake vs proportional max + buffer
{
  // newborn min 14h → awake max fraction = 1 - 840/1440 = 0.4167
  // elapsed 600 → expectedAwakeMax ≈ 250; +45 buffer = 295
  const tip = sleepTipForExcessAwake({
    awakeSoFar: 400,
    elapsedMinutes: 600,
    recommendedMin: 14 * 60,
  })
  assert(tip != null, 'excess awake → tip')
  const ok = sleepTipForExcessAwake({
    awakeSoFar: 200,
    elapsedMinutes: 600,
    recommendedMin: 14 * 60,
  })
  assert(ok == null, 'within expected awake → no tip')
  assert(AWAKE_EXCESS_BUFFER_MIN === 45, 'buffer 45')
}

// overview fields
{
  const est = estimateSleepFromEvents(
    [{ kind: 'awake', at: dayjs(`${day} 08:00:00`) }],
    day,
    { asOf: dayjs(`${day} 12:00:00`) }
  )
  const o = buildSleepOverviewFields(est, 45)
  assert(o.recommendedSleepMin === 14 * 60, 'overview rec min')
  assert(o.sleepSoFarMinutes === est.estimatedSleepMinutesSoFar, 'overview so-far')
  assert(o.elapsedMinutesToday === 12 * 60, 'overview elapsed')
  assert(typeof o.expectedSleepSoFarMin === 'number', 'expected sleep so far min')
}

if (process.exitCode) {
  console.error('verify-sleep-estimate: FAILED')
  process.exit(1)
}
console.log('verify-sleep-estimate: all passed')
