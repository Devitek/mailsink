// Expressions of the Brevo template language (Pongo2 grammar): literals, dotted variables,
// list literals, `not`/`and`/`or`, comparisons, `in`, arithmetic and `|filter:arg` chains.
// Parsing never evaluates anything; an unknown filter is a parse error.

export type Expr =
  | { type: 'literal'; value: unknown }
  | { type: 'var'; root: string; path: string[] }
  | { type: 'list'; items: Expr[] }
  | { type: 'unary'; op: 'not' | '-'; arg: Expr }
  | { type: 'binary'; op: string; left: Expr; right: Expr }
  | { type: 'filter'; input: Expr; name: string; arg?: Expr }

type Tok = { kind: 'str' | 'num' | 'name' | 'op'; text: string; value?: unknown }

export class TemplateSyntaxError extends Error {}

const OPS = ['==', '!=', '<>', '<=', '>=', '&&', '||', '<', '>', '!', '+', '-', '*', '/', '%']
const PUNCT = '()[],.|:='

export function lex(source: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  while (i < source.length) {
    const c = source[i] ?? ''
    if (/\s/.test(c)) {
      i++
    } else if (c === '"' || c === "'") {
      let value = ''
      let j = i + 1
      for (; j < source.length && source[j] !== c; j++) {
        value += source[j] === '\\' && j + 1 < source.length ? (source[++j] ?? '') : source[j]
      }
      if (j >= source.length) throw new TemplateSyntaxError('unterminated string')
      out.push({ kind: 'str', text: source.slice(i, j + 1), value })
      i = j + 1
    } else if (/\d/.test(c)) {
      // After a dot only an index: `items.0.1` is two path steps, not a float.
      const re = out.at(-1)?.text === '.' ? /^\d+/ : /^\d+(?:\.\d+)?/
      const text = re.exec(source.slice(i))?.[0] ?? c
      out.push({ kind: 'num', text, value: Number(text) })
      i += text.length
    } else if (/[A-Za-z_]/.test(c)) {
      const text = /^[A-Za-z_]\w*/.exec(source.slice(i))?.[0] ?? c
      out.push({ kind: 'name', text })
      i += text.length
    } else {
      const op = OPS.find((o) => source.startsWith(o, i)) ?? (PUNCT.includes(c) ? c : null)
      if (!op) throw new TemplateSyntaxError(`unexpected character ${c}`)
      out.push({ kind: 'op', text: op })
      i += op.length
    }
  }
  return out
}

const CONSTANTS: Record<string, unknown> = {
  true: true,
  True: true,
  false: false,
  False: false,
  nil: null,
  None: null,
}

const COMPARISONS = new Set(['==', '!=', '<>', '<', '>', '<=', '>=', 'in'])

/** Recursive descent parser over the tokens; `hasFilter` tells which filter names exist. */
export class ExpressionParser {
  private pos = 0
  constructor(
    private readonly toks: Tok[],
    private readonly hasFilter: (name: string) => boolean,
  ) {}

  get done(): boolean {
    return this.pos >= this.toks.length
  }

  peek(offset = 0): Tok | undefined {
    return this.toks[this.pos + offset]
  }

  accept(text: string): boolean {
    if (this.peek()?.text !== text || this.peek()?.kind === 'str') return false
    this.pos++
    return true
  }

  expect(text: string): void {
    if (!this.accept(text)) throw new TemplateSyntaxError(`expected ${text}`)
  }

  name(): string {
    const tok = this.toks[this.pos++]
    if (tok?.kind !== 'name') throw new TemplateSyntaxError('expected a name')
    return tok.text
  }

  expression(): Expr {
    let left = this.and()
    while (this.accept('or') || this.accept('||')) left = this.bin('or', left, this.and())
    return left
  }

  private bin(op: string, left: Expr, right: Expr): Expr {
    return { type: 'binary', op, left, right }
  }

  private and(): Expr {
    let left = this.not()
    while (this.accept('and') || this.accept('&&')) left = this.bin('and', left, this.not())
    return left
  }

  private not(): Expr {
    if (this.accept('not') || this.accept('!')) return { type: 'unary', op: 'not', arg: this.not() }
    return this.comparison()
  }

  private comparison(): Expr {
    const left = this.additive()
    const tok = this.peek()
    if (tok?.kind !== 'str' && tok?.text === 'not' && this.peek(1)?.text === 'in') {
      this.pos += 2
      return { type: 'unary', op: 'not', arg: this.bin('in', left, this.additive()) }
    }
    if (tok && tok.kind !== 'str' && COMPARISONS.has(tok.text)) {
      this.pos++
      return this.bin(tok.text === '<>' ? '!=' : tok.text, left, this.additive())
    }
    return left
  }

  private additive(): Expr {
    let left = this.term()
    for (let op = this.peek()?.text; op === '+' || op === '-'; op = this.peek()?.text) {
      this.pos++
      left = this.bin(op, left, this.term())
    }
    return left
  }

  private term(): Expr {
    let left = this.unary()
    for (
      let op = this.peek()?.text;
      op === '*' || op === '/' || op === '%';
      op = this.peek()?.text
    ) {
      this.pos++
      left = this.bin(op, left, this.unary())
    }
    return left
  }

  private unary(): Expr {
    if (this.accept('-')) return { type: 'unary', op: '-', arg: this.unary() }
    if (this.accept('+')) return this.unary()
    return this.filtered()
  }

  filtered(): Expr {
    let input = this.primary()
    while (this.accept('|')) {
      const name = this.name()
      if (!this.hasFilter(name)) throw new TemplateSyntaxError(`unknown filter ${name}`)
      input = { type: 'filter', input, name, ...(this.accept(':') ? { arg: this.primary() } : {}) }
    }
    return input
  }

  private primary(): Expr {
    const tok = this.toks[this.pos++]
    if (!tok) throw new TemplateSyntaxError('unexpected end of expression')
    if (tok.kind === 'str' || tok.kind === 'num') return { type: 'literal', value: tok.value }
    if (tok.text === '(') {
      const inner = this.expression()
      this.expect(')')
      return inner
    }
    if (tok.text === '[') {
      const items: Expr[] = []
      while (!this.accept(']')) {
        if (items.length > 0) this.expect(',')
        items.push(this.expression())
      }
      return { type: 'list', items }
    }
    if (tok.kind !== 'name') throw new TemplateSyntaxError(`unexpected ${tok.text}`)
    if (Object.hasOwn(CONSTANTS, tok.text)) return { type: 'literal', value: CONSTANTS[tok.text] }
    const path: string[] = []
    while (this.accept('.')) {
      const step = this.toks[this.pos++]
      if (step?.kind !== 'name' && step?.kind !== 'num') throw new TemplateSyntaxError('bad path')
      path.push(step.text)
    }
    return { type: 'var', root: tok.text, path }
  }
}

/** Parses a whole expression; trailing tokens are a syntax error. */
export function parseExpression(source: string, hasFilter: (name: string) => boolean): Expr {
  const parser = new ExpressionParser(lex(source), hasFilter)
  const expr = parser.expression()
  if (!parser.done) throw new TemplateSyntaxError(`unexpected ${parser.peek()?.text}`)
  return expr
}
