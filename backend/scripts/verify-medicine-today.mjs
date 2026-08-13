/**
 * Quick verification for medicine plan day/slot selection.
 * Run: nvm use 22 && node scripts/verify-medicine-today.mjs
 */
import dayjs from 'dayjs'
import {
  isPlanActiveOnDay,
  pickNearestSlot,
  parseTimes,
} from '../lib/medicinePlanFreq.js'

function assert(cond, msg) {
  if (!cond) {
    console.error('FAIL:', msg)
    process.exitCode = 1
  } else {
    console.log('ok:', msg)
  }
}

const thursday = '2026-08-13'
assert(dayjs(thursday).day() === 4, 'fixture day is Thursday')

assert(
  isPlanActiveOnDay(
    { frequency: 'weekly', frequency_params: JSON.stringify({ weekdays: [1, 2, 3, 4, 5, 6] }) },
    thursday
  ),
  'weekly Mon–Sat active on Thursday'
)

assert(
  !isPlanActiveOnDay(
    { frequency: 'weekly', frequency_params: JSON.stringify({ weekdays: [1, 2, 3, 4, 5, 6] }) },
    '2026-08-16'
  ),
  'weekly Mon–Sat inactive on Sunday'
)

assert(
  isPlanActiveOnDay({ frequency: 'daily', frequency_params: '{}' }, thursday),
  'daily always active'
)

assert(
  isPlanActiveOnDay({ frequency: 'weekly', frequency_params: '{}' }, thursday),
  'weekly with empty weekdays treated as every day'
)

const times = parseTimes(JSON.stringify(['08:00', '20:00']))
assert(times.join(',') === '08:00,20:00', 'parseTimes keeps HH:mm')

const slots = [
  { time: '08:00', done: true, name: 'A' },
  { time: '20:00', done: false, name: 'B' },
]
const noon = dayjs(`${thursday} 12:00:00`)
const nearest = pickNearestSlot(slots, noon)
assert(nearest?.time === '20:00' && nearest.overdue === false, 'pick next upcoming undoned slot')

const evening = dayjs(`${thursday} 21:00:00`)
const overdue = pickNearestSlot(
  [
    { time: '08:00', done: false },
    { time: '20:00', done: false },
  ],
  evening
)
assert(overdue?.time === '20:00' && overdue.overdue === true, 'prefer latest overdue pending')

const allDone = pickNearestSlot(
  [
    { time: '08:00', done: true },
    { time: '20:00', done: true },
  ],
  evening
)
assert(allDone?.time === '20:00' && allDone.done === true, 'all done → latest done slot')

if (process.exitCode) {
  console.error('\nverification failed')
  process.exit(1)
}
console.log('\nall medicine today checks passed')
