/** F8a.1: the billing mappers, the access rules and the money formats. */
import { describe, expect, it } from 'vitest';
import {
  accessStatusAt,
  formatPaise,
  getBillingMe,
  listPayments,
  NO_ACCESS_INFO,
  paiseToRupees,
  passQueuedAfterTrial,
  rupeesToPaise,
  toAccess,
  toSubscription,
} from '@/api/billing';
import { bannerMessage, passStartsAt, reviewReasonLong, reviewReasonShort } from '@/pages/billing/billingFormat';
import { accessFixtures, adminPayment, billingMeHandler, adminPaymentsHandler, DAY, HOUR, pageOf, subscription } from '@/test/billing';
import { json, server } from '@/test/server';

describe('toAccess', () => {
  it('turns a missing or unknown access into NONE, so no banner or gate shows', () => {
    expect(toAccess(undefined)).toEqual(NO_ACCESS_INFO);
    expect(toAccess(null)).toEqual(NO_ACCESS_INFO);
    expect(toAccess({ status: 'GRANTED' })).toEqual(NO_ACCESS_INFO);
    expect(toAccess({ status: 'NONE', trialEndsAt: null })).toEqual(NO_ACCESS_INFO);
    expect(toAccess({ status: 'TRIAL', trialEndsAt: '2026-12-12T10:00:00Z', accessUntil: '2026-12-12T10:00:00Z' })).toEqual({
      status: 'TRIAL',
      trialEndsAt: '2026-12-12T10:00:00Z',
      paidUntil: null,
      accessUntil: '2026-12-12T10:00:00Z',
    });
  });
});

describe('accessStatusAt', () => {
  it('decides from the dates as the server does, so a trial ending in an open tab shows EXPIRED', () => {
    const now = Date.now();
    const trial = toAccess(accessFixtures.trial());
    expect(accessStatusAt(trial, now)).toBe('TRIAL');
    expect(accessStatusAt(trial, now + 3 * DAY)).toBe('EXPIRED');
    expect(accessStatusAt(toAccess(accessFixtures.paid()), now)).toBe('PAID');
    expect(accessStatusAt(toAccess(accessFixtures.expired()), now)).toBe('EXPIRED');
    expect(accessStatusAt(NO_ACCESS_INFO, now)).toBe('NONE');
  });

  it('knows a pass bought in the trial waits for it to end', () => {
    const now = Date.now();
    expect(passQueuedAfterTrial(toAccess(accessFixtures.queued()), now)).toBe(true);
    expect(passQueuedAfterTrial(toAccess(accessFixtures.paid()), now)).toBe(false);
    expect(passQueuedAfterTrial(toAccess(accessFixtures.trial()), now)).toBe(false);
  });
});

describe('money', () => {
  it('shows paise as rupees', () => {
    expect(formatPaise(49900)).toBe('₹499');
    expect(formatPaise(49950)).toBe('₹499.50');
    expect(formatPaise(129900)).toBe('₹1,299');
  });

  it('reads the SUPERADMIN price field as paise', () => {
    expect(rupeesToPaise('499')).toBe(49900);
    expect(rupeesToPaise('499.5')).toBe(49950);
    expect(rupeesToPaise('₹1,299.00')).toBe(129900);
    expect(rupeesToPaise('  ')).toBeNull();
    expect(rupeesToPaise('4.999')).toBeNaN();
    expect(rupeesToPaise('-5')).toBeNaN();
    expect(paiseToRupees(49900)).toBe('499');
    expect(paiseToRupees(49950)).toBe('499.50');
    expect(paiseToRupees(null)).toBe('');
  });
});

describe('billing api', () => {
  it('maps /billing/me, including an older MANUAL row without a plan', async () => {
    server.use(
      billingMeHandler(() =>
        json({ access: accessFixtures.paid(), subscription: subscription({ plan: null, source: 'MANUAL' }) }),
      ),
    );
    const me = await getBillingMe();
    expect(me.access.status).toBe('PAID');
    expect(me.subscription?.plan).toBeNull();
    expect(me.subscription?.source).toBe('MANUAL');
  });

  it('keeps an unknown subscription kind as sent', () => {
    expect(toSubscription(subscription({ kind: 'AUTO_RENEW', cancelAtPeriodEnd: true }) as never).kind).toBe('AUTO_RENEW');
  });

  it('sends needsReview only when asked, and maps a removed user to null', async () => {
    const seen: URL[] = [];
    server.use(
      adminPaymentsHandler(({ request }) => {
        seen.push(new URL(request.url));
        return json(pageOf([adminPayment({ user: null })]));
      }),
    );
    const page = await listPayments({ needsReview: true, page: 0 });
    await listPayments({ q: 'priya', status: 'PAID', page: 1 });
    expect(seen[0].searchParams.get('needsReview')).toBe('true');
    expect(seen[1].searchParams.has('needsReview')).toBe(false);
    expect(seen[1].searchParams.get('status')).toBe('PAID');
    expect(seen[1].searchParams.get('page')).toBe('1');
    expect(page.content[0].user).toBeNull();
    expect(page.content[0].reviewReason).toBe('TIMED_OUT');
  });
});

describe('billing copy (F8a.3, F8a.7)', () => {
  it('words the banner for each state', () => {
    const now = Date.now();
    expect(bannerMessage(toAccess(accessFixtures.trial()), now)).toMatchObject({ kind: 'trial', plans: true });
    expect(bannerMessage(toAccess(accessFixtures.trial()), now)?.text).toMatch(/^Your free trial ends in 2 days \(/);
    expect(bannerMessage(toAccess(accessFixtures.queued()), now)).toMatchObject({ kind: 'queued', plans: false });
    expect(bannerMessage(toAccess(accessFixtures.paid()), now)).toBeNull();
    expect(bannerMessage(toAccess(accessFixtures.paid()), now + 38 * DAY)?.kind).toBe('ending');
    expect(bannerMessage(toAccess(accessFixtures.expired()), now)).toMatchObject({ kind: 'expired', text: 'Your trial has ended.' });
    expect(bannerMessage(toAccess(accessFixtures.paid()), now + 41 * DAY)?.text).toBe('Your plan has ended.');
    expect(bannerMessage(NO_ACCESS_INFO, now)).toBeNull();
  });

  it('starts a pass when current access ends', () => {
    const now = Date.now();
    expect(passStartsAt(toAccess(accessFixtures.trial()), now)?.after).toBe('trial');
    expect(passStartsAt(toAccess(accessFixtures.paid()), now)?.after).toBe('plan');
    expect(passStartsAt(toAccess(accessFixtures.queued()), now)?.after).toBe('plan');
    expect(passStartsAt(toAccess(accessFixtures.expired()), now + HOUR)).toBeNull();
  });

  it('labels the review reasons, and shows an unknown one by its name', () => {
    expect(reviewReasonLong('TIMED_OUT')).toBe('No answer from PhonePe in 72 hours: check and refund if charged.');
    expect(reviewReasonShort('AMOUNT_MISMATCH')).toBe('Amount mismatch');
    expect(reviewReasonLong('CHARGEBACK')).toBe('CHARGEBACK');
  });
});
