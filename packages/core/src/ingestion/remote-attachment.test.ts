import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { extensionOf, filenameFromUrl, loadRemoteAttachment } from './remote-attachment'
import { DEFAULT_REMOTE_ATTACHMENTS, fetchRemoteFile, RemoteFetchError } from './remote-fetch'
import { type FileServer, file, redirect, startFileServer } from './testing/file-server'

const options = { ...DEFAULT_REMOTE_ATTACHMENTS, timeoutMs: 2000 }

async function reasonOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    if (error instanceof RemoteFetchError) return error.reason
    throw error
  }
  return 'resolved'
}

describe('remote attachments (#161)', () => {
  let server: FileServer
  beforeAll(async () => {
    server = await startFileServer({
      '/invoice.pdf': file('%PDF-1', 'application/pdf'),
      '/download': file('a,b', 'text/csv; charset=utf-8'),
      '/moved': redirect('/invoice.pdf'),
      '/loop': redirect('/loop'),
      '/big': file('x'.repeat(64)),
      '/slow': () => {}, // never answers
      '/error': (res) => res.writeHead(500).end(),
    })
  })
  afterAll(() => server.close())

  it('downloads a file and follows redirects', async () => {
    const fetched = await fetchRemoteFile(server.url('/moved'), 100, options)
    expect(Buffer.from(fetched.content).toString()).toBe('%PDF-1')
    expect(fetched.contentType).toBe('application/pdf')
  })

  it('refuses non-http URLs, error statuses, too many redirects and oversized files', async () => {
    expect(await reasonOf(fetchRemoteFile('file:///etc/passwd', 100, options))).toBe('invalid_url')
    expect(await reasonOf(fetchRemoteFile('invoice.pdf', 100, options))).toBe('invalid_url')
    expect(await reasonOf(fetchRemoteFile(server.url('/error'), 100, options))).toBe('http_status')
    expect(await reasonOf(fetchRemoteFile(server.url('/nope'), 100, options))).toBe('http_status')
    expect(await reasonOf(fetchRemoteFile(server.url('/loop'), 100, options))).toBe('network')
    expect(await reasonOf(fetchRemoteFile(server.url('/big'), 10, options))).toBe('too_large')
  })

  it('times out a server that never answers', async () => {
    const slow = fetchRemoteFile(server.url('/slow'), 100, { ...options, timeoutMs: 100 })
    expect(await reasonOf(slow)).toBe('timeout')
  })

  it('checks every hop with the URL guard', async () => {
    const seen: string[] = []
    const urlGuard = async (url: string) => {
      seen.push(new URL(url).pathname)
      return url.endsWith('/invoice.pdf') ? 'blocked: private address' : null
    }
    const moved = fetchRemoteFile(server.url('/moved'), 100, { ...options, urlGuard })
    expect(await reasonOf(moved)).toBe('blocked')
    expect(seen).toEqual(['/moved', '/invoice.pdf'])
  })

  it('names the file after the URL and falls back to the response type', async () => {
    const pdf = await loadRemoteAttachment(
      { url: server.url('/invoice.pdf'), filename: null, contentId: 'logo' },
      100,
      options,
    )
    expect(pdf.attachment).toMatchObject({ filename: 'invoice.pdf', contentId: 'logo' })
    expect(pdf.attachment.contentType).toBeUndefined() // derived from the name at compose
    expect(pdf.record).toEqual({
      url: server.url('/invoice.pdf'),
      filename: 'invoice.pdf',
      fetched: true,
      bytes: 6,
    })
    const csv = await loadRemoteAttachment(
      { url: server.url('/download'), filename: null },
      100,
      options,
    )
    expect(csv.attachment).toMatchObject({ filename: 'download', contentType: 'text/csv' })
  })

  it('stores an empty placeholder when fetching is disabled', async () => {
    const out = await loadRemoteAttachment(
      { url: 'https://files.example.com/a/report%201.pdf', filename: null },
      100,
      { ...options, enabled: false },
    )
    expect(out.attachment.content.byteLength).toBe(0)
    expect(out.record).toMatchObject({ filename: 'report 1.pdf', fetched: false, bytes: 0 })
  })

  it('reads names and extensions', () => {
    expect(filenameFromUrl('https://x.example.com/')).toBeNull()
    expect(extensionOf('Report.PDF')).toBe('pdf')
    expect(extensionOf('README')).toBeNull()
    expect(extensionOf(null)).toBeNull()
  })
})
