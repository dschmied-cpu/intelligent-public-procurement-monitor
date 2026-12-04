import { test, expect } from '@playwright/test';

test('automatic theme follows system changes and explicit light remains respected', async ({ page }) => {
  await page.goto('/');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.locator('nav button[data-page="settings"]').click();
  await page.locator('#theme').selectOption('auto');
  await page.locator('[data-action="saveSettings"]').click();
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'auto');
  await expect.poll(() => page.locator('body').evaluate(el => getComputedStyle(el).getPropertyValue('--bg').trim())).toBe('#111915');

  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => page.locator('body').evaluate(el => getComputedStyle(el).getPropertyValue('--bg').trim())).not.toBe('#111915');

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.locator('nav button[data-page="settings"]').click();
  await page.locator('#theme').selectOption('light');
  await page.locator('[data-action="saveSettings"]').click();
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'light');
  await expect.poll(() => page.locator('body').evaluate(el => getComputedStyle(el).getPropertyValue('--bg').trim())).not.toBe('#111915');
});

test('tender search is debounced and preserves focus and cursor', async ({ page }) => {
  await page.goto('/');
  await page.locator('nav button[data-page="data"]').click();
  await page.locator('#paste').fill(JSON.stringify([
    { title: 'Arboristické ošetření stromů – Tábor', authority: 'Město Tábor', cpv: ['77340000'], location: 'Jihočeský kraj' },
    { title: 'Sečení travních porostů – Písek', authority: 'Město Písek', cpv: ['77310000'], location: 'Jihočeský kraj' }
  ]));
  await page.locator('[data-action="preview"]').click();
  await expect(page.locator('#preview')).toContainText('Náhled');
  await page.getByRole('button', { name: 'Potvrdit import' }).click();
  await page.locator('nav button[data-page="tenders"]').click();

  const search = page.locator('#search');
  await search.fill('Arbor');
  await expect(page.getByRole('button', { name: 'Arboristické ošetření stromů – Tábor', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sečení travních porostů – Písek', exact: true })).toHaveCount(0);
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('Arbor');
  await expect.poll(() => search.evaluate(el => el.selectionStart)).toBe(5);
});


test('tender list paginates, loads more, and resets after search and filter changes', async ({ page }) => {
  await page.goto('/');
  const records = Array.from({ length: 25 }, (_, index) => ({
    title: `Tender pagination test ${String(index + 1).padStart(2, '0')}`,
    authority: 'Testovací zadavatel',
    description: 'Údržba zeleně a sečení travních porostů',
    cpv: ['77310000'],
    location: 'Jihočeský kraj',
    url: `https://example.test/tender/${index + 1}`
  }));

  await page.locator('nav button[data-page="data"]').click();
  await page.locator('#paste').fill(JSON.stringify(records));
  await page.locator('[data-action="preview"]').click();
  await page.getByRole('button', { name: 'Potvrdit import' }).click();
  await page.locator('nav button[data-page="tenders"]').click();

  await expect(page.locator('#tenderResults article')).toHaveCount(20);
  await expect(page.locator('.result-summary')).toContainText('zobrazeno 20 z 25');
  await page.getByRole('button', { name: 'Načíst dalších 5 zakázek' }).click();
  await expect(page.locator('#tenderResults article')).toHaveCount(25);
  await expect(page.locator('[data-action="loadMore"]')).toHaveCount(0);

  await page.locator('#search').fill('Tender pagination test 25');
  await expect(page.locator('#tenderResults article')).toHaveCount(1);
  await expect(page.locator('.result-summary')).toContainText('zobrazeno 1 z 1');

  await page.locator('#search').fill('Tender pagination test');
  await expect(page.locator('#tenderResults article')).toHaveCount(20);
  await expect(page.locator('.result-summary')).toContainText('zobrazeno 20 z 25');
  await page.locator('#regionFilter').selectOption('Jihočeský kraj');
  await expect(page.locator('#tenderResults article')).toHaveCount(20);
  await expect(page.locator('.result-summary')).toContainText('zobrazeno 20 z 25');
  await page.locator('#sort').selectOption('deadline');
  await expect(page.locator('#sort')).toHaveValue('deadline');
  await expect(page.locator('#regionFilter')).toHaveValue('Jihočeský kraj');
  await expect(page.locator('#tenderResults article')).toHaveCount(20);
});


test('tender work pipeline, notes and checklist persist after reload', async ({ page }) => {
  await page.goto('/');
  await page.locator('nav button[data-page="data"]').click();
  await page.locator('#paste').fill(JSON.stringify([{ id: 'workflow-tender-1', title: 'Pracovní test – údržba zeleně', authority: 'Město Tábor', cpv: ['77310000'], location: 'Jihočeský kraj', url: 'https://example.test/workflow-tender-1' }]));
  await page.locator('[data-action="preview"]').click();
  await page.getByRole('button', { name: 'Potvrdit import' }).click();
  await page.locator('nav button[data-page="tenders"]').click();
  await page.getByRole('button', { name: 'Pracovní test – údržba zeleně' }).click();
  await page.locator('#workStatus').selectOption('Připravuji');
  await page.locator('#workNotes').fill('Vyžádat cenovou nabídku od subdodavatele.');
  await page.locator('[data-work-check="documents"]').check();
  await page.locator('[data-work-check="pricing"]').check();
  await page.getByRole('button', { name: 'Uložit pracovní stav' }).click();
  await expect(page.locator('#workStatus')).toHaveValue('Připravuji');
  await expect(page.locator('#workNotes')).toHaveValue('Vyžádat cenovou nabídku od subdodavatele.');
  await page.reload();
  await page.locator('nav button[data-page="tenders"]').click();
  await page.getByRole('button', { name: 'Pracovní test – údržba zeleně' }).click();
  await expect(page.locator('#workStatus')).toHaveValue('Připravuji');
  await expect(page.locator('#workNotes')).toHaveValue('Vyžádat cenovou nabídku od subdodavatele.');
  await expect(page.locator('[data-work-check="documents"]')).toBeChecked();
  await expect(page.locator('[data-work-check="pricing"]')).toBeChecked();
});
