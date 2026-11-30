import { defineConfig } from '@playwright/test'
import { baseConfig, webServer } from '../web-server'

// The main build served with MAILSINK_FETCH_ATTACHMENTS=false (D295, D324): remote
// attachments become empty placeholders. Run after the other configs: same ports.
export default defineConfig({
  ...baseConfig('no-fetch'),
  testDir: '.',
  webServer: webServer({
    entry: '.output/server/index.mjs',
    env: { MAILSINK_FETCH_ATTACHMENTS: 'false' },
  }),
})
