import { cn } from '@/lib/utils';
import { usageMeterView, type UsageMeter as Meter } from '@k5/contracts/usage-meter';

/**
 * How much of the usage limit is taken, as a bar and a share: never amounts. The bar is ink, and
 * turns `brand` from 90%, where the limit starts to need the person.
 */
export function UsageMeter({ meter, className }: { meter: Meter; className?: string }) {
  const { percent, label, near, note, valueText } = usageMeterView(meter);
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
        <span className="font-medium">{label}</span>
        <span className="font-mono text-[12.5px] text-muted-foreground">{valueText}</span>
      </div>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={valueText}
        className="h-2 overflow-hidden rounded-full bg-muted">
        <div className={cn('h-full rounded-full', near ? 'bg-brand' : 'bg-foreground')} style={{ width: `${percent}%` }} />
      </div>
      <p className="text-[13px] text-muted-foreground">{note}</p>
    </div>
  );
}
