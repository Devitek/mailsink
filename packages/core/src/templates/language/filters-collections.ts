import { FilterError, type FilterFn, intArg, text } from './filter-types'
import { isPlainObject, isSafe, truthy } from './values'

// Fallback and sequence filters of the Brevo template language (Pongo2 behaviour): lists,
// strings (by character) and maps (by sorted key).

function sequence(value: unknown): unknown[] | null {
  const v = isSafe(value) ? value.value : value
  if (Array.isArray(v)) return v
  if (typeof v === 'string') return Array.from(v)
  if (isPlainObject(v)) return Object.keys(v).sort()
  return null
}

const isText = (value: unknown) => typeof value === 'string' || isSafe(value)

/** Python slice bounds `from:to` (either may be empty or negative). */
function slice(value: unknown, arg: unknown): unknown {
  const items = sequence(value)
  if (!items) throw new FilterError('slice needs a sequence')
  const match = /^\s*(-?\d*)\s*:\s*(-?\d*)\s*$/.exec(text(arg))
  if (!match) throw new FilterError('slice takes from:to')
  const bound = (raw: string | undefined, fallback: number) => {
    if (!raw) return fallback
    const n = Number(raw)
    return n < 0 ? Math.max(0, items.length + n) : Math.min(n, items.length)
  }
  const part = items.slice(bound(match[1], 0), bound(match[2], items.length))
  return isText(value) ? part.join('') : part
}

export const COLLECTION_FILTERS: Record<string, FilterFn> = {
  default: (v, arg) => (truthy(v) ? v : arg),
  default_if_none: (v, arg) => (v === undefined || v === null ? arg : v),
  first: (v) => sequence(v)?.[0] ?? '',
  last: (v) => sequence(v)?.at(-1) ?? '',
  join: (v, arg) => {
    const items = sequence(v)
    if (!items) return text(v)
    return items.map(text).join(arg === undefined ? '' : text(arg))
  },
  length: (v) => sequence(v)?.length ?? 0,
  length_is: (v, arg) => (sequence(v)?.length ?? 0) === intArg(arg),
  slice,
  random: (v, _arg, env) => {
    const items = sequence(v)
    if (!items || items.length === 0) return ''
    return items[Math.floor(env.random() * items.length)]
  },
}
