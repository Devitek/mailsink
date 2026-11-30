import { Trans } from '@lingui/react/macro'
import { Switch } from '@mailsink/ui'
import { useId } from 'react'

type BatchedFieldProps = { checked: boolean; onChange: (batched: boolean) => void }

// Brevo `batched` (D327): the events wait in 5-minute windows and go out as JSON arrays of
// up to 500 events (https://developers.brevo.com/docs/batch-webhooks).
export function BatchedField({ checked, onChange }: BatchedFieldProps) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="flex items-center gap-2 text-sm text-ms-text">
        <Switch id={id} checked={checked} onCheckedChange={(on: boolean) => onChange(on)} />
        <Trans>Batched</Trans>
      </label>
      <p className="m-0 text-xs text-ms-text-muted">
        <Trans>
          Events are grouped over 5 minutes and sent as one JSON array of up to 500 events, as Brevo
          does. The accelerated retry scale shortens the window.
        </Trans>
      </p>
    </div>
  )
}
