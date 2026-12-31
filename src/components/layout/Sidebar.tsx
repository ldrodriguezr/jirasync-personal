import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Calendar, ChevronDown, FolderOpen, Layers, LogOut, Moon, Plus, Search, Settings, Sun, Sunrise, Zap } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useTheme } from '../../context/ThemeContext';

export const NAV = [
  { to: '/hoy',             label: 'Hoy',              Icon: Sunrise },
  { to: '/tablero',         label: 'Tablero',          Icon: Layers },
  { to: '/calendario',      label: 'Calendario',       Icon: Calendar },
  { to: '/proyectos',       label: 'Proyectos',        Icon: FolderOpen },
  { to: '/automatizaciones', label: 'Automatizaciones', Icon: Zap },
];

interface SidebarProps {
  onOpenPalette: () => void;
  onOpenSettings: () => void;
  onNavigate: () => void;
}

const subtle = 'text-gray-400 hover:text-white hover:bg-sidebar-hover transition-colors';

export default function Sidebar({ onOpenPalette, onOpenSettings, onNavigate }: SidebarProps) {
  const { user, activeProject, projects, setActiveProject, signOut } = useApp();
  const { theme, toggle } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();

  return (
    <aside className="w-60 h-full bg-sidebar flex flex-col py-4 gap-2">
      <div className="px-4 mb-1 flex items-center gap-2">
        <div className="w-7 h-7 rounded bg-blue-600 flex items-center justify-center">
          <span className="text-white font-bold text-sm">M</span>
        </div>
        <span className="text-white font-bold tracking-wide text-sm">MyTask</span>
        <button onClick={toggle} className={`ml-auto p-1.5 rounded-md ${subtle}`} aria-label={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}>
          {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
        </button>
      </div>

      <div className="px-3">
        <button onClick={onOpenPalette} className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-md bg-sidebar-hover text-xs ${subtle}`}>
          <Search size={12} />
          <span className="flex-1 text-left">Buscar…</span>
          <kbd className="text-[9px] bg-black/20 px-1.5 py-0.5 rounded font-mono hidden md:inline">Ctrl K</kbd>
        </button>
      </div>

      <nav className="px-3 flex flex-col gap-0.5 mt-1">
        {NAV.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors
              ${isActive ? 'bg-sidebar-active text-white font-medium' : 'text-gray-400 hover:text-white hover:bg-sidebar-hover'}`
            }
          >
            <Icon size={16} />
            {label}
          </NavLink>
        ))}
      </nav>

      {/* Project used by Tablero and Calendario */}
      <div className="px-3 mt-3 relative">
        <p className="px-1 mb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-500">Proyecto</p>
        <button
          onClick={() => setMenuOpen((v) => !v)}
          aria-expanded={menuOpen}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-sidebar-hover hover:bg-sidebar-active text-white text-sm transition-colors"
        >
          <span className="flex items-center gap-2 truncate">
            {activeProject ? (
              <>
                <span className="w-3 h-3 rounded-sm flex-shrink-0" style={{ backgroundColor: activeProject.color }} />
                <span className="truncate">{activeProject.name}</span>
              </>
            ) : (
              <span className="text-gray-400">Sin proyecto</span>
            )}
          </span>
          <ChevronDown size={14} className="flex-shrink-0 text-gray-400" />
        </button>
        {menuOpen && (
          <div className="absolute left-3 right-3 top-full mt-1 z-50 bg-white dark:bg-gray-800 rounded-lg shadow-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
            {projects.map((p) => (
              <button
                key={p.id}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-800 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700"
                onClick={() => { setActiveProject(p); setMenuOpen(false); }}
              >
                <span className="w-3 h-3 rounded-sm flex-shrink-0" style={{ backgroundColor: p.color }} />
                <span className="truncate">{p.name}</span>
              </button>
            ))}
            <button
              className="w-full flex items-center gap-2 px-3 py-2 text-sm text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-gray-700 border-t border-gray-100 dark:border-gray-700"
              onClick={() => { setMenuOpen(false); onNavigate(); navigate('/proyectos'); }}
            >
              <Plus size={14} /> Nuevo proyecto
            </button>
          </div>
        )}
      </div>

      <div className="flex-1" />

      <div className="px-3 border-t border-white/10 pt-3 flex items-center gap-2">
        <div className="w-7 h-7 rounded-full bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center flex-shrink-0">
          {(user?.full_name ?? user?.email ?? '?').charAt(0).toUpperCase()}
        </div>
        <p className="flex-1 min-w-0 text-white text-xs truncate">{user?.full_name ?? user?.email}</p>
        <button onClick={onOpenSettings} className={`p-1.5 rounded ${subtle}`} aria-label="Ajustes"><Settings size={14} /></button>
        <button onClick={signOut} className={`p-1.5 rounded ${subtle}`} aria-label="Cerrar sesión"><LogOut size={14} /></button>
      </div>
    </aside>
  );
}
