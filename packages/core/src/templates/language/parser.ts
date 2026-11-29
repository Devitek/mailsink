import {
  type Expr,
  ExpressionParser,
  lex,
  parseExpression,
  TemplateSyntaxError,
} from './expression'
import { type Token, tokenize } from './lexer'

// Template tree of the Brevo language. Recovery keeps the D126 promise that a template is
// never refused: an output tag that does not parse, an unknown tag, or a block without its
// end tag is printed verbatim and parsing goes on after it.

export type Node =
  | { type: 'text'; text: string }
  | { type: 'output'; raw: string; expr: Expr }
  | { type: 'if'; branches: { cond: Expr | null; body: Node[] }[] }
  | {
      type: 'for'
      names: string[]
      iter: Expr
      reversed: boolean
      sorted: boolean
      limit?: number
      body: Node[]
      empty: Node[]
    }
  | { type: 'set'; name: string; expr: Expr }
  | { type: 'with'; bindings: [string, Expr][]; body: Node[] }
  | { type: 'autoescape'; on: boolean; body: Node[] }
  | { type: 'filter'; chain: Expr; body: Node[] }
  | { type: 'spaceless'; body: Node[] }
  | { type: 'firstof'; exprs: Expr[] }
  | { type: 'cycle'; exprs: Expr[] }
  | { type: 'ifchanged'; exprs: Expr[]; body: Node[]; otherwise: Node[] }
  | { type: 'now'; format: Expr }

/** Name of the variable the body of `{% filter %}` is bound to while its chain runs. */
export const FILTER_BODY = '__filter_body'

const END_TAGS = new Set([
  'elif',
  'else',
  'empty',
  'endif',
  'endfor',
  'endwith',
  'endautoescape',
  'endfilter',
  'endspaceless',
  'endcomment',
  'endifchanged',
])

const TEMPLATE_TAGS: Record<string, string> = {
  openblock: '{%',
  closeblock: '%}',
  openvariable: '{{',
  closevariable: '}}',
  openbrace: '{',
  closebrace: '}',
  opencomment: '{#',
  closecomment: '#}',
}

class Unclosed extends Error {}

type TagToken = Extract<Token, { type: 'tag' }>
type Body = { nodes: Node[]; end?: TagToken }

class Parser {
  pos = 0
  constructor(
    private readonly tokens: Token[],
    private readonly hasFilter: (name: string) => boolean,
  ) {}

  private expr(source: string): Expr {
    return parseExpression(source, this.hasFilter)
  }

  private exprs(source: string): Expr[] {
    const parser = new ExpressionParser(lex(source), this.hasFilter)
    const out: Expr[] = []
    while (!parser.done) out.push(parser.filtered())
    return out
  }

  body(ends: readonly string[]): Body {
    const nodes: Node[] = []
    while (this.pos < this.tokens.length) {
      const token = this.tokens[this.pos++] as Token
      if (token.type === 'text') nodes.push({ type: 'text', text: token.raw })
      else if (token.type === 'output') nodes.push(this.output(token))
      else if (ends.includes(token.name)) return { nodes, end: token }
      else if (END_TAGS.has(token.name)) {
        if (ends.length > 0) throw new Unclosed(token.name)
        nodes.push({ type: 'text', text: token.raw })
      } else {
        const start = this.pos
        try {
          const node = this.tag(token)
          if (node) nodes.push(node)
        } catch (error) {
          if (!(error instanceof Unclosed || error instanceof TemplateSyntaxError)) throw error
          this.pos = start
          nodes.push({ type: 'text', text: token.raw })
        }
      }
    }
    if (ends.length > 0) throw new Unclosed('end of template')
    return { nodes }
  }

  private output(token: Extract<Token, { type: 'output' }>): Node {
    try {
      return { type: 'output', raw: token.raw, expr: this.expr(token.source) }
    } catch (error) {
      if (!(error instanceof TemplateSyntaxError)) throw error
      return { type: 'text', text: token.raw }
    }
  }

  private block(name: string): Node[] {
    return this.body([`end${name}`]).nodes
  }

