import { describe, expect, it } from 'vitest'
import {
  BrevoBlockDomainRequest,
  BrevoDeleteHardbouncesRequest,
  BrevoDeleteLogParams,
  BrevoDeleteLogQuery,
} from './brevo-manage'
import { issueCode } from './common'

describe('Brevo management inputs', () => {
  it('lowercases a domain and refuses what is not one', () => {
    expect(BrevoBlockDomainRequest.parse({ domain: ' Acme.Test. ' })).toEqual({
      domain: 'acme.test',
    })
    for (const domain of ['jane@acme.test', 'acme', '-acme.test', 'acme..test', '']) {
      expect(BrevoBlockDomainRequest.safeParse({ domain }).success).toBe(false)
    }
  })

  it('reads a log identifier as a message id or an address', () => {
    expect(BrevoDeleteLogParams.parse({ identifier: '<msg_1@mailsink>' })).toEqual({
      identifier: { messageId: '<msg_1@mailsink>' },
    })
    expect(BrevoDeleteLogParams.parse({ identifier: 'Jane@Acme.test' })).toEqual({
      identifier: { email: 'jane@acme.test' },
    })
    const bad = BrevoDeleteLogParams.safeParse({ identifier: 'msg_1' })
    expect(issueCode(bad.error?.issues[0])).toBe('invalid_log_identifier')
  })

  it('keeps date ranges in order', () => {
    expect(BrevoDeleteHardbouncesRequest.parse({})).toEqual({})
    expect(
      BrevoDeleteHardbouncesRequest.safeParse({ startDate: '2026-02-01', endDate: '2026-01-01' })
        .success,
    ).toBe(false)
    expect(BrevoDeleteLogQuery.parse({ from_date: '2026-01-01' })).toEqual({
      from_date: '2026-01-01',
    })
    expect(
      BrevoDeleteLogQuery.safeParse({ from_date: '2026-02-01', to_date: '2026-01-01' }).success,
    ).toBe(false)
  })
})
