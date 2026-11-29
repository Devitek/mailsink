import {
  CreateWorkspaceRequest,
  TemplateInput,
  TemplatePatch,
  TestContactInput,
} from '@mailsink/contracts'
import { describeDb } from '@mailsink/db/testing'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { installTestRuntime } from '../http/test-fixtures'
import { stopRuntime } from '../runtime/boot'
import type { Runtime } from '../runtime/container'
import {
  addTemplate,
  changeTemplate,
  deleteTemplate,
  listTemplates,
  previewTemplate,
} from './templates.server'
import { addTestContact, deleteTestContact, listTestContacts } from './test-contacts.server'
import { createWorkspaceFromUi } from './workspaces-manage.server'

describeDb('UI Brevo templates', (ctx) => {
  let runtime: Runtime
  beforeAll(async () => {
    runtime = await installTestRuntime(ctx.handle)
    const created = await createWorkspaceFromUi(
      runtime,
      CreateWorkspaceRequest.parse({ name: 'Tpl', slug: 'tpl-ui' }),
    )
    if (!created.ok) throw new Error('expected a workspace')
  })
  afterAll(() => stopRuntime())

  it('creates, lists, edits and deletes templates by numeric id', async () => {
    const first = await addTemplate(
      runtime,
      'tpl-ui',
      TemplateInput.parse({
        externalId: 12,
        name: 'Welcome',
        subject: 'Hi {{ params.name }}',
        html: '<p>Hi</p>',
        sender: 'Shop <shop@x.test>',
      }),
    )
    expect(first).toMatchObject({
      ok: true,
      template: { externalId: 12, sender: { email: 'shop@x.test', name: 'Shop' } },
    })
    const next = await addTemplate(
      runtime,
      'tpl-ui',
      TemplateInput.parse({ name: 'Reset', subject: 'Reset', text: 'Reset' }),
    )
    expect(next.ok && next.template.externalId).toBe(13)
    const taken = await addTemplate(
      runtime,
      'tpl-ui',
      TemplateInput.parse({ externalId: 12, name: 'Dup', subject: 's', text: 't' }),
    )
    expect(taken).toMatchObject({ ok: false, issues: [{ path: 'externalId', code: 'conflict' }] })

    const empty = await changeTemplate(runtime, 'tpl-ui', 13, TemplatePatch.parse({ text: null }))
    expect(empty).toMatchObject({ ok: false, issues: [{ code: 'html_or_text_required' }] })
    const renamed = await changeTemplate(
      runtime,
      'tpl-ui',
      12,
      TemplatePatch.parse({ name: 'Welcome v2' }),
    )
    expect(renamed.ok && renamed.template.name).toBe('Welcome v2')

    const ids = async (cursor?: number, limit?: number) => {
      const page = await listTemplates(runtime, 'tpl-ui', cursor, limit)
      return { ids: page.data.map((t) => t.externalId), next: page.nextCursor }
    }
    expect(await ids()).toEqual({ ids: [12, 13], next: null })
    // Pages beyond the first (« Load more », no 1 000 cap any more).
    const onePerPage = await ids(undefined, 1)
    expect(onePerPage).toEqual({ ids: [12], next: '12' })
    expect(await ids(Number(onePerPage.next), 1)).toEqual({ ids: [13], next: null })
    await deleteTemplate(runtime, 'tpl-ui', 13)
    expect((await ids()).ids).toEqual([12])
  })

  it('renders a preview with sample params, html values escaped', async () => {
    const preview = await previewTemplate(runtime, 'tpl-ui', {
      subject: 'Hi {{ params.name | upper }}',
      html: '<p>{{ params.name }} · {{ contact.EMAIL }}</p>',
      text: 'Hi {{ params.missing | default: "there" }}',
      params: { name: '<Jo>' },
      contactEmail: 'jo@x.test',
    })
    expect(preview).toEqual({
      subject: 'Hi <JO>',
      html: '<p>&lt;Jo&gt; · jo@x.test</p>',
      text: 'Hi there',
    })
  })

  it('manages test contacts and previews with their attributes (#171)', async () => {
    const saved = await addTestContact(
      runtime,
      'tpl-ui',
      TestContactInput.parse({ email: 'Ana@Acme.test', attributes: { FIRSTNAME: 'Ana' } }),
    )
    expect(saved.ok && saved.contact.email).toBe('ana@acme.test')
    const again = await addTestContact(
      runtime,
      'tpl-ui',
      TestContactInput.parse({ email: 'ana@acme.test' }),
    )
    expect(again).toMatchObject({ ok: false, issues: [{ path: 'email', code: 'conflict' }] })
    const preview = await previewTemplate(runtime, 'tpl-ui', {
      subject: 'Hi {{ contact.FIRSTNAME }}',
      html: '{% if contact.FIRSTNAME %}<p>{{ contact.EMAIL }}</p>{% endif %}',
      text: '',
      params: {},
      contactEmail: 'ANA@acme.test',
    })
    expect(preview).toEqual({ subject: 'Hi Ana', html: '<p>ana@acme.test</p>', text: '' })
    expect((await listTestContacts(runtime, 'tpl-ui')).data.map((c) => c.email)).toEqual([
      'ana@acme.test',
    ])
    await deleteTestContact(runtime, 'tpl-ui', 'ana@acme.test')
    expect((await listTestContacts(runtime, 'tpl-ui')).data).toEqual([])
  })
})
