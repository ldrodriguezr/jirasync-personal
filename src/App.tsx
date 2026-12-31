import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import AppShell from './components/layout/AppShell';
import AuthPage from './pages/AuthPage';
import MfaChallengePage from './pages/MfaChallengePage';
import Toaster from './components/ui/Toaster';

const TodayPage = lazy(() => import('./pages/TodayPage'));
const BoardPage = lazy(() => import('./pages/BoardPage'));
const CalendarPage = lazy(() => import('./pages/CalendarPage'));
const ProjectsPage = lazy(() => import('./pages/ProjectsPage'));
const AutomationsPage = lazy(() => import('./pages/AutomationsPage'));

function PageLoader() {
  return (
    <div className="flex items-center justify-center h-64">
      <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

function AppRoutes() {
  const { user, loading, mfaRequired } = useApp();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-sidebar">
        <div className="flex flex-col items-center gap-4">
          <div className="w-10 h-10 rounded-lg bg-blue-600 flex items-center justify-center">
            <span className="text-white font-bold text-xl">M</span>
          </div>
          <div className="w-6 h-6 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/auth" element={<AuthPage />} />
        <Route path="*" element={<Navigate to="/auth" replace />} />
      </Routes>
    );
  }

  if (mfaRequired) return <MfaChallengePage />;

  return (
    <AppShell>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/hoy" element={<TodayPage />} />
          <Route path="/tablero" element={<BoardPage />} />
          <Route path="/calendario" element={<CalendarPage />} />
          <Route path="/proyectos" element={<ProjectsPage />} />
          <Route path="/automatizaciones" element={<AutomationsPage />} />
          <Route path="*" element={<Navigate to="/hoy" replace />} />
        </Routes>
      </Suspense>
    </AppShell>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <AppRoutes />
        <Toaster />
      </AppProvider>
    </BrowserRouter>
  );
}
