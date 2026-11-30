import { Trans, useLingui } from '@lingui/react/macro'
import { buttonVariants } from '@mailsink/ui'
import type { ViewerMessage } from '../../server-fns/messages-types'
import { formatBytes } from '../inbox/format-relative'
import { UnfetchedBadge } from '../inbox/unfetched-badge'
import { SectionTitle } from './links-tab'

const extension = (name: string | null) => name?.split('.').pop()?.slice(0, 4).toUpperCase() ?? '?'

// The attachments of the Links tab (downloads through the session route). A remote
// attachment not downloaded (`fetched: false`, D324) is badged and explained.
export function AttachmentsSection({ files }: Readonly<{ files: ViewerMessage['attachments'] }>) {
  const { i18n } = useLingui()
  const unfetched = files.some((f) => !f.fetched)
  return (
    <section>
      <SectionTitle>
        <Trans>Attachments · {files.length}</Trans>
      </SectionTitle>
      {files.length === 0 ? (
        <p className="rounded-md border border-dashed border-ms-border-strong p-[19px] text-sm text-ms-text-faint">
          <Trans>No attachment.</Trans>
        </p>
      ) : (
        <ul className="flex flex-wrap gap-2.5">
          {files.map((file) => (
            <li
              key={file.id}
              className="flex min-w-[260px] items-center gap-[13px] rounded-md border border-ms-border bg-ms-panel px-4 py-3.5"
            >
              <span className="grid h-9 w-[30px] place-items-center rounded-xs border border-ms-border-strong bg-ms-raised font-mono text-[8.5px] font-semibold text-ms-text-muted">
                {extension(file.filename)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="truncate font-mono text-xs">{file.filename ?? file.id}</span>
                  {!file.fetched && <UnfetchedBadge />}
                </span>
                <span className="block text-[11.5px] text-ms-text-faint">
                  {file.contentType} · {formatBytes(file.sizeBytes, i18n.locale)}
                </span>
              </span>
              <a
                href={file.downloadUrl}
                download={file.filename ?? true}
                className={buttonVariants({ size: 'sm' })}
              >
                <Trans>Download</Trans>
              </a>
            </li>
          ))}
        </ul>
      )}
      {unfetched && (
        <p role="note" className="mt-2.5 text-xs text-ms-text-faint">
          <Trans>
            This instance runs with MAILSINK_FETCH_ATTACHMENTS=false: remote attachments are not
            downloaded and an empty placeholder keeps their name and type.
          </Trans>
        </p>
      )}
    </section>
  )
}
