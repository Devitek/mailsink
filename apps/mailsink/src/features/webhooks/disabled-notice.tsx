import { Trans, useLingui } from '@lingui/react/macro'
import type { WebhookEndpointView } from '@mailsink/contracts'
import { formatReceived } from '../inbox/format-relative'

type Endpoint = Pick<
  WebhookEndpointView,
  'enabled' | 'disabledAt' | 'disabledReason' | 'failingSince'
>

// Why a disabled endpoint receives nothing (D310): Resend disables an endpoint whose
// attempts all failed for 5 days and tells the team by email; Mailsink shows it here.
export function DisabledNotice({ endpoint }: Readonly<{ endpoint: Endpoint }>) {
  const { i18n } = useLingui()
  if (endpoint.enabled || !endpoint.disabledAt) return null
  const at = formatReceived(endpoint.disabledAt, i18n.locale)
  if (endpoint.disabledReason === 'failing') {
    const since = endpoint.failingSince ? formatReceived(endpoint.failingSince, i18n.locale) : null
    return (
      <p role="status" data-testid="endpoint-disabled" className="text-xs text-ms-danger">
        {since ? (
          <Trans>
            Disabled automatically on {at}: every attempt failed since {since}. Enable it again once
            the receiver is back.
          </Trans>
        ) : (
          <Trans>Disabled automatically on {at}: every attempt kept failing.</Trans>
        )}
      </p>
    )
  }
  return (
    <p data-testid="endpoint-disabled" className="text-xs text-ms-text-muted">
      {endpoint.disabledReason === 'manual' ? (
        <Trans>Disabled by hand on {at}. Pending retries were stopped.</Trans>
      ) : (
        <Trans>Disabled since {at}. Pending retries were stopped.</Trans>
      )}
    </p>
  )
}
