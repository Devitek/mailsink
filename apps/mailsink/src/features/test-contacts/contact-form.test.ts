import { describe, expect, it } from 'vitest'
import { contactDefaults, contactValues, parseContact } from './contact-form'

const m = { email: 'email', json: 'json', attributes: 'attributes' }

describe('test contact form', () => {
  it('parses an address and a JSON object of attributes', () => {
    expect(parseContact({ ...contactDefaults(), email: ' Jane@Acme.test ' }, m)).toEqual({
      ok: true,
      email: 'jane@acme.test',
      attributes: { FIRSTNAME: 'Jane' },
    })
    expect(parseContact({ email: 'a@acme.test', attributes: '' }, m)).toMatchObject({
      ok: true,
      attributes: {},
    })
  })

  it('reports a bad address, bad JSON and refused attributes', () => {
    expect(parseContact({ email: 'nope', attributes: '{' }, m)).toEqual({
      ok: false,
      errors: { email: 'email', attributes: 'json' },
    })
    expect(parseContact({ email: 'a@acme.test', attributes: '[1]' }, m)).toEqual({
      ok: false,
      errors: { attributes: 'attributes' },
    })
    expect(parseContact({ email: 'a@acme.test', attributes: '{"EMAIL":"x"}' }, m)).toMatchObject({
      ok: false,
    })
  })

  it('reads a contact back', () => {
    const view = {
      id: 'ctc_1',
      email: 'a@acme.test',
      attributes: { VIP: true },
      createdAt: '',
      updatedAt: '',
    }
    expect(contactValues(view)).toEqual({ email: 'a@acme.test', attributes: '{\n  "VIP": true\n}' })
  })
})
