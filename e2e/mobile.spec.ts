import { expect, test } from '@playwright/test';
import { bins, openFresh } from './helpers';

test('works on a phone: add a bin from the sheet and edit it', async ({ page }) => {
  await openFresh(page);
  await page.getByRole('button', { name: 'Add', exact: true }).tap();
  await page.getByRole('button', { name: 'Add 2 by 2 bin' }).tap();
  await expect(bins(page)).toHaveCount(1);
  // The sheet closes and quick actions appear for the new selection.
  await page.getByRole('button', { name: 'Edit details' }).tap();
  await page.getByRole('dialog').getByLabel('Name', { exact: true }).fill('Arduino Parts');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('img', { name: /Arduino Parts/ })).toBeVisible();
});
