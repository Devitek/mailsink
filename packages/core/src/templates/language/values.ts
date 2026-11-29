// Values of the Brevo template language (Pongo2, a Go port of the Django templates). Every
// value comes from JSON (`params`, contact attributes) or from a literal; times and safe
// strings are the two runtime wrappers.

/** A time zone: an IANA name (`UTC` included) or a fixed offset read by `time_parse`. */
export type Zone = { iana: string } | { offsetMinutes: number; abbreviation: string }

/** A Go `time.Time`: epoch milliseconds plus the nanoseconds below the millisecond. */
export interface TimeValue {
  readonly kind: 'time'
  readonly ms: number
  readonly nanos: number
  readonly zone: Zone
}

/** A string that is never HTML-escaped again (`safe`, `escape`, `linebreaks`…). */
export interface SafeString {
  readonly kind: 'safe'
  readonly value: string
}

export const UTC: Zone = { iana: 'UTC' }

export const timeValue = (ms: number, zone: Zone = UTC, nanos = 0): TimeValue => ({
  kind: 'time',
  ms,
  nanos,
  zone,
})

export const safe = (value: string): SafeString => ({ kind: 'safe', value })

export function isTime(value: unknown): value is TimeValue {
  return typeof value === 'object' && value !== null && (value as TimeValue).kind === 'time'
}

export function isSafe(value: unknown): value is SafeString {
  return typeof value === 'object' && value !== null && (value as SafeString).kind === 'safe'
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || isTime(value) || isSafe(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/** One step of a dotted path: own properties of plain objects and array indexes only. */
export function member(current: unknown, key: string): unknown {
  if (Array.isArray(current)) return /^\d+$/.test(key) ? current[Number(key)] : undefined
  if (isPlainObject(current) && Object.hasOwn(current, key)) return current[key]
  return undefined
}

/** Pongo2 truthiness: false, 0, '', nil, an empty list or map are false. */
export function truthy(value: unknown): boolean {
  if (value === undefined || value === null || value === false) return false
  if (typeof value === 'number') return value !== 0 && !Number.isNaN(value)
  if (typeof value === 'string') return value !== ''
  if (isSafe(value)) return value.value !== ''
  if (Array.isArray(value)) return value.length > 0
  if (isPlainObject(value)) return Object.keys(value).length > 0
  return true
}

/** The string a value prints as; `formatTime` prints times (set by the time module). */
export function toText(value: unknown, formatTime: (t: TimeValue) => string): string {
  if (value === undefined || value === null) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  if (typeof value === 'boolean') return value ? 'True' : 'False' // Go/Pongo2 booleans
  if (typeof value === 'bigint') return value.toString()
  if (isSafe(value)) return value.value
  if (isTime(value)) return formatTime(value)
  return JSON.stringify(value) ?? ''
}

/** A number from a number or a numeric string, else NaN. */
export function toNumber(value: unknown): number {
  if (typeof value === 'number') return value
  if (typeof value === 'boolean') return value ? 1 : 0
  const text = typeof value === 'string' ? value : isSafe(value) ? value.value : undefined
  if (text === undefined || text.trim() === '') return Number.NaN
  return Number(text.trim())
}

const unwrap = (value: unknown) => (isSafe(value) ? value.value : value)

/** `==`: numbers by value, strings by content, lists and maps structurally. */
export function equals(left: unknown, right: unknown): boolean {
  const a = unwrap(left)
  const b = unwrap(right)
  if (a === b) return true
  if ((a === undefined || a === null) && (b === undefined || b === null)) return true
  if (isTime(a) && isTime(b)) return a.ms === b.ms && a.nanos === b.nanos
  if (typeof a === 'object' && typeof b === 'object' && a !== null && b !== null) {
    return JSON.stringify(a) === JSON.stringify(b)
  }
  return false
}

/** `<`: numerically when both sides are numbers, else as strings; null when incomparable. */
export function compare(left: unknown, right: unknown): number | null {
  const a = unwrap(left)
  const b = unwrap(right)
  if (isTime(a) && isTime(b)) return a.ms - b.ms || a.nanos - b.nanos
  const x = toNumber(a)
  const y = toNumber(b)
  if (typeof a !== 'string' || typeof b !== 'string') {
    if (!Number.isNaN(x) && !Number.isNaN(y)) return x - y
  }
  if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0
  return null
}

/** `in`: a substring, a list item or a map key. */
export function contains(container: unknown, item: unknown): boolean {
  const haystack = unwrap(container)
  if (typeof haystack === 'string') return haystack.includes(String(unwrap(item) ?? ''))
  if (Array.isArray(haystack)) return haystack.some((entry) => equals(entry, item))
  if (isPlainObject(haystack)) return Object.hasOwn(haystack, String(unwrap(item)))
  return false
}

/** The items a `for` loop or a list filter walks: list items, map entries, characters. */
export function iterable(value: unknown): unknown[] {
  const v = unwrap(value)
  if (Array.isArray(v)) return v
  if (typeof v === 'string') return Array.from(v)
  if (isPlainObject(v)) return Object.keys(v).sort()
  return []
}
