import {
  createContext,
  type ReactNode,
  type Ref,
  type RefObject,
  use,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { Kbd } from '@/components/ui/Kbd';

/* -------------------------------------------------------------------------- */
/* Popup                                                                      */
/* -------------------------------------------------------------------------- */

export type MenuAnchor =
  | { type: 'element'; rect: DOMRect; align: 'start' | 'end' }
  | { type: 'point'; x: number; y: number };

interface MenuPopupProps {
  anchor: MenuAnchor;
  onClose: (reason: 'select' | 'escape' | 'outside' | 'tab') => void;
  children: ReactNode;
  label: string;
  minWidth?: number;
  id?: string;
  /** Pointer-downs on this element don't count as "outside" (the trigger button). */
  ignoreRef?: RefObject<HTMLElement | null>;
}

const ITEM_SELECTOR = '[role^="menuitem"]:not([aria-disabled="true"])';

/** Lets items close the menu they live in. */
const MenuCloseContext = createContext<() => void>(() => {});

/**
 * Accessible menu popup (WAI-ARIA menu pattern): arrow-key navigation,
 * Home/End, type-ahead by first letter, Escape to close, click-outside.
 */
export function MenuPopup({
  anchor,
  onClose,
  children,
  label,
  minWidth = 200,
  id,
  ignoreRef,
}: MenuPopupProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const m = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left: number;
    let top: number;
    if (anchor.type === 'element') {
      left = anchor.align === 'end' ? anchor.rect.right - m.width : anchor.rect.left;
      top = anchor.rect.bottom + 4;
      if (top + m.height > vh - 8) top = Math.max(8, anchor.rect.top - m.height - 4);
    } else {
      left = anchor.x;
      top = anchor.y;
      if (left + m.width > vw - 8) left = anchor.x - m.width;
      if (top + m.height > vh - 8) top = Math.max(8, anchor.y - m.height);
    }
    setPos({ left: Math.max(8, Math.min(left, vw - m.width - 8)), top: Math.max(8, top) });
    // Focus the first item for keyboard users.
    const first = el.querySelector<HTMLElement>(ITEM_SELECTOR);
    (first ?? el).focus({ preventScroll: true });
  }, [anchor]);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (ignoreRef?.current?.contains(target)) return;
      if (ref.current && !ref.current.contains(target)) onCloseRef.current('outside');
    };
    const onBlurWindow = () => onCloseRef.current('outside');
    const onResize = () => onCloseRef.current('outside');
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('blur', onBlurWindow);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('blur', onBlurWindow);
      window.removeEventListener('resize', onResize);
    };
  }, [ignoreRef]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>(ITEM_SELECTOR) ?? []);
    const index = items.indexOf(document.activeElement as HTMLElement);
    const focusAt = (i: number) => items[(i + items.length) % items.length]?.focus();
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        focusAt(index + 1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        focusAt(index - 1);
        break;
      case 'Home':
        e.preventDefault();
        focusAt(0);
        break;
      case 'End':
        e.preventDefault();
        focusAt(items.length - 1);
        break;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current('escape');
        break;
      case 'Tab':
        e.preventDefault();
        onCloseRef.current('tab');
        break;
      default:
        if (e.key.length === 1 && /\S/.test(e.key)) {
          const k = e.key.toLowerCase();
          const start = index + 1;
          for (let i = 0; i < items.length; i++) {
            const item = items[(start + i) % items.length]!;
            if ((item.textContent ?? '').trim().toLowerCase().startsWith(k)) {
              item.focus();
              break;
            }
          }
        }
    }
  };

  return createPortal(
    <div
      ref={ref}
      id={id}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
      className="animate-pop scroll-thin fixed z-[900] max-h-[min(70vh,560px)] overflow-y-auto rounded-[7px] border border-line bg-surface p-1 shadow-lg focus:outline-none"
      style={{
        left: pos?.left ?? -9999,
        top: pos?.top ?? -9999,
        minWidth,
        visibility: pos ? 'visible' : 'hidden',
      }}
    >
      <MenuCloseContext value={() => onCloseRef.current('select')}>{children}</MenuCloseContext>
    </div>,
    document.body,
  );
}

