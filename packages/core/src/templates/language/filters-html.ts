import { type FilterFn, intArg, text } from './filter-types'
import { isSafe, safe } from './values'

// HTML filters of the Brevo template language. Their output is marked safe, so the html
// body does not escape it a second time; `safe` itself only marks its input.

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c)

/** The input as HTML: a safe string as is, anything else escaped. */
const asHtml = (value: unknown) => (isSafe(value) ? value.value : escapeHtml(text(value)))

const URL_RE = /\b((?:https?:\/\/|www\.)[^\s<>"']+[^\s<>"'.,;:!?)])/g

function urlize(value: unknown, limit?: number): string {
  return asHtml(value).replace(URL_RE, (url) => {
    const href = url.startsWith('www.') ? `http://${url}` : url
    const label = limit !== undefined && url.length > limit ? `${url.slice(0, limit)}...` : url
    return `<a href="${href}" rel="nofollow">${label}</a>`
  })
}

const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'area', 'base', 'col', 'wbr'])

/**
 * Truncates the visible text of an html string to `limit` units (characters or words),
 * appending `ellipsis` and closing the tags left open.
 */
function truncateHtml(html: string, limit: number, unit: 'char' | 'word', ellipsis: string) {
  const open: string[] = []
  let out = ''
  let used = 0
  for (const part of html.split(/(<[^>]*>)/)) {
    if (part.startsWith('<')) {
      const tag = /^<\s*(\/)?\s*([A-Za-z][\w-]*)/.exec(part)
      if (tag?.[1]) open.splice(open.lastIndexOf(tag[2]?.toLowerCase() ?? ''), 1)
      else if (tag?.[2] && !VOID.has(tag[2].toLowerCase()) && !part.endsWith('/>')) {
        open.push(tag[2].toLowerCase())
      }
      out += part
      continue
    }
    const pieces = unit === 'char' ? Array.from(part) : part.split(/(\s+)/)
    for (const piece of pieces) {
      const counts = unit === 'char' || /\S/.test(piece)
      if (counts && used >= limit) {
        return (
          out +
          ellipsis +
          open
            .reverse()
            .map((t) => `</${t}>`)
            .join('')
        )
      }
      if (counts) used++
      out += piece
    }
  }
  return out
}

export const HTML_FILTERS: Record<string, FilterFn> = {
  safe: (v) => (isSafe(v) ? v : safe(text(v))),
  escape: (v) => safe(escapeHtml(text(v))),
  linebreaksbr: (v) => safe(asHtml(v).replace(/\r?\n/g, '<br />')),
  linebreaks: (v) =>
    safe(
      asHtml(v)
        .replace(/\r\n/g, '\n')
        .split(/\n{2,}/)
        .map((p) => `<p>${p.replace(/\n/g, '<br />')}</p>`)
        .join('\n\n'),
    ),
  urlize: (v) => safe(urlize(v)),
  urlizetrunc: (v, arg) => safe(urlize(v, intArg(arg))),
  truncatechars_html: (v, arg) => {
    const html = text(v) // the input is html, as in Pongo2
    const n = intArg(arg)
    const visible = Array.from(html.replace(/<[^>]*>/g, '')).length
    return safe(visible <= n ? html : truncateHtml(html, Math.max(0, n - 1), 'char', '…'))
  },
  truncatewords_html: (v, arg) => safe(truncateHtml(text(v), intArg(arg), 'word', ' ...')),
}
