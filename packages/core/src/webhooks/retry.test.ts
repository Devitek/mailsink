import { describe, expect, it } from 'vitest'
import {
  BREVO_RETRY_DELAYS_MS,
  brevoRetries,
  RESEND_RETRY_DELAYS_MS,
  RETRY_POLICIES,
  scaleDelay,
  WEBHOOK_RETRY_MAX_MS,
  webhookRetryDelayMs,
} from './retry'

describe('webhook retry delay', () => {
  it('doubles from 5 s, caps at 1 h and jitters by 20 % (unified, D138)', () => {
    const mid = () => 0.5
    expect(webhookRetryDelayMs(1, mid)).toBe(5_000)
    expect(webhookRetryDelayMs(2, mid)).toBe(10_000)
    expect(webhookRetryDelayMs(7, mid)).toBe(320_000)
    expect(webhookRetryDelayMs(20, mid)).toBe(WEBHOOK_RETRY_MAX_MS)
    expect(webhookRetryDelayMs(1, () => 0)).toBe(4_000)
    expect(webhookRetryDelayMs(1, () => 0.999_999)).toBeCloseTo(6_000, -1)
  })
})

describe('retry policies per format (D294)', () => {
  const delays = (format: keyof typeof RETRY_POLICIES) => {
    const policy = RETRY_POLICIES[format]
    return Array.from({ length: policy.maxAttempts - 1 }, (_, i) => policy.delayMs(i + 1))
  }

  it('follows the Resend schedule: 8 attempts, 5 s to 10 h, no jitter', () => {
    expect(RETRY_POLICIES.resend.maxAttempts).toBe(8)
    expect(delays('resend')).toEqual([
      5_000, 300_000, 1_800_000, 7_200_000, 18_000_000, 36_000_000, 36_000_000,
    ])
    expect(delays('resend')).toEqual([...RESEND_RETRY_DELAYS_MS])
    // Three failures then a success: delivered 35 min 5 s after the first attempt.
    expect(
      delays('resend')
        .slice(0, 3)
        .reduce((a, b) => a + b),
    ).toBe(35 * 60_000 + 5_000)
  })

  it('follows the Brevo schedule: 4 retries after 10 min, 1 h, 2 h, 8 h', () => {
    expect(RETRY_POLICIES.brevo.maxAttempts).toBe(5)
    expect(delays('brevo')).toEqual([600_000, 3_600_000, 7_200_000, 28_800_000])
    expect(delays('brevo')).toEqual([...BREVO_RETRY_DELAYS_MS])
  })

  it('keeps D138 for unified', () => {
    expect(RETRY_POLICIES.unified.maxAttempts).toBe(8)
    expect(RETRY_POLICIES.unified.delayMs(3, () => 0.5)).toBe(20_000)
  })

  it('stops Brevo retries on a 4xx other than 429 and on any 5xx', () => {
    expect(brevoRetries({ status: null })).toBe(true)
    expect(brevoRetries({ status: 429 })).toBe(true)
    expect(brevoRetries({ status: 302 })).toBe(true)
    expect(brevoRetries({ status: 400 })).toBe(false)
    expect(brevoRetries({ status: 404 })).toBe(false)
    expect(brevoRetries({ status: 500 })).toBe(false)
    expect(brevoRetries({ status: 503 })).toBe(false)
    expect(RETRY_POLICIES.resend.retries({ status: 500 })).toBe(true)
    expect(RETRY_POLICIES.unified.retries({ status: 400 })).toBe(true)
  })

  it('scales the delays for the accelerated mode', () => {
    expect(scaleDelay(600_000)).toBe(600_000)
    expect(scaleDelay(600_000, 0.001)).toBe(600)
    expect(scaleDelay(5_000, 0.0001)).toBe(1)
  })
})
