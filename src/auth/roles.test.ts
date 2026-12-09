import { describe, expect, it } from 'vitest';
import { canOpen, hasLibrarySubNav, homeFor, isNavItemActive, LIBRARY_HOME, navFor, ROLES, sidebarFor, tabsFor, toRole } from '@/auth/roles';

describe('toRole', () => {
  it('accepts the five P1 roles only', () => {
    for (const role of ROLES) expect(toRole(role)).toBe(role);
    for (const legacy of ['ADMIN', 'STUDENT', 'LAWYER', '', null, 42]) expect(toRole(legacy)).toBeNull();
  });
});

describe('homeFor', () => {
  it('sends an unknown role to the Library', () => {
    expect(homeFor(null)).toBe(LIBRARY_HOME);
    expect(homeFor('S_STUDENT')).toBe('/dashboard');
    expect(homeFor('SUPERADMIN')).toBe('/admin');
    expect(homeFor('C_ADMIN')).toBe('/college');
    expect(homeFor('C_PROFESSOR')).toBe('/professor');
    expect(homeFor('C_STUDENT')).toBe('/student');
  });

  it('gives every role a home it may open', () => {
    for (const role of ROLES) expect(canOpen(role, homeFor(role))).toBe(true);
  });
});

describe('canOpen', () => {
  it('keeps role areas to their role and leaves the Library open', () => {
    expect(canOpen('SUPERADMIN', '/admin/caselaws/123')).toBe(true);
    expect(canOpen('C_ADMIN', '/admin/caselaws')).toBe(false);
    expect(canOpen('S_STUDENT', '/admin')).toBe(false);
    expect(canOpen('SUPERADMIN', '/dashboard')).toBe(false);
    expect(canOpen(null, '/acts')).toBe(true);
    expect(canOpen('C_STUDENT', '/caselaws/1')).toBe(true);
  });

  it('matches whole path segments only', () => {
    expect(canOpen('S_STUDENT', '/administrator-guide')).toBe(true);
  });
});

describe('navFor', () => {
  it('keeps S_STUDENT’s existing tabs and gives other roles the Library', () => {
    expect(navFor('S_STUDENT').map((i) => i.label)).toEqual(['Home', 'Bare Acts', 'Notes', 'Tutor', 'Profile']);
    for (const role of ROLES.filter((r) => r !== 'S_STUDENT')) {
      expect(navFor(role).map((i) => i.label)).toContain('Library');
    }
  });

  it('gives every role the Tutor; SUPERADMIN’s also covers the tutor admin', () => {
    for (const role of ROLES) expect(navFor(role).map((i) => i.to)).toContain('/tutor');
    const tutor = navFor('SUPERADMIN').find((i) => i.to === '/tutor');
    expect(tutor && isNavItemActive(tutor, '/admin/tutor')).toBe(true);
    expect(navFor(null).map((i) => i.label)).toEqual(['Library']);
    expect(navFor(null).map((i) => i.label)).toEqual(['Library']);
  });

  it('never lists an item the role may not open', () => {
    for (const role of ROLES) {
      for (const item of navFor(role)) expect(canOpen(role, item.to)).toBe(true);
    }
  });

  it('gives subject Notes to the three college roles and library Notes to S_STUDENT', () => {
    for (const role of ROLES) {
      const notes = navFor(role).find((i) => i.label === 'Notes');
      if (role === 'C_ADMIN' || role === 'C_PROFESSOR' || role === 'C_STUDENT') expect(notes?.to).toMatch(/\/notes$/);
      else if (role === 'S_STUDENT') expect(notes?.to).toBe('/library-notes');
      else expect(notes).toBeUndefined();
    }
  });

  it('keeps library notes to S_STUDENT, and lights Content on the SUPERADMIN’s library notes', () => {
    expect(canOpen('S_STUDENT', '/library-notes')).toBe(true);
    for (const role of ROLES.filter((r) => r !== 'S_STUDENT')) expect(canOpen(role, '/library-notes')).toBe(false);
    const content = navFor('SUPERADMIN').find((i) => i.label === 'Content')!;
    expect(isNavItemActive(content, '/admin/library-notes')).toBe(true);
  });
});

describe('tabsFor', () => {
  it('never lists more than 5 tabs', () => {
    for (const role of ROLES) expect(tabsFor(role).length).toBeLessThanOrEqual(5);
  });

  it('moves the C_ADMIN’s Audit off the tab bar and keeps Notes on it', () => {
    expect(tabsFor('C_ADMIN').map((i) => i.label)).toEqual(['Users', 'Subjects', 'Notes', 'Tutor', 'Library']);
    expect(tabsFor('C_PROFESSOR').map((i) => i.label)).toEqual(['Desk', 'Assessments', 'Notes', 'Tutor', 'Library']);
    expect(tabsFor('C_STUDENT').map((i) => i.label)).toEqual(['Studies', 'Assessments', 'Notes', 'Tutor', 'Library']);
  });

  it('keeps Billing off the SUPERADMIN’s tab bar (linked from the Overview), and leaves S_STUDENT’s as it was', () => {
    expect(tabsFor('SUPERADMIN').map((i) => i.label)).toEqual(['Colleges', 'Content', 'Audit', 'Tutor', 'Library']);
    expect(navFor('SUPERADMIN').map((i) => i.label)).toContain('Billing');
    expect(tabsFor('S_STUDENT')).toEqual(navFor('S_STUDENT'));
    expect(tabsFor(null).map((i) => i.label)).toEqual(['Library']);
  });

  it('keeps Plans and Plan & billing to S_STUDENT, under Profile', () => {
    expect(canOpen('S_STUDENT', '/plans')).toBe(true);
    expect(canOpen('S_STUDENT', '/billing')).toBe(true);
    expect(canOpen('C_STUDENT', '/plans')).toBe(false);
    expect(canOpen('SUPERADMIN', '/billing')).toBe(false);
    expect(canOpen('SUPERADMIN', '/admin/billing')).toBe(true);
    const profile = navFor('S_STUDENT').find((i) => i.label === 'Profile')!;
    expect(isNavItemActive(profile, '/plans')).toBe(true);
    expect(isNavItemActive(profile, '/billing')).toBe(true);
  });

  it('shows the Library sub-nav to every role but S_STUDENT', () => {
    expect(hasLibrarySubNav('S_STUDENT')).toBe(false);
    expect(hasLibrarySubNav('C_PROFESSOR')).toBe(true);
  });
});

describe('sidebarFor', () => {
  it('puts the role home first and keeps every nav item', () => {
    expect(sidebarFor('C_ADMIN').map((i) => i.label)).toEqual([
      'Overview',
      'Users',
      'Subjects',
      'Notes',
      'Audit',
      'Tutor',
      'Library',
    ]);
    expect(sidebarFor('S_STUDENT').map((i) => i.label)).toEqual(['Study hub', 'Bare Acts', 'Notes', 'Tutor', 'Profile']);
    expect(sidebarFor(null).map((i) => i.label)).toEqual(['Library']);
    for (const role of ROLES) for (const item of sidebarFor(role)) expect(canOpen(role, item.to)).toBe(true);
  });

  it('lights a home item only on the home itself', () => {
    const [overview] = sidebarFor('SUPERADMIN');
    expect(isNavItemActive(overview, '/admin')).toBe(true);
    expect(isNavItemActive(overview, '/admin/colleges')).toBe(false);
  });
});
