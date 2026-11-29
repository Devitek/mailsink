import { type TimeValue, timeValue, UTC, type Zone } from './values'
import { fromWallClock, numericZoneName, type WallClock, wallClock } from './zones'

// Go reference-time layouts (`Mon Jan 2 15:04:05 MST 2006`), as Brevo's `date`, `time` and
// `time_parse` filters take them. Chunks follow Go's `nextStdChunk`.

type Chunk = { std: string } | { literal: string }

const FIXED = [
  'January',
  'Monday',
  '-07:00:00',
  'Z07:00:00',
  '-070000',
  'Z070000',
  '-07:00',
  'Z07:00',
  '-0700',
  'Z0700',
  '_2006',
  '2006',
  '__2',
  '002',
  '-07',
  'Z07',
  'MST',
  '_2',
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '15',
  'PM',
  'pm',
  '1',
  '2',
  '3',
  '4',
  '5',
]

function chunks(layout: string): Chunk[] {
  const out: Chunk[] = []
  for (let i = 0; i < layout.length; ) {
    const rest = layout.slice(i)
    let std: string | undefined
    if (/^Jan(?![a-z])/.test(rest) && !rest.startsWith('January')) std = 'Jan'
    else if (/^Mon(?![a-z])/.test(rest) && !rest.startsWith('Monday')) std = 'Mon'
    else if (/^[.,](0+|9+)(?!\d)/.test(rest)) std = /^[.,](0+|9+)/.exec(rest)?.[0]
    else std = FIXED.find((f) => rest.startsWith(f))
    if (std === '_2006') {
      out.push({ literal: '_' }, { std: '2006' })
      i += 5
    } else if (std) {
      out.push({ std })
      i += std.length
    } else {
      out.push({ literal: rest[0] ?? '' })
      i++
    }
  }
  return out
}

export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const pad = (n: number, width = 2) => String(Math.abs(n)).padStart(width, '0')

function offsetText(std: string, minutes: number): string {
  if (std.startsWith('Z') && minutes === 0) return 'Z'
  const sign = minutes < 0 ? '-' : '+'
  const hh = pad(Math.floor(Math.abs(minutes) / 60))
  const mm = pad(Math.abs(minutes) % 60)
  const body = std.replace(/^Z/, '-')
  if (body === '-07') return `${sign}${hh}`
  if (body === '-0700' || body === '-070000')
    return `${sign}${hh}${mm}${body.length > 5 ? '00' : ''}`
  return `${sign}${hh}:${mm}${body.length > 6 ? ':00' : ''}`
}

export type Names = { months: string[]; days: string[] }
const ENGLISH: Names = { months: MONTHS, days: DAYS }

function formatChunk(std: string, w: WallClock, nanos: number, names: Names): string {
  const h12 = w.hour % 12 === 0 ? 12 : w.hour % 12
  switch (std) {
    case 'January':
      return names.months[w.month - 1] ?? ''
    case 'Jan':
      return (names.months[w.month - 1] ?? '').slice(0, 3)
    case 'Monday':
      return names.days[w.weekday] ?? ''
    case 'Mon':
      return (names.days[w.weekday] ?? '').slice(0, 3)
    case 'MST':
      return w.abbreviation
    case '2006':
      return pad(w.year, 4)
    case '06':
      return pad(w.year % 100)
    case '01':
      return pad(w.month)
    case '1':
      return String(w.month)
    case '02':
      return pad(w.day)
    case '2':
      return String(w.day)
    case '_2':
      return String(w.day).padStart(2, ' ')
    case '002':
      return pad(w.yearDay, 3)
    case '__2':
      return String(w.yearDay).padStart(3, ' ')
    case '15':
      return pad(w.hour)
    case '03':
      return pad(h12)
    case '3':
      return String(h12)
    case '04':
      return pad(w.minute)
    case '4':
      return String(w.minute)
    case '05':
      return pad(w.second)
    case '5':
      return String(w.second)
    case 'PM':
      return w.hour >= 12 ? 'PM' : 'AM'
    case 'pm':
      return w.hour >= 12 ? 'pm' : 'am'
  }
  if (/^[.,][09]+$/.test(std)) {
    const digits = String(nanos)
      .padStart(9, '0')
      .slice(0, std.length - 1)
    if (std[1] === '0') return `${std[0]}${digits}`
    const trimmed = digits.replace(/0+$/, '')
    return trimmed ? `${std[0]}${trimmed}` : ''
  }
  return offsetText(std, w.offsetMinutes)
}

/** Formats a time with a Go layout; `names` localizes month and day names (`date_i18n`). */
export function formatGoTime(time: TimeValue, layout: string, names: Names = ENGLISH): string {
  const w = wallClock(time)
  const nanos = (((time.ms % 1000) + 1000) % 1000) * 1_000_000 + time.nanos
  return chunks(layout)
    .map((c) => ('literal' in c ? c.literal : formatChunk(c.std, w, nanos, names)))
    .join('')
}

/** Go's default `time.Time` print: `2006-01-02 15:04:05.999999999 -0700 MST`. */
export const formatDefault = (time: TimeValue) =>
  formatGoTime(time, '2006-01-02 15:04:05.999999999 -0700 MST')

export function zoneFromOffset(offsetMinutes: number, abbreviation?: string): Zone {
  if (offsetMinutes === 0 && (!abbreviation || abbreviation === 'UTC')) return UTC
  return { offsetMinutes, abbreviation: abbreviation ?? numericZoneName(offsetMinutes) }
}

export function fromParts(
  parts: { year: number; month: number; day: number; hour: number; minute: number },
  second: number,
  nanos: number,
  zone: Zone,
): TimeValue {
  const local = new Date(0)
  local.setUTCFullYear(parts.year, parts.month - 1, parts.day)
  local.setUTCHours(parts.hour, parts.minute, second, Math.floor(nanos / 1_000_000))
  return timeValue(fromWallClock(local.getTime(), zone), zone, nanos % 1_000_000)
}

export { chunks as goLayoutChunks }
