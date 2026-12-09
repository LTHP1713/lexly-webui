import { keepPreviousData, useQuery, type QueryKey } from '@tanstack/react-query';
import { hasCode } from '@/api/errors';
import type { QueryResult } from './useApiQuery';

/**
 * `useApiQuery`'s result shape on top of React Query (plan §3.3, F2.1), so screens keep their
 * loading / stale / error rendering while sharing one cache that mutations can invalidate by
 * prefix (`queryKeys` in `lib/queryClient.ts`). While a new key loads, the previous key's data
 * is returned as `staleData`; a background refetch of the same key keeps showing `success`, even
 * when it fails (except with a `404` or a `402 PLAN_REQUIRED`).
 * `enabled: false` (like a `null` key) is `idle`. `refetchInterval` polls while it returns a number
 * of milliseconds (it gets the current data), and stops when the screen unmounts.
 */
export function useCachedQuery<T>(
  queryKey: QueryKey,
  fetcher: (signal: AbortSignal) => Promise<T>,
  options: { enabled?: boolean; refetchInterval?: (data: T | undefined) => number | false } = {},
): QueryResult<T> {
  const enabled = options.enabled ?? true;
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => fetcher(signal),
    enabled,
    placeholderData: keepPreviousData,
    refetchInterval: options.refetchInterval
      ? (current) => options.refetchInterval?.(current.state.data) ?? false
      : undefined,
  });
  const retry = () => void query.refetch();

  if (!enabled) return { status: 'idle', retry };
  // A failed background refetch keeps showing the data already on screen (an editor or a page of
  // answers must not vanish over a blip); only a 404 replaces it, since that item is gone, and a
  // 402, since the student's plan is gone and the screen must show the plan gate.
  const gone = hasCode(query.error, 'NOT_FOUND') || hasCode(query.error, 'PLAN_REQUIRED');
  const keepData = query.data !== undefined && !query.isPlaceholderData && !gone;
  // A retry after an error keeps `status: 'error'` while it runs; show it as loading instead.
  if (query.isError && !query.isFetching && !keepData) return { status: 'error', error: query.error, retry };
  if (query.isPlaceholderData || query.data === undefined) {
    return { status: 'loading', staleData: query.data, retry };
  }
  return { status: 'success', data: query.data, retry };
}
