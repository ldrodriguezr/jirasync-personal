// Tiny pub/sub for user-facing error messages (rendered by <Toaster />).

export interface Toast {
  id: number;
  message: string;
}

type Listener = (toast: Toast) => void;

const listeners = new Set<Listener>();
const recent = new Map<string, number>();
let nextId = 1;

/** Shows an error toast. Identical messages within 4s are collapsed. */
export function reportError(message: string): void {
  const now = Date.now();
  const last = recent.get(message);
  if (last && now - last < 4000) return;
  recent.set(message, now);
  console.error(message);
  const toast = { id: nextId++, message };
  listeners.forEach((l) => l(toast));
}

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
