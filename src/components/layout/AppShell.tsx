import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Menu, Plus } from 'lucide-react';
import Sidebar, { NAV } from './Sidebar';
import SettingsModal from './SettingsModal';
import CommandPalette from '../ui/CommandPalette';
import QuickAdd from '../issues/QuickAdd';
import IssueModal from '../issues/modal/IssueModal';
import { UIContext, type QuickAddDefaults } from '../../context/UIContext';
import { useApp } from '../../context/AppContext';
import { useSmartNotifications } from '../../hooks/useSmartNotifications';

const isTyping = (e: KeyboardEvent) => {
  const el = e.target as HTMLElement | null;
  return !!el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable);
};

export default function AppShell({ children }: { children: React.ReactNode }) {
  const { user } = useApp();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [openIssueId, setOpenIssueId] = useState<string | null>(null);
  const [quickAdd, setQuickAdd] = useState<{ open: boolean; defaults?: QuickAddDefaults }>({ open: false });

  useSmartNotifications(!!user);

  const openQuickAdd = useCallback((defaults?: QuickAddDefaults) => setQuickAdd({ open: true, defaults }), []);
  const ui = useMemo(() => ({ openIssue: setOpenIssueId, openQuickAdd }), [openQuickAdd]);
  const anyDialog = paletteOpen || settingsOpen || quickAdd.open || !!openIssueId;

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (!anyDialog && !isTyping(e) && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        openQuickAdd();
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [anyDialog, openQuickAdd]);

  return (
    <UIContext.Provider value={ui}>
      <div className="flex h-dvh overflow-hidden">
        {/* Desktop sidebar */}
        <div className="hidden md:block flex-shrink-0">
          <Sidebar
            onOpenPalette={() => setPaletteOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
            onNavigate={() => {}}
          />
        </div>

        {/* Phone drawer */}
        {drawerOpen && (
          <div className="md:hidden fixed inset-0 z-40 flex">
            <Sidebar
              onOpenPalette={() => { setDrawerOpen(false); setPaletteOpen(true); }}
              onOpenSettings={() => { setDrawerOpen(false); setSettingsOpen(true); }}
              onNavigate={() => setDrawerOpen(false)}
            />
            <div className="flex-1 bg-black/50" onClick={() => setDrawerOpen(false)} />
          </div>
        )}

        <main className="flex-1 min-w-0 overflow-y-auto bg-gray-100 dark:bg-gray-950 pb-20 md:pb-0">
          {children}
        </main>

        {/* Phone bottom bar */}
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-800 flex items-stretch pb-[env(safe-area-inset-bottom)]">
          {NAV.slice(0, 2).map((item) => <Tab key={item.to} {...item} />)}
          <div className="flex-1 flex justify-center">
            <button
              onClick={() => openQuickAdd()}
              aria-label="Nueva tarea"
              className="-mt-5 w-14 h-14 rounded-full bg-blue-600 text-white shadow-lg flex items-center justify-center active:scale-95 transition-transform"
            >
              <Plus size={26} />
            </button>
          </div>
          <Tab {...NAV[2]} />
          <button onClick={() => setDrawerOpen(true)} className="flex-1 flex flex-col items-center gap-0.5 py-2 text-[10px] text-gray-500 dark:text-gray-400">
            <Menu size={20} />
            Más
          </button>
        </nav>

        {/* Desktop quick-add button */}
        <button
          onClick={() => openQuickAdd()}
          title="Nueva tarea (N)"
          aria-label="Nueva tarea"
          className="hidden md:flex fixed bottom-6 right-6 z-30 w-12 h-12 rounded-full bg-blue-600 hover:bg-blue-700 text-white shadow-lg items-center justify-center transition-colors"
        >
          <Plus size={22} />
        </button>

        <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
        <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
        <QuickAdd open={quickAdd.open} defaults={quickAdd.defaults} onClose={() => setQuickAdd({ open: false })} />
        {openIssueId && <IssueModal issueId={openIssueId} onClose={() => setOpenIssueId(null)} />}
      </div>
    </UIContext.Provider>
  );
}

function Tab({ to, label, Icon }: (typeof NAV)[number]) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `flex-1 flex flex-col items-center gap-0.5 py-2 text-[10px]
        ${isActive ? 'text-blue-600 dark:text-blue-400 font-semibold' : 'text-gray-500 dark:text-gray-400'}`
      }
    >
      <Icon size={20} />
      {label}
    </NavLink>
  );
}
