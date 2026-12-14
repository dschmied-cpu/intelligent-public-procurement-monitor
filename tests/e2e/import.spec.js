import { readFile } from 'node:fs/promises';
import { deflateRawSync } from 'node:zlib';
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

async function revealTender(page, title) {
  const tender = page.getByRole('button', { name: title, exact: true });
  for (let batch = 0; batch < 100 && await tender.count() === 0; batch++) {
    const loadMore = page.locator('[data-action="loadMore"]');
    if (await loadMore.count() === 0) break;
    await loadMore.click();
  }
  await expect(tender).toBeVisible();
  return tender;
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
  await page.getByRole('button', { name: 'Načíst poslední uložený feed' }).click();
  await page.locator('nav button[data-page="tenders"]').click();
  const tender = await revealTender(page, 'Rekonstrukce vybraných alejí na Novoborsku - komunikace č. II/263 Kravaře');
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


function makeDeflatedZip(filename, content) {
  const name = Buffer.from(filename, 'utf8');
  const data = Buffer.from(content, 'utf8');
  const compressed = deflateRawSync(data);
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    return c >>> 0;
  });
  let crc = 0xffffffff;
  for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  crc = (crc ^ 0xffffffff) >>> 0;

  const local = Buffer.alloc(30 + name.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0, 6);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  name.copy(local, 30);

  const central = Buffer.alloc(46 + name.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28);
  name.copy(central, 46);

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length + compressed.length, 16);
  return Buffer.concat([local, compressed, central, end]);
}

