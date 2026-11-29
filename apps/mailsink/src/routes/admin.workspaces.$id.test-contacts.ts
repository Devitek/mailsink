import { createFileRoute } from '@tanstack/react-router'
import { listTestContacts, postTestContact } from '../http/admin/test-contacts'

export const Route = createFileRoute('/admin/workspaces/$id/test-contacts')({
  server: { handlers: { GET: listTestContacts, POST: postTestContact } },
})
