/** F8b.1: checkout's redirect and the `/billing/return` page against mocked §14.2 endpoints. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderApp, signedInAs } from '@/test/renderApp';
import { API, apiError, http, HttpResponse, json, me, server } from '@/test/server';
import { accessFixtures, billingPlan, checkoutHandler, pageOf, payment, plansHandler } from '@/test/billing';

/** The poll schedule the page reads, shrunk per test (the real one waits seconds to minutes). */
const poll = vi.hoisted(() => ({ delaysMs: [10], slowAfterMs: 60_000, stopAfterMs: 60_000 }));

vi.mock('@/pages/billing/usePaymentPoll', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/pages/billing/usePaymentPoll')>();
  for (const key of Object.keys(poll) as (keyof typeof poll)[]) {
    Object.defineProperty(actual.RETURN_POLL, key, { get: () => poll[key], configurable: true });
  }
  return actual;
});

const PAYMENT_ID = '3f2b8c1e-6a4d-4e8f-9b7a-1c2d3e4f5a6b';
const RETURN_PATH = `/billing/return?paymentId=${PAYMENT_ID}`;

/** `GET /billing/payments/{id}` answers each status in turn, then repeats the last. */
function paymentAnswers(...statuses: string[]) {
  const requests: string[] = [];
  server.use(
    http.get(`${API}/billing/payments/:id`, ({ params }) => {
      requests.push(String(params.id));
      const status = statuses[Math.min(requests.length - 1, statuses.length - 1)];
      return json(payment({ id: params.id, status, paidAt: status === 'PAID' ? '2026-12-09T10:00:00Z' : null }));
    }),
  );
  return requests;
}

/** Counts `/auth/refresh` calls; after the first (the page load) the session carries `after`. */
function accessAfterPurchase(before: Record<string, unknown>, after: Record<string, unknown>) {
  let refreshes = 0;
  server.use(
    http.post(`${API}/auth/refresh`, () => {
      refreshes += 1;
      return json({ accessToken: `token-${refreshes}` });
    }),
    http.get(`${API}/users/me`, () => json(me({ role: 'S_STUDENT', access: refreshes > 1 ? after : before }))),
  );
  return () => refreshes;
}

beforeEach(() => {
  Object.assign(poll, { delaysMs: [10], slowAfterMs: 60_000, stopAfterMs: 60_000 });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('Buy (F8b.1)', () => {
  it("opens PhonePe's page in this tab", async () => {
    signedInAs({ role: 'S_STUDENT', access: accessFixtures.trial() });
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign });
    server.use(
      plansHandler(() => json([billingPlan()])),
      checkoutHandler(() =>
        json({ paymentId: PAYMENT_ID, gateway: 'PHONEPE', checkout: { redirectUrl: 'https://mercury.phonepe.com/pay/abc' } }, 201),
      ),
    );
    await renderApp('/plans');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Buy Lexly Pro - Monthly' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://mercury.phonepe.com/pay/abc'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    // Still leaving for PhonePe: a second click must not start a second payment.
    expect(screen.getByRole('button', { name: 'Buy Lexly Pro - Monthly' })).toBeDisabled();
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Buy Lexly Pro - Monthly' })).toBeEnabled());
  });

  it('refuses a page that is not https', async () => {
    signedInAs({ role: 'S_STUDENT', access: accessFixtures.trial() });
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign });
    server.use(
      plansHandler(() => json([billingPlan()])),
      checkoutHandler(() => json({ paymentId: PAYMENT_ID, gateway: 'PHONEPE', checkout: { redirectUrl: 'javascript:alert(1)' } }, 201)),
    );
    await renderApp('/plans');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Buy Lexly Pro - Monthly' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("The payment page couldn't be opened. Please try again.");
    expect(assign).not.toHaveBeenCalled();
  });

  it.each([
    [429, 'RATE_LIMITED', "You've started too many payments in the last hour."],
    [403, 'FORBIDDEN', "This account now belongs to a college, so plans don't apply to it."],
  ])('words a %i %s', async (status, code, text) => {
    signedInAs({ role: 'S_STUDENT', access: accessFixtures.expired() });
    server.use(plansHandler(() => json([billingPlan()])), checkoutHandler(() => apiError(status, code)));
    await renderApp('/plans');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Buy Lexly Pro - Monthly' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });
});

