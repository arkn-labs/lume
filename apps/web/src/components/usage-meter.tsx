import { cn } from '@/lib/utils';
import { usageMeterView, type UsageMeter as Meter } from '@k5/contracts/usage-meter';

/**
 * How much of the usage limit is taken, as a bar and a share: never amounts. The bar is ink, and
 * turns amber from 90%, where the limit starts to need the person.
 */
export function UsageMeter({ meter, className }: { meter: Meter; className?: string }) {
  const { percent, label, near, note, valueText } = usageMeterView(meter);
  return (
    <div className={cn('flex flex-col gap-[7px]', className)}>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={valueText}
        className="h-2 overflow-hidden rounded-full bg-border-strong">
        <div className={cn('h-full rounded-full', near ? 'bg-warning' : 'bg-foreground')} style={{ width: `${percent}%` }} />
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[13.5px] text-muted-foreground">
        <span className={cn('tabular-nums', near && 'font-medium text-warning-ink')}>{valueText}</span>
        <span className="tabular-nums">{note}</span>
      </div>
    </div>
  );
}
