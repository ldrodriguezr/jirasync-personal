import React, { useCallback, useEffect, useState } from 'react';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import Button from '../ui/Button';
import { inputClass, labelClass } from '../ui/styles';

interface Enrollment {
  factorId: string;
  qr: string;
  secret: string;
}

/** Turn two-step verification (authenticator app) on or off. */
export default function TwoFactorSettings() {
  const [verifiedId, setVerifiedId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    setVerifiedId(data?.totp.find((f) => f.status === 'verified')?.id ?? null);
    setLoaded(true);
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const start = async () => {
    setBusy(true);
    setError('');
    // A previous attempt that was never confirmed would block a new one.
    const { data: existing } = await supabase.auth.mfa.listFactors();
    for (const f of existing?.all ?? []) {
      if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data, error: enrollError } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'MyTask' });
    setBusy(false);
    if (enrollError || !data) {
      setError('No se pudo iniciar la activación. Intentá de nuevo.');
      return;
    }
    setEnrollment({ factorId: data.id, qr: qrDataUrl(data.totp.qr_code), secret: data.totp.secret });
  };

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollment || code.length !== 6) return;
    setBusy(true);
    setError('');
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId: enrollment.factorId, code });
    setBusy(false);
    if (verifyError) {
      setError('Código incorrecto. Revisá la hora del teléfono y probá con el siguiente código.');
      setCode('');
      return;
    }
    setEnrollment(null);
    setCode('');
    refresh();
  };

  const disable = async () => {
    if (!verifiedId || !confirmDialog()) return;
    setBusy(true);
    const { error: unenrollError } = await supabase.auth.mfa.unenroll({ factorId: verifiedId });
    setBusy(false);
    if (unenrollError) setError('No se pudo desactivar.');
    else refresh();
  };

  return (
    <div>
      <span className={labelClass}>Verificación en dos pasos</span>
      {!loaded ? (
        <p className="text-sm text-gray-400">Cargando…</p>
      ) : verifiedId ? (
        <div className="flex items-center gap-2">
          <ShieldCheck size={16} className="text-green-600 dark:text-green-400 flex-shrink-0" aria-hidden="true" />
          <p className="flex-1 text-sm text-gray-700 dark:text-gray-300">Activada. Al entrar se pide un código.</p>
          <Button variant="ghost" size="sm" onClick={disable} loading={busy}>Desactivar</Button>
        </div>
      ) : enrollment ? (
        <form onSubmit={confirm} className="space-y-3">
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Escaneá el código con una app de autenticación (Google Authenticator, Microsoft Authenticator, 1Password…) y escribí el número que te muestra.
          </p>
          <img src={enrollment.qr} alt="Código QR para la app de autenticación" className="w-40 h-40 bg-white p-2 rounded-lg mx-auto" />
          <p className="text-[11px] text-gray-500 dark:text-gray-400 text-center break-all">
            ¿No podés escanear? Clave manual: <span className="font-mono select-all">{enrollment.secret}</span>
          </p>
          <div className="flex gap-2">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000000"
              aria-label="Código de 6 dígitos"
              className={`${inputClass} font-mono tracking-widest text-center`}
            />
            <Button type="submit" loading={busy} disabled={code.length !== 6}>Confirmar</Button>
          </div>
        </form>
      ) : (
        <div className="flex items-start gap-2">
          <ShieldAlert size={16} className="text-amber-500 flex-shrink-0 mt-0.5" aria-hidden="true" />
          <p className="flex-1 text-sm text-gray-600 dark:text-gray-300">
            Desactivada. Con ella, la contraseña sola no alcanza para entrar.
          </p>
          <Button variant="secondary" size="sm" onClick={start} loading={busy}>Activar</Button>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}

/** The QR arrives as SVG markup (sometimes already prefixed as a data URL); encode it so characters like # do not break the image. */
function qrDataUrl(qr: string): string {
  const svg = qr.replace(/^data:image\/svg\+xml;utf-?8,/i, '');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function confirmDialog(): boolean {
  return confirm('¿Desactivar la verificación en dos pasos? La cuenta quedará protegida solo por la contraseña.');
}
