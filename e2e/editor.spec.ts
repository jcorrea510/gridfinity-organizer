import { expect, test } from '@playwright/test';
import { bins, openFresh, savedLayouts } from './helpers';

test.beforeEach(async ({ page }) => {
  await openFresh(page);
});

test('adds, names, drags and undoes bins', async ({ page }) => {
  await page.getByRole('button', { name: 'Add 2 by 2 bin' }).click();
  await page.getByRole('button', { name: 'Add 1 by 1 bin' }).click();
  await expect(bins(page)).toHaveCount(2);

  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await inspector.getByLabel('Name', { exact: true }).fill('M3 Screws');
  await expect(page.getByRole('img', { name: /M3 Screws, 1 by 1/ })).toBeVisible();

  // Drag the 1×1 bin three cells down.
  const bin = page.getByRole('img', { name: /M3 Screws/ });
  const box = (await bin.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + box.height * 3.05, {
    steps: 12,
  });
  await page.mouse.up();
  await expect(
    page.getByRole('img', { name: /M3 Screws, 1 by 1, 3U, column 2, row 3/ }),
  ).toBeVisible();

  await page.keyboard.press('Control+z');
  await expect(
    page.getByRole('img', { name: /M3 Screws, 1 by 1, 3U, column 2, row 0/ }),
  ).toBeVisible();
  await page.keyboard.press('Control+Shift+z');
  await expect(page.getByRole('img', { name: /column 2, row 3/ })).toBeVisible();
});

test('persists layouts across reloads', async ({ page }) => {
  await page.getByRole('button', { name: 'Open an example' }).click();
  await expect(bins(page)).toHaveCount(19);
  await page.reload();
  await expect(bins(page)).toHaveCount(19);
  await expect(
    page.getByRole('button', { name: /Current layout: Electronics Workbench/ }),
  ).toBeVisible();
  const layouts = await savedLayouts(page);
  expect(layouts.map((l) => l.name).sort()).toEqual(['Electronics Workbench', 'My Workshop']);
});

test('prevents overlapping placement', async ({ page }) => {
  const addTwoByTwo = page.getByRole('button', { name: 'Add 2 by 2 bin' }).last();
  await addTwoByTwo.click();
  await addTwoByTwo.click();
  // Second bin sits at column 2; moving it left by one cell would overlap.
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('img', { name: /column 2, row 0, selected/ })).toBeVisible();
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await inspector.getByRole('spinbutton', { name: 'Column (X)' }).fill('1');
  await inspector.getByRole('spinbutton', { name: 'Column (X)' }).press('Enter');
  await expect(page.getByRole('status').filter({ hasText: /Blocked by/ })).toBeVisible();
});

test('exports and re-imports layouts', async ({ page }) => {
  await page.getByRole('button', { name: 'Open an example' }).click();
  await page.getByRole('button', { name: 'Export layouts' }).click();
  const exportDialog = page.getByRole('dialog', { name: 'Export layouts' });
  await exportDialog.getByText('All layouts (2)').click();
  // Scoped and exact: the inspector and layout panel have "Download STL"/"Download all print files" buttons.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    exportDialog.getByRole('button', { name: 'Download', exact: true }).click(),
  ]);
  const file = await download.path();
  expect(download.suggestedFilename()).toMatch(/\.gridfinity\.json$/);

  await page.getByRole('button', { name: 'Import layouts' }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Choose file…' }).click(),
  ]);
  await chooser.setFiles(file);
  await expect(page.getByText('Found 2 layouts')).toBeVisible();
  await page.getByRole('button', { name: 'Import 2 layouts' }).click();
  await expect(page.getByRole('button', { name: /Current layout: My Workshop 2/ })).toBeVisible();
  expect((await savedLayouts(page)).length).toBe(4);
});

test('rejects malformed import files gracefully', async ({ page }) => {
  await page.getByRole('button', { name: 'Import layouts' }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Choose file…' }).click(),
  ]);
  await chooser.setFiles({
    name: 'broken.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"layouts": ['),
  });
  await expect(page.getByRole('dialog').getByText(/not valid JSON/)).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('button', { name: /^Import/ })).toBeDisabled();
});
