import React, { useEffect, useState } from 'react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import { inputClass, labelClass } from '../ui/styles';
import { useApp } from '../../context/AppContext';
import { updateProfile } from '../../lib/db';
import TwoFactorSettings from './TwoFactorSettings';

export default function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, refreshUser } = useApp();
  const [name, setName] = useState('');
  const [digest, setDigest] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notifState, setNotifState] = useState<string>('default');

  useEffect(() => {
    if (!open || !user) return;
    setName(user.full_name ?? '');
    setDigest(user.digest_enabled ?? true);
    setNotifState('Notification' in window ? Notification.permission : 'unsupported');
  }, [open, user]);

  if (!user) return null;

  const save = async () => {
    setSaving(true);
    const ok = await updateProfile(user.id, { full_name: name.trim() || null, digest_enabled: digest });
    setSaving(false);
    if (ok) {
      await refreshUser();
      onClose();
    }
  };

  const askNotifications = async () => {
    setNotifState(await Notification.requestPermission());
  };

  return (
    <Modal open={open} onClose={onClose} title="Ajustes" size="sm">
      <div className="p-5 space-y-5">
        <label className="block">
          <span className={labelClass}>Tu nombre</span>
          <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        </label>

        <label className="flex items-start gap-3 cursor-pointer">
          <input type="checkbox" checked={digest} onChange={(e) => setDigest(e.target.checked)} className="mt-0.5 w-4 h-4 accent-blue-600" />
          <span>
            <span className="block text-sm font-medium text-gray-800 dark:text-gray-200">Correo de la mañana</span>
            <span className="block text-xs text-gray-500 dark:text-gray-400">
              Un aviso diario a {user.email} con cuántas tareas hay vencidas y para hoy (sin títulos). No se envía si no hay nada pendiente.
            </span>
          </span>
        </label>

        <TwoFactorSettings />

        <div>
          <span className={labelClass}>Avisos del navegador</span>
          {notifState === 'granted' && <p className="text-sm text-green-600 dark:text-green-400">Activados en este dispositivo.</p>}
          {notifState === 'denied' && (
            <p className="text-sm text-gray-500 dark:text-gray-400">Bloqueados. Se cambian en los permisos del sitio en el navegador.</p>
          )}
          {notifState === 'unsupported' && <p className="text-sm text-gray-500 dark:text-gray-400">Este navegador no los admite.</p>}
          {notifState === 'default' && <Button variant="secondary" size="sm" onClick={askNotifications}>Activar avisos</Button>}
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button onClick={save} loading={saving}>Guardar</Button>
        </div>
      </div>
    </Modal>
  );
}
