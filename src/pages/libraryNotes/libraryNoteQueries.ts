import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/queryClient';

/** Refreshes every library-note list and the categories of both roles (UI spec F5d.0, "Data refresh"). */
export function useRefreshLibraryNotes() {
  const client = useQueryClient();
  return useCallback(() => void client.invalidateQueries({ queryKey: queryKeys.libraryNotes.all }), [client]);
}
