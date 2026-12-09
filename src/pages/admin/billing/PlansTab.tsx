import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  formatPaise,
  formatPeriod,
  getAdminPlans,
  paiseToRupees,
  PLAN_LIMITS,
  rupeesToPaise,
  updatePlan,
  type AdminBillingPlan,
} from '@/api/billing';
import { hasCode } from '@/api/errors';
import { Dialog } from '@/components/Dialog';
import { Banner, DialogButtons } from '@/components/DialogForm';
import { TextField } from '@/components/Field';
import { flash } from '@/components/flash';
import { EmptyState, ErrorState, LoadingState } from '@/components/QueryStates';
import { StatusBadge } from '@/components/StatusBadge';
import { useCachedQuery } from '@/hooks/useCachedQuery';
import { saveErrors, type FieldErrors } from '@/lib/forms';
import { queryKeys } from '@/lib/queryClient';
import styles from '@/components/ui.module.css';

/** Plans tab (UI spec F8a.7): the three plans, priced and switched on here. Plans aren't added or deleted. */
export function PlansTab() {
  const plans = useCachedQuery(queryKeys.billing.adminPlans, (signal) => getAdminPlans(signal));
  const [editing, setEditing] = useState<AdminBillingPlan | null>(null);

  return (
    <>
      <p className={styles.hint}>
        Students see a plan once it is active. Prices are in rupees, at least ₹1. A new price applies to payments
        started after you save.
      </p>
      {plans.status === 'loading' && <LoadingState label="Loading plans" lines={3} />}
      {plans.status === 'error' && <ErrorState error={plans.error} onRetry={plans.retry} />}
      {plans.status === 'success' &&
        (plans.data.length === 0 ? (
          <EmptyState>No plans found.</EmptyState>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <caption className={styles.visuallyHidden}>Plans, shortest first</caption>
              <thead>
                <tr>
                  <th scope="col">Plan</th>
                  <th scope="col">Period</th>
                  <th scope="col">Price</th>
                  <th scope="col">Status</th>
                  <th scope="col" className={styles.actionsCell}>
                    <span className={styles.visuallyHidden}>Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {plans.data.map((plan) => (
                  <tr key={plan.code}>
                    <th scope="row">
                      <span className={styles.cellTitle}>{plan.name}</span>
                      <span className={`${styles.cellSub} ${styles.mono}`}>{plan.code}</span>
                    </th>
                    <td>{formatPeriod(plan.periodMonths)}</td>
                    <td>{plan.pricePaise === null ? 'No price' : formatPaise(plan.pricePaise)}</td>
                    <td>
                      <StatusBadge tone={plan.active ? 'success' : 'neutral'}>{plan.active ? 'Active' : 'Inactive'}</StatusBadge>
                    </td>
                    <td className={styles.actionsCell}>
                      <button
                        type="button"
                        className={styles.secondaryButton}
                        onClick={() => setEditing(plan)}
                        aria-label={`Edit ${plan.name}`}
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      {editing && <EditPlanDialog plan={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

const FIELDS = ['name', 'pricePaise'] as const;

function EditPlanDialog({ plan, onClose }: { plan: AdminBillingPlan; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(plan.name);
  const [price, setPrice] = useState(paiseToRupees(plan.pricePaise));
  const [active, setActive] = useState(plan.active);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function check(): { found: FieldErrors; pricePaise: number | null } {
    const found: FieldErrors = {};
    if (!name.trim()) found.name = 'Enter a name.';
    else if (name.trim().length > PLAN_LIMITS.name) found.name = 'Names can be at most 100 characters.';
    const pricePaise = rupeesToPaise(price);
    if (Number.isNaN(pricePaise)) found.pricePaise = 'Enter a price in rupees, e.g. 499 or 499.50.';
    else if (pricePaise === null && active) found.pricePaise = 'Enter a price to make the plan active.';
    else if (pricePaise !== null && pricePaise < PLAN_LIMITS.minPricePaise) found.pricePaise = 'The price must be at least ₹1.';
    return { found, pricePaise };
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const { found, pricePaise } = check();
    setErrors(found);
    setBanner(null);
    const first = FIELDS.find((key) => found[key]);
    if (first) {
      document.getElementById(`plan-${first}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      // Auto-renew isn't offered in F8a (owner, 2026-12-09): the stored choice is sent back unchanged.
      await updatePlan(plan.code, { name, pricePaise, active, autoRenewAvailable: plan.autoRenewAvailable });
      void queryClient.invalidateQueries({ queryKey: queryKeys.billing.adminPlans });
      void queryClient.invalidateQueries({ queryKey: queryKeys.billing.plans });
      flash(`${name.trim()} saved.`);
      onClose();
    } catch (err) {
      setBusy(false);
      if (hasCode(err, 'NOT_FOUND')) {
        setBanner('This plan no longer exists. The list has been refreshed.');
        void queryClient.invalidateQueries({ queryKey: queryKeys.billing.adminPlans });
        return;
      }
      const next = saveErrors(err, FIELDS);
      setErrors(next.fields);
      setBanner(next.banner);
    }
  }

  return (
    <Dialog open title={`Edit ${plan.name}`} busy={busy} onClose={onClose}>
      <form className={styles.dialogForm} noValidate onSubmit={(event) => void submit(event)}>
        <TextField
          id="plan-name"
          label="Name"
          required
          value={name}
          onChange={(value) => {
            setName(value);
            setErrors((e) => ({ ...e, name: '' }));
          }}
          error={errors.name || undefined}
          maxLength={PLAN_LIMITS.name}
        />
        <TextField
          id="plan-pricePaise"
          label={`Price for ${formatPeriod(plan.periodMonths)} (₹)`}
          hint="In rupees, e.g. 499 or 499.50. Leave blank only while the plan is inactive."
          value={price}
          onChange={(value) => {
            setPrice(value);
            setErrors((e) => ({ ...e, pricePaise: '' }));
          }}
          error={errors.pricePaise || undefined}
          inputClassName={styles.numberInput}
        />
        <label className={styles.checkboxField}>
          <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
          Active: students can buy this plan
        </label>
        <Banner message={banner} />
        <DialogButtons busy={busy} submitLabel="Save plan" busyLabel="Saving…" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