describe('payment return page (F8b.1)', () => {
  it('confirms a payment, then refreshes access so the plan shows at once', async () => {
    const refreshes = accessAfterPurchase(accessFixtures.expired(), accessFixtures.paid());
    const requests = paymentAnswers('PENDING', 'PENDING', 'PAID');
    await renderApp(RETURN_PATH);
    expect(await screen.findByRole('heading', { level: 1, name: 'Confirming your payment' })).toBeInTheDocument();
    expect(await screen.findByText('Lexly Pro - Monthly · ₹499')).toBeInTheDocument();

    expect(await screen.findByRole('heading', { level: 1, name: 'Payment received' })).toHaveFocus();
    expect(await screen.findByText(/You have Lexly Pro until/)).toBeInTheDocument();
    expect(refreshes()).toBe(2);
    expect(requests).toEqual([PAYMENT_ID, PAYMENT_ID, PAYMENT_ID]);
    expect(screen.getByRole('link', { name: 'Open the tutor' })).toHaveAttribute('href', '/tutor');
    expect(screen.getByRole('link', { name: 'Plan & billing' })).toHaveAttribute('href', '/billing');
  });

  it('says a pass bought in the trial waits for the trial to end', async () => {
    accessAfterPurchase(accessFixtures.trial(), accessFixtures.queued());
    paymentAnswers('PAID');
    await renderApp(RETURN_PATH);
    expect(await screen.findByText(/Your free trial runs until .*Your plan starts then and runs until/)).toBeInTheDocument();
  });

  it('still shows the payment as received when the access refresh fails', async () => {
    let refreshes = 0;
    server.use(
      http.post(`${API}/auth/refresh`, () => {
        refreshes += 1;
        return refreshes === 1 ? json({ accessToken: 'token' }) : HttpResponse.error();
      }),
      http.get(`${API}/users/me`, () => json(me({ role: 'S_STUDENT', access: accessFixtures.expired() }))),
    );
    paymentAnswers('PAID');
    await renderApp(RETURN_PATH);
    expect(await screen.findByText(/Your plan is active, but this page couldn't update just now/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Payment received' })).toBeInTheDocument();
  });

  it('explains a failed payment with the refund line and the support address', async () => {
    vi.stubEnv('VITE_SUPPORT_EMAIL', 'help@lexly.example');
    signedInAs({ role: 'S_STUDENT', access: accessFixtures.expired() });
    paymentAnswers('PENDING', 'FAILED');
    await renderApp(RETURN_PATH);
    expect(await screen.findByRole('heading', { level: 1, name: "Your payment didn't go through" })).toHaveFocus();
    expect(screen.getByText(/No plan has been added\. If money was taken from your account, it is refunded in full\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to plans' })).toHaveAttribute('href', '/plans');
    expect(screen.getByRole('link', { name: 'help@lexly.example' })).toHaveAttribute('href', 'mailto:help@lexly.example');
  });

  it('moves to Payment received when a success follows a failure', async () => {
    accessAfterPurchase(accessFixtures.expired(), accessFixtures.paid());
    const requests = paymentAnswers('FAILED', 'FAILED', 'PAID');
    await renderApp(RETURN_PATH);
    expect(await screen.findByRole('heading', { level: 1, name: "Your payment didn't go through" })).toBeInTheDocument();
    expect(screen.getByText(/If PhonePe confirms the payment later, your plan starts on its own/)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: 'Payment received' })).toBeInTheDocument();
    expect(requests.length).toBeGreaterThanOrEqual(3);
  });

  it('keeps checking after a 401 that leaves the session signed in', async () => {
    signedInAs({ role: 'S_STUDENT', access: accessFixtures.expired() });
    let calls = 0;
    server.use(
      http.get(`${API}/billing/payments/:id`, ({ params }) => {
        calls += 1;
        // The first check and its retry after the silent refresh are both refused.
        return calls <= 2 ? apiError(401, 'UNAUTHORIZED') : json(payment({ id: params.id, status: 'FAILED' }));
      }),
    );
    await renderApp(RETURN_PATH);
    expect(await screen.findByRole('heading', { level: 1, name: "Your payment didn't go through" })).toBeInTheDocument();
  });

  it('leaves the support line out while no address is set', async () => {
    vi.stubEnv('VITE_SUPPORT_EMAIL', '');
    signedInAs({ role: 'S_STUDENT', access: accessFixtures.expired() });
    paymentAnswers('FAILED');
    await renderApp(RETURN_PATH);
    expect(await screen.findByRole('heading', { level: 1, name: "Your payment didn't go through" })).toBeInTheDocument();
    expect(screen.queryByText(/Questions about a payment/)).not.toBeInTheDocument();
  });

  it('lets the student leave a payment that stays pending, then stops and offers Check again', async () => {
    Object.assign(poll, { slowAfterMs: 0, stopAfterMs: 200 });
    signedInAs({ role: 'S_STUDENT', access: accessFixtures.expired() });
    let status = 'PENDING';
    server.use(http.get(`${API}/billing/payments/:id`, ({ params }) => json(payment({ id: params.id, status }))));
    await renderApp(RETURN_PATH);
    expect(await screen.findByText(/You can leave this page: your plan starts as soon as the payment is confirmed/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Plan & billing' })).toBeInTheDocument();

    const heading = await screen.findByRole('heading', { level: 1, name: 'Your payment is still being confirmed' });
    expect(heading).toHaveFocus();
    status = 'PAID';
    server.use(http.post(`${API}/auth/refresh`, () => json({ accessToken: 'token-2' })));
    await userEvent.setup().click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Payment received' })).toBeInTheDocument();
  });

  it('keeps trying through a network failure', async () => {
    signedInAs({ role: 'S_STUDENT', access: accessFixtures.expired() });
    let calls = 0;
    server.use(
      http.get(`${API}/billing/payments/:id`, ({ params }) => {
        calls += 1;
        return calls === 1 ? HttpResponse.error() : json(payment({ id: params.id, status: 'FAILED' }));
      }),
    );
    await renderApp(RETURN_PATH);
    expect(await screen.findByRole('heading', { level: 1, name: "Your payment didn't go through" })).toBeInTheDocument();
    expect(calls).toBeGreaterThanOrEqual(2);
  });

  it("shows another student's or an unknown payment as not found", async () => {
    signedInAs({ role: 'S_STUDENT', access: accessFixtures.trial() });
    server.use(http.get(`${API}/billing/payments/:id`, () => apiError(404, 'NOT_FOUND')));
    await renderApp(RETURN_PATH);
    expect(await screen.findByRole('heading', { level: 1, name: 'Payment not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Plan & billing' })).toHaveAttribute('href', '/billing');
  });

  it('asks for nothing when the id is missing or malformed', async () => {
    // No payment handler: a request would fail the test.
    signedInAs({ role: 'S_STUDENT', access: accessFixtures.trial() });
    await renderApp('/billing/return?paymentId=not-an-id');
    expect(await screen.findByRole('heading', { level: 1, name: 'Payment not found' })).toBeInTheDocument();
  });

  it('survives the full-page return: a signed-out student signs in and comes back to the payment', async () => {
    // No refresh cookie until the student signs in again; from then on the refresh works.
    let signedIn = false;
    server.use(
      http.post(`${API}/auth/refresh`, () => (signedIn ? json({ accessToken: 'token-2' }) : apiError(400, 'VALIDATION_ERROR'))),
      http.post(`${API}/auth/login`, () => {
        signedIn = true;
        return json({ userId: 'u1', email: 'x@y.in', fullName: 'X', role: 'S_STUDENT', mustChangePassword: false, accessToken: 'fresh' });
      }),
      http.get(`${API}/users/me`, () => json(me({ role: 'S_STUDENT', access: accessFixtures.paid() }))),
    );
    paymentAnswers('PAID');
    const router = await renderApp(RETURN_PATH);
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'Email' }), 'priya@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret-pass');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Payment received' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/billing/return');
    expect(router.state.location.search).toBe(`?paymentId=${PAYMENT_ID}`);
  });

  it('is for S_STUDENTs only', async () => {
    signedInAs({ role: 'C_STUDENT', loginId: 'R1', college: { id: 'c1', code: 'NLSIU', name: 'NLSIU' } });
    server.use(
      http.get(`${API}/student/assessments`, () => json(pageOf([]))),
      http.get(`${API}/student/notes`, () => json(pageOf([]))),
    );
    const router = await renderApp(RETURN_PATH);
    await waitFor(() => expect(router.state.location.pathname).toBe('/student'));
  });
});

describe('payment return page: converted account', () => {
  it('says plans no longer apply on a 403', async () => {
    signedInAs({ role: 'S_STUDENT', access: accessFixtures.trial() });
    server.use(http.get(`${API}/billing/payments/:id`, () => apiError(403, 'FORBIDDEN')));
    await renderApp(RETURN_PATH);
    const heading = await screen.findByRole('heading', { level: 1, name: "Plans don't apply to this account" });
    expect(within(heading.closest('section')!).getByText(/Please sign out and sign in again\./)).toBeInTheDocument();
  });
});
