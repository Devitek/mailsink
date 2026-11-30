import { afterEach, expect, it, vi } from 'vitest'
import { configureWebhookEnvironment, webhookEnvironment } from './environment'

afterEach(() => configureWebhookEnvironment())

it('shares the environment with another copy of the module (bundled twice)', async () => {
  configureWebhookEnvironment({ publicUrl: 'https://mail.acme.test' })
  vi.resetModules()
  const copy = await import('./environment')
  expect(copy.webhookEnvironment).not.toBe(webhookEnvironment)
  expect(copy.webhookEnvironment().publicUrl).toBe('https://mail.acme.test')
  copy.configureWebhookEnvironment()
  expect(webhookEnvironment().publicUrl).toBe('http://localhost:3000')
})
