import { FilterError, type FilterFn, text } from './filter-types'
import { DAYS, formatDefault, formatGoTime, fromParts, MONTHS, type Names } from './go-time'
import { parseGoTime, parseRfc3339 } from './go-time-parse'
import { isTime, type TimeValue, timeValue } from './values'
import { isKnownZone, wallClock } from './zones'

// Date filters of the Brevo template language: Go layouts, `time_now` in the account
// (workspace) zone, `time_parse` for strings (help.brevo.com, « Modify the output of a
// variable using filters »).

function time(value: unknown): TimeValue {
  if (!isTime(value)) throw new FilterError('expected a time (time_now or time_parse)')
  return value
}

const I18N_LANGS = new Set(['en', 'fr', 'it', 'es', 'de', 'pt'])
const namesCache = new Map<string, Names>()

function namesOf(lang: string): Names {
  let names = namesCache.get(lang)
  if (!names) {
    const month = new Intl.DateTimeFormat(lang, { month: 'long', timeZone: 'UTC' })
    const day = new Intl.DateTimeFormat(lang, { weekday: 'long', timeZone: 'UTC' })
    names = {
      months: MONTHS.map((_, i) => month.format(Date.UTC(2021, i, 1))),
      // 2021-08-01 is a Sunday.
      days: DAYS.map((_, i) => day.format(Date.UTC(2021, 7, 1 + i))),
    }
    namesCache.set(lang, names)
  }
  return names
}

const UNITS: Record<string, number> = {
  ns: 1,
  us: 1e3,
  µs: 1e3,
  ms: 1e6,
  s: 1e9,
  m: 60e9,
  h: 3600e9,
}

/** Go's `time.ParseDuration` (`1h2m3s`, `-1.5h`, `300ms`), in nanoseconds. */
function duration(arg: string): number {
  const match = /^([-+]?)((?:\d*\.?\d+(?:ns|us|µs|ms|s|m|h))+)$/.exec(arg.trim())
  if (!match) throw new FilterError('bad duration')
  let total = 0
  for (const part of (match[2] ?? '').matchAll(/(\d*\.?\d+)(ns|us|µs|ms|s|m|h)/g)) {
    total += Number(part[1]) * (UNITS[part[2] ?? ''] ?? 0)
  }
  return match[1] === '-' ? -total : total
}

function addNanos(t: TimeValue, nanos: number): TimeValue {
  const total = t.nanos + nanos
  const ms = t.ms + Math.floor(total / 1e6)
  return timeValue(ms, t.zone, Math.round(((total % 1e6) + 1e6) % 1e6))
}

export const TIME_FILTERS: Record<string, FilterFn> = {
  date: (v, arg) => (arg === undefined ? formatDefault(time(v)) : formatGoTime(time(v), text(arg))),
  time: (v, arg) => (arg === undefined ? formatDefault(time(v)) : formatGoTime(time(v), text(arg))),
  date_i18n: (v, arg) => {
    const raw = text(arg)
    const comma = raw.indexOf(',')
    const lang = raw.slice(0, comma).trim()
    if (comma < 0 || !I18N_LANGS.has(lang)) throw new FilterError('date_i18n takes lang,layout')
    return formatGoTime(time(v), raw.slice(comma + 1), namesOf(lang))
  },
  time_parse: (v, arg) => {
    const parsed = parseGoTime(text(v), text(arg))
    if (!parsed) throw new FilterError('the value does not match the layout')
    return parsed
  },
  time_parse_rfc3339: (v) => {
    const parsed = parseRfc3339(text(v))
    if (!parsed) throw new FilterError('not an RFC 3339 time')
    return parsed
  },
  time_add_date: (v, arg) => {
    const t = time(v)
    const parts = text(arg)
      .split(',')
      .map((p) => Number(p.trim()))
    if (parts.length !== 3 || parts.some((p) => !Number.isInteger(p))) {
      throw new FilterError('time_add_date takes years,months,days')
    }
    const [years = 0, months = 0, days = 0] = parts
    const w = wallClock(t)
    const nanos = (((t.ms % 1000) + 1000) % 1000) * 1e6 + t.nanos
    return fromParts(
      {
        year: w.year + years,
        month: w.month + months,
        day: w.day + days,
        hour: w.hour,
        minute: w.minute,
      },
      w.second,
      nanos,
      t.zone,
    )
  },
  time_add_duration: (v, arg) => addNanos(time(v), duration(text(arg))),
  time_in_location: (v, arg) => {
    const t = time(v)
    const name = text(arg).trim()
    if (!isKnownZone(name)) throw new FilterError('unknown location')
    return timeValue(t.ms, { iana: name }, t.nanos)
  },
  time_unix: (v) => Math.floor(time(v).ms / 1000),
  time_unix_nano: (v) => {
    const t = time(v)
    return (BigInt(t.ms) * 1_000_000n + BigInt(t.nanos)).toString()
  },
}
