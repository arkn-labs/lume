import type { ReactNode } from 'react';

/** A Perfil section's name and, on its own line, what it is for. */
export function ProfileSectionHead({ id, title, children }: { id: string; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h2 id={id} className="font-heading text-[20px] tracking-[-0.015em]">{title}</h2>
      {children && <p className="max-w-[56ch] text-[15px] leading-[1.55] text-muted-foreground">{children}</p>}
    </div>
  );
}
