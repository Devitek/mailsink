import { FilterError, type FilterFn, intArg, text } from './filter-types'
import { toNumber, truthy } from './values'

// String filters of the Brevo template language (Pongo2 behaviour).

const capfirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const words = (s: string) => s.split(/\s+/).filter(Boolean)

/** Go's `url.QueryEscape`: unreserved characters kept, spaces as `+`. */
const queryEscape = (s: string) =>
  encodeURIComponent(s)
    .replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, '+')

const IRI_KEEP = /[A-Za-z0-9\-._~/#%[\]=:;$&()+,!?*@']/
const JS_UNSAFE = new Set(['\\', "'", '"', '<', '>', '&', '=', '-', ';', '\u2028', '\u2029'])
const KEYPAD = ['abc', 'def', 'ghi', 'jkl', 'mno', 'pqrs', 'tuv', 'wxyz']

function pad(value: unknown, arg: unknown, side: 'left' | 'right' | 'center'): string {
  const s = text(value)
  const width = intArg(arg)
  const missing = Math.max(0, width - Array.from(s).length)
  if (side === 'left') return s + ' '.repeat(missing)
  if (side === 'right') return ' '.repeat(missing) + s
  const left = Math.floor(missing / 2)
  return ' '.repeat(left) + s + ' '.repeat(missing - left)
}

const stripTags = (s: string) => s.replace(/<[^>]*>/g, '')

export const TEXT_FILTERS: Record<string, FilterFn> = {
  upper: (v) => text(v).toUpperCase(),
  lower: (v) => text(v).toLowerCase(),
  capfirst: (v) => capfirst(text(v)),
  title: (v) =>
    text(v)
      .toLowerCase()
      .replace(/(^|[^\p{L}\p{N}'])(\p{L})/gu, (_, sep: string, c: string) => sep + c.toUpperCase()),
  cut: (v, arg) => text(v).split(text(arg)).join(''),
  center: (v, arg) => pad(v, arg, 'center'),
  ljust: (v, arg) => pad(v, arg, 'left'),
  rjust: (v, arg) => pad(v, arg, 'right'),
  addslashes: (v) => text(v).replace(/[\\'"]/g, (c) => `\\${c}`),
  escapejs: (v) =>
    Array.from(text(v))
      .map((c) =>
        JS_UNSAFE.has(c) || c.charCodeAt(0) < 32
          ? `\\u${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`
          : c,
      )
      .join(''),
  truncatechars: (v, arg) => {
    const chars = Array.from(text(v))
    const n = intArg(arg)
    if (chars.length <= n) return chars.join('')
    return n <= 0 ? '' : `${chars.slice(0, n - 1).join('')}…`
  },
  truncatewords: (v, arg) => {
    const all = words(text(v))
    const n = intArg(arg)
    return all.length > n ? [...all.slice(0, n), '...'].join(' ') : all.join(' ')
  },
  wordcount: (v) => words(text(v)).length,
  wordwrap: (v, arg) => {
    const all = words(text(v))
    const n = intArg(arg)
    if (n <= 0) throw new FilterError('wordwrap needs a positive count')
    const lines: string[] = []
    for (let i = 0; i < all.length; i += n) lines.push(all.slice(i, i + n).join(' '))
    return lines.join('\n')
  },
  linenumbers: (v) =>
    text(v)
      .split('\n')
      .map((line, i) => `${i + 1}. ${line}`)
      .join('\n'),
  phone2numeric: (v) =>
    text(v).replace(/[a-z]/gi, (c) => {
      const key = KEYPAD.findIndex((letters) => letters.includes(c.toLowerCase()))
      return String(key + 2)
    }),
  make_list: (v) => Array.from(text(v)),
  striptags: (v) => stripTags(text(v)),
  removetags: (v, arg) => {
    const tags = text(arg)
      .split(',')
      .map((t) => t.trim())
      .filter((t) => /^\w+$/.test(t))
    if (tags.length === 0) return text(v)
    return text(v).replace(new RegExp(`</?(?:${tags.join('|')})(?:\\s[^>]*)?/?>`, 'gi'), '')
  },
  urlencode: (v) => queryEscape(text(v)),
  iriencode: (v) =>
    Array.from(text(v))
      .map((c) => (IRI_KEEP.test(c) ? c : encodeURIComponent(c)))
      .join(''),
  pluralize: (v, arg) => {
    const [singular, plural] = arg === undefined ? ['', 's'] : splitPlural(text(arg))
    const count = Array.isArray(v) ? v.length : toNumber(v)
    if (Number.isNaN(count)) throw new FilterError('pluralize needs a number')
    return count === 1 ? singular : plural
  },
  yesno: (v, arg) => {
    const choices = arg === undefined ? ['yes', 'no', 'maybe'] : text(arg).split(',')
    if (choices.length < 2 || choices.length > 3)
      throw new FilterError('yesno needs 2 or 3 choices')
    if (v === undefined || v === null) return choices[2] ?? choices[1]
    return truthy(v) ? choices[0] : choices[1]
  },
}

function splitPlural(arg: string): [string, string] {
  const parts = arg.split(',')
  if (parts.length > 2) throw new FilterError('pluralize takes at most two forms')
  return parts.length === 2 ? [parts[0] ?? '', parts[1] ?? ''] : ['', parts[0] ?? '']
}
