import { Link, useSearchParams } from 'react-router-dom';
import { PaymentsTab } from './PaymentsTab';
import { PlansTab } from './PlansTab';
import { SubscriptionsTab } from './SubscriptionsTab';
import styles from '@/components/ui.module.css';

const TABS = [
  { id: 'plans', label: 'Plans' },
  { id: 'subscriptions', label: 'Subscriptions' },
  { id: 'payments', label: 'Payments' },
] as const;
type Tab = (typeof TABS)[number]['id'];

function toTab(value: string | null): Tab {
  return TABS.find((t) => t.id === value)?.id ?? 'plans';
}

/**
 * `/admin/billing?tab=plans|subscriptions|payments` (UI spec F8a.7, SUPERADMIN): set plan prices,
 * revoke a subscription, and work through payments flagged for review. There is no grant action:
 * SUPERADMINs don't give access to S_STUDENTs (2026-11-02). Each tab's filters are in the URL.
 */
export function AdminBillingPage() {
  const [params, setParams] = useSearchParams();
  const tab = toTab(params.get('tab'));

  function selectTab(next: Tab) {
    // Re-selecting the open tab keeps its filters (e.g. `review=1` from the Overview).
    if (next === tab) return;
    // Filters belong to their tab; switching drops them.
    setParams(next === 'plans' ? {} : { tab: next }, { replace: true });
  }

  function onKeyDown(key: string, current: Tab) {
    const index = TABS.findIndex((t) => t.id === current);
    const step = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const next = TABS[(index + step + TABS.length) % TABS.length].id;
    selectTab(next);
    document.getElementById(`billing-tab-${next}`)?.focus();
  }

  return (
    <>
      <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
        <Link to="/admin">Administration</Link>
        <span aria-current="page"> / Billing</span>
      </nav>
      <p className={styles.eyebrow}>Super admin</p>
      <h1 className={styles.title}>Billing</h1>
      <p className={styles.hint}>Plans for personal accounts. College students are never charged.</p>

      <div role="tablist" aria-label="Billing" className={styles.tabs}>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`billing-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`billing-panel-${t.id}`}
            className={styles.tab}
            onClick={() => selectTab(t.id)}
            onKeyDown={(event) => onKeyDown(event.key, t.id)}
            tabIndex={tab === t.id ? 0 : -1}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`billing-panel-${tab}`} aria-labelledby={`billing-tab-${tab}`}>
        {tab === 'plans' && <PlansTab />}
        {tab === 'subscriptions' && <SubscriptionsTab />}
        {tab === 'payments' && <PaymentsTab />}
      </div>
    </>
  );
}
