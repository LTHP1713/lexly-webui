import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { formatPaise, listPayments, PAYMENT_STATUSES, resolvePayment, type AdminPaymentRow, type PaymentStatus } from '@/api/billing';
import { errorMessage, hasCode } from '@/api/errors';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { flash } from '@/components/flash';
import { Pagination } from '@/components/Pagination';
import { EmptyState, ErrorState, LoadingState } from '@/components/QueryStates';
import { StatusBadge } from '@/components/StatusBadge';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { formatInstant } from '@/lib/format';
import { queryKeys } from '@/lib/queryClient';
import { PAYMENT_STATUS_LABELS, reviewReasonLong, statusBadge } from '@/pages/billing/billingFormat';
import { StudentCell } from './SubscriptionsTab';
import { SEARCH_MAX, useListFilters } from './useListFilters';
import styles from '@/components/ui.module.css';

function toStatus(value: string | null): PaymentStatus | '' {
  return PAYMENT_STATUSES.find((s) => s === value) ?? '';
}

/**
 * Payments tab (UI spec F8a.7): every payment, searchable by name or email, with a status filter
 * and **Needs review** (flagged and unresolved, `review=1` in the URL). A flagged row says why
 * and gives the gateway's order id to look up in PhonePe; the refund itself is done there, then
 * **Mark resolved** records it (contract §14.4).
 */
export function PaymentsTab() {
  const queryClient = useQueryClient();
  const filters = useListFilters();
  const status = toStatus(filters.params.get('status'));
  const needsReview = filters.params.get('review') === '1';
  // The same key as the Overview's "Payments to review" placard for the first page of the review list.
  const query = { q: filters.q, status, needsReview, page: filters.page };
  const rows = useCachedQuery(queryKeys.billing.adminPayments(query), (signal) =>
    listPayments({ q: filters.q || undefined, status: status || undefined, needsReview, page: filters.page }, signal),
  );
  const data = rows.status === 'success' ? rows.data : rows.status === 'loading' ? rows.staleData : undefined;
  const [resolving, setResolving] = useState<AdminPaymentRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const filtered = !!filters.q || !!status || needsReview;

  async function confirmResolve() {
    if (!resolving) return;
    setBusy(true);
    setResolveError(null);
    try {
      await resolvePayment(resolving.payment.id);
      flash('Marked resolved.');
    } catch (err) {
      // 400: it has no flag (nothing to resolve); 404: it's gone. Either way the list is stale.
      if (!hasCode(err, 'NOT_FOUND') && !hasCode(err, 'VALIDATION_ERROR')) {
        setBusy(false);
        setResolveError(errorMessage(err));
        return;
      }
      flash('This payment changed meanwhile. The list has been refreshed.');
    }
    setBusy(false);
    setResolving(null);
    void queryClient.invalidateQueries({ queryKey: queryKeys.billing.adminAll });
  }

  const clear = (
    <button type="button" className={styles.secondaryButton} onClick={filters.clear}>
      Clear filters
    </button>
  );

  return (
    <>
      <div className={styles.filterBar} role="search" aria-label="Filter payments">
        <div className={`${styles.field} ${styles.fieldGrow}`}>
          <label htmlFor="payments-search" className={styles.label}>
            Search by name or email
          </label>
          <input
            id="payments-search"
            type="search"
            className={styles.input}
            maxLength={SEARCH_MAX}
            value={filters.search}
            onChange={(event) => filters.changeSearch(event.target.value)}
            autoComplete="off"
          />
        </div>
        <div className={styles.field}>
          <label htmlFor="payments-status" className={styles.label}>
            Status
          </label>
          <select
            id="payments-status"
            className={styles.input}
            value={status}
            onChange={(event) => filters.update({ status: event.target.value })}
          >
            <option value="">All statuses</option>
            {PAYMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {PAYMENT_STATUS_LABELS[s].label}
              </option>
            ))}
          </select>
        </div>
        <label className={styles.checkboxField}>
          <input
            type="checkbox"
            checked={needsReview}
            onChange={(event) => filters.update({ review: event.target.checked ? '1' : null })}
          />
          Needs review
        </label>
        {filtered && clear}
      </div>

      {rows.status === 'loading' && !data && <LoadingState label="Loading payments" lines={4} />}
      {rows.status === 'error' && <ErrorState error={rows.error} onRetry={rows.retry} />}
      {data &&
        rows.status !== 'error' &&
        (data.content.length === 0 ? (
          needsReview && !filters.q && !status ? (
            <EmptyState actions={clear}>Nothing to review. Every flagged payment has been resolved.</EmptyState>
          ) : filtered ? (
            <EmptyState actions={clear}>No payments match these filters.</EmptyState>
          ) : (
            <EmptyState>No payments yet.</EmptyState>
          )
        ) : (
          <div aria-busy={rows.status === 'loading'}>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <caption className={styles.visuallyHidden}>Payments, newest first</caption>
                <thead>
                  <tr>
                    <th scope="col">Student</th>
                    <th scope="col">Payment</th>
                    <th scope="col">Status</th>
                    <th scope="col">Review</th>
                    <th scope="col" className={styles.actionsCell}>
                      <span className={styles.visuallyHidden}>Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.content.map((row) => (
                    <PaymentRow
                      key={row.payment.id}
                      row={row}
                      onResolve={() => {
                        setResolveError(null);
                        setResolving(row);
                      }}
                    />
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              label="Payment pages"
              page={data.page}
              totalPages={data.totalPages}
              onChange={(next) => filters.update({}, { page: next })}
            />
          </div>
        ))}

      <ConfirmDialog
        open={resolving !== null}
        title="Mark this payment resolved?"
        confirmLabel={busy ? 'Saving…' : 'Mark resolved'}
        busy={busy}
        onConfirm={() => void confirmResolve()}
        onCancel={() => setResolving(null)}
      >
        <p>
          Do this once you&rsquo;ve checked order {resolving?.gatewayOrderId ?? '—'} in PhonePe and refunded it if money
          was taken. It leaves the Needs review list; nothing else changes.
        </p>
        {resolveError && (
          <p role="alert" className={styles.formError}>
            {resolveError}
          </p>
        )}
      </ConfirmDialog>
    </>
  );
}

