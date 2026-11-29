import { instantOfWallTime, wallTimeAt } from './zoned'

// Natural language dates of Resend `scheduled_at` (#163, D302). Resend documents
// `in 1 min`, `in 1 hour`, `tomorrow at 9am`, `Friday at 3pm ET` and « the next day at 9am
// PST » (resend.com/docs/dashboard/emails/schedule-email) without a grammar; Mailsink reads
// this subset, case-insensitive:
// - `in <n|a|an> <unit>`, unit s/sec/second, m/min/minute, h/hr/hour, d/day, w/week (plural
//   too), and `now`;
// - `[today|tomorrow|<weekday>|next <weekday>] [at] <time> [<zone>]` and the day alone (noon),
//   time `9am`, `9 am`, `9:30pm`, `15:00`, `noon`, `midnight`; a time alone is the next one;
// - zones UTC, GMT, Z, ET/EST/EDT, CT/CST/CDT, MT/MST/MDT, PT/PST/PDT, CET/CEST, BST, else UTC.

const UNIT_MS: Record<string, number> = {
  s: 1000,
  sec: 1000,
  second: 1000,
  m: 60_000,
  min: 60_000,
  minute: 60_000,
  h: 3_600_000,
  hr: 3_600_000,
  hour: 3_600_000,
  d: 86_400_000,
  day: 86_400_000,
  w: 604_800_000,
  week: 604_800_000,
}

const ZONES: Record<string, string> = {
  utc: 'UTC',
  gmt: 'UTC',
  z: 'UTC',
  et: 'America/New_York',
  est: 'America/New_York',
  edt: 'America/New_York',
  ct: 'America/Chicago',
  cst: 'America/Chicago',
  cdt: 'America/Chicago',
  mt: 'America/Denver',
  mst: 'America/Denver',
  mdt: 'America/Denver',
  pt: 'America/Los_Angeles',
  pst: 'America/Los_Angeles',
  pdt: 'America/Los_Angeles',
  cet: 'Europe/Paris',
  cest: 'Europe/Paris',
  bst: 'Europe/London',
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

const RELATIVE = /^in (\d+|an?) ([a-z]+?)s?$/
const TIME = /^(?:(\d{1,2})(?::(\d{2}))? ?(am|pm)|(\d{1,2}):(\d{2})|(noon|midnight))$/
const DAY =
  /^(today|tomorrow|(?:next )?(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?)$/

/** Hours and minutes of a time phrase, or null. */
function timeOf(phrase: string): { hour: number; minute: number } | null {
  const m = TIME.exec(phrase)
  if (!m) return null
  if (m[6]) return { hour: m[6] === 'noon' ? 12 : 0, minute: 0 }
  if (m[4] !== undefined) {
    const hour = Number(m[4])
    const minute = Number(m[5])
    return hour < 24 && minute < 60 ? { hour, minute } : null
  }
  const hour = Number(m[1])
  const minute = Number(m[2] ?? 0)
  if (hour < 1 || hour > 12 || minute > 59) return null
  return { hour: (hour % 12) + (m[3] === 'pm' ? 12 : 0), minute }
}

const weekdayOf = (day: string) =>
  WEEKDAYS.findIndex((w) => w.startsWith(day.replace(/^next /, '').slice(0, 3)))

/** Instant of a natural language date, or null when the phrase is not in the subset. */
export function parseNaturalDate(input: string, now: number): number | null {
  let phrase = input.trim().toLowerCase().replace(/\s+/g, ' ')
  if (phrase === 'now') return now
  const relative = RELATIVE.exec(phrase)
  if (relative) {
    const unit = UNIT_MS[relative[2] ?? '']
    if (!unit) return null
    const count = /^an?$/.test(relative[1] ?? '') ? 1 : Number(relative[1])
    return now + count * unit
  }
  let zone = 'UTC'
  const last = phrase.split(' ').at(-1) ?? ''
  if (ZONES[last] && phrase.includes(' ')) {
    zone = ZONES[last]
    phrase = phrase.slice(0, -last.length).trim()
  }
  const [dayPart, timePart] = splitDayAndTime(phrase)
  if (dayPart === null && timePart === null) return null
  const time = timePart === null ? { hour: 12, minute: 0 } : timeOf(timePart)
  if (!time) return null
  const today = wallTimeAt(now, zone)
  const at = (offsetDays: number) =>
    instantOfWallTime({ ...today, day: today.day + offsetDays, ...time }, zone)
  if (dayPart === null || dayPart === 'today') {
    const instant = at(0)
    return dayPart === null && instant <= now ? at(1) : instant
  }
  if (dayPart === 'tomorrow') return at(1)
  const weekday = weekdayOf(dayPart)
  if (weekday < 0) return null
  let offset = (weekday - today.weekday + 7) % 7
  if (dayPart.startsWith('next ') ? offset === 0 : offset === 0 && at(0) <= now) offset = 7
  return at(offset)
}

/** `[day, time]` of a phrase (`tomorrow at 9am`, `friday 3pm`, `9am`, `tomorrow`). */
function splitDayAndTime(phrase: string): [string | null, string | null] {
  const words = phrase.replace(/^at /, '').split(' at ')
  if (words.length === 2) {
    const [day, time] = words as [string, string]
    return DAY.test(day) ? [day, time] : [null, null]
  }
  const whole = words[0] ?? ''
  if (DAY.test(whole)) return [whole, null]
  if (timeOf(whole)) return [null, whole]
  for (const size of [2, 1]) {
    const parts = whole.split(' ')
    const day = parts.slice(0, size).join(' ')
    const time = parts.slice(size).join(' ')
    if (time && DAY.test(day) && timeOf(time)) return [day, time]
  }
  return [null, null]
}
