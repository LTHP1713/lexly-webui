import { test as base } from '@playwright/test'

export * from '@playwright/test'

/**
 * `test` with a CSP watch (delivery plan Step 8): any page in the test's browser context that logs
 * a Content Security Policy violation fails the test. Under the dev server there is no CSP, so it
 * only bites in `npm run test:e2e:csp`, which serves the production build with the host's headers.
 * Contexts a spec opens itself with `browser.newContext()` are not watched.
 */
export const test = base.extend<{ cspWatch: void }>({
  cspWatch: [
    async ({ context }, use) => {
      const violations: string[] = []
      context.on('console', (message) => {
        if (message.text().includes('Content Security Policy')) violations.push(`${message.page()?.url() ?? '?'}: ${message.text()}`)
      })
      await use()
      if (violations.length) throw new Error(`CSP violations:\n${violations.join('\n')}`)
    },
    { auto: true },
  ],
})
