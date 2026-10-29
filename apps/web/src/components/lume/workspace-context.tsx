'use client';

import { createContext, useContext, useLayoutEffect, useSyncExternalStore } from 'react';
import type { DocumentAsk } from '@/components/document/document-workspace';
import { canonicalCanvasHref, type CanvasResource, type LumeWorkspaceController, type ResourceAccess } from '@/lib/lume-workspace';
import { useCanvasActive } from './canvas-host';

export type WorkspaceActions = {
  controller: LumeWorkspaceController;
  navigate: (href: string) => Promise<boolean>;
  /** `beside`: the conversation opened it, so it shows in the right panel while the conversation stays. */
  openResource: (href: string, navigation?: number, beside?: boolean) => Promise<void>;
  invalidateResource: (access: ResourceAccess) => void;
  ask: (request: DocumentAsk) => Promise<void>;
  registerSender: (send: (text: string) => void) => () => void;
  conversationIntent: { id: string; serial: number } | null;
  /**
   * How the canvas shows on screen: `panel` beside the conversation, `maximized` at full width from
   * that panel, `page` at full width as the main area (a module, or a document opened from the Drive
   * or a case), `hidden` behind the conversation.
   */
  canvasLayout: CanvasLayout;
  /** Closes the right panel: a document saves and closes, and the conversation returns to the centre. */
  closeCanvas: () => Promise<void>;
  /** A document in the right panel takes the whole area, or gives the conversation its place back. */
  maximizeCanvas: (maximized: boolean) => void;
};
export type CanvasLayout = 'panel' | 'maximized' | 'page' | 'hidden';
export const WorkspaceContext = createContext<WorkspaceActions | null>(null);

export function useLumeWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error('LumeWorkspace is missing.');
  return value;
}

export function useLumeState() {
  const { controller } = useLumeWorkspace();
  return useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
}

/** Rendered only by loaders that have authorized the resource for the current person. */
export function CanvasResource({ resource }: { resource: CanvasResource }) {
  const active = useCanvasActive();
  const { controller } = useLumeWorkspace();
  const { href } = useLumeState();
  useLayoutEffect(() => {
    const current = canonicalCanvasHref(window.location.pathname + window.location.search);
    // The previous route's children can briefly return while the next route commits.
    if (!active || current !== resource.href || href !== resource.href) return;
    controller.dispatch({ type: 'authorized', resource });
    return () => controller.dispatch({ type: 'unavailable', href: resource.href });
  }, [active, controller, href, resource]);
  return null;
}
