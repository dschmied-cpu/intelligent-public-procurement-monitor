import { test, expect } from '@playwright/test';

async function openImport(page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Import zakázek' })).toBeVisible();
}
async function preview(page, source) {
  await page.locator('#paste').fill(source);
  await page.getByRole('button', { name: 'Zkontrolovat import' }).click();
  await expect(page.locator('#preview')).toContainText('Náhled');
}
test('JSON import preview', async ({ page }) => {
  await openImport(page);
  await preview(page, JSON.stringify([{ title: 'Sečení zeleně', authority: 'Město Tábor', cpv: ['77310000'] }]));
  await expect(page.locator('#preview')).toContainText('Sečení zeleně');
});
test('CSV import preview with quoted delimiter', async ({ page }) => {
  await openImport(page);
  await preview(page, 'Název;Zadavatel;CPV;Předpokládaná hodnota\n"Sečení; mulčování";"Město Tábor";77310000;125000');
  await expect(page.locator('#preview')).toContainText('Sečení; mulčování');
});
test('XML import preview', async ({ page }) => {
  await openImport(page);
  await preview(page, '<?xml version="1.0"?><root><Tender><Title>Arboristické práce</Title><ContractingAuthority>Město Písek</ContractingAuthority><CPV>77340000</CPV></Tender></root>');
  await expect(page.locator('#preview')).toContainText('Arboristické práce');
});
test('HTML table import preview', async ({ page }) => {
  await openImport(page);
  await preview(page, '<table><thead><tr><th>Název</th><th>Zadavatel</th></tr></thead><tbody><tr><td>Údržba parků</td><td>Město Tábor</td></tr></tbody></table>');
  await expect(page.locator('#preview')).toContainText('Údržba parků');
});
test('structured text import preview', async ({ page }) => {
  await openImport(page);
  await preview(page, 'Název: Údržba zeleně\nZadavatel: Město Tábor\nCPV: 77310000\nLhůta: 17. 12. 2026');
  await expect(page.locator('#preview')).toContainText('Údržba zeleně');
});
test('malicious XML is rejected', async ({ page }) => {
  await openImport(page);
  await page.locator('#paste').fill('<!DOCTYPE x [<!ENTITY e "boom">]><x><Tender><Title>&e;</Title></Tender></x>');
  await page.getByRole('button', { name: 'Zkontrolovat import' }).click();
  await expect(page.locator('#preview')).toContainText('DOCTYPE nebo ENTITY');
});
