import { gotoHydrated } from '../goto-hydrated'
import { booking, expect, test } from '../inbox-fixtures'
import { signIn } from '../ui/fixtures'

// D324: a remote attachment the instance did not download is badged « not fetched » on the
// inbox row and in the viewer, with a note naming the setting.

test('a remote attachment not fetched is badged on the row and in the viewer', async ({
  page,
  inbox,
}) => {
  const ws = await inbox()
  const id = await ws.sendResend({
    from: booking.from,
    to: [booking.to],
    subject: 'Your invoice is ready',
    html: '<p>Your invoice is attached.</p>',
    attachments: [{ filename: 'invoice.pdf', path: 'https://files.example.com/invoice.pdf' }],
  })
  await signIn(page)
  await gotoHydrated(page, `/w/${ws.slug}`)
  const row = page.getByRole('list', { name: 'Messages' }).getByRole('link', {
    name: 'Your invoice is ready',
  })
  await expect(row.getByText('not fetched', { exact: true })).toBeVisible()

  await row.click()
  await expect(page).toHaveURL(new RegExp(`m=${id}`))
  await page.getByRole('tab', { name: /Links/ }).click()
  const attachment = page.getByRole('listitem').filter({ hasText: 'invoice.pdf' })
  await expect(attachment.getByText('not fetched', { exact: true })).toBeVisible()
  await expect(page.getByRole('note')).toContainText('MAILSINK_FETCH_ATTACHMENTS=false')
})
