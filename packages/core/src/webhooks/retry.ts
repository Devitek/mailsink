import type { PayloadFormat } from '@mailsink/contracts'
import type { Random } from '../simulation/rng'

// Delivery retries per payload format (D138, amended by D294). A 2xx within 10 s is a
// success; each format follows its provider's schedule and stop rule:
// - unified: 8 attempts, delay = min(2^(n-1) * 5 s, 1 h) ± 20 % (D138);
// - resend: 8 attempts, then 5 s, 5 min, 30 min, 2 h, 5 h, 10 h, 10 h after each failure
//   (https://resend.com/docs/webhooks/retries-and-replays);
// - brevo: 5 attempts, then 10 min, 1 h, 2 h, 8 h; a 4xx other than 429 or any 5xx stops
//   the retries (https://developers.brevo.com/docs/retry-mechanism).

export const WEBHOOK_MAX_ATTEMPTS = 8
export const WEBHOOK_TIMEOUT_MS = 10_000
export const WEBHOOK_RETRY_BASE_MS = 5_000
export const WEBHOOK_RETRY_MAX_MS = 3_600_000
/** Response bodies are stored truncated to 4 KB. */
export const WEBHOOK_RESPONSE_MAX_CHARS = 4096

const SECOND = 1_000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE

/** Resend (Svix) delays after attempts 1 to 7. */
export const RESEND_RETRY_DELAYS_MS = [
  5 * SECOND,
  5 * MINUTE,
  30 * MINUTE,
  2 * HOUR,
  5 * HOUR,
  10 * HOUR,
  10 * HOUR,
] as const

/** Brevo delays after attempts 1 to 4 (4 retries on top of the original request). */
export const BREVO_RETRY_DELAYS_MS = [10 * MINUTE, HOUR, 2 * HOUR, 8 * HOUR] as const

/** What an attempt answered: an HTTP status, or none (network error, timeout, refusal). */
export interface AttemptResult {
  status: number | null
}

export interface RetryPolicy {
  maxAttempts: number
  /** Delay before the attempt following `failedAttempt` (1-based), before scaling. */
  delayMs(failedAttempt: number, random?: Random): number
  /** False when this failure ends the delivery whatever attempts are left. */
  retries(result: AttemptResult): boolean
}

/**
 * Unified delay (D138): 5 s after the first attempt, then doubled, capped at 1 h, with a
 * uniform ±20 % jitter.
 */
export function webhookRetryDelayMs(failedAttempt: number, random: Random = Math.random): number {
  const n = Math.max(failedAttempt, 1) - 1
  const base = Math.min(2 ** n * WEBHOOK_RETRY_BASE_MS, WEBHOOK_RETRY_MAX_MS)
  return Math.round(base * (0.8 + random() * 0.4))
}

const fixed = (delays: readonly number[]) => (failedAttempt: number) =>
  delays[Math.min(Math.max(failedAttempt, 1), delays.length) - 1] ?? 0

/** Brevo discards the webhook on a 4xx other than 429 and on any 5xx. */
export function brevoRetries({ status }: AttemptResult): boolean {
  if (status === null || status === 429) return true
  return status < 400
}

export const RETRY_POLICIES: Record<PayloadFormat, RetryPolicy> = {
  unified: {
    maxAttempts: WEBHOOK_MAX_ATTEMPTS,
    delayMs: webhookRetryDelayMs,
    retries: () => true,
  },
  resend: {
    maxAttempts: RESEND_RETRY_DELAYS_MS.length + 1,
    delayMs: fixed(RESEND_RETRY_DELAYS_MS),
    retries: () => true,
  },
  brevo: {
    maxAttempts: BREVO_RETRY_DELAYS_MS.length + 1,
    delayMs: fixed(BREVO_RETRY_DELAYS_MS),
    retries: brevoRetries,
  },
}

/**
 * A delay of the schedule under the accelerated mode (D294): multiplied by `scale`
 * (`MAILSINK_WEBHOOK_RETRY_SCALE`, 1 = real time), rounded to the millisecond.
 */
export const scaleDelay = (delayMs: number, scale = 1): number =>
  Math.max(0, Math.round(delayMs * scale))
