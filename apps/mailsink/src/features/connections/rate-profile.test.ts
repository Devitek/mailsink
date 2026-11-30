import { describe, expect, it } from 'vitest'
import { choiceOf, profilePatch, scaleOptions } from './rate-profile'

describe('Brevo rate limit profile setting (D331)', () => {
  it('maps the stored profile to a choice', () => {
    expect(choiceOf(null)).toBe('off')
    expect(choiceOf({ tier: 'advanced', timeScale: 1 })).toBe('advanced')
  })

  it('builds the patch, keeping the time scale on a tier change', () => {
    expect(profilePatch('off', { tier: 'general', timeScale: 60 })).toBeNull()
    expect(profilePatch('general', null)).toEqual({ tier: 'general', timeScale: 1 })
    expect(profilePatch('extended', { tier: 'general', timeScale: 60 })).toEqual({
      tier: 'extended',
      timeScale: 60,
    })
  })

  it('offers 1, 60 and 3600, plus a scale set through the API', () => {
    expect(scaleOptions(null)).toEqual([1, 60, 3600])
    expect(scaleOptions({ tier: 'general', timeScale: 10 })).toEqual([1, 10, 60, 3600])
  })
})
