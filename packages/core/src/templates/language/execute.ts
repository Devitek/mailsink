import { evaluate, Scope } from './evaluate'
import type { Expr } from './expression'
import { type FilterEnv, FilterError, text } from './filter-types'
import { escapeHtml } from './filters-html'
import { formatGoTime } from './go-time'
import { FILTER_BODY, type Node } from './parser'
import { isPlainObject, isSafe, iterable, safe, truthy } from './values'

// Renders a parsed template. Bounded: a render that walks more than MAX_STEPS nodes or
// loop iterations, or writes more than MAX_OUTPUT characters, stops (RenderLimitError).

export const MAX_STEPS = 1_000_000
export const MAX_OUTPUT = 10_000_000

export class RenderLimitError extends Error {}

/** Link variables Brevo fills at send time; Mailsink has no such page, they stay verbatim. */
const LINK_VARIABLES = new Set(['mirror', 'unsubscribe', 'update_profile', 'doubleoptin'])

type Loop = { vars: Record<string, unknown>; changed: Map<Node, string> }

export interface State {
  env: FilterEnv
  autoescape: boolean
  steps: number
  cycles: Map<Node, number>
  loop?: Loop
}

const tryEval = (expr: Expr, scope: Scope, state: State): { value: unknown } | null => {
  try {
    return { value: evaluate(expr, scope, state.env) }
  } catch (error) {
    if (error instanceof FilterError) return null
    throw error
  }
}

function print(value: unknown, state: State): string {
  if (state.autoescape && !isSafe(value)) return escapeHtml(text(value))
  return text(value)
}

function step(state: State): void {
  if (++state.steps > MAX_STEPS) throw new RenderLimitError('too many steps')
}

function loopItems(node: Extract<Node, { type: 'for' }>, value: unknown): unknown[][] {
  const two = node.names.length === 2
  let items: unknown[][] =
    two && isPlainObject(value)
      ? Object.keys(value)
          .sort()
          .map((k) => [k, value[k]])
      : iterable(value).map((item) => (two && Array.isArray(item) ? item : [item]))
  if (node.sorted) items = [...items].sort((a, b) => text(a[0]).localeCompare(text(b[0])))
  if (node.reversed) items = [...items].reverse()
  return node.limit === undefined ? items : items.slice(0, node.limit)
}

function renderFor(node: Extract<Node, { type: 'for' }>, scope: Scope, state: State): string {
  const result = tryEval(node.iter, scope, state)
  const items = result ? loopItems(node, result.value) : []
  if (items.length === 0) return renderNodes(node.empty, scope, state)
  const parent = state.loop
  const changed = new Map<Node, string>()
  let out = ''
  items.forEach((values, i) => {
    step(state)
    const inner = new Scope(scope)
    node.names.forEach((name, j) => {
      inner.set(name, values[j])
    })
    const vars = {
      Counter: i + 1,
      Counter0: i,
      Revcounter: items.length - i,
      Revcounter0: items.length - i - 1,
      First: i === 0,
      Last: i === items.length - 1,
      Parentloop: parent?.vars ?? null,
    }
    inner.set('forloop', vars)
    state.loop = { vars, changed }
    out += renderNodes(node.body, inner, state)
  })
  state.loop = parent
  return out
}

function renderNode(node: Node, scope: Scope, state: State): string {
  step(state)
  switch (node.type) {
    case 'text':
      return node.text
    case 'output': {
      const e = node.expr
      if (e.type === 'var' && LINK_VARIABLES.has(e.root) && !scope.has(e.root)) return node.raw
      const result = tryEval(e, scope, state)
      return result ? print(result.value, state) : node.raw
    }
    case 'if': {
      for (const branch of node.branches) {
        if (branch.cond === null || truthy(tryEval(branch.cond, scope, state)?.value)) {
          return renderNodes(branch.body, scope, state)
        }
      }
      return ''
    }
    case 'for':
      return renderFor(node, scope, state)
    case 'set': {
      const result = tryEval(node.expr, scope, state)
      scope.set(node.name, result?.value)
      return ''
    }
    case 'with': {
      const inner = new Scope(scope)
      for (const [name, expr] of node.bindings) inner.set(name, tryEval(expr, scope, state)?.value)
      return renderNodes(node.body, inner, state)
    }
    case 'autoescape': {
      const previous = state.autoescape
      state.autoescape = node.on
      const out = renderNodes(node.body, scope, state)
      state.autoescape = previous
      return out
    }
    case 'filter': {
      const inner = new Scope(scope)
      inner.set(FILTER_BODY, safe(renderNodes(node.body, scope, state)))
      return text(tryEval(node.chain, inner, state)?.value ?? '')
    }
    case 'spaceless':
      return renderNodes(node.body, scope, state).replace(/>\s+</g, '><').trim()
    case 'firstof': {
      for (const expr of node.exprs) {
        const value = tryEval(expr, scope, state)?.value
        if (truthy(value)) return print(value, state)
      }
      return ''
    }
    case 'cycle': {
      if (node.exprs.length === 0) return ''
      const index = state.cycles.get(node) ?? 0
      state.cycles.set(node, index + 1)
      const expr = node.exprs[index % node.exprs.length] as Expr
      return print(tryEval(expr, scope, state)?.value, state)
    }
    case 'ifchanged': {
      const body = renderNodes(node.body, scope, state)
      const key =
        node.exprs.length > 0
          ? JSON.stringify(node.exprs.map((e) => text(tryEval(e, scope, state)?.value)))
          : body
      const changed = state.loop?.changed
      if (changed?.get(node) === key) return renderNodes(node.otherwise, scope, state)
      changed?.set(node, key)
      return body
    }
    case 'now':
      return formatGoTime(state.env.now, text(tryEval(node.format, scope, state)?.value))
  }
}

export function renderNodes(nodes: readonly Node[], scope: Scope, state: State): string {
  let out = ''
  for (const node of nodes) {
    out += renderNode(node, scope, state)
    if (out.length > MAX_OUTPUT) throw new RenderLimitError('output too large')
  }
  return out
}
