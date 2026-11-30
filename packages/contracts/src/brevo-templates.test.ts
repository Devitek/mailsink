import { describe, expect, it } from 'vitest'
import {
  BrevoCreateTemplateRequest,
  BrevoListTemplatesQuery,
  BrevoPreviewRequest,
  BrevoTemplateRef,
} from './brevo-templates'
import { issueCode } from './common'

const codes = (input: unknown) =>
  BrevoCreateTemplateRequest.safeParse(input).error?.issues.map((i) => issueCode(i) ?? i.code) ?? []

const base = {
  templateName: 'Order',
  subject: 'Thanks',
  sender: { email: 'Shop@Acme.test' },
  htmlContent: '<p>Thanks!</p>',
}

describe('Brevo template contracts (#170)', () => {
  it('reads a numeric or a custom template id', () => {
    expect(BrevoTemplateRef.parse('12')).toBe(12)
    expect(BrevoTemplateRef.parse('order-confirmation')).toBe('order-confirmation')
    expect(BrevoTemplateRef.safeParse('1abc').success).toBe(false)
  })

  it('validates a creation as Brevo does', () => {
    expect(BrevoCreateTemplateRequest.parse(base).sender.email).toBe('shop@acme.test')
    expect(codes({ ...base, htmlContent: 'too short' })).toEqual(['html_too_short'])
    expect(codes({ ...base, htmlContent: undefined })).toEqual(['html_content_required'])
    const byUrl = { ...base, htmlContent: undefined, htmlUrl: 'https://acme.test/t.html' }
    expect(codes(byUrl)).toEqual([])
    expect(codes({ ...byUrl, htmlUrl: 'ftp://acme.test/t.html' })).toEqual(['invalid_format'])
    expect(codes({ ...base, attachmentUrl: 'https://acme.test/terms.pdf?v=2' })).toEqual([])
    expect(codes({ ...base, attachmentUrl: 'https://acme.test/run.exe' })).toEqual([
      'attachment_extension_unsupported',
    ])
    expect(codes({ ...base, sender: { id: 3 } })).toEqual(
      expect.arrayContaining(['sender_id_unsupported']),
    )
  })

  it('defaults the list query and parses templateStatus', () => {
    expect(BrevoListTemplatesQuery.parse({})).toEqual({ limit: 50, offset: 0, sort: 'desc' })
    expect(BrevoListTemplatesQuery.parse({ templateStatus: 'false' }).templateStatus).toBe(false)
    expect(BrevoListTemplatesQuery.safeParse({ limit: '1001' }).success).toBe(false)
  })

  it('needs email or params for a preview', () => {
    expect(BrevoPreviewRequest.safeParse({ templateId: 1 }).success).toBe(false)
    expect(BrevoPreviewRequest.safeParse({ templateId: 1, params: {} }).success).toBe(true)
  })
})
