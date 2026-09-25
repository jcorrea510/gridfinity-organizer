import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

export function Kbd({
  children,
  tone = 'default',
  className,
}: {
  children: ReactNode;
  tone?: 'default' | 'inverse';
  className?: string;
}) {
  return (
    <kbd
      className={cn(
        'inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] px-1 font-sans text-[10.5px] font-medium tracking-tight',
        tone === 'default'
          ? 'border border-line-strong bg-surface-2 text-fg-2 shadow-[0_1px_0_var(--border-strong)]'
          : 'bg-white/15 text-white/80 dark:bg-black/10 dark:text-black/60',
        className,
      )}
    >
      {children}
    </kbd>
  );
}
