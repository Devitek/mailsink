import { DAYS, fromParts, goLayoutChunks, MONTHS, zoneFromOffset } from './go-time'
import { type TimeValue, UTC, type Zone } from './values'

// `time_parse`: Go's `time.Parse` with a reference-time layout. English names, missing
// fields default to zero (January 1st of year 0), UTC unless the value carries a zone.

/** Offsets of the zone abbreviations Brevo lists (`MST`, `CET`, `UTC`…), in minutes. */
const ABBREVIATIONS: Record<string, number> = {
  UTC: 0,
  GMT: 0,
  Z: 0,
  WET: 0,
  WEST: 60,
  BST: 60,
  CET: 60,
  CEST: 120,
  EET: 120,
  EEST: 180,
  MSK: 180,
  IST: 330,
  JST: 540,
  EST: -300,
  EDT: -240,
  CST: -360,
  CDT: -300,
  MST: -420,
  MDT: -360,
  PST: -480,
  PDT: -420,
}

class ParseError extends Error {}

function lookupName(value: string, names: string[], short: boolean): [number, number] {
  const lower = value.toLowerCase()
  for (let i = 0; i < names.length; i++) {
    const name = (short ? names[i]?.slice(0, 3) : names[i]) ?? ''
    if (lower.startsWith(name.toLowerCase())) return [i, name.length]
  }
  throw new ParseError('bad name')
}

function digits(value: string, min: number, max: number): [number, number] {
  const match = new RegExp(`^\\d{${min},${max}}`).exec(value)
  if (!match) throw new ParseError('expected digits')
  return [Number(match[0]), match[0].length]
}

function offset(value: string, std: string): [number, number] {
  if (std.startsWith('Z') && value.startsWith('Z')) return [0, 1]
  const match = /^([+-])(\d{2})(?::?(\d{2}))?(?::?(\d{2}))?/.exec(value)
  if (!match) throw new ParseError('expected an offset')
  const minutes = Number(match[2]) * 60 + Number(match[3] ?? 0)
  return [match[1] === '-' ? -minutes : minutes, match[0].length]
}

/** Parses `value` with a Go layout; null when it does not match. */
export function parseGoTime(value: string, layout: string): TimeValue | null {
  const f = { year: 0, month: 1, day: 1, hour: 0, minute: 0 }
  let second = 0
  let nanos = 0
  let pm: boolean | null = null
  let zone: Zone = UTC
  let rest = value
  try {
    for (const chunk of goLayoutChunks(layout)) {
      if ('literal' in chunk) {
        if (!rest.startsWith(chunk.literal)) throw new ParseError('literal')
        rest = rest.slice(chunk.literal.length)
        continue
      }
      const std = chunk.std
      let n = 0
      let len = 0
      if (std === 'January' || std === 'Jan') {
        ;[n, len] = lookupName(rest, MONTHS, std === 'Jan')
        f.month = n + 1
      } else if (std === 'Monday' || std === 'Mon') {
        ;[, len] = lookupName(rest, DAYS, std === 'Mon')
      } else if (std === 'MST') {
        const abbr = /^[A-Z]{3,5}|^[A-Z][a-z]+\/[A-Za-z_]+/.exec(rest)?.[0] ?? ''
        const known = ABBREVIATIONS[abbr]
        if (known === undefined) throw new ParseError('zone')
        zone = zoneFromOffset(known, abbr)
        len = abbr.length
      } else if (std === '2006') {
        ;[f.year, len] = digits(rest, 4, 4)
      } else if (std === '06') {
        ;[n, len] = digits(rest, 2, 2)
        f.year = n >= 69 ? 1900 + n : 2000 + n
      } else if (std === '01' || std === '1') {
        ;[f.month, len] = digits(rest, std.length, 2)
      } else if (std === '02' || std === '2' || std === '_2') {
        ;[f.day, len] = digits(
          std === '_2' ? rest.replace(/^ /, '') : rest,
          std === '02' ? 2 : 1,
          2,
        )
        if (std === '_2' && rest.startsWith(' ')) len++
      } else if (std === '002' || std === '__2') {
        ;[n, len] = digits(rest.trimStart(), 1, 3)
        len += rest.length - rest.trimStart().length
        f.month = 1
        f.day = n
      } else if (std === '15') {
        ;[f.hour, len] = digits(rest, 1, 2)
      } else if (std === '03' || std === '3') {
        ;[f.hour, len] = digits(rest, std.length, 2)
      } else if (std === '04' || std === '4') {
        ;[f.minute, len] = digits(rest, std.length, 2)
      } else if (std === '05' || std === '5') {
        ;[second, len] = digits(rest, std.length, 2)
        const frac = /^[.,](\d+)/.exec(rest.slice(len))
        if (frac) {
          nanos = Number((frac[1] ?? '').slice(0, 9).padEnd(9, '0'))
          len += frac[0].length
        }
      } else if (std === 'PM' || std === 'pm') {
        const ampm = rest.slice(0, 2).toUpperCase()
        if (ampm !== 'AM' && ampm !== 'PM') throw new ParseError('ampm')
        pm = ampm === 'PM'
        len = 2
      } else if (/^[.,][09]+$/.test(std)) {
        const frac = /^[.,](\d+)/.exec(rest)
        if (frac) nanos = Number((frac[1] ?? '').slice(0, 9).padEnd(9, '0'))
        len = frac?.[0].length ?? 0
      } else {
        ;[n, len] = offset(rest, std)
        zone = zoneFromOffset(n)
      }
      rest = rest.slice(len)
    }
  } catch (error) {
    if (error instanceof ParseError) return null
    throw error
  }
  if (rest !== '') return null
  if (pm !== null) f.hour = (f.hour % 12) + (pm ? 12 : 0)
  return fromParts(f, second, nanos, zone)
}

/** `time_parse_rfc3339`: `2006-01-02T15:04:05Z07:00`, fractional seconds allowed. */
export const parseRfc3339 = (value: string) => parseGoTime(value, '2006-01-02T15:04:05Z07:00')
