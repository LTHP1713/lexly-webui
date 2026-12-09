import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { checkout, formatPaise, formatPeriod, getPlans, passQueuedAfterTrial, type BillingPlan } from '@/api/billing';
import { errorMessage, hasCode } from '@/api/errors';
import { useStudentAccess, type StudentAccess } from '@/components/billing/useStudentAccess';
import { EmptyState, ErrorState, LoadingState } from '@/components/QueryStates';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { formatDate, formatInstant } from '@/lib/format';
import { queryKeys } from '@/lib/queryClient';
import { CONVERTED_ACCOUNT, expiredSentence, FREE_FEATURES, passStartsAt, PRO_FEATURES, REFUND_LINE } from './billingFormat';
import styles from './Billing.module.css';
import ui from '@/components/ui.module.css';

const RATE_LIMITED = "You've started too many payments in the last hour. Please try again later.";
const NO_PAGE = "The payment page couldn't be opened. Please try again.";

/** Where the student stands now, from the session (refreshed after a purchase or **Check again**). */
function accessLine(student: StudentAccess): string {
  const { access, status } = student;
  if (passQueuedAfterTrial(access, student.now)) {
    return `Your free trial runs until ${formatInstant(access.trialEndsAt)}. Your plan starts then and runs until ${formatInstant(access.paidUntil)}.`;
  }
  if (status === 'PAID') return `You have Lexly Pro until ${formatInstant(access.paidUntil)}.`;
  if (status === 'TRIAL') return `Your free trial ends ${formatInstant(access.trialEndsAt)}.`;
  return `${expiredSentence(access)} Choose a plan to keep using the tutor, Vocab and Maxims.`;
}

/** "Starts today" or when current access ends, so a pass bought in the trial loses no trial days. */
function startsLine(student: StudentAccess | null): string {
  const start = student ? passStartsAt(student.access, student.now) : null;
  if (!start) return 'Starts as soon as the payment goes through.';
  return start.after === 'trial'
    ? `Starts when your trial ends, on ${formatDate(start.at)}. You lose no trial days.`
    : `Starts when your current plan ends, on ${formatDate(start.at)}.`;
}

/**
 * `/plans` (UI spec F8a.5, F8b.1), S_STUDENT: the plans on sale as one-time passes. **Buy** starts a
 * checkout and opens PhonePe's page in this tab; PhonePe sends the student back to
 * `/billing/return?paymentId=` (`PaymentReturnPage`). With no gateway configured Buy is
 * `503 PAYMENTS_UNAVAILABLE`, shown on click. No auto-renew (owner, 2026-12-09).
 */
export function PlansPage() {
  const queryClient = useQueryClient();
  const student = useStudentAccess();
  const plans = useCachedQuery(queryKeys.billing.plans, (signal) => getPlans(signal));
  const [buying, setBuying] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const problemRef = useRef<HTMLParagraphElement>(null);

  // Back from PhonePe, the browser may restore this page as it was left, Buy disabled: re-enable it.
  useEffect(() => {
    function restored(event: PageTransitionEvent) {
      if (event.persisted) setBuying(null);
    }
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, []);

  function showProblem(text: string) {
    setProblem(text);
    // After the paint, so the alert is in the DOM to take focus.
    window.setTimeout(() => problemRef.current?.focus(), 0);
  }

  async function buy(plan: BillingPlan) {
    if (buying) return;
    setBuying(plan.code);
    setProblem(null);
    try {
      const result = await checkout(plan.code);
      const url = typeof result.checkout.redirectUrl === 'string' ? result.checkout.redirectUrl : '';
      // Only ever an https page: the gateway's (PhonePe's) own checkout. Buy stays disabled while
      // the browser leaves, so a second click can't start a second payment.
      if (url.startsWith('https://')) {
        window.location.assign(url);
        return;
      }
      showProblem(NO_PAGE);
    } catch (err) {
      if (hasCode(err, 'PLAN_NOT_AVAILABLE')) void queryClient.invalidateQueries({ queryKey: queryKeys.billing.plans });
      showProblem(
        hasCode(err, 'RATE_LIMITED') ? RATE_LIMITED : hasCode(err, 'FORBIDDEN') ? CONVERTED_ACCOUNT : errorMessage(err),
      );
    }
    setBuying(null);
  }

  return (
    <>
      <p className={ui.eyebrow}>Lexly Pro</p>
      <h1 className={ui.title}>Plans</h1>
      {student && <p className={ui.hint}>{accessLine(student)}</p>}

      <section className={styles.features} aria-labelledby="plans-unlock">
        <h2 id="plans-unlock">A plan unlocks</h2>
        <ul>
          {PRO_FEATURES.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p>{FREE_FEATURES}</p>
      </section>

      {problem && (
        <p ref={problemRef} role="alert" tabIndex={-1} className={ui.formError}>
          {problem}
        </p>
      )}

      {plans.status === 'loading' && <LoadingState label="Loading plans" lines={3} />}
      {plans.status === 'error' && <ErrorState error={plans.error} onRetry={plans.retry} />}
      {plans.status === 'success' &&
        (plans.data.length === 0 ? (
          <EmptyState>Plans aren&rsquo;t on sale yet. Check back soon.</EmptyState>
        ) : (
          <ul className={styles.plans} aria-label="Plans">
            {plans.data.map((plan) => (
              <li key={plan.code}>
                <article className={styles.plan} aria-labelledby={`plan-${plan.code}`}>
                  <h2 id={`plan-${plan.code}`} className={styles.planName}>
                    {plan.name}
                  </h2>
                  <p className={styles.price}>
                    {plan.pricePaise === null ? '—' : formatPaise(plan.pricePaise)}{' '}
                    <span className={styles.period}>for {formatPeriod(plan.periodMonths)}</span>
                  </p>
                  <p className={styles.planFacts}>
                    One-time payment, no auto-renew. {startsLine(student)}
                  </p>
                  <button
                    type="button"
                    className={ui.primaryButton}
                    onClick={() => void buy(plan)}
                    disabled={buying !== null}
                    aria-label={`Buy ${plan.name}`}
                  >
                    {buying === plan.code ? 'Starting payment…' : 'Buy'}
                  </button>
                </article>
              </li>
            ))}
          </ul>
        ))}

      <p className={styles.small}>{REFUND_LINE}</p>
      <p className={styles.small}>
        <Link to="/billing">Plan &amp; billing</Link>: your plan and past payments.
      </p>
    </>
  );
}
