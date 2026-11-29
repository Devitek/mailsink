import { Trans, useLingui } from '@lingui/react/macro'
import { Button } from '@mailsink/ui'
import { useSuspenseInfiniteQuery } from '@tanstack/react-query'
import { SectionHeader } from '../settings/section-header'
import { ConfirmDialog } from '../workspaces/confirm-dialog'
import { ContactEditor } from './contact-editor'
import { testContactsQuery, useTestContactMutations } from './queries'

const COLUMNS = 'grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_150px] items-center gap-4'

/** First attributes as `NAME=value`, for the list. */
const summary = (attributes: Record<string, unknown>) =>
  Object.entries(attributes)
    .slice(0, 4)
    .map(([name, value]) => `${name}=${typeof value === 'string' ? value : JSON.stringify(value)}`)
    .join(' · ')

// « Test contacts » block of the Brevo templates section (#171, D287): the `contact.*`
// attributes of each address and the test list of Brevo sendTest.
export function TestContactsSection({ slug }: Readonly<{ slug: string }>) {
  const { t } = useLingui()
  const list = useSuspenseInfiniteQuery(testContactsQuery(slug))
  const contacts = list.data.pages.flatMap((p) => p.data)
  const { remove } = useTestContactMutations(slug)
  const contact = '{{ contact.X }}'

  return (
    <div className="mt-[31px]">
      <SectionHeader
        title={<Trans>Test contacts</Trans>}
        description={
          <Trans>
            {contact} reads the attributes of the first recipient; Brevo sendTest sends to this
            list.
          </Trans>
        }
      >
        <ContactEditor
          slug={slug}
          trigger={<Button variant="primary" size="sm" />}
          triggerLabel={<Trans>+ New contact</Trans>}
        />
      </SectionHeader>
      <div className="overflow-auto rounded-lg border border-ms-border bg-ms-panel">
        <div className="min-w-[560px]">
          {contacts.map((item) => (
            <div
              key={item.id}
              data-testid="test-contact-row"
              className={`${COLUMNS} min-h-[48px] border-b border-ms-border px-[19px] py-2 text-sm last:border-b-0`}
            >
              <span className="truncate font-mono">{item.email}</span>
              <span className="truncate font-mono text-xs text-ms-text-muted">
                {summary(item.attributes)}
              </span>
              <span className="flex justify-end gap-2">
                <ContactEditor
                  slug={slug}
                  contact={item}
                  trigger={<Button size="sm" aria-label={t`Edit contact ${item.email}`} />}
                  triggerLabel={<Trans>Edit</Trans>}
                />
                <ConfirmDialog
                  danger
                  trigger={
                    <Button
                      variant="danger"
                      size="sm"
                      aria-label={t`Delete contact ${item.email}`}
                    />
                  }
                  triggerLabel={<Trans>Delete</Trans>}
                  title={<Trans>Delete the test contact {item.email}?</Trans>}
                  description={
                    <Trans>
                      Templates sent to this address render its contact attributes empty.
                    </Trans>
                  }
                  confirmLabel={<Trans>Delete</Trans>}
                  onConfirm={() => remove.mutateAsync(item.email)}
                />
              </span>
            </div>
          ))}
          {contacts.length === 0 && (
            <p className="px-[19px] py-[27px] text-center text-sm text-ms-text-faint">
              <Trans>No test contact yet.</Trans>
            </p>
          )}
        </div>
      </div>
      {list.hasNextPage && (
        <div className="mt-[13px] flex justify-center">
          <Button
            variant="outline"
            disabled={list.isFetchingNextPage}
            onClick={() => void list.fetchNextPage()}
          >
            <Trans>Load more</Trans>
          </Button>
        </div>
      )}
    </div>
  )
}
