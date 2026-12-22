import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';

/**
 * Small data-loading hook: runs an async loader on mount and whenever `deps` change.
 * `reload(true)` refreshes silently (keeps the current data on screen).
 */
export function useApi<T>(load: () => Promise<T>, deps: DependencyList = []) {
  const loadRef = useRef(load);
  loadRef.current = load;
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(
    async (silent = false): Promise<T | null> => {
      if (!silent) setLoading(true);
      try {
        const result = await loadRef.current();
        setData(result);
        setError(null);
        return result;
      } catch (err: any) {
        setError(err?.message ?? 'Could not load data');
        return null;
      } finally {
        setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    deps,
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, loading, error, reload, setData };
}

/** Format a date/time for display in a compact table cell. */
export function shortRef(id?: string | null): string {
  return id ? id.slice(0, 8).toUpperCase() : '—';
}
