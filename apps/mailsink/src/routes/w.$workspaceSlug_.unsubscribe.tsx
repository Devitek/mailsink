import { msg } from '@lingui/core/macro'
import { MessageId } from '@mailsink/contracts'
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { UnsubscribeScreen } from '../features/unsubscribe/unsubscribe-screen'
import { pageTitle } from '../seo/page-title'
import { getUnsubscribePageFn } from '../server-fns/unsubscribe-fns'

/** `?m=`: the message the `{{ unsubscribe }}` link was printed in (D317, D337). */
const UnsubscribeSearch = z.object({ m: MessageId.optional().catch(undefined) })

// Public page, outside the workspace layout and its sign-in guard (trailing `_`): the
// recipient of the email opens it without a Mailsink session, as on Brevo's own page.
export const Route = createFileRoute('/w/$workspaceSlug_/unsubscribe')({
  validateSearch: UnsubscribeSearch,
  loaderDeps: ({ search }) => ({ m: search.m }),
  loader: ({ params, deps }) =>
    deps.m ? getUnsubscribePageFn({ data: { slug: params.workspaceSlug, id: deps.m } }) : null,
  head: ({ matches }) => ({ meta: [pageTitle(matches, msg`Unsubscribe`)] }),
  component: UnsubscribePage,
})

function UnsubscribePage() {
  const page = Route.useLoaderData()
  const { workspaceSlug } = Route.useParams()
  const { m } = Route.useSearch()
  return <UnsubscribeScreen slug={workspaceSlug} messageId={m ?? ''} page={m ? page : null} />
}
