import { useState } from 'react';
import { Link } from 'react-router-dom';
import { accessStatusAt } from '@/api/billing';
import { useAuth } from '@/auth/AuthContext';
import { serverNow } from '@/auth/session-store';
import { LockIcon } from '@/components/icons/Icons';
import { FREE_FEATURES, PRO_FEATURES, expiredSentence } from '@/pages/billing/billingFormat';
import { useStudentAccess } from './useStudentAccess';
import styles from './Billing.module.css';
import ui from '@/components/ui.module.css';

const STILL_LOCKED = "Still no active plan. If you've just paid, it can take a few minutes to show.";
const CHECK_FAILED = "We couldn't check just now. Please try again.";

/**
 * Shown in place of a gated screen (UI spec F8a.4) once the trial or plan has ended, or on a
 * `402 PLAN_REQUIRED`: what a plan unlocks, **See plans**, and **Check again** for a student who
 * has just paid (a new token and `/users/me`, then `onUnlocked` so the screen reloads its data).
 * The screen's own `<h1>` stays above it; the gate's heading is an `<h2>`.
 */
export function PlanGate({
  feature,
  note,
  onUnlocked,
}: {
  feature: string;
  /** One more sentence, e.g. that a typed question is kept. */
  note?: string;
  onUnlocked: () => void;
}) {
  const { refreshAccess } = useAuth();
  const student = useStudentAccess();
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState('');

  async function checkAgain() {
    setChecking(true);
    setMessage('');
    try {
      const user = await refreshAccess();
      if (!user) return; // The session ended; the guards show the login screen.
      if (user.role !== 'S_STUDENT' || accessStatusAt(user.access, serverNow()) !== 'EXPIRED') {
        onUnlocked();
        return;
      }
      setMessage(STILL_LOCKED);
    } catch {
      setMessage(CHECK_FAILED);
    } finally {
      setChecking(false);
    }
  }

  const title = student ? expiredSentence(student.access) : 'Your trial has ended.';
  return (
    <section className={styles.gate} aria-labelledby="plan-gate-title">
      <span className={styles.gateIcon} aria-hidden="true">
        <LockIcon size={24} />
      </span>
      <h2 id="plan-gate-title" className={styles.gateTitle}>
        {title}
      </h2>
      <p className={styles.gateText}>{feature} is part of Lexly Pro. A plan unlocks:</p>
      <ul className={styles.featureList}>
        {PRO_FEATURES.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <p className={styles.gateText}>{FREE_FEATURES}</p>
      {note && <p className={styles.gateText}>{note}</p>}
      <div className={styles.gateActions}>
        <Link to="/plans" className={ui.primaryButton}>
          See plans
        </Link>
        <button type="button" className={ui.secondaryButton} onClick={() => void checkAgain()} disabled={checking}>
          {checking ? 'Checking…' : 'Check again'}
        </button>
      </div>
      <p role="status" className={ui.hint}>
        {message}
      </p>
    </section>
  );
}
