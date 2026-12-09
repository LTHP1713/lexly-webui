/**
 * Labels and sentences for trial and billing (UI spec F8a). Every status is shown as text; a
 * value this build doesn't know is shown by its humanised name, so a new backend value never
 * breaks a screen.
 */
import { accessStatusAt, passQueuedAfterTrial, type Access, type Subscription } from '@/api/billing';
import type { BadgeTone } from '@/components/StatusBadge';
import { formatDate, formatInstant } from '@/lib/format';
import { timeLeft } from '@/lib/deadline';

const DAY = 24 * 60 * 60 * 1000;

/** `TIMED_OUT` → "Timed out". */
function humanise(code: string): string {
  const words = code.toLowerCase().split('_').filter(Boolean).join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const PAYMENT_STATUS_LABELS: Record<string, { label: string; tone: BadgeTone }> = {
  PAID: { label: 'Paid', tone: 'success' },
  PENDING: { label: 'Pending', tone: 'warning' },
  FAILED: { label: 'Failed', tone: 'danger' },
};

export const SUBSCRIPTION_STATUS_LABELS: Record<string, { label: string; tone: BadgeTone }> = {
  ACTIVE: { label: 'Active', tone: 'success' },
  CANCELLED: { label: 'Revoked', tone: 'danger' },
  EXPIRED: { label: 'Ended', tone: 'neutral' },
};

export function statusBadge(map: Record<string, { label: string; tone: BadgeTone }>, status: string) {
  return map[status] ?? { label: humanise(status), tone: 'neutral' as BadgeTone };
}

export function subscriptionKindLabel(kind: string): string {
  if (kind === 'PASS') return 'One-time pass';
  if (kind === 'AUTO_RENEW') return 'Auto-renew';
  return humanise(kind);
}

export function subscriptionSourceLabel(source: string): string {
  if (source === 'PAYMENT') return 'Paid online';
  if (source === 'MANUAL') return 'Added by Lexly';
  return humanise(source);
}

/** The plan's name; an older `MANUAL` row has none (contract §14.2). */
export function subscriptionPlanName(subscription: Subscription): string {
  return subscription.plan?.name ?? 'Lexly Pro';
}

/** The long form, for the Payments review list (UI spec F8a.7). */
const REVIEW_REASONS: Record<string, { short: string; long: string }> = {
  AMOUNT_MISMATCH: {
    short: 'Amount mismatch',
    long: "PhonePe reported a different amount, so nothing was activated: check the payment and refund it.",
  },
  PAYER_NOT_ELIGIBLE: {
    short: 'Payer not eligible',
    long: 'Paid after the account was converted or removed, so nothing was activated: refund it by hand.',
  },
  REFUNDED: { short: 'Refunded', long: 'Refunded in PhonePe: decide whether to revoke the plan.' },
  TIMED_OUT: {
    short: 'No answer in 72 hours',
    long: 'No answer from PhonePe in 72 hours: check and refund if charged.',
  },
};

export function reviewReasonShort(reason: string): string {
  return REVIEW_REASONS[reason]?.short ?? reason;
}

/** An unknown reason is shown by its raw name (contract §14.4: more may be added). */
export function reviewReasonLong(reason: string): string {
  return REVIEW_REASONS[reason]?.long ?? reason;
}

/** "Payments are final" and the one exception (owner, 2026-11-02; UI spec F8a.5). */
export const REFUND_LINE =
  'Payments are final: there are no refunds, and access ends exactly when the period ends. If money is taken from your account but the payment fails, it is refunded in full.';

/** A failed or unconfirmed payment (UI spec F8b.1): the one case where money comes back. */
export const FAILED_REFUND_LINE = 'If money was taken from your account, it is refunded in full.';

/**
 * `403` on checkout or a payment: the token still says S_STUDENT, but the account was converted to
 * a college student meanwhile (contract §14.2). The next sign-in gives it the college role.
 */
export const CONVERTED_ACCOUNT =
  "This account now belongs to a college, so plans don't apply to it. Please sign out and sign in again.";

/** What a plan unlocks; the rest of Lexly stays free (contract §14.1). */
export const PRO_FEATURES = ['The AI tutor, 10 questions a day', 'Vocab: legal terms A to Z', 'Maxims: legal principles A to Z'];
export const FREE_FEATURES = 'Bare acts, case laws and library notes stay free.';

export type BannerKind = 'trial' | 'queued' | 'ending' | 'expired';

export interface BannerMessage {
  kind: BannerKind;
  text: string;
  /** Whether to offer "See plans". */
  plans: boolean;
}

/**
 * The access banner's sentence (UI spec F8a.3), or null when there is nothing to say: a plan with
 * more than 3 days left. With no auto-renew in F8a, every plan ends, so its last 3 days are flagged.
 */
export function bannerMessage(access: Access, now: number): BannerMessage | null {
  const status = accessStatusAt(access, now);
  if (status === 'NONE') return null;
  if (passQueuedAfterTrial(access, now)) {
    return {
      kind: 'queued',
      text: `Your free trial runs until ${formatInstant(access.trialEndsAt)}. Your plan starts then and runs until ${formatDate(access.paidUntil)}.`,
      plans: false,
    };
  }
  if (status === 'TRIAL') {
    const left = timeLeft(access.trialEndsAt, now);
    return {
      kind: 'trial',
      text: `Your free trial ends ${left?.text ?? 'soon'} (${formatInstant(access.trialEndsAt)}).`,
      plans: true,
    };
  }
  if (status === 'PAID') {
    const ends = access.paidUntil ? new Date(access.paidUntil).getTime() : NaN;
    if (!(ends - now <= 3 * DAY)) return null;
    const left = timeLeft(access.paidUntil, now);
    return {
      kind: 'ending',
      text: `Your plan ends ${left?.text ?? 'soon'} (${formatInstant(access.paidUntil)}). A new pass starts when it ends.`,
      plans: true,
    };
  }
  return { kind: 'expired', text: expiredSentence(access), plans: true };
}

/** "Your trial has ended." or, after a plan, "Your plan has ended." */
export function expiredSentence(access: Access): string {
  return access.paidUntil ? 'Your plan has ended.' : 'Your trial has ended.';
}

/**
 * When a pass bought now starts (contract §14.2): when current access ends, so a pass bought in
 * the trial loses no trial days. Null when it starts straight away.
 */
export function passStartsAt(access: Access, now: number): { at: string; after: 'trial' | 'plan' } | null {
  const trial = access.trialEndsAt ? new Date(access.trialEndsAt).getTime() : NaN;
  const paid = access.paidUntil ? new Date(access.paidUntil).getTime() : NaN;
  if (paid > now && !(trial > paid)) return { at: access.paidUntil!, after: 'plan' };
  if (trial > now) return { at: access.trialEndsAt!, after: 'trial' };
  return null;
}
