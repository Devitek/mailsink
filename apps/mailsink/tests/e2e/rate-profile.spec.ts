import { gotoHydrated } from './goto-hydrated'
import { expect, signIn, test } from './ui/fixtures'

// « Brevo rate limits » of a brevo connection (#173, D331): the tier and the time scale are
// saved on change, and the Brevo routes answer with Brevo's limits and headers at once.

test('sets the Brevo rate limit profile of a brevo connection', async ({
  page,
  admin,
  workspace,
}) => {
  const ws = await workspace()
  const res = await admin.post(`/admin/workspaces/${ws.id}/connections`, {
    data: { kind: 'brevo', name: 'brevo-limits' },
  })
  const created = await res.json()
  const list = () =>
    page.request.get('/v3/smtp/emails?email=jane%40example.com', {
      headers: { 'api-key': created.credentials.apiKey },
    })
  expect((await list()).headers()['x-sib-ratelimit-limit']).toBeUndefined()

  await signIn(page)
  await gotoHydrated(page, `/w/${ws.slug}/connections?connection=${created.id}`)
  const panel = page.getByTestId('connection-panel')
  await panel.getByRole('combobox', { name: 'Brevo rate limit tier' }).click()
  await page.getByRole('option', { name: 'General (every plan)' }).click()
  await expect(panel.getByRole('combobox', { name: 'Time scale' })).toBeVisible()
  await expect(page.getByText('Brevo limits', { exact: true })).toBeVisible()

  const limited = await list()
  expect(limited.headers()['x-sib-ratelimit-limit']).toBe('2')

  await panel.getByRole('combobox', { name: 'Time scale' }).click()
  await page.getByRole('option', { name: '×3600' }).click()
  await expect(panel.getByRole('combobox', { name: 'Time scale' })).toContainText('×3600')
  const detail = await (await admin.get(`/admin/workspaces/${ws.id}`)).json()
  expect(detail.connections[0].rateLimitProfile).toEqual({ tier: 'general', timeScale: 3600 })

  await panel.getByRole('combobox', { name: 'Brevo rate limit tier' }).click()
  await page.getByRole('option', { name: 'Off (unlimited)' }).click()
  await expect(panel.getByRole('combobox', { name: 'Time scale' })).toHaveCount(0)
  expect((await list()).headers()['x-sib-ratelimit-limit']).toBeUndefined()
})