test('large ISVZ ZIP archive is streamed and imported in batches', async ({ page }) => {
  await openImport(page);
  page.once('dialog', dialog => dialog.accept());
  const zip = makeDeflatedZip('VZ-10-2026.json', JSON.stringify({
    obdobi_od: '2026-10-01T00:00:00',
    obdobi_do: '2026-10-31T23:59:59',
    verze: '2.10.2',
    data: [
      { verejna_zakazka: {
        identifikator_NIPEZ: 'RVZTEST001',
        nazev_verejne_zakazky: 'ISVZ – údržba zeleně Tábor',
        zadavaci_postupy: [{ zadavatel_zadavaciho_postupu: { zadavatele: [{
          zadava_zadavaci_postup: true,
          subjekt: { nazev_subjektu: 'Město Tábor', ico: '00234567' }
        }] } }],
        predmet: { hlavni_kod_CPV: '77310000', popis_predmetu: 'Sečení travnatých ploch', mista_plneni: [{ nuts: 'CZ031' }] },
        casti_verejne_zakazky: [{
          identifikator_NIPEZ: 'RVZTEST001/001',
          nazev_casti_verejne_zakazky: 'ISVZ – údržba zeleně Tábor',
          predmet: { hlavni_kod_CPV: '77310000', popis_predmetu: 'Sečení travnatých ploch', mista_plneni: [{ nuts: 'CZ031' }] },
          predpokladana_hodnota_casti_bez_DPH_v_CZK: 125000,
          zadavaci_postup_pro_cast: {
            stav: 'Aktivní/Neukončen',
            odkaz_na_profil: 'https://nen.nipez.cz/Zadavaci_postup/RVZTEST001',
            lhuty: [{ druh_lhuty: 'Lhůta pro podání nabídky', datum_a_cas_konce_lhuty: '2026-12-17T10:00:00', aktivni: true }]
          }
        }]
      } },
      { verejna_zakazka: {
        identifikator_NIPEZ: 'RVZTEST002',
        nazev_verejne_zakazky: 'Nesouvisející zakázka',
        predmet: { hlavni_kod_CPV: '50100000' },
        casti_verejne_zakazky: []
      } },
      { verejna_zakazka: {
        identifikator_NIPEZ: 'RVZTEST003',
        nazev_verejne_zakazky: 'Historická zakázka na údržbu zeleně',
        zadavaci_postupy: [{ zadavatel_zadavaciho_postupu: { zadavatele: [{ subjekt: { nazev_subjektu: 'Město Písek' } }] } }],
        predmet: { hlavni_kod_CPV: '77310000' },
        casti_verejne_zakazky: [{
          identifikator_NIPEZ: 'RVZTEST003/001',
          nazev_casti_verejne_zakazky: 'Historická zakázka na údržbu zeleně',
          predmet: { hlavni_kod_CPV: '77310000' },
          zadavaci_postup_pro_cast: {
            stav: 'Dokončen/Zadán',
            lhuty: [{ druh_lhuty: 'Lhůta pro podání nabídky', datum_a_cas_konce_lhuty: '2026-10-10T10:00:00', aktivni: false }]
          }
        }]
      } },
      { verejna_zakazka: {
        identifikator_NIPEZ: 'RVZTEST004',
        nazev_verejne_zakazky: 'Zakázka s CPV pouze na úrovni celku',
        predmet: { hlavni_kod_CPV: '77310000' },
        casti_verejne_zakazky: [{
          identifikator_NIPEZ: 'RVZTEST004/001',
          nazev_casti_verejne_zakazky: 'Část s jiným hlavním CPV',
          predmet: { hlavni_kod_CPV: '50100000' },
          zadavaci_postup_pro_cast: { stav: 'Dokončen/Zadán' }
        }]
      } },
      { verejna_zakazka: {
        identifikator_NIPEZ: 'RVZTEST005',
        nazev_verejne_zakazky: 'Zeleň – užší řízení',
        predmet: { hlavni_kod_CPV: '77310000' },
        casti_verejne_zakazky: [{
          identifikator_NIPEZ: 'RVZTEST005/001',
          nazev_casti_verejne_zakazky: 'Zeleň – žádosti o účast',
          predmet: { hlavni_kod_CPV: '77310000' },
          zadavaci_postup_pro_cast: {
            druh_zadavaciho_postupu: 'Užší řízení',
            lhuty: [{ druh_lhuty: 'Lhůta pro podání žádosti o účast', datum_a_cas_konce_lhuty: '2026-12-17T09:00:00' }]
          }
        }]
      } }
    ]
  }));
  await page.locator('#file').setInputFiles({
    name: 'VZ-2025.zip',
    mimeType: 'application/zip',
    buffer: zip
  });
  await expect(page.locator('#preview')).toContainText('Import dokončen', { timeout: 15000 });
  await page.locator('nav button[data-page="tenders"]').click();
  await revealTender(page, 'ISVZ – údržba zeleně Tábor');
  await revealTender(page, 'Zeleň – žádosti o účast');
  await expect(page.locator('#app')).toContainText('Žádosti o účast do 17. 12. 2026');
  await expect(page.locator('#app')).toContainText('Město Tábor');
  await expect(page.locator('#app')).not.toContainText('Nesouvisející zakázka');
  await expect(page.locator('#app')).not.toContainText('Historická zakázka na údržbu zeleně');
  await page.locator('nav button[data-page="archive"]').click();
  await expect(page.getByRole('button', { name: 'Historická zakázka na údržbu zeleně' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Část s jiným hlavním CPV' })).toBeVisible();
  await page.getByRole('button', { name: 'Historická zakázka na údržbu zeleně' }).click();
  await page.getByRole('button', { name: 'Obnovit z archivu' }).click();
  await page.locator('nav button[data-page="tenders"]').click();
  await expect(page.getByRole('button', { name: 'Historická zakázka na údržbu zeleně' })).toBeVisible();
});

test('one-tap ISVZ action fetches the proxy archive and imports without a file picker', async ({ page }) => {
  await openImport(page);
  const zip = makeDeflatedZip('VZ-10-2026.json', JSON.stringify({
    obdobi_od: '2026-10-01T00:00:00',
    obdobi_do: '2026-10-31T23:59:59',
    verze: '2.10.2',
    data: [{
      verejna_zakazka: {
        identifikator_NIPEZ: 'RVZAUTO001',
        nazev_verejne_zakazky: 'ISVZ – automatický import Tábor',
        zadavaci_postupy: [{ zadavatel_zadavaciho_postupu: { zadavatele: [{
          zadava_zadavaci_postup: true,
          subjekt: { nazev_subjektu: 'Město Tábor', ico: '00234567' }
        }] } }],
        predmet: { hlavni_kod_CPV: '77310000', popis_predmetu: 'Sečení travnatých ploch', mista_plneni: [{ nuts: 'CZ031' }] },
        casti_verejne_zakazky: [{
          identifikator_NIPEZ: 'RVZAUTO001/001',
          nazev_casti_verejne_zakazky: 'ISVZ – automatický import Tábor',
          predmet: { hlavni_kod_CPV: '77310000', popis_predmetu: 'Sečení travnatých ploch', mista_plneni: [{ nuts: 'CZ031' }] },
          predpokladana_hodnota_casti_bez_DPH_v_CZK: 125000,
          zadavaci_postup_pro_cast: {
            stav: 'Aktivní/Neukončen',
            odkaz_na_profil: 'https://nen.nipez.cz/Zadavaci_postup/RVZAUTO001',
            lhuty: [{ druh_lhuty: 'Lhůta pro podání nabídky', datum_a_cas_konce_lhuty: '2026-12-17T10:00:00', aktivni: true }]
          }
        }]
      }
    }]
  }));
  await page.route('https://frwzuqwcugghpiysxfbo.supabase.co/functions/v1/isvz-archive?forceFunctionRegion=eu-central-1', async route => {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
      await route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'GET, HEAD, OPTIONS',
          'access-control-allow-headers': 'Range, If-Range, Content-Type',
          'access-control-max-age': '600'
        }
      });
      return;
    }
    const range = request.headers().range || '';
    const match = /^bytes=(\d+)-(\d+)$/.exec(range);
    if (!match) {
      await route.fulfill({ status: 400, body: 'Range required' });
      return;
    }
    const start = Number(match[1]);
    const end = Number(match[2]);
    if (start >= zip.length || end >= zip.length) {
      await route.fulfill({ status: 416, headers: { 'content-range': 'bytes */' + zip.length } });
      return;
    }
    const chunk = zip.subarray(start, end + 1);
    await route.fulfill({
      status: 206,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-expose-headers': 'Content-Length, Content-Disposition, Content-Range, ETag, Last-Modified, X-Archive-Name',
        'content-type': 'application/zip',
        'content-length': String(chunk.length),
        'content-range': 'bytes ' + start + '-' + end + '/' + zip.length,
        'content-disposition': 'attachment; filename="VZ-10-2026.zip"',
        'x-archive-name': 'VZ-10-2026.zip',
        etag: '"e2e-v1"'
      },
      body: chunk
    });
  });
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Načíst a importovat poslední dostupný ISVZ archiv' }).click();
  await expect(page.locator('#preview')).toContainText('Import dokončen', { timeout: 15000 });
  await page.locator('nav button[data-page="tenders"]').click();
  await expect(page.getByRole('button', { name: 'ISVZ – automatický import Tábor' })).toBeVisible();
  await expect(page.locator('#app')).toContainText('Město Tábor');
});

