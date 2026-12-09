/**
 * Trial and billing (contract §14, UI spec F8a). Amounts are integer paise (`formatPaise` shows
 * them as rupees). Every response is `no-store` on the server. There is no grant call: SUPERADMINs
 * don't grant access to S_STUDENTs (removed 2026-11-02), and auto-renew isn't offered in F8a
 * (owner, 2026-12-09), so `cancelSubscription` has no caller yet; the mappers still read
 * `AUTO_RENEW` rows so an older one never breaks a screen.
 */
import { apiClient } from '@/api/client';
import type { Page } from '@/api/content';
import { listParams } from '@/api/notes';

// ---------- Access (contract §14.1, also on `GET /users/me`) ----------

export type AccessStatus = 'TRIAL' | 'PAID' | 'EXPIRED' | 'NONE';

export interface Access {
  /** `NONE` for every role except S_STUDENT, and for a backend before P8a. */
  status: AccessStatus;
  trialEndsAt: string | null;
  paidUntil: string | null;
  /** `max(trialEndsAt, paidUntil)`: gated features work until then. */
  accessUntil: string | null;
}

export interface AccessDto {
  status?: string | null;
  trialEndsAt?: string | null;
  paidUntil?: string | null;
  accessUntil?: string | null;
}

export const NO_ACCESS_INFO: Access = { status: 'NONE', trialEndsAt: null, paidUntil: null, accessUntil: null };

const ACCESS_STATUSES: readonly AccessStatus[] = ['TRIAL', 'PAID', 'EXPIRED', 'NONE'];

/** A missing `access` (any backend before P8a) or an unknown status is `NONE`: no banner, no gate. */
export function toAccess(dto: AccessDto | null | undefined): Access {
  const status = ACCESS_STATUSES.find((s) => s === dto?.status);
  if (!dto || !status || status === 'NONE') return NO_ACCESS_INFO;
  return {
    status,
    trialEndsAt: dto.trialEndsAt || null,
    paidUntil: dto.paidUntil || null,
    accessUntil: dto.accessUntil || null,
  };
}

function time(iso: string | null): number {
  const value = iso ? new Date(iso).getTime() : NaN;
  return Number.isNaN(value) ? NaN : value;
}

/**
 * The status as of `now`. The session's copy is read at sign-in, so a trial that ends while the
 * tab is open would still say `TRIAL`; the dates decide instead, the same way the server does
 * (`PAID` while `paidUntil` is ahead, else `TRIAL` while `trialEndsAt` is, else `EXPIRED`).
 */
export function accessStatusAt(access: Access, now: number): AccessStatus {
  if (access.status === 'NONE') return 'NONE';
  if (time(access.paidUntil) > now) return 'PAID';
  if (time(access.trialEndsAt) > now) return 'TRIAL';
  return 'EXPIRED';
}

/**
 * A pass bought during the trial is queued: it starts when the trial ends (contract §14.2). The
 * server already says `PAID` then, because `paidUntil` is in the future.
 */
export function passQueuedAfterTrial(access: Access, now: number): boolean {
  return accessStatusAt(access, now) === 'PAID' && time(access.trialEndsAt) > now;
}

// ---------- Plans, subscriptions, payments ----------

export interface PlanRef {
  code: string;
  name: string;
}

export interface BillingPlan {
  code: string;
  name: string;
  periodMonths: number;
  /** Null only on an unpriced plan, which students never see. */
  pricePaise: number | null;
  currency: string;
  autoRenewAvailable: boolean;
}

export interface AdminBillingPlan extends BillingPlan {
  active: boolean;
}

export type SubscriptionKind = 'PASS' | 'AUTO_RENEW';
export type SubscriptionSource = 'PAYMENT' | 'MANUAL';
export type SubscriptionStatus = 'ACTIVE' | 'CANCELLED' | 'EXPIRED';
export const SUBSCRIPTION_STATUSES: readonly SubscriptionStatus[] = ['ACTIVE', 'CANCELLED', 'EXPIRED'];

export interface Subscription {
  id: string;
  /** Null only on an older `MANUAL` row (grants were removed on 2026-11-02): show the dates only. */
  plan: PlanRef | null;
  /** Kept as sent; an unknown value is shown by its name. */
  kind: string;
  source: string;
  status: string;
  startsAt: string;
  endsAt: string;
  cancelAtPeriodEnd: boolean;
}

export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED';
export const PAYMENT_STATUSES: readonly PaymentStatus[] = ['PENDING', 'PAID', 'FAILED'];

export interface Payment {
  id: string;
  plan: PlanRef | null;
  amountPaise: number;
  currency: string;
  status: string;
  createdAt: string;
  paidAt: string | null;
}

export interface BillingMe {
  access: Access;
  subscription: Subscription | null;
}

interface PlanRefDto {
  code?: string | null;
  name?: string | null;
}

interface BillingPlanDto {
  code: string;
  name?: string | null;
  periodMonths?: number | null;
  pricePaise?: number | null;
  currency?: string | null;
  autoRenewAvailable?: boolean | null;
  active?: boolean | null;
}

