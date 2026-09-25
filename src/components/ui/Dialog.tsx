import { type ReactNode, useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { IconButton } from '@/components/ui/Button';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  /** CSS width of the dialog (ignored for sheets). */
  width?: number;
  variant?: 'dialog' | 'sheet' | 'drawer';
  /** Hide the visible header (title stays available to assistive tech). */
  hideHeader?: boolean;
  className?: string;
  bodyClassName?: string;
  /** Element to focus when the dialog opens (defaults to the first focusable). */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
}

/**
 * Modal dialog built on the native <dialog> element: focus trapping, Escape
 * handling, `inert` background and top-layer stacking come from the browser.
 */
export function Dialog(props: DialogProps) {
  if (!props.open) return null;
  return <DialogInner {...props} />;
}

function DialogInner({
  onClose,
  title,
  description,
  children,
  footer,
  width = 480,
  variant = 'dialog',
  hideHeader,
  className,
  bodyClassName,
  initialFocusRef,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    try {
      if (!dialog.open) dialog.showModal();
    } catch {
      dialog.setAttribute('open', '');
    }
    if (initialFocusRef?.current) initialFocusRef.current.focus();
    return () => {
      if (dialog.open) dialog.close();
      // Restore focus to where the user was (e.g. the button that opened the dialog).
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [initialFocusRef]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      className={cn(
        variant === 'dialog' && 'app-dialog',
        variant === 'sheet' && 'app-sheet',
        variant === 'drawer' && 'app-drawer',
        className,
      )}
      style={variant === 'dialog' ? { width } : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onCloseRef.current();
      }}
      onPointerDown={(e) => {
        // Clicking the backdrop (the dialog element itself, outside its box) closes it.
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        const inside =
          e.clientX >= r.left &&
          e.clientX <= r.right &&
          e.clientY >= r.top &&
          e.clientY <= r.bottom;
        if (!inside) onCloseRef.current();
      }}
    >
      <div className={cn('flex max-h-[inherit] flex-col', variant !== 'dialog' && 'h-full')}>
        <header
          className={cn(
            'flex shrink-0 items-start justify-between gap-3 px-4 pt-3.5 pb-2',
            hideHeader && 'sr-only',
          )}
        >
          <div className="min-w-0">
            <h2 id={titleId} className="text-[14px] font-semibold text-fg">
              {title}
            </h2>
            {description && (
              <p id={descId} className="mt-0.5 text-[12.5px] leading-snug text-fg-3">
                {description}
              </p>
            )}
          </div>
          {/* A visually hidden header keeps its title for assistive tech but
              drops the close button: an invisible focusable control would be
              confusing. Escape and the dialog's own buttons still close it. */}
          {!hideHeader && (
            <IconButton
              label="Close"
              icon={<X size={15} />}
              onClick={() => onCloseRef.current()}
              className="-mt-0.5 -mr-1.5"
            />
          )}
        </header>
        <div className={cn('scroll-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4', bodyClassName)}>
          {children}
        </div>
        {footer && (
          <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-line bg-surface-2/60 px-4 py-2.5">
            {footer}
          </footer>
        )}
      </div>
    </dialog>
  );
}
