import { randomUUID } from 'node:crypto'
import { openSettings } from './settings-fixtures'
import { expect, signIn, test } from './ui/fixtures'
import { BASE_URL } from './web-server'
import { deleteWorkspace } from './workspace-api'

// A Resend endpoint the server disables while the user looks (#203, D310, D326): the toast
// says so wherever the user is, and the settings card shows why. The workspace retry scale
// (D313) shrinks Svix's spans: 12 h and 24 h become 0.4 s and 0.9 s, the 5 days 4.3 s.

const SCALE = 0.00001

test('announces an endpoint disabled after failing for 5 days', async ({
  page,
  admin,
  playwright,
}) => {
  test.setTimeout(90_000)
  const res = await admin.post('/admin/workspaces', {
    data: {
      name: `disable ${randomUUID().slice(0, 8)}`,
      webhookRetryScale: SCALE,
      connections: [{ kind: 'resend', name: 'resend-main' }],
    },
  })
  expect(res.status(), await res.text()).toBe(201)
  const { workspace, connections, workspaceKey } = await res.json()
  const ingest = await playwright.request.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { authorization: `Bearer ${connections[0].credentials.apiKey}` },
  })
  try {
    // Port 9 (discard) refuses the connection at once: every attempt fails.
    const hook = await admin.post('/capture/webhooks', {
      headers: { authorization: `Bearer ${workspaceKey}` },
      data: {
        connectionId: connections[0].id,
        url: 'http://127.0.0.1:9/hooks',
        events: ['email.sent'],
      },
    })
    expect(hook.status(), await hook.text()).toBe(201)
    await signIn(page)
    await openSettings(page, workspace.slug, 'webhooks')

    const toast = page
      .getByText(/Webhook endpoint http:\/\/127\.0\.0\.1:9\/hooks disabled/)
      .first()
      .waitFor({ state: 'visible', timeout: 60_000 })
      .then(() => true)
    // Failures of several deliveries, spread over more than 5 scaled days.
    let shown = false
    void toast.then(() => {
      shown = true
    })
    while (!shown) {
      const sent = await ingest.post('/emails', {
        data: { from: 'app@acme.test', to: 'ann@example.com', subject: 'Ping', text: 'Hi' },
      })
      expect(sent.ok()).toBe(true)
      await Promise.race([toast, page.waitForTimeout(250)])
    }
    await expect(page.getByTestId('endpoint-disabled')).toContainText('Disabled automatically')
  } finally {
    await ingest.dispose()
    await deleteWorkspace(admin, workspace.id)
  }
})

test('creates a batched Brevo endpoint (D327)', async ({ page, workspace }) => {
  const ws = await workspace()
  await signIn(page)
  await openSettings(page, ws.slug, 'webhooks')
  await page.getByRole('button', { name: '+ Add an endpoint' }).click()
  const dialog = page.getByRole('dialog', { name: 'New webhook endpoint' })
  await dialog.getByRole('radio', { name: 'Brevo' }).click()
  await dialog.getByRole('switch', { name: 'Batched' }).click()
  await dialog.getByLabel('URL').fill('https://hooks.example.com/brevo')
  await dialog.getByRole('button', { name: 'Create the endpoint' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByTestId('webhook-endpoint')).toContainText('Batched (5 min)')
})
