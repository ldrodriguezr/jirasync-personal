// Lets any screen know that tasks changed somewhere else in the app
// (quick add, task modal, …) so lists can refresh without a page reload.

type Listener = () => void;
const listeners = new Set<Listener>();

export function emitIssuesChanged(): void {
  listeners.forEach((l) => l());
}

export function onIssuesChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
