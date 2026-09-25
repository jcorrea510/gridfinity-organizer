import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils/cn';
import { Kbd } from '@/components/ui/Kbd';

export type TooltipSide = 'top' | 'bottom' | 'left' | 'right';

interface TooltipProps {
  content: ReactNode;
  /** Keyboard shortcut shown next to the label. */
  shortcut?: string;
  side?: TooltipSide;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
}

// Once one tooltip has been shown, neighbours appear instantly (like native toolbars).
let lastHiddenAt = 0;
const SHOW_DELAY = 450;
const WARM_WINDOW = 400;

export function Tooltip({
  content,
  shortcut,
  side = 'bottom',
  children,
  className,
  disabled,
}: TooltipProps) {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const id = useId();

  const hide = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setOpen((was) => {
      if (was) lastHiddenAt = Date.now();
      return false;
    });
    setPos(null);
  }, []);

  const show = useCallback(() => {
    if (disabled) return;
    if (timer.current) clearTimeout(timer.current);
    const delay = Date.now() - lastHiddenAt < WARM_WINDOW ? 0 : SHOW_DELAY;
    timer.current = setTimeout(() => setOpen(true), delay);
  }, [disabled]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  useLayoutEffect(() => {
    if (!open) return;
    const anchor = anchorRef.current;
    const tip = tipRef.current;
    if (!anchor || !tip) return;
    const a = anchor.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    const gap = 6;
    let left: number;
    let top: number;
    if (side === 'top' || side === 'bottom') {
      left = a.left + a.width / 2 - t.width / 2;
      top = side === 'top' ? a.top - t.height - gap : a.bottom + gap;
      if (top < 4 && side === 'top') top = a.bottom + gap;
      if (top + t.height > window.innerHeight - 4 && side === 'bottom')
        top = a.top - t.height - gap;
    } else {
      top = a.top + a.height / 2 - t.height / 2;
      left = side === 'left' ? a.left - t.width - gap : a.right + gap;
    }
    left = Math.max(4, Math.min(left, window.innerWidth - t.width - 4));
    top = Math.max(4, Math.min(top, window.innerHeight - t.height - 4));
    setPos({ left, top });
  }, [open, side, content]);

  return (
    <span
      ref={anchorRef}
      className={cn('inline-flex', className)}
      onPointerEnter={(e) => e.pointerType === 'mouse' && show()}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={(e) => {
        // Only keyboard focus shows tooltips; clicks already hid them.
        if ((e.target as HTMLElement).matches(':focus-visible')) show();
      }}
      onBlur={hide}
      onKeyDown={(e) => e.key === 'Escape' && hide()}
      aria-describedby={open ? id : undefined}
    >
      {children}
      {open &&
        createPortal(
          <div
            ref={tipRef}
            id={id}
            role="tooltip"
            className="pointer-events-none fixed z-[1000] flex max-w-[280px] items-center gap-2 rounded-[5px] bg-[#1b1e24] px-2 py-1 text-[11.5px] leading-snug font-medium text-white shadow-md dark:bg-[#e9ebef] dark:text-[#15181e]"
            style={{
              left: pos?.left ?? -9999,
              top: pos?.top ?? -9999,
              opacity: pos ? 1 : 0,
            }}
          >
            <span>{content}</span>
            {shortcut && <Kbd tone="inverse">{shortcut}</Kbd>}
          </div>,
          document.body,
        )}
    </span>
  );
}
