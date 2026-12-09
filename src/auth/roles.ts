/**
 * The five roles (contract §0.7) and everything the UI derives from a role: its label, its home,
 * which route areas it may open and its navigation (plan §3.2, UI spec §0.7 and F0.3). Role checks
 * here are only a convenience for routing; the server enforces access on every call.
 */
import type { ComponentType } from 'react';
import {
  BookIcon,
  CardIcon,
  ChecklistIcon,
  ClockIcon,
  CourthouseIcon,
  DocumentIcon,
  GridIcon,
  HomeIcon,
  NotesIcon,
  SparkIcon,
  UserIcon,
  UsersIcon,
} from '@/components/icons/Icons';

export const ROLES = ['SUPERADMIN', 'C_ADMIN', 'C_PROFESSOR', 'C_STUDENT', 'S_STUDENT'] as const;
export type Role = (typeof ROLES)[number];

/** Anything else (an unknown or missing role) is `null`: such a user gets the Library only. */
export function toRole(value: unknown): Role | null {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value) ? (value as Role) : null;
}

export const ROLE_LABELS: Record<Role, string> = {
  SUPERADMIN: 'Super admin',
  C_ADMIN: 'College admin',
  C_PROFESSOR: 'Professor',
  C_STUDENT: 'Student',
  S_STUDENT: 'Student',
};

/** The only route reachable while `mustChangePassword` is set (contract §1.6). */
export const CHANGE_PASSWORD_PATH = '/change-password';

/** Shared read-only content every role may open. Also the home of a user with an unknown role. */
export const LIBRARY_HOME = '/acts';

/** Each role's home (UI spec §0.7, UR.3): Overview, Overview, Teaching desk, My studies, Study hub. */
const HOMES: Record<Role, string> = {
  SUPERADMIN: '/admin',
  C_ADMIN: '/college',
  C_PROFESSOR: '/professor',
  C_STUDENT: '/student',
  S_STUDENT: '/dashboard',
};

export function homeFor(role: Role | null): string {
  return role ? HOMES[role] : LIBRARY_HOME;
}

/** Route areas that belong to one role; every other signed-in route is open to all roles. */
const AREAS: { prefix: string; roles: readonly Role[] }[] = [
  { prefix: '/admin', roles: ['SUPERADMIN'] },
  { prefix: '/college', roles: ['C_ADMIN'] },
  { prefix: '/professor', roles: ['C_PROFESSOR'] },
  { prefix: '/student', roles: ['C_STUDENT'] },
  { prefix: '/dashboard', roles: ['S_STUDENT'] },
  { prefix: '/library-notes', roles: ['S_STUDENT'] },
  // Trial and billing (F8a): reached from Profile, the access banner and PlanGate, not the tab bar.
  { prefix: '/plans', roles: ['S_STUDENT'] },
  { prefix: '/billing', roles: ['S_STUDENT'] },
];

function inArea(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** Whether `role` may open `pathname` (used to honour a "from" location after sign-in). */
export function canOpen(role: Role | null, pathname: string): boolean {
  const area = AREAS.find((a) => inArea(pathname, a.prefix));
  return !area || (role !== null && area.roles.includes(role));
}

export interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ size?: number }>;
  /** Path prefixes that count as "in" this item. */
  matches: string[];
  /** Only the paths in `matches` themselves, not what's under them (a home over its own area). */
  exact?: boolean;
}

/** The AI tutor (F5a): every role, a shared route like the Library. */
const TUTOR: NavItem = { to: '/tutor', label: 'Tutor', icon: SparkIcon, matches: ['/tutor'] };

const LIBRARY: NavItem = {
  to: LIBRARY_HOME,
  label: 'Library',
  icon: BookIcon,
  matches: ['/acts', '/sections', '/search', '/caselaws', '/vocab', '/maxims'],
};

/** Study notes (F5c): the three college roles, each on its own route. */
const notesItem = (area: string): NavItem => ({
  to: `${area}/notes`,
  label: 'Notes',
  icon: NotesIcon,
  matches: [`${area}/notes`],
});

