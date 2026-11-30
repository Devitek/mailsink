import { Trans } from '@lingui/react/macro'
import { Button, Card, Mark, Wordmark } from '@mailsink/ui'
import { useState } from 'react'
import type { UnsubscribePage } from '../../server-fns/unsubscribe.server'
import { confirmUnsubscribeFn } from '../../server-fns/unsubscribe-fns'

type UnsubscribeScreenProps = { slug: string; messageId: string; page: UnsubscribePage | null }

// Public page of the Brevo `{{ unsubscribe }}` link (D337): the stand-in for Brevo's
// unsubscribe page. Confirming forces `unsubscribed` on the message (D291, D311); a GET
// alone fires nothing, so link scanners and previews do not unsubscribe anyone.
export function UnsubscribeScreen({ slug, messageId, page }: UnsubscribeScreenProps) {
  const [done, setDone] = useState(page?.unsubscribed ?? false)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  const confirm = async () => {
    setPending(true)
    setFailed(false)
    try {
      const result = await confirmUnsubscribeFn({ data: { slug, id: messageId } })
      setDone(result.unsubscribed)
    } catch {
      setFailed(true)
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-ms-bg px-[20px] py-[32px]">
      <Card className="w-full p-[32px] sm:w-[420px]">
        <div className="flex items-center gap-[10px]">
          <Mark size={24} />
          <Wordmark className="text-body text-ms-text" />
        </div>
        {page === null ? (
          <>
            <h1 className="mt-[24px] text-title font-semibold">
              <Trans>This link is no longer valid</Trans>
            </h1>
            <p className="mt-[8px] text-body text-ms-text-muted">
              <Trans>The email it comes from was deleted from this Mailsink workspace.</Trans>
            </p>
          </>
        ) : done ? (
          <>
            <h1 className="mt-[24px] text-title font-semibold">
              <Trans>You are unsubscribed</Trans>
            </h1>
            <p className="mt-[8px] text-body text-ms-text-muted">
              <Trans>
                Mailsink recorded an unsubscribed event and added the recipients to the suppression
                list of {page.workspaceName}.
              </Trans>
            </p>
          </>
        ) : (
          <>
            <h1 className="mt-[24px] text-title font-semibold">
              <Trans>Unsubscribe from {page.workspaceName}?</Trans>
            </h1>
            <p className="mt-[8px] text-body text-ms-text-muted">
              <Trans>
                This page stands in for the Brevo unsubscribe page. Confirming records an
                unsubscribed event for this email and stops further sends to:
              </Trans>
            </p>
            <ul className="mt-[12px] font-mono text-sm text-ms-text">
              {page.recipients.map((email) => (
                <li key={email}>{email}</li>
              ))}
            </ul>
            {failed && (
              <p role="alert" className="mt-[12px] text-sm text-ms-danger">
                <Trans>The unsubscription failed. Try again.</Trans>
              </p>
            )}
            <Button
              variant="primary"
              className="mt-[24px] w-full"
              disabled={pending}
              onClick={() => void confirm()}
            >
              <Trans>Unsubscribe</Trans>
            </Button>
          </>
        )}
      </Card>
    </main>
  )
}
