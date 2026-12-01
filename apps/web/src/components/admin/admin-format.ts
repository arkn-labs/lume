import type { StatusTone } from '@/components/canvas/canvas-controls';

/** A run's length as the prototype writes it: "820 ms", "41s", "1m 58s"; "Em curso" while it is still running. */
export function elapsed(startedAt: string, finishedAt: string | null): string {
  if (!finishedAt) return "Em curso";
  const ms = Math.max(0, new Date(finishedAt).getTime() - new Date(startedAt).getTime());
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;
}

/** A Lume execution's result as a color: done, running with the Lume, cut short, or wrong. */
export function traceTone(status: string): StatusTone {
  if (status === 'completed') return 'success';
  if (status === 'running') return 'lume';
  if (status === 'halted') return 'warning';
  if (status === 'failed' || status === 'timeout') return 'danger';
  return 'muted';
}

/** Period-over-period delta formatted in pt-BR with semantic color (invert=true when lower is better, e.g. cost or failures). */
export function periodDelta(current: number, previous: number, options: { invert?: boolean; suffix?: string } = {}): { text: string; tone: StatusTone } | null {
  const suffix = options.suffix ?? 'vs período anterior';
  if (previous <= 0) {
    if (current <= 0) return null;
    return { text: `Novo ${suffix}`, tone: options.invert ? 'warning' : 'success' };
  }
  const change = (current - previous) / previous;
  if (Math.abs(change) < 0.005) return { text: `Estável ${suffix}`, tone: 'muted' };
  const pct = Math.round(Math.abs(change) * 100);
  const sign = change > 0 ? '+' : '−';
  const good = options.invert ? change < 0 : change > 0;
  return { text: `${sign}${pct}% ${suffix}`, tone: good ? 'success' : 'danger' };
}
