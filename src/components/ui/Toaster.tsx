import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { subscribeToasts, type Toast } from '../../lib/notify';

const VISIBLE_MS = 6000;

export default function Toaster() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => subscribeToasts((toast) => {
    setToasts((prev) => [...prev.slice(-2), toast]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== toast.id)), VISIBLE_MS);
  }), []);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-sm" role="alert">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="flex items-start gap-2 bg-red-600 text-white text-sm rounded-lg shadow-lg px-3 py-2.5"
        >
          <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" />
          <span className="flex-1 break-words">{t.message}</span>
          <button
            onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
            className="opacity-80 hover:opacity-100"
            aria-label="Dismiss"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
