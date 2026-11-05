import { cn } from '@/lib/utils';
import type { UsageMeter as Meter } from '@/lib/billing/usage';

const shortDay = (value: string) => new Date(value).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });

/**
 * How much of the usage limit is taken, as a bar and a share: never amounts. The bar is ink, and
 * turns amber from 90%, where the limit starts to need the person.
 */
export function UsageMeter({ meter, className }: { meter: Meter; className?: string }) {
  const percent = Math.min(100, Math.round(meter.used * 100));
  const label = meter.kind === 'plan' ? 'Uso do mês do plano' : 'Uso inicial';
  const near = !meter.exempt && percent >= 90;
  const end = meter.exempt ? 'Como administrador da plataforma, seu uso não conta no limite.'
    : meter.kind === 'plan' && meter.renewsAt
      ? percent >= 100 ? `Limite atingido. Renova em ${shortDay(meter.renewsAt)}.` : `Renova em ${shortDay(meter.renewsAt)}`
      : percent >= 100 ? 'O uso inicial acabou. Assine o plano para continuar usando a IA.' : 'Para experimentar o Tensor Jud. Com o plano, o uso renova todo mês.';
  return (
    <div className={cn('flex flex-col gap-[7px]', className)}>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${percent}% usado`}
        className="h-2 overflow-hidden rounded-full bg-border-strong">
        <div className={cn('h-full rounded-full', near ? 'bg-warning' : 'bg-foreground')} style={{ width: `${percent}%` }} />
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[13.5px] text-muted-foreground">
        <span className={cn('tabular-nums', near && 'font-medium text-warning-ink')}>{percent}% usado</span>
        <span className="tabular-nums">{end}</span>
      </div>
    </div>
  );
}
