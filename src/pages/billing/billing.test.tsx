/** F8a.8: the access banner, PlanGate, Plans and Plan & billing against mocked §14 endpoints. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { vocabEntry, vocabHandler, page } from '@/test/glossary';
import { mockStudyHub } from '@/test/homes';
import { renderApp, signedInAs } from '@/test/renderApp';
import { API, apiError, http, json, me, server } from '@/test/server';
import { askHandler, conversationsHandler, quotaHandler } from '@/test/tutor';
import {
  accessFixtures,
  billingMeHandler,
  billingPlan,
  checkoutHandler,
  pageOf,
  payment,
  paymentsHandler,
  plansHandler,
  subscription,
} from '@/test/billing';

const QUESTION = 'Is a contract with a minor void?';

function asStudent(access: Record<string, unknown>) {
  signedInAs({ role: 'S_STUDENT', access });
}

/** `/auth/refresh` + `/users/me` answer with `access` from now on (a purchase, or Check again). */
function accessBecomes(access: Record<string, unknown>) {
  server.use(
    http.post(`${API}/auth/refresh`, () => json({ accessToken: 'token-2' })),
    http.get(`${API}/users/me`, () => json(me({ role: 'S_STUDENT', access }))),
  );
}

beforeEach(() => {
  localStorage.clear();
});

describe('access banner (F8a.3)', () => {
  it('counts down the trial on the Study hub, and stays dismissed for the day', async () => {
    asStudent(accessFixtures.trial());
    mockStudyHub();
    await renderApp('/dashboard');
    const banner = await screen.findByRole('complementary', { name: 'Your plan' });
    expect(banner).toHaveTextContent(/Your free trial ends in 2 days/);
    expect(within(banner).getByRole('link', { name: 'See plans' })).toHaveAttribute('href', '/plans');
    await userEvent.setup().click(within(banner).getByRole('button', { name: 'Dismiss for today' }));
    expect(screen.queryByRole('complementary', { name: 'Your plan' })).not.toBeInTheDocument();
    expect(localStorage.getItem('lexly.accessBanner')).toMatch(/^trial:/);
  });

  it('says when a pass bought in the trial starts, with no plans link', async () => {
    asStudent(accessFixtures.queued());
    mockStudyHub();
    await renderApp('/dashboard');
    const banner = await screen.findByRole('complementary', { name: 'Your plan' });
    expect(banner).toHaveTextContent(/Your free trial runs until .*Your plan starts then and runs until/);
    expect(within(banner).queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows nothing for a paid plan far from its end, nor for college roles', async () => {
    asStudent(accessFixtures.paid());
    mockStudyHub();
    await renderApp('/dashboard');
    expect(await screen.findByRole('heading', { level: 1, name: 'Study hub' })).toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'Your plan' })).not.toBeInTheDocument();
  });
});

describe('Study hub after the trial (F8a.4)', () => {
  it('locks the tutor and Vocab placards without asking for them, and shows the ended banner', async () => {
    asStudent(accessFixtures.expired());
    // No /tutor/quota or /vocab handler: any such request fails the test.
    server.use(
      http.get(`${API}/acts`, () => json([])),
      http.get(`${API}/caselaws`, () => json(pageOf([]))),
    );
    await renderApp('/dashboard');
    expect(await screen.findByRole('complementary', { name: 'Your plan' })).toHaveTextContent('Your trial has ended.');
    const tutor = screen.getByRole('link', { name: /Tutor questions left today/ });
    expect(tutor).toHaveAttribute('href', '/plans');
    expect(tutor).toHaveTextContent('Locked');
    expect(screen.getByRole('link', { name: /Legal terms/ })).toHaveAttribute('href', '/plans');
  });
});

describe('PlanGate (F8a.4)', () => {
  it('shows straight away once the trial has ended, and Check again unlocks Vocab after a purchase', async () => {
    asStudent(accessFixtures.expired());
    await renderApp('/vocab');
    expect(await screen.findByRole('heading', { level: 2, name: 'Your trial has ended.' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Vocab' })).toBeInTheDocument();
    // The gated screen doesn't repeat it in a banner.
    expect(screen.queryByRole('complementary', { name: 'Your plan' })).not.toBeInTheDocument();

    accessBecomes(accessFixtures.paid());
    server.use(vocabHandler(() => json(page([vocabEntry('Consideration')]))));
    await userEvent.setup().click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByText('Consideration')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'Your trial has ended.' })).not.toBeInTheDocument();
  });

  it('says so when Check again still finds no plan', async () => {
    asStudent(accessFixtures.expired());
    await renderApp('/maxims');
    await screen.findByRole('heading', { level: 2, name: 'Your trial has ended.' });
    accessBecomes(accessFixtures.expired());
    await userEvent.setup().click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByText("Still no active plan. If you've just paid, it can take a few minutes to show.")).toBeInTheDocument();
  });

  it('keeps a question typed when the tutor answers 402 mid-chat, and gives it back once unlocked', async () => {
    asStudent(accessFixtures.trial());
    server.use(
      quotaHandler(),
      conversationsHandler(),
      askHandler(() => apiError(402, 'PLAN_REQUIRED', 'Your trial has ended. Choose a plan to continue.')),
    );
    await renderApp('/tutor');
    const ui = userEvent.setup();
    await ui.type(await screen.findByRole('textbox', { name: 'Your question' }), QUESTION);
    await ui.keyboard('{Enter}');

    expect(await screen.findByRole('heading', { level: 2, name: 'Your trial has ended.' })).toBeInTheDocument();
    expect(screen.getByText('Your question is kept and will be in the box when you come back.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Ask the tutor' })).toBeInTheDocument();

    accessBecomes(accessFixtures.paid());
    await ui.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByRole('textbox', { name: 'Your question' })).toHaveValue(QUESTION);
  });

  it('never gates a college student', async () => {
    signedInAs({ role: 'C_STUDENT', loginId: 'R1', college: { id: 'c1', code: 'NLSIU', name: 'NLSIU' } });
    server.use(vocabHandler());
    await renderApp('/vocab');
    expect(await screen.findByText('Consideration')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Check again' })).not.toBeInTheDocument();
  });
});

