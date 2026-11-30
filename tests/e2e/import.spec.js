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


test('manual tender lifecycle: create, edit, persist after reload, and archive', async ({ page }) => {
  await openImport(page);
  await page.getByRole('button', { name: '+ Ručně přidat', exact: true }).click();
  const dialog = page.locator('#modal');
  await expect(dialog.getByRole('heading', { name: 'Nová zakázka' })).toBeVisible();
  await dialog.locator('[name="title"]').fill('E2E – údržba zeleně Tábor');
  await dialog.locator('[name="authority"]').fill('Město Tábor');
  await dialog.locator('[name="description"]').fill('Testovací životní cyklus zakázky');
  await dialog.locator('[name="valueCzk"]').fill('125000');
  await dialog.locator('[name="cpv"]').fill('77310000');
  await dialog.getByRole('button', { name: 'Uložit zakázku' }).click();
  await expect(dialog).not.toBeVisible();

  await page.locator('nav button[data-page="tenders"]').click();
  const created = page.getByRole('button', { name: 'E2E – údržba zeleně Tábor', exact: true });
  await expect(created).toBeVisible();
  await created.click();
  await dialog.getByRole('button', { name: 'Upravit' }).click();
  await dialog.locator('[name="title"]').fill('E2E – údržba zeleně Tábor – upraveno');
  await dialog.locator('[name="authority"]').fill('Město Tábor – odbor správy');
  await dialog.getByRole('button', { name: 'Uložit zakázku' }).click();

  await expect(page.getByRole('button', { name: 'E2E – údržba zeleně Tábor – upraveno', exact: true })).toBeVisible();
  await page.reload();
  await page.locator('nav button[data-page="tenders"]').click();
  const persisted = page.getByRole('button', { name: 'E2E – údržba zeleně Tábor – upraveno', exact: true });
  await expect(persisted).toBeVisible();
  await persisted.click();
  await dialog.getByRole('button', { name: 'Archivovat' }).click();
  await expect(page.getByRole('button', { name: 'E2E – údržba zeleně Tábor – upraveno', exact: true })).toHaveCount(0);

  await page.reload();
  await page.locator('nav button[data-page="tenders"]').click();
  await expect(page.getByRole('button', { name: 'E2E – údržba zeleně Tábor – upraveno', exact: true })).toHaveCount(0);
});

test('Hlídač tender detail exposes verified procurement document links', async ({ page }) => {
  await openImport(page);
  await page.getByRole('button', { name: 'Načíst živé zakázky' }).click();
  await page.locator('nav button[data-page="tenders"]').click();
  const tender = page.getByRole('button', { name: 'Rekonstrukce vybraných alejí na Novoborsku - komunikace č. II/263 Kravaře', exact: true });
  await expect(tender).toBeVisible();
  await tender.click();
  const dialog = page.locator('#modal');
  await expect(dialog.getByRole('link', { name: 'Otevřít profil zadavatele' })).toHaveAttribute('href', 'https://profily.proebiz.com/profile/70946078');
  await expect(dialog.getByRole('link', { name: 'Příloha č. 9 - Požadavky na elektronickou komunikaci Josephine' })).toHaveAttribute('href', 'https://profily.proebiz.com/tender/6337/attachments/download/48761');
  await expect(dialog).toContainText('1 z 10 evidovaných dokumentů');
});

