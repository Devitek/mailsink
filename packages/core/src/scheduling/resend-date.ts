import { RESEND_MAX_SCHEDULE_MS } from '@mailsink/contracts'
import { parseNaturalDate } from './natural-date'

// Resend `scheduled_at` (#163, D302): ISO 8601 or natural language, at most 30 days ahead
// (resend.com/docs/dashboard/emails/schedule-email).

// Date, optional time (`T` or a space), optional fraction and offset (`Z`, `+02:00`,
// `+0200`, `+02`) as the SDK examples write it (Go `-0700`, Ruby `%z`, Python naive).
const ISO =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i

/** Instant of an ISO 8601 date-time; no offset is UTC. Null when it does not parse. */
export function parseIsoDate(value: string): number | null {
  const m = ISO.exec(value.trim())
  if (!m) return null
  const [, y, mo, d, h = '0', mi = '0', s = '0', frac = '0', offset] = m
  const ms = Number(frac.slice(0, 3).padEnd(3, '0'))
  const utc = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s), ms)
  const check = new Date(utc)
  if (check.getUTCMonth() !== Number(mo) - 1 || check.getUTCDate() !== Number(d)) return null
  if (Number(h) > 23 || Number(mi) > 59 || Number(s) > 59) return null
  if (!offset || offset.toUpperCase() === 'Z') return utc
  const sign = offset.startsWith('-') ? -1 : 1
  const digits = offset.slice(1).replace(':', '')
  const minutes = Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2) || 0)
  return utc - sign * minutes * 60_000
}

export type ResendScheduleResult = { ok: true; at: Date | null } | { ok: false; message: string }

/**
 * Due time of a Resend `scheduled_at`: null when it is not in the future (sent at once,
 * à vérifier en réel), an error message when it does not parse or is beyond 30 days.
 */
export function resolveResendSchedule(value: string, now: number): ResendScheduleResult {
  const at = parseIsoDate(value) ?? parseNaturalDate(value, now)
  if (at === null) {
    return {
      ok: false,
      message:
        'Invalid `scheduled_at` field. Use an ISO 8601 date or natural language such as `in 1 min`.',
    }
  }
  if (at - now > RESEND_MAX_SCHEDULE_MS) {
    return {
      ok: false,
      message: 'Invalid `scheduled_at` field. Emails can be scheduled up to 30 days in advance.',
    }
  }
  return { ok: true, at: at > now ? new Date(at) : null }
}
