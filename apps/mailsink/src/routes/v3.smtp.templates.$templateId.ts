import { createFileRoute } from '@tanstack/react-router'
import {
  deleteBrevoTemplateById,
  getBrevoTemplateById,
  putBrevoTemplate,
} from '../http/dialects/brevo/templates'

export const Route = createFileRoute('/v3/smtp/templates/$templateId')({
  server: {
    handlers: {
      GET: getBrevoTemplateById,
      PUT: putBrevoTemplate,
      DELETE: deleteBrevoTemplateById,
    },
  },
})
