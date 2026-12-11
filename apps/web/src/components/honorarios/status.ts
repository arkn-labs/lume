import type { StatusTone } from '@/components/canvas/canvas-controls';
import { INSTALLMENT_TONES, dueTone } from '@/components/canvas/status';
import type { HonorarioInstallment } from '@/lib/honorarios/contracts';

const shortDate = (day: string) => day.split('-').reverse().slice(0, 2).join('/');

function nextDay(day: string) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/** An installment's due date in words and color: red once it is late, amber today and tomorrow, neutral after. */
export function installmentStatus(row: Pick<HonorarioInstallment, 'dueOn' | 'overdue'>, view: 'pending' | 'received' | 'cancelled', today: string): { tone: StatusTone; text: string } {
  const on = shortDate(row.dueOn);
  if (view === 'received') return { tone: INSTALLMENT_TONES.received, text: `Recebida, venceu em ${on}` };
  if (view === 'cancelled') return { tone: INSTALLMENT_TONES.cancelled, text: `Cancelada, vencia em ${on}` };
  if (row.overdue) return { tone: INSTALLMENT_TONES.overdue, text: `Venceu em ${on}` };
  if (row.dueOn === today) return { tone: dueTone(0), text: 'Vence hoje' };
  if (row.dueOn === nextDay(today)) return { tone: dueTone(1), text: 'Vence amanhã' };
  return { tone: INSTALLMENT_TONES.pending, text: `Vence em ${on}` };
}
