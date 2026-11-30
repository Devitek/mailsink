import type { BrevoAddress } from '@mailsink/contracts'
import { renderTemplate } from '../../templates/render'

// Brevo template `toField` (#190, D316), as create-smtp-template documents it: « To
// personalize the To field », `{FNAME} {LNAME}` (contact attributes) or, with `params`,
// `{{contact.FNAME}} {{contact.LNAME}}`. Each `to` recipient gets the name rendered with
// its own test contact (D287); a recipient the request names keeps that name.

/** `{ATTR}` outside `{{ }}` and `{% %}`: the legacy attribute placeholder. */
const LEGACY_RE = /(?<![{%])\{([A-Za-z_][A-Za-z0-9_]*)\}(?!\})/g

export interface ToFieldVars {
  params: Record<string, unknown>
  now?: Date | undefined
  timeZone?: string | undefined
}

/** The display name `toField` gives a recipient whose attributes are `contact`. */
export function renderToField(
  toField: string,
  contact: Record<string, unknown>,
  vars: ToFieldVars,
): string {
  const legacy = toField.replace(LEGACY_RE, (_, name: string) => {
    const value = Object.hasOwn(contact, name) ? contact[name] : undefined
    return value === undefined || value === null ? '' : String(value)
  })
  return renderTemplate(legacy, { ...vars, contact })
    .replace(/\s+/g, ' ')
    .trim()
}

/** The `to` list with `toField` applied to the recipients the request does not name. */
export function applyToField(
  to: readonly BrevoAddress[],
  toField: string | null | undefined,
  contactOf: (email: string) => Record<string, unknown>,
  vars: ToFieldVars,
): BrevoAddress[] {
  if (!toField) return [...to]
  return to.map((recipient) => {
    if (recipient.name) return recipient
    const name = renderToField(toField, contactOf(recipient.email), vars)
    return name ? { ...recipient, name } : recipient
  })
}
