import { useEffect } from 'react';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { usePrefsStore } from '@/state/prefsStore';

/** Resolve the theme preference and apply it to <html data-theme>. */
export function useApplyTheme(): 'light' | 'dark' {
  const pref = usePrefsStore((s) => s.theme);
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)');
  const resolved = pref === 'system' ? (systemDark ? 'dark' : 'light') : pref;
  useEffect(() => {
    document.documentElement.dataset.theme = resolved;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', resolved === 'dark' ? '#15171b' : '#ffffff');
  }, [resolved]);
  return resolved;
}

export function useResolvedTheme(): 'light' | 'dark' {
  const pref = usePrefsStore((s) => s.theme);
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)');
  return pref === 'system' ? (systemDark ? 'dark' : 'light') : pref;
}
