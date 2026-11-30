import { z } from 'zod'

/**
 * Brevo's rate limit tiers (docs/api-limits): `general` for every plan, `advanced` for
 * Professional and Enterprise, `extended` for Enterprise.
 */
export const RateLimitTier = z.enum(['general', 'advanced', 'extended'])

/** Upper bound of `timeScale`: one hour of provider time per second. */
export const MAX_RATE_LIMIT_TIME_SCALE = 3600

/**
 * Opt-in provider profile of a connection (#173, D331): the provider's documented limits
 * per route instead of a single custom bucket. `timeScale` divides every window (3600 turns
 * a per hour limit into a per second one) so tests reach and leave a limit without real
 * waits; the request counts stay the documented ones.
 */
export const RateLimitProfile = z.object({
  tier: RateLimitTier.default('general'),
  timeScale: z.number().int().min(1).max(MAX_RATE_LIMIT_TIME_SCALE).default(1),
})

export type RateLimitTier = z.output<typeof RateLimitTier>
export type RateLimitProfile = z.output<typeof RateLimitProfile>
