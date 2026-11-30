// Pieces of Resend natural language dates (#163, D302, D321): relative durations, times of
// day and days, each read from lower-cased words without punctuation.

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

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
]

const AMOUNT = /^(\d+|an?|one)$/
const UNIT = /^([a-z]+?)s?$/
const TIME = /^(?:(\d{1,2})(?::(\d{2}))? ?(am|pm)|(\d{1,2}):(\d{2})|(noon|midnight))$/
const WEEKDAY = /^(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?$/
const DAY_OF_MONTH = /^(\d{1,2})(?:st|nd|rd|th)?$/
const YEAR = /^\d{4}$/

/**
 * Milliseconds of `<n> <unit>` pairs (`1 hour 30 minutes`, `2 hours and 15 min`), or null.
 * `an hour` and `one day` count one.
 */
export function durationOf(words: readonly string[]): number | null {
  if (words.at(-1) === 'and') return null
  const parts = words.filter((w, i) => w !== 'and' || i === 0)
  if (parts.length === 0 || parts.length % 2 !== 0) return null
  let total = 0
  for (let i = 0; i < parts.length; i += 2) {
    const amount = parts[i] ?? ''
    const unit = UNIT_MS[UNIT.exec(parts[i + 1] ?? '')?.[1] ?? '']
    if (!AMOUNT.test(amount) || !unit) return null
    total += (/^\d+$/.test(amount) ? Number(amount) : 1) * unit
  }
  return total
}

export interface TimeOfDay {
  hour: number
  minute: number
}

/** `9am`, `9 am`, `9:30pm`, `15:00`, `noon`, `midnight`, or null. */
export function timeOf(phrase: string): TimeOfDay | null {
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

export type DaySpec =
  | { kind: 'offset'; days: number }
  | { kind: 'weekday'; weekday: number; next: boolean }
  | { kind: 'date'; month: number; day: number; year?: number }

const monthOf = (word: string) =>
  word.length >= 3 ? MONTHS.findIndex((m) => m.startsWith(word)) + 1 || null : null

/** `December 5`, `Dec 5th 2026`, `5 December`, `the 5th of December`: month 1 to 12. */
function dateOf(words: readonly string[]): DaySpec | null {
  const rest = words.filter((w) => w !== 'the' && w !== 'of')
  const year = rest.length === 3 && YEAR.test(rest[2] ?? '') ? Number(rest[2]) : undefined
  const pair = year === undefined ? rest : rest.slice(0, 2)
  if (pair.length !== 2) return null
  const [a = '', b = ''] = pair
  const month = monthOf(a) ?? monthOf(b)
  const dayWord = monthOf(a) ? b : a
  const day = Number(DAY_OF_MONTH.exec(dayWord)?.[1] ?? Number.NaN)
  if (!month) return null
  // Days in the month (a leap February when no year is given: the next 29 may be years away).
  const days = new Date(Date.UTC(year ?? 2028, month, 0)).getUTCDate()
  if (!(day >= 1 && day <= days)) return null
  return { kind: 'date', month, day, ...(year === undefined ? {} : { year }) }
}

/**
 * `today`, `tomorrow`, `the next day`, `[on|this|next] <weekday>`, or a date in words;
 * null otherwise.
 */
export function dayOf(input: readonly string[]): DaySpec | null {
  const words = input[0] === 'on' ? input.slice(1) : input
  const phrase = words.join(' ')
  if (phrase === 'today') return { kind: 'offset', days: 0 }
  if (phrase === 'tomorrow' || /^(?:the )?next day$/.test(phrase))
    return { kind: 'offset', days: 1 }
  const weekday = /^(?:(this|next) )?([a-z]+)$/.exec(phrase)
  if (weekday?.[2] && WEEKDAY.test(weekday[2])) {
    const index = WEEKDAYS.findIndex((w) => w.startsWith(weekday[2]?.slice(0, 3) ?? ''))
    return { kind: 'weekday', weekday: index, next: weekday[1] === 'next' }
  }
  return dateOf(words)
}
