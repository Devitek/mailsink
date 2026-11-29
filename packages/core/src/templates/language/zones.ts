import type { TimeValue, Zone } from './values'

// Wall clock of a time in its zone, through Intl (IANA names) or a fixed offset.

export interface WallClock {
  year: number
  month: number // 1-12
  day: number
  hour: number
  minute: number
  second: number
  weekday: number // 0 = Sunday
  yearDay: number // 1-366
  offsetMinutes: number
  abbreviation: string
}

const formatters = new Map<string, Intl.DateTimeFormat>()

function formatter(timeZone: string, locale = 'en-US', name?: 'short'): Intl.DateTimeFormat {
  const key = `${timeZone}|${locale}|${name ?? ''}`
  let f = formatters.get(key)
  if (!f) {
    f = new Intl.DateTimeFormat(locale, {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      ...(name ? { timeZoneName: name } : {}),
    })
    formatters.set(key, f)
  }
  return f
}

/** True when Intl knows the IANA zone name. */
export function isKnownZone(name: string): boolean {
  try {
    formatter(name)
    return true
  } catch {
    return false
  }
}

function offsetOf(ms: number, timeZone: string): number {
  const parts = Object.fromEntries(
    formatter(timeZone)
      .formatToParts(new Date(ms))
      .map((p) => [p.type, p.value]),
  )
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  )
  return Math.round((asUtc - (ms - (((ms % 1000) + 1000) % 1000))) / 60_000)
}

/** Go prints `+0100`-style names for zones without an abbreviation. */
export function numericZoneName(offsetMinutes: number): string {
  const sign = offsetMinutes < 0 ? '-' : '+'
  const abs = Math.abs(offsetMinutes)
  const hh = String(Math.floor(abs / 60)).padStart(2, '0')
  const mm = abs % 60
  return mm === 0 ? `${sign}${hh}` : `${sign}${hh}${String(mm).padStart(2, '0')}`
}

function abbreviationOf(ms: number, timeZone: string, offsetMinutes: number): string {
  if (timeZone === 'UTC' || timeZone === 'Etc/UTC') return 'UTC'
  for (const locale of ['en-GB', 'en-US']) {
    const name = formatter(timeZone, locale, 'short')
      .formatToParts(new Date(ms))
      .find((p) => p.type === 'timeZoneName')?.value
    if (name && !/^(GMT|UTC)[+-]/.test(name) && name !== 'GMT') return name
    if (name === 'GMT' && offsetMinutes === 0) return 'GMT'
  }
  return numericZoneName(offsetMinutes)
}

export function zoneOffset(ms: number, zone: Zone): number {
  return 'iana' in zone ? offsetOf(ms, zone.iana) : zone.offsetMinutes
}

/** Calendar fields of the time in its zone. */
export function wallClock(time: TimeValue): WallClock {
  const offsetMinutes = zoneOffset(time.ms, time.zone)
  const local = new Date(time.ms + offsetMinutes * 60_000)
  const startOfYear = Date.UTC(local.getUTCFullYear(), 0, 1)
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate())
  return {
    year: local.getUTCFullYear(),
    month: local.getUTCMonth() + 1,
    day: local.getUTCDate(),
    hour: local.getUTCHours(),
    minute: local.getUTCMinutes(),
    second: local.getUTCSeconds(),
    weekday: local.getUTCDay(),
    yearDay: Math.round((midnight - startOfYear) / 86_400_000) + 1,
    offsetMinutes,
    abbreviation:
      'iana' in time.zone
        ? abbreviationOf(time.ms, time.zone.iana, offsetMinutes)
        : time.zone.abbreviation,
  }
}

/** Epoch ms of a wall clock in a zone (the offset in force at that instant). */
export function fromWallClock(localAsUtc: number, zone: Zone): number {
  if (!('iana' in zone)) return localAsUtc - zone.offsetMinutes * 60_000
  let guess = localAsUtc - offsetOf(localAsUtc, zone.iana) * 60_000
  guess = localAsUtc - offsetOf(guess, zone.iana) * 60_000
  return guess
}
