import { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { type Toast, useToastStore } from '@/state/toastStore';

const icons = {
  info: <Info size={16} className="text-accent" />,
  success: <CheckCircle2 size={16} className="text-success" />,
  warning: <AlertTriangle size={16} className="text-warning" />,
  error: <XCircle size={16} className="text-danger" />,
};

function ToastItem({ toast }: { toast: Toast }) {
  const dismiss = useToastStore((s) => s.dismiss);
  useEffect(() => {
    if (toast.duration <= 0) return;
    const t = setTimeout(() => dismiss(toast.id), toast.duration);
    return () => clearTimeout(t);
  }, [toast.id, toast.duration, dismiss]);

  return (
    <div
      role={toast.tone === 'error' ? 'alert' : 'status'}
      className="animate-toast pointer-events-auto flex w-[min(380px,calc(100vw-24px))] items-start gap-2.5 rounded-[7px] border border-line bg-surface px-3 py-2.5 shadow-lg"
    >
      <span className="mt-px shrink-0">{icons[toast.tone]}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] leading-snug font-medium text-fg">{toast.title}</p>
        {toast.description && (
          <p className="mt-0.5 text-[12px] leading-snug text-fg-3">{toast.description}</p>
        )}
      </div>
      {toast.action && (
        <button
          type="button"
          className="shrink-0 rounded-[4px] px-1.5 py-0.5 text-[12px] font-semibold text-accent-text hover:bg-accent-soft"
          onClick={() => {
            toast.action!.onClick();
            dismiss(toast.id);
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        aria-label="Dismiss notification"
        className="-mr-1 shrink-0 rounded-[4px] p-0.5 text-fg-3 hover:bg-surface-3 hover:text-fg"
        onClick={() => dismiss(toast.id)}
      >
        <X size={14} />
      </button>
    </div>
  );
}

export function Toaster({ className }: { className?: string }) {
  const toasts = useToastStore((s) => s.toasts);
  return (
    <div
      className={cn(
        'pointer-events-none fixed bottom-4 left-1/2 z-[950] flex -translate-x-1/2 flex-col items-center gap-2',
        className,
      )}
    >
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} />
      ))}
    </div>
  );
}

/** Polite live region for screen-reader announcements. */
export function LiveRegion() {
  const announcement = useToastStore((s) => s.announcement);
  return (
    <div aria-live="polite" aria-atomic="true" className="sr-only">
      {/* Keyed so repeating the same message is announced again. */}
      <span key={announcement.id}>{announcement.message}</span>
    </div>
  );
}
