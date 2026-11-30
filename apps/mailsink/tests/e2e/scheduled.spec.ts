import { gotoHydrated } from './goto-hydrated'
import { booking, expect, test } from './inbox-fixtures'
import { signIn } from './ui/fixtures'

// Scheduled sends (#163, D304): a Resend `scheduled_at` holds the message in the inbox
// until « Send now », and « Cancel » ends it for good.

const scheduled = (subject: string) => ({
  from: booking.from,
  to: [booking.to],
  subject,
  html: booking.html,
  scheduled_at: 'in 1 hour',
})

test('a scheduled message waits in the inbox until it is sent now', async ({ page, inbox }) => {
  const ws = await inbox()
  const id = await ws.sendResend(scheduled('Your class tomorrow'))
  await signIn(page)
  await gotoHydrated(page, `/w/${ws.slug}`)
  const row = page.getByRole('list', { name: 'Messages' }).getByRole('link', {
    name: 'Your class tomorrow',
  })
  await expect(row.getByText('scheduled', { exact: true })).toBeVisible()

  await row.click()
  await expect(page).toHaveURL(new RegExp(`m=${id}`))
  await expect(page.getByText('Scheduled send')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Opened' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Send now' }).click()
  // The simulation runs at the next worker tick: the status reaches the open page.
  await expect(row.getByText('delivered', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Opened' })).toBeVisible()
})

test('a canceled scheduled message is never sent', async ({ page, inbox }) => {
  const ws = await inbox()
  const id = await ws.sendResend(scheduled('Your class next week'))
  await signIn(page)
  await gotoHydrated(page, `/w/${ws.slug}?m=${id}`)
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByText(/this message will never be sent/)).toBeVisible()
  await expect(page.locator('[data-status="canceled"]').first()).toBeVisible()
  await page.getByRole('tab', { name: /History/ }).click()
  await expect(page.getByText('canceled', { exact: true }).first()).toBeVisible()
})

test('the schedule chips filter the held and canceled messages (D323)', async ({ page, inbox }) => {
  const ws = await inbox()
  await ws.send({ ...booking, subject: 'Sent at once' })
  await ws.send({
    ...booking,
    subject: 'Held by the native API',
    scheduledAt: new Date(Date.now() + 3_600_000).toISOString(),
  })
  await signIn(page)
  await gotoHydrated(page, `/w/${ws.slug}`)
  const list = page.getByRole('list', { name: 'Messages' })
  await expect(list.getByRole('link')).toHaveCount(2)
  await page.getByRole('button', { name: 'scheduled', exact: true }).click()
  await expect(page).toHaveURL(/schedule=scheduled/)
  await expect(list.getByRole('link')).toHaveCount(1)
  await expect(list.getByRole('link', { name: 'Held by the native API' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'canceled', exact: true })).toHaveCount(0)
})
