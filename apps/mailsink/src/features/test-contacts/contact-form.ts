import { Email, TestContactAttributes, type TestContactView } from '@mailsink/contracts'

// Values and validation of the test contact editor (#171): an address and the attributes as
// a JSON object (`{ "FIRSTNAME": "Jane" }`), read by `{{ contact.FIRSTNAME }}`.

export type ContactValues = { email: string; attributes: string }

export type ContactMessages = { email: string; json: string; attributes: string }

export const contactDefaults = (): ContactValues => ({
  email: '',
  attributes: '{\n  "FIRSTNAME": "Jane"\n}',
})

export const contactValues = (view: TestContactView): ContactValues => ({
  email: view.email,
  attributes: JSON.stringify(view.attributes, null, 2),
})

export type ContactParsed =
  | { ok: true; email: string; attributes: Record<string, unknown> }
  | { ok: false; errors: Partial<Record<keyof ContactValues, string>> }

/** Validates the editor values; blank attributes are `{}`. */
export function parseContact(values: ContactValues, m: ContactMessages): ContactParsed {
  const errors: Partial<Record<keyof ContactValues, string>> = {}
  const email = Email.safeParse(values.email.trim())
  if (!email.success) errors.email = m.email
  let raw: unknown = {}
  if (values.attributes.trim() !== '') {
    try {
      raw = JSON.parse(values.attributes)
    } catch {
      errors.attributes = m.json
    }
  }
  const attributes = TestContactAttributes.safeParse(raw)
  if (!errors.attributes && !attributes.success) errors.attributes = m.attributes
  if (!email.success || !attributes.success || errors.attributes) return { ok: false, errors }
  return { ok: true, email: email.data, attributes: attributes.data }
}
