// Time zones of Resend natural language dates (#163, D302, widened by D321): an abbreviation
// (`PST`, `CET`, `JST`), a UTC or GMT offset (`UTC+2`, `GMT-05:30`), or an IANA name
// (`Europe/Paris`). Abbreviations name the zone, so daylight saving follows the date
// (`PST` in July is read as Pacific time), as the Resend examples (`Friday at 3pm ET`) imply.

const ABBREVIATIONS: Record<string, string> = {
  utc: 'UTC',
  gmt: 'UTC',
  z: 'UTC',
  et: 'America/New_York',
  est: 'America/New_York',
  edt: 'America/New_York',
  ct: 'America/Chicago',
  cst: 'America/Chicago',
  cdt: 'America/Chicago',
  mt: 'America/Denver',
  mst: 'America/Denver',
  mdt: 'America/Denver',
  pt: 'America/Los_Angeles',
  pst: 'America/Los_Angeles',
  pdt: 'America/Los_Angeles',
  akst: 'America/Anchorage',
  akdt: 'America/Anchorage',
  hst: 'Pacific/Honolulu',
  brt: 'America/Sao_Paulo',
  wet: 'Europe/Lisbon',
  west: 'Europe/Lisbon',
  bst: 'Europe/London',
  cet: 'Europe/Paris',
  cest: 'Europe/Paris',
  eet: 'Europe/Athens',
  eest: 'Europe/Athens',
  msk: 'Europe/Moscow',
  ist: 'Asia/Kolkata',
  sgt: 'Asia/Singapore',
  hkt: 'Asia/Hong_Kong',
  jst: 'Asia/Tokyo',
  kst: 'Asia/Seoul',
  awst: 'Australia/Perth',
  acst: 'Australia/Adelaide',
  acdt: 'Australia/Adelaide',
  aest: 'Australia/Sydney',
  aedt: 'Australia/Sydney',
  nzst: 'Pacific/Auckland',
  nzdt: 'Pacific/Auckland',
}

const OFFSET = /^(?:utc|gmt)([+-])(\d{1,2})(?::?(\d{2}))?$/

/** Fixed offset zone (`Etc/GMT-2` is UTC+2) or a `+05:30` style offset in minutes. */
export type Zone = { iana: string } | { offsetMinutes: number }

function ianaZone(word: string): string | null {
  if (!word.includes('/')) return null
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: word }).resolvedOptions().timeZone
  } catch {
    return null
  }
}

/** The zone named by one lower-cased word, or null when it names none. */
export function zoneOf(word: string): Zone | null {
  const abbreviation = ABBREVIATIONS[word]
  if (abbreviation) return { iana: abbreviation }
  const offset = OFFSET.exec(word)
  if (offset) {
    const minutes = Number(offset[2]) * 60 + Number(offset[3] ?? 0)
    if (Number(offset[2]) > 14 || Number(offset[3] ?? 0) > 59) return null
    return { offsetMinutes: offset[1] === '-' ? -minutes : minutes }
  }
  const iana = ianaZone(word)
  return iana ? { iana } : null
}
