import { FilterError, type FilterFn, intArg, text } from './filter-types'
import { toNumber } from './values'

// Number filters of the Brevo template language: Pongo2's `add`, `divisibleby`,
// `floatformat`, `get_digit`, `stringformat`, plus Brevo's `integer`, `float` and
// `lang_format`.

function number(value: unknown): number {
  const n = toNumber(value)
  if (Number.isNaN(n)) throw new FilterError('expected a number')
  return n
}

function floatformat(value: unknown, arg: unknown): string {
  const n = toNumber(value)
  if (Number.isNaN(n)) return ''
  const places = intArg(arg, -1)
  const fixed = n.toFixed(Math.abs(places))
  if (places >= 0) return fixed
  return Number.isInteger(Number(fixed)) ? String(Math.round(n)) : fixed
}

/** One Go `fmt` verb with flags, width and precision (`%05.2f`, `%-8s`, `%x`…). */
function sprintf(format: string, value: unknown): string {
  const match = /%([-+ 0#]*)(\d+)?(?:\.(\d+))?([vsdfeEgxXobqtc%])/.exec(format)
  if (!match) throw new FilterError('stringformat needs a verb')
  const [verb, flags = '', width, precision, kind] = match
  let out: string
  if (kind === '%') out = '%'
  else if (kind === 's' || kind === 'v') out = text(value)
  else if (kind === 'q') out = JSON.stringify(text(value))
  else if (kind === 't') out = String(Boolean(value))
  else if (kind === 'c') out = String.fromCodePoint(Math.trunc(number(value)))
  else {
    const n = number(value)
    const p = precision === undefined ? undefined : Number(precision)
    if (kind === 'd') out = String(Math.trunc(n))
    else if (kind === 'f') out = n.toFixed(p ?? 6)
    else if (kind === 'e' || kind === 'E') {
      out = n.toExponential(p ?? 6).replace(/e([+-])(\d)$/, 'e$10$2')
      if (kind === 'E') out = out.toUpperCase()
    } else if (kind === 'g') out = p === undefined ? String(n) : n.toPrecision(p)
    else {
      const radix = kind === 'o' ? 8 : kind === 'b' ? 2 : 16
      out = Math.trunc(n).toString(radix)
      if (kind === 'X') out = out.toUpperCase()
    }
    if (flags.includes('+') && n >= 0) out = `+${out}`
    else if (flags.includes(' ') && n >= 0) out = ` ${out}`
  }
  if (precision !== undefined && kind === 's') out = out.slice(0, Number(precision))
  const w = Number(width ?? 0)
  if (out.length < w) {
    if (flags.includes('-')) out = out.padEnd(w)
    else if (flags.includes('0') && /[dfeExXob]/.test(kind ?? '')) {
      const sign = /^[+\- ]/.test(out) ? (out[0] ?? '') : ''
      out = sign + out.slice(sign ? 1 : 0).padStart(w - sign.length, '0')
    } else out = out.padStart(w)
  }
  return format.replace(verb, out)
}

function langFormat(value: unknown, arg: unknown): string {
  const [lang = 'en', spec] = text(arg).split(',')
  const n = number(value)
  const decimals = spec ? /^%\.(\d+)f$/.exec(spec.trim())?.[1] : undefined
  if (spec && decimals === undefined) throw new FilterError('lang_format takes %.Nf')
  let formatter: Intl.NumberFormat
  try {
    formatter = new Intl.NumberFormat(lang.trim(), {
      ...(decimals === undefined
        ? { maximumFractionDigits: 20 }
        : { minimumFractionDigits: Number(decimals), maximumFractionDigits: Number(decimals) }),
    })
  } catch {
    throw new FilterError('unknown language')
  }
  // Brevo documents a non-break space as the French thousands separator.
  return formatter.format(n).replace(/\u202f/g, '\u00a0')
}

export const NUMBER_FILTERS: Record<string, FilterFn> = {
  add: (v, arg) => {
    const a = toNumber(v)
    const b = toNumber(arg)
    if (!Number.isNaN(a) && !Number.isNaN(b)) return a + b
    return text(v) + text(arg)
  },
  divisibleby: (v, arg) => {
    const d = intArg(arg)
    return d !== 0 && Math.trunc(number(v)) % d === 0
  },
  floatformat: (v, arg) => floatformat(v, arg),
  get_digit: (v, arg) => {
    const n = toNumber(v)
    const position = intArg(arg)
    if (!Number.isInteger(n) || position < 1) return v
    const digits = String(Math.abs(n))
    return position > digits.length ? 0 : Number(digits[digits.length - position])
  },
  integer: (v) => Math.trunc(number(v)),
  float: (v) => number(v).toFixed(6),
  lang_format: (v, arg) => langFormat(v, arg),
  stringformat: (v, arg) => sprintf(text(arg), v),
}
