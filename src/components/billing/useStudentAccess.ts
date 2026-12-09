import { useState } from 'react';
import { accessStatusAt, type Access, type AccessStatus } from '@/api/billing';
import { useAuth } from '@/auth/AuthContext';
import { serverClockOffset } from '@/auth/session-store';
import { useNow } from '@/lib/deadline';

export interface StudentAccess {
  access: Access;
  /** As of `now`, from the dates (`accessStatusAt`). */
  status: AccessStatus;
  now: number;
}

/**
 * The signed-in S_STUDENT's trial or plan, re-read as time passes (every 30 s, every second in the
 * last minute) on the server's clock, so a trial ending with the tab open shows the gate. Null for every other role and
 * for a backend that sends no `access`. UI only: the server answers `402` either way.
 */
export function useStudentAccess(): StudentAccess | null {
  const { user } = useAuth();
  const access = user?.role === 'S_STUDENT' ? user.access : null;
  const now = useNow(serverClockOffset(), access?.accessUntil ?? null);
  if (!access || access.status === 'NONE') return null;
  return { access, status: accessStatusAt(access, now), now };
}

/**
 * For a gated screen (tutor, Vocab, Maxims; plan F8a.4): blocked once the session says the
 * student's access has ended, or after any `402 PLAN_REQUIRED` (a revoke reaches the session only
 * at the next token refresh). `unlock` clears a `402` once **Check again** finds access.
 */
export function usePlanGate() {
  const student = useStudentAccess();
  const [refused, setRefused] = useState(false);
  const expired = student?.status === 'EXPIRED';
  return {
    blocked: expired || refused,
    /** A `402` arrived. */
    refuse: () => setRefused(true),
    unlock: () => setRefused(false),
  };
}
