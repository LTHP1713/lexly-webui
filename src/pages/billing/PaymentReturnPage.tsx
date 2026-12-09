import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { formatPaise, passQueuedAfterTrial, type Payment } from '@/api/billing';
import { useAuth } from '@/auth/AuthContext';
import { useStudentAccess, type StudentAccess } from '@/components/billing/useStudentAccess';
import { AlertIcon, CheckIcon, ClockIcon } from '@/components/icons/Icons';
import { supportEmail } from '@/config/support';
import { formatInstant } from '@/lib/format';
import { queryKeys } from '@/lib/queryClient';
import { CONVERTED_ACCOUNT, FAILED_REFUND_LINE } from './billingFormat';
import { usePaymentPoll, type PaymentPoll } from './usePaymentPoll';
import styles from './Billing.module.css';
import ui from '@/components/ui.module.css';

/** "Lexly Pro - Monthly · ₹499" (the plan can be missing on an odd row). */
function paymentLine(payment: Payment): string {
  return `${payment.plan?.name ?? 'Lexly Pro'} · ${formatPaise(payment.amountPaise)}`;
}

/** Where the student stands once the new token is in. */
function accessLine(student: StudentAccess | null): string {
  if (!student?.access.paidUntil) return 'Your plan is active.';
  const { access } = student;
  return passQueuedAfterTrial(access, student.now)
    ? `Your free trial runs until ${formatInstant(access.trialEndsAt)}. Your plan starts then and runs until ${formatInstant(access.paidUntil)}.`
    : `You have Lexly Pro until ${formatInstant(access.paidUntil)}.`;
}

/** "Questions about a payment? Write to …", or nothing while no address is set (`config/support.ts`). */
function SupportLine() {
  if (!supportEmail) return null;
  return (
    <p className={styles.small}>
      Questions about a payment? Write to <a href={`mailto:${supportEmail}`}>{supportEmail}</a> with the date and
      amount.
    </p>
  );
}

const HEADINGS: Record<PaymentPoll['kind'], string> = {
  checking: 'Confirming your payment',
  paid: 'Payment received',
  failed: "Your payment didn't go through",
  stopped: 'Your payment is still being confirmed',
  notFound: 'Payment not found',
  forbidden: "Plans don't apply to this account",
};

type Refresh = 'running' | 'done' | 'failed';

/** PhonePe can still report a success after a failure (contract §14.3); the page keeps listening. */
const LATE_SUCCESS =
  'If PhonePe confirms the payment later, your plan starts on its own and this page updates. Check Plan & billing before paying again.';

/**
 * `/billing/return?paymentId=` (UI spec F8b.1), S_STUDENT: where PhonePe sends the student back
 * after checkout. It polls the payment (`usePaymentPoll`), never trusting the query string beyond
 * the id, and on `PAID` refreshes the token and `/users/me` (`refreshAccess`) so the tutor, Vocab
 * and Maxims open at once. The page is a full reload after the gateway, so the session comes back
 * through the usual cookie refresh; a signed-out student signs in and returns here.
 */
export function PaymentReturnPage() {
  const [params] = useSearchParams();
  const paymentId = params.get('paymentId');
  // Keyed on the id, so another payment starts from "Confirming" with no state left over.
  return <PaymentReturn key={paymentId ?? ''} paymentId={paymentId} />;
}

function PaymentReturn({ paymentId }: { paymentId: string | null }) {
  const { poll, checkAgain } = usePaymentPoll(paymentId);
  const { refreshAccess } = useAuth();
  const queryClient = useQueryClient();
  const student = useStudentAccess();
  const [refresh, setRefresh] = useState<Refresh>('running');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const paid = poll.kind === 'paid';

  useEffect(() => {
    if (!paid) return;
    let live = true;
    void queryClient.invalidateQueries({ queryKey: queryKeys.billing.all });
    refreshAccess().then(
      (user) => {
        // Null: the session ended and the guards take over.
        if (live && user) setRefresh('done');
      },
      () => {
        if (live) setRefresh('failed');
      },
    );
    return () => {
      live = false;
    };
  }, [paid, queryClient, refreshAccess]);

  // An outcome replaces the "Confirming" view: move focus to its heading so it is read out.
  const settled = poll.kind !== 'checking';
  useEffect(() => {
    if (settled) headingRef.current?.focus();
  }, [settled, poll.kind]);

  const Icon = poll.kind === 'paid' ? CheckIcon : poll.kind === 'checking' || poll.kind === 'stopped' ? ClockIcon : AlertIcon;
  const tone =
    poll.kind === 'paid'
      ? styles.resultPaid
      : poll.kind === 'failed' || poll.kind === 'forbidden' || poll.kind === 'notFound'
        ? styles.resultFailed
        : '';

  return (
    <>
      <p className={ui.eyebrow}>Lexly Pro</p>
      {/* No aria-busy here: it would hold back the live region's updates while checks go on. */}
      <section className={`${styles.result} ${tone}`} aria-labelledby="return-title">
        <span className={styles.resultIcon} aria-hidden="true">
          <Icon size={24} />
        </span>
        <h1 id="return-title" ref={headingRef} tabIndex={-1} className={`${ui.title} ${styles.resultTitle}`}>
          {HEADINGS[poll.kind]}
        </h1>
        <div aria-live="polite" className={styles.resultBody}>
          <ResultBody poll={poll} refresh={refresh} student={student} onCheckAgain={checkAgain} />
        </div>
      </section>
    </>
  );
}

