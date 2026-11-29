import { Trans, useLingui } from '@lingui/react/macro'
import { Button } from '@mailsink/ui'
import type { ViewerMessage } from '../../server-fns/messages-types'
import { formatReceived } from '../inbox/format-relative'
import { useScheduleAction } from './use-schedule-action'

const action = 'h-[26px] px-3.5 text-[11.5px]'

// Scheduled send of the viewer (D304), in place of the « Simulate » bar: the due
// time with « Send now » (the due time becomes now) and « Cancel » (final), or the
// cancellation of a canceled message. Nothing is simulated before the due time.
export function ScheduleBar({
  slug,
  message,
  state,
}: Readonly<{ slug: string; message: ViewerMessage; state: 'scheduled' | 'canceled' }>) {
  const { i18n } = useLingui()
  const { act, pending, feedback } = useScheduleAction(slug, message.id)
  const due = message.scheduledAt ? formatReceived(message.scheduledAt, i18n.locale) : ''
  const canceled = message.canceledAt ? formatReceived(message.canceledAt, i18n.locale) : ''

  return (
    <div className="mb-[13px] flex flex-wrap items-center gap-2 rounded-md border border-dashed border-ms-status-scheduled bg-ms-bg px-[11px] py-[5px]">
      <span className="mr-1 text-label font-medium tracking-[0.06em] text-ms-text-faint uppercase">
        <Trans>Scheduled send</Trans>
      </span>
      {state === 'scheduled' ? (
        <>
          <span className="text-sm" suppressHydrationWarning>
            <Trans>Due {due}</Trans>
          </span>
          <Button
            size="sm"
            variant="primary"
            className={action}
            disabled={pending}
            onClick={() => act('send_now')}
          >
            <Trans>Send now</Trans>
          </Button>
          <Button
            size="sm"
            variant="danger"
            className={action}
            disabled={pending}
            onClick={() => act('cancel')}
          >
            <Trans>Cancel</Trans>
          </Button>
        </>
      ) : (
        <span className="text-sm text-ms-text-muted" suppressHydrationWarning>
          <Trans>Canceled on {canceled}: this message will never be sent.</Trans>
        </span>
      )}
      <output aria-live="polite" className="text-[11.5px] text-ms-danger">
        {feedback}
      </output>
    </div>
  )
}
