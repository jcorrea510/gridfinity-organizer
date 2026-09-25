import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils/cn';
import { Tooltip, type TooltipSide } from '@/components/ui/Tooltip';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-ghost';
export type ButtonSize = 'xs' | 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  iconRight?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

const variants: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-on-accent hover:bg-accent-hover border border-transparent shadow-sm disabled:opacity-50',
  secondary:
    'bg-surface text-fg border border-line-strong hover:bg-surface-2 shadow-sm disabled:opacity-50',
  ghost: 'text-fg-2 hover:bg-surface-3 hover:text-fg border border-transparent disabled:opacity-40',
  danger:
    'bg-danger-solid text-white border border-transparent hover:brightness-110 shadow-sm disabled:opacity-50',
  'danger-ghost': 'text-danger hover:bg-danger-soft border border-transparent disabled:opacity-40',
};

const sizes: Record<ButtonSize, string> = {
  xs: 'h-6 px-1.5 text-[11.5px] gap-1',
  sm: 'h-7 px-2 text-[12.5px] gap-1.5',
  md: 'h-8 px-3 text-[13px] gap-2',
};

export function Button({
  variant = 'secondary',
  size = 'sm',
  icon,
  iconRight,
  className,
  children,
  type = 'button',
  ref,
  ...rest
}: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-[5px] font-medium whitespace-nowrap transition-[background-color,color,box-shadow,filter] duration-100 select-none disabled:pointer-events-none',
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
      {iconRight}
    </button>
  );
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** Accessible name, also used as tooltip text. */
  label: string;
  icon: ReactNode;
  shortcut?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  tooltipSide?: TooltipSide;
  /** Render as pressed (toggle buttons). */
  active?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

const iconSizes: Record<ButtonSize, string> = {
  xs: 'h-6 w-6',
  sm: 'h-7 w-7',
  md: 'h-8 w-8',
};

export function IconButton({
  label,
  icon,
  shortcut,
  variant = 'ghost',
  size = 'sm',
  tooltipSide = 'bottom',
  active,
  className,
  type = 'button',
  ref,
  ...rest
}: IconButtonProps) {
  return (
    <Tooltip content={label} shortcut={shortcut} side={tooltipSide}>
      <button
        ref={ref}
        type={type}
        aria-label={label}
        aria-pressed={active}
        className={cn(
          'inline-flex shrink-0 items-center justify-center rounded-[5px] transition-colors duration-100 select-none disabled:pointer-events-none',
          variants[variant],
          iconSizes[size],
          active && 'bg-accent-soft text-accent-text hover:bg-accent-soft hover:text-accent-text',
          className,
        )}
        {...rest}
      >
        {icon}
      </button>
    </Tooltip>
  );
}
