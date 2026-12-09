/**
 * F8b.1 return page (delivery plan Step 5, UI spec F8b.1) against a live backend on `main` with the
 * gateway **off**, so no checkout can really start: the payments PhonePe would leave behind are
 * written to the **local** Postgres (`e2e/db.ts`) instead. A student whose trial has ended comes
 * back to `/billing/return` on a full page load (the session returns through the refresh cookie),
 * watches a pending payment turn `PAID`, and finds Vocab unlocked without signing in again; a
 * `FAILED` payment and an unknown id show their states. The real gateway round trip is E2.
 *
 * Never point this at a hosted database. Desktop only: stateful.
 */
import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { API } from './api'
import { endTrial, literal, sql } from './db'
import { expectNoAxeViolations, signInWithEmail } from './support'

const STAMP = Date.now().toString(36).toLowerCase()
const STUDENT_EMAIL = `f8b1.student.${STAMP}@example.com`
const STUDENT_PASSWORD = 'student-pass-1'

test.describe.configure({ mode: 'serial' })
test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'stateful flow: desktop only')

/** A payment for the MONTHLY plan in `status`, as the checkout would have created it; returns its id. */
function seedPayment(status: 'PENDING' | 'FAILED'): string {
  return sql(`
    insert into payments (user_id, plan_id, gateway, gateway_order_id, amount_paise, status)
    select u.id, p.id, 'PHONEPE', ${literal(`E2E-${STAMP}-${status}`)}, 49900, ${literal(status)}
    from users u, billing_plans p where u.email = ${literal(STUDENT_EMAIL)} and p.code = 'MONTHLY'
    returning id`).split(/\r?\n/)[0] // psql adds the command tag ("INSERT 0 1") after the row.
}

/** What the webhook does for a successful payment: a PASS from now, paid_until moved, the payment PAID. */
function markPaid(paymentId: string) {
  sql(`
    with pay as (select id, user_id, plan_id from payments where id = ${literal(paymentId)}),
         s as (insert into subscriptions (user_id, plan_id, kind, source, status, starts_at, ends_at)
               select user_id, plan_id, 'PASS', 'PAYMENT', 'ACTIVE', now(), now() + interval '1 month' from pay
               returning id, user_id, ends_at),
         done as (update payments set status = 'PAID', paid_at = now(), subscription_id = (select id from s)
                  where id = (select id from pay))
    update users set paid_until = (select ends_at from s) where id = (select user_id from s)`)
}

test('setup: a new S_STUDENT whose trial has ended (API, DB)', async ({ request }) => {
  const plans = await request.get(`${API}/billing/plans`)
  test.skip(plans.status() === 404, 'The backend has no billing; run lexly-backend on main')
  const registered = await request.post(`${API}/auth/register`, {
    data: { fullName: `F8b1 Student ${STAMP}`, email: STUDENT_EMAIL, password: STUDENT_PASSWORD },
  })
  expect(registered.ok(), await registered.text()).toBe(true)
  endTrial(STUDENT_EMAIL)
})

test('a pending payment turns PAID on the return page and unlocks Vocab at once', async ({ page }) => {
  const paymentId = seedPayment('PENDING')
  await signInWithEmail(page, STUDENT_EMAIL, STUDENT_PASSWORD)
  await expect(page).toHaveURL(/\/dashboard$/)

  // A full page load, as when PhonePe sends the student back.
  await page.goto(`/billing/return?paymentId=${paymentId}`)
  await expect(page.getByRole('heading', { level: 1, name: 'Confirming your payment' })).toBeVisible()
  await expect(page.getByText(/· ₹499$/)).toBeVisible()
  await expectNoAxeViolations(page)

  markPaid(paymentId)
  await expect(page.getByRole('heading', { level: 1, name: 'Payment received' })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText(/You have Lexly Pro until/)).toBeVisible()
  await expectNoAxeViolations(page)

  // The access refresh is in: no gate, no Check again.
  await page.getByRole('link', { name: 'Plan & billing' }).click()
  await expect(page.getByRole('table', { name: 'Your payments, newest first' })).toContainText('Paid')
  await page.goto('/vocab')
  await expect(page.getByRole('searchbox')).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: /has ended/ })).toHaveCount(0)
})

test('a failed payment and an unknown id show their states', async ({ page }) => {
  const paymentId = seedPayment('FAILED')
  await signInWithEmail(page, STUDENT_EMAIL, STUDENT_PASSWORD)
  await expect(page).toHaveURL(/\/dashboard$/)
  await page.goto(`/billing/return?paymentId=${paymentId}`)
  await expect(page.getByRole('heading', { level: 1, name: "Your payment didn't go through" })).toBeVisible()
  await expect(page.getByText(/No plan has been added. If money was taken from your account, it is refunded in full\./)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Back to plans' })).toBeVisible()
  await expectNoAxeViolations(page)

  await page.goto(`/billing/return?paymentId=${randomUUID()}`)
  await expect(page.getByRole('heading', { level: 1, name: 'Payment not found' })).toBeVisible()
})
