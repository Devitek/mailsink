import { createFileRoute } from '@tanstack/react-router'
import { deleteTestContact, getTestContact, patchTestContact } from '../http/admin/test-contacts'

export const Route = createFileRoute('/admin/workspaces/$id/test-contacts/$email')({
  server: {
    handlers: { GET: getTestContact, PATCH: patchTestContact, DELETE: deleteTestContact },
  },
})
