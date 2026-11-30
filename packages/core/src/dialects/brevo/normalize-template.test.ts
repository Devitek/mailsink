import { BrevoSendRequest, type BrevoSendRequestInput } from '@mailsink/contracts'
import type { Template } from '@mailsink/db'
import { describe, expect, it } from 'vitest'
import { fromBrevoRequest } from './normalize'
import { brevoTemplate } from './testing'

// Template fields applied to a send (#190, D316, D317): `toField`, `attachmentUrl` and the
// link variables.

const request = (patch: Partial<BrevoSendRequestInput> = {}) =>
  BrevoSendRequest.parse({ to: [{ email: 'jane@acme.test' }], templateId: 7, ...patch })

const withTemplates = (...list: Template[]) => new Map(list.map((t) => [t.externalId, t]))

const contacts = new Map([
  ['jane@acme.test', { FNAME: 'Jane', LNAME: 'Doe', EMAIL: 'jane@acme.test' }],
  ['john@acme.test', { FNAME: 'John', EMAIL: 'john@acme.test' }],
])

describe('fromBrevoRequest with template fields', () => {
  it('names each to recipient from toField, both syntaxes, unless the request names it', () => {
    const tpl = brevoTemplate({ toField: '{FNAME} {{ contact.LNAME|default:"" }}' })
    const [email] = fromBrevoRequest(
      request({
        to: [
          { email: 'JANE@acme.test' },
          { email: 'john@acme.test' },
          { email: 'kim@acme.test', name: 'Kim' },
          { email: 'nobody@acme.test' },
        ],
      }),
      { templates: withTemplates(tpl), contacts },
    )
    expect(email?.to).toEqual([
      { email: 'jane@acme.test', name: 'Jane Doe' },
      { email: 'john@acme.test', name: 'John' },
      { email: 'kim@acme.test', name: 'Kim' },
      { email: 'nobody@acme.test' },
    ])
    expect(email?.cc).toEqual([])
  })

  it('leaves the recipients as sent without toField', () => {
    const [email] = fromBrevoRequest(request(), { templates: withTemplates(brevoTemplate()) })
    expect(email?.to).toEqual([{ email: 'jane@acme.test' }])
  })

  it('attaches the template file after the request attachments, per version template', () => {
    const record = { url: 'https://files.acme.test/terms.pdf', filename: 'terms.pdf' }
    const file = { filename: 'terms.pdf', content: new Uint8Array([1]) }
    const own = { filename: 'a.txt', content: new Uint8Array([2]) }
    const emails = fromBrevoRequest(
      request({
        messageVersions: [
          { to: [{ email: 'a@acme.test' }] },
          { to: [{ email: 'b@acme.test' }], templateId: 8 },
        ],
      }),
      {
        templates: withTemplates(brevoTemplate(), brevoTemplate({ externalId: 8 })),
        templateAttachments: new Map([
          [7, { attachment: file, record: { ...record, fetched: true, bytes: 1 } }],
        ]),
      },
      { attachments: [own], remote: [] },
    )
    expect(emails[0]?.attachments).toEqual([own, file])
    expect(emails[0]?.metadata).toEqual({
      brevo: { remoteAttachments: [{ ...record, fetched: true, bytes: 1 }] },
    })
    expect(emails[1]?.attachments).toEqual([own])
    expect(emails[1]?.metadata).toBeNull()
  })

  it('renders the link variables to the message and unsubscribe pages of the UI', () => {
    const tpl = brevoTemplate({
      html: '<a href="{{ mirror }}">web</a> <a href="{{ unsubscribe }}">u</a>',
      text: '{{ update_profile }} {{ doubleoptin }}',
    })
    const [email] = fromBrevoRequest(request(), {
      templates: withTemplates(tpl),
      messageIds: ['msg_1'],
      linkBase: 'https://mail.acme.test/w/demo',
    })
    const page = 'https://mail.acme.test/w/demo?m=msg_1'
    const unsubscribe = 'https://mail.acme.test/w/demo/unsubscribe?m=msg_1'
    expect(email?.html).toBe(`<a href="${page}">web</a> <a href="${unsubscribe}">u</a>`)
    expect(email?.text).toBe(`${page}#update_profile ${page}#doubleoptin`)
  })

  it('keeps the link variables verbatim without a message id', () => {
    const tpl = brevoTemplate({ text: '{{ mirror }}' })
    const [email] = fromBrevoRequest(request(), { templates: withTemplates(tpl) })
    expect(email?.text).toBe('{{ mirror }}')
  })
})
