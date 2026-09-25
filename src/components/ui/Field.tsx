import {
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useId,
  useState,
} from 'react';
import { Minus, Plus } from 'lucide-react';
import { cn } from '@/lib/utils/cn';

const controlBase =
  'w-full rounded-[5px] border border-line bg-surface-2 text-fg placeholder:text-fg-3 transition-[border-color,box-shadow,background-color] duration-100 hover:border-line-strong focus:border-accent focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent-soft disabled:opacity-50 aria-[invalid=true]:border-danger';

export function FieldLabel({
  htmlFor,
  children,
  hint,
  className,
}: {
  htmlFor?: string;
  children: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mb-1 flex items-baseline justify-between gap-2', className)}>
      <label htmlFor={htmlFor} className="text-[11.5px] font-medium text-fg-2">
        {children}
      </label>
      {hint && <span className="text-[11px] text-fg-3 tabular">{hint}</span>}
    </div>
  );
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  ref?: Ref<HTMLInputElement>;
  inputSize?: 'sm' | 'md';
}

export function Input({ className, inputSize = 'sm', ref, ...rest }: InputProps) {
  return (
    <input
      ref={ref}
      className={cn(
        controlBase,
        inputSize === 'sm' ? 'h-7 px-2 text-[12.5px]' : 'h-8 px-2.5 text-[13px]',
        className,
      )}
      {...rest}
    />
  );
}

export interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  ref?: Ref<HTMLTextAreaElement>;
}

export function TextArea({ className, ref, ...rest }: TextAreaProps) {
  return (
    <textarea
      ref={ref}
      className={cn(
        controlBase,
        'min-h-[64px] resize-y px-2 py-1.5 text-[12.5px] leading-snug',
        className,
      )}
      {...rest}
    />
  );
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  ref?: Ref<HTMLSelectElement>;
}

export function Select({ className, children, ref, ...rest }: SelectProps) {
  return (
    <select
      ref={ref}
      className={cn(
        controlBase,
        'h-7 appearance-none bg-[length:12px] bg-[right_6px_center] bg-no-repeat pr-6 pl-2 text-[12.5px]',
        className,
      )}
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%237c8492' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
      }}
      {...rest}
    >
      {children}
    </select>
  );
}

/* -------------------------------------------------------------------------- */

export interface NumberStepperProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Commit a new value. Return false to reject (the field reverts). */
  onChange: (value: number) => boolean | void;
  suffix?: string;
  /** Secondary text, e.g. the physical length. */
  hint?: ReactNode;
  disabled?: boolean;
  id?: string;
  /** Hide the visual label (it stays available to assistive tech). */
  hideLabel?: boolean;
  allowDecimal?: boolean;
  className?: string;
}

