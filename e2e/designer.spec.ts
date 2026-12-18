/**
 * The bin designer. Runs in both the desktop and the mobile project: every
 * designer locator is scoped to the designer itself (its panels are arranged
 * differently per screen size), and layout-side steps go through helpers that
 * know the phone UI (bottom sheets, the "More actions" menu).
 *
 * Nothing here depends on WebGL output: geometry is built in a worker and
 * reported in the status line, and downloads are checked byte by byte.
 */
import { expect, test } from '@playwright/test';
import {
  bins,
  designAndSaveBin,
  designerView,
  downloadBytes,
  downloadFrom,
  expectGeometryBuilt,
  modifierKey,
  openDesigner,
  openFresh,
  openInspector,
  openLayoutWorkspace,
  openSidePanel,
  openTopBarDialog,
  savedDesignRow,
  savedLayouts,
  storedDesigns,
} from './helpers';

const PLACE = 'Place in “My Workshop”';

test.beforeEach(async ({ page }) => {
  await openFresh(page);
});

test('designs a bin and downloads STL and 3MF print files', async ({ page }) => {
  const designer = await openDesigner(page);
  await expect(page.getByRole('radio', { name: 'Bin designer' })).toBeChecked();
  // Layout-only controls leave the top bar.
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Current layout:/ })).toHaveCount(0);

  await designAndSaveBin(page, 'Drill bits');

  const stl = await downloadFrom(page, () =>
    designer.getByRole('button', { name: 'STL', exact: true }).click(),
  );
  expect(stl.suggestedFilename()).toBe('drill-bits-3x2x6u.stl');
  const stlBytes = await downloadBytes(stl);
  const triangles = stlBytes.readUInt32LE(80);
  expect(triangles).toBeGreaterThan(100);
  expect(stlBytes.length).toBe(84 + triangles * 50);

  const threeMf = await downloadFrom(page, () =>
    designer.getByRole('button', { name: '3MF', exact: true }).click(),
  );
  expect(threeMf.suggestedFilename()).toBe('drill-bits-3x2x6u.3mf');
  const zip = await downloadBytes(threeMf);
  expect(zip.subarray(0, 2).toString('latin1')).toBe('PK');
  expect(zip.includes('3D/3dmodel.model')).toBe(true);
});

test('remembers the chosen workspace across reloads', async ({ page }) => {
  await openDesigner(page);
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Bin designer' })).toBeChecked();
  await expect(designerView(page)).toBeVisible();
  await expectGeometryBuilt(page);

  await openLayoutWorkspace(page);
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Drawer layout' })).toBeChecked();
  await expect(page.getByText('No bins yet')).toBeVisible();
  await expect(designerView(page)).toHaveCount(0);
});

test('a saved bin survives a reload and appears in the library', async ({ page }) => {
  await openDesigner(page);
  await designAndSaveBin(page, 'Drill bits');

  await page.reload();
  const designer = designerView(page);
  await expect(savedDesignRow(page, 'Drill bits')).toHaveAttribute('aria-current', 'true');
  await expect(designer.getByLabel('Name', { exact: true })).toHaveValue('Drill bits');
  await expect(designer.getByTestId('designer-size')).toHaveText('125.5 × 83.5 × 46.4 mm');
  // The reloaded draft matches what was saved: nothing left to save.
  await expect(designer.getByRole('button', { name: 'Save changes', exact: true })).toBeDisabled();
  expect(await storedDesigns(page)).toEqual([
    expect.objectContaining({
      name: 'Drill bits',
      params: expect.objectContaining({ gridX: 3, gridY: 2 }),
    }),
  ]);

  await openLayoutWorkspace(page);
  const library = await openSidePanel(page, 'Library');
  await library.getByRole('button', { name: 'Add Drill bits', exact: true }).click();
  await expect(bins(page)).toHaveCount(1);
  await expect(
    page.getByRole('img', { name: /^Drill bits, 3 by 2, 6U, .*selected/ }),
  ).toBeVisible();

  // The inspector's print file comes from the saved design.
  const inspector = await openInspector(page);
  await expect(inspector.getByText(/From the saved bin “Drill bits”/)).toBeVisible();
  const stl = await downloadFrom(page, () =>
    inspector.getByRole('button', { name: 'Download STL', exact: true }).click(),
  );
  expect(stl.suggestedFilename()).toBe('drill-bits-3x2x6u.stl');
});

