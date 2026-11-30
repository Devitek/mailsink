import type { WebhookEndpoint, WebhookEndpointUpdate } from '@mailsink/db'

/**
 * State columns of an enable or disable (D310): disabling by hand records `manual`;
 * re-enabling clears the reason, the failing period and the Brevo pause, and restarts the
 * auto-disable clock.
 */
export function enabledChange(
  row: WebhookEndpoint,
  enabled: boolean | undefined,
): WebhookEndpointUpdate {
  if (enabled === undefined || enabled === row.enabled) return {}
  const now = new Date()
  if (!enabled) {
    return { enabled, disabledAt: now, disabledReason: 'manual', failingSince: null }
  }
  return {
    enabled,
    disabledAt: null,
    disabledReason: null,
    failingSince: null,
    reenabledAt: now,
    pausedUntil: null,
  }
}
