import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { contentSecurityPolicy, securityHeaders } from './security-headers.ts'

/** Same default as `src/api/client.ts`. */
const DEFAULT_API_BASE_URL = 'http://localhost:8080/api/v1'

/**
 * Puts the CSP in the built `index.html` as a `<meta>` fallback, for hosts that can't send the
 * header (Step 8). Builds only: the dev server needs inline scripts and styles.
 */
function cspMeta(apiBaseUrl: string): Plugin {
  return {
    name: 'lexly-csp-meta',
    apply: 'build',
    // Right after <meta charset>, which must stay first, and before any script or stylesheet.
    transformIndexHtml: (html) => {
      const charset = '<meta charset="UTF-8" />'
      if (!html.includes(charset)) throw new Error(`index.html must contain ${charset} for the CSP <meta>`)
      const csp = contentSecurityPolicy(apiBaseUrl, { forMeta: true })
      return html.replace(charset, `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`)
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const apiBaseUrl = loadEnv(mode, process.cwd(), 'VITE_').VITE_API_BASE_URL || DEFAULT_API_BASE_URL
  return {
    plugins: [react(), cspMeta(apiBaseUrl)],
    resolve: {
      alias: { '@': path.resolve(import.meta.dirname, './src') },
    },
    // No data: URIs in the bundle, so the CSP needs no data: source for fonts or images.
    build: { assetsInlineLimit: 0 },
    // `vite preview` serves the build with the headers the host will send (E1).
    preview: { headers: securityHeaders(apiBaseUrl) },
  }
})
