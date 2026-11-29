// Splits a template into text, `{{ … }}` output tags, `{% … %}` block tags and `{# … #}`
// comments. The body of `{% verbatim %}` is text up to `{% endverbatim %}`. An opening
// delimiter without its closing one stays text.

export type Token =
  | { type: 'text'; raw: string }
  | { type: 'output'; raw: string; source: string }
  | { type: 'tag'; raw: string; name: string; args: string }

/** End of a tag whose delimiters close with `close`, skipping quoted strings; -1 if none. */
function closingIndex(source: string, from: number, close: string): number {
  let quote: string | null = null
  for (let i = from; i < source.length; i++) {
    const c = source[i]
    if (quote) {
      if (c === '\\') i++
      else if (c === quote) quote = null
    } else if (c === '"' || c === "'") {
      quote = c
    } else if (source.startsWith(close, i)) {
      return i
    }
  }
  return -1
}

const VERBATIM_END = /\{%-?\s*endverbatim\s*-?%\}/

export function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let text = ''
  let i = 0
  const flush = () => {
    if (text) tokens.push({ type: 'text', raw: text })
    text = ''
  }
  while (i < source.length) {
    const open = source.slice(i, i + 2)
    const close = open === '{{' ? '}}' : open === '{%' ? '%}' : open === '{#' ? '#}' : null
    const end = close ? closingIndex(source, i + 2, close) : -1
    if (!close || end < 0) {
      text += source[i]
      i++
      continue
    }
    const raw = source.slice(i, end + 2)
    const inner = source
      .slice(i + 2, end)
      .replace(/^-/, '')
      .replace(/-$/, '')
      .trim()
    i = end + 2
    if (open === '{#') continue
    flush()
    if (open === '{{') {
      tokens.push({ type: 'output', raw, source: inner })
      continue
    }
    const [, name = '', args = ''] = /^(\w*)\s*([\s\S]*)$/.exec(inner) ?? []
    if (name === 'verbatim') {
      const rest = source.slice(i)
      const match = VERBATIM_END.exec(rest)
      if (match) {
        text += rest.slice(0, match.index)
        i += match.index + match[0].length
        continue
      }
    }
    tokens.push({ type: 'tag', raw, name, args })
  }
  flush()
  return tokens
}
