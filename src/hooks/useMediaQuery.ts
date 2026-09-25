import { useSyncExternalStore } from 'react';

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export type Breakpoint = 'mobile' | 'tablet' | 'desktop';

/**
 * mobile  < 768 px  — canvas full-screen, panels in bottom sheets
 * tablet  768–1099  — inspector docked, library in a drawer
 * desktop ≥ 1100    — both sidebars docked
 */
export function useBreakpoint(): Breakpoint {
  const isDesktop = useMediaQuery('(min-width: 1100px)');
  const isTablet = useMediaQuery('(min-width: 768px)');
  return isDesktop ? 'desktop' : isTablet ? 'tablet' : 'mobile';
}
