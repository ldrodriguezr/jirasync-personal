import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { getProfile, getProjects, upsertProfile } from '../lib/db';
import type { Profile, Project } from '../types';

interface AppContextType {
  user: Profile | null;
  loading: boolean;
  /** Signed in with the password, but the two-step code is still missing. */
  mfaRequired: boolean;
  projects: Project[];
  /** Project shown on the board and calendar, and the default for new tasks. */
  activeProject: Project | null;
  setActiveProject: (p: Project | null) => void;
  refreshProjects: () => Promise<void>;
  refreshUser: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AppContext = createContext<AppContextType | null>(null);
const ACTIVE_PROJECT_KEY = 'jirasync_active_project';

interface AuthUser {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}

function fallbackProfile(authUser: AuthUser): Profile {
  return {
    id: authUser.id,
    email: authUser.email ?? '',
    full_name: (authUser.user_metadata?.['full_name'] as string) ?? null,
    avatar_url: null,
    created_at: new Date().toISOString(),
  };
}

async function resolveProfile(authUser: AuthUser): Promise<Profile> {
  let profile = await getProfile(authUser.id);
  if (!profile) {
    const { id, email, full_name } = fallbackProfile(authUser);
    await upsertProfile({ id, email, full_name });
    profile = await getProfile(authUser.id);
  }
  return profile ?? fallbackProfile(authUser);
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProject, setActiveProjectState] = useState<Project | null>(null);

  const refreshProjects = useCallback(async () => {
    const data = await getProjects();
    setProjects(data);
    const savedId = localStorage.getItem(ACTIVE_PROJECT_KEY);
    setActiveProjectState(data.find((p) => p.id === savedId) ?? data[0] ?? null);
  }, []);

  const setActiveProject = useCallback((p: Project | null) => {
    setActiveProjectState(p);
    if (p) localStorage.setItem(ACTIVE_PROJECT_KEY, p.id);
    else localStorage.removeItem(ACTIVE_PROJECT_KEY);
  }, []);

  const refreshUser = useCallback(async () => {
    const { data } = await supabase.auth.getUser();
    if (data.user) setUser(await resolveProfile(data.user));
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  useEffect(() => {
    let mounted = true;
    let loadedFor: string | null = null;

    const load = async (authUser: AuthUser | null) => {
      if (!authUser) {
        loadedFor = null;
        setUser(null);
        setProjects([]);
        setActiveProjectState(null);
        setMfaRequired(false);
        setLoading(false);
        return;
      }
      if (loadedFor === authUser.id) return; // token refreshes re-emit the same user

      // With two-step verification on, the database rejects everything until
      // the code is entered, so ask for it before loading any data.
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (!mounted) return;
      if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
        setUser(fallbackProfile(authUser));
        setMfaRequired(true);
        setLoading(false);
        return;
      }
      setMfaRequired(false);

      loadedFor = authUser.id;
      try {
        const profile = await resolveProfile(authUser);
        if (!mounted) return;
        setUser(profile);
        await refreshProjects();
      } catch (e) {
        console.error('session load error:', e);
        if (mounted) setUser(fallbackProfile(authUser));
      } finally {
        if (mounted) setLoading(false);
      }
    };

    // onAuthStateChange fires INITIAL_SESSION on subscribe, so it covers the first load too.
    // Work is deferred with setTimeout because Supabase forbids awaiting its own
    // client inside this callback (it would deadlock the auth lock).
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setTimeout(() => { if (mounted) load(session?.user ?? null); }, 0);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [refreshProjects]);

  return (
    <AppContext.Provider
      value={{ user, loading, mfaRequired, projects, activeProject, setActiveProject, refreshProjects, refreshUser, signOut }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
