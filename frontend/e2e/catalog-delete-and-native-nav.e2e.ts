import { api, expect, registerViaUi, test } from './support';

// Trash buttons on Mes clients / Mes produits always go through the shared
// confirmation dialog (ConfirmDialogComponent), and the native shells' top
// bar fits the big "+" plus every shortcut icon on a 320px-wide phone.
test.describe('Delete from lists + native navbar', () => {
  test.beforeEach(async ({ page }) => {
    await registerViaUi(page, 'Non');
    await api(page, 'post', '/customers', { name: 'Client à supprimer' });
    await api(page, 'post', '/products', {
      name: 'Produit à supprimer',
      unit: 'UNIT',
      priceCents: 1000,
      code: 'REF-DEL',
    });
  });

  for (const { path, name, title } of [
    { path: '/clients', name: 'Client à supprimer', title: 'Supprimer ce client ?' },
    { path: '/produits', name: 'Produit à supprimer', title: 'Supprimer ce produit ?' },
  ]) {
    test(`${path}: trash asks for confirmation, cancel keeps, confirm removes`, async ({
      page,
    }) => {
      await page.goto(path);
      const row = page.getByRole('listitem').filter({ hasText: name });
      const dialog = page.getByRole('dialog', { name: title });

      await row.getByRole('button', { name: `Supprimer ${name}` }).click();
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText('restent intacts');
      await expect(dialog).toContainText(/statistiques.* ne changent pas/);
      // Really on screen once modalMorph's open animation settles — not just
      // mounted (see the "invisible panel during growth" bug in
      // modal-morph.component.html).
      const confirm = dialog.getByTestId('confirm-dialog-confirm');
      await expect(confirm).toBeVisible();
      await expect(confirm).toHaveCSS('visibility', 'visible');
      await expect(dialog).toHaveCSS('opacity', '1');
      await dialog.getByTestId('confirm-dialog-cancel').click();
      await expect(dialog).toBeHidden();
      await expect(row).toBeVisible();

      await row.getByRole('button', { name: `Supprimer ${name}` }).click();
      await dialog.getByTestId('confirm-dialog-confirm').click();
      await expect(dialog).toBeHidden();
      await expect(row).toHaveCount(0);

      await page.reload();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('listitem').filter({ hasText: name })).toHaveCount(0);
    });
  }

  test('native top bar: no logo, big "+", clients & prestations shortcuts, fits 320px', async ({
    page,
    platform,
  }) => {
    test.skip(platform === 'web', 'native shells only');
    const nav = page.locator('nav').first();

    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 700 });
      await page.goto('/factures');
      await expect(nav.locator('img')).toHaveCount(0);

      const plus = nav.getByRole('link', { name: 'Nouveau document' }).first();
      const plusBox = (await plus.boundingBox())!;
      expect(plusBox.height).toBeGreaterThanOrEqual(40);
      expect(plusBox.width).toBeGreaterThanOrEqual(40);

      for (const label of [
        'Mes documents',
        'Mes clients',
        'Mes produits',
        'Mes prestations',
        'Statistiques',
        'Mon entreprise',
      ]) {
        const link = nav.getByRole('link', { name: label }).first();
        await expect(link).toBeVisible();
        const box = (await link.boundingBox())!;
        expect(box.x + box.width, `${label} @${width}px`).toBeLessThanOrEqual(width);
      }
      const hamburger = nav.getByRole('button', { name: 'Ouvrir le menu' });
      const hamburgerBox = (await hamburger.boundingBox())!;
      expect(hamburgerBox.x + hamburgerBox.width).toBeLessThanOrEqual(width);
      // Everything on one row.
      expect(Math.abs(hamburgerBox.y - plusBox.y)).toBeLessThan(4);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    }

    await nav.getByRole('link', { name: 'Mes prestations' }).first().click();
    await page.waitForURL('**/prestations');
    await nav.getByRole('link', { name: 'Mes clients' }).first().click();
    await page.waitForURL('**/clients');
  });
});
