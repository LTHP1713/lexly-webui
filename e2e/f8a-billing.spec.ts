/**
 * F8a golden path (delivery plan Step 4, UI spec F8a). Against a live backend on `main` with the
 * gateway **off** (Step 0): the SUPERADMIN prices and activates the monthly plan; a new S_STUDENT
 * in the trial sees the countdown and a plan that starts after the trial, and Buy says payments
 * aren't available yet; with the trial ended the tutor and Vocab show PlanGate while acts stay
 * free; a paid plan seeded in the database is picked up by **Check again**; the SUPERADMIN resolves
 * a seeded `TIMED_OUT` payment and revokes the plan. The plans are put back as they were.
 *
 * The ended trial, the paid plan and the flagged payment are written to the **local** Postgres
 * (`e2e/db.ts`). Never point this at a hosted database. Desktop only: stateful.
 */
import { expect, test, type APIRequestContext } from '@playwright/test'
import { API, login, loginAndSettle } from './api'
import { endTrial, literal, sql } from './db'
import { SUPERADMIN, expectNoAxeViolations, expectNoHorizontalScroll, logOut, signInWithEmail, superadminSignIn } from './support'

const STAMP = Date.now().toString(36).toLowerCase()
const STUDENT_EMAIL = `f8a.student.${STAMP}@example.com`
const STUDENT_NAME = `F8a Student ${STAMP}`
const STUDENT_PASSWORD = 'student-pass-1'
const ORDER_ID = `E2E-${STAMP}`

test.describe.configure({ mode: 'serial' })
test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'stateful flow: desktop only')

type AdminPlan = { code: string; name: string; pricePaise: number | null; active: boolean; autoRenewAvailable: boolean }
let originalPlans: AdminPlan[] = []

async function superToken(request: APIRequestContext) {
  return (
    (await login(request, { email: SUPERADMIN.email, password: SUPERADMIN.newPassword })) ??
    (await loginAndSettle(request, { email: SUPERADMIN.email, password: SUPERADMIN.password }, SUPERADMIN.newPassword))
  )
}

test.beforeAll(async ({ request }) => {
  const token = await superToken(request)
  const plans = await request.get(`${API}/superadmin/billing/plans`, { headers: { Authorization: `Bearer ${token}` } })
  test.skip(plans.status() === 404, 'The backend has no billing; run lexly-backend on main')
  originalPlans = (await plans.json()) as AdminPlan[]
})

test.afterAll(async ({ request }) => {
  const token = await superToken(request)
  for (const plan of originalPlans) {
    await request.put(`${API}/superadmin/billing/plans/${plan.code}`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { name: plan.name, pricePaise: plan.pricePaise, active: plan.active, autoRenewAvailable: plan.autoRenewAvailable },
    })
  }
})

test('setup: a new S_STUDENT in the trial (API)', async ({ request }) => {
  const registered = await request.post(`${API}/auth/register`, {
    data: { fullName: STUDENT_NAME, email: STUDENT_EMAIL, password: STUDENT_PASSWORD },
  })
  expect(registered.ok(), await registered.text()).toBe(true)
})

test('the SUPERADMIN prices and activates the monthly plan', async ({ page }) => {
  await superadminSignIn(page)
  await page.getByRole('navigation', { name: 'Primary' }).first().getByRole('link', { name: 'Billing' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Billing' })).toBeVisible()

  const row = page.getByRole('row', { name: /MONTHLY/ })
  await row.getByRole('button', { name: /^Edit/ }).click()
  const dialog = page.getByRole('dialog', { name: /^Edit/ })
  const price = dialog.getByRole('textbox', { name: /Price for 1 month/ })
  await price.fill('0.50')
  await dialog.getByRole('button', { name: 'Save plan' }).click()
  await expect(dialog.getByText('The price must be at least ₹1.')).toBeVisible()
  await price.fill('499')
  const active = dialog.getByRole('checkbox', { name: /Active/ })
  if (!(await active.isChecked())) await active.check()
  await dialog.getByRole('button', { name: 'Save plan' }).click()
  await expect(dialog).toBeHidden()
  await expect(row).toContainText('₹499')
  await expect(row).toContainText('Active')
  await expectNoAxeViolations(page)
  await logOut(page)
})

test('in the trial: the countdown, a plan that starts after it, and Buy while payments are off', async ({ page }) => {
  await signInWithEmail(page, STUDENT_EMAIL, STUDENT_PASSWORD)
  await expect(page).toHaveURL(/\/dashboard$/)
  const banner = page.getByRole('complementary', { name: 'Your plan' })
  await expect(banner).toContainText(/Your free trial ends in/)
  await banner.getByRole('link', { name: 'See plans' }).click()

  await expect(page.getByRole('heading', { level: 1, name: 'Plans' })).toBeVisible()
  const monthly = page.getByRole('article', { name: /Monthly/ })
  await expect(monthly).toContainText('₹499 for 1 month')
  await expect(monthly).toContainText(/Starts when your trial ends, on .*You lose no trial days\./)
  await expectNoAxeViolations(page)
  await monthly.getByRole('button', { name: /^Buy/ }).click()
  await expect(page.getByRole('alert')).toHaveText("Online payment isn't available yet. Please try again later.")
  await page.setViewportSize({ width: 390, height: 844 })
  await expectNoHorizontalScroll(page)
  await page.setViewportSize({ width: 1280, height: 800 })
  await logOut(page)
})

test('after the trial: PlanGate on the tutor and Vocab, acts still free', async ({ page }) => {
  endTrial(STUDENT_EMAIL)
  await signInWithEmail(page, STUDENT_EMAIL, STUDENT_PASSWORD)
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole('complementary', { name: 'Your plan' })).toContainText('Your trial has ended.')
  await expect(page.getByRole('link', { name: /Tutor questions left today/ })).toContainText('Locked')

  await page.goto('/tutor')
  await expect(page.getByRole('heading', { level: 1, name: 'Ask the tutor' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'Your trial has ended.' })).toBeVisible()
  await expectNoAxeViolations(page)

  await page.goto('/vocab')
  await expect(page.getByRole('heading', { level: 2, name: 'Your trial has ended.' })).toBeVisible()
  await expect(page.getByRole('searchbox')).toHaveCount(0)

  await page.goto('/acts')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'Your trial has ended.' })).toHaveCount(0)
  await logOut(page)
})

