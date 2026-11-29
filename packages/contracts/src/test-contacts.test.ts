import { describe, expect, it } from 'vitest'
import { TestContactInput, TestContactSeed } from './test-contacts'

describe('TestContactInput (#171)', () => {
  it('lower-cases the email and defaults the attributes', () => {
    expect(TestContactInput.parse({ email: 'Jane@Acme.test' })).toEqual({
      email: 'jane@acme.test',
      attributes: {},
    })
  })

  it('refuses EMAIL and names a template cannot address', () => {
    expect(
      TestContactInput.safeParse({ email: 'a@acme.test', attributes: { EMAIL: 'x' } }).success,
    ).toBe(false)
    expect(
      TestContactInput.safeParse({ email: 'a@acme.test', attributes: { 'FIRST NAME': 'x' } })
        .success,
    ).toBe(false)
    expect(
      TestContactInput.safeParse({
        email: 'a@acme.test',
        attributes: { FIRSTNAME: 'Jane', VIP: true },
      }).success,
    ).toBe(true)
  })

  it('refuses a seed with the same email twice', () => {
    expect(
      TestContactSeed.safeParse([{ email: 'a@acme.test' }, { email: 'A@acme.test' }]).success,
    ).toBe(false)
  })
})