test('TED live feed can be imported without mixing source IDs', async ({ page }) => {
  await page.route('**/data/ted-tenders.json', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      schemaVersion: 1,
      source: 'TED Search API v3',
      sourceScope: 'ACTIVE – published TED notices',
      fetchedAt: '2026-11-30T00:00:00.000Z',
      count: 1,
      reportedTotal: 1,
      excludedExpiredCount: 0,
      records: [{
        id: 'ted-123456-2026',
        title: 'TED E2E – Údržba veřejné zeleně',
        authority: 'Město Tábor',
        description: '',
        cpv: ['77310000'],
        valueCzk: 125000,
        currency: 'CZK',
        deadline: '2026-12-20',
        deadlineVerification: 'verified_from_search_result',
        location: 'Tábor',
        url: 'https://ted.europa.eu/en/notice/-/detail/123456-2026',
        source: 'TED – Tenders Electronic Daily',
        status: 'Aktivní dle TED scope ACTIVE'
      }]
    })
  }));
  await openImport(page);
  await page.getByRole('button', { name: 'Načíst evropské zakázky TED' }).click();
  await expect(page.locator('#tedStatus')).toContainText('1 aktivních záznamů');
  await page.locator('nav button[data-page="tenders"]').click();
  const tender = page.getByRole('button', { name: 'TED E2E – Údržba veřejné zeleně', exact: true });
  await expect(tender).toBeVisible();
  await tender.click();
  await expect(page.locator('#modal')).toContainText('TED – Tenders Electronic Daily');
  await expect(page.locator('#modal').getByRole('link', { name: 'Otevřít původní zakázku' })).toHaveAttribute('href', 'https://ted.europa.eu/en/notice/-/detail/123456-2026');
});


test('TED cached offline feed is clearly labelled as stale cached data', async ({ page }) => {
  await page.route('**/data/ted-tenders.json', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    headers: { 'X-IPPM-Offline': 'cached' },
    body: JSON.stringify({
      schemaVersion: 1,
      source: 'TED Search API v3',
      sourceScope: 'ACTIVE – published TED notices',
      fetchedAt: '2026-11-30T00:00:00.000Z',
      count: 1,
      reportedTotal: 1,
      excludedExpiredCount: 0,
      records: [{
        id: 'ted-offline-123',
        title: 'TED offline cache – údržba zeleně',
        authority: 'Město Tábor',
        cpv: ['77310000'],
        valueCzk: null,
        estimatedValue: null,
        valueType: 'missing_or_ambiguous',
        deadline: '',
        deadlineVerification: 'missing_in_search_result',
        location: '',
        placeOfPerformance: [],
        url: 'https://ted.europa.eu/en/notice/-/detail/offline-123',
        source: 'TED – Tenders Electronic Daily',
        status: 'Aktivní dle TED scope ACTIVE'
      }]
    })
  }));
  await openImport(page);
  await page.getByRole('button', { name: 'Načíst evropské zakázky TED' }).click();
  await expect(page.locator('#tedStatus')).toContainText('OFFLINE · poslední uložený TED feed z');
  await expect(page.locator('#tedStatus')).not.toContainText('TED aktualizováno');
});


test('restored backup cannot inject javascript URLs into external source links', async ({ page }) => {
  await openImport(page);
  page.on('dialog', dialog => dialog.accept());
  const backup = {
    version: 3,
    tenders: [],
    settings: {
      nenUrl: 'javascript:alert(document.domain)',
      hlidarUrl: 'data:text/html,<script>alert(1)</script>'
    },
    events: []
  };
  await expect(page.locator('#paste')).toBeVisible();
  const backupInput = page.locator('input[type="file"]').last();
  await expect(backupInput).toBeAttached();
  await backupInput.setInputFiles({
    name: 'malicious-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup))
  });
  await expect(page.locator('#app')).toContainText('Import zakázek');
  await page.locator('nav button[data-page="overview"]').click();
  await expect(page.locator('#app a').filter({ hasText: 'Otevřít NEN' })).toHaveAttribute('href', '#');
  await expect(page.locator('#app a').filter({ hasText: 'Hlídač státu' })).toHaveAttribute('href', '#');
  await page.reload();
  await expect(page.locator('#app a').filter({ hasText: 'Otevřít NEN' })).toHaveAttribute('href', '#');
  await expect(page.locator('#app a').filter({ hasText: 'Hlídač státu' })).toHaveAttribute('href', '#');
});