test('CSV export uses Czech headers and normalized text', async ({ page }) => {
  await openImport(page);
  await preview(page, JSON.stringify([{ title: 'Údržba  zeleně v Táboře', authority: 'Město Tábor' }]));
  await page.getByRole('button', { name: 'Potvrdit import' }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const csvText = Buffer.concat(chunks).toString('utf8');
  expect(csvText).toContain('Název zakázky');
  expect(csvText).toContain('Předpokládaná hodnota (zdrojová)');
  expect(csvText).toContain('ID ISVZ');
  expect(csvText).toContain('Údržba zeleně v Táboře');
  expect(csvText).toContain('sep=;');
});

test('print/PDF creates a tender-only print document', async ({ page }) => {
  await openImport(page);
  await preview(page, JSON.stringify([{ title: 'Tisková zakázka – sečení trávy', authority: 'Město Písek' }]));
  await page.getByRole('button', { name: 'Potvrdit import' }).click();
  await page.evaluate(() => { window.print = () => {}; });
  await page.getByRole('button', { name: 'Tisk / PDF' }).click();
  await expect(page.locator('#printRoot')).toContainText('Tisková zakázka – sečení trávy');
  await expect(page.locator('#printRoot')).not.toContainText('Import zakázek');
});


test('dark theme keeps key text, badges and primary actions readable', async ({ page }) => {
  await page.goto('/');
  const colors = await page.evaluate(() => {
    document.body.dataset.theme = 'dark';
    const make = (tag, className) => {
      const el = document.createElement(tag);
      el.className = className;
      document.body.appendChild(el);
      return el;
    };
    const stats = make('div', 'stats');
    const title = make('button', 'tender-title');
    const muted = make('p', 'muted');
    const warning = make('span', 'badge warn');
    const danger = make('span', 'badge bad');
    const primary = make('button', 'primary');
    const style = el => {
      const s = getComputedStyle(el);
      return { color: s.color, backgroundColor: s.backgroundColor, backgroundImage: s.backgroundImage, borderColor: s.borderColor };
    };
    return {
      stats: style(stats),
      title: style(title),
      muted: style(muted),
      warning: style(warning),
      danger: style(danger),
      primary: style(primary)
    };
  });
  expect(colors.stats.color).toBe('rgb(140, 224, 170)');
  expect(colors.title.color).toBe('rgb(140, 224, 170)');
  expect(colors.muted.color).toBe('rgb(170, 184, 173)');
  expect(colors.warning.color).toBe('rgb(245, 202, 103)');
  expect(colors.danger.color).toBe('rgb(255, 170, 161)');
  expect(colors.primary.color).toBe('rgb(255, 255, 255)');
  expect(colors.primary.backgroundImage).toContain('linear-gradient');
});


test('expired deadlines are automatically archived while missing deadlines remain unverified and active', async ({ page }) => {
  await openImport(page);
  await preview(page, JSON.stringify([
    { title: 'E2E – zakázka po lhůtě', authority: 'Město Tábor', deadline: '2026-11-29', cpv: ['77310000'] },
    { title: 'E2E – zakázka bez termínu', authority: 'Město Písek', deadline: '', cpv: ['77310000'] }
  ]));
  await page.getByRole('button', { name: 'Potvrdit import' }).click();
  await page.locator('nav button[data-page="tenders"]').click();
  await expect(page.getByRole('button', { name: 'E2E – zakázka bez termínu', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'E2E – zakázka po lhůtě', exact: true })).toHaveCount(0);
  await page.locator('nav button[data-page="archive"]').click();
  await expect(page.getByRole('button', { name: 'E2E – zakázka po lhůtě', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'E2E – zakázka bez termínu', exact: true })).toHaveCount(0);
});


test('iPhone-sized layout keeps the brand below the notch and navigation easy to tap', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const header = page.locator('header.app-header');
  await expect(header).toContainText('by Schmied Dominik');
  const layout = await page.evaluate(() => {
    const header = document.querySelector('header.app-header');
    const title = header.querySelector('h1');
    const tabs = [...document.querySelectorAll('.tabs button')];
    const status = document.querySelector('#status');
    return {
      headerTop: header.getBoundingClientRect().top,
      titleTop: title.getBoundingClientRect().top,
      safeAreaPadding: getComputedStyle(header).paddingTop,
      tabHeights: tabs.map(tab => tab.getBoundingClientRect().height),
      statusText: status.textContent
    };
  });
  expect(layout.headerTop).toBe(0);
  expect(layout.titleTop).toBeGreaterThan(0);
  expect(layout.safeAreaPadding).toMatch(/px/);
  expect(layout.tabHeights.every(height => height >= 50)).toBeTruthy();
  expect(layout.statusText).toMatch(/Evidence:.*Aktivní:.*Nové:.*Archiv:/);
});