  private tag(token: TagToken): Node | null {
    const { name, args } = token
    switch (name) {
      case 'if':
        return this.ifTag(args)
      case 'for':
        return this.forTag(args)
      case 'set': {
        const match = /^(\w+)\s*=\s*([\s\S]+)$/.exec(args)
        if (!match) throw new TemplateSyntaxError('bad set')
        return { type: 'set', name: match[1] ?? '', expr: this.expr(match[2] ?? '') }
      }
      case 'with':
        return { type: 'with', bindings: this.withBindings(args), body: this.block('with') }
      case 'autoescape':
        if (args !== 'on' && args !== 'off') throw new TemplateSyntaxError('bad autoescape')
        return { type: 'autoescape', on: args === 'on', body: this.block('autoescape') }
      case 'filter':
        return {
          type: 'filter',
          chain: this.expr(`${FILTER_BODY}|${args}`),
          body: this.block('filter'),
        }
      case 'spaceless':
        return { type: 'spaceless', body: this.block('spaceless') }
      case 'comment':
        this.block('comment')
        return null
      case 'firstof':
        return { type: 'firstof', exprs: this.exprs(args) }
      case 'cycle':
        return { type: 'cycle', exprs: this.exprs(args) }
      case 'now':
        return { type: 'now', format: this.expr(args) }
      case 'templatetag': {
        const text = TEMPLATE_TAGS[args]
        if (text === undefined) throw new TemplateSyntaxError('bad templatetag')
        return { type: 'text', text }
      }
      case 'ifchanged': {
        const exprs = this.exprs(args)
        const first = this.body(['else', 'endifchanged'])
        const otherwise = first.end?.name === 'else' ? this.block('ifchanged') : []
        return { type: 'ifchanged', exprs, body: first.nodes, otherwise }
      }
      default:
        throw new TemplateSyntaxError(`unknown tag ${name}`)
    }
  }

  private ifTag(args: string): Node {
    const branches: { cond: Expr | null; body: Node[] }[] = []
    let cond: Expr | null = this.expr(args)
    for (;;) {
      const part = this.body(cond === null ? ['endif'] : ['elif', 'else', 'endif'])
      branches.push({ cond, body: part.nodes })
      if (part.end?.name === 'endif') return { type: 'if', branches }
      cond = part.end?.name === 'elif' ? this.expr(part.end.args) : null
    }
  }

  private forTag(args: string): Node {
    let rest = args
    let reversed = false
    let sorted = false
    let limit: number | undefined
    for (let m = /\s+(reversed|sorted|limit\s*:\s*(\d+))\s*$/.exec(rest); m; ) {
      if (m[1] === 'reversed') reversed = true
      else if (m[1] === 'sorted') sorted = true
      else limit = Number(m[2])
      rest = rest.slice(0, m.index)
      m = /\s+(reversed|sorted|limit\s*:\s*(\d+))\s*$/.exec(rest)
    }
    const match = /^(\w+)(?:\s*,\s*(\w+))?\s+in\s+([\s\S]+)$/.exec(rest)
    if (!match) throw new TemplateSyntaxError('bad for')
    const names = [match[1] ?? '', ...(match[2] ? [match[2]] : [])]
    const iter = this.expr(match[3] ?? '')
    const first = this.body(['else', 'empty', 'endfor'])
    const empty = first.end?.name === 'endfor' ? [] : this.block('for')
    return { type: 'for', names, iter, reversed, sorted, limit, body: first.nodes, empty }
  }

  private withBindings(args: string): [string, Expr][] {
    const legacy = /^([\s\S]+?)\s+as\s+(\w+)$/.exec(args)
    if (legacy) return [[legacy[2] ?? '', this.expr(legacy[1] ?? '')]]
    const parser = new ExpressionParser(lex(args), this.hasFilter)
    const out: [string, Expr][] = []
    while (!parser.done) {
      const name = parser.name()
      parser.expect('=')
      out.push([name, parser.filtered()])
    }
    if (out.length === 0) throw new TemplateSyntaxError('bad with')
    return out
  }
}

export function parseTemplate(source: string, hasFilter: (name: string) => boolean): Node[] {
  return new Parser(tokenize(source), hasFilter).body([]).nodes
}