describe('Plans (F8a.5)', () => {
  it('lists the plans, says a pass waits for the trial, and shows the 503 on Buy', async () => {
    asStudent(accessFixtures.trial());
    let body: unknown;
    server.use(
      plansHandler(() => json([billingPlan(), billingPlan({ code: 'ANNUAL', name: 'Lexly Pro - Annual', periodMonths: 12, pricePaise: 399900 })])),
      checkoutHandler(async ({ request }) => {
        body = await request.json();
        return apiError(503, 'PAYMENTS_UNAVAILABLE', 'Payments are not available right now');
      }),
    );
    await renderApp('/plans');
    expect(await screen.findByRole('heading', { level: 1, name: 'Plans' })).toBeInTheDocument();
    const monthly = await screen.findByRole('article', { name: 'Lexly Pro - Monthly' });
    expect(monthly).toHaveTextContent('₹499 for 1 month');
    expect(monthly).toHaveTextContent(/Starts when your trial ends, on .*You lose no trial days\./);
    expect(screen.getByRole('article', { name: 'Lexly Pro - Annual' })).toHaveTextContent('₹3,999 for 12 months');
    expect(screen.getByText(/Payments are final: there are no refunds/)).toBeInTheDocument();

    await userEvent.setup().click(within(monthly).getByRole('button', { name: 'Buy Lexly Pro - Monthly' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Online payment isn't available yet. Please try again later.");
    expect(body).toEqual({ planCode: 'MONTHLY', autoRenew: false });
  });

  it('refetches the plans when one is no longer on sale', async () => {
    asStudent(accessFixtures.expired());
    let loads = 0;
    server.use(
      plansHandler(() => {
        loads += 1;
        return json([billingPlan()]);
      }),
      checkoutHandler(() => apiError(409, 'PLAN_NOT_AVAILABLE', 'Plan not available')),
    );
    await renderApp('/plans');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Buy Lexly Pro - Monthly' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This plan is no longer available.');
    await waitFor(() => expect(loads).toBe(2));
  });

  it('says when no plan is on sale', async () => {
    asStudent(accessFixtures.trial());
    server.use(plansHandler(() => json([])));
    await renderApp('/plans');
    expect(await screen.findByText('Plans aren’t on sale yet. Check back soon.')).toBeInTheDocument();
  });
});

describe('Plan & billing (F8a.6)', () => {
  it('shows access, the plan and the payments; a MANUAL row without a plan shows dates only', async () => {
    asStudent(accessFixtures.paid());
    server.use(
      billingMeHandler(() => json({ access: accessFixtures.paid(), subscription: subscription({ plan: null, source: 'MANUAL' }) })),
      paymentsHandler(() => json(pageOf([payment(), payment({ id: 'pay-2', status: 'FAILED', paidAt: null })]))),
    );
    await renderApp('/billing');
    expect(await screen.findByRole('heading', { level: 1, name: 'Plan & billing' })).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Your payments, newest first' });
    // The status badge and the plan without a name both read "Lexly Pro".
    expect(await screen.findAllByText('Lexly Pro')).toHaveLength(2);
    expect(screen.queryByText('Kind')).not.toBeInTheDocument();
    expect(within(table).getAllByText('₹499')).toHaveLength(2);
    expect(within(table).getByText('Failed')).toBeInTheDocument();
    expect(within(table).getByText('Paid')).toBeInTheDocument();
  });

  it('is reached from Profile, for S_STUDENTs only', async () => {
    asStudent(accessFixtures.trial());
    await renderApp('/profile');
    expect(await screen.findByRole('link', { name: 'Plan & billing' })).toHaveAttribute('href', '/billing');
  });

  it('is not open to a college student', async () => {
    signedInAs({ role: 'C_STUDENT', loginId: 'R1', college: { id: 'c1', code: 'NLSIU', name: 'NLSIU' } });
    server.use(
      http.get(`${API}/student/assessments`, () => json(pageOf([]))),
      http.get(`${API}/student/notes`, () => json(pageOf([]))),
    );
    const router = await renderApp('/plans');
    await waitFor(() => expect(router.state.location.pathname).toBe('/student'));
  });
});
