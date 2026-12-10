'use client';

import { useEffect, type RefObject } from 'react';

/**
 * After a refusal, the first marked field comes into view with the focus on it. A mark inside a
 * closed "Parâmetros avançados" opens the section first.
 */
export function useRevealInvalid(form: RefObject<HTMLFormElement | null>, errors: Record<string, string>) {
  useEffect(() => {
    if (!Object.keys(errors).length) return;
    const first = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!first) return;
    const section = first.closest('details');
    if (section) section.open = true;
    first.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    first.focus({ preventScroll: true });
  }, [form, errors]);
}
