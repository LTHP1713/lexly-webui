/** Fixtures and MSW handlers for trial and billing (contract §14, UI spec F8a). Dates are relative to now. */
import { API, http, json } from './server';

type Resolver = Parameters<typeof http.get>[1];

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** An ISO instant `ms` from now. */
export function fromNow(ms: number): string {
  return new Date(Date.now() + ms).toISOString();
}

export { DAY, HOUR };

/** `access` for `/users/me` and `/billing/me`. */
export const accessFixtures = {
  /** 2 days and an hour left, so the banner says "in 2 days". */
  trial: () => {
    const trialEndsAt = fromNow(2 * DAY + HOUR);
    return { status: 'TRIAL', trialEndsAt, paidUntil: null, accessUntil: trialEndsAt };
  },
  expired: () => {
    const trialEndsAt = fromNow(-DAY);
    return { status: 'EXPIRED', trialEndsAt, paidUntil: null, accessUntil: trialEndsAt };
  },
  paid: () => {
    const paidUntil = fromNow(40 * DAY);
    return { status: 'PAID', trialEndsAt: fromNow(-20 * DAY), paidUntil, accessUntil: paidUntil };
  },
  /** A pass bought in the trial: the server already says PAID. */
  queued: () => {
    const trialEndsAt = fromNow(2 * DAY);
    const paidUntil = fromNow(32 * DAY);
    return { status: 'PAID', trialEndsAt, paidUntil, accessUntil: paidUntil };
  },
};

export function billingPlan(overrides: Record<string, unknown> = {}) {
  return {
    code: 'MONTHLY',
    name: 'Lexly Pro - Monthly',
    periodMonths: 1,
    pricePaise: 49900,
    currency: 'INR',
    autoRenewAvailable: false,
    ...overrides,
  };
}

export function subscription(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sub-1',
    plan: { code: 'MONTHLY', name: 'Lexly Pro - Monthly' },
    kind: 'PASS',
    source: 'PAYMENT',
    status: 'ACTIVE',
    startsAt: '2026-11-20T10:00:00Z',
    endsAt: '2026-12-20T10:00:00Z',
    cancelAtPeriodEnd: false,
    ...overrides,
  };
}

export function payment(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pay-1',
    plan: { code: 'MONTHLY', name: 'Lexly Pro - Monthly' },
    amountPaise: 49900,
    currency: 'INR',
    status: 'PAID',
    createdAt: '2026-11-20T09:58:00Z',
    paidAt: '2026-11-20T10:00:00Z',
    ...overrides,
  };
}

export const student = { id: 'stu-1', fullName: 'Priya Sharma', email: 'priya@example.com' };

export function adminPayment(overrides: Record<string, unknown> = {}) {
  return {
    user: student,
    payment: payment({ status: 'FAILED', paidAt: null }),
    gateway: 'PHONEPE',
    gatewayOrderId: 'OMO123',
    reviewReason: 'TIMED_OUT',
    reviewResolvedAt: null,
    ...overrides,
  };
}

export function pageOf<T>(content: T[], overrides: { page?: number; totalPages?: number; totalElements?: number } = {}) {
  return {
    content,
    page: overrides.page ?? 0,
    size: 20,
    totalElements: overrides.totalElements ?? content.length,
    totalPages: overrides.totalPages ?? 1,
  };
}

export const plansHandler = (resolver: Resolver = () => json([billingPlan()])) => http.get(`${API}/billing/plans`, resolver);
export const billingMeHandler = (resolver: Resolver) => http.get(`${API}/billing/me`, resolver);
export const paymentsHandler = (resolver: Resolver = () => json(pageOf([payment()]))) =>
  http.get(`${API}/billing/payments`, resolver);
export const checkoutHandler = (resolver: Resolver) => http.post(`${API}/billing/checkout`, resolver);
export const adminPlansHandler = (resolver: Resolver) => http.get(`${API}/superadmin/billing/plans`, resolver);
export const updatePlanHandler = (resolver: Resolver) => http.put(`${API}/superadmin/billing/plans/:code`, resolver);
export const adminSubscriptionsHandler = (resolver: Resolver) => http.get(`${API}/superadmin/billing/subscriptions`, resolver);
export const revokeHandler = (resolver: Resolver) => http.post(`${API}/superadmin/billing/subscriptions/:id/revoke`, resolver);
export const adminPaymentsHandler = (resolver: Resolver) => http.get(`${API}/superadmin/billing/payments`, resolver);
export const resolveHandler = (resolver: Resolver) => http.post(`${API}/superadmin/billing/payments/:id/resolve`, resolver);