test('switching tabs returns the current view to the top while keeping the header sticky', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.evaluate(() => { document.querySelector('#app').style.minHeight = '1800px'; window.scrollTo(0, 900); });
  await page.locator('nav button[data-page="tenders"]').click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.locator('header.app-header')).toBeVisible();
});


test('region filter narrows tenders and keeps the selected region after rerender', async ({ page }) => {
  await openImport(page);
  await preview(page, JSON.stringify([
    { title: 'E2E – kraj Jihočeský', authority: 'Město Tábor', location: 'Jihočeský kraj', cpv: ['77310000'] },
    { title: 'E2E – kraj Plzeňský', authority: 'Město Plzeň', location: 'Plzeňský kraj', cpv: ['77310000'] }
  ]));
  await page.getByRole('button', { name: 'Potvrdit import' }).click();
  await page.locator('nav button[data-page="tenders"]').click();
  const region = page.locator('#regionFilter');
  await expect(region).toBeVisible();
  await region.selectOption({ label: 'Jihočeský kraj' });
  await expect(page.getByRole('button', { name: 'E2E – kraj Jihočeský', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'E2E – kraj Plzeňský', exact: true })).toHaveCount(0);
  await page.locator('#search').fill('Tábor');
  await expect(page.locator('#regionFilter')).toHaveValue('Jihočeský kraj');
  await expect(page.getByRole('button', { name: 'E2E – kraj Jihočeský', exact: true })).toBeVisible();
});

