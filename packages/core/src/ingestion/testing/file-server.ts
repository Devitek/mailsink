// Test-only helper (imported by *.test.ts files only): a local HTTP server serving files
// for the remote attachment tests (#161).
import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

export type FileRoute = (res: ServerResponse) => void

export interface FileServer {
  url: (path: string) => string
  close: () => Promise<void>
}

/** Serves `routes[path]`; unknown paths answer 404. Listens on an ephemeral loopback port. */
export async function startFileServer(routes: Record<string, FileRoute>): Promise<FileServer> {
  const server = createServer((req, res) => {
    const route = routes[new URL(req.url ?? '/', 'http://x').pathname]
    if (route) route(res)
    else res.writeHead(404).end('not found')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: (path) => `http://127.0.0.1:${port}${path}`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      }),
  }
}

/** A route answering `body` with the given content type. */
export const file =
  (body: string | Uint8Array, type = 'application/octet-stream'): FileRoute =>
  (res) =>
    res.writeHead(200, { 'content-type': type }).end(body)

/** A redirect to `location`. */
export const redirect =
  (location: string): FileRoute =>
  (res) =>
    res.writeHead(302, { location }).end()
