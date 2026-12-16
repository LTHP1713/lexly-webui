import { defineConfig } from '@playwright/test'
import base from './playwright.config'

/**
 * The e2e suite under the production CSP (delivery plan Step 8): builds the app and serves it with
 * `vite preview`, which sends the headers from `security-headers.ts` on top of the build's `<meta>`
 * policy. Port 5173, because the backend's CORS allows only that origin, so stop `npm run dev`
 * first: a running server is not reused, since it would be the dev server without the CSP.
 * Any CSP violation fails the test (`e2e/fixtures.ts`).
 */
export default defineConfig({
  ...base,
  // Always the preview server started below, even when E2E_BASE_URL points somewhere else.
  use: { ...base.use, baseURL: 'http://localhost:5173' },
  webServer: {
    command: 'npm run build && npx vite preview --port 5173 --strictPort',
    url: 'http://localhost:5173',
    reuseExistingServer: false,
    timeout: 180_000,
  },
})
