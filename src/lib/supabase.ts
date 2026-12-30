import { createClient } from '@supabase/supabase-js';
import { reportError } from './notify';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!url || !key) {
  throw new Error(
    'Missing Supabase env vars. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your .env file.'
  );
}

// PostgREST answers ".single()" on zero rows with this code; callers treat it as "not found".
const NOT_FOUND = 'PGRST116';

/**
 * Every database call goes through here, so a failed read or write always
 * surfaces as a toast instead of silently leaving the UI unchanged.
 */
const fetchWithErrorReporting: typeof fetch = async (input, init) => {
  let res: Response;
  try {
    res = await fetch(input, init);
  } catch (err) {
    reportError('No connection to the server. Your change may not have been saved.');
    throw err;
  }

  const requestUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!res.ok && requestUrl.includes('/rest/v1/')) {
    try {
      const body = await res.clone().json();
      if (body?.code !== NOT_FOUND) {
        reportError(`Database error: ${body?.message ?? res.statusText}`);
      }
    } catch {
      reportError(`Database error: ${res.status} ${res.statusText}`);
    }
  }
  return res;
};

export const supabase = createClient(url, key, {
  global: { fetch: fetchWithErrorReporting },
});
