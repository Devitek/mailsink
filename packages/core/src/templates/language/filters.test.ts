import { describe, expect, it } from 'vitest'
import { renderTemplate } from '../render'

// Filters, with the examples of help.brevo.com « Modify the output of a variable using
// filters » where it gives one.

const params = {
  total: 49.995,
  number: 123456.789,
  array: [1, 2, 3, 4],
  zero: 0,
  name: 'emilia',
  msg: 'my red car',
  full: 'JOHN doe',
  html: '<p>This is my test sentence.</p>',
  text: 'line one\nline two',
}
const contact = { FIRSTNAME: 'Abby', MANAGER: 'Elisabeth', EMAIL: 'enzo@acme.test' }
const r = (source: string, html = false) => renderTemplate(source, { params, contact }, { html })

describe('Brevo template language: filters', () => {
  it('formats word case and lengths', () => {
    expect(r('{{ contact.FIRSTNAME|upper }}')).toBe('ABBY')
    expect(r('{{ params.msg|capfirst }}')).toBe('My red car')
    expect(r('{{ params.full|title }}')).toBe('John Doe')
    expect(r('{{ params.full|lower }}')).toBe('john doe')
    expect(r('{{ contact.MANAGER|truncatechars:7 }}')).toBe('Elisab…')
    expect(r('{{ params.name|title|truncatechars:4 }}')).toBe('Emi…')
    expect(r('{{ params.msg|truncatewords:2 }}')).toBe('my red ...')
    expect(r('{{ params.msg|wordcount }}')).toBe('3')
    expect(r('{{ params.msg|cut:" " }}')).toBe('myredcar')
    expect(r('[{{ "ab"|center:6 }}][{{ "ab"|ljust:4 }}][{{ "ab"|rjust:4 }}]')).toBe(
      '[  ab  ][ab  ][  ab]',
    )
  })

  it('inserts defaults', () => {
    expect(r('Hello {{ contact.LASTNAME|default:"there" }},')).toBe('Hello there,')
    expect(r('{{ params.zero|default:"none" }}')).toBe('none')
    expect(r('{{ params.zero|default_if_none:"none" }}')).toBe('0')
  })

  it('formats numbers', () => {
    expect(r('{{ params.total|floatformat:2 }}')).toBe('49.99')
    expect(r('{{ 40.32|floatformat:0 }}')).toBe('40')
    expect(r('{{ 34.0|floatformat }}/{{ 34.26|floatformat }}')).toBe('34/34.3')
    expect(r('{{ 10.578|integer }} {{ "16.765"|integer }}')).toBe('10 16')
    expect(r('{{ 10|float }} {{ "16.765"|float }}')).toBe('10.000000 16.765000')
    expect(r('{{ params.number|lang_format:"en" }}')).toBe('123,456.789')
    expect(r('{{ params.number|lang_format:"fr" }}')).toBe('123\u00a0456,789')
    expect(r('{{ params.number|lang_format:"fr,%.2f" }}')).toBe('123\u00a0456,79')
    expect(r('{{ 5|add:3 }} {{ "a"|add:"b" }} {{ 21|divisibleby:7 }}')).toBe('8 ab True')
    expect(r('{{ 3.14159|stringformat:"%.2f" }} {{ 42|stringformat:"%05d" }}')).toBe('3.14 00042')
  })

  it('reads sequences', () => {
    expect(r('{{ params.array|first }} {{ params.array|last }} {{ params.array|length }}')).toBe(
      '1 4 4',
    )
    expect(r("{{ [1, 2, 3]|join }} {{ [1, 2, 3]|join: '|' }}")).toBe('123 1|2|3')
    expect(r("{{ ['a', 'b', 'c', 'd']|length }} {{ params.array|length_is:4 }}")).toBe('4 True')
    expect(r("{{ params.array|slice:'1:3'|join:',' }}")).toBe('2,3')
  })

  it('marks html safe or escapes it', () => {
    expect(r('{{ params.html|safe }}', true)).toBe('<p>This is my test sentence.</p>')
    expect(r('{{ params.html|striptags }}')).toBe('This is my test sentence.')
    expect(r('{{ params.text|linebreaksbr }}', true)).toBe('line one<br />line two')
    expect(r('{{ params.html|escape }}', true)).toBe('&lt;p&gt;This is my test sentence.&lt;/p&gt;')
    expect(r('{{ "<b>bold text</b> more"|truncatechars_html:5 }}', true)).toBe('<b>bold…</b>')
  })

  it('encodes and hashes', () => {
    expect(r('https://example.com/test?name={{ "Enzo"|base64_encode }}')).toBe(
      'https://example.com/test?name=RW56bw==',
    )
    expect(r("{{ 'RW56bw=='|base64_decode }} {{ 'Enzo'|base64_encode:'raw_std' }}")).toBe(
      'Enzo RW56bw',
    )
    expect(r('{{ "abc"|hash_md5 }}')).toBe('900150983cd24fb0d6963f7d28e17f72')
    expect(r('{{ "a b&c"|urlencode }}')).toBe('a+b%26c')
    expect(r('{{ true|yesno:"on,off" }} {{ 2|pluralize }} {{ 1|pluralize:"y,ies" }}')).toBe(
      'on s y',
    )
  })

  it('leaves the tag verbatim when a filter cannot apply or is not emulated', () => {
    expect(r('{{ 3.5|floatformat:"x" }}')).toBe('{{ 3.5|floatformat:"x" }}')
    expect(r("{{ contact.EMAIL|aes_256:'e5a34a481274c776856d04119bed8188' }}")).toBe(
      "{{ contact.EMAIL|aes_256:'e5a34a481274c776856d04119bed8188' }}",
    )
    expect(r('{{ params.name|date:"2006" }}')).toBe('{{ params.name|date:"2006" }}')
  })
})