test('a paid plan (seeded) unlocks Vocab on Check again, and shows on Plan & billing', async ({ page }) => {
  await signInWithEmail(page, STUDENT_EMAIL, STUDENT_PASSWORD)
  await expect(page).toHaveURL(/\/dashboard$/)
  await page.goto('/vocab')
  await expect(page.getByRole('heading', { level: 2, name: 'Your trial has ended.' })).toBeVisible()

  // What a successful PhonePe payment leaves behind: a PASS from now, paid_until moved, the payment PAID.
  const email = literal(STUDENT_EMAIL)
  sql(`
    with u as (select id from users where email = ${email}),
         p as (select id from billing_plans where code = 'MONTHLY'),
         s as (insert into subscriptions (user_id, plan_id, kind, source, status, starts_at, ends_at)
               select u.id, p.id, 'PASS', 'PAYMENT', 'ACTIVE', now(), now() + interval '1 month' from u, p returning id, user_id, ends_at),
         pay as (insert into payments (user_id, plan_id, subscription_id, gateway, gateway_order_id, amount_paise, status, paid_at)
                 select s.user_id, p.id, s.id, 'PHONEPE', ${literal(`${ORDER_ID}-paid`)}, 49900, 'PAID', now() from s, p)
    update users set paid_until = (select ends_at from s) where id = (select id from u)`)

  await page.getByRole('button', { name: 'Check again' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Your trial has ended.' })).toHaveCount(0)
  await expect(page.getByRole('searchbox')).toBeVisible()

  await page.goto('/profile')
  await page.getByRole('link', { name: 'Plan & billing' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Plan & billing' })).toBeVisible()
  await expect(page.getByRole('definition').filter({ hasText: 'Lexly Pro - Monthly' })).toBeVisible()
  const payments = page.getByRole('table', { name: 'Your payments, newest first' })
  await expect(payments).toContainText('₹499')
  await expect(payments).toContainText('Paid')
  await expectNoAxeViolations(page)
  await logOut(page)
})

test('the SUPERADMIN resolves a TIMED_OUT payment and revokes the plan', async ({ page, request }) => {
  sql(`
    insert into payments (user_id, plan_id, gateway, gateway_order_id, amount_paise, status, review_reason, created_at)
    select u.id, p.id, 'PHONEPE', ${literal(ORDER_ID)}, 49900, 'FAILED', 'TIMED_OUT', now() - interval '73 hours'
    from users u, billing_plans p where u.email = ${literal(STUDENT_EMAIL)} and p.code = 'MONTHLY'`)

  await superadminSignIn(page)
  await page.goto('/admin')
  await page.getByRole('link', { name: /Payments to review/ }).click()
  await expect(page).toHaveURL(/tab=payments&review=1/)
  await page.getByLabel('Search by name or email').fill(STUDENT_EMAIL)
  const table = page.getByRole('table', { name: 'Payments, newest first' })
  await expect(table).toContainText(ORDER_ID)
  await expect(table).toContainText('No answer from PhonePe in 72 hours: check and refund if charged.')
  await expectNoAxeViolations(page)
  await table.getByRole('button', { name: /^Mark resolved/ }).click()
  const confirm = page.getByRole('dialog', { name: 'Mark this payment resolved?' })
  await expect(confirm).toContainText(ORDER_ID)
  await confirm.getByRole('button', { name: 'Mark resolved' }).click()
  await expect(page.getByText('Nothing to review. Every flagged payment has been resolved.').or(page.getByText('No payments match these filters.'))).toBeVisible()

  await page.getByRole('tab', { name: 'Subscriptions' }).click()
  await page.getByLabel('Search by name or email').fill(STUDENT_EMAIL)
  const subscriptions = page.getByRole('table', { name: 'Subscriptions' })
  await subscriptions.getByRole('button', { name: `Revoke the plan of ${STUDENT_NAME}` }).click()
  const revoke = page.getByRole('dialog', { name: 'Revoke this plan?' })
  await expect(revoke).toContainText('within 15 minutes')
  await revoke.getByRole('button', { name: 'Revoke plan' }).click()
  await expect(page.getByText('Plan revoked. It takes effect within 15 minutes.')).toBeVisible()
  await expect(subscriptions).toContainText('Revoked')
  await logOut(page)

  // A new token carries the recalculated access: the trial ended, so Vocab needs a plan again.
  const token = await login(request, { email: STUDENT_EMAIL, password: STUDENT_PASSWORD })
  const me = await request.get(`${API}/users/me`, { headers: { Authorization: `Bearer ${token}` } })
  expect(((await me.json()) as { access: { status: string } }).access.status).toBe('EXPIRED')
  const vocab = await request.get(`${API}/vocab`, { headers: { Authorization: `Bearer ${token}` } })
  expect(vocab.status()).toBe(402)
})