/** A nav item is only listed once its screens exist (UI spec F0.3). The sidebar shows all of them; see `tabsFor`. */
const NAV: Record<Role, NavItem[]> = {
  SUPERADMIN: [
    { to: '/admin/colleges', label: 'Colleges', icon: CourthouseIcon, matches: ['/admin/colleges'] },
    {
      to: '/admin/acts',
      label: 'Content',
      icon: DocumentIcon,
      matches: ['/admin/acts', '/admin/sections', '/admin/caselaws', '/admin/library-notes', '/admin/import'],
    },
    { to: '/admin/billing', label: 'Billing', icon: CardIcon, matches: ['/admin/billing'] },
    { to: '/admin/audit', label: 'Audit', icon: ClockIcon, matches: ['/admin/audit'] },
    { ...TUTOR, matches: ['/tutor', '/admin/tutor'] },
    LIBRARY,
  ],
  C_ADMIN: [
    { to: '/college/users', label: 'Users', icon: UsersIcon, matches: ['/college/users'] },
    { to: '/college/subjects', label: 'Subjects', icon: DocumentIcon, matches: ['/college/subjects'] },
    notesItem('/college'),
    { to: '/college/audit', label: 'Audit', icon: ClockIcon, matches: ['/college/audit'] },
    TUTOR,
    LIBRARY,
  ],
  C_PROFESSOR: [
    { to: '/professor', label: 'Desk', icon: GridIcon, matches: ['/professor'], exact: true },
    {
      to: '/professor/assessments',
      label: 'Assessments',
      icon: ChecklistIcon,
      matches: ['/professor/assessments', '/professor/answers'],
    },
    notesItem('/professor'),
    TUTOR,
    LIBRARY,
  ],
  C_STUDENT: [
    { to: '/student', label: 'Studies', icon: GridIcon, matches: ['/student'], exact: true },
    { to: '/student/assessments', label: 'Assessments', icon: ChecklistIcon, matches: ['/student/assessments'] },
    notesItem('/student'),
    TUTOR,
    LIBRARY,
  ],
  S_STUDENT: [
    { to: '/dashboard', label: 'Home', icon: HomeIcon, matches: ['/dashboard'] },
    { to: '/acts', label: 'Bare Acts', icon: BookIcon, matches: ['/acts', '/sections'] },
    // Library notes (F5d), free, in the slot Solo practice left.
    { to: '/library-notes', label: 'Notes', icon: NotesIcon, matches: ['/library-notes'] },
    TUTOR,
    // Plan & billing (F8a) open from Profile, so they keep it highlighted (D10).
    { to: '/profile', label: 'Profile', icon: UserIcon, matches: ['/profile', '/plans', '/billing'] },
  ],
};

/** Every nav item of a role: the sidebar's list. The phone tab bar uses `tabsFor` (D11). */
export function navFor(role: Role | null): NavItem[] {
  return role ? NAV[role] : [LIBRARY];
}

/** Left off the phone tab bar because it holds at most 5; they stay in the sidebar and are linked from the role's home. */
const OFF_TAB_BAR: Partial<Record<Role, string[]>> = {
  C_ADMIN: ['/college/audit'],
  // Linked from the Overview's "Payments to review" placard (F8a.7).
  SUPERADMIN: ['/admin/billing'],
};

/** The phone tab bar: `navFor` minus what doesn't fit, so at most 5 items (plan §3.2, D11). */
export function tabsFor(role: Role | null): NavItem[] {
  const skipped = (role && OFF_TAB_BAR[role]) || [];
  return navFor(role).filter((item) => !skipped.includes(item.to));
}

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  return item.matches.some((prefix) => (item.exact ? pathname === prefix : inArea(pathname, prefix)));
}

/** Each role's home as the first sidebar item (UI spec UR.2), named as its page's H1. */
const HOME_ITEMS: Record<Role, NavItem> = {
  SUPERADMIN: { to: '/admin', label: 'Overview', icon: GridIcon, matches: ['/admin'], exact: true },
  C_ADMIN: { to: '/college', label: 'Overview', icon: GridIcon, matches: ['/college'], exact: true },
  C_PROFESSOR: { to: '/professor', label: 'Teaching desk', icon: GridIcon, matches: ['/professor'], exact: true },
  C_STUDENT: { to: '/student', label: 'My studies', icon: GridIcon, matches: ['/student'], exact: true },
  S_STUDENT: { to: '/dashboard', label: 'Study hub', icon: GridIcon, matches: ['/dashboard'], exact: true },
};

/**
 * The sidebar (from 768 px): the role's home, then its nav. It has room for more than the tab
 * bar's 5, so nothing is dropped; an item going to the home itself is folded into the home item.
 */
export function sidebarFor(role: Role | null): NavItem[] {
  if (!role) return navFor(role);
  const home = HOME_ITEMS[role];
  return [home, ...navFor(role).filter((item) => item.to !== home.to)];
}

/** Roles that see the Library sub-nav (Bare Acts · Case Laws · Search · Vocab · Maxims); S_STUDENT has its own tabs. */
export function hasLibrarySubNav(role: Role | null): boolean {
  return role !== 'S_STUDENT';
}
