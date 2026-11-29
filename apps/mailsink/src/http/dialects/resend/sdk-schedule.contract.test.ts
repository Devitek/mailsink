// Contract tests of Resend scheduled sends (#163, D302) with the official `resend` SDK:
// `scheduledAt` on send and batch, `emails.get`, `emails.update` and `emails.cancel`.
import { ResendEmail } from '@mailsink/contracts'
import { simulateDelivery } from '@mailsink/core'
import { jobs, messages } from '@mailsink/db'
import { describeDb } from '@mailsink/db/testing'
import { eq, sql } from 'drizzle-orm'
import { Resend } from 'resend'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { stopRuntime } from '../../../runtime/boot'
import { installTestRuntime } from '../../test-fixtures'
import { createResendWorkspace } from './test-seed'
import { startResendServer } from './test-server'

const from = 'Acme <onboarding@app.example.com>'
const HOUR = 3_600_000

describeDb('Resend SDK contract, scheduled sends', (ctx) => {
  let server: Awaited<ReturnType<typeof startResendServer>>
  let resend: Resend

  beforeAll(async () => {
    await installTestRuntime(ctx.handle)
    const seed = await createResendWorkspace({ rateLimit: { limit: 100 } })
    server = await startResendServer()
    resend = new Resend(seed.resendKey, { baseUrl: server.baseUrl })
  })
  afterAll(async () => {
    await server.close()
    await stopRuntime()
  })

  const jobOf = async (id: string) => {
    const [job] = await ctx.db
      .select()
      .from(jobs)
      .where(sql`${jobs.payload}->>'messageId' = ${`msg_${id}`}`)
    return job
  }

  const send = (scheduledAt: string) =>
    resend.emails.send({
      from,
      to: ['jane@example.com'],
      subject: 'Reminder',
      html: '<p>Later</p>',
      scheduledAt,
    })

  it('holds a scheduled email until its due time, then sends it', async () => {
    const sent = await send('in 1 hour')
    expect(sent.error).toBeNull()
    const id = sent.data?.id ?? ''
    const got = ResendEmail.parse((await resend.emails.get(id)).data)
    expect(got.last_event).toBe('scheduled')
    const due = Date.parse(`${got.scheduled_at?.replace(' ', 'T').replace('+00', 'Z')}`)
    expect(Math.abs(due - (Date.now() + HOUR))).toBeLessThan(60_000)
    expect((await jobOf(id))?.runAt.getTime()).toBe(due)

    // A job that runs early writes nothing and hands over to one at the due time.
    const early = await simulateDelivery(ctx.db, `msg_${id}`)
    expect(early).toMatchObject({ kind: 'done', events: [] })
    const [row] = await ctx.db
      .select()
      .from(messages)
      .where(eq(messages.id, `msg_${id}`))
    expect(row?.status).toBe('queued')
    const late = await simulateDelivery(ctx.db, `msg_${id}`, { now: () => due + 1 })
    expect(late.kind === 'done' && late.events.map((e) => e.type)).toContain('sent')
  })

  it('reschedules with emails.update, then cancels for good with emails.cancel', async () => {
    const id = (await send(new Date(Date.now() + HOUR).toISOString())).data?.id ?? ''
    const at = new Date(Date.now() + 2 * HOUR).toISOString()
    const updated = await resend.emails.update({ id, scheduledAt: at })
    expect(updated.error).toBeNull()
    expect(updated.data).toEqual({ object: 'email', id })
    expect((await jobOf(id))?.runAt.toISOString()).toBe(at)

    const canceled = await resend.emails.cancel(id)
    expect(canceled.data).toEqual({ object: 'email', id })
    expect((await jobOf(id)) ?? null).toBeNull()
    const got = ResendEmail.parse((await resend.emails.get(id)).data)
    expect(got.last_event).toBe('canceled')

    const again = await resend.emails.update({ id, scheduledAt: 'in 1 min' })
    expect(again.error).toMatchObject({
      name: 'validation_error',
      message: 'This email has been canceled and cannot be rescheduled.',
    })
    const twice = await resend.emails.cancel(id)
    expect(twice.error).toMatchObject({ message: 'This email has already been canceled.' })
  })

  it('answers Resend errors for an email that is not scheduled, a bad date, an unknown id', async () => {
    const now = await resend.emails.send({
      from,
      to: 'jane@example.com',
      subject: 'Now',
      text: 'x',
    })
    const id = now.data?.id ?? ''
    expect((await resend.emails.get(id)).data?.scheduled_at).toBeNull()
    expect((await resend.emails.cancel(id)).error).toMatchObject({
      name: 'validation_error',
      message: 'This email is not scheduled.',
    })
    expect((await send('in 31 days')).error).toMatchObject({ name: 'validation_error' })
    expect((await send('whenever')).error?.message).toContain('`scheduled_at`')
    const unknown = await resend.emails.cancel('00000000-0000-7000-8000-000000000000')
    expect(unknown.error).toMatchObject({ name: 'not_found' })
    const bad = await resend.emails.update({ id: 'nope', scheduledAt: 'in 1 min' })
    expect(bad.error).toMatchObject({ name: 'invalid_parameter' })
  })

  it('schedules batch emails one by one, a past date sends at once', async () => {
    const batch = await resend.batch.send([
      { from, to: ['a@example.com'], subject: 'One', text: 'x', scheduledAt: 'tomorrow at 9am' },
      {
        from,
        to: ['b@example.com'],
        subject: 'Two',
        text: 'x',
        scheduledAt: '2020-01-01T00:00:00Z',
      },
    ])
    expect(batch.error).toBeNull()
    const [first, second] = batch.data?.data ?? []
    expect((await resend.emails.get(first?.id ?? '')).data?.last_event).toBe('scheduled')
    const past = (await resend.emails.get(second?.id ?? '')).data
    expect(past).toMatchObject({ last_event: 'queued', scheduled_at: null })
  })
})
