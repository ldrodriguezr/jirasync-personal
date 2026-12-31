import { useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { onIssuesChanged } from '../lib/events';

const REFRESH_DEBOUNCE_MS = 400;

/**
 * Calls `onRefresh` whenever tasks change: from another device or tab (Supabase
 * Realtime on jira.issues) or from elsewhere in this app (quick add, modal).
 * Bursts of events trigger a single refresh.
 */
export function useIssuesRefresh(onRefresh: () => void) {
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => refreshRef.current(), REFRESH_DEBOUNCE_MS);
    };

    const channel = supabase
      .channel('issues-changes')
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .on('postgres_changes' as any, { event: '*', schema: 'jira', table: 'issues' }, schedule)
      .subscribe();
    const off = onIssuesChanged(() => refreshRef.current());

    return () => {
      if (timer) clearTimeout(timer);
      off();
      supabase.removeChannel(channel);
    };
  }, []);
}
