import { useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';

/**
 * Subscribes to real-time changes on the jira.issues table for a given project.
 * Calls `onRefresh` after INSERT, UPDATE or DELETE events. Bursts of events
 * (e.g. re-ordering a column updates several rows) trigger a single refresh.
 *
 * Requirements: enable Realtime on the `jira.issues` table in your Supabase project
 * (Database → Replication → supabase_realtime publication → add jira.issues).
 */
const REFRESH_DEBOUNCE_MS = 400;

export function useRealtimeIssues(projectId: string | null, onRefresh: () => void) {
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;

  useEffect(() => {
    if (!projectId) return;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const channel = supabase
      .channel(`issues-${projectId}`)
      .on(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        'postgres_changes' as any,
        {
          event: '*',
          schema: 'jira',
          table: 'issues',
          filter: `project_id=eq.${projectId}`,
        },
        () => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => refreshRef.current(), REFRESH_DEBOUNCE_MS);
        }
      )
      .subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [projectId]);
}
