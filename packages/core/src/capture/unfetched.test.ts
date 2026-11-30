import { describe, expect, it } from 'vitest'
import { placeholderMatcher, unfetchedNames } from './unfetched'

describe('unfetched remote attachments (D324)', () => {
  const metadata = {
    resend: {
      remoteAttachments: [
        { url: 'https://files.example.com/a.pdf', filename: 'a.pdf', fetched: false, bytes: 0 },
        { url: 'https://files.example.com/b.pdf', filename: 'b.pdf', fetched: true, bytes: 3 },
      ],
    },
  }

  it('reads the unfetched traces of either dialect', () => {
    expect(unfetchedNames(metadata)).toEqual(['a.pdf'])
    expect(
      unfetchedNames({ brevo: { remoteAttachments: [{ filename: null, fetched: false }] } }),
    ).toEqual([null])
    expect(unfetchedNames(null)).toEqual([])
    expect(unfetchedNames({ resend: { remoteAttachments: 'nope' } })).toEqual([])
  })

  it('matches each empty placeholder once, never a real attachment', () => {
    const isPlaceholder = placeholderMatcher(metadata)
    expect(isPlaceholder({ filename: 'a.pdf', sizeBytes: 3 })).toBe(false)
    expect(isPlaceholder({ filename: 'b.pdf', sizeBytes: 0 })).toBe(false)
    expect(isPlaceholder({ filename: 'a.pdf', sizeBytes: 0 })).toBe(true)
    expect(isPlaceholder({ filename: 'a.pdf', sizeBytes: 0 })).toBe(false)
  })
})
