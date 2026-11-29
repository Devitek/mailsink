import { useLingui } from '@lingui/react/macro'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ScheduleAction } from '../../server-fns/schedule.server'
import { scheduleActionFn } from '../../server-fns/schedule-fns'
import { inboxKey } from '../inbox/queries'

/**
 * « Send now » and « Cancel » of a scheduled message (#163): the Capture API services
 * through a server function, then the inbox refetched (the stream also pushes the event).
 */
export function useScheduleAction(slug: string, messageId: string) {
  const { t } = useLingui()
  const qc = useQueryClient()
  const mutation = useMutation({
    mutationFn: (action: ScheduleAction) =>
      scheduleActionFn({ data: { slug, id: messageId, action } }),
    onSettled: () => qc.invalidateQueries({ queryKey: inboxKey(slug) }),
  })
  const feedback = mutation.isError ? t`Action refused: ${mutation.error.message}` : ''
  return {
    act: (action: ScheduleAction) => mutation.mutate(action),
    pending: mutation.isPending,
    feedback,
  }
}
