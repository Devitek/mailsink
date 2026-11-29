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
