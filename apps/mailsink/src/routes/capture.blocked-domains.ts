import { createFileRoute } from '@tanstack/react-router'
import {
  addBlockedDomainApi,
  deleteBlockedDomainsApi,
  listBlockedDomainsApi,
} from '../http/capture/blocked-domains'

export const Route = createFileRoute('/capture/blocked-domains')({
  server: {
    handlers: {
      GET: listBlockedDomainsApi,
      POST: addBlockedDomainApi,
      DELETE: deleteBlockedDomainsApi,
    },
  },
})