interface SubscriptionDto {
  id: string;
  plan?: PlanRefDto | null;
  kind?: string | null;
  source?: string | null;
  status?: string | null;
  startsAt: string;
  endsAt: string;
  cancelAtPeriodEnd?: boolean | null;
}

interface PaymentDto {
  id: string;
  plan?: PlanRefDto | null;
  amountPaise?: number | null;
  currency?: string | null;
  status?: string | null;
  createdAt: string;
  paidAt?: string | null;
}

function toPlanRef(dto: PlanRefDto | null | undefined): PlanRef | null {
  if (!dto?.code) return null;
  return { code: dto.code, name: dto.name?.trim() || dto.code };
}

function toBillingPlan(dto: BillingPlanDto): BillingPlan {
  return {
    code: dto.code,
    name: dto.name?.trim() || dto.code,
    periodMonths: dto.periodMonths ?? 0,
    pricePaise: typeof dto.pricePaise === 'number' ? dto.pricePaise : null,
    currency: dto.currency || 'INR',
    autoRenewAvailable: dto.autoRenewAvailable === true,
  };
}

function toAdminBillingPlan(dto: BillingPlanDto): AdminBillingPlan {
  return { ...toBillingPlan(dto), active: dto.active === true };
}

export function toSubscription(dto: SubscriptionDto): Subscription {
  return {
    id: dto.id,
    plan: toPlanRef(dto.plan),
    kind: dto.kind || 'PASS',
    source: dto.source || 'PAYMENT',
    status: dto.status || 'ACTIVE',
    startsAt: dto.startsAt,
    endsAt: dto.endsAt,
    cancelAtPeriodEnd: dto.cancelAtPeriodEnd === true,
  };
}

export function toPayment(dto: PaymentDto): Payment {
  return {
    id: dto.id,
    plan: toPlanRef(dto.plan),
    amountPaise: dto.amountPaise ?? 0,
    currency: dto.currency || 'INR',
    status: dto.status || 'PENDING',
    createdAt: dto.createdAt,
    paidAt: dto.paidAt || null,
  };
}

async function mapPage<D, T>(promise: Promise<Page<D>>, map: (dto: D) => T): Promise<Page<T>> {
  const page = await promise;
  return { ...page, content: (page.content ?? []).map(map) };
}

export const BILLING_PAGE_SIZE = 20;

// ---------- S_STUDENT (§14.2) ----------

/** Active, priced plans, shortest period first (the server's order). */
export async function getPlans(signal?: AbortSignal): Promise<BillingPlan[]> {
  const plans = await apiClient.get<BillingPlanDto[] | null>('/billing/plans', { signal });
  return (plans ?? []).map(toBillingPlan);
}

export async function getBillingMe(signal?: AbortSignal): Promise<BillingMe> {
  const dto = await apiClient.get<{ access?: AccessDto | null; subscription?: SubscriptionDto | null }>('/billing/me', {
    signal,
  });
  return { access: toAccess(dto.access), subscription: dto.subscription ? toSubscription(dto.subscription) : null };
}

/** Newest first. */
export function getPayments(page: number, signal?: AbortSignal): Promise<Page<Payment>> {
  const params = listParams({ page, size: BILLING_PAGE_SIZE });
  return mapPage(apiClient.get<Page<PaymentDto>>(`/billing/payments?${params}`, { signal }), toPayment);
}

export async function getPayment(id: string, signal?: AbortSignal): Promise<Payment> {
  return toPayment(await apiClient.get<PaymentDto>(`/billing/payments/${encodeURIComponent(id)}`, { signal }));
}

export interface CheckoutResult {
  paymentId: string;
  gateway: string;
  /** Gateway-specific; with PhonePe `{ redirectUrl }` (Step 5 opens it). */
  checkout: Record<string, unknown>;
}

/**
 * `503 PAYMENTS_UNAVAILABLE` while no gateway is configured; `409 PLAN_NOT_AVAILABLE`,
 * `429 RATE_LIMITED` (10 an hour). Always a one-off pass in F8a.
 */
export async function checkout(planCode: string): Promise<CheckoutResult> {
  const result = await apiClient.post<CheckoutResult>('/billing/checkout', { planCode, autoRenew: false });
  return { ...result, checkout: result.checkout ?? {} };
}

// ---------- SUPERADMIN (§14.4) ----------

export async function getAdminPlans(signal?: AbortSignal): Promise<AdminBillingPlan[]> {
  const plans = await apiClient.get<BillingPlanDto[] | null>('/superadmin/billing/plans', { signal });
  return (plans ?? []).map(toAdminBillingPlan);
}

export interface PlanUpdate {
  name: string;
  /** At least 100 (₹1, PhonePe's minimum); null only while the plan is inactive. */
  pricePaise: number | null;
  active: boolean;
  autoRenewAvailable: boolean;
}

/** Mirrors `PlanUpdateRequest` (`@Size(max = 100)`, `@Min(100)`). */
export const PLAN_LIMITS = { name: 100, minPricePaise: 100 } as const;

