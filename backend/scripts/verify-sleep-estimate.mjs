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
  deriveCurrentState,
  recommendedSleepMinutesByAgeDays,
  sleepTipForExcessAwake,
  buildSleepOverviewFields,
  sumClippedSleepMinutes,
} from '../services/sleepEstimate.js'
import { parseLocalDateTime } from '../shared/recordTimestamp.js'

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

// overview fields (hand-recorded minutes)
{
  const o = buildSleepOverviewFields({
    handSleepMinutes: 120,
    elapsedMinutes: 12 * 60,
    ageDays: 45,
  })
  assert(o.recommendedSleepMin === 14 * 60, 'overview rec min')
  assert(o.sleepSoFarMinutes === 120, 'overview hand so-far')
  assert(o.elapsedMinutesToday === 12 * 60, 'overview elapsed')
  assert(typeof o.expectedSleepSoFarMin === 'number', 'expected sleep so far min')
}

// current state: feed 08:00, asOf 09:05 → asleep (care window ended ~08:25), not awake
{
  const asOf = dayjs(`${day} 09:05:00`)
  const events = [{ kind: 'care', at: dayjs(`${day} 08:00:00`) }]
  const r = estimateSleepFromEvents(events, day, { asOf })
  assert(r.currentState === 'sleep', `feed 08:00 @09:05 → sleep (got ${r.currentState})`)
  assert(r.currentAwakeMinutes == null, 'not awake minutes when sleeping')
  assert(
    r.currentSleepStreakMinutes === 40,
    `sleep streak from ~08:25 → 40 min (got ${r.currentSleepStreakMinutes})`
  )
  assert(r.currentState === 'sleep', 'estimate still exposes currentState sleep')
}

// real-looking morning: feed 08:00, asOf 09:15 → sleep (streak 50 from ~08:25)
{
  const asOf = dayjs(`${day} 09:15:00`)
  const r = estimateSleepFromEvents(
    [{ kind: 'care', at: dayjs(`${day} 08:00:00`) }],
    day,
    { asOf }
  )
  assert(r.currentState === 'sleep', `feed 08:00 @09:15 → sleep (got ${r.currentState})`)
  assert(
    r.currentSleepStreakMinutes === 50,
    `sleep streak from ~08:25 → 50 min (got ${r.currentSleepStreakMinutes})`
  )
  assert(r.currentState === 'sleep', 'estimate currentState sleep @09:15')
}

// current state: feed 08:00, asOf 08:10 → still awake
{
  const asOf = dayjs(`${day} 08:10:00`)
  const r = estimateSleepFromEvents(
    [{ kind: 'care', at: dayjs(`${day} 08:00:00`) }],
    day,
    { asOf }
  )
  assert(r.currentState === 'awake', `feed 08:00 @08:10 → awake (got ${r.currentState})`)
  assert(r.currentAwakeMinutes === 10, `awake 10 min (got ${r.currentAwakeMinutes})`)
}

// current state: awake 08:00, asOf 08:30 → awake; @09:30 → sleep
{
  const mid = estimateSleepFromEvents(
    [{ kind: 'awake', at: dayjs(`${day} 08:00:00`) }],
    day,
    { asOf: dayjs(`${day} 08:30:00`) }
  )
  assert(mid.currentState === 'awake' && mid.currentAwakeMinutes === 30, 'awake window mid')
  const after = estimateSleepFromEvents(
    [{ kind: 'awake', at: dayjs(`${day} 08:00:00`) }],
    day,
    { asOf: dayjs(`${day} 09:30:00`) }
  )
  assert(after.currentState === 'sleep', 'after wake+60 → sleep')
  assert(after.currentSleepStreakMinutes === 30, `sleep streak 30 (got ${after.currentSleepStreakMinutes})`)
}

// deriveCurrentState matches estimateSleepFromEvents
{
  const events = [{ kind: 'care', at: dayjs(`${day} 08:00:00`) }]
  const asOf = dayjs(`${day} 09:05:00`)
  const d = deriveCurrentState(events, day, asOf)
  const r = estimateSleepFromEvents(events, day, { asOf })
  assert(d.currentState === r.currentState, 'deriveCurrentState aligns with estimate')
}

// overlapping hand sleep intervals merge (timer + 补记碎觉)
{
  const dayStart = dayjs(`${day} 00:00:00`).valueOf()
  const asOf = dayjs(`${day} 14:00:00`).valueOf()
  const mins = sumClippedSleepMinutes(
    [
      { start_time: `${day} 10:00:00`, end_time: `${day} 12:00:00` },
      { start_time: `${day} 11:00:00`, end_time: `${day} 11:30:00` },
    ],
    dayStart,
    asOf
  )
  assert(mins === 120, `overlap merge → 120 not 150 (got ${mins})`)
}

// overnight clip: 22:00→06:00 counts 6h on the morning day
{
  const next = dayjs(day).add(1, 'day').format('YYYY-MM-DD')
  const dayStart = dayjs(`${next} 00:00:00`).valueOf()
  const asOf = dayjs(`${next} 12:00:00`).valueOf()
  const mins = sumClippedSleepMinutes(
    [{ start_time: `${day} 22:00:00`, end_time: `${next} 06:00:00` }],
    dayStart,
    asOf
  )
  assert(mins === 360, `overnight morning clip → 360 (got ${mins})`)
}

// parseLocalDateTime keeps wall clock (no UTC shift on T-form)
{
  const t = parseLocalDateTime(`${day}T10:00`)
  assert(t.isValid() && t.hour() === 10 && t.minute() === 0, 'parseLocalDateTime wall clock 10:00')
}

if (process.exitCode) {
  console.error('verify-sleep-estimate: FAILED')
  process.exit(1)
}
console.log('verify-sleep-estimate: all passed')
