// Hooks utilitaires
import { useEffect, useState, useCallback } from 'react';

export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const load = useCallback(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    fn()
      .then((data) => { if (alive) setState({ loading: false, data, error: null }); })
      .catch((error) => { if (alive) setState({ loading: false, data: null, error }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    const cancel = load();
    return cancel;
  }, [load]);
  return { ...state, reload: load };
}

export function usePagination(initial = 1) {
  const [page, setPage] = useState(initial);
  return { page, setPage };
}
