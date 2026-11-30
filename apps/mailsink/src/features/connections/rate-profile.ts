import type { RateLimitProfile, RateLimitTier } from '@mailsink/contracts'

// Choices of the « Brevo rate limits » setting of a connection (#173, D331): off (unlimited,
// D90) or a Brevo tier, and the time scale that shortens every window for tests.

export type ProfileChoice = 'off' | RateLimitTier

export const PROFILE_CHOICES: readonly ProfileChoice[] = ['off', 'general', 'advanced', 'extended']

/** Time scales offered by the UI (the API takes any whole number from 1 to 3600). */
export const TIME_SCALES = [1, 60, 3600] as const

export const choiceOf = (profile: RateLimitProfile | null): ProfileChoice =>
  profile ? profile.tier : 'off'

/** The `rateLimitProfile` patch of a choice; a tier change keeps the time scale. */
export function profilePatch(
  choice: ProfileChoice,
  current: RateLimitProfile | null,
): RateLimitProfile | null {
  if (choice === 'off') return null
  return { tier: choice, timeScale: current?.timeScale ?? 1 }
}

/** The offered scales, plus the stored one when it was set to another value via the API. */
export function scaleOptions(current: RateLimitProfile | null): number[] {
  const scales: number[] = [...TIME_SCALES]
  if (current && !scales.includes(current.timeScale)) scales.push(current.timeScale)
  return scales.sort((a, b) => a - b)
}
