/**
 * Seeds state the API can't create (an ended trial, a paid plan, a flagged payment) straight into
 * the backend's **local** Postgres through `docker exec … psql` (delivery plan Step 4). Only safe
 * with the Step 0 overrides: the backend on the docker database, never hosted Supabase. The
 * container is `E2E_DB_CONTAINER` (default `lexly-postgres-1`).
 */
import { execFileSync } from 'node:child_process'
import { test } from '@playwright/test'

export const DB_CONTAINER = process.env.E2E_DB_CONTAINER ?? 'lexly-postgres-1'

/** A SQL string literal: the value in single quotes, any quote doubled. */
export function literal(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

let reachable: string | null | undefined

/** Null when the container is running; otherwise why it can't be used. Checked once per worker. */
function unreachableReason(): string | null {
  if (reachable === undefined) {
    try {
      const running = execFileSync('docker', ['inspect', '-f', '{{.State.Running}}', DB_CONTAINER], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }).trim()
      reachable = running === 'true' ? null : `${DB_CONTAINER} is not running`
    } catch (error) {
      reachable = `Couldn't reach ${DB_CONTAINER} (local Postgres through docker): ${String(error)}`
    }
  }
  return reachable
}

/**
 * Runs SQL in one `psql -c` call (one transaction) and returns the unaligned, tuples-only output.
 * Skips the calling test with the reason when docker or the container isn't there; a failing
 * statement (e.g. a renamed column) throws, so the test fails instead of skipping quietly.
 */
export function sql(statement: string): string {
  const reason = unreachableReason()
  if (reason) {
    test.skip(true, reason)
    return ''
  }
  return execFileSync(
    'docker',
    ['exec', DB_CONTAINER, 'psql', '-U', 'lexly', '-d', 'lexly', '-v', 'ON_ERROR_STOP=1', '-At', '-c', statement],
    { encoding: 'utf8' },
  ).trim()
}

/** Ends the S_STUDENT's trial a day ago and clears any paid time. */
export function endTrial(email: string) {
  sql(`update users set trial_ends_at = now() - interval '1 day', paid_until = null where email = ${literal(email)}`)
}
