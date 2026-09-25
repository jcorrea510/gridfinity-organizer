import { type ReactNode, useId, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils/cn';

/** A titled panel section, optionally collapsible. */
export function Section({
  title,
  actions,
  children,
  collapsible = false,
  defaultOpen = true,
  className,
  bodyClassName,
}: {
  title: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
  className?: string;
  bodyClassName?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  const heading = (
    <h3 className="text-[11px] font-semibold tracking-[0.04em] text-fg-3 uppercase">{title}</h3>
  );
  return (
    <section className={cn('border-b border-line px-3 py-3 last:border-b-0', className)}>
      <div className="flex min-h-[20px] items-center justify-between gap-2">
        {collapsible ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={() => setOpen((o) => !o)}
            className="-ml-1 flex items-center gap-0.5 rounded-[4px] px-1 hover:bg-surface-3"
          >
            <ChevronRight
              size={13}
              className={cn('text-fg-3 transition-transform duration-150', open && 'rotate-90')}
            />
            {heading}
          </button>
        ) : (
          heading
        )}
        {actions && <div className="flex items-center gap-0.5">{actions}</div>}
      </div>
      <div id={bodyId} hidden={collapsible && !open} className={cn('mt-2.5', bodyClassName)}>
        {(!collapsible || open) && children}
      </div>
    </section>
  );
}

/** Label/value row used in read-only measurement tables. */
export function Stat({
  label,
  value,
  sub,
  tone,
}: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  tone?: 'warning' | 'danger' | 'success';
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-[3px]">
      <dt className="text-[12px] text-fg-3">{label}</dt>
      <dd
        className={cn(
          'text-right text-[12.5px] font-medium text-fg tabular',
          tone === 'warning' && 'text-warning',
          tone === 'danger' && 'text-danger',
          tone === 'success' && 'text-success',
        )}
      >
        {value}
        {sub && <span className="ml-1.5 font-normal text-fg-3">{sub}</span>}
      </dd>
    </div>
  );
}