test('opening a tender detail always starts at the top of the dialog', async ({ page }) => {
  await openImport(page);
  await preview(page, JSON.stringify([{ title: 'E2E – detail od začátku', authority: 'Město Tábor', description: 'Popis zakázky pro kontrolu pozice detailu.', location: 'Jihočeský kraj' }]));
  await page.getByRole('button', { name: 'Potvrdit import' }).click();
  await page.locator('nav button[data-page="tenders"]').click();
  const dialog = page.locator('#modal');
  await dialog.evaluate(element => { element.scrollTop = 500; });
  await page.getByRole('button', { name: 'E2E – detail od začátku', exact: true }).click();
  await expect(dialog).toBeVisible();
  await expect.poll(() => dialog.evaluate(element => element.scrollTop)).toBe(0);
  await expect(dialog.locator('h2').first()).toBeInViewport();
});


test('settings controls remain directly interactive without forced page scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator('nav button[data-page="settings"]').click();
  const cpv = page.locator('#cpv');
  await expect(cpv).toBeVisible();
  await page.evaluate(() => {
    window.__ippmFocusTrace = [];
    for (const type of ['pointerdown', 'mousedown', 'click', 'focusin', 'focusout']) {
      document.addEventListener(type, event => {
        const target = event.target;
        window.__ippmFocusTrace.push({
          type,
          target: target?.id || target?.tagName || 'unknown',
          active: document.activeElement?.id || document.activeElement?.tagName || 'unknown',
          stack: type === 'focusout' ? new Error('focusout').stack : undefined
        });
      }, true);
    }
  });
  await cpv.click();
  const diagnostics = await cpv.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const top = document.elementFromPoint(x, y);
    const style = getComputedStyle(el);
    return {
      activeElement: document.activeElement?.id || document.activeElement?.tagName,
      hitTarget: top?.id || top?.tagName,
      hitTargetIsField: top === el,
      disabled: el.disabled,
      readOnly: el.readOnly,
      pointerEvents: style.pointerEvents,
      visibility: style.visibility,
      display: style.display,
      rect: { x, y, width: rect.width, height: rect.height },
      viewport: { innerWidth, innerHeight, clientWidth: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth, scrollX, visualWidth: visualViewport?.width, visualScale: visualViewport?.scale },
      parentRect: (() => { const r = el.parentElement.getBoundingClientRect(); return { x:r.x, y:r.y, width:r.width, height:r.height, tag:el.parentElement.tagName, id:el.parentElement.id, className:el.parentElement.className }; })(),
      trace: window.__ippmFocusTrace
    };
  });
  expect(diagnostics.activeElement, 'CPV click diagnostics: ' + JSON.stringify(diagnostics)).toBe('cpv');
  await cpv.fill('');
  await expect(cpv).toHaveValue('');
  await cpv.pressSequentially('77310000, 77300000, 77340000');
  await expect(cpv).toHaveValue('77310000, 77300000, 77340000');
  await page.locator('#theme').selectOption('dark');
  await page.getByRole('button', { name: 'Uložit nastavení' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'dark');
});

test('tender detail has an accessible close control in the upper-right corner', async ({ page }) => {
  await openImport(page);
  await preview(page, JSON.stringify([{ title: 'E2E – zavírací křížek', authority: 'Město Tábor' }]));
  await page.getByRole('button', { name: 'Potvrdit import' }).click();
  await page.locator('nav button[data-page="tenders"]').click();
  await page.getByRole('button', { name: 'E2E – zavírací křížek', exact: true }).click();
  const dialog = page.locator('#modal');
  await expect(dialog).toBeVisible();
  const close = dialog.getByRole('button', { name: 'Zavřít okno' });
  await expect(close).toBeVisible();
  const box = await close.boundingBox();
  const dialogBox = await dialog.boundingBox();
  expect(box.x + box.width / 2).toBeGreaterThan(dialogBox.x + dialogBox.width / 2);
  await close.click();
  await expect(dialog).not.toBeVisible();
});

