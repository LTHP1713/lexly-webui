import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { pageFromParam } from '@/lib/urlParams';

export const SEARCH_MAX = 100;

/**
 * The URL state of a billing list (UI spec F8a.7): `tab`, `q`, the tab's own filters and `page`
 * (1-based in the URL). The search box updates `q` 300 ms after typing stops; Back and Forward
 * pull the box along.
 */
export function useListFilters() {
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') ?? '').slice(0, SEARCH_MAX);
  const page = pageFromParam(params.get('page'));
  const [search, setSearch] = useState(q);
  const timer = useRef<number | undefined>(undefined);

  const [shownQ, setShownQ] = useState(q);
  if (q !== shownQ) {
    setShownQ(q);
    if (search.trim() !== q) setSearch(q);
  }
  useEffect(() => () => window.clearTimeout(timer.current), []);

  /**
   * Sets (or, with `null` / `''`, removes) URL values. Functional, so the debounced search never
   * overwrites a filter chosen meanwhile. Any filter change returns to the first page.
   */
  function update(values: Record<string, string | null>, options: { page?: number; replace?: boolean } = {}) {
    setParams(
      (current) => {
        const merged = new URLSearchParams(current);
        for (const [key, value] of Object.entries(values)) {
          if (value) merged.set(key, value);
          else merged.delete(key);
        }
        if (options.page && options.page > 0) merged.set('page', String(options.page + 1));
        else merged.delete('page');
        return merged;
      },
      options.replace ? { replace: true } : undefined,
    );
  }

  function changeSearch(value: string) {
    setSearch(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => update({ q: value.trim() }, { replace: true }), 300);
  }

  /** Clears the filters but stays on the tab. */
  function clear() {
    window.clearTimeout(timer.current);
    setSearch('');
    const tab = params.get('tab');
    setParams(tab ? { tab } : {});
  }

  return { params, q, page, search, changeSearch, update, clear };
}