function ResultBody({
  poll,
  refresh,
  student,
  onCheckAgain,
}: {
  poll: PaymentPoll;
  refresh: Refresh;
  /** Updated by `refreshAccess` once the payment is `PAID`. */
  student: StudentAccess | null;
  onCheckAgain: () => void;
}) {
  switch (poll.kind) {
    case 'checking':
      return (
        <>
          {poll.payment && <p className={styles.resultFact}>{paymentLine(poll.payment)}</p>}
          <p>
            {poll.slow
              ? "PhonePe hasn't confirmed it yet. This can take a few minutes. You can leave this page: your plan starts as soon as the payment is confirmed, and it shows in Plan & billing."
              : 'Waiting for PhonePe to confirm it. This usually takes a few seconds.'}
          </p>
          {poll.trouble && <p className={ui.hint}>We&rsquo;re having trouble reaching Lexly. Still trying&hellip;</p>}
          {poll.slow && (
            <div className={styles.resultActions}>
              <Link to="/billing" className={ui.secondaryButton}>
                Plan &amp; billing
              </Link>
            </div>
          )}
        </>
      );
    case 'paid':
      return (
        <>
          <p className={styles.resultFact}>
            {paymentLine(poll.payment)}
            {poll.payment.paidAt && <> · paid {formatInstant(poll.payment.paidAt)}</>}
          </p>
          <p>
            {refresh === 'running'
              ? 'Updating your access…'
              : refresh === 'failed'
                ? "Your plan is active, but this page couldn't update just now. If the tutor still looks locked, use Check again there."
                : accessLine(student)}
          </p>
          <div className={styles.resultActions}>
            <Link to="/tutor" className={ui.primaryButton}>
              Open the tutor
            </Link>
            <Link to="/billing" className={ui.secondaryButton}>
              Plan &amp; billing
            </Link>
          </div>
        </>
      );
    case 'failed':
      return (
        <>
          <p className={styles.resultFact}>{paymentLine(poll.payment)}</p>
          <p>No plan has been added. {FAILED_REFUND_LINE}</p>
          <p>{LATE_SUCCESS}</p>
          <div className={styles.resultActions}>
            <Link to="/plans" className={ui.primaryButton}>
              Back to plans
            </Link>
            <Link to="/billing" className={ui.secondaryButton}>
              Plan &amp; billing
            </Link>
          </div>
          <SupportLine />
        </>
      );
    case 'stopped':
      return (
        <>
          {poll.payment && <p className={styles.resultFact}>{paymentLine(poll.payment)}</p>}
          <p>
            PhonePe hasn&rsquo;t confirmed it yet. Your plan starts as soon as it does, and it shows in Plan &amp;
            billing. {FAILED_REFUND_LINE}
          </p>
          <div className={styles.resultActions}>
            <button type="button" className={ui.primaryButton} onClick={onCheckAgain}>
              Check again
            </button>
            <Link to="/billing" className={ui.secondaryButton}>
              Plan &amp; billing
            </Link>
          </div>
          <SupportLine />
        </>
      );
    case 'notFound':
      return (
        <>
          <p>We couldn&rsquo;t find this payment. Your payments are listed in Plan &amp; billing.</p>
          <div className={styles.resultActions}>
            <Link to="/billing" className={ui.primaryButton}>
              Plan &amp; billing
            </Link>
          </div>
        </>
      );
    case 'forbidden':
      return <p>{CONVERTED_ACCOUNT}</p>;
  }
}
