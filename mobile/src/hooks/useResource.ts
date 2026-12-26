import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { errorMessage } from '../api/api';

interface ResourceState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  refreshing: boolean;
}

/**
 * Small data-loading hook with pull-to-refresh, silent refresh on screen focus
 * and stale-response protection. `loader` is always called through a ref so
 * screens can pass inline async functions without causing request loops.
 */
export function useResource<T>(loader: () => Promise<T>, deps: readonly unknown[]) {
  const [state, setState] = useState<ResourceState<T>>({
    data: null,
    error: null,
    loading: true,
    refreshing: false
  });
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const seq = useRef(0);
  const loadedOnce = useRef(false);
  const firstFocus = useRef(true);

  const run = useCallback(async (mode: 'load' | 'refresh' | 'silent') => {
    const id = ++seq.current;
    setState((s) => ({
      ...s,
      loading: mode === 'load' ? !loadedOnce.current || s.data === null : false,
      refreshing: mode === 'refresh',
      error: mode === 'load' ? null : s.error
    }));
    try {
      const data = await loaderRef.current();
      if (id !== seq.current) return;
      loadedOnce.current = true;
      setState({ data, error: null, loading: false, refreshing: false });
    } catch (err) {
      if (id !== seq.current) return;
      setState((s) => ({ ...s, error: errorMessage(err), loading: false, refreshing: false }));
    }
  }, []);

  useEffect(() => {
    loadedOnce.current = false;
    run('load');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      run(loadedOnce.current ? 'silent' : 'load');
    }, [run])
  );

  const mutate = useCallback((updater: (previous: T | null) => T | null) => {
    setState((s) => ({ ...s, data: updater(s.data) }));
  }, []);

  return {
    ...state,
    reload: useCallback(() => run('load'), [run]),
    refresh: useCallback(() => run('refresh'), [run]),
    mutate
  };
}
