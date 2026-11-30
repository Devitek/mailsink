// list_blocked_domains (#195, D319): the workspace blocked domains (Brevo
// `/v3/smtp/blockedDomains`, D307), read only like list_suppressions.
import { listBlockedDomainViews } from '@mailsink/core'
import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import type { McpContext } from '../context'
import { runTool } from '../result'

export function registerBlockedDomainTools(server: McpServer, ctx: McpContext): void {
  server.registerTool(
    'list_blocked_domains',
    {
      title: 'List blocked domains',
      description:
        'The blocked domains of the workspace, oldest first: a recipient of a listed domain ' +
        'is stored suppressed (Brevo blocked domains).',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () => runTool(() => listBlockedDomainViews(ctx.db, ctx.workspace.id)),
  )
}
