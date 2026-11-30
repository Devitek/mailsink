import { Scope } from './language/evaluate'
import { RenderLimitError, renderNodes } from './language/execute'
import { hasFilter } from './language/filters'
import { type Node, parseTemplate } from './language/parser'
import { timeValue, type Zone } from './language/values'
import { isKnownZone } from './language/zones'

/**
 * Safe renderer of the Brevo Template Language (#29, #171, D126 amended by D286): Pongo2
 * (Django) syntax with `{{ … }}` outputs, `{% if %}`, `{% for %}`, `{% set %}`, `{% with %}`,
 * `{% autoescape %}`, `{% verbatim %}` and the other documented tags, and every documented
 * filter but `aes_*`. Nothing is ever evaluated as code: variables are dotted paths into
 * `params`, `contact`, `time_now` and loop variables, reading only own properties of plain
 * objects and array indexes, so `constructor` or `__proto__` resolve to nothing. An unknown
 * variable renders empty, as Brevo does; `{{ mirror }}`, `{{ unsubscribe }}`,
 * `{{ update_profile }}` and `{{ doubleoptin }}` print `links` (D317), verbatim without. A tag
 * that does not parse (unknown tag or filter, block without its end) or a filter that
 * cannot apply is left verbatim. Html bodies escape inserted values unless `safe` (or
 * `{% autoescape off %}`) says otherwise. A render past the step or size bounds returns
 * the source unchanged.
 */
export interface RenderContext {
  params: Record<string, unknown>
  contact: Record<string, unknown>
  /** `time_now`: the send time, default now. */
  now?: Date | undefined
  /** Zone of `time_now` (the workspace timezone, D23); UTC when absent or unknown. */
  timeZone?: string | undefined
  /** Values of the link variables (`mirror`, `unsubscribe`…), absent: left verbatim (D317). */
  links?: Readonly<Record<string, string>> | undefined
}

export interface RenderOptions {
  /** Escape the inserted values (html bodies). */
  html?: boolean
}

const CACHE_SIZE = 100
const cache = new Map<string, Node[]>()

function parsed(source: string): Node[] {
  const hit = cache.get(source)
  if (hit) return hit
  const nodes = parseTemplate(source, hasFilter)
  if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value as string)
  cache.set(source, nodes)
  return nodes
}

export function renderTemplate(
  source: string,
  context: RenderContext,
  options: RenderOptions = {},
): string {
  if (!source.includes('{')) return source
  const zone: Zone = {
    iana: context.timeZone && isKnownZone(context.timeZone) ? context.timeZone : 'UTC',
  }
  const now = timeValue((context.now ?? new Date()).getTime(), zone)
  const scope = new Scope()
  scope.set('params', context.params)
  scope.set('contact', context.contact)
  scope.set('time_now', now)
  for (const [name, url] of Object.entries(context.links ?? {})) scope.set(name, url)
  try {
    return renderNodes(parsed(source), new Scope(scope), {
      env: { now, zone, random: Math.random },
      autoescape: options.html === true,
      steps: 0,
      cycles: new Map(),
    })
  } catch (error) {
    if (error instanceof RenderLimitError) return source
    throw error
  }
}