test('changing tabs returns the page to the top without applying a 3D transform', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.evaluate(() => { document.querySelector('#app').style.minHeight = '1800px'; window.scrollTo(0, 420); });
  await page.locator('nav button[data-page="settings"]').click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  const transform = await page.locator('#app').evaluate(el => getComputedStyle(el).transform);
  expect(transform).toBe('none');
});

test('Supabase account sign-in and first cloud backup use the authenticated revision RPC', async ({ page }) => {
  await page.route('**/auth/v1/**', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      access_token: 'test-access-token',
      refresh_token: 'test-refresh-token',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: '00000000-0000-4000-8000-000000000001', email: 'sync@example.test' }
    })
  }));
  await page.route('**/rest/v1/user_workspaces**', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: '[]'
  }));
  let rpcPayload;
  await page.route('**/rest/v1/rpc/sync_user_workspace', async route => {
    rpcPayload = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ revision: 1, updated_at: '2026-11-30T22:00:00.000Z' }])
    });
  });
  page.on('dialog', dialog => dialog.accept());
  await page.goto('/');
  await page.locator('nav button[data-page="settings"]').click();
  await page.locator('#cloudEmail').fill('sync@example.test');
  await page.locator('#cloudPassword').fill('test-password-123');
  await page.getByRole('button', { name: 'Přihlásit', exact: true }).click();
  await expect(page.locator('[data-action="cloudEnable"]')).toBeVisible();
  await expect(page.locator('#cloudStatus')).toContainText('Cloud je zatím prázdný');
  await page.getByRole('button', { name: 'Zapnout / nahrát tuto evidenci' }).click();
  await expect(page.locator('#cloudStatus')).toContainText('Synchronizováno · revize 1');
  expect(rpcPayload.p_expected_revision).toBe(0);
  expect(rpcPayload.p_payload.tenders).toEqual([]);
});


test('settings show the application version and build date', async ({ page }) => {
  await page.goto('/');
  await page.locator('nav button[data-page="settings"]').click();
  const about = page.locator('#app').getByRole('heading', { name: 'O aplikaci' });
  await expect(about).toBeVisible();
  const panel = about.locator('xpath=..');
  await expect(panel).toContainText('Verze aplikace: 0.9.x');
  await expect(panel).toContainText('Datum sestavení:');
  await expect(panel).not.toContainText('Invalid Date');
});


test('external app assets load under strict CSP without browser violations', async ({ page }) => {
  const violations = [];
  page.on('console', message => {
    if (message.type() === 'error' && /Content Security Policy|Refused to (?:load|execute|apply)/i.test(message.text())) {
      violations.push(message.text());
    }
  });
  const appResponse = page.waitForResponse(response => response.url().endsWith('/src/app.js'));
  const cssResponse = page.waitForResponse(response => response.url().endsWith('/css/app.css'));
  await page.goto('/');
  expect((await appResponse).ok()).toBeTruthy();
  expect((await cssResponse).ok()).toBeTruthy();
  await expect(page.locator('nav button[data-page="settings"]')).toBeVisible();
  expect(violations).toEqual([]);
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("style-src 'self'");
  expect(csp).not.toContain('unsafe-inline');
});


test('JSON backup restores tenders into a clean browser profile and survives reload', async ({ page }) => {
  await openImport(page);
  await page.getByRole('button', { name: '+ Ručně přidat', exact: true }).click();
  const dialog = page.locator('#modal');
  await expect(dialog.getByRole('heading', { name: 'Nová zakázka' })).toBeVisible();
  await dialog.locator('[name="title"]').fill('E2E – obnova zálohy v čistém profilu');
  await dialog.locator('[name="authority"]').fill('Město Tábor');
  await dialog.locator('[name="description"]').fill('Regresní kontrola exportu a obnovy JSON');
  await dialog.locator('[name="cpv"]').fill('77310000');
  await dialog.getByRole('button', { name: 'Uložit zakázku' }).click();
  await expect(dialog).not.toBeVisible();

  await page.locator('nav button[data-page="data"]').click();
  await expect(page.getByRole('heading', { name: 'Export a záloha' })).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.locator('[data-action="backup"]').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^ippm-zaloha-.*\.json$/);
  const backupPath = await download.path();
  expect(backupPath).toBeTruthy();
  const backupBuffer = await readFile(backupPath);
  const parsedBackup = JSON.parse(backupBuffer.toString('utf8'));
  expect(parsedBackup.tenders.some(tender => tender.title === 'E2E – obnova zálohy v čistém profilu')).toBeTruthy();

  const browser = page.context().browser();
  const cleanContext = await browser.newContext();
  try {
    const cleanPage = await cleanContext.newPage();
    await cleanPage.goto('/');
    await cleanPage.locator('nav button[data-page="data"]').click();
    await expect(cleanPage.getByRole('heading', { name: 'Export a záloha' })).toBeVisible();
    cleanPage.on('dialog', dialogEvent => dialogEvent.accept());
    await cleanPage.locator('#restore').setInputFiles({
      name: 'ippm-clean-profile-backup.json',
      mimeType: 'application/json',
      buffer: backupBuffer
    });
    await cleanPage.locator('nav button[data-page="tenders"]').click();
    const restoredTender = cleanPage.getByRole('button', {
      name: 'E2E – obnova zálohy v čistém profilu',
      exact: true
    });
    await expect(restoredTender).toBeVisible();
    await cleanPage.reload();
    await cleanPage.locator('nav button[data-page="tenders"]').click();
    await expect(cleanPage.getByRole('button', {
      name: 'E2E – obnova zálohy v čistém profilu',
      exact: true
    })).toBeVisible();
  } finally {
    await cleanContext.close();
  }
});


