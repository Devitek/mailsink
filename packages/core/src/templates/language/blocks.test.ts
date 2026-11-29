import { describe, expect, it } from 'vitest'
import { renderTemplate } from '../render'

// Tags of the Brevo Template Language, with the examples of help.brevo.com (« [Manual] Show
// or hide content using if statements », « [Manual] Repeat a block of items in your emails
// using for loops »).

const params = {
  items: [
    { name: 'Black shoes', price: 99, currency: '$' },
    { name: 'White shirt', price: 20, currency: '$' },
    { name: 'Red pants', price: 49, currency: '$' },
  ],
  users: [],
  tutors: [{ name: 'Abby Smith' }, { name: 'James Doe' }],
  shipping_method: 'express delivery',
  countries: ['Argentina', 'Germany', 'Mexico'],
  html: '<b>x</b>',
}
const contact = { EMAIL: 'jane@acme.test', gender: 'Female', lastname: 'Jones', donor: true }
const render = (source: string, html = false) =>
  renderTemplate(source, { params, contact }, { html }).replace(/\s+/g, ' ').trim()

describe('Brevo template language: if', () => {
  it('tests truthiness, ==, in, not, and/or', () => {
    expect(render('{% if params.tutors %}yes{% endif %}{% if params.users %}no{% endif %}')).toBe(
      'yes',
    )
    expect(render('{% if contact.donor == true %}Thanks{% endif %}')).toBe('Thanks')
    expect(render('{% if "express" in params.shipping_method %}fast{% endif %}')).toBe('fast')
    expect(render('{% if not params.missing %}none{% endif %}')).toBe('none')
    expect(render('{% if contact.gender == "Female" and contact.donor %}ok{% endif %}')).toBe('ok')
    expect(render('{% if contact.gender == "Male" or contact.donor %}ok{% endif %}')).toBe('ok')
    expect(render('{% if "Mexico" in params.countries %}mx{% endif %}')).toBe('mx')
    expect(render('{% if "Peru" not in params.countries %}pe{% endif %}')).toBe('pe')
  })

  it('picks the elif or else branch', () => {
    const source =
      'Hello {% if contact.gender == "Male" %}Mr. {{ contact.lastname }},{% elif contact.gender == "Female" %}Ms. {{ contact.lastname }},{% else %}there,{% endif %}'
    expect(render(source)).toBe('Hello Ms. Jones,')
  })

  it('compares numbers', () => {
    expect(
      render(
        '{% for i in params.items %}{% if i.price > 40 %}{{ i.name }};{% endif %}{% endfor %}',
      ),
    ).toBe('Black shoes;Red pants;')
  })
})

describe('Brevo template language: for', () => {
  it('loops with forloop counters, else, limit and reversed', () => {
    expect(
      render('{% for item in params.items %}{{ forloop.Counter }}. {{ item.name }} {% endfor %}'),
    ).toBe('1. Black shoes 2. White shirt 3. Red pants')
    expect(render('{% for u in params.users %}{{ u }}{% else %}No user found{% endfor %}')).toBe(
      'No user found',
    )
    expect(render('{% for item in params.items limit:2 %}{{ item.name }};{% endfor %}')).toBe(
      'Black shoes;White shirt;',
    )
    expect(render('{% for c in params.countries reversed %}{{ c }} {% endfor %}')).toBe(
      'Mexico Germany Argentina',
    )
    expect(
      render(
        '{% for p in params.items %}{{ p.name }}{% if not forloop.Last %},{% endif %}{% endfor %}',
      ),
    ).toBe('Black shoes,White shirt,Red pants')
    expect(render('{% for p in params.items %}{{ forloop.Revcounter0 }}{% endfor %}')).toBe('210')
  })

  it('slices the loop and reads the parent loop', () => {
    expect(render("{% for p in params.items|slice:':2' %}{{ p.name }};{% endfor %}")).toBe(
      'Black shoes;White shirt;',
    )
    expect(
      render(
        '{% for a in params.countries limit:2 %}{% for b in params.tutors %}{{ forloop.Parentloop.Counter }}{{ forloop.Counter }} {% endfor %}{% endfor %}',
      ),
    ).toBe('11 12 21 22')
  })

  it('iterates over map entries', () => {
    expect(
      renderTemplate('{% for k, v in params.m %}{{ k }}={{ v }};{% endfor %}', {
        params: { m: { b: 2, a: 1 } },
        contact: {},
      }),
    ).toBe('a=1;b=2;')
  })
})

describe('Brevo template language: other tags', () => {
  it('keeps verbatim blocks and drops comments', () => {
    expect(render('{% verbatim %}{{ Print variable }}{% endverbatim %}')).toBe(
      '{{ Print variable }}',
    )
    expect(render('a{# note #}b{% comment %}{{ params.html }}{% endcomment %}c')).toBe('abc')
  })

  it('switches autoescape off in html bodies', () => {
    expect(render('{{ params.html }}', true)).toBe('&lt;b&gt;x&lt;/b&gt;')
    expect(render('{% autoescape off %}{{ params.html }}{% endautoescape %}', true)).toBe(
      '<b>x</b>',
    )
  })

  it('sets and binds variables', () => {
    expect(render('{% set n = params.items|length %}{{ n }}')).toBe('3')
    expect(render('{% with first=params.items.0 %}{{ first.name }}{% endwith %}')).toBe(
      'Black shoes',
    )
    expect(render('{% firstof params.none contact.lastname "x" %}')).toBe('Jones')
    expect(render('{% for c in params.countries %}{% cycle "a" "b" %}{% endfor %}')).toBe('aba')
    expect(render('{% filter upper %}hi {{ contact.lastname }}{% endfilter %}')).toBe('HI JONES')
    expect(render('{% templatetag openvariable %}')).toBe('{{')
  })

  it('leaves a block without its end tag verbatim and goes on', () => {
    expect(render('{% if params.tutors %}a {{ contact.lastname }}')).toBe(
      '{% if params.tutors %}a Jones',
    )
    expect(render('{% for c in params.countries %}{% if c %}{{ c }}{% endfor %}')).toBe(
      '{% if c %}Argentina{% if c %}Germany{% if c %}Mexico',
    )
  })

  it('stops a render that would never end and returns the source', () => {
    const big = Array.from({ length: 200 }, (_, i) => i)
    const source =
      '{% for a in params.x %}{% for b in params.x %}{% for c in params.x %}.{% endfor %}{% endfor %}{% endfor %}'
    expect(renderTemplate(source, { params: { x: big }, contact: {} })).toBe(source)
  })
})
