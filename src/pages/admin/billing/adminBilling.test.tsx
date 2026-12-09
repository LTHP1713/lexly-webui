/** F8a.7: the SUPERADMIN's Plans, Subscriptions and Payments tabs against mocked §14.4 endpoints. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderApp, signedInAs } from '@/test/renderApp';
import { apiError, json, server } from '@/test/server';
import {
  adminPayment,
  adminPaymentsHandler,
  adminPlansHandler,
  adminSubscriptionsHandler,
  billingPlan,
  pageOf,
  payment,
  resolveHandler,
  revokeHandler,
  student,
  subscription,
  updatePlanHandler,
} from '@/test/billing';

beforeEach(() => {
  signedInAs({ role: 'SUPERADMIN' });
});

describe('Plans tab', () => {
  const unpriced = billingPlan({ code: 'QUARTERLY', name: 'Lexly Pro - Quarterly', periodMonths: 3, pricePaise: null, active: false });

  it('lists every plan, and checks the price before saving it in paise', async () => {
    let body: unknown;
    server.use(
      adminPlansHandler(() => json([{ ...billingPlan(), active: true }, unpriced])),
      updatePlanHandler(async ({ request }) => {
        body = await request.json();
        return json({ ...unpriced, pricePaise: 129950, active: true });
      }),
    );
    await renderApp('/admin/billing');
    expect(await screen.findByRole('heading', { level: 1, name: 'Billing' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Plans' })).toHaveAttribute('aria-selected', 'true');
    const row = (await screen.findByRole('rowheader', { name: /Lexly Pro - Quarterly/ })).closest('tr')!;
    expect(row).toHaveTextContent('No price');
    expect(row).toHaveTextContent('Inactive');

    const ui = userEvent.setup();
    await ui.click(within(row).getByRole('button', { name: 'Edit Lexly Pro - Quarterly' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit Lexly Pro - Quarterly' });
    await ui.click(within(dialog).getByRole('checkbox', { name: /Active/ }));
    await ui.click(within(dialog).getByRole('button', { name: 'Save plan' }));
    expect(within(dialog).getByText('Enter a price to make the plan active.')).toBeInTheDocument();

    const price = within(dialog).getByRole('textbox', { name: /Price for 3 months/ });
    await ui.type(price, '0.50');
    await ui.click(within(dialog).getByRole('button', { name: 'Save plan' }));
    expect(within(dialog).getByText('The price must be at least ₹1.')).toBeInTheDocument();

    await ui.clear(price);
    await ui.type(price, '1,299.50');
    await ui.click(within(dialog).getByRole('button', { name: 'Save plan' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(body).toEqual({ name: 'Lexly Pro - Quarterly', pricePaise: 129950, active: true, autoRenewAvailable: false });
  });

  it('puts a server price error under the price', async () => {
    server.use(
      adminPlansHandler(() => json([unpriced])),
      updatePlanHandler(() => apiError(400, 'VALIDATION_ERROR', 'pricePaise: must be at least 100 paise')),
    );
    await renderApp('/admin/billing');
    const ui = userEvent.setup();
    await ui.click(await screen.findByRole('button', { name: 'Edit Lexly Pro - Quarterly' }));
    const dialog = await screen.findByRole('dialog');
    await ui.type(within(dialog).getByRole('textbox', { name: /Price/ }), '100');
    await ui.click(within(dialog).getByRole('button', { name: 'Save plan' }));
    expect(await within(dialog).findByText(/must be at least 100 paise/i)).toBeInTheDocument();
  });
});

describe('Subscriptions tab', () => {
  it('searches and filters in the URL, and revokes with the 15-minute note', async () => {
    const seen: URL[] = [];
    let revoked = '';
    server.use(
      adminSubscriptionsHandler(({ request }) => {
        seen.push(new URL(request.url));
        return json(pageOf([{ user: student, subscription: subscription() }, { user: student, subscription: subscription({ id: 'sub-2', status: 'EXPIRED' }) }]));
      }),
      revokeHandler(({ params }) => {
        revoked = String(params.id);
        return json(subscription({ status: 'CANCELLED' }));
      }),
    );
    const router = await renderApp('/admin/billing?tab=subscriptions');
    const table = await screen.findByRole('table', { name: 'Subscriptions' });
    expect(within(table).getAllByRole('button', { name: /Revoke/ })).toHaveLength(1);
    expect(within(table).getByText('Ended')).toBeInTheDocument();

    const ui = userEvent.setup();
    await ui.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'ACTIVE');
    await waitFor(() => expect(router.state.location.search).toBe('?tab=subscriptions&status=ACTIVE'));
    await waitFor(() => expect(seen.at(-1)?.searchParams.get('status')).toBe('ACTIVE'));

    await ui.click(within(await screen.findByRole('table', { name: 'Subscriptions' })).getByRole('button', { name: 'Revoke the plan of Priya Sharma' }));
    const confirm = await screen.findByRole('dialog', { name: 'Revoke this plan?' });
    expect(confirm).toHaveTextContent('within 15 minutes');
    await ui.click(within(confirm).getByRole('button', { name: 'Revoke plan' }));
    await waitFor(() => expect(revoked).toBe('sub-1'));
  });
});

describe('Payments tab', () => {
  it('filters to Needs review, explains TIMED_OUT and marks a payment resolved', async () => {
    const seen: URL[] = [];
    let resolved = '';
    server.use(
      adminPaymentsHandler(({ request }) => {
        seen.push(new URL(request.url));
        return json(
          pageOf([
            adminPayment(),
            adminPayment({ payment: payment({ id: 'pay-2' }), reviewReason: null, gatewayOrderId: 'OMO456' }),
            adminPayment({ payment: payment({ id: 'pay-3' }), reviewReason: 'CHARGEBACK', reviewResolvedAt: '2026-12-01T10:00:00Z', gatewayOrderId: 'OMO789' }),
          ]),
        );
      }),
      resolveHandler(({ params }) => {
        resolved = String(params.id);
        return json(adminPayment({ reviewResolvedAt: '2026-12-09T10:00:00Z' }));
      }),
    );
    const router = await renderApp('/admin/billing?tab=payments');
    const table = await screen.findByRole('table', { name: 'Payments, newest first' });
    expect(within(table).getByText('No answer from PhonePe in 72 hours: check and refund if charged.')).toBeInTheDocument();
    expect(within(table).getByText('CHARGEBACK')).toBeInTheDocument();
    expect(within(table).getByText('OMO123')).toBeInTheDocument();
    expect(within(table).getAllByRole('button', { name: /^Mark resolved/ })).toHaveLength(1);

    const ui = userEvent.setup();
    await ui.click(screen.getByRole('checkbox', { name: 'Needs review' }));
    await waitFor(() => expect(router.state.location.search).toBe('?tab=payments&review=1'));
    await waitFor(() => expect(seen.at(-1)?.searchParams.get('needsReview')).toBe('true'));

    await ui.click(within(await screen.findByRole('table', { name: 'Payments, newest first' })).getByRole('button', { name: /^Mark resolved/ }));
    const confirm = await screen.findByRole('dialog', { name: 'Mark this payment resolved?' });
    expect(confirm).toHaveTextContent('OMO123');
    await ui.click(within(confirm).getByRole('button', { name: 'Mark resolved' }));
    await waitFor(() => expect(resolved).toBe('pay-1'));
  });

  it('says there is nothing to review', async () => {
    server.use(adminPaymentsHandler(() => json(pageOf([]))));
    await renderApp('/admin/billing?tab=payments&review=1');
    expect(await screen.findByText('Nothing to review. Every flagged payment has been resolved.')).toBeInTheDocument();
  });
});
