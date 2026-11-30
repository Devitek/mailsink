import { isTimeZone } from '@mailsink/contracts'
import { z } from 'zod'

// Validation of the workspace time zone card (D290); the message comes translated.

export const timezoneSchema = (invalid: string) =>
  z.object({
    timezone: z
      .string()
      .trim()
      .refine((value) => value !== '' && isTimeZone(value), invalid),
  })

/**
 * Choices of the time zone combobox: the IANA zones of the runtime
 * (`Intl.supportedValuesOf('timeZone')`), sorted, with `UTC` and the stored zone added when
 * the runtime does not list them (an alias such as `Europe/Kiev` stays selectable).
 */
export function timeZoneOptions(current: string): string[] {
  const zones = new Set(Intl.supportedValuesOf('timeZone'))
  zones.add('UTC')
  if (current) zones.add(current)
  return [...zones].sort((a, b) => a.localeCompare(b, 'en'))
}
