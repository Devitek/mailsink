import { Trans, useLingui } from '@lingui/react/macro'
import { BrevoDomain } from '@mailsink/contracts'
import { Button, Input } from '@mailsink/ui'
import { useQuery } from '@tanstack/react-query'
import { type FormEvent, useState } from 'react'
import { blockedDomainsQuery, useBlockedDomainMutations } from './blocked-domains-queries'

// « Blocked domains » block of the suppression list page (D307): the domains Brevo
// `/v3/smtp/blockedDomains` manages. Every address of a listed domain is stored
// `suppressed`, like an address of the suppression list.
export function BlockedDomains({ slug }: Readonly<{ slug: string }>) {
  const { t } = useLingui()
  const { data } = useQuery(blockedDomainsQuery(slug))
  const { add, remove } = useBlockedDomainMutations(slug)
  const [text, setText] = useState('')
  const [invalid, setInvalid] = useState(false)
  const domains = data?.domains ?? []

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const parsed = BrevoDomain.safeParse(text)
    setInvalid(!parsed.success)
    if (!parsed.success) return
    add.mutate(parsed.data, { onSuccess: () => setText('') })
  }

  return (
    <section className="flex flex-col gap-[13px]" aria-labelledby="blocked-domains-title">
      <div className="flex flex-wrap items-center justify-between gap-[13px]">
        <div>
          <h2 id="blocked-domains-title" className="font-semibold">
            <Trans>Blocked domains</Trans>
          </h2>
          <p className="text-xs text-ms-text-faint">
            <Trans>
              Sends to any address of these domains are stored{' '}
              <span className="font-mono">suppressed</span> (Brevo{' '}
              <span className="font-mono">blocked</span>).
            </Trans>
          </p>
        </div>
        <form onSubmit={submit} className="flex flex-wrap items-center gap-2.5">
          <Input
            value={text}
            onValueChange={(value: string) => setText(value)}
            placeholder="example.com"
            aria-label={t`Domain to block`}
            aria-invalid={invalid || undefined}
            className="w-[240px] font-mono"
          />
          <Button type="submit" variant="primary" disabled={add.isPending || text.trim() === ''}>
            <Trans>Block</Trans>
          </Button>
        </form>
      </div>
      <div className="rounded-lg border border-ms-border bg-ms-panel">
        {domains.map((domain) => (
          <div
            key={domain}
            data-testid="blocked-domain-row"
            className="flex min-h-[44px] items-center justify-between gap-4 border-b border-ms-border px-[19px] py-2 text-sm last:border-b-0"
          >
            <span className="truncate font-mono">{domain}</span>
            <Button
              size="sm"
              variant="outline"
              aria-label={t`Unblock ${domain}`}
              disabled={remove.isPending}
              onClick={() => remove.mutate(domain)}
            >
              <Trans>Unblock</Trans>
            </Button>
          </div>
        ))}
        {domains.length === 0 && (
          <p className="px-[19px] py-[19px] text-center text-sm text-ms-text-faint">
            <Trans>No blocked domain.</Trans>
          </p>
        )}
      </div>
      {invalid && (
        <p role="alert" className="text-sm text-ms-danger">
          <Trans>Enter a domain name, like example.com.</Trans>
        </p>
      )}
      {(add.isError || remove.isError) && (
        <p role="alert" className="text-sm text-ms-danger">
          <Trans>That did not work. Try again.</Trans>
        </p>
      )}
    </section>
  )
}