test('places the bin being designed in the open layout', async ({ page }) => {
  await openDesigner(page);
  await designAndSaveBin(page, 'Drill bits');

  await designerView(page).getByRole('button', { name: PLACE, exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Drawer layout' })).toBeChecked();
  await expect(bins(page)).toHaveCount(1);
  await expect(
    page.getByRole('img', { name: /^Drill bits, 3 by 2, 6U, .*selected/ }),
  ).toBeVisible();
  // Placing an unchanged saved bin doesn't save another copy.
  expect(await storedDesigns(page)).toHaveLength(1);

  // The layout's print files: one zip with an STL per part and a parts list.
  const layoutPanel = await openSidePanel(page, 'Layout');
  const download = await downloadFrom(page, () =>
    layoutPanel.getByRole('button', { name: 'Download all print files (.zip)' }).click(),
  );
  expect(download.suggestedFilename()).toBe('my-workshop-print-files.zip');
  const zip = await downloadBytes(download);
  expect(zip.subarray(0, 2).toString('latin1')).toBe('PK');
  expect(zip.includes('1x-drill-bits-3x2x6u.stl')).toBe(true);
  expect(zip.includes('print-list.txt')).toBe(true);
});

test('layout shortcuts do not reach the layout from the designer', async ({ page }) => {
  await page.getByRole('button', { name: 'Add 2×2 bin' }).click();
  await expect(page.getByRole('img', { name: /2 by 2, .*selected/ })).toBeVisible();

  const mod = await modifierKey(page);
  const designer = await openDesigner(page);
  const size = designer.getByTestId('designer-size');
  const before = await size.textContent();
  // Undo, add, rotate and delete all act on the layout, which isn't on screen.
  for (const key of [`${mod}+z`, 'n', 'r', 'Delete']) {
    await page.keyboard.press(key);
  }
  await expect(designerView(page)).toBeVisible();
  await expect(size).toHaveText(before!);

  await openLayoutWorkspace(page);
  await expect(bins(page)).toHaveCount(1);
  // The history is intact: the same shortcut in the layout undoes the add.
  await page.keyboard.press(`${mod}+z`);
  await expect(bins(page)).toHaveCount(0);
});

test('exports saved bins with the layout and imports them elsewhere', async ({ page, browser }) => {
  await openDesigner(page);
  await designAndSaveBin(page, 'Drill bits');
  await designerView(page).getByRole('button', { name: PLACE, exact: true }).click();
  await expect(bins(page)).toHaveCount(1);

  const exportDialog = await openTopBarDialog(page, 'Export layouts');
  const file = await downloadFrom(page, () =>
    exportDialog.getByRole('button', { name: 'Download', exact: true }).click(),
  );
  expect(file.suggestedFilename()).toMatch(/\.gridfinity\.json$/);
  const exported = JSON.parse((await downloadBytes(file)).toString('utf8'));
  expect(exported.designs).toEqual([expect.objectContaining({ name: 'Drill bits' })]);
  const designId: string = exported.designs[0].id;
  expect(exported.layouts).toEqual([
    expect.objectContaining({ bins: [expect.objectContaining({ designId })] }),
  ]);
  const path = await file.path();

  // A second browser context with empty storage stands in for another device.
  // It inherits this project's device settings.
  const context = await browser.newContext();
  try {
    const other = await context.newPage();
    await openFresh(other);
    expect(await storedDesigns(other)).toEqual([]);

    const importFile = async () => {
      const dialog = await openTopBarDialog(other, 'Import layouts');
      const [chooser] = await Promise.all([
        other.waitForEvent('filechooser'),
        dialog.getByRole('button', { name: 'Choose file…' }).click(),
      ]);
      await chooser.setFiles(path);
      await expect(dialog.getByText('Found 1 layout')).toBeVisible();
      await dialog.getByRole('button', { name: 'Import 1 layout', exact: true }).click();
      await expect(dialog).toBeHidden();
    };

    await importFile();
    await expect(
      other.getByRole('status').filter({ hasText: 'Also added 1 saved bin to My bins.' }),
    ).toBeVisible();
    await expect(bins(other)).toHaveCount(1);
    await expect(other.getByRole('img', { name: /^Drill bits, 3 by 2, 6U,/ })).toBeVisible();
    // The design keeps its id, so the imported bin still points at it.
    expect(await storedDesigns(other)).toEqual([
      expect.objectContaining({ id: designId, name: 'Drill bits' }),
    ]);
    expect((await savedLayouts(other)).flatMap((l) => l.bins.map((b) => b.designId))).toContain(
      designId,
    );
    const library = await openSidePanel(other, 'Library');
    await expect(
      library.getByRole('button', { name: 'Add Drill bits', exact: true }),
    ).toBeVisible();
    await other.keyboard.press('Escape');

    // Importing the same file again adds the layout but not a second copy of the bin.
    await importFile();
    expect(await storedDesigns(other)).toHaveLength(1);
  } finally {
    await context.close();
  }
});
