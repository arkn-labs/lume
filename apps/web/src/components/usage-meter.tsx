import { cn } from '@/lib/utils';
import type { UsageMeter as Meter } from '@/lib/billing/usage';

const shortDay = (value: string) => new Date(value).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });

/**
 * How much of the usage limit is taken, as a bar and a share: never amounts. The bar is ink, and
 * turns `brand` from 90%, where the limit starts to need the person.
 */
export function UsageMeter({ meter, className }: { meter: Meter; className?: string }) {
  const percent = Math.min(100, Math.round(meter.used * 100));
  const label = meter.kind === 'plan' ? 'Uso do mês do plano' : 'Uso inicial';
  const near = !meter.exempt && percent >= 90;
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
        <span className="font-medium">{label}</span>
        <span className="font-mono text-[12.5px] text-muted-foreground">{percent}% usado</span>
      </div>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${percent}% usado`}
        className="h-2 overflow-hidden rounded-full bg-muted">
        <div className={cn('h-full rounded-full', near ? 'bg-brand' : 'bg-foreground')} style={{ width: `${percent}%` }} />
      </div>
      <p className="text-[13px] text-muted-foreground">
        {meter.exempt ? 'Como administrador da plataforma, seu uso não conta no limite.'
          : meter.kind === 'plan' && meter.renewsAt
            ? percent >= 100 ? `Limite atingido. Renova em ${shortDay(meter.renewsAt)}.` : `Renova em ${shortDay(meter.renewsAt)}.`
            : percent >= 100 ? 'O uso inicial acabou. Assine o plano para continuar usando a IA.' : 'Para experimentar o Lume. Com o plano, o uso renova todo mês.'}
      </p>
    </div>
  );
}
