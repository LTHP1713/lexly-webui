import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { listSubscriptions, revokeSubscription, SUBSCRIPTION_STATUSES, type AdminSubscriptionRow, type SubscriptionStatus } from '@/api/billing';
import { errorMessage, hasCode } from '@/api/errors';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { flash } from '@/components/flash';
import { Pagination } from '@/components/Pagination';
import { EmptyState, ErrorState, LoadingState } from '@/components/QueryStates';
import { StatusBadge } from '@/components/StatusBadge';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { formatDate } from '@/lib/format';
import { queryKeys } from '@/lib/queryClient';
import {
  statusBadge,
  subscriptionKindLabel,
  subscriptionPlanName,
  subscriptionSourceLabel,
  SUBSCRIPTION_STATUS_LABELS,
} from '@/pages/billing/billingFormat';
import { SEARCH_MAX, useListFilters } from './useListFilters';
import styles from '@/components/ui.module.css';

function toStatus(value: string | null): SubscriptionStatus | '' {
  return SUBSCRIPTION_STATUSES.find((s) => s === value) ?? '';
}

/** "Priya Sharma" with the email below; a removed user has neither. */
export function StudentCell({ user }: { user: AdminSubscriptionRow['user'] }) {
  if (!user) return <span className={styles.cellSub}>Removed user</span>;
  return (
    <>
      <span className={styles.cellTitle}>{user.fullName ?? user.email}</span>
      {user.fullName && <span className={styles.cellSub}>{user.email}</span>}
    </>
  );
}

/**
 * Subscriptions tab (UI spec F8a.7): every student's passes, searchable by name or email and
 * filtered by status. **Revoke** is the only action; it reaches the student within 15 minutes.
 */
export function SubscriptionsTab() {
  const queryClient = useQueryClient();
  const filters = useListFilters();
  const status = toStatus(filters.params.get('status'));
  const query = { q: filters.q, status, page: filters.page };
  const rows = useCachedQuery(queryKeys.billing.adminSubscriptions(query), (signal) =>
    listSubscriptions({ q: filters.q || undefined, status: status || undefined, page: filters.page }, signal),
  );
  const data = rows.status === 'success' ? rows.data : rows.status === 'loading' ? rows.staleData : undefined;
  const [revoking, setRevoking] = useState<AdminSubscriptionRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const filtered = !!filters.q || !!status;

  async function confirmRevoke() {
    if (!revoking) return;
    setBusy(true);
    setRevokeError(null);
    try {
      await revokeSubscription(revoking.subscription.id);
      flash('Plan revoked. It takes effect within 15 minutes.');
    } catch (err) {
      if (!hasCode(err, 'NOT_FOUND')) {
        setBusy(false);
        setRevokeError(errorMessage(err));
        return;
      }
      flash('This subscription no longer exists. The list has been refreshed.');
    }
    setBusy(false);
    setRevoking(null);
    void queryClient.invalidateQueries({ queryKey: queryKeys.billing.adminAll });
  }

  const clear = (
    <button type="button" className={styles.secondaryButton} onClick={filters.clear}>
      Clear filters
    </button>
  );

  return (
    <>
      <div className={styles.filterBar} role="search" aria-label="Filter subscriptions">
        <div className={`${styles.field} ${styles.fieldGrow}`}>
          <label htmlFor="subscriptions-search" className={styles.label}>
            Search by name or email
          </label>
          <input
            id="subscriptions-search"
            type="search"
            className={styles.input}
            maxLength={SEARCH_MAX}
            value={filters.search}
            onChange={(event) => filters.changeSearch(event.target.value)}
            autoComplete="off"
          />
        </div>
        <div className={styles.field}>
          <label htmlFor="subscriptions-status" className={styles.label}>
            Status
          </label>
          <select
            id="subscriptions-status"
            className={styles.input}
            value={status}
            onChange={(event) => filters.update({ status: event.target.value })}
          >
            <option value="">All statuses</option>
            {SUBSCRIPTION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {SUBSCRIPTION_STATUS_LABELS[s].label}
              </option>
            ))}
          </select>
        </div>
        {filtered && clear}
      </div>

      {rows.status === 'loading' && !data && <LoadingState label="Loading subscriptions" lines={4} />}
      {rows.status === 'error' && <ErrorState error={rows.error} onRetry={rows.retry} />}
      {data &&
        rows.status !== 'error' &&
        (data.content.length === 0 ? (
          filtered ? (
            <EmptyState actions={clear}>No subscriptions match these filters.</EmptyState>
          ) : (
            <EmptyState>No subscriptions yet. They appear here once a student buys a plan.</EmptyState>
          )
        ) : (
          <div aria-busy={rows.status === 'loading'}>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <caption className={styles.visuallyHidden}>Subscriptions</caption>
                <thead>
                  <tr>
                    <th scope="col">Student</th>
                    <th scope="col">Plan</th>
                    <th scope="col">Period</th>
                    <th scope="col">Status</th>
                    <th scope="col" className={styles.actionsCell}>
                      <span className={styles.visuallyHidden}>Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.content.map((row) => {
                    const { subscription } = row;
                    const badge = statusBadge(SUBSCRIPTION_STATUS_LABELS, subscription.status);
                    return (
                      <tr key={subscription.id}>
                        <th scope="row">
                          <StudentCell user={row.user} />
                        </th>
                        <td>
                          <span className={styles.cellTitle}>{subscriptionPlanName(subscription)}</span>
                          <span className={styles.cellSub}>
                            {subscriptionKindLabel(subscription.kind)} · {subscriptionSourceLabel(subscription.source)}
                          </span>
                        </td>
                        <td>
                          {formatDate(subscription.startsAt)} – {formatDate(subscription.endsAt)}
                        </td>
                        <td>
                          <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                        </td>
                        <td className={styles.actionsCell}>
                          {subscription.status === 'ACTIVE' && (
                            <button
                              type="button"
                              className={styles.dangerButton}
                              onClick={() => {
                                setRevokeError(null);
                                setRevoking(row);
                              }}
                              aria-label={`Revoke the plan of ${row.user?.fullName ?? row.user?.email ?? 'a removed user'}`}
                            >
                              Revoke
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              label="Subscription pages"
              page={data.page}
              totalPages={data.totalPages}
              onChange={(next) => filters.update({}, { page: next })}
            />
          </div>
        ))}

      <ConfirmDialog
        open={revoking !== null}
        title="Revoke this plan?"
        confirmLabel={busy ? 'Revoking…' : 'Revoke plan'}
        destructive
        busy={busy}
        onConfirm={() => void confirmRevoke()}
        onCancel={() => setRevoking(null)}
      >
        <p>
          {revoking?.user?.fullName ?? revoking?.user?.email ?? 'This student'} loses the tutor, Vocab and Maxims
          within 15 minutes, unless another plan or their trial still covers them. No money is refunded by this; refund
          in PhonePe&rsquo;s dashboard if needed.
        </p>
        {revokeError && (
          <p role="alert" className={styles.formError}>
            {revokeError}
          </p>
        )}
      </ConfirmDialog>
    </>
  );
}
