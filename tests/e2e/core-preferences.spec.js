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
