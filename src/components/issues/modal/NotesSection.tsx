import React, { useState } from 'react';
import { Send, X } from 'lucide-react';
import { addComment, deleteComment } from '../../../lib/db';
import { inputClass } from '../../ui/styles';
import type { Issue, Profile } from '../../../types';

export default function NotesSection({ issue, user, onChanged }: { issue: Issue; user: Profile; onChanged: () => void }) {
  const [body, setBody] = useState('');
  const notes = [...(issue.comments ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));

  const add = async () => {
    if (!body.trim()) return;
    await addComment({
      issue_id: issue.id,
      author_id: user.id,
      author_name: user.full_name ?? user.email,
      body: body.trim(),
    });
    setBody('');
    onChanged();
  };

  return (
    <section>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-2">Notas</h3>
      <ul className="space-y-2">
        {notes.map((n) => (
          <li key={n.id} className="group rounded-lg bg-gray-50 dark:bg-gray-800/60 px-3 py-2">
            <div className="flex items-start gap-2">
              <p className="flex-1 text-sm text-gray-800 dark:text-gray-200 whitespace-pre-wrap break-words">{n.body}</p>
              <button
                onClick={async () => { await deleteComment(n.id); onChanged(); }}
                className="p-0.5 text-gray-400 hover:text-red-500 sm:opacity-0 group-hover:opacity-100 focus:opacity-100"
                aria-label="Borrar nota"
              >
                <X size={13} />
              </button>
            </div>
            <p className="text-[10px] text-gray-400 mt-1">
              {new Date(n.created_at).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' })}
            </p>
          </li>
        ))}
      </ul>
      <div className="flex gap-2 mt-2">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) add(); }}
          placeholder="Escribir una nota…"
          rows={2}
          className={`${inputClass} resize-none`}
        />
        <button onClick={add} disabled={!body.trim()} className="px-2 text-blue-600 dark:text-blue-400 disabled:text-gray-300 dark:disabled:text-gray-600 self-end pb-2" aria-label="Guardar nota">
          <Send size={16} />
        </button>
      </div>
    </section>
  );
}
