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
test('Hlídač státu public tender JSON schema mapping', async ({ page }) => {
  await openImport(page);
  await preview(page, JSON.stringify([{ Id: 'vz-123', NazevZakazky: 'Sečení městských trávníků', Zadavatel: { ICO: '00234567', Jmeno: 'Město Tábor' }, CPV: ['77310000', '77314000'], LhutaDoruceni: '2026-12-17T10:00:00', OdhadovanaHodnotaBezDPH: 125000 }]));
  await expect(page.locator('#preview')).toContainText('Sečení městských trávníků');
  await expect(page.locator('#preview')).toContainText('Město Tábor');
});
test('CSV import preview with quoted delimiter', async ({ page }) => {
  await openImport(page);
  await preview(page, 'Název;Zadavatel;CPV;Předpokládaná hodnota\n"Sečení; mulčování";"Město Tábor";77310000;125000');
  await expect(page.locator('#preview')).toContainText('Sečení; mulčování');
});
test('XML import preview', async ({ page }) => {
  await openImport(page);
  await preview(page, '<n:root xmlns:n="urn:test"><n:Tender><n:NazevZakazky>Arboristické práce</n:NazevZakazky><n:Zadavatel><n:Jmeno>Město Písek</n:Jmeno><n:ICO>12345678</n:ICO></n:Zadavatel><n:CPV>77340000</n:CPV></n:Tender></n:root>');
  await expect(page.locator('#preview')).toContainText('Arboristické práce');
});
test('HTML table import preview', async ({ page }) => {
  await openImport(page);
  await preview(page, '<html><body><table><thead><tr><th>Název</th><th>Zadavatel</th></tr></thead><tbody><tr><td>Údržba parků</td><td>Město Tábor</td></tr></tbody></table></body></html>');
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

test('Czech thousands and decimal separators are parsed as a numeric tender value', async ({ page }) => {
  await openImport(page);
  await preview(page, JSON.stringify([{ title: 'Kontrola české částky', authority: 'Město Tábor', valueCzk: '1.234.567,89' }]));
  await page.getByRole('button', { name: 'Potvrdit import' }).click();
  await page.locator('nav button[data-page="tenders"]').click();
  await page.getByRole('button', { name: 'Kontrola české částky' }).click();
  await expect(page.locator('#modal')).toContainText(/1\s234\s568 Kč/);
});
