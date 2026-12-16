/**
 * The Content Security Policy and security headers (plan F8b.5, delivery plan Step 8), in one
 * place so the host (E1), `vite preview` and the built `index.html` all use the same policy.
 *
 * What the app loads, and why each source is allowed:
 * - Scripts, styles, fonts, images: only the app's own hashed files (`'self'`). Fonts are
 *   self-hosted (Fontsource) and the build inlines no assets (`assetsInlineLimit: 0`), so no
 *   `data:` source is needed. React's `style` prop writes through the CSSOM, which CSP allows.
 * - API calls: the origin of `VITE_API_BASE_URL` (`'self'` covers a same-origin API, D6).
 * - `frame-src blob:`: `PdfViewer` shows answer PDFs from object URLs in an iframe.
 * - No gateway origin: PhonePe checkout is a top-level redirect, which CSP doesn't restrict.
 *
 * The dev server can't run under this policy (React Refresh injects an inline script, Vite
 * injects `<style>` tags), so the policy applies to builds only.
 */

/** The origin of the API base URL, or `null` when it is relative (same origin as the app). */
export function apiOrigin(apiBaseUrl: string): string | null {
  try {
    return new URL(apiBaseUrl).origin;
  } catch {
    return null;
  }
}

/**
 * The policy as a header value. `forMeta` leaves out the directives a `<meta>` element can't carry
 * (`frame-ancestors`; browsers log an error for it), which then only the host header provides.
 */
export function contentSecurityPolicy(apiBaseUrl: string, { forMeta = false } = {}): string {
  const api = apiOrigin(apiBaseUrl);
  const directives: [string, ...string[]][] = [
    ['default-src', "'self'"],
    ['script-src', "'self'"],
    ['style-src', "'self'"],
    ['font-src', "'self'"],
    ['img-src', "'self'"],
    ['connect-src', "'self'", ...(api ? [api] : [])],
    ['frame-src', 'blob:'],
    ['object-src', "'none'"],
    ['base-uri', "'self'"],
    ['form-action', "'self'"],
  ];
  if (!forMeta) directives.push(['frame-ancestors', "'none'"]);
  return directives.map((parts) => parts.join(' ')).join('; ');
}

/** Every security response header the host should send with `index.html` (E1 copies these). */
export function securityHeaders(apiBaseUrl: string): Record<string, string> {
  return {
    'Content-Security-Policy': contentSecurityPolicy(apiBaseUrl),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  };
}
