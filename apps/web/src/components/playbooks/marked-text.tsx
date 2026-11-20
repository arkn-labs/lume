import { splitMarks, type MarkTone } from '@/lib/playbooks/screens';
import { cn } from '@/lib/utils';

const MARK: Record<MarkTone, string> = { success: 'text-success-ink', warning: 'text-warning-ink', muted: 'text-muted-foreground' };

/** A criterion in words, with its verification marks in color beside what they vouch for. */
export function MarkedText({ text }: { text: string }) {
  return <>{splitMarks(text).map((part, index) => part.mark
    ? <span key={index} className={cn('ml-1.5 text-[12.5px] font-medium whitespace-nowrap', MARK[part.mark])}>{part.text}</span>
    : <span key={index}>{part.text}</span>)}</>;
}
