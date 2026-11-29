import { describe, expect, it } from 'vitest'
import { BrevoSendRequest, BrevoSendResponse } from './brevo'
import { issueCode } from './common'

const base = {
  sender: { email: 'App@Example.com', name: 'App' },
  to: [{ email: 'jane@x.io' }],
  subject: 'Hi',
  htmlContent: '<p>Hi</p>',
}

const codes = (input: unknown) =>
  BrevoSendRequest.safeParse(input).error?.issues.map((i) => issueCode(i) ?? i.code) ?? []

describe('BrevoSendRequest', () => {
  it('accepts the SDK example and lower-cases addresses', () => {
    const parsed = BrevoSendRequest.parse(base)
    expect(parsed.sender).toEqual({ email: 'app@example.com', name: 'App' })
  })

  it('stringifies header values', () => {
    const parsed = BrevoSendRequest.parse({ ...base, headers: { 'X-Count': 3, 'X-On': true } })
    expect(parsed.headers).toEqual({ 'X-Count': '3', 'X-On': 'true' })
  })

  it('needs sender, subject and content without templateId', () => {
    expect(codes({ to: base.to })).toEqual(
      expect.arrayContaining(['content_required', 'sender_required', 'subject_required']),
    )
  })

  it('takes sender, subject and content from the template', () => {
    expect(codes({ to: base.to, templateId: 12 })).toEqual([])
  })

  it('needs to unless messageVersions is set', () => {
    expect(codes({ ...base, to: undefined })).toContain('to_required')
    expect(codes({ ...base, to: undefined, messageVersions: [{ to: base.to }] })).toEqual([])
  })

  it('accepts per-version subjects instead of a global one', () => {
    const versions = [{ to: base.to, subject: 'A' }, { to: base.to }]
    expect(codes({ ...base, subject: undefined, messageVersions: versions })).toContain(
      'subject_required',
    )
    versions[1] = { to: base.to, subject: 'B' }
    expect(codes({ ...base, subject: undefined, messageVersions: versions })).toEqual([])
  })

  it('caps a version at 99 recipients and a request at 2000', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ email: `u${i}@x.io` }))
    expect(codes({ ...base, to: many(100) })).toContain('too_big')
    const versions = Array.from({ length: 21 }, () => ({ to: many(99) }))
    expect(codes({ ...base, messageVersions: versions })).toContain('too_many_recipients')
  })

  it('needs a name with base64 content', () => {
    expect(codes({ ...base, attachment: [{ content: 'aGk=' }] })).toContain(
      'attachment_name_required',
    )
    expect(codes({ ...base, attachment: [{ name: 'a.txt' }] })).toContain(
      'attachment_content_required',
    )
    expect(codes({ ...base, attachment: [{ url: 'https://x.io/a.pdf' }] })).toEqual([])
  })

  it('allows only the documented attachment extensions (#174)', () => {
    const one = (a: object) => codes({ ...base, attachment: [a] })
    expect(one({ content: 'aGk=', name: 'run.exe' })).toContain('attachment_extension_unsupported')
    expect(one({ content: 'aGk=', name: 'README' })).toContain('attachment_extension_unsupported')
    expect(one({ content: 'aGk=', name: 'Report.PDF' })).toEqual([])
    expect(one({ url: 'https://files.example.com/a/b.ics?sig=1' })).toEqual([])
    expect(one({ url: 'https://files.example.com/b.ics', name: 'b.js' })).toContain(
      'attachment_extension_unsupported',
    )
  })

  it('refuses sender.id, which needs a sender registry (#174, D297)', () => {
    expect(codes({ ...base, sender: { id: 3 } })).toEqual(['sender_id_unsupported'])
    expect(codes({ ...base, sender: { name: 'App' } })).toEqual(['sender_email_required'])
  })

  it('validates the tracking booleans of recipients, then drops them (#174)', () => {
    const to = [{ email: 'jane@example.com', contactPixelTrackingConsent: true }]
    expect(BrevoSendRequest.parse({ ...base, to }).to).toEqual([{ email: 'jane@example.com' }])
    const bad = [{ email: 'jane@example.com', removeTrackingPixel: 'yes' }]
    expect(codes({ ...base, cc: bad })).toEqual(['invalid_type'])
  })

  it('converts header names to Title-Case and refuses standard headers (#174)', () => {
    const headers = { 'x-mailin-custom': 'a', 'sender.ip': '1.2.3.4', idempotencyKey: 'k' }
    expect(BrevoSendRequest.parse({ ...base, headers }).headers).toEqual({
      'X-Mailin-Custom': 'a',
      'sender.ip': '1.2.3.4',
      idempotencyKey: 'k',
    })
    expect(codes({ ...base, headers: { Subject: 'x', 'reply-to': 'y' } })).toEqual([
      'standard_header_unsupported',
      'standard_header_unsupported',
    ])
  })

  it('bounds params at 100 KB per object and 1000 KB in total (#174)', () => {
    const big = { blob: 'x'.repeat(100 * 1024) }
    expect(codes({ ...base, params: big })).toEqual(['params_too_large'])
    const params = { blob: 'x'.repeat(90 * 1024) }
    const versions = Array.from({ length: 12 }, () => ({ to: base.to, params }))
    expect(codes({ ...base, messageVersions: versions })).toEqual(['params_too_large'])
    expect(codes({ ...base, messageVersions: versions.slice(0, 10) })).toEqual([])
  })

  it('takes tags without Mailsink bounds (D298)', () => {
    const tags = Array.from({ length: 60 }, () => 'x'.repeat(300))
    expect(codes({ ...base, tags })).toEqual([])
  })
})

describe('BrevoSendRequest: messageVersions rules (#162)', () => {
  const versions = (patch: Record<string, unknown>) => [{ to: [{ email: 'a@x.io' }], ...patch }]

  it('takes a per-version templateId only with a global one', () => {
    const { htmlContent: _, ...noContent } = base
    expect(
      codes({ ...noContent, templateId: 1, messageVersions: versions({ templateId: 2 }) }),
    ).toEqual([])
    expect(codes({ ...base, to: undefined, messageVersions: versions({ templateId: 2 }) })).toEqual(
      ['version_template_requires_global'],
    )
  })

  it('takes per-version content only when a global htmlContent or textContent exists', () => {
    expect(codes({ ...base, messageVersions: versions({ textContent: 'x' }) })).toEqual([])
    const { htmlContent: _, ...noContent } = base
    expect(
      codes({
        ...noContent,
        templateId: 1,
        messageVersions: versions({ htmlContent: '<p>x</p>' }),
      }),
    ).toEqual(['version_content_requires_global'])
  })
})

describe('BrevoSendResponse', () => {
  it('is a messageId or a list of messageIds', () => {
    expect(BrevoSendResponse.safeParse({ messageId: '<a@b>' }).success).toBe(true)
    expect(BrevoSendResponse.safeParse({ messageIds: ['<a@b>'] }).success).toBe(true)
  })
})