export function NumberStepper({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  suffix,
  hint,
  disabled,
  id,
  hideLabel,
  allowDecimal = false,
  className,
}: NumberStepperProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const [draft, setDraft] = useState<string | null>(null);

  const commit = (raw: number) => {
    if (!Number.isFinite(raw)) {
      setDraft(null);
      return;
    }
    const rounded = allowDecimal ? Math.round(raw * 100) / 100 : Math.round(raw);
    const clamped = Math.min(max, Math.max(min, rounded));
    setDraft(null);
    if (clamped !== value) onChange(clamped);
  };

  const commitDraft = () => {
    if (draft === null) return;
    const trimmed = draft.trim().replace(',', '.');
    if (trimmed === '') {
      setDraft(null);
      return;
    }
    commit(Number(trimmed));
  };

  return (
    <div className={className}>
      <FieldLabel htmlFor={inputId} hint={hint} className={hideLabel ? 'sr-only' : undefined}>
        {label}
      </FieldLabel>
      <div
        className={cn(
          'flex h-7 items-stretch overflow-hidden rounded-[5px] border border-line bg-surface-2 transition-colors focus-within:border-accent focus-within:bg-surface focus-within:ring-2 focus-within:ring-accent-soft hover:border-line-strong',
          disabled && 'pointer-events-none opacity-50',
        )}
      >
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Decrease ${label}`}
          disabled={disabled || value <= min}
          onClick={() => commit(value - step)}
          className="flex w-6 shrink-0 items-center justify-center text-fg-3 hover:bg-surface-3 hover:text-fg disabled:opacity-30"
        >
          <Minus size={12} strokeWidth={2.25} />
        </button>
        <div className="relative flex min-w-0 flex-1 items-center">
          <input
            id={inputId}
            role="spinbutton"
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuenow={value}
            inputMode={allowDecimal ? 'decimal' : 'numeric'}
            autoComplete="off"
            disabled={disabled}
            value={draft ?? String(value)}
            onChange={(e) => setDraft(e.target.value)}
            onFocus={(e) => e.target.select()}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitDraft();
                (e.target as HTMLInputElement).select();
              } else if (e.key === 'Escape') {
                setDraft(null);
              } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault();
                const base = draft !== null ? Number(draft) || value : value;
                commit(base + (e.key === 'ArrowUp' ? step : -step) * (e.shiftKey ? 5 : 1));
              }
            }}
            className="h-full w-full min-w-0 bg-transparent text-center text-[12.5px] font-medium text-fg tabular focus:outline-none"
          />
          {suffix && (
            <span className="pointer-events-none absolute right-1.5 text-[11px] text-fg-3">
              {suffix}
            </span>
          )}
        </div>
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Increase ${label}`}
          disabled={disabled || value >= max}
          onClick={() => commit(value + step)}
          className="flex w-6 shrink-0 items-center justify-center text-fg-3 hover:bg-surface-3 hover:text-fg disabled:opacity-30"
        >
          <Plus size={12} strokeWidth={2.25} />
        </button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  /** Accessible label when `label` is an icon. */
  ariaLabel?: string;
  title?: string;
}

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  label,
  size = 'sm',
  className,
}: {
  value: T;
  options: readonly SegmentOption<T>[];
  onChange: (value: T) => void;
  /** Accessible group label. */
  label: string;
  size?: 'xs' | 'sm';
  className?: string;
}) {
  const index = options.findIndex((o) => o.value === value);
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        'inline-flex items-stretch gap-0.5 rounded-[6px] border border-line bg-surface-2 p-0.5',
        size === 'xs' ? 'h-7' : 'h-8',
        className,
      )}
      onKeyDown={(e) => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
        e.preventDefault();
        const dir = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
        const next = options[(index + dir + options.length) % options.length];
        if (next) {
          onChange(next.value);
          const buttons = e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]');
          buttons[(index + dir + options.length) % options.length]?.focus();
        }
      }}
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={o.ariaLabel}
            title={o.title}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(o.value)}
            className={cn(
              'inline-flex flex-1 items-center justify-center gap-1 rounded-[4px] px-2 text-[12px] font-medium whitespace-nowrap transition-colors duration-100',
              selected
                ? 'bg-surface text-fg shadow-sm ring-1 ring-line'
                : 'text-fg-3 hover:text-fg',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
  id,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  id?: string;
}) {
  const autoId = useId();
  const switchId = id ?? autoId;
  const descId = `${switchId}-desc`;
  return (
    <div className={cn('flex items-start justify-between gap-3', disabled && 'opacity-50')}>
      <div className="min-w-0">
        <label htmlFor={switchId} className="block text-[12.5px] font-medium text-fg">
          {label}
        </label>
        {description && (
          <p id={descId} className="mt-0.5 text-[11.5px] leading-snug text-fg-3">
            {description}
          </p>
        )}
      </div>
      <button
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={description ? descId : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative mt-0.5 inline-flex h-[18px] w-[30px] shrink-0 items-center rounded-full border transition-colors duration-150',
          checked ? 'border-accent bg-accent' : 'border-line-strong bg-surface-3',
        )}
      >
        <span
          className={cn(
            'inline-block h-3 w-3 rounded-full bg-white shadow-sm transition-transform duration-150',
            checked ? 'translate-x-[13px]' : 'translate-x-[2px]',
          )}
        />
      </button>
    </div>
  );
}
