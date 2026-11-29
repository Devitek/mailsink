import type { Expr } from './expression'
import { type FilterEnv, FilterError, text } from './filter-types'
import { FILTERS } from './filters'
import { compare, contains, equals, member, toNumber, truthy } from './values'

// Evaluation of expressions against the scopes of a render. Reads only own properties of
// plain objects and array indexes (`member`), never calls anything but the filters.

export class Scope {
  private readonly vars = new Map<string, unknown>()
  constructor(readonly parent?: Scope) {}

  has(name: string): boolean {
    return this.vars.has(name) || (this.parent?.has(name) ?? false)
  }

  get(name: string): unknown {
    if (this.vars.has(name)) return this.vars.get(name)
    return this.parent?.get(name)
  }

  set(name: string, value: unknown): void {
    this.vars.set(name, value)
  }
}

function arithmetic(op: string, left: unknown, right: unknown): unknown {
  const a = toNumber(left)
  const b = toNumber(right)
  if (Number.isNaN(a) || Number.isNaN(b)) {
    if (op === '+') return text(left) + text(right)
    throw new FilterError(`${op} needs numbers`)
  }
  const ints = Number.isInteger(a) && Number.isInteger(b)
  switch (op) {
    case '+':
      return a + b
    case '-':
      return a - b
    case '*':
      return a * b
    case '/':
      if (b === 0) throw new FilterError('division by zero')
      return ints ? Math.trunc(a / b) : a / b
    default:
      if (b === 0) throw new FilterError('division by zero')
      return a % b
  }
}

function binary(op: string, left: Expr, right: Expr, scope: Scope, env: FilterEnv): unknown {
  if (op === 'and') {
    return truthy(evaluate(left, scope, env)) && truthy(evaluate(right, scope, env))
  }
  if (op === 'or') {
    return truthy(evaluate(left, scope, env)) || truthy(evaluate(right, scope, env))
  }
  const a = evaluate(left, scope, env)
  const b = evaluate(right, scope, env)
  switch (op) {
    case '==':
      return equals(a, b)
    case '!=':
      return !equals(a, b)
    case 'in':
      return contains(b, a)
    case '<':
    case '>':
    case '<=':
    case '>=': {
      const order = compare(a, b)
      if (order === null) return false
      return op === '<' ? order < 0 : op === '>' ? order > 0 : op === '<=' ? order <= 0 : order >= 0
    }
    default:
      return arithmetic(op, a, b)
  }
}

export function evaluate(expr: Expr, scope: Scope, env: FilterEnv): unknown {
  switch (expr.type) {
    case 'literal':
      return expr.value
    case 'list':
      return expr.items.map((item) => evaluate(item, scope, env))
    case 'var': {
      let value = scope.get(expr.root)
      for (const key of expr.path) value = member(value, key)
      return value
    }
    case 'unary': {
      const value = evaluate(expr.arg, scope, env)
      if (expr.op === 'not') return !truthy(value)
      const n = toNumber(value)
      if (Number.isNaN(n)) throw new FilterError('- needs a number')
      return -n
    }
    case 'binary':
      return binary(expr.op, expr.left, expr.right, scope, env)
    case 'filter': {
      const input = evaluate(expr.input, scope, env)
      const arg = expr.arg ? evaluate(expr.arg, scope, env) : undefined
      const filter = FILTERS[expr.name]
      if (!filter) throw new FilterError(`unknown filter ${expr.name}`)
      return filter(input, arg, env)
    }
  }
}
