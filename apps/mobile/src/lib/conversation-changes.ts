import { useEffect, useRef } from 'react';

/** A conversation renamed or excluded on this phone, told to every screen that lists or shows it. */
export type ConversationChange = { type: 'renamed'; id: string; title: string } | { type: 'deleted'; id: string };

const listeners = new Set<(change: ConversationChange) => void>();

export function conversationChanged(change: ConversationChange) {
  for (const listener of [...listeners]) listener(change);
}

/** A list of conversations after the change: the new name in place, or the row gone. */
export function applyConversationChange<T extends { id: string; title: string }>(conversations: T[], change: ConversationChange): T[] {
  if (change.type === 'deleted') return conversations.filter(item => item.id !== change.id);
  return conversations.map(item => (item.id === change.id ? { ...item, title: change.title } : item));
}

/** Hears the changes while the screen is mounted: the side menu, the history and the open conversation. */
export function useConversationChanges(listener: (change: ConversationChange) => void) {
  const current = useRef(listener);
  useEffect(() => { current.current = listener; });
  useEffect(() => {
    const heard = (change: ConversationChange) => current.current(change);
    listeners.add(heard);
    return () => { listeners.delete(heard); };
  }, []);
}
