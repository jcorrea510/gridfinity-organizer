/**
 * Small layout helpers shared by the designer panels.
 */
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

/**
 * Visible caption above a control group (radio group, colour swatches,
 * button pair). The group carries the same text as its accessible name, so
 * the caption itself is hidden from assistive tech to avoid reading it twice.
 */
export function GroupLabel({
  children,
  hint,
  className,
}: {
  children: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn('mb-1 flex items-baseline justify-between gap-2', className)}
    >
      <span className="text-[11.5px] font-medium text-fg-2">{children}</span>
      {hint && <span className="text-[11px] text-fg-3 tabular">{hint}</span>}
    </div>
  );
}

/** Helper text under a control. */
export function Hint({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <p id={id} className="text-[11.5px] leading-snug text-fg-3">
      {children}
    </p>
  );
}
