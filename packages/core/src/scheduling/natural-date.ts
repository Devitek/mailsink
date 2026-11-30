import { type DaySpec, dayOf, durationOf, type TimeOfDay, timeOf } from './natural-parts'
import { type Zone, zoneOf } from './natural-zones'
import { instantOfWallTime, type WallTime, wallTimeAt } from './zoned'

// Natural language dates of Resend `scheduled_at` (#163, D302, widened by D321). Resend
// documents `in 1 min`, `in 1 hour`, `tomorrow at 9am`, `Friday at 3pm ET` and « the next
// day at 9am PST » (resend.com/docs/dashboard/emails/schedule-email) without a grammar;
// Mailsink reads, case-insensitive, commas and periods ignored:
// - `now`, `in <n> <unit> [[and] <n> <unit>]…` and `<n> <unit> from now`, units s/sec/
//   second, m/min/minute, h/hr/hour, d/day, w/week (plural too, `a`/`an`/`one` count one);
// - a day and/or a time in either order, joined by `at` or `on`: days `today`, `tomorrow`,
//   `[the] next day`, `[on|this|next] <weekday>`, `December 5`, `Dec 5th 2026`, `5 December`;
//   times `9am`, `9 a.m.`, `9:30pm`, `15:00`, `noon`, `midnight`. A day alone is noon, a
//   time alone the next one, a date without a year the next one;
// - a trailing zone (natural-zones.ts), else UTC.

const DEFAULT_TIME: TimeOfDay = { hour: 12, minute: 0 }

function words(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/\b([ap])\.m\.?/g, '$1m')
    .replace(/[,.](?!\d)/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
}

const wallAt = (instant: number, zone: Zone): WallTime => {
  if ('iana' in zone) return wallTimeAt(instant, zone.iana)
  const d = new Date(instant + zone.offsetMinutes * 60_000)
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    weekday: d.getUTCDay(),
  }
}

const instantOf = (wall: Omit<WallTime, 'weekday'>, zone: Zone): number =>
  'iana' in zone
    ? instantOfWallTime(wall, zone.iana)
    : Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute) -
      zone.offsetMinutes * 60_000

/** Instant of a day (or the next time alone) in a zone. */
function resolve(day: DaySpec | null, time: TimeOfDay | null, zone: Zone, now: number): number {
  const today = wallAt(now, zone)
  const at = (offsetDays: number, t: TimeOfDay = time ?? DEFAULT_TIME) =>
    instantOf({ ...today, day: today.day + offsetDays, ...t }, zone)
  if (day === null) return at(0) > now ? at(0) : at(1)
  if (day.kind === 'offset') return at(day.days)
  if (day.kind === 'weekday') {
    let offset = (day.weekday - today.weekday + 7) % 7
    if (offset === 0 && (day.next || at(0) <= now)) offset = 7
    return at(offset)
  }
  const t = time ?? DEFAULT_TIME
  const onYear = (year: number) => instantOf({ year, month: day.month, day: day.day, ...t }, zone)
  if (day.year !== undefined) return onYear(day.year)
  const thisYear = onYear(today.year)
  return thisYear > now ? thisYear : onYear(today.year + 1)
}

/** Drops a leading `at` and a trailing `at` or `on` (`dayOf` reads a leading `on`). */
const trim = (part: string[]) => {
  const out = part[0] === 'at' ? part.slice(1) : [...part]
  if (out.at(-1) === 'at' || out.at(-1) === 'on') out.pop()
  return out
}

/** `[day, time]` of the words, in either order, or null when they are neither. */
function dayAndTime(all: string[]): [DaySpec | null, TimeOfDay | null] | null {
  for (let i = 0; i <= all.length; i++) {
    const left = trim(all.slice(0, i))
    const right = trim(all.slice(i))
    for (const [d, t] of [
      [left, right],
      [right, left],
    ] as const) {
      const day = d.length === 0 ? null : dayOf(d)
      const time = t.length === 0 ? null : timeOf(t.join(' '))
      if ((d.length > 0 && !day) || (t.length > 0 && !time) || (!day && !time)) continue
      return [day, time]
    }
  }
  return null
}

/** Instant of a natural language date, or null when the phrase is not understood. */
export function parseNaturalDate(input: string, now: number): number | null {
  let all = words(input)
  if (all.join(' ') === 'now') return now
  if (all[0] === 'in') {
    const ms = durationOf(all.slice(1))
    return ms === null ? null : now + ms
  }
  if (all.length > 2 && all.at(-1) === 'now' && all.at(-2) === 'from') {
    const ms = durationOf(all.slice(0, -2))
    return ms === null ? null : now + ms
  }
  let zone: Zone = { iana: 'UTC' }
  const last = all.at(-1) ?? ''
  const named = all.length > 1 ? zoneOf(last) : null
  if (named) {
    zone = named
    all = all.slice(0, -1)
  }
  if (all[0] === 'at') all = all.slice(1)
  const parts = dayAndTime(all)
  return parts ? resolve(parts[0], parts[1], zone, now) : null
}
