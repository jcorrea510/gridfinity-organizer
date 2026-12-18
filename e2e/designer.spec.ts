import { expect, test } from '@playwright/test';
import { bins, openFresh } from './helpers';

test.beforeEach(async ({ page }) => {
  await openFresh(page);
});

test('designs, saves, downloads and places a bin', async ({ page }) => {
  await page.getByRole('radio', { name: 'Bin designer' }).click();
  const designer = page.getByTestId('bin-designer');
  await expect(designer).toBeVisible();

  // Geometry builds in the worker.
  await expect(page.getByText(/triangles · .* built in/)).toBeVisible({ timeout: 20_000 });

  const settings = page.getByRole('complementary', { name: 'Bin settings' });
  await settings.getByRole('button', { name: 'Increase Width' }).click();
  await expect(page.getByTestId('designer-size')).toHaveText('125.5 × 83.5 × 46.4 mm');
  await settings.getByRole('button', { name: 'Increase Across' }).click();

  const save = page.getByRole('complementary', { name: 'Save and print' });
  await save.getByLabel('Name', { exact: true }).fill('Drill bits');
  await save.getByRole('button', { name: 'Save bin' }).click();
  await expect(save.getByRole('list', { name: 'Saved bins' })).toContainText('Drill bits');

  const download = page.waitForEvent('download');
  await save.getByRole('button', { name: 'STL' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('drill-bits-3x2x6u.stl');

  // Survives a reload.
  await page.reload();
  await expect(page.getByTestId('bin-designer')).toBeVisible();
  await expect(
    page.getByRole('complementary', { name: 'Save and print' }).getByText('Drill bits').first(),
  ).toBeVisible();

  // Place it in the layout from the designer.
  await page
    .getByRole('complementary', { name: 'Save and print' })
    .getByRole('button', { name: /Place in/ })
    .click();
  await expect(bins(page)).toHaveCount(1);
  await expect(page.getByRole('img', { name: /Drill bits, 3 by 2, 6U/ })).toBeVisible();

  // It is in the library too, and the inspector offers its print file.
  await page.getByRole('button', { name: 'Add Drill bits' }).click();
  await expect(bins(page)).toHaveCount(2);
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await expect(inspector.getByText(/From the saved bin “Drill bits”/)).toBeVisible();
});