test('JSON restore preserves work fields on a clean profile and merges newer cloud records instead of replacing them', async ({ page }) => {
  await openImport(page);
  await page.getByRole('button', { name: '+ Ručně přidat', exact: true }).click();
  const dialog = page.locator('#modal');
  await dialog.locator('[name="title"]').fill('E2E – úplná obnova pracovní zakázky');
  await dialog.locator('[name="authority"]').fill('Město Tábor');
  await dialog.locator('[name="description"]').fill('Test obnovy všech pracovních polí');
  await dialog.locator('[name="cpv"]').fill('77310000');
  await dialog.getByRole('button', { name: 'Uložit zakázku' }).click();

  const backupRecordId = await page.evaluate(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('ippm-local', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const snapshot = await new Promise((resolve, reject) => {
        const request = database.transaction('kv').objectStore('kv').get('database');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const tender = snapshot.tenders.find(item => item.title === 'E2E – úplná obnova pracovní zakázky');
      if (!tender) throw new Error('Created tender was not persisted');
      tender.workStatus = 'Připravuji';
      tender.workNotes = 'Ověřit rozpočet a termín s technikem.';
      tender.workChecklist = { documents: true, conditions: false, pricing: true, submission: false };
      tender.archived = true;
      tender.archiveReason = 'manual';
      tender.archivedAt = '2026-12-13T10:00:00.000Z';
      tender.userStateUpdatedAt = '2026-12-13T10:00:00.000Z';
      await new Promise((resolve, reject) => {
        const tx = database.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(snapshot, 'database');
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      return tender.id;
    } finally {
      database.close();
    }
  });
  await page.reload();
  await page.locator('nav button[data-page="data"]').click();
  const downloadPromise = page.waitForEvent('download');
  await page.locator('[data-action="backup"]').click();
  const download = await downloadPromise;
  const backupPath = await download.path();
  expect(backupPath).toBeTruthy();
  const backupBuffer = await readFile(backupPath);
  const parsedBackup = JSON.parse(backupBuffer.toString('utf8'));
  expect(parsedBackup.tenders.some(tender => tender.id === backupRecordId)).toBeTruthy();

  const browser = page.context().browser();
  const cleanContext = await browser.newContext();
  try {
    const cleanPage = await cleanContext.newPage();
    let pushedPayload;
    const cloudPayload = {
      version: 4,
      tenders: [{
        id: 'cloud-newer-record',
        title: 'Novější cloudový záznam',
        authority: 'Krajský úřad',
        description: 'Data vytvořená po exportu zálohy',
        cpv: ['77310000'],
        lastChangedAt: '2099-12-14T10:00:00.000Z',
        userStateUpdatedAt: '2099-12-14T10:00:00.000Z',
        workStatus: 'Vyhráno',
        workNotes: 'Novější cloudová poznámka',
        workChecklist: { documents: true, conditions: true, pricing: true, submission: true }
      }],
      savedFilters: [],
      savedFilterDeletedIds: {},
      settings: {},
      settingsUpdatedAt: '2099-12-14T10:00:00.000Z',
      events: []
    };
    await cleanPage.route('**/auth/v1/**', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        access_token: 'test-access-token',
        refresh_token: 'test-refresh-token',
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id: '00000000-0000-4000-8000-000000000001', email: 'restore@example.test' }
      })
    }));
    await cleanPage.route('**/rest/v1/user_workspaces**', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ payload: cloudPayload, revision: 7, updated_at: '2099-12-14T10:00:00.000Z' }])
    }));
    await cleanPage.route('**/rest/v1/rpc/sync_user_workspace', async route => {
      pushedPayload = route.request().postDataJSON().p_payload;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ revision: 8, updated_at: '2099-12-14T10:01:00.000Z' }])
      });
    });

    await cleanPage.goto('/');
    await cleanPage.locator('nav button[data-page="data"]').click();
    cleanPage.on('dialog', dialogEvent => dialogEvent.accept());
    await cleanPage.locator('#restore').setInputFiles({
      name: 'ippm-clean-profile-backup.json',
      mimeType: 'application/json',
      buffer: backupBuffer
    });
    await expect.poll(async () => cleanPage.evaluate(async () => {
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open('ippm-local', 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        return await new Promise((resolve, reject) => {
          const request = database.transaction('kv').objectStore('kv').get('database');
          request.onsuccess = () => resolve(request.result?.tenders?.length || 0);
          request.onerror = () => reject(request.error);
        });
      } finally { database.close(); }
    })).toBe(1);

    const restored = await cleanPage.evaluate(async () => {
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open('ippm-local', 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        return await new Promise((resolve, reject) => {
          const request = database.transaction('kv').objectStore('kv').get('database');
          request.onsuccess = () => resolve(request.result.tenders[0]);
          request.onerror = () => reject(request.error);
        });
      } finally { database.close(); }
    });
    expect(restored.id).toBe(backupRecordId);
    expect(restored.title).toBe('E2E – úplná obnova pracovní zakázky');
    expect(restored.workStatus).toBe('Připravuji');
    expect(restored.workNotes).toBe('Ověřit rozpočet a termín s technikem.');
    expect(restored.workChecklist).toEqual({ documents: true, conditions: false, pricing: true, submission: false });
    expect(restored.archived).toBe(true);
    expect(restored.archiveReason).toBe('manual');

    await cleanPage.locator('nav button[data-page="settings"]').click();
    await cleanPage.locator('#cloudEmail').fill('restore@example.test');
    await cleanPage.locator('#cloudPassword').fill('test-password-123');
    await cleanPage.getByRole('button', { name: 'Přihlásit', exact: true }).click();
    await expect(cleanPage.locator('[data-action="cloudEnable"]')).toBeVisible();
    await cleanPage.locator('[data-action="cloudEnable"]').click();
    await expect(cleanPage.locator('#cloudStatus')).toContainText('Synchronizováno · revize 8');
    expect(pushedPayload.tenders.some(tender => tender.id === backupRecordId)).toBeTruthy();
    expect(pushedPayload.tenders.some(tender => tender.id === 'cloud-newer-record' && tender.title === 'Novější cloudový záznam')).toBeTruthy();
  } finally {
    await cleanContext.close();
  }
});


test('ICS export is a one-time downloadable calendar file with all-day deadline events', async ({ page }) => {
  await openImport(page);
  await preview(page, JSON.stringify([{
    title: 'E2E – jednorázový export ICS',
    authority: 'Město Tábor',
    deadline: '2027-01-15',
    cpv: ['77310000'],
    url: 'https://example.test/ics'
  }]));
  await page.getByRole('button', { name: 'Potvrdit import' }).click();
  await page.locator('nav button[data-page="data"]').click();
  const downloadPromise = page.waitForEvent('download');
  await page.locator('[data-action="ics"]').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('ippm-terminy.ics');
  const path = await download.path();
  expect(path).toBeTruthy();
  const calendar = await readFile(path, 'utf8');
  expect(calendar).toContain('BEGIN:VCALENDAR');
  expect(calendar).toContain('BEGIN:VEVENT');
  expect(calendar).toContain('DTSTART;VALUE=DATE:20270115');
  expect(calendar).toContain('SUMMARY:E2E – jednorázový export ICS');
  expect(calendar).toContain('END:VCALENDAR');
});
