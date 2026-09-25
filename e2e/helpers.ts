import { expect, type Page } from '@playwright/test';

/** Open the app with clean storage and dismiss the welcome guide. */
export async function openFresh(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByText('No bins yet')).toBeVisible();
}

/** Parsed layouts currently saved in localStorage. */
export async function savedLayouts(
  page: Page,
): Promise<
  { name: string; bins: { name: string; x: number; y: number; w: number; d: number }[] }[]
> {
  // Autosave is debounced; give it a moment.
  await page.waitForTimeout(500);
  return page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('gfo:v1:layout:'))
      .map((k) => JSON.parse(localStorage.getItem(k)!)),
  );
}

export const bins = (page: Page) => page.locator('#canvas-viewport [data-bin-id]');
