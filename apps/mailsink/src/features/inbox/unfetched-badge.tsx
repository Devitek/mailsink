import { useLingui } from '@lingui/react/macro'

// A remote attachment (Resend `path`, Brevo `url`) not downloaded because the instance runs
// with `MAILSINK_FETCH_ATTACHMENTS=false` (D295, D324): an empty placeholder is stored, so the
// inbox row and the viewer say so instead of offering a 0 byte file as if it were the real one.
export function UnfetchedBadge() {
  const { t } = useLingui()
  return (
    <span
      title={t`A remote attachment was not downloaded (MAILSINK_FETCH_ATTACHMENTS=false): an empty placeholder is stored.`}
      className="inline-flex h-[18px] shrink-0 items-center rounded-xs border border-ms-status-soft-bounce px-2 text-badge font-medium text-ms-status-soft-bounce"
    >
      {t`not fetched`}
    </span>
  )
}
