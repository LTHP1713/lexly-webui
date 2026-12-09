import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ACCESS_BANNER_DISMISS_KEY as DISMISS_KEY } from '@/lib/queryClient';
import { bannerMessage, type BannerKind } from '@/pages/billing/billingFormat';
import { useStudentAccess } from './useStudentAccess';
import styles from './Billing.module.css';

// A UI preference only (plan §9.7): the kind of message dismissed and the local day, never
// session data. Cleared when the signed-in user changes (`clearOnUserChange`).

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

function readDismissed(): string | null {
  try {
    return localStorage.getItem(DISMISS_KEY);
  } catch {
    return null;
  }
}

function writeDismissed(value: string) {
  try {
    localStorage.setItem(DISMISS_KEY, value);
  } catch {
    // Storage unavailable: dismissed until reload.
  }
}

/** Gated screens show `PlanGate` once access ends, so they don't repeat it in a banner. */
const GATED = ['/tutor', '/vocab', '/maxims'];

function placement(pathname: string): 'hub' | 'gated' | null {
  if (pathname === '/dashboard') return 'hub';
  return GATED.some((p) => pathname === p || pathname.startsWith(`${p}/`)) ? 'gated' : null;
}

/**
 * The S_STUDENT's trial or plan in one line (UI spec F8a.3), on the Study hub and the gated
 * screens: the trial countdown, a pass waiting for the trial to end, a plan's last 3 days, and
 * (Study hub only) an ended trial or plan. Dismissible for the rest of the day; a new kind of
 * message shows again.
 */
export function AccessBanner() {
  const { pathname } = useLocation();
  const student = useStudentAccess();
  const [dismissed, setDismissed] = useState(readDismissed);
  const where = placement(pathname);
  const message = student && where ? bannerMessage(student.access, student.now) : null;
  if (!message || (message.kind === 'expired' && where !== 'hub')) return null;
  const key = `${message.kind}:${today()}`;
  if (dismissed === key) return null;

  function dismiss(kind: BannerKind) {
    const value = `${kind}:${today()}`;
    writeDismissed(value);
    setDismissed(value);
  }

  return (
    <aside
      aria-label="Your plan"
      className={`${styles.banner} ${message.kind === 'expired' ? styles.bannerExpired : ''}`}
    >
      <p className={styles.bannerText}>{message.text}</p>
      <div className={styles.bannerActions}>
        {message.plans && (
          <Link to="/plans" className={styles.bannerLink}>
            See plans
          </Link>
        )}
        <button type="button" className={styles.dismiss} onClick={() => dismiss(message.kind)}>
          Dismiss for today
        </button>
      </div>
    </aside>
  );
}
