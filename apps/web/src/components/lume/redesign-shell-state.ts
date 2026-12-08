'use client';

import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useLumeState, useLumeWorkspace } from './workspace-context';
import { openPanelMode, resourceKey, type CanvasResource, type PanelMode } from '@/lib/lume-workspace';
import type { CanvasSubject, LumeActivity, Shell } from '@/components/shell/shell-context';
import { followModules, initialFollow } from '@/components/shell/module-tabs';

export function resourceSubject(resource: CanvasResource | null): CanvasSubject {
  if (!resource || resource.kind === 'module' && resource.slug === 'command-center') return { kind: 'office' };
  if (resource.kind === 'case') return { kind: 'case', caseId: resource.caseId, title: resource.title };
  if (resource.kind === 'document') return { kind: 'document', documentId: resource.document.id, title: resource.title };
  if (resource.kind === 'file' && resource.caseId) return { kind: 'case', caseId: resource.caseId, title: resource.title };
  return { kind: 'module', slug: resource.kind === 'module' ? resource.slug : 'vault', title: resource.title };
}

const subscribeMobile = (listener: () => void) => {
  const media = window.matchMedia('(max-width: 767px)');
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
};

/**
 * The shell's context for the views and the panel: the canvas subject, opening places, the panel's
 * state and the Lume's activity. It also closes mounted places beyond the few each module keeps.
 */
export function useRedesignShellState(): { shell: Shell } {
  const { controller, navigate, openResource } = useLumeWorkspace();
  const state = useLumeState();
  const isMobile = useSyncExternalStore(subscribeMobile, () => window.matchMedia('(max-width: 767px)').matches, () => false);
  const [activity, setActivity] = useState<LumeActivity>({ state: 'idle' });
  const followed = useRef(initialFollow);
  // Each module keeps its few latest places mounted. Closing older ones also drops their canvases.
  useLayoutEffect(() => {
    const { follow: next, stale } = followModules(followed.current, state.tabs, state.resource);
    followed.current = next;
    for (const resource of stale) controller.dispatch({ type: 'close', key: resourceKey(resource) });
  }, [controller, state.tabs, state.resource]);

  // Opening the conversation expands in place over Início (`focused`) or docks beside any other
  // module or document (`floating`); already on screen, it keeps its layout. Folding it gives the
  // canvas the whole area.
  const setPanel = useCallback<Shell['setPanel']>(next => {
    const current = controller.getSnapshot();
    controller.dispatch({ type: 'mode', mode: next === 'collapsed' ? 'collapsed' : current.mode !== 'collapsed' ? current.mode : openPanelMode(current.href) });
    controller.dispatch({ type: 'mobile', mobile: next === 'collapsed' ? 'canvas' : 'chat' });
    requestAnimationFrame(() => {
      const target = next !== 'collapsed' ? document.querySelector<HTMLElement>('#lume-panel textarea') ?? document.getElementById('lume-panel') : document.getElementById('main-content');
      target?.focus();
    });
  }, [controller]);
  const setPanelMode = useCallback<Shell['setPanelMode']>((mode: PanelMode) => {
    controller.dispatch({ type: 'mode', mode });
    controller.dispatch({ type: 'mobile', mobile: mode === 'collapsed' ? 'canvas' : 'chat' });
    requestAnimationFrame(() => {
      const target = mode !== 'collapsed' ? document.querySelector<HTMLElement>('#lume-panel textarea') ?? document.getElementById('lume-panel') : document.getElementById('main-content');
      target?.focus();
    });
  }, [controller]);
  const open = useCallback<Shell['open']>((href, _title, by = 'person') => {
    if (by === 'person' && !controller.getSnapshot().tabs.some(tab => tab.href === href)) { void navigate(href); return; }
    void openResource(href);
  }, [controller, navigate, openResource]);
  const describe = useCallback<Shell['describe']>((href, title, subject) => {
    const resource = state.resource;
    if (!resource || resource.kind !== 'module' || subject.kind !== 'module' || subject.slug !== resource.slug
      || controller.getSnapshot().resource !== resource
      || new URL(resource.href, 'https://lume.invalid').pathname !== new URL(href, 'https://lume.invalid').pathname) return;
    const label = title.trim().slice(0, 200);
    if (label && label !== resource.title) controller.dispatch({ type: 'authorized', resource: { ...resource, title: label } });
  }, [controller, state.resource]);
  const subject = useMemo(() => resourceSubject(state.resource), [state.resource]);
  const places = useMemo(() => state.tabs.map(tab => ({ href: tab.href, title: tab.title })), [state.tabs]);
  const shell = useMemo<Shell>(() => ({
    subject, places, open, describe,
    panel: isMobile ? (state.mobile === 'chat' ? 'open' : 'collapsed') : state.mode === 'collapsed' ? 'collapsed' : 'open',
    setPanel, panelMode: state.mode, setPanelMode, activity, setActivity,
  }), [subject, places, open, describe, state.mode, state.mobile, isMobile, setPanel, setPanelMode, activity]);
  return { shell };
}
