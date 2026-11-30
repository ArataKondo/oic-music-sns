import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

type Read = (current: () => boolean, pulled: boolean) => Promise<void>;

// Route changes and writes invalidate older reads without blocking user actions.
export function useScreenRefresh(route: string, read: Read) {
  const latest = useRef(read);
  useLayoutEffect(() => { latest.current = read; });
  const pending = useRef<Promise<void> | null>(null);
  const revision = useRef(0);
  const [refreshing, setRefreshing] = useState(false);
  const invalidate = useCallback(() => {
    revision.current++;
    pending.current = null;
    setRefreshing(false);
  }, []);
  const refresh = useCallback((pulled = false) => {
    if (pulled) setRefreshing(true);
    if (pending.current) return pending.current;
    const version = revision.current;
    const current = () => version === revision.current;
    const request = latest.current(current, pulled).finally(() => {
      if (current()) {
        pending.current = null;
        setRefreshing(false);
      }
    });
    pending.current = request;
    return request;
  }, []);
  useLayoutEffect(() => {
    invalidate();
    return () => { revision.current++; pending.current = null; };
  }, [route, invalidate]);
  useEffect(() => {
    void refresh();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void refresh();
    }, 60_000);
    return () => { subscription.remove(); clearInterval(timer); };
  }, [refresh, route]);
  return {refreshing, pull: () => { void refresh(true); }, invalidate};
}
