import { Link, useSearchParams } from 'react-router-dom';
import {
  accessStatusAt,
  formatPaise,
  getBillingMe,
  getPayments,
  passQueuedAfterTrial,
  type Access,
  type Subscription,
} from '@/api/billing';
import { serverClockOffset } from '@/auth/session-store';
import { EmptyState, ErrorState, LoadingState } from '@/components/QueryStates';
import { Pagination } from '@/components/Pagination';
import { StatusBadge } from '@/components/StatusBadge';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { useNow } from '@/lib/deadline';
import { formatDate, formatInstant } from '@/lib/format';
import { queryKeys } from '@/lib/queryClient';
import { pageFromParam } from '@/lib/urlParams';
import {
  PAYMENT_STATUS_LABELS,
  REFUND_LINE,
  statusBadge,
  subscriptionKindLabel,
  subscriptionPlanName,
  subscriptionSourceLabel,
  SUBSCRIPTION_STATUS_LABELS,
} from './billingFormat';
import styles from './Billing.module.css';
import ui from '@/components/ui.module.css';

/**
 * `/billing` (UI spec F8a.6), S_STUDENT: **Plan & billing**. Access and the current plan come
 * fresh from `GET /billing/me`, payments from `GET /billing/payments` (newest first; the page is
 * 1-based in the URL). No auto-renew in F8a, so there is no Cancel action.
 */
export function BillingPage() {
  const [params, setParams] = useSearchParams();
  const page = pageFromParam(params.get('page'));
  const me = useCachedQuery(queryKeys.billing.me, (signal) => getBillingMe(signal));
  const payments = useCachedQuery(queryKeys.billing.payments(page), (signal) => getPayments(page, signal));
  const paymentData = payments.status === 'success' ? payments.data : payments.status === 'loading' ? payments.staleData : undefined;

  return (
    <>
      <p className={ui.eyebrow}>Account</p>
      <h1 className={ui.title}>Plan &amp; billing</h1>

      <section className={styles.section} aria-labelledby="billing-access" aria-busy={me.status === 'loading'}>
        <h2 id="billing-access" className={styles.sectionTitle}>
          Your access
        </h2>
        {me.status === 'loading' && <LoadingState label="Loading your plan" lines={3} />}
        {me.status === 'error' && <ErrorState error={me.error} onRetry={me.retry} />}
        {me.status === 'success' && (
          <>
            <AccessSummary access={me.data.access} />
            <h3 className={styles.sectionTitle}>Your plan</h3>
            {me.data.subscription ? (
              <SubscriptionSummary subscription={me.data.subscription} />
            ) : (
              <p className={ui.hint}>No plan yet.</p>
            )}
          </>
        )}
        <p>
          <Link to="/plans" className={ui.secondaryButton}>
            See plans
          </Link>
        </p>
      </section>

      <section className={styles.section} aria-labelledby="billing-payments">
        <h2 id="billing-payments" className={styles.sectionTitle}>
          Payments
        </h2>
        {payments.status === 'loading' && !paymentData && <LoadingState label="Loading your payments" lines={3} />}
        {payments.status === 'error' && <ErrorState error={payments.error} onRetry={payments.retry} />}
        {paymentData &&
          payments.status !== 'error' &&
          (paymentData.content.length === 0 ? (
            <EmptyState>No payments yet.</EmptyState>
          ) : (
            <div aria-busy={payments.status === 'loading'}>
              <div className={ui.tableWrap}>
                <table className={ui.table}>
                  <caption className={ui.visuallyHidden}>Your payments, newest first</caption>
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Plan</th>
                      <th scope="col">Amount</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paymentData.content.map((payment) => {
                      const badge = statusBadge(PAYMENT_STATUS_LABELS, payment.status);
                      return (
                        <tr key={payment.id}>
                          <td>{formatInstant(payment.createdAt)}</td>
                          <td>{payment.plan?.name ?? '—'}</td>
                          <td>{formatPaise(payment.amountPaise)}</td>
                          <td>
                            <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pagination
                label="Payment pages"
                page={paymentData.page}
                totalPages={paymentData.totalPages}
                onChange={(next) => setParams(next > 0 ? { page: String(next + 1) } : {})}
              />
            </div>
          ))}
        <p className={styles.small}>{REFUND_LINE}</p>
      </section>
    </>
  );
}

function AccessSummary({ access }: { access: Access }) {
  const now = useNow(serverClockOffset(), access.accessUntil);
  const status = accessStatusAt(access, now);
  if (status === 'NONE') return <p className={ui.hint}>Lexly Pro is for personal accounts. Your college gives you access.</p>;
  const queued = passQueuedAfterTrial(access, now);
  return (
    <dl className={ui.detailList}>
      <dt>Status</dt>
      <dd>
        {status === 'EXPIRED' ? (
          <StatusBadge tone="danger">No active plan</StatusBadge>
        ) : (
          <StatusBadge tone="success">{status === 'TRIAL' || queued ? 'Free trial' : 'Lexly Pro'}</StatusBadge>
        )}
      </dd>
      {access.trialEndsAt && (
        <>
          <dt>{time(access.trialEndsAt) > now ? 'Trial ends' : 'Trial ended'}</dt>
          <dd>{formatInstant(access.trialEndsAt)}</dd>
        </>
      )}
      {access.paidUntil && (
        <>
          <dt>{time(access.paidUntil) > now ? 'Plan runs until' : 'Plan ended'}</dt>
          <dd>{formatInstant(access.paidUntil)}</dd>
        </>
      )}
    </dl>
  );
}

function time(iso: string): number {
  return new Date(iso).getTime();
}

function SubscriptionSummary({ subscription }: { subscription: Subscription }) {
  const now = useNow();
  const badge = statusBadge(SUBSCRIPTION_STATUS_LABELS, subscription.status);
  const upcoming = time(subscription.startsAt) > now;
  return (
    <dl className={ui.detailList}>
      <dt>Plan</dt>
      <dd>{subscriptionPlanName(subscription)}</dd>
      {subscription.plan && (
        <>
          <dt>Kind</dt>
          <dd>
            {subscriptionKindLabel(subscription.kind)} · {subscriptionSourceLabel(subscription.source)}
          </dd>
        </>
      )}
      <dt>Status</dt>
      <dd>
        <StatusBadge tone={upcoming ? 'info' : badge.tone}>{upcoming ? 'Starts later' : badge.label}</StatusBadge>
      </dd>
      <dt>{upcoming ? 'Starts' : 'Started'}</dt>
      <dd>{formatDate(subscription.startsAt)}</dd>
      <dt>Ends</dt>
      <dd>{formatInstant(subscription.endsAt)}</dd>
    </dl>
  );
}
