import type { BrevoBlockedDomainsResponse } from '@mailsink/contracts'
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  addBlockedDomainFn,
  listBlockedDomainsFn,
  removeBlockedDomainFn,
} from '../../server-fns/blocked-domains-fns'

// Blocked domains of a workspace (#172): one small list, replaced by each mutation's answer.

export const blockedDomainsKey = (slug: string) => ['blocked-domains', slug] as const

export const blockedDomainsQuery = (slug: string) =>
  queryOptions({
    queryKey: blockedDomainsKey(slug),
    queryFn: (): Promise<BrevoBlockedDomainsResponse> => listBlockedDomainsFn({ data: { slug } }),
  })

export function useBlockedDomainMutations(slug: string) {
  const qc = useQueryClient()
  const onSuccess = (data: BrevoBlockedDomainsResponse) =>
    qc.setQueryData(blockedDomainsKey(slug), data)
  const add = useMutation({
    mutationFn: (domain: string) => addBlockedDomainFn({ data: { slug, domain } }),
    onSuccess,
  })
  const remove = useMutation({
    mutationFn: (domain: string) => removeBlockedDomainFn({ data: { slug, domain } }),
    onSuccess,
    onError: () => qc.invalidateQueries({ queryKey: blockedDomainsKey(slug) }),
  })
  return { add, remove }
}
