import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DragDropContext, Draggable, Droppable, type DropResult } from '@hello-pangea/dnd';
import { Archive, Plus } from 'lucide-react';
import { createIssue, getIssues, runAutomations, saveIssuePositions } from '../lib/db';
import { emitIssuesChanged } from '../lib/events';
import { useApp } from '../context/AppContext';
import { useUI } from '../context/UIContext';
import { useIssuesRefresh } from '../hooks/useRealtimeIssues';
import IssueCard from '../components/issues/IssueCard';
import NoProject from '../components/layout/NoProject';
import { inputClass } from '../components/ui/styles';
import { PRIORITIES, STATUSES, type Issue, type IssueStatus } from '../types';

export default function BoardPage() {
  const { activeProject } = useApp();
  const { openIssue } = useUI();
  const [issues, setIssues] = useState<Issue[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [priority, setPriority] = useState('');
  const [search, setSearch] = useState('');
  const [addingTo, setAddingTo] = useState<IssueStatus | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const addRef = useRef<HTMLInputElement>(null);
  const projectId = activeProject?.id;

  const load = useCallback(async () => {
    if (!projectId) return;
    setIssues(await getIssues(projectId, showArchived));
  }, [projectId, showArchived]);

  useEffect(() => { setIssues([]); load(); }, [load]);
  useIssuesRefresh(load);
  useEffect(() => { if (addingTo) addRef.current?.focus(); }, [addingTo]);

  // On phones one column fills the screen: start at the first one that has tasks.
  const scrolledFor = useRef<string | null>(null);
  useEffect(() => {
    if (!projectId || issues.length === 0 || scrolledFor.current === projectId) return;
    scrolledFor.current = projectId;
    if (window.innerWidth >= 640) return;
    const first = STATUSES.find((s) => issues.some((i) => i.status === s.value));
    document.getElementById(`col-${first?.value}`)?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [issues, projectId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return issues.filter((i) =>
      (!priority || i.priority === priority) &&
      (!q || i.title.toLowerCase().includes(q) || i.ticket_id.toLowerCase().includes(q))
    );
  }, [issues, priority, search]);

  const quickAdd = async (status: IssueStatus) => {
    if (!newTitle.trim() || !projectId) { setAddingTo(null); return; }
    const title = newTitle.trim();
    setNewTitle('');
    if (await createIssue({ project_id: projectId, title, status })) emitIssuesChanged();
  };

  const handleDragEnd = async (result: DropResult) => {
    const { draggableId, source, destination } = result;
    if (!destination || !projectId) return;
    if (source.droppableId === destination.droppableId && source.index === destination.index) return;

    const newStatus = destination.droppableId as IssueStatus;
    const issue = issues.find((i) => i.id === draggableId);
    if (!issue) return;
    const prevStatus = issue.status;

    // The drop index refers to the cards currently visible in the column
    // (filters applied), so find the visible card we were dropped in front of.
    const visibleTarget = filtered.filter((i) => i.status === newStatus && i.id !== draggableId);
    const before = visibleTarget[destination.index];
    const column = issues.filter((i) => i.status === newStatus && i.id !== draggableId);
    const insertAt = before ? column.findIndex((i) => i.id === before.id) : column.length;
    column.splice(insertAt, 0, { ...issue, status: newStatus });

    const changes = column
      .map((i, index) => ({ issue: i, order_rank: index }))
      .filter(({ issue: i, order_rank }) => i.id === draggableId || i.order_rank !== order_rank)
      .map(({ issue: i, order_rank }) => ({
        id: i.id,
        order_rank,
        ...(i.id === draggableId && prevStatus !== newStatus ? { status: newStatus } : {}),
      }));

    // Optimistic update, rolled back if the server rejects it.
    const previous = issues;
    const ranks = new Map(column.map((i, index) => [i.id, index]));
    setIssues((prev) =>
      prev
        .map((i) =>
          ranks.has(i.id)
            ? { ...i, status: i.id === draggableId ? newStatus : i.status, order_rank: ranks.get(i.id)! }
            : i
        )
        .sort((a, b) => a.order_rank - b.order_rank)
    );

    if (!(await saveIssuePositions(changes))) {
      setIssues(previous);
      return;
    }
    if (prevStatus !== newStatus) {
      await runAutomations(projectId, { ...issue, status: newStatus }, 'status_changed', { from: prevStatus, to: newStatus });
      load(); // a recurring task may have spawned its next occurrence
    }
  };

  if (!activeProject) return <NoProject />;

  return (
    <div className="flex flex-col h-full">
      <div className="flex flex-wrap items-center gap-2 px-4 sm:px-6 py-3 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 flex-shrink-0">
        <h1 className="text-lg font-bold text-gray-900 dark:text-gray-100 mr-auto truncate">{activeProject.name}</h1>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filtrar…"
          aria-label="Filtrar tareas"
          className={`${inputClass} !w-32 sm:!w-44 !py-1.5`}
        />
        <select value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Prioridad" className={`${inputClass} !w-auto !py-1.5`}>
          <option value="">Toda prioridad</option>
          {PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
        <button
          onClick={() => setShowArchived((v) => !v)}
          aria-pressed={showArchived}
          title={showArchived ? 'Ocultar archivadas' : 'Mostrar archivadas'}
          className={`p-2 rounded-lg border transition-colors
            ${showArchived
              ? 'bg-blue-600 border-blue-600 text-white'
              : 'border-gray-300 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'}`}
        >
          <Archive size={14} />
        </button>
      </div>

      <div className="flex-1 overflow-x-auto overflow-y-hidden snap-x snap-mandatory sm:snap-none">
        <DragDropContext onDragEnd={handleDragEnd}>
          <div className="flex gap-3 h-full p-4 sm:p-6 w-max">
            {STATUSES.map(({ value: status, label, dot }) => {
              const column = filtered.filter((i) => i.status === status);
              return (
                <div key={status} id={`col-${status}`} className="flex flex-col w-[82vw] sm:w-72 flex-shrink-0 snap-center max-h-full">
                  <div className="flex items-center gap-2 mb-2 px-1">
                    <span className={`w-2.5 h-2.5 rounded-full ${dot}`} />
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-600 dark:text-gray-300">{label}</h2>
                    <span className="text-xs text-gray-400">{column.length}</span>
                    <button
                      onClick={() => { setAddingTo(status); setNewTitle(''); }}
                      className="ml-auto p-1 rounded text-gray-400 hover:text-blue-600 hover:bg-gray-200 dark:hover:bg-gray-800"
                      aria-label={`Agregar tarea en ${label}`}
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                  <Droppable droppableId={status}>
                    {(provided, snapshot) => (
                      <div
                        ref={provided.innerRef}
                        {...provided.droppableProps}
                        className={`flex-1 min-h-[6rem] overflow-y-auto rounded-xl p-2 space-y-2 transition-colors
                          ${snapshot.isDraggingOver ? 'bg-blue-100/70 dark:bg-blue-500/10' : 'bg-gray-200/60 dark:bg-gray-900'}`}
                      >
                        {addingTo === status && (
                          <input
                            ref={addRef}
                            value={newTitle}
                            onChange={(e) => setNewTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') quickAdd(status);
                              if (e.key === 'Escape') setAddingTo(null);
                            }}
                            onBlur={() => { quickAdd(status); setAddingTo(null); }}
                            placeholder="Título y Enter"
                            aria-label={`Nueva tarea en ${label}`}
                            className={inputClass}
                          />
                        )}
                        {column.map((issue, index) => (
                          <Draggable key={issue.id} draggableId={issue.id} index={index}>
                            {(drag) => (
                              <div ref={drag.innerRef} {...drag.draggableProps} {...drag.dragHandleProps}>
                                <IssueCard issue={issue} onClick={() => openIssue(issue.id)} />
                              </div>
                            )}
                          </Draggable>
                        ))}
                        {provided.placeholder}
                      </div>
                    )}
                  </Droppable>
                </div>
              );
            })}
          </div>
        </DragDropContext>
      </div>
    </div>
  );
}
