/**
 * "Novo pedido" on the sidebar asks Início for a fresh, focused composer. The request is a counter
 * kept outside React, so Início honors it whether it was mounted already or mounts afterwards.
 */
let requested = 0;
let honored = 0;
let draft = '';
const listeners = new Set<() => void>();

/** `text` starts the composer written: a playbook's `$id`, or an example the person will complete. */
export function requestNewRequest(text = '') {
  requested += 1;
  draft = typeof text === 'string' ? text : '';
  for (const listener of listeners) listener();
}

export function subscribeNewRequest(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const newRequestSerial = () => requested;
/** The text of the latest request. */
export const newRequestDraft = () => draft;
export const serverNewRequestSerial = () => 0;

/** The latest request a composer has taken; a composer mounting later starts from it. */
export const honoredNewRequest = () => honored;

/** Marks a request as taken. Idempotent, so a render that repeats it changes nothing. */
export function takeNewRequest(serial: number) {
  honored = Math.max(honored, serial);
}
