import { useCallback, useEffect, useState } from 'react';
import { getPayment, type Payment } from '@/api/billing';
import { hasCode } from '@/api/errors';
import { sessionStore } from '@/auth/session-store';

/**
 * How the return page polls (UI spec F8b.1). Quick at first, since PhonePe's webhook usually lands
 * within seconds; then slower, because a lost webhook waits for the backend's 5-minute reconcile
 * job. Exported so tests can shrink it.
 */
export const RETURN_POLL = {
  /** The wait before each next check; the last one repeats. */
  delaysMs: [2_000, 2_000, 3_000, 5_000, 5_000, 10_000, 15_000],
  /** From here on the page says the student can leave. */
  slowAfterMs: 60_000,
  /** Polling stops here; **Check again** starts it over. */
  stopAfterMs: 15 * 60_000,
};

export type PaymentPoll =
  /** Still `PENDING` (or not loaded yet). `slow` after a minute; `trouble` while checks are failing. */
  | { kind: 'checking'; payment: Payment | null; slow: boolean; trouble: boolean }
  | { kind: 'paid'; payment: Payment }
  /**
   * `FAILED` for now. A success after a failure still activates the payment (contract §14.3),
   * so checks go on quietly until `stopAfterMs` and the page moves to `paid` if that happens.
   */
  | { kind: 'failed'; payment: Payment }
  /** Still `PENDING` when polling stopped. */
  | { kind: 'stopped'; payment: Payment | null }
  /** No such payment, or another student's (`404`), or a malformed id. */
  | { kind: 'notFound' }
  /** `403`: the account was converted to a college student meanwhile. */
  | { kind: 'forbidden' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CHECKING: PaymentPoll = { kind: 'checking', payment: null, slow: false, trouble: false };
const NOT_FOUND: PaymentPoll = { kind: 'notFound' };

/**
 * Polls `GET /billing/payments/{id}` until it is `PAID` or `FAILED` (contract §14.2, step 4). The
 * payment decides, never the return URL's query string, and never `access.status` (a student
 * renewing early is already `PAID`). `PAID` ends polling; `FAILED` slows it to the last delay
 * until `stopAfterMs`, in case a late success arrives. A failed check is retried on the same
 * schedule; only `404` and `403` end polling, and a `401` hands over to the guards only once the
 * session has really ended.
 * The caller keys its component on the id, so a new id starts from a clean state.
 */
export function usePaymentPoll(paymentId: string | null): { poll: PaymentPoll; checkAgain: () => void } {
  const valid = paymentId !== null && UUID.test(paymentId);
  const [round, setRound] = useState(0);
  const [poll, setPoll] = useState<PaymentPoll>(CHECKING);

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    const started = Date.now();
    let timer: number | undefined;
    let attempt = 0;
    let last: Payment | null = null;
    let failed = false;

    function next(delay: number) {
      timer = window.setTimeout(() => void check(), delay);
    }

    async function check() {
      let trouble = false;
      try {
        const payment = await getPayment(paymentId!, controller.signal);
        if (controller.signal.aborted) return;
        if (payment.status === 'PAID') {
          setPoll({ kind: 'paid', payment });
          return;
        }
        if (payment.status === 'FAILED') {
          failed = true;
          setPoll({ kind: 'failed', payment });
          const delays = RETURN_POLL.delaysMs;
          if (Date.now() - started < RETURN_POLL.stopAfterMs) next(delays[delays.length - 1]);
          return;
        }
        last = payment;
      } catch (err) {
        if (controller.signal.aborted) return;
        if (hasCode(err, 'NOT_FOUND') || hasCode(err, 'VALIDATION_ERROR')) {
          setPoll({ kind: 'notFound' });
          return;
        }
        if (hasCode(err, 'FORBIDDEN')) {
          setPoll({ kind: 'forbidden' });
          return;
        }
        // The session ended: the guards show the login screen, which brings the student back here.
        // A 401 with the session still signed in (a token rotated mid-check) is just a failed check.
        if (hasCode(err, 'UNAUTHORIZED') && sessionStore.getSnapshot().status !== 'authenticated') return;
        trouble = true;
      }
      if (failed) {
        // Already shown as failed: keep listening quietly for a late success.
        if (Date.now() - started < RETURN_POLL.stopAfterMs) next(RETURN_POLL.delaysMs[RETURN_POLL.delaysMs.length - 1]);
        return;
      }
      const elapsed = Date.now() - started;
      if (elapsed >= RETURN_POLL.stopAfterMs) {
        setPoll({ kind: 'stopped', payment: last });
        return;
      }
      setPoll({ kind: 'checking', payment: last, slow: elapsed >= RETURN_POLL.slowAfterMs, trouble });
      const delays = RETURN_POLL.delaysMs;
      next(delays[Math.min(attempt++, delays.length - 1)]);
    }

    void check();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [paymentId, valid, round]);

  const checkAgain = useCallback(() => {
    setPoll(CHECKING);
    setRound((r) => r + 1);
  }, []);

  return { poll: valid ? poll : NOT_FOUND, checkAgain };
}
