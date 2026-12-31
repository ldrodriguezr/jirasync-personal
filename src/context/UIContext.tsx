import { createContext, useContext } from 'react';

export interface QuickAddDefaults {
  dueDate?: string | null;
  projectId?: string;
}

interface UIContextType {
  /** Opens the task detail dialog. */
  openIssue: (id: string) => void;
  /** Opens the quick-capture dialog. */
  openQuickAdd: (defaults?: QuickAddDefaults) => void;
}

export const UIContext = createContext<UIContextType | null>(null);

export function useUI() {
  const ctx = useContext(UIContext);
  if (!ctx) throw new Error('useUI must be used inside AppShell');
  return ctx;
}
