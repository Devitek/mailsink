// Test-only helper (imported by *.test.ts files only): a Brevo template row.
import type { Template } from '@mailsink/db'

export const brevoTemplate = (patch: Partial<Template> = {}): Template => ({
  id: 'tpl_1',
  workspaceId: 'ws_1',
  externalId: 7,
  name: 'Welcome',
  subject: 'Welcome {{ params.name }}',
  html: '<h1>{{ params.name }}</h1>',
  text: 'Welcome {{ params.name }}',
  sender: { email: 'tpl@example.com', name: 'Template' },
  isActive: true,
  customId: null,
  replyTo: null,
  tag: null,
  toField: null,
  attachmentUrl: null,
  testSent: false,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...patch,
})