export async function updatePlan(code: string, update: PlanUpdate): Promise<AdminBillingPlan> {
  return toAdminBillingPlan(
    await apiClient.put<BillingPlanDto>(`/superadmin/billing/plans/${encodeURIComponent(code)}`, {
      ...update,
      name: update.name.trim(),
    }),
  );
}

export interface UserRef {
  id: string;
  fullName: string | null;
  email: string;
}

interface UserRefDto {
  id: string;
  fullName?: string | null;
  email?: string | null;
}

function toUserRef(dto: UserRefDto | null | undefined): UserRef | null {
  return dto ? { id: dto.id, fullName: dto.fullName?.trim() || null, email: dto.email ?? '' } : null;
}

export interface AdminSubscriptionRow {
  /** Null only if the server ever leaves it out; shown as "Removed user". */
  user: UserRef | null;
  subscription: Subscription;
}

export interface AdminSubscriptionsQuery {
  q?: string;
  status?: SubscriptionStatus;
  /** 0-based. */
  page: number;
}

export function listSubscriptions(query: AdminSubscriptionsQuery, signal?: AbortSignal) {
  const params = listParams({ q: query.q, status: query.status, page: query.page, size: BILLING_PAGE_SIZE });
  return mapPage(
    apiClient.get<Page<{ user?: UserRefDto | null; subscription: SubscriptionDto }>>(
      `/superadmin/billing/subscriptions?${params}`,
      { signal },
    ),
    (row): AdminSubscriptionRow => ({ user: toUserRef(row.user), subscription: toSubscription(row.subscription) }),
  );
}

/** Takes effect within the 15-minute access-token TTL. Revoking a row that isn't ACTIVE changes nothing. */
export async function revokeSubscription(id: string): Promise<Subscription> {
  return toSubscription(
    await apiClient.post<SubscriptionDto>(`/superadmin/billing/subscriptions/${encodeURIComponent(id)}/revoke`),
  );
}

/** Why a payment needs a look (contract §14.4). More may be added: show an unknown one by its name. */
export type ReviewReason = 'AMOUNT_MISMATCH' | 'PAYER_NOT_ELIGIBLE' | 'REFUNDED' | 'TIMED_OUT';

export interface AdminPaymentRow {
  /** Null once the user was removed. */
  user: UserRef | null;
  payment: Payment;
  gateway: string;
  gatewayOrderId: string | null;
  reviewReason: string | null;
  reviewResolvedAt: string | null;
}

interface AdminPaymentDto {
  user?: UserRefDto | null;
  payment: PaymentDto;
  gateway?: string | null;
  gatewayOrderId?: string | null;
  reviewReason?: string | null;
  reviewResolvedAt?: string | null;
}

function toAdminPaymentRow(dto: AdminPaymentDto): AdminPaymentRow {
  return {
    user: toUserRef(dto.user),
    payment: toPayment(dto.payment),
    gateway: dto.gateway ?? '',
    gatewayOrderId: dto.gatewayOrderId || null,
    reviewReason: dto.reviewReason || null,
    reviewResolvedAt: dto.reviewResolvedAt || null,
  };
}

export interface AdminPaymentsQuery {
  q?: string;
  status?: PaymentStatus;
  /** Flagged and not yet resolved. */
  needsReview?: boolean;
  /** 0-based. */
  page: number;
}

export function listPayments(query: AdminPaymentsQuery, signal?: AbortSignal) {
  const params = listParams({
    q: query.q,
    status: query.status,
    needsReview: query.needsReview ? 'true' : undefined,
    page: query.page,
    size: BILLING_PAGE_SIZE,
  });
  return mapPage(apiClient.get<Page<AdminPaymentDto>>(`/superadmin/billing/payments?${params}`, { signal }), toAdminPaymentRow);
}

/** Idempotent; `400` for a payment with no flag. */
export async function resolvePayment(id: string): Promise<AdminPaymentRow> {
  return toAdminPaymentRow(
    await apiClient.post<AdminPaymentDto>(`/superadmin/billing/payments/${encodeURIComponent(id)}/resolve`),
  );
}

// ---------- Formats ----------

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });

/** `49900` → `₹499`, `49950` → `₹499.50` (plan §3.6 "Money"). */
export function formatPaise(paise: number): string {
  const formatted = rupees.format(paise / 100);
  return paise % 100 === 0 ? formatted.replace(/\.00$/, '') : formatted;
}

/** `1` → "1 month", `12` → "12 months". */
export function formatPeriod(months: number): string {
  return months === 1 ? '1 month' : `${months} months`;
}

/** `"499"` / `"499.5"` / `"₹1,299.00"` → paise; null when blank; NaN when unreadable. */
export function rupeesToPaise(value: string): number | null {
  const cleaned = value.replace(/[₹,\s]/g, '');
  if (!cleaned) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return NaN;
  const [whole, fraction = ''] = cleaned.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

/** The price field's text for a stored price: `49900` → "499", `49950` → "499.50". */
export function paiseToRupees(paise: number | null): string {
  if (paise === null) return '';
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}
