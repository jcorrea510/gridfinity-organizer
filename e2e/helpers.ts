import { readFile } from 'node:fs/promises';
import { expect, type Download, type Locator, type Page } from '@playwright/test';

/** Open the app with clean storage and dismiss the welcome guide. */
export async function openFresh(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByText('No bins yet')).toBeVisible();
}

/** Parsed layouts currently saved in localStorage. */
export async function savedLayouts(page: Page): Promise<
  {
    name: string;
    bins: { name: string; x: number; y: number; w: number; d: number; designId?: string }[];
  }[]
> {
  // Autosave is debounced; give it a moment.
  await page.waitForTimeout(500);
  return page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('gfo:v1:layout:'))
      .map((k) => JSON.parse(localStorage.getItem(k)!)),
  );
}

/** Saved bin designs in localStorage (written synchronously on save). */
export async function storedDesigns(
  page: Page,
): Promise<{ id: string; name: string; params: { gridX: number; gridY: number } }[]> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('gfo:v1:designs');
    return raw ? JSON.parse(raw).designs : [];
  });
}

export const bins = (page: Page) => page.locator('#canvas-viewport [data-bin-id]');

/** True when the app shows its phone layout (same breakpoint as `useBreakpoint`). */
export const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;

/**
 * The app's primary shortcut modifier on this page (⌘ on Apple platforms,
 * Ctrl elsewhere), detected the way the app does. Playwright's ControlOrMeta
 * follows the host OS instead, which differs from an emulated device's.
 */
export async function modifierKey(page: Page): Promise<'Meta' | 'Control'> {
  const apple = await page.evaluate(() =>
    /Mac|iPhone|iPad|iPod/i.test(
      (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData
        ?.platform ??
        navigator.platform ??
        navigator.userAgent,
    ),
  );
  return apple ? 'Meta' : 'Control';
}

/** Run something that starts a download and return the download. */
export async function downloadFrom(page: Page, trigger: () => Promise<void>): Promise<Download> {
  const [download] = await Promise.all([page.waitForEvent('download'), trigger()]);
  return download;
}

/** The bytes of a finished download. */
export async function downloadBytes(download: Download): Promise<Buffer> {
  return readFile(await download.path());
}

/** Open the top bar's Import or Export dialog (in the "More actions" menu on phones). */
export async function openTopBarDialog(
  page: Page,
  label: 'Import layouts' | 'Export layouts',
): Promise<Locator> {
  if (isPhone(page)) {
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: `${label}…` }).click();
  } else {
    await page.getByRole('button', { name: label, exact: true }).click();
  }
  const dialog = page.getByRole('dialog', { name: label });
  await expect(dialog).toBeVisible();
  return dialog;
}

/**
 * Show the library or the layout settings: a sidebar tab on desktop, a bottom
 * sheet on phones. Returns the region that holds them.
 */
export async function openSidePanel(page: Page, panel: 'Library' | 'Layout'): Promise<Locator> {
  if (isPhone(page)) {
    await page
      .getByRole('navigation', { name: 'Panels' })
      .getByRole('button', { name: panel === 'Library' ? 'Add' : 'Layout', exact: true })
      .click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    return sheet;
  }
  await page.getByRole('tab', { name: panel, exact: true }).click();
  return page.getByRole('tabpanel');
}

/** Details of the selected bin: the docked inspector, or the Details sheet on phones. */
export async function openInspector(page: Page): Promise<Locator> {
  if (isPhone(page)) {
    await page.getByRole('button', { name: 'Edit details' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    return sheet;
  }
  return page.getByRole('complementary', { name: 'Inspector' });
}

/* -------------------------------------------------------------------------- */
/* Bin designer                                                               */
/* -------------------------------------------------------------------------- */

/** The bin designer workspace (all of its panels, on every screen size). */
export const designerView = (page: Page) => page.getByTestId('bin-designer');

/**
 * Wait until the geometry worker has built the current bin. The first build
 * loads the WASM engine, which can take a few seconds on a slow CI machine.
 * Nothing here depends on WebGL output: the status line comes from the worker.
 */
export async function expectGeometryBuilt(page: Page): Promise<void> {
  await expect(
    designerView(page)
      .getByRole('status')
      .filter({ hasText: /triangles .* built in/ }),
  ).toBeVisible({ timeout: 30_000 });
}

/** Switch to the bin designer and wait for its first build. */
export async function openDesigner(page: Page): Promise<Locator> {
  await page.getByRole('radio', { name: 'Bin designer' }).click();
  await expect(designerView(page)).toBeVisible();
  await expectGeometryBuilt(page);
  return designerView(page);
}

/** Switch back to the drawer layout editor. */
export async function openLayoutWorkspace(page: Page): Promise<void> {
  await page.getByRole('radio', { name: 'Drawer layout' }).click();
  await expect(designerView(page)).toHaveCount(0);
  await expect(page.getByRole('main', { name: 'Workspace' })).toBeVisible();
}

/** A saved bin in the designer's own "My bins" list. */
export const savedDesignRow = (page: Page, name: string) =>
  designerView(page)
    .getByRole('list', { name: 'Saved bins' })
    .getByRole('button', { name: new RegExp(`^${escapeRegExp(name)}`) });

/**
 * Turn the default 2×2 draft into a 3×2, 6U bin with two compartments, name
 * it and save it. Leaves the designer open.
 */
export async function designAndSaveBin(page: Page, name: string): Promise<void> {
  const designer = designerView(page);
  await designer.getByRole('button', { name: 'Increase Width' }).click();
  await expect(designer.getByTestId('designer-size')).toHaveText('125.5 × 83.5 × 46.4 mm');
  await designer.getByRole('button', { name: 'Increase Across' }).click();
  await expectGeometryBuilt(page);

  await designer.getByLabel('Name', { exact: true }).fill(name);
  await designer.getByRole('button', { name: 'Save bin', exact: true }).click();
  await expect(savedDesignRow(page, name)).toBeVisible();
}

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
