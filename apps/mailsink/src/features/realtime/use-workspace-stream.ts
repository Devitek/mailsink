import { useLingui } from '@lingui/react/macro'
import type { StreamEvent } from '@mailsink/contracts'
import { useToast } from '@mailsink/ui'
import { type QueryKey, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { messagePreviewsFn } from '../../server-fns/messages-fns'
import { inboxKey } from '../inbox/queries'
import { inboxPaths } from '../inbox/ui-paths'
import { logsKey } from '../logs/queries'
import { overrideKey } from '../override/queries'
import { suppressionsKey } from '../suppressions/queries'
import { applyPreviews, applyStreamEvent } from './apply-stream-event'
import { connectStream, type StreamState } from './stream-connection'

/** Bursts (a batch send, a simulation run) are folded into one refetch per query. */
const COALESCE_MS = 250

/**
 * Real time of a workspace (#39): one EventSource on the session stream route feeding the
 * TanStack Query cache of the inbox. Returns the connection state (header indicator) and
 * whether the workspace was deleted meanwhile.
 */
export function useWorkspaceStream(slug: string): { state: StreamState; deleted: boolean } {
  const qc = useQueryClient()
  const [state, setState] = useState<StreamState>('connecting')
  const [deleted, setDeleted] = useState(false)
  const notify = useNotify()

  useEffect(() => {
    const pendingKeys = new Map<string, QueryKey>()
    const pendingPreviews = new Set<string>()
    let timer: ReturnType<typeof setTimeout> | undefined

    const flush = () => {
      timer = undefined
      for (const queryKey of pendingKeys.values()) void qc.invalidateQueries({ queryKey })
      pendingKeys.clear()
      const ids = [...pendingPreviews].slice(0, 200)
      pendingPreviews.clear()
      if (ids.length) {
        messagePreviewsFn({ data: { slug, ids } })
          .then((previews) => applyPreviews(qc, slug, previews))
          .catch(() => {})
      }
    }
    const schedule = () => {
      timer ??= setTimeout(flush, COALESCE_MS)
    }

    setDeleted(false)
    const stop = connectStream({
      url: (lastEventId) => inboxPaths.stream(slug, lastEventId),
      onState: setState,
      onResync: () => {
        // Derived frames (logs, deliveries, override changes) are never replayed: refetch
        // after a gap, and the suppression list the simulation may have grown meanwhile.
        for (const queryKey of [
          inboxKey(slug),
          logsKey(slug),
          overrideKey(slug),
          suppressionsKey(slug),
        ]) {
          void qc.invalidateQueries({ queryKey })
        }
      },
      onEvent: (event) => {
        notify(event)
        const effects = applyStreamEvent(qc, slug, event)
        for (const key of effects.invalidate) pendingKeys.set(JSON.stringify(key), key)
        for (const id of effects.previews) pendingPreviews.add(id)
        if (effects.deleted) {
          setDeleted(true)
          stop()
        }
        if (effects.invalidate.length || effects.previews.length) schedule()
      },
    })
    return () => {
      stop()
      clearTimeout(timer)
    }
  }, [qc, slug, notify])

  return { state, deleted }
}

/**
 * Toasts of the stream (#203): an endpoint the server disabled (Resend auto-disable, D310)
 * is announced wherever the user is, on top of the settings card. A stable callback over a
 * ref, so the stream does not reconnect when the locale changes.
 */
function useNotify() {
  const { t } = useLingui()
  const toast = useToast()
  const ref = useRef<(event: StreamEvent) => void>(() => {})
  ref.current = (event) => {
    if (event.type !== 'webhook.endpoint_disabled') return
    const url = event.endpoint.url
    toast(t`Webhook endpoint ${url} disabled: every attempt failed for 5 days`, {
      priority: 'high',
    })
  }
  return useCallback((event: StreamEvent) => ref.current(event), [])
}
