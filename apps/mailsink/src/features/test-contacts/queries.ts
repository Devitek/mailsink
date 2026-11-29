import type { TestContactInputRaw } from '@mailsink/contracts'
import { infiniteQueryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  createTestContactFn,
  deleteTestContactFn,
  listTestContactsFn,
  updateTestContactFn,
} from '../../server-fns/test-contacts-fns'

// Test contacts of the settings page (#171): pages of 200 by email, « Load more » for the
// next; every change refetches them.

export const testContactsQuery = (slug: string) =>
  infiniteQueryOptions({
    queryKey: ['test-contacts', slug],
    queryFn: ({ pageParam }) => listTestContactsFn({ data: { slug, cursor: pageParam } }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  })

export function useTestContactMutations(slug: string) {
  const queryClient = useQueryClient()
  const onSettled = () => queryClient.invalidateQueries({ queryKey: ['test-contacts', slug] })
  const create = useMutation({
    mutationFn: (contact: TestContactInputRaw) => createTestContactFn({ data: { slug, contact } }),
    onSettled,
  })
  const update = useMutation({
    mutationFn: ({ email, attributes }: { email: string; attributes: Record<string, unknown> }) =>
      updateTestContactFn({ data: { slug, email, patch: { attributes } } }),
    onSettled,
  })
  const remove = useMutation({
    mutationFn: (email: string) => deleteTestContactFn({ data: { slug, email } }),
    onSettled,
  })
  return { create, update, remove }
}
