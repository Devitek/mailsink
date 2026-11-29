import { BrevoDomain } from '@mailsink/contracts'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { addBlockedDomain, readBlockedDomains, removeBlockedDomain } from './blocked-domains.server'
import { signedIn } from './workspaces-fns'

// Blocked domain server functions (#172), session-checked.

const Slug = z.string().min(1).max(200)

export const listBlockedDomainsFn = createServerFn({ method: 'GET' })
  .middleware([signedIn])
  .validator(z.object({ slug: Slug }))
  .handler(({ context, data }) => readBlockedDomains(context.runtime, data.slug))

export const addBlockedDomainFn = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator(z.object({ slug: Slug, domain: BrevoDomain }))
  .handler(({ context, data }) => addBlockedDomain(context.runtime, data.slug, data.domain))

export const removeBlockedDomainFn = createServerFn({ method: 'POST' })
  .middleware([signedIn])
  .validator(z.object({ slug: Slug, domain: BrevoDomain }))
  .handler(({ context, data }) => removeBlockedDomain(context.runtime, data.slug, data.domain))
