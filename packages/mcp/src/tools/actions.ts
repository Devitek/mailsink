// Tools that change state: trigger_email_event, manage_scheduled_email and purge_emails. They run the same core
// services as their HTTP twins (`POST /capture/messages/:id/events`, `DELETE
// /capture/messages`), which publish on the bus, so the UI and the open SSE streams see MCP
// actions live (D6).
import { PurgeQuery } from '@mailsink/contracts'
import {
  cancelScheduled,
  purgeAndPublish,
  sendScheduledNow,
  triggerAndPublishEvent,
} from '@mailsink/core'
import type { McpServer } from '@modelcontextprotocol/server'
import type { McpContext } from '../context'
import { runTool } from '../result'
import { ManageScheduledEmailInput, TriggerEmailEventInput } from '../schemas'

export function registerActionTools(server: McpServer, ctx: McpContext): void {
  const workspaceId = ctx.workspace.id

  server.registerTool(
    'trigger_email_event',
    {
      title: 'Trigger an email event',
      description:
        'Records an event on a captured email, origin mcp: opened, clicked (url required), ' +
        'proxy_opened (an open through a privacy proxy) or unsubscribed (Brevo webhooks ' +
        'proxy_open, unique_proxy_open, unsubscribed), or a forced simulated status ' +
        '(delivered, deferred, soft_bounce, hard_bounce, complained, failed, invalid). ' +
        'Updates statuses and the suppression list and fires webhooks.',
      inputSchema: TriggerEmailEventInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    ({ id, event }) => runTool(() => triggerAndPublishEvent(ctx, workspaceId, id, event, 'mcp')),
  )

  server.registerTool(
    'manage_scheduled_email',
    {
      title: 'Send now or cancel a scheduled email',
      description:
        'Acts on a scheduled email (scheduledAt ahead, Resend scheduled_at or Brevo ' +
        'scheduledAt), origin mcp: send_now moves its due time to now, so the simulation and ' +
        'webhooks run at once; cancel is final (Resend last_event canceled). Answers the ' +
        'schedule { id, scheduledAt, canceledAt }; a message that is not scheduled is a conflict.',
      inputSchema: ManageScheduledEmailInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    ({ id, action }) =>
      runTool(() =>
        action === 'send_now'
          ? sendScheduledNow(ctx, workspaceId, id, 'mcp')
          : cancelScheduled(ctx, workspaceId, id, 'mcp'),
      ),
  )

  server.registerTool(
    'purge_emails',
    {
      title: 'Purge captured emails',
      description:
        'Deletes the captured emails of the workspace (optionally one connection, or only ' +
        'those created before a date), with their request logs unless includeLogs is false. ' +
        'Returns the number of emails deleted.',
      inputSchema: PurgeQuery,
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    (query) => runTool(() => purgeAndPublish(ctx, workspaceId, query)),
  )
}
