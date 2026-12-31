import React, { useEffect, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useApp } from '../context/AppContext';

/** Second login step: asks for the 6-digit code of the authenticator app. */
export default function MfaChallengePage() {
  const { signOut } = useApp();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length !== 6 || loading) return;
    setLoading(true);
    setError('');
    const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
    const factor = factors?.totp.find((f) => f.status === 'verified');
    if (listError || !factor) {
      setError('No se pudo comprobar el código. Intentá de nuevo.');
      setLoading(false);
      return;
    }
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    setLoading(false);
    if (verifyError) {
      setError('Código incorrecto o vencido.');
      setCode('');
      inputRef.current?.focus();
    }
    // On success Supabase emits a new session and the app loads by itself.
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-sidebar px-4">
      <form onSubmit={submit} className="w-full max-w-sm bg-white dark:bg-gray-900 rounded-2xl shadow-2xl p-8">
        <ShieldCheck size={32} className="text-blue-600 mb-3" aria-hidden="true" />
        <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-1">Verificación en dos pasos</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">Escribí el código de 6 dígitos de tu app de autenticación.</p>

        {error && (
          <div role="alert" className="mb-4 p-3 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-lg text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <input
          ref={inputRef}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          aria-label="Código de 6 dígitos"
          placeholder="000000"
          className="w-full border border-gray-300 dark:border-gray-700 rounded-lg px-3 py-3 text-center text-2xl tracking-[0.4em] font-mono text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />

        <button
          type="submit"
          disabled={code.length !== 6 || loading}
          className="mt-4 w-full bg-blue-600 text-white rounded-lg py-2.5 text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors"
        >
          {loading ? 'Comprobando…' : 'Entrar'}
        </button>
        <button type="button" onClick={signOut} className="mt-3 w-full text-sm text-gray-500 dark:text-gray-400 hover:underline">
          Usar otra cuenta
        </button>
      </form>
    </div>
  );
}
