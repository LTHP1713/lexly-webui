import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { hasLibrarySubNav } from '@/auth/roles';
import styles from './SubNav.module.css';

export interface SubNavItem {
  to: string;
  label: string;
  /** Exact match only (otherwise the item is also current on its sub-routes). */
  end?: boolean;
}

/** A row of section links under a page's H1; the current one is underlined (`aria-current="page"`). */
export function SubNav({ label, items }: { label: string; items: SubNavItem[] }) {
  return (
    <nav aria-label={label} className={styles.subNav}>
      <ul className={styles.list}>
        {items.map((item) => (
          <li key={item.to}>
            <NavLink to={item.to} end={item.end} className={styles.link}>
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const CONTENT_ITEMS: { to: string; label: string; matches: string[] }[] = [
  { to: '/admin/acts', label: 'Acts', matches: ['/admin/acts', '/admin/sections'] },
  { to: '/admin/caselaws', label: 'Case laws', matches: ['/admin/caselaws'] },
  { to: '/admin/library-notes', label: 'Library notes', matches: ['/admin/library-notes'] },
  { to: '/admin/import', label: 'Import', matches: ['/admin/import'] },
];

/**
 * Acts · Case laws · Library notes · Import on the SUPERADMIN content pages (UI spec F0.3, F5d.0). The section editor
 * belongs to Acts, so Acts is also current under `/admin/sections/*`.
 */
export function ContentSubNav() {
  const { pathname } = useLocation();
  return (
    <nav aria-label="Content" className={styles.subNav}>
      <ul className={styles.list}>
        {CONTENT_ITEMS.map((item) => (
          <li key={item.to}>
            <Link
              to={item.to}
              className={styles.link}
              aria-current={
                item.matches.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)) ? 'page' : undefined
              }
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const LIBRARY_ITEMS: SubNavItem[] = [
  { to: '/acts', label: 'Bare Acts', end: true },
  { to: '/caselaws', label: 'Case Laws', end: true },
  { to: '/vocab', label: 'Vocab', end: true },
  { to: '/maxims', label: 'Maxims', end: true },
  { to: '/search', label: 'Search', end: true },
];

/**
 * Bare Acts · Case Laws · Vocab · Maxims · Search on the Library list pages, for roles whose nav
 * has a single Library item (UI spec F0.3, F5b). S_STUDENT reaches these pages through Home and
 * its tab bar instead.
 */
export function LibrarySubNav() {
  const { user } = useAuth();
  if (!hasLibrarySubNav(user?.role ?? null)) return null;
  return <SubNav label="Library" items={LIBRARY_ITEMS} />;
}

const GLOSSARY_ITEMS: SubNavItem[] = [
  { to: '/vocab', label: 'Vocab', end: true },
  { to: '/maxims', label: 'Maxims', end: true },
];

/**
 * Vocab ⇄ Maxims on the glossary pages for S_STUDENT (UI spec F5b), who has no Library sub-nav
 * and a full tab bar; every other role switches through `LibrarySubNav`.
 */
export function GlossarySubNav() {
  const { user } = useAuth();
  if (hasLibrarySubNav(user?.role ?? null)) return null;
  return <SubNav label="Glossary" items={GLOSSARY_ITEMS} />;
}

const USERS_ITEMS: SubNavItem[] = [
  { to: '/college/users', label: 'People', end: true },
  { to: '/college/users/import', label: 'Import', end: true },
];

/** People · Import on the C_ADMIN user pages (UI spec F2 shell changes). */
export function UsersSubNav() {
  return <SubNav label="Users" items={USERS_ITEMS} />;
}