function PaymentRow({ row, onResolve }: { row: AdminPaymentRow; onResolve: () => void }) {
  const { payment } = row;
  const badge = statusBadge(PAYMENT_STATUS_LABELS, payment.status);
  const open = row.reviewReason !== null && row.reviewResolvedAt === null;
  return (
    <tr>
      <th scope="row">
        <StudentCell user={row.user} />
      </th>
      <td>
        <span className={styles.cellTitle}>
          {formatPaise(payment.amountPaise)} · {payment.plan?.name ?? '—'}
        </span>
        <span className={styles.cellSub}>{formatInstant(payment.createdAt)}</span>
        {row.gatewayOrderId && (
          <span className={`${styles.cellSub} ${styles.mono}`}>
            Order <span>{row.gatewayOrderId}</span>
          </span>
        )}
      </td>
      <td>
        <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
      </td>
      <td>
        {row.reviewReason === null ? (
          <span className={styles.cellSub}>—</span>
        ) : (
          <>
            <StatusBadge tone={open ? 'warning' : 'neutral'}>{open ? 'Needs review' : 'Resolved'}</StatusBadge>
            <span className={styles.cellSub}>{reviewReasonLong(row.reviewReason)}</span>
            {row.reviewResolvedAt && <span className={styles.cellSub}>Resolved {formatInstant(row.reviewResolvedAt)}</span>}
          </>
        )}
      </td>
      <td className={styles.actionsCell}>
        {open && (
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={onResolve}
            aria-label={`Mark resolved: ${formatPaise(payment.amountPaise)} payment of ${formatInstant(payment.createdAt)}`}
          >
            Mark resolved
          </button>
        )}
      </td>
    </tr>
  );
}