/* -------------------------------------------------------------------------- */
/* Items                                                                      */
/* -------------------------------------------------------------------------- */

interface MenuItemProps {
  children: ReactNode;
  onSelect: () => void;
  icon?: ReactNode;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  /** Renders a check mark and uses menuitemcheckbox semantics. */
  checked?: boolean;
  /** Keep the menu open after selecting (for toggles). */
  keepOpen?: boolean;
  description?: ReactNode;
}

export function MenuItem({
  children,
  onSelect,
  icon,
  shortcut,
  disabled,
  danger,
  checked,
  keepOpen,
  description,
}: MenuItemProps) {
  const close = use(MenuCloseContext);
  const activate = () => {
    if (disabled) return;
    if (!keepOpen) close();
    onSelect();
  };
  return (
    <div
      role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      tabIndex={-1}
      onClick={activate}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activate();
        }
      }}
      className={cn(
        'flex min-h-[28px] items-center gap-2 rounded-[4px] px-2 py-1 text-[12.5px] outline-none select-none',
        disabled
          ? 'text-fg-3 opacity-60'
          : danger
            ? 'text-danger hover:bg-danger-soft focus:bg-danger-soft'
            : 'text-fg hover:bg-surface-3 focus:bg-surface-3',
      )}
    >
      <span className="flex w-4 shrink-0 items-center justify-center text-fg-3 [&>svg]:size-[14px]">
        {checked !== undefined ? (
          checked ? (
            <Check size={14} className="text-accent" />
          ) : null
        ) : (
          icon
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{children}</span>
        {description && (
          <span className="block text-[11px] leading-snug text-fg-3">{description}</span>
        )}
      </span>
      {shortcut && <Kbd className="ml-3">{shortcut}</Kbd>}
    </div>
  );
}

export function MenuSeparator() {
  return <div role="separator" className="my-1 h-px bg-line" />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-2 pt-1.5 pb-1 text-[10.5px] font-semibold tracking-wide text-fg-3 uppercase">
      {children}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Dropdown menu with trigger                                                 */
/* -------------------------------------------------------------------------- */

export interface MenuTriggerProps {
  ref: Ref<HTMLButtonElement>;
  onClick: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  'aria-haspopup': 'menu';
  'aria-expanded': boolean;
  'aria-controls': string | undefined;
}

export function Menu({
  trigger,
  children,
  label,
  align = 'start',
  minWidth,
}: {
  trigger: (props: MenuTriggerProps) => ReactNode;
  children: ReactNode;
  label: string;
  align?: 'start' | 'end';
  minWidth?: number;
}) {
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const open = useCallback(() => {
    const el = triggerRef.current;
    if (el) setAnchor({ type: 'element', rect: el.getBoundingClientRect(), align });
  }, [align]);

  const close = useCallback((reason: string) => {
    setAnchor(null);
    if (reason === 'escape' || reason === 'tab' || reason === 'select') {
      triggerRef.current?.focus({ preventScroll: true });
    }
  }, []);

  return (
    <>
      {trigger({
        ref: triggerRef,
        onClick: () => (anchor ? setAnchor(null) : open()),
        onKeyDown: (e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            open();
          }
        },
        'aria-haspopup': 'menu',
        'aria-expanded': anchor !== null,
        'aria-controls': anchor ? menuId : undefined,
      })}
      {anchor && (
        <MenuPopup
          id={menuId}
          anchor={anchor}
          onClose={close}
          label={label}
          minWidth={minWidth}
          ignoreRef={triggerRef}
        >
          {children}
        </MenuPopup>
      )}
    </>
  );
}
